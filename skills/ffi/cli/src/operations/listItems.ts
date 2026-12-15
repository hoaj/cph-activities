// From captures/event-list/GET-api-event-calendar-v1-sources-id-items.shape.json: the events behind the
// occurrences, by id: name, the text (HTML, as the widget's popup shows it), the event types and the places.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { SOURCE_ID } from "../lib/events";

export default defineOperation({
  name: "GET /api/event-calendar/v1/sources/:id/items",
  effect: "read",
  rest: { method: "GET", path: "/api/event-calendar/v1/sources/:id/items", query: (v) => ({ ids: v.ids }) },
  variables: z.object({
    id: z.string().min(1),
    // Event ids, comma-separated.
    ids: z.string().min(1),
  }),
  response: z.object({
    payload: z.array(
      z.object({
        id: z.string().min(1),
        name: z.string(),
        description: z.string().nullable().optional(),
        isHidden: z.boolean().optional(),
        isAllDay: z.boolean().optional(),
        eventTypeIds: z.array(z.string()).nullable().optional(),
        locationIds: z.array(z.string()).nullable().optional(),
      }),
    ),
  }),
  needs: {
    id: { value: SOURCE_ID },
    ids: { from: "GET /api/event-calendar/v1/sources/:id/query", pick: (r) => r.payload.past[0]?.eventId ?? (Object.values(r.payload.upcoming).flat() as { eventId: string }[])[0]?.eventId },
  },
});
