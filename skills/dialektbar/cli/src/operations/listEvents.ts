// From the first capture of event-list (the one in captures/ was taken with no upcoming events): the events page, server-rendered by WordPress, carries the bar's
// upcoming events in one table that a plugin of its own fills from its Untappd venue page, one row per event with
// its start (with the offset) and its whole text. The page's Event JSON-LD holds the same events with the text cut
// short; The Events Calendar's REST route answers 404.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

const event = z.object({
  id: z.string().nullable() /* event-row-1008331 */,
  title: z.string().nullable(),
  start: z.string().nullable() /* 2026-12-22T19:30:00+01:00 */,
  text: z.array(z.string()).nullable(),
});

export default defineOperation({
  name: "GET /events/",
  effect: "read",
  rest: { method: "GET", path: "/events/" },
  html: {
    fields: {
      events: {
        each: "tr",
        // With no upcoming events the site puts this note in the table's place.
        in: ".dum-events, body:not(:has(.dum-events)) p.dum-no-events",
        fields: {
          id: { css: ":scope", attr: "id" },
          title: ".name",
          start: { css: "time", attr: "datetime" },
          text: { css: "td.description", lines: true },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ events: z.array(event) }).superRefine((page, ctx) => {
    // An empty table or the note of no events is an empty list; rows none of which can be read are a changed layout.
    if (page.events.length > 0 && !page.events.some((e) => toRow(e) !== null)) {
      ctx.addIssue({ code: "custom", path: ["events"], message: "no row of the events table has an id, a start and a title" });
    }
  }),
});
