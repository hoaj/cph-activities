// From captures/event-list/GET-rest-v1-sessions.shape.json: Inipi's active sessions, soonest first. The page asks for
// every field, the bookings and the hosts too; this asks only for what a row needs, and only for sessions open to all.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const session = z.object({
  id: z.string().min(1),
  name: z.string(),
  description: z.string().nullish(),
  date: z.string() /* 2026-12-22 */,
  time: z.string() /* 18:00:00, Copenhagen */,
  duration: z.number().nullish() /* minutes */,
  price: z.number().nullish() /* kr. for one place */,
  max_participants: z.number().nullish(),
  current_participants: z.number().nullish(),
  block_new_bookings: z.boolean().nullish(),
  location: z.string().nullish() /* Havkajakvej, Amagerstrand */,
  group_types: z.object({ is_private: z.boolean() }),
});

/** The most rows the service gives in one answer. */
export const PAGE_SIZE = 1000;

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export default defineOperation({
  name: "GET /rest/v1/sessions",
  effect: "read",
  rest: {
    method: "GET",
    path: "/rest/v1/sessions",
    query: (v) => ({
      select: "id,name,description,date,time,duration,price,max_participants,current_participants,block_new_bookings,location,group_types!inner(is_private)",
      status: "eq.active",
      "group_types.is_private": "is.false",
      date: [`gte.${v.from}`, `lte.${v.to}`],
      order: "date.asc,time.asc,id.asc",
      limit: String(PAGE_SIZE),
    }),
  },
  variables: z.object({ from: isoDate, to: isoDate }),
  response: z.array(session).superRefine((sessions, ctx) => {
    // An empty period is an empty list; sessions none of which has a name and a start are a changed answer.
    if (sessions.length > 0 && !sessions.some((s) => s.name.trim() && /^\d\d:\d\d/.test(s.time))) {
      ctx.addIssue({ code: "custom", path: [], message: "no session has a name and a start time" });
    }
  }),
  needs: { from: { value: day(0) }, to: { value: day(14) } },
});
