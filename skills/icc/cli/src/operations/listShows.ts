// From captures/event-list/GET-shows.shape.json: the shows page itself, server-rendered. One load
// carries every coming show of the theatre, so the command reads no show page. The page's class names
// carry a build hash (`_ProductCard_a5y5i_3`), so the selectors match on the stable part before it.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

// Each field may be missing on one odd card: such a card is counted as unreadable, never a failed list.
const card = z.object({
  href: z.string().nullable(),
  title: z.string().nullable(),
  // the start and the end, as UTC instants
  times: z.array(z.string().nullable()),
  venue: z.string().nullable(),
  // "SOLD OUT", "WAITLIST", "3 tickets left", or none
  overlay: z.string().nullable(),
  // null: the card has no description
  lines: z.array(z.string()).nullable(),
});

export default defineOperation({
  name: "GET /shows",
  effect: "read",
  rest: { method: "GET", path: "/shows" },
  html: {
    fields: {
      cards: {
        each: '[class*="_ProductCard_"]',
        // the list right after the venue filter, on the page even when it lists no show
        in: '[class*="_venueFilter_"] + div',
        fields: {
          href: { css: "h3 a", attr: "href" },
          title: "h3 a",
          times: { css: '[class*="_time_"] time', attr: "datetime", all: true },
          venue: 'aside a > div:not([class*="_EventDateTime_"])',
          overlay: '[class*="_overlay_"]',
          lines: { css: '[class*="_description_"]', lines: true },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ cards: z.array(card) }),
});
