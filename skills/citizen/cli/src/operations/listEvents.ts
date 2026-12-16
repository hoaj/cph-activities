// From captures/event-list/GET-id.shape.json (the Capture wrote the page's path, /upcoming-events, as
// /:id): the page itself, server-rendered by Understory's storefront, carries every coming showing as
// one card in its only list, about half a year ahead. Its schema.org JSON-LD holds only the first 20,
// so the cards are read instead. The card's Book link names the showing (eventId) and its day (from);
// a card without one is read from its date line.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const card = z.object({
  title: z.string().nullable(),
  when: z.string().nullable(),
  price: z.string().nullable(),
  link: z.string().nullable(),
  book: z.string().nullable(),
  text: z.string().nullable(),
  bookDisabled: z.string().nullable(),
});

export default defineOperation({
  name: "GET /upcoming-events",
  effect: "read",
  rest: { method: "GET", path: "/upcoming-events" },
  html: {
    fields: {
      cards: {
        each: "li",
        in: "ol", // the page's only list, there even with no showings
        fields: {
          title: "article h3",
          when: "article h3 + div span",
          price: "article p",
          link: { css: 'a[href^="/experience/"]', attr: "href" },
          book: { css: 'a[href*="eventId="]', attr: "href" },
          text: "article", // the whole card, for a «Udsolgt» in place of the Book link
          bookDisabled: { css: 'a[href*="eventId="]', attr: "aria-disabled" },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ cards: z.array(card) }),
});
