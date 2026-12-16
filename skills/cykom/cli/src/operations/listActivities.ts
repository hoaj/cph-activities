// From captures/event-list/GET-activities.shape.json: the "Activities" page, server-rendered. It lists every
// upcoming public activity, worldwide, as a card with its link, title, day and clock (Copenhagen time), place and
// organiser; the header counts them. The exact start, the text and the state are on each activity's own page.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

export default defineOperation({
  name: "GET /activities",
  effect: "read",
  rest: { method: "GET", path: "/activities" },
  html: {
    fields: {
      // "62 upcoming activities available"
      count: ".page-header p",
      cards: {
        each: "a.card.explore-card",
        in: "main#main-content",
        fields: {
          href: { css: ":scope", attr: "href" },
          title: "h3",
          // the day and clock, the place, and for a run its distance and pace, in that order
          meta: { css: ".explore-meta span", all: true },
          pills: { css: ".explore-card-pills .pill", all: true },
          organiser: ".explore-card-foot > span.body-sm:not(.extra)",
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({
    count: z.string().min(1),
    cards: z.array(
      z.object({
        href: z.string().nullable(),
        title: z.string().nullable(),
        meta: z.array(z.string()),
        pills: z.array(z.string()),
        organiser: z.string().nullable(),
      }),
    ),
  }),
});
