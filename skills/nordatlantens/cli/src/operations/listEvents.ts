// From captures/event-list/GET-kalender.shape.json: the calendar page, published as HTML by Webflow, lists what is on and
// what comes, exhibitions too, each with its kind, its days and hours in data-date attributes, and a link to its own
// page. /kommende-arrangementer lists the same coming events; the calendar also keeps what has begun and runs on.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { daysOf, slugOf } from "../lib/events";

const item = z.object({
  href: z.string().nullable() /* /arrangement/dobbeltstrik-workshop */,
  title: z.string().nullable(),
  kind: z.string().nullable() /* Arrangement, Festival, Udstilling */,
  teaser: z.string().nullable(),
  days: z.array(z.string()) /* januar 17, 2027: the first, and the last when there are more */,
  hours: z.array(z.string()) /* januar 17, 2027 10:00: the start and the end */,
});

export default defineOperation({
  name: "GET /kalender",
  effect: "read",
  rest: { method: "GET", path: "/kalender" },
  html: {
    fields: {
      items: {
        each: ".arrangement--item",
        in: ".main--wrapper",
        fields: {
          href: { css: 'a[href*="/arrangement/"]', attr: "href" },
          title: ".headline-stor-underrubrik",
          kind: "[data-cat]",
          teaser: ".div-block-61",
          days: { css: ".date-wrapper [data-date]", attr: "data-date", all: true },
          hours: { css: ".hour-wrapper [data-date]", attr: "data-date", all: true },
        },
      },
      // Webflow splits a list over 100 items into pages
      next: { css: ".main--wrapper a.w-pagination-next", attr: "href" },
    },
  },
  variables: z.object({}),
  response: z.object({ items: z.array(item), next: z.string().nullable() }).superRefine((page, ctx) => {
    // An empty calendar is an empty list; items none of which can be read are a changed layout.
    if (page.items.length > 0 && !page.items.some((i) => slugOf(i.href) && i.title && i.kind && daysOf(i.days))) {
      ctx.addIssue({ code: "custom", path: ["items"], message: "no item in the calendar has a link, a title, a kind and its days" });
    }
  }),
});
