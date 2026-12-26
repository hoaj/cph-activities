// From captures/event-list/GET-events.shape.json: the brewery's events page, server-rendered by WordPress, with one block
// per upcoming event, months ahead. An event has no page of its own.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

const event = z.object({
  id: z.string().nullable() /* the event's post, and its block's anchor on the page */,
  start: z.string().nullable() /* 29/01/2027 - 17:00 */,
  title: z.string().nullable(),
  price: z.string().nullable() /* Fri entré, 40kr., 185, Fra 399kr */,
  text: z.array(z.string()).nullable(),
  ticket: z.string().nullable() /* https://billet.eventbilletten.dk/event/<slug> */,
});

export default defineOperation({
  name: "GET /events/",
  effect: "read",
  rest: { method: "GET", path: "/events/" },
  html: {
    fields: {
      events: {
        each: ".jet-listing-grid__item",
        in: ".jet-listing-grid",
        fields: {
          id: { css: ":scope", attr: "data-post-id" },
          start: ".jet-listing-dynamic-field__content",
          title: "h3.elementor-heading-title",
          price: ".billede .elementor-heading-title",
          text: { css: ".elementor-widget-text-editor", lines: true },
          ticket: { css: "a.elementor-button-link", attr: "href" },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ events: z.array(event) }).superRefine((page, ctx) => {
    // Events none of which can be read are a changed layout.
    if (page.events.length > 0 && !page.events.some((e) => toRow(e) !== null)) {
      ctx.addIssue({ code: "custom", path: ["events"], message: "no event on the page has an id, a date and a title" });
    }
  }),
});
