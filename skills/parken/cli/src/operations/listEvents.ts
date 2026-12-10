// From captures/event-list/GET-kalender.shape.json: the calendar page itself, server-rendered by
// Webflow. One load carries every coming event, so the command reads no event page.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

// Each field may be missing on one odd card: such a card is counted as unreadable, never a failed list.
const card = z.object({
  href: z.string().nullable(),
  title: z.string().nullable(),
  when: z.string().nullable(),
});

export default defineOperation({
  name: "GET /kalender",
  effect: "read",
  rest: { method: "GET", path: "/kalender" },
  html: {
    fields: {
      cards: {
        // Webflow's own item class, which a redesign of the card keeps.
        each: ".w-dyn-item",
        // Webflow's list wrapper: on the page also when it has no events (then with its "empty" note).
        in: ".collection-list-wrapper",
        fields: {
          href: { css: "a.button-preview-begivenhed", attr: "href" },
          title: ".heading-begivenhed",
          when: ".dato-begivenhed",
        },
      },
      // Webflow's note in a list with no items; null while the list has items.
      empty: ".collection-list-wrapper .w-dyn-empty",
    },
  },
  variables: z.object({}),
  response: z.object({ cards: z.array(card), empty: z.string().nullable() }).superRefine((page, ctx) => {
    // An empty calendar is a real answer only with Webflow's empty note: no card without it is a changed layout.
    if (page.cards.length === 0 && page.empty === null) {
      ctx.addIssue({ code: "custom", path: ["cards"], message: "the calendar page has neither event cards nor its empty-list note" });
    }
    // Cards none of which can be read are a changed layout too.
    if (page.cards.length > 0 && !page.cards.some((c) => toRow(c) !== null)) {
      ctx.addIssue({ code: "custom", path: ["cards"], message: "no card on the calendar page has a title, a link and a date" });
    }
  }),
});
