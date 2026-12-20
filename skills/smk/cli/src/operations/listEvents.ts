// From captures/event-list/GET-wp-json-smk-v1-calendar_brugbyen.shape.json: the feed SMK's site publishes of its own
// calendar, made for brugbyen.kk.dk: every showing about a year ahead, with place, hours and price. The calendar page
// itself asks /wp-json/smk/v1/pages for the same events, with the hours only as text and without the place.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

const event = z.object({
  id: z.number(),
  title: z.string(),
  // one line, often with HTML entities in it
  description: z.string().nullish(),
  url: z.string().nullish(),
  location: z.object({ name: z.string().nullish(), address1: z.string().nullish(), zip: z.string().nullish(), city: z.string().nullish() }).nullish(),
  schedule: z.object({
    startDate: z.string() /* 20.12.2026 */,
    endDate: z.string().nullish(),
    timeOfDay: z.string().nullish() /* 10:00-16:00 */,
    ticketUrl: z.string().nullish(),
  }),
  priceText: z.string().nullish(),
});

export default defineOperation({
  name: "GET /wp-json/smk/v1/calendar_brugbyen",
  effect: "read",
  rest: { method: "GET", path: "/wp-json/smk/v1/calendar_brugbyen" },
  variables: z.object({}),
  response: z.array(event).superRefine((events, ctx) => {
    // An empty calendar is an empty list; events none of which can be read are a changed feed.
    if (events.length > 0 && !events.some((e) => toRow(e) !== null)) {
      ctx.addIssue({ code: "custom", path: [], message: "no event in the calendar has a date and a title" });
    }
  }),
});
