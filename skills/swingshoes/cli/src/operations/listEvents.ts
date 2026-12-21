// From captures/event-list/GET-events.shape.json: the calendar page carries every upcoming event of every organiser
// as JSON in a script (its map and its calendar are drawn from it), and once more as a list, which alone has the venue's
// address. The JSON's `ts` is the clock time written as if it were UTC, so the time is read from `when`, the text shown.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { hoursOf, isRealDate } from "../lib/events";

const event = z.object({
  id: z.number() /* one per date of a series */,
  kind: z.string() /* event, or workshop */,
  title: z.string(),
  cancelled: z.boolean(),
  url: z.string(),
  venue: z.string() /* a venue's title, or a text of the organiser's own */,
  when: z.string() /* Mon 4 Jan, 19:30 - 22:00 */,
  fee: z.string() /* Free, 75 kr., From 150 DKK */,
  dancing: z.string().nullish() /* yes, maybe (a concert) or no (a workshop) */,
  genreNames: z.array(z.string()).nullish(),
  comment: z.string().nullish() /* the event's text, in Markdown */,
  organiserLabel: z.string().nullish(),
  date: z.string() /* YYYY-MM-DD */,
  lat: z.number().nullish(),
  lng: z.number().nullish(),
});

const address = z.object({ id: z.string().min(1), address: z.string().nullable() /* null for a venue the organiser wrote as text */ });

export default defineOperation({
  name: "GET /events/",
  effect: "read",
  rest: { method: "GET", path: "/events/" },
  html: {
    fields: {
      events: { css: "script.ss-events-json", json: true },
      addresses: {
        each: ".ss-events-row",
        in: ".ss-events-list",
        fields: { id: { css: ":scope", attr: "data-id" }, address: ".ss-events-row-address" },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ events: z.array(event), addresses: z.array(address) }).superRefine((page, ctx) => {
    // An empty calendar is an empty list; events none of which can be read are a changed layout.
    if (page.events.length > 0 && !page.events.some((e) => e.title && isRealDate(e.date) && hoursOf(e.when).time)) {
      ctx.addIssue({ code: "custom", path: ["events"], message: "no event in the calendar has a title, a date and a time" });
    }
    if (page.events.length > 0 && !page.addresses.some((a) => a.address)) {
      ctx.addIssue({ code: "custom", path: ["addresses"], message: "no event in the list has an address" });
    }
  }),
});
