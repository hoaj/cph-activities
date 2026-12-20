// From captures/event-list/GET-root.shape.json: the front page itself, server-rendered by WordPress, carries the
// whole programme, one article per event with schema.org fields in it. An event has no page of its own that the
// programme links to; its text is in the article.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

const event = z.object({
  id: z.string().nullable() /* event-8239 */,
  meta: z.string().nullable() /* 08.01.2027 NATKLUB */,
  title: z.string().nullable(),
  start: z.string().nullable() /* 20270108 20:00, or the day alone */,
  doors: z.string().nullable(),
  price: z.string().nullable() /* 160, or empty */,
  info: z.string().nullable() /* what stands where the ticket link would */,
  ticket: z.string().nullable(),
  text: z.array(z.string()).nullable(),
});

export default defineOperation({
  name: "GET /",
  effect: "read",
  rest: { method: "GET", path: "/" },
  html: {
    fields: {
      events: {
        each: "article.event",
        in: "#events",
        fields: {
          id: { css: ".event-content", attr: "id" },
          meta: ".event-meta",
          title: ".event-title",
          start: { css: 'meta[itemprop="startDate"]', attr: "content" },
          doors: { css: 'meta[itemprop="doorTime"]', attr: "content" },
          price: { css: 'meta[itemprop="price"]', attr: "content" },
          info: ".event-ticket-info",
          ticket: { css: "a.event-ticket-link", attr: "href" },
          text: { css: ".event-description", lines: true },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ events: z.array(event) }).superRefine((page, ctx) => {
    // An empty programme is an empty list; entries none of which can be read are a changed layout.
    if (page.events.length > 0 && !page.events.some((e) => toRow(e) !== null)) {
      ctx.addIssue({ code: "custom", path: ["events"], message: "no event on the front page has an id, a date and a title" });
    }
  }),
});
