// From captures/event-list/GET-widget-product_list.shape.json: the calendar widget of the bar's pretix ticket shop,
// one month of every event it sells tickets to (past ones too, as "over"), each day with its events' times, place and
// availability. The shop's own calendar page shows the same in HTML; its iCal feed has neither availability nor price.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

const event = z.object({
  name: z.string(),
  time: z.string().nullish() /* 19:30 – 21:30 */,
  continued: z.boolean().nullish(),
  location: z.string().nullish(),
  availability: z.object({ reason: z.string().nullish() }).nullish(),
  event_url: z.string(),
  subevent: z.union([z.number(), z.string()]).nullish(),
});
const day = z.object({ date: z.string() /* YYYY-MM-DD */, events: z.array(event) });

export default defineOperation({
  name: "GET /widget/product_list",
  effect: "read",
  // without a month the widget answers the current one
  rest: { method: "GET", path: "/widget/product_list", query: (v) => ({ style: "calendar", date: v.month }) },
  variables: z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).optional() }),
  response: z.object({ weeks: z.array(z.array(day.nullable())) }).superRefine((r, ctx) => {
    // An empty month is an empty calendar; events none of which can be read are a changed widget.
    const days = r.weeks.flat().filter((d) => d !== null);
    const events = days.flatMap((d) => d.events.map((e) => toRow(d.date, e)));
    if (days.length === 0) ctx.addIssue({ code: "custom", path: ["weeks"], message: "the calendar has no days" });
    else if (events.length > 0 && !events.some((e) => e !== null)) ctx.addIssue({ code: "custom", path: ["weeks"], message: "no event in the calendar has a title and a page" });
  }),
});
