// From captures/event-list/GET-id.shape.json: a talk's own page, with its day with the year, hours, place, price and text.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { cardOf, type Item } from "../lib/events";

export default defineOperation({
  name: "GET /:slug",
  effect: "read",
  rest: { method: "GET", path: "/:slug" },
  html: {
    fields: {
      title: '[role="main"] h1',
      texts: { each: "p.bodytext", in: '[role="main"]', fields: { lines: { css: ":scope", lines: true } } },
      ticket: { css: '[role="main"] a.button', attr: "href" },
    },
  },
  variables: z.object({ slug: z.string().regex(/^[a-z0-9-]+$/) }),
  response: z.object({
    title: z.string().min(1),
    texts: z.array(z.object({ lines: z.array(z.string()) })).min(1),
    ticket: z.string().nullable() /* https://place2book.com/da/sw2/sales/<id>, when tickets are sold ahead */,
  }),
  needs: {
    slug: { from: "GET /", pick: (r: { season: string; talks: Item[] }) => r.talks.map((t) => cardOf(t, r.season)?.slug).find(Boolean) },
  },
});
