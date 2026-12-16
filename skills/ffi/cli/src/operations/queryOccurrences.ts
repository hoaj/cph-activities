// From captures/event-list/GET-api-event-calendar-v1-sources-id-query.shape.json: the widget's list of
// occurrences (one per start of a repeating event). The page itself asks in "count" mode, upcoming only;
// "range" mode (the shape the Capture's script recorded) answers every start between two dates, past
// ones too, under `past`, so a day that has begun is still whole.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { addDays, SOURCE_ID, TIME_ZONE } from "../lib/events";

// check reads a window around the day it runs (each run is a new process), so it never goes stale.
const today = new Date().toLocaleDateString("sv-SE", { timeZone: TIME_ZONE });

// type "date": an all-day start, with no clock that counts.
const when = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().nullable().optional(), type: z.string().optional() });
const occurrence = z.object({
  eventId: z.string().min(1),
  start: when,
  end: when.nullable().optional(),
  timeZone: z.string().nullable().optional(),
});

export default defineOperation({
  name: "GET /api/event-calendar/v1/sources/:id/query",
  effect: "read",
  rest: {
    method: "GET",
    path: "/api/event-calendar/v1/sources/:id/query",
    query: (v) => ({
      timeZone: v.timeZone,
      "selection[mode]": v.mode,
      "selection[from]": v.from,
      "selection[to]": v.to,
      cursor: v.cursor,
    }),
  },
  variables: z.object({
    id: z.string().min(1),
    timeZone: z.string().min(1),
    mode: z.string().min(1),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    cursor: z.string().min(1).optional(),
  }),
  response: z.object({
    payload: z.object({
      // Grouped by the widget's groupBy setting; with none, one group named "none".
      upcoming: z.record(z.string(), z.array(occurrence)),
      past: z.array(occurrence),
      pageInfo: z.object({ nextCursor: z.string().nullable(), hasNextPage: z.boolean() }),
    }),
  }),
  needs: {
    id: { value: SOURCE_ID },
    timeZone: { value: TIME_ZONE },
    mode: { value: "range" },
    from: { value: addDays(today, -7) },
    to: { value: addDays(today, 28) },
  },
});
