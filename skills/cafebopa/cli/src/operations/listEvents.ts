// From captures/event-list/GET-events.shape.json: the events page, rendered by Framer on its server, carries the café's
// list of events, one card per item of its CMS (a title, a meta line with the day or the period and the hours, a text).
// The site has no JSON feed: Framer's CMS data reaches the browser only in its own binary format.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

// Framer's class names change with every publish; the layer names the designer gave (data-framer-name) do not.
const TEXT = '[data-framer-component-type="RichTextContainer"]';
const FIRST = `[data-framer-name="Content"] > ${TEXT}:first-child`;

const card = z.object({
  href: z.string().nullable() /* ./events/<slug> */,
  title: z.string().nullable(),
  meta: z.array(z.string()) /* the day or period, and the hours */,
  text: z.array(z.string()).nullable(),
});

export default defineOperation({
  name: "GET /events",
  effect: "read",
  rest: { method: "GET", path: "/events" },
  html: {
    fields: {
      events: {
        each: 'a[data-framer-name="Blog Item"]',
        in: 'section[data-framer-name="Blog Section"]',
        fields: {
          href: { css: ":scope", attr: "href" },
          title: FIRST,
          meta: { css: `[data-framer-name="Meta"] ${TEXT}`, all: true },
          text: { css: `${FIRST} ~ ${TEXT}`, lines: true },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ events: z.array(card) }).superRefine((page, ctx) => {
    // An empty list is an empty list; cards none of which has a title and a meta line are a changed layout.
    if (page.events.length > 0 && !page.events.some((e) => e.title && e.meta.length > 0)) {
      ctx.addIssue({ code: "custom", path: ["events"], message: "no card on the events page has a title and a meta line" });
    }
  }),
});
