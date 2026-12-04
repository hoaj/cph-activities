// From captures/event-list/GET-api-events.shape.json (GET /api/events): the calendar's "Indlæs flere arrangementer".
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

// What the frontend sends with every page of the calendar: Danish, the main site (not VEGA Events).
const CONFIG = JSON.stringify({ depth: 2, draft: false, siteContext: { locale: "da", subsite: "VEGA.dk" } });

const named = z.object({ name: z.string() }).nullable().optional();

export default defineOperation({
  name: "GET /api/events",
  effect: "read",
  rest: { method: "GET", path: "/api/events", query: (v) => ({ direction: "future", page: v.page, limit: v.limit, config: CONFIG }) },
  variables: z.object({
    page: z.string(),
    limit: z.string(),
  }),
  response: z.object({
    page: z.number(),
    totalPages: z.number(),
    hasNextPage: z.boolean(),
    data: z.array(
      z.object({
        id: z.string().min(1),
        title: z.string().min(1),
        slug: z.string().min(1),
        price: z.number().nullable().optional(),
        genre: named,
        secondaryGenre: named,
        tertiaryGenre: named,
        venue: named,
        dates: z.array(
          z.object({
            date: z.string(),
            doorsOpenAt: z.string().nullable().optional(),
            time: z.string().nullable().optional(),
            purchaseAtHref: z.string().nullable().optional(),
            state: named,
          }),
        ),
        meta: z.object({ description: z.string().nullable().optional() }).nullable().optional(),
      }),
    ),
  }),
  needs: { page: { value: "1" }, limit: { value: "200" } },
});
