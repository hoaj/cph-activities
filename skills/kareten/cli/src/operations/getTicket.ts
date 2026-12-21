// From captures/event-list/GET-tickets-id.shape.json: an event's own page, the only place with its time, its text
// (where a sold-out one says UDSOLGT, and a price may stand) and its ticket link.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { cardOf } from "../lib/events";

export default defineOperation({
  name: "GET /tickets/:id/",
  effect: "read",
  rest: { method: "GET", path: "/tickets/:id/" },
  html: {
    fields: {
      title: ".ticket_title",
      category: ".ticket_date_info.category",
      time: ".ticket_date_info.time",
      ticket: { css: ".ticket_date_info.ticket a", attr: "href" },
      text: { css: ".ticket_description", lines: true },
    },
  },
  variables: z.object({ id: z.string().regex(/^[a-z0-9-]+$/) }),
  response: z.object({
    title: z.string().min(1),
    category: z.string().nullable(),
    time: z.string().nullable() /* 17:30 */,
    ticket: z.string().nullable(),
    text: z.array(z.string()),
  }),
  needs: {
    id: {
      from: "GET /da/kalender/",
      pick: (r: { events: Parameters<typeof cardOf>[0][] }) => r.events.map((c) => cardOf(c)?.slug).find(Boolean),
    },
  },
});
