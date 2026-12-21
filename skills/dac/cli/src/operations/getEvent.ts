// From captures/event-list/GET-begivenheder-id.shape.json: an event's own page. The box beside its text has the day, the
// hours, the price, whether it is sold out and "Kun for medlemmer"; the calendar has neither the price nor that.
import { z } from "zod";
import { calendar, calendarIn } from "../lib/calendar";
import { slugOf } from "../lib/events";
import { defineOperation } from "../runtime/operation";

export default defineOperation({
  name: "GET /begivenheder/:slug",
  effect: "read",
  rest: { method: "GET", path: "/begivenheder/:slug", query: (v) => ({ date: v.date }) },
  html: {
    fields: {
      facts: { css: "main .comp-grid-aside:has(time)", lines: true },
      prices: { each: "ul > li", in: "main .comp-grid-aside:has(time)", fields: { label: "h6", amount: "p" } },
      lines: { css: "main", lines: true },
    },
  },
  variables: z.object({ slug: z.string().min(1), date: z.string().optional() }),
  response: z.object({
    facts: z.array(z.string()).min(1),
    prices: z.array(z.object({ label: z.string().nullable(), amount: z.string().nullable() })),
    lines: z.array(z.string()).min(1),
  }),
  needs: {
    slug: {
      from: "GET /kalender",
      pick: (r: { scripts: string[] }) => calendar.parse(calendarIn(r.scripts)).events.flatMap((d) => d.items).map((i) => slugOf(i.url)).find(Boolean),
    },
  },
});
