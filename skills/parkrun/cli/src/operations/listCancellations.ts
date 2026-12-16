// From the country's "Upcoming cancellations" page (/cancellations/), read as HTML: the next three weeks' cancelled
// events, as a heading per day ("Saturday, 19 December 2026") over a list of links to the events, or the word "None!".
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

export default defineOperation({
  name: "GET /cancellations/",
  effect: "read",
  rest: { method: "GET", path: "/cancellations/" },
  html: {
    fields: {
      // The whole block's text: says "None!" when nothing is cancelled.
      text: "#mainleft",
      days: { css: "#mainleft > h2", all: true },
      lists: {
        each: "ul",
        in: "#mainleft",
        fields: { events: { css: "li a", attr: "href", all: true } },
      },
    },
  },
  variables: z.object({}),
  response: z.object({
    text: z.string().min(1),
    days: z.array(z.string()),
    lists: z.array(z.object({ events: z.array(z.string()) })),
  }),
});
