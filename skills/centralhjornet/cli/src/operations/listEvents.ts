// From captures/event-list/GET-kalender.aspx.shape.json: the calendar page itself, server-rendered by the bar's CMS,
// carries the whole programme as blocks of free text in its main content field, one block a show: a date column
// (weekday, day/month, hours), a picture and the text under a heading. No show has a page of its own. The page's
// POST /Handlers/… calls are the CMS's own counters, never sent.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRows } from "../lib/events";

const block = z.object({
  id: z.string().nullable() /* site-container-289807 */,
  // søndag / 13/12 / kl. 16:00 / a note; or alle dage / 1.–24. / december / alle dage kl. 19 undtagen 24. december kl. 23
  when: z.array(z.string()).nullable(),
  title: z.string().nullable(),
  // the heading again, then the text's paragraphs
  text: z.array(z.string()).nullable(),
});

const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

export default defineOperation({
  name: "GET /kalender.aspx",
  effect: "read",
  rest: { method: "GET", path: "/kalender.aspx" },
  html: {
    fields: {
      blocks: {
        each: ".Placeholder.con-39",
        in: ".ContentField.Main",
        fields: {
          id: { css: ":scope", attr: "id" },
          when: { css: ".Textarea", lines: true },
          title: "h2",
          text: { css: ".Textarea:has(h2)", lines: true },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ blocks: z.array(block) }).superRefine((page, ctx) => {
    // An empty calendar is an empty list; blocks none of which can be read are a changed layout.
    if (page.blocks.length > 0 && !page.blocks.some((b) => toRows(b, today()).rows !== null)) {
      ctx.addIssue({ code: "custom", path: ["blocks"], message: "no block on the calendar page has a date, hours and a heading that read" });
    }
  }),
});
