// From captures/event-list/GET-classes.shape.json: a studio's public schedule at YOGO, every class from startDate to
// endDate (both included), with its class type, its room and how many have signed up. `client` names the studio; its
// own app (https://<studio>.yogo.dk) sends the same through its origin instead.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const cls = z.object({
  id: z.number(),
  date: z.string() /* 2026-12-22 */,
  start_time: z.string() /* 18:00, the studio's time: Europe/Copenhagen */,
  end_time: z.string().nullish(),
  subtitle: z.string().nullish(),
  seats: z.number(),
  cancelled: z.boolean().nullish(),
  free: z.boolean().nullish(),
  archived: z.union([z.boolean(), z.number()]).nullish(),
  studio_attendance_enabled: z.boolean().nullish(),
  class_type_id: z.number(),
  class_type: z.object({ id: z.number(), name: z.string(), description: z.string().nullish() }).nullish(),
  room: z.object({ name: z.string().nullish() }).nullish(),
  signup_count: z.number().nullish(),
});

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

export default defineOperation({
  name: "GET /classes",
  effect: "read",
  rest: {
    method: "GET",
    path: "/classes",
    query: (v) => ({ client: v.client, startDate: v.startDate, endDate: v.endDate, "populate[]": ["class_type", "room", "signup_count"] }),
  },
  variables: z.object({ client: z.string().regex(/^\d+$/), startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  response: z.object({ classes: z.array(cls) }).superRefine(({ classes }, ctx) => {
    // An empty week is an empty list; classes none of which has a name and a start are a changed answer.
    if (classes.length > 0 && !classes.some((c) => c.class_type?.name.trim() && /^\d\d:\d\d$/.test(c.start_time))) {
      ctx.addIssue({ code: "custom", path: ["classes"], message: "no class has a class type's name and a start time" });
    }
  }),
  needs: { client: { value: "1172" }, startDate: { value: day(0) }, endDate: { value: day(7) } },
});
