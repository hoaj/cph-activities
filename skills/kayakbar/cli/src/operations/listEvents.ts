// From captures/event-list/GET-wp-json-wp-v2-events.shape.json: WordPress's own REST list of the bar's events, the
// same posts its events page (/events/) shows, each with its start (`acf.dato_og_tid`, Copenhagen time), its price and
// its text. One request: the bar has a few dozen events at a time, and WordPress gives at most 100 a page.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

const event = z.object({
  id: z.number(),
  link: z.string().nullish(),
  title: z.object({ rendered: z.string() }),
  // HTML, with the "Pris: 100,-" line and the ticket link in it
  content: z.object({ rendered: z.string().nullish() }).nullish(),
  acf: z.object({ dato_og_tid: z.string().nullish() /* 2026-12-23 12:00:00 */, price: z.string().nullish() /* 150, or empty */ }).nullish(),
});

export default defineOperation({
  name: "GET /wp-json/wp/v2/events",
  effect: "read",
  rest: { method: "GET", path: "/wp-json/wp/v2/events", query: (v) => ({ per_page: v.per_page, _fields: v._fields }) },
  variables: z.object({ per_page: z.string(), _fields: z.string() }),
  needs: { per_page: { value: "100" }, _fields: { value: "id,link,title,content,acf" } },
  response: z.array(event).superRefine((events, ctx) => {
    // An empty list is an empty programme; events none of which can be read are a changed site.
    if (events.length > 0 && !events.some((e) => toRow(e) !== null)) {
      ctx.addIssue({ code: "custom", path: [], message: "no event in the list has a start and a title" });
    }
  }),
});
