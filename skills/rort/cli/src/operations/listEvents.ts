// From captures/event-list/GET-events.shape.json: the "What's on" page itself, server-rendered. Its JSON-LD
// holds every coming event with its start, end, status and ticket offer; its cards hold the same events in the
// same order with the page's id, category, price line and booking link. The command pairs the two.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

// Each field may be missing on one odd entry: such an entry is counted as unreadable, never a failed list.
const offer = z.object({
  price: z.union([z.number(), z.string()]).nullish(),
  url: z.string().nullish(),
  availability: z.string().nullish(),
});
const ldEvent = z.object({
  "@type": z.unknown().optional(),
  name: z.string().nullish(),
  startDate: z.string().nullish(),
  endDate: z.string().nullish(),
  eventStatus: z.string().nullish(),
  description: z.string().nullish(),
  offers: z.union([z.array(offer), offer]).nullish(),
});
const card = z.object({
  ev: z.string().nullable(),
  title: z.string().nullable(),
  day: z.string().nullable(),
  meta: z.string().nullable(),
  tags: z.array(z.string()),
  price: z.string().nullable(),
  book: z.string().nullable(),
});

export default defineOperation({
  name: "GET /events/",
  effect: "read",
  rest: { method: "GET", path: "/events/" },
  html: {
    fields: {
      // The page's own Event list; the other JSON-LD script is Yoast's page graph.
      ld: { css: 'script[type="application/ld+json"]:not(.yoast-schema-graph)', json: true },
      cards: {
        each: "article.rwo-row",
        in: "#rort-whats-on",
        fields: {
          ev: { css: ":scope", attr: "data-ev" },
          title: "h3.rwo-title",
          day: ".rwo-day .rwo-d",
          meta: "p.rwo-meta",
          tags: { css: ".rwo-tag", all: true },
          price: ".rwo-buy .rwo-price",
          book: { css: "a.rwo-book", attr: "href" },
        },
      },
    },
  },
  variables: z.object({}),
  // Rört always lists months ahead, so an empty list on either side is a changed page.
  response: z.object({
    ld: z.object({ "@graph": z.array(ldEvent).min(1) }),
    cards: z.array(card).min(1),
  }),
});
