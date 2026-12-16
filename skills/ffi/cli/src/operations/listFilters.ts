// From captures/event-list/GET-api-event-calendar-v1-sources-id-query-filters.shape.json: the calendar's
// event types and places. `catalog` holds every one the calendar knows, also those no coming event uses.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { SOURCE_ID, TIME_ZONE } from "../lib/events";

const named = z.object({ id: z.string().min(1), name: z.string() });

export default defineOperation({
  name: "GET /api/event-calendar/v1/sources/:id/query/filters",
  effect: "read",
  rest: {
    method: "GET",
    path: "/api/event-calendar/v1/sources/:id/query/filters",
    query: (v) => ({ include: v.include, timeZone: v.timeZone }),
  },
  variables: z.object({
    id: z.string().min(1),
    include: z.string().min(1),
    timeZone: z.string().min(1),
  }),
  response: z.object({
    payload: z.object({
      catalog: z.object({
        eventType: z.array(named),
        location: z.array(named.extend({ address: z.string().nullable().optional() })),
      }),
    }),
  }),
  needs: {
    id: { value: SOURCE_ID },
    include: { value: "eventType,location" },
    timeZone: { value: TIME_ZONE },
  },
});
