// From captures/event-list/GET-calendar.shape.json: the calendar page, server-rendered by Joomla's Events
// Booking, carries every upcoming event (about a year ahead) on one page. A row has the weekday, the day and
// the month, never the year: lib/events.ts finds it from the weekday. The page's POST to /index.php is the
// page builder's own and carries none of it.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { partsOf } from "../lib/events";

const event = z.object({
  weekday: z.string().nullable(),
  day: z.string().nullable(),
  month: z.string().nullable(),
  time: z.string().nullable(),
  title: z.string().nullable(),
  href: z.string().nullable(),
  text: z.string().nullable(),
  price: z.string().nullable(),
  ticket: z.string().nullable(),
});

export default defineOperation({
  name: "GET /calendar",
  effect: "read",
  rest: { method: "GET", path: "/calendar" },
  html: {
    fields: {
      events: {
        each: ".up-event-item",
        in: ".ebm-upcoming-events",
        fields: {
          weekday: ".ebm-event-daytxt",
          day: ".ebm-event-day",
          month: ".ebm-event-month",
          time: ".ebm-event-time",
          title: "a.ebm-event-link",
          href: { css: "a.ebm-event-link", attr: "href" },
          text: ".ebm-event-short-description",
          price: ".ebm-event-price",
          ticket: { css: ".ticket_button a", attr: "href" },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ events: z.array(event) }).superRefine((page, ctx) => {
    // An empty calendar is an empty list; entries none of which can be read are a changed layout.
    if (page.events.length > 0 && !page.events.some((e) => partsOf(e) !== null)) {
      ctx.addIssue({ code: "custom", path: ["events"], message: "no event in the calendar has a weekday, a date, a title and a page" });
    }
  }),
});
