// From captures/event-list/GET-root.shape.json: the front page, with the season's talks: a paragraph each, with its day and
// hours, its title, which links to its page, and its speaker. The menu above links every old talk too, and is not read.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { cardOf } from "../lib/events";

export default defineOperation({
  name: "GET /",
  effect: "read",
  rest: { method: "GET", path: "/" },
  html: {
    fields: {
      season: '[role="main"] h1',
      talks: {
        each: "p.bodytext",
        in: '[role="main"]',
        fields: { lines: { css: ":scope", lines: true }, url: { css: "a[href]", attr: "href" } },
      },
    },
  },
  variables: z.object({}),
  response: z
    .object({
      season: z.string().min(1) /* Forårssemestret 2027: the only year in the list */,
      talks: z.array(z.object({ lines: z.array(z.string()) /* Mandag d. 25. januar kl. 19.00-21.00, … */, url: z.string().nullable() /* /<slug> */ })),
    })
    .superRefine((page, ctx) => {
      // Talks none of which can be read are a changed layout.
      if (page.talks.length > 0 && !page.talks.some((t) => cardOf(t, page.season)?.date)) {
        ctx.addIssue({ code: "custom", path: ["talks"], message: "no talk in the season's list has a day and a page" });
      }
    }),
});
