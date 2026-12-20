// From captures/event-list/GET-kalender.shape.json: the calendar page is server-rendered by Nuxt and carries what it
// shows as data too, in script#__NUXT_DATA__, with full dates and the window the page covers (today and a month on).
// The HTML has neither the year nor the window. The button that loads more is not used: a month is enough.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { findObject } from "../lib/nuxt";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const calendar = z.object({
  window: z.object({ from: isoDate, to: isoDate }),
  hasMore: z.boolean(),
  dates: z.array(
    z.object({
      id: z.string().regex(/^\d{1,2}\/\d{1,2}\/\d{4}$/) /* month/day/year */,
      events: z.array(
        z.object({
          title: z.string().min(1),
          link: z.object({ url: z.string().min(1) }).nullish(),
          // a start and how long it lasts ("1 time"); none for what is on all day
          entries: z.array(z.object({ key: z.string(), value: z.string().nullish() })).nullish(),
          timeframes: z.array(z.string().nullish()).nullish(),
          description: z.string().nullish(),
          tags: z.array(z.string()).nullish(),
          specialTag: z.string().nullish(),
        }),
      ),
    }),
  ),
});

export type Calendar = z.infer<typeof calendar>;

export default defineOperation({
  name: "GET /kalender",
  effect: "read",
  rest: { method: "GET", path: "/kalender" },
  html: { fields: { data: { css: "script#__NUXT_DATA__", json: true } } },
  variables: z.object({}),
  response: z.object({ data: z.array(z.unknown()) }).transform((page, ctx): Calendar => {
    const found = findObject(page.data, ["dates", "window", "hasMore"]);
    if (!found) {
      ctx.addIssue({ code: "custom", path: ["calendar"], message: "the page's data holds no calendar" });
      return z.NEVER;
    }
    const parsed = calendar.safeParse(found);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", path: ["calendar", ...issue.path], message: issue.message });
      return z.NEVER;
    }
    return parsed.data;
  }),
});
