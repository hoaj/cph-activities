// From captures/event-list/GET-event-id.shape.json: the event's own page, server-rendered by WordPress: the post's
// id (its shortlink), the date, start and price again, the programme of the evening, the text and the ticket buttons.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { listedOf, slugOf } from "../lib/events";

export default defineOperation({
  name: "GET /event/:id/",
  effect: "read",
  rest: { method: "GET", path: "/event/:id/" },
  html: {
    fields: {
      shortlink: { css: 'link[rel="shortlink"]', attr: "href" },
      tags: { css: ".event-content-container .event-tags span", all: true },
      info: { css: ".event-content-container .event-info > span", all: true } /* Start19:00, pris125 DKK, gratis */,
      excerpt: { css: ".event-content-container .event-excerpt", lines: true },
      detail: { css: ".event-detail", lines: true },
      cta: {
        each: ".event-cta a",
        in: ".event-content-container",
        fields: { href: { css: ":scope", attr: "href" }, text: ":scope" },
      },
    },
  },
  variables: z.object({ id: z.string().regex(/^[^/?#\s]+$/) }),
  response: z.object({
    shortlink: z.string().nullable(),
    tags: z.array(z.string()).min(1),
    info: z.array(z.string()),
    excerpt: z.array(z.string()).nullable(),
    detail: z.array(z.string()).nullable(),
    cta: z.array(z.object({ href: z.string().nullable(), text: z.string().nullable() })),
  }),
  needs: {
    id: {
      from: "POST /wp-admin/admin-ajax.php",
      pick: (r: { events: Parameters<typeof listedOf>[0][] }) => r.events.map((e) => (listedOf(e) && listedOf(e) !== "unreadable" ? slugOf(e.url) : null)).find(Boolean),
    },
  },
});
