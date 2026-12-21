// From captures/event-list/GET-da-kalender.shape.json: the calendar page itself, server-rendered by WordPress, carries
// every upcoming event as a card: its post, its category, its day and name in the title, its page and its ticket link.
// The time, the text and the status are on the event's own page (getTicket).
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { cardOf } from "../lib/events";

const card = z.object({
  cls: z.string().nullable() /* elementor-post … post-7199 type-tickets … */,
  category: z.string().nullable() /* Jul og Nytår, Stand-Up, Banko, Andet */,
  title: z.string().nullable() /* 24.12.2026 – Juleaften 2026 */,
  url: z.string().nullable() /* https://kareten.dk/tickets/<slug>/ */,
  ticket: z.string().nullable() /* https://shop.kareten.dk/tickets-details/<n> */,
});

export default defineOperation({
  name: "GET /da/kalender/",
  effect: "read",
  rest: { method: "GET", path: "/da/kalender/" },
  html: {
    fields: {
      events: {
        each: "article.elementor-post",
        in: "#tikets-archive",
        fields: {
          cls: { css: ":scope", attr: "class" },
          category: { css: ":scope", attr: "data-category" },
          title: ".elementor-post__title a",
          url: { css: ".elementor-post__title a", attr: "href" },
          ticket: { css: 'a[href^="https://shop.kareten.dk/"]', attr: "href" },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ events: z.array(card) }).superRefine((page, ctx) => {
    // An empty calendar is an empty list; cards none of which can be read are a changed layout.
    if (page.events.length > 0 && !page.events.some((c) => cardOf(c) !== null)) {
      ctx.addIssue({ code: "custom", path: ["events"], message: "no card in the calendar has a post id, a dated title and a page" });
    }
  }),
});
