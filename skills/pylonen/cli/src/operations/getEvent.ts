// From captures/event-list/GET-events-id.shape.json: one event's page, the only place with its end, entrance, organiser and text.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { slugOf } from "../lib/events";

export default defineOperation({
  name: "GET /events/:id/",
  effect: "read",
  rest: { method: "GET", path: "/events/:id/" },
  html: {
    fields: {
      title: "h1#pylonen-event-title",
      // Date, Time, Organiser, Entrance: each a <dt> and its <dd>; the times also as <time datetime>
      details: {
        each: "dl.pylonen-event-details > div",
        in: "article.pylonen-event",
        fields: { label: "dt", value: "dd", times: { css: "dd time", attr: "datetime", all: true } },
      },
      description: { css: ".pylonen-event-description", lines: true },
      links: {
        each: ".pylonen-event-description a",
        in: "article.pylonen-event",
        fields: { text: { css: ":scope", lines: true }, href: { css: ":scope", attr: "href" } },
      },
    },
  },
  variables: z.object({ id: z.string().min(1) }),
  response: z.object({
    title: z.string().min(1),
    details: z.array(z.object({ label: z.string().nullable(), value: z.string().nullable(), times: z.array(z.string().nullable()) })),
    description: z.array(z.string()).nullable(),
    links: z.array(z.object({ text: z.array(z.string()).nullable(), href: z.string().nullable() })),
  }),
  needs: {
    id: {
      from: "GET /events/",
      pick: (r: { items: { link: string | null }[] }) => r.items.map((i) => slugOf(i.link)).find(Boolean),
    },
  },
});
