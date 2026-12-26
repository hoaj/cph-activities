// From captures/event-list/GET-id-id-id.shape.json: a course's page, for what the search lacks: the place's name and
// postcode, from its schema.org Event, and the text, whose lines that Event runs together.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { pathOf } from "../lib/events";
import searchCourses from "./searchCourses";

const text = z.string().nullish();
const segment = z.string().regex(/^[a-z0-9-]+$/);
const first = (r: { cards: { url: string }[] }) => r.cards.map((c) => pathOf(c.url)).find((p) => p !== null);

export default defineOperation({
  name: "GET /:category/:kind/:slug",
  effect: "read",
  rest: { method: "GET", path: "/:category/:kind/:slug" },
  html: { fields: { ld: { css: 'script[type="application/ld+json"]', json: true }, text: { css: "h1 + .prose", lines: true } } },
  variables: z.object({ category: segment, kind: segment, slug: segment }),
  response: z.object({
    ld: z.object({
      Event: z
        .array(
          z.object({
            location: z.array(z.object({ name: text, address: z.object({ streetAddress: text, postalCode: text, addressLocality: text }).nullish() })).nullish(),
          }),
        )
        .min(1),
    }),
    text: z.array(z.string()).nullable(),
  }),
  needs: {
    category: { from: searchCourses.name, pick: (r) => first(r)?.category },
    kind: { from: searchCourses.name, pick: (r) => first(r)?.kind },
    slug: { from: searchCourses.name, pick: (r) => first(r)?.slug },
  },
});
