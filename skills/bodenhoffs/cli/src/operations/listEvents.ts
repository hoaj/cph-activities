// From captures/event-list/GET-events.shape.json: the events page itself, server-rendered, carries the whole season's
// calendar as inline JSON (script[data-ev-data]), one entry per dated event, and a carousel of cards for the next
// ones whose backs hold their text.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

const text = z.string().nullable().optional();
const event = z.object({
  id: z.number() /* the dated event's own id: two dates of one product are two ids */,
  titel: text,
  sted: text /* "SaunaYard, Otto Busses Vej 7X, København SV", or empty */,
  start: text /* 2026-12-31T10:00, Copenhagen time */,
  slut: text,
  pris: z.number().nullable().optional(),
  enhed: text /* "person", or empty */,
  ledige: z.number().nullable().optional(),
  status: text /* open, soldout */,
  maerkat: text /* the category: Løb og træning, Saunagus, Krummeklub, Strikkeklub, Kursus */,
  link: text /* a ticket page on another site, or empty */,
});

export default defineOperation({
  name: "GET /events",
  effect: "read",
  rest: { method: "GET", path: "/events" },
  html: {
    fields: {
      calendar: { css: "script[data-ev-data]", json: true },
      cards: {
        each: "article.v2-ev-card",
        in: "#main-content",
        fields: {
          id: { css: ":scope", attr: "data-event-id" },
          text: { css: ".v2-ev-card-back .v2-ev-card-text", lines: true },
        },
      },
    },
  },
  variables: z.object({}),
  response: z
    .object({
      calendar: z.object({ events: z.array(event) }),
      cards: z.array(z.object({ id: z.string().nullable(), text: z.array(z.string()).nullable() })),
    })
    .superRefine((page, ctx) => {
      // An empty calendar is an empty list; entries none of which can be read are a changed layout.
      if (page.calendar.events.length > 0 && !page.calendar.events.some((e) => toRow(e, null) !== null)) {
        ctx.addIssue({ code: "custom", path: ["calendar", "events"], message: "no event in the calendar has a title and a start" });
      }
    }),
});
