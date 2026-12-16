// From captures/event-list/GET-activities-id.shape.json: one activity's page. Its schema.org Event (a SportsEvent
// for a run or a ride, an Event for the rest) holds the exact start in UTC, the state, the price, the organiser and
// the text, whose lines often name the meeting point. The page's other JSON-LD scripts have no startDate.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { slugOf } from "../lib/activities";

const named = z.object({ name: z.string().nullish() });

export default defineOperation({
  name: "GET /activities/:id",
  effect: "read",
  rest: { method: "GET", path: "/activities/:id" },
  html: {
    fields: {
      event: { css: 'script[type="application/ld+json"]:contains("startDate")', json: true },
    },
  },
  // the slug the listing links to, such as `mokkarunners-sunday-run-coffee-3237`
  variables: z.object({ id: z.string().regex(/^[a-z0-9-]+$/) }),
  response: z.object({
    event: z.object({
      name: z.string().min(1),
      startDate: z.string().min(1),
      eventStatus: z.string().nullish(),
      isAccessibleForFree: z.boolean().nullish(),
      offers: z
        .object({
          price: z.union([z.string(), z.number()]).nullish(),
          priceCurrency: z.string().nullish(),
          availability: z.string().nullish(),
        })
        .nullish(),
      description: z.string().nullish(),
      organizer: named.nullish(),
      location: named.extend({ address: z.object({ addressLocality: z.string().nullish() }).nullish() }).nullish(),
      maximumAttendeeCapacity: z.number().nullish(),
      duration: z.string().nullish(),
      sport: z.string().nullish(),
    }),
  }),
  needs: {
    id: { from: "GET /activities", pick: (r: { cards: { href: string | null }[] }) => r.cards.map((c) => slugOf(c.href)).find(Boolean) },
  },
});
