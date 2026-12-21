// From captures/event-list/GET-copenhagen-events.shape.json: the Copenhagen bar's events page, server-rendered by
// WordPress (Elementor), with one tile per upcoming event: its title, and its start as "2026-12-23 19:00:00".
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

const event = z.object({
  id: z.string().nullable() /* post-1913 */,
  title: z.string().nullable(),
  texts: z.array(z.string().nullable()) /* the title again, and the start */,
});

export default defineOperation({
  name: "GET /copenhagen/events/",
  effect: "read",
  rest: { method: "GET", path: "/copenhagen/events/" },
  html: {
    fields: {
      // the list's own settings, with its number of pages; Elementor leaves the list out when it has nothing to show
      list: { css: "#events .ecs-posts", attr: "data-settings" },
      events: {
        // the type is the Copenhagen bar's: an event of another Kappa Bar is not one of these
        each: "article.type-event---copenhagen",
        in: "#events",
        fields: {
          id: { css: ":scope", attr: "id" },
          title: ".elementor-heading-title",
          texts: { css: ".elementor-widget-text-editor", all: true },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ list: z.string().nullable(), events: z.array(event) }).superRefine((page, ctx) => {
    // No list is an empty programme; a list none of whose tiles can be read is a changed layout.
    if ((page.list !== null || page.events.length > 0) && !page.events.some((e) => toRow(e) !== null)) {
      ctx.addIssue({ code: "custom", path: ["events"], message: "no event on the events page has an id, a date and a title" });
    }
  }),
});
