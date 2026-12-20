// From captures/event-list/GET-root.shape.json: the front page, a Wix site, carries the events of its Wix Events
// widgets (a list and a calendar) in the JSON of <script id="wix-warmup-data">, each event with its start in UTC,
// its place, its ticket prices and whether it is sold out. The widgets render in the browser; the HTML has no text
// of them. Each widget lists the coming events soonest first, up to its own length (`hasMore`).
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

// Wix's id of its Events app: the key its widgets' data is under.
export const EVENTS_APP = "140603ad-af8d-84a5-2c80-a0f60cb47351";

const amount = z.object({ amount: z.string().nullish() /* 35.88 */ }).nullish();
const event = z.object({
  id: z.string().min(1),
  title: z.string(),
  description: z.string().nullish(),
  slug: z.string().nullish(),
  status: z.number().nullish() /* 3 cancelled */,
  scheduling: z.object({
    config: z.object({
      startDate: z.string().nullish() /* 2026-12-21T18:30:00.000Z */,
      endDate: z.string().nullish(),
      scheduleTbd: z.boolean().nullish(),
    }),
  }),
  location: z
    .object({
      name: z.string().nullish(),
      address: z.string().nullish(),
      fullAddress: z
        .object({
          streetAddress: z.object({ name: z.string().nullish(), number: z.string().nullish() }).nullish(),
          postalCode: z.string().nullish(),
          city: z.string().nullish(),
        })
        .nullish(),
    })
    .nullish(),
  registration: z
    .object({
      type: z.number().nullish() /* 1 RSVP, 2 tickets, 3 external */,
      status: z.number().nullish() /* 5 tickets on sale */,
      ticketing: z.object({ lowestTicketPrice: amount, highestTicketPrice: amount, soldOut: z.boolean().nullish() }).nullish(),
      external: z.object({ registration: z.string().nullish() }).nullish(),
    })
    .nullish(),
});
const widget = z.object({ events: z.object({ events: z.array(event), hasMore: z.boolean() }).nullish() });

export default defineOperation({
  name: "GET /",
  effect: "read",
  rest: { method: "GET", path: "/" },
  html: {
    fields: {
      warmup: { css: "script#wix-warmup-data", json: true },
    },
  },
  variables: z.object({}),
  response: z
    .object({
      warmup: z.object({ appsWarmupData: z.object({ [EVENTS_APP]: z.record(z.string(), widget) }) }),
    })
    .superRefine((page, ctx) => {
      const lists = Object.values(page.warmup.appsWarmupData[EVENTS_APP]).flatMap((w) => (w.events ? [w.events] : []));
      // A front page without the events widgets is a changed page; an empty programme is an empty list.
      if (lists.length === 0) ctx.addIssue({ code: "custom", path: ["warmup", "appsWarmupData", EVENTS_APP], message: "no events widget on the front page" });
      const events = lists.flatMap((l) => l.events);
      if (events.length > 0 && !events.some((e) => toRow(e) !== null)) {
        ctx.addIssue({ code: "custom", path: ["warmup", "appsWarmupData", EVENTS_APP], message: "no event on the front page has a start and a title" });
      }
    }),
});
