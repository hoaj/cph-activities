// From captures/event-list/GET-guides-denmark-copenhagen.shape.json: Salsa Vida's guide to a city is a
// server-rendered WordPress page. Its day list (#sv-list-wrapper) holds one card per event and date for the days from
// today on, each card with schema.org microdata (start, place, offer, organiser, the whole description); the page's
// JSON-LD ItemList holds the same events with the description cut short. "Load More Events" asks admin-ajax.php by
// POST for later days, which the CLI never sends. The jump-date input's value is the list's first day.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { GUIDES, toRow } from "../lib/events";

const text = z.string().nullable();
const card = z.object({
  id: text,
  title: text,
  url: text,
  start: text,
  hours: text,
  format: text,
  dances: text,
  style: text,
  freeTrait: text,
  price: text,
  currency: text,
  offerUrl: text,
  availability: text,
  status: text,
  description: text,
  venue: text,
  street: text,
  lat: text,
  lng: text,
  organiser: text,
  organiserUrl: text,
});

const meta = (css: string) => ({ css, attr: "content" });

export default defineOperation({
  name: "GET /guides/denmark/:city/",
  effect: "read",
  rest: { method: "GET", path: "/guides/denmark/:city/" },
  html: {
    fields: {
      windowStart: { css: "#sv-jump-date-input", attr: "value" },
      scripts: { css: "script:not([src])", all: true },
      events: {
        each: "article.event-card",
        in: "#sv-list-wrapper",
        fields: {
          id: { css: ":scope", attr: "data-sv-source-event-id" },
          title: ".event-title",
          url: { css: 'a[itemprop="url"]', attr: "href" },
          start: meta('meta[itemprop="startDate"]'),
          hours: ".sv-card-time-value",
          format: ".sv-guide-card-format",
          dances: { css: ":scope", attr: "data-sv-card-families-socials" },
          style: ".sv-lesson-style",
          freeTrait: ".sv-card-trait--free",
          price: meta('[itemprop="offers"] meta[itemprop="price"]'),
          currency: meta('[itemprop="offers"] meta[itemprop="priceCurrency"]'),
          offerUrl: meta('[itemprop="offers"] meta[itemprop="url"]'),
          availability: meta('[itemprop="offers"] meta[itemprop="availability"]'),
          status: meta('meta[itemprop="eventStatus"]'),
          description: meta('meta[itemprop="description"]'),
          venue: meta('[itemprop="location"] > meta[itemprop="name"]'),
          street: meta('meta[itemprop="streetAddress"]'),
          lat: meta('meta[itemprop="latitude"]'),
          lng: meta('meta[itemprop="longitude"]'),
          organiser: meta('[itemprop="organizer"] meta[itemprop="name"]'),
          organiserUrl: meta('[itemprop="organizer"] meta[itemprop="url"]'),
        },
      },
    },
  },
  variables: z.object({ city: z.string().regex(/^[a-z-]+$/) }),
  response: z
    .object({ windowStart: text, scripts: z.array(text), events: z.array(card) })
    .superRefine((page, ctx) => {
      // An empty fortnight is an empty list; cards none of which can be read are a changed layout.
      if (page.events.length > 0 && !page.events.some((e) => toRow(e) !== null)) {
        ctx.addIssue({ code: "custom", path: ["events"], message: "no event card in the guide has an id, a start, a title, a page and a postcode" });
      }
      if (!page.windowStart) ctx.addIssue({ code: "custom", path: ["windowStart"], message: "the guide no longer says which day its list begins on" });
    }),
  needs: { city: { value: GUIDES.kbh } },
});
