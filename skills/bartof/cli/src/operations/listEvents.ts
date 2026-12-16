// From captures/event-list/GET-root.shape.json: the front page itself, server-rendered, carries the
// whole programme ("Program / Arrangementer på Bartof Café"). Each event is a div.accordionButton
// (an h3 "15.12.2026 · 20.00 · Gratis", then the title, and for a paid event a ticket button that
// opens Billetto) followed by its div.accordionContent with the text. The page has no event pages
// and no ids. WordPress's REST API has the posts, but neither their dates nor their prices.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

const button = z.object({
  // the h3's line, then the title's
  lines: z.array(z.string()).nullable(),
  ticket: z.string().nullable(),
});
const content = z.object({ text: z.array(z.string()).nullable() });

export default defineOperation({
  name: "GET /",
  effect: "read",
  rest: { method: "GET", path: "/" },
  html: {
    fields: {
      buttons: {
        each: "div.accordionButton",
        in: "div.accordionWrapper", // on the page even with no events
        fields: {
          lines: { css: ":scope", lines: true },
          ticket: { css: '[onclick*="window.open"]', attr: "onclick" },
        },
      },
      contents: {
        each: "div.accordionContent",
        in: "div.accordionWrapper",
        fields: { text: { css: ".accordionText", lines: true } },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ buttons: z.array(button), contents: z.array(content) }).superRefine((page, ctx) => {
    // Every event has its text right after it: two counts that differ are a changed layout.
    if (page.buttons.length !== page.contents.length) {
      ctx.addIssue({ code: "custom", path: ["contents"], message: "not one text per event" });
    }
    // An empty programme is an empty list; entries none of which can be read are a changed layout.
    if (page.buttons.length > 0 && !page.buttons.some((b) => toRow(b, null) !== null)) {
      ctx.addIssue({ code: "custom", path: ["buttons"], message: "no event on the front page has a date and a title" });
    }
  }),
});
