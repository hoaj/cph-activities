// From captures/event-list/GET-events-kalender.shape.json: the calendar page itself, server-rendered by
// a WordPress shortcode. One load carries the soonest coming events with their whole text, so the
// command reads no other page.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

// Each field may be missing on one odd card: such a card is counted as unreadable, never a failed list.
const card = z.object({
  toggleId: z.string().nullable(),
  title: z.string().nullable(),
  when: z.string().nullable(),
  // null: the card has no description
  lines: z.array(z.string()).nullable(),
  ticketHref: z.string().nullable(),
});

export default defineOperation({
  name: "GET /events-kalender/",
  effect: "read",
  rest: { method: "GET", path: "/events-kalender/" },
  html: {
    fields: {
      cards: {
        each: ".csa-ev-card",
        in: ".csa-events",
        fields: {
          toggleId: { css: "input.csa-ev-toggle", attr: "id" },
          title: "h3.csa-ev-title",
          when: ".csa-ev-date",
          lines: { css: ".csa-ev-desc", lines: true },
          ticketHref: { css: "a.csa-ev-btn", attr: "href" },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ cards: z.array(card) }).superRefine((page, ctx) => {
    // Cards none of which can be read are a changed layout; no card at all is a calendar with nothing coming.
    if (page.cards.length > 0 && !page.cards.some((c) => toRow(c) !== null)) {
      ctx.addIssue({ code: "custom", path: ["cards"], message: "no card on the calendar page has an id, a title and a date" });
    }
  }),
});
