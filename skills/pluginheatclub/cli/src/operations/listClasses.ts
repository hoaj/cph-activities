// From captures/event-list/GET-api-customer-v1-classes.shape.json: every session at Plugin Heat Club's locations from
// one date to another (both included, Copenhagen's), with its location, its tags and the places left.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const cls = z.object({
  id: z.string().min(1),
  name: z.string(),
  start_date: z.string() /* 2026-12-28, Copenhagen */,
  start_time: z.string() /* 07:00:00, Copenhagen */,
  is_cancelled: z.boolean().nullish(),
  is_free_class: z.boolean().nullish(),
  is_remaining_spot_count_public: z.boolean().nullish(),
  available_spot_count: z.number().nullish(),
  class_tags: z.array(z.object({ id: z.string() })),
  class_type: z.object({ duration: z.number().nullish() /* minutes */, description: z.string().nullish(), is_live_stream: z.boolean().nullish() }),
  location: z.object({
    id: z.string().min(1),
    name: z.string(),
    address_line_one: z.string().nullish(),
    postal_code: z.string().nullish(),
    latitude: z.string().nullish(),
    longitude: z.string().nullish(),
  }),
});

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export default defineOperation({
  name: "GET /api/customer/v1/classes",
  effect: "read",
  rest: { method: "GET", path: "/api/customer/v1/classes", query: (v) => ({ min_start_date: v.from, max_start_date: v.to, page_size: "500" }) },
  variables: z.object({ from: isoDate, to: isoDate }),
  // next: the next page's address, null on the last one
  response: z.object({ next: z.string().nullable(), results: z.array(cls) }).superRefine(({ results }, ctx) => {
    // An empty period is an empty list; sessions none of which has a name and a start are a changed answer.
    if (results.length > 0 && !results.some((c) => c.name.trim() && /^\d\d:\d\d/.test(c.start_time))) {
      ctx.addIssue({ code: "custom", path: ["results"], message: "no session has a name and a start time" });
    }
  }),
  needs: { from: { value: day(0) }, to: { value: day(7) } },
});
