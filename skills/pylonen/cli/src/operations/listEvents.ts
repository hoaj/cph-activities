// From captures/event-list/GET-events.shape.json: the events page lists every event, the coming ones ("Next") and the past ones.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

export default defineOperation({
  name: "GET /events/",
  effect: "read",
  rest: { method: "GET", path: "/events/" },
  html: {
    fields: {
      // Both lists, "Next" and "Past": an event that has begun moves to "Past", so reading both drops none.
      items: {
        each: "ol.pylonen-programme-list > li",
        in: "main",
        fields: {
          link: { css: "a", attr: "href" },
          start: { css: "time", attr: "datetime" },
          title: "strong",
        },
      },
      eventLinks: { css: 'main a[href*="/events/"]', attr: "href", all: true },
    },
  },
  variables: z.object({}),
  response: z.object({
    items: z.array(z.object({ link: z.string().nullable(), start: z.string().nullable(), title: z.string().nullable() })),
    eventLinks: z.array(z.string().nullable()),
  }),
});
