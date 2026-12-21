// From captures/event-list/GET-events.shape.json: the events page itself, server-rendered by WordPress (WPBakery),
// one text block per event: its kind and date in an h6, its title in an h2, its text, and the button to the tickets.
// The ordinary film programme is another page, and the ticket shop another host: neither is read.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRows } from "../lib/events";
import { copenhagenToday } from "../lib/today";

const block = z.object({
  kicker: z.string().nullable() /* FORPREMIERE / 6. JANUAR KL. 19:00 */,
  title: z.string().nullable(),
  text: z.array(z.string()),
  button: z.string().nullable() /* Køb billetter her */,
  link: z.string().nullable(),
});

export default defineOperation({
  name: "GET /events/",
  effect: "read",
  rest: { method: "GET", path: "/events/" },
  html: {
    fields: {
      blocks: {
        each: ".wpb_text_column",
        in: ".edgtf-page-content-holder",
        fields: {
          kicker: "h6",
          title: "h2",
          text: { css: "p, li", all: true },
          button: "a.edgtf-btn .edgtf-btn-text",
          link: { css: "a.edgtf-btn", attr: "href" },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ blocks: z.array(block) }).superRefine((page, ctx) => {
    // The page always has its standing blocks (Pitchblack Playback, the book club), also with no event on.
    if (!page.blocks.some((b) => b.kicker && b.title)) {
      ctx.addIssue({ code: "custom", path: ["blocks"], message: "no block on the events page has a heading and a title" });
    }
    const rows = page.blocks.map((b) => toRows(b, copenhagenToday()));
    if (rows.includes(null) && !rows.some((r) => r?.length)) {
      ctx.addIssue({ code: "custom", path: ["blocks"], message: "no event on the events page has a date and a title" });
    }
  }),
});
