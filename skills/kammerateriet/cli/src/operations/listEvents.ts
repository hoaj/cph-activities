// From captures/event-list/GET-kalender.shape.json: the calendar page of Kammerateriet and Bogholderiet, server-rendered
// by WordPress, with one article per upcoming event, months ahead. The events are the bars' Facebook events.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

const event = z.object({
  id: z.string().nullable() /* kam-event-description-<Facebook's event number>-short */,
  meta: z.string().nullable() /* Mandag d. 28. december 2026 · kl. 19.30 · På Bogholderiet */,
  title: z.string().nullable(),
  text: z.string().nullable(),
  // only when Facebook gives the event a place of its own: its name, its address, or both
  location: z.string().nullable(),
  // the bar whose tables the event's booking form books
  booking: z.string().nullable(),
});

export default defineOperation({
  name: "GET /kalender/",
  effect: "read",
  rest: { method: "GET", path: "/kalender/" },
  html: {
    fields: {
      events: {
        each: "article.kam-event",
        in: "section.kam-events",
        fields: {
          id: { css: ".kam-event__description", attr: "id" },
          meta: ".kam-event__meta",
          title: ".kam-event__title",
          // the first description is the text cut short, the hidden one all of it
          text: '.kam-event__description[id$="-full"]',
          location: ".kam-event__location",
          booking: { css: ".kam-booking", attr: "data-venue" },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ events: z.array(event) }).superRefine((page, ctx) => {
    // Events none of which can be read are a changed layout.
    if (page.events.length > 0 && !page.events.some((e) => toRow(e) !== null)) {
      ctx.addIssue({ code: "custom", path: ["events"], message: "no event in the calendar has an id, a date and a title" });
    }
  }),
});
