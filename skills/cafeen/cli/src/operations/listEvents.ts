// From captures/event-list/GET-.data.shape.json: the data of Caféen?'s front page, as its React Router frontend asks
// for it when it opens the page (`?_routes=routes/index`, 40 KB). It holds the Facebook events the site mirrors (the
// latest 25 by start, past ones too) and the events written on the site itself. The calendar page /kalender shows
// the same events and its data (/kalender.data) is 800 KB, mostly the site's archive from before it used Facebook.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { anyReadable, type Front } from "../lib/events";
import { decodeTurbo } from "../lib/turbo";

const text = z.string().nullish();
const fbEvent = z.object({
  id: z.string().min(1),
  name: z.string(),
  start_time: z.string() /* 2027-01-13T17:15:00+0100 */,
  end_time: text,
  description: text,
  place: z.object({ name: text, location: z.object({ street: text, zip: text, city: text }).nullish() }).nullish(),
  event_times: z.array(z.object({ id: z.string().min(1), start_time: z.string(), end_time: text })).nullish(),
  is_canceled: z.boolean().nullish(),
});
// the fields the site's own calendar reads of them (none listed now: the site has moved to Facebook)
const siteEvent = z.object({ id: z.union([z.number(), z.string().min(1)]), title: z.string(), startDate: z.string(), endDate: text, description: text });
const front = z.object({ "routes/index": z.object({ data: z.object({ events: z.array(siteEvent), fbEvents: z.array(fbEvent) }) }) });

export default defineOperation({
  name: "GET /.data",
  effect: "read",
  rest: { method: "GET", path: "/.data", query: () => ({ _routes: "routes/index" }) },
  variables: z.object({}),
  response: z.array(z.unknown()).transform((flat, ctx): Front => {
    let value: unknown;
    try {
      value = decodeTurbo(flat);
    } catch (e) {
      ctx.addIssue({ code: "custom", path: [], message: `the front page's data is no turbo-stream it can read: ${(e as Error).message}` });
      return z.NEVER;
    }
    const parsed = front.safeParse(value);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
      return z.NEVER;
    }
    const data = parsed.data["routes/index"].data;
    // No events is an empty list; events none of which can be read are a changed site.
    if (data.fbEvents.length + data.events.length > 0 && !anyReadable(data)) {
      ctx.addIssue({ code: "custom", path: ["routes/index", "data"], message: "no event on the front page has a date and a title" });
      return z.NEVER;
    }
    return data;
  }),
});
