// From captures/event-list/GET-events-kalender.shape.json: the calendar page itself, server-rendered by
// a WordPress shortcode. One load carries the soonest coming events with their whole text, so the
// command reads no other page.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { cardsOf, toRow } from "../lib/events";

// Each field may be missing on one odd card: such a card is counted as unreadable, never a failed list.
const entry = z.object({
  // "cA-m" on a month heading, "cA-r …" on a card
  kind: z.string().nullable(),
  // a month heading's text ("december 2026"); on a card its whole text, which is not read
  text: z.string().nullable(),
  day: z.string().nullable(),
  month: z.string().nullable(),
  title: z.string().nullable(),
  when: z.string().nullable(),
  // null: the card has no text
  lines: z.array(z.string()).nullable(),
  notes: z.array(z.string()),
  ticketHref: z.string().nullable(),
});

export default defineOperation({
  name: "GET /events-kalender/",
  effect: "read",
  rest: { method: "GET", path: "/events-kalender/" },
  html: {
    fields: {
      // Month headings and cards in page order: a card shows its day and month, the year only the heading above it.
      entries: {
        each: ".cA-m, .cA-r",
        in: ".csa-cal",
        fields: {
          kind: { css: ":scope", attr: "class" },
          text: ":scope",
          day: ".cA-d b",
          month: ".cA-d span",
          title: ".cA-t h3",
          when: ".cA-t p",
          lines: { css: ".cA-ii", lines: true },
          // A programme line's note ("Letøvet niveau · solo") is a span the line's text runs into.
          notes: { css: ".cA-px span", all: true },
          ticketHref: { css: "a.cA-b", attr: "href" },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ entries: z.array(entry) }).superRefine((page, ctx) => {
    // Cards none of which can be read are a changed layout; no card at all is a calendar with nothing coming.
    const cards = cardsOf(page.entries);
    if (cards.length > 0 && !cards.some((c) => toRow(c) !== null)) {
      ctx.addIssue({ code: "custom", path: ["entries"], message: "no card on the calendar page has a title and a date under a month heading" });
    }
  }),
});
