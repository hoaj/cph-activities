// From captures/event-list/POST-wp-admin-admin-ajax.php.shape.json: the events page asks the theme's admin-ajax action
// get_events_html for its list, a page at a time, soonest first: { data: <the cards as HTML>, nextPageNumber: 0 at the
// end }. A read, sent as POST because the theme reads `paged` from the body only (a GET answers the first page always).
// Each card gives the date, the start and the price as tags, and links to the event's own page.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { listedOf } from "../lib/events";

const event = z.object({
  url: z.string().nullable(),
  tags: z.array(z.string()) /* onsdag, 13.01.2027, 19:00, 175 DKK */,
  categories: z.array(z.string()) /* KONCERT */,
  title: z.string().nullable(),
  subtitle: z.string().nullable(),
});

export default defineOperation({
  name: "POST /wp-admin/admin-ajax.php",
  effect: "read",
  rest: { method: "POST", path: "/wp-admin/admin-ajax.php", body: (v) => ({ action: v.action, paged: v.paged }), bodyType: "form" },
  html: {
    // The cards come with no element around them: they are put in one here, which also carries the next page's number.
    from: (body) => {
      const page = z.object({ data: z.string(), nextPageNumber: z.number().int().min(0) }).parse(body);
      return `<div id="nordhus-events" data-next-page="${page.nextPageNumber}">${page.data}</div>`;
    },
    fields: {
      next: { css: "#nordhus-events", attr: "data-next-page" },
      events: {
        each: ".event-item",
        in: "#nordhus-events",
        fields: {
          url: { css: "a", attr: "href" },
          tags: { css: ".event-tags span", all: true },
          categories: { css: ".event-cats span", all: true },
          title: ".event-title",
          subtitle: ".event-item-bottom > p",
        },
      },
    },
  },
  variables: z.object({ action: z.literal("get_events_html"), paged: z.string().regex(/^\d+$/) }),
  response: z.object({ next: z.string().regex(/^\d+$/), events: z.array(event) }).superRefine((page, ctx) => {
    // An empty list is an empty list; cards none of which can be read are a changed layout.
    if (page.events.length > 0 && !page.events.some((e) => listedOf(e) !== "unreadable")) {
      ctx.addIssue({ code: "custom", path: ["events"], message: "no event in the list has a link, a readable date and a title" });
    }
  }),
  needs: { action: { value: "get_events_html" }, paged: { value: "1" } },
});
