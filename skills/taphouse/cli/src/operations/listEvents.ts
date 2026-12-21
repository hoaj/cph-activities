// From captures/event-list/GET-events.shape.json: the events page, server-rendered from the bar's Facebook events,
// carries every upcoming event as a card. An event has no page of its own on the site; its text is in the card.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const event = z.object({
  id: z.string().nullable() /* event-<card id> */,
  title: z.string().nullable(),
  time: z.string().nullable() /* Kl. 20.00 */,
  text: z.string().nullable(),
  dayParts: z.array(z.string()) /* [mandag, dec] */,
  day: z.string().nullable() /* 21. */,
  links: z.array(z.string()) /* the ticket shop, the Facebook event */,
});

export default defineOperation({
  name: "GET /events",
  effect: "read",
  rest: { method: "GET", path: "/events" },
  html: {
    fields: {
      events: {
        each: "div.event-card",
        in: ".section_events", // the upcoming events' section, under its heading
        fields: {
          id: { css: ":scope", attr: "id" },
          title: ".event-description_inner h5",
          time: ".event-description_inner .text-size-small",
          text: ".event-description",
          dayParts: { css: ".event-date_container h6", all: true },
          day: ".event-date_container h2",
          links: { css: ".eventButtons a", attr: "href", all: true },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ events: z.array(event) }).superRefine((page, ctx) => {
    // An empty list is an empty list; cards none of which can be read are a changed layout.
    const now = today();
    if (page.events.length > 0 && !page.events.some((e) => toRow(e, now) !== null)) {
      ctx.addIssue({ code: "custom", path: ["events"], message: "no card on the events page has an id, a day and a title" });
    }
  }),
});
