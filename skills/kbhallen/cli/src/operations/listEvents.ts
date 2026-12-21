// From captures/event-list/GET-kalender.shape.json: the calendar page itself, server-rendered, lists every upcoming event about
// a year ahead, with its title, the line under it and a status button on its picture. The same page holds their day, times and
// text as schema.org data, so no event's own page is loaded.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { isUnreadable } from "../lib/events";

const shown = z.object({
  path: z.string().nullable() /* /event/cannonball-2027_2027-02-26/ */,
  title: z.string().nullable(),
  subtitle: z.string().nullable(),
  status: z.string().nullable() /* Få billetter, Venteliste, Salgsstart 18.12 10:00 */,
});

const details = z.object({
  url: z.string(),
  startDate: z.string() /* 2027-01-15T20:00:00, or the day alone */,
  doorTime: z.string().nullish(),
  endDate: z.string().nullish(),
  description: z.string().nullish(),
});

export default defineOperation({
  name: "GET /kalender/",
  effect: "read",
  rest: { method: "GET", path: "/kalender/" },
  html: {
    fields: {
      events: {
        each: ".lzy-row",
        in: "#calendar",
        fields: {
          path: { css: ".info a", attr: "href" },
          title: ".info .h3",
          subtitle: ".info .h3 + span",
          status: ".status-btn",
        },
      },
      details: { css: 'script[type="application/ld+json"]', json: true },
    },
  },
  variables: z.object({}),
  response: z
    .object({
      events: z.array(shown),
      // a list on the calendar, one object on an event's own page; none when the calendar is empty
      details: z.union([z.array(details), details.transform((d) => [d]), z.null().transform(() => [])]),
    })
    .superRefine((page, ctx) => {
      // An empty calendar is an empty list; events none of which can be read are a changed layout.
      if (isUnreadable(page)) ctx.addIssue({ code: "custom", path: ["events"], message: "no event in the calendar has an address, a date and a title" });
    }),
});
