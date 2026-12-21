// From captures/event-list/GET-kalender.shape.json: the calendar page, whose scripts carry its days (lib/calendar.ts).
// With no date it has the seven days from today; with one, that day alone, as the page's own date picker asks for it.
// Later days come to the page itself by a server action, which is no call a CLI can make.
import { z } from "zod";
import { calendar, calendarIn } from "../lib/calendar";
import { defineOperation } from "../runtime/operation";

export default defineOperation({
  name: "GET /kalender",
  effect: "read",
  rest: { method: "GET", path: "/kalender", query: (v) => ({ date: v.date }) },
  html: { fields: { scripts: { css: 'script:contains("__next_f")', all: true } } },
  variables: z.object({ date: z.string().optional() }),
  response: z.object({ scripts: z.array(z.string()) }).superRefine((page, ctx) => {
    const read = calendar.safeParse(calendarIn(page.scripts));
    for (const issue of read.error?.issues ?? []) ctx.addIssue({ code: "custom", path: ["calendar", ...issue.path], message: issue.message });
  }),
});
