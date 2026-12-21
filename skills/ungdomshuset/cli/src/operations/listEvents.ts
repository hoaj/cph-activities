// From captures/event-list/GET-root.shape.json: the front page, server-rendered by Next.js from the house's CMS
// (Sanity), shows the next five calendar items and holds all upcoming ones in its data, which "Vis flere
// arrangementer" shows without asking the site again. The data is in the page's `self.__next_f.push` scripts: the
// calendar list with each item's date, room, price, title, page and text, and the names of the event types. The weekly
// "Husets faste aktiviteter" are pages of their own, not in the calendar.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { arrayAt, flightOf, toRow, type Entry } from "../lib/events";

const block = z.object({
  children: z.array(z.object({ text: z.string().nullish() })).nullish(),
  markDefs: z.array(z.object({ href: z.string().nullish() })).nullish(),
});
const item = z.object({
  _id: z.string().min(1),
  title: z.string().nullish(),
  date: z.string().nullish() /* lørdag 26. dec. 2026 kl. 20:00 */,
  place: z.string().nullish(),
  price: z.string().nullish(),
  slug: z.object({ current: z.string().nullish() }).nullish() /* kalender/:id */,
  event_type: z.object({ _ref: z.string() }).nullish(),
  introduction: z.array(block).nullish(),
  content: z.array(block).nullish(),
  outro: z.array(block).nullish(),
});
const eventType = z.object({ _id: z.string(), name: z.string().nullish() });

export default defineOperation({
  name: "GET /",
  effect: "read",
  rest: { method: "GET", path: "/" },
  html: { fields: { scripts: { css: "script", all: true } } },
  variables: z.object({}),
  response: z.object({ scripts: z.array(z.string()) }).transform((page, ctx): { events: Entry[] } => {
    const flight = flightOf(page.scripts);
    const parsed = z.array(item).safeParse(arrayAt(flight, "events"));
    if (!parsed.success) {
      for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", path: ["events", ...issue.path], message: issue.message });
      return z.NEVER;
    }
    const types = z.array(eventType).safeParse(arrayAt(flight, "eventTypes") ?? []);
    const names = new Map((types.success ? types.data : []).map((t) => [t._id, t.name ?? null]));
    const events = parsed.data.map(({ event_type, ...e }) => ({ ...e, category: event_type ? names.get(event_type._ref) : null }));
    // An empty calendar is an empty list; items none of which can be read are a changed page.
    if (events.length > 0 && !events.some((e) => toRow(e) !== null)) {
      ctx.addIssue({ code: "custom", path: ["events"], message: "no item in the calendar has a date and a title" });
      return z.NEVER;
    }
    return { events };
  }),
});
