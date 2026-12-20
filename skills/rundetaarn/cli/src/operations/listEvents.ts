// From captures/event-list/GET-det-sker.shape.json: the "Det sker" page, server-rendered by WordPress, lists what is on
// at the tower, each item with its kind (Udstilling, Astronomi, Koncert) and a link to its own page, which has the days
// and times. The tower's opening hours, with the days it is closed, are the page's schema.org data. The site's REST API
// (/wp-json/wp/v2/event) carries the events without their days and times.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { slugOf } from "../lib/events";

const hours = z.object({
  dayOfWeek: z.array(z.string()).nullish(),
  opens: z.string(),
  closes: z.string(),
  validFrom: z.string().nullish(),
  validThrough: z.string().nullish(),
});

export default defineOperation({
  name: "GET /det-sker/",
  effect: "read",
  rest: { method: "GET", path: "/det-sker/" },
  html: {
    fields: {
      events: {
        each: "a.event-item",
        in: ".event-grid",
        fields: {
          url: { css: ":scope", attr: "href" },
          kind: { css: ":scope", attr: "class" },
          header: ".small-header",
          title: "h3",
          teaser: ".event-teaser p",
        },
      },
      about: { css: 'script[type="application/ld+json"]:not(.yoast-schema-graph)', json: true },
    },
  },
  variables: z.object({}),
  response: z
    .object({
      events: z.array(
        z.object({
          url: z.string().min(1),
          kind: z.string().nullable() /* event-item astronomi */,
          header: z.string().nullable() /* Astronomi / Observatoriet */,
          title: z.string().min(1),
          teaser: z.string().nullable(),
        }),
      ),
      // the tower as a TouristAttraction, with its openingHoursSpecification
      about: z.object({ "@graph": z.array(z.object({ openingHoursSpecification: z.array(hours).nullish() })) }).nullable(),
    })
    .superRefine((page, ctx) => {
      // An empty list is an empty list; items none of which links to an event page are a changed layout.
      if (page.events.length > 0 && !page.events.some((e) => slugOf(e.url) !== null)) {
        ctx.addIssue({ code: "custom", path: ["events"], message: "no item on the Det sker page links to an event page" });
      }
    }),
});
