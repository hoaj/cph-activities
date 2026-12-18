// From captures/event-list/GET-wp-json-mbm-v2-events.shape.json: the calendar's own list (migogkbh.dk/kalender),
// one <li> per event as HTML inside JSON. It names each event's page, its first day (no year), its places and its
// categories; the exact start and end and the price come from the event's page, the text from GET /wp-json/wp/v2/events.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const answer = z.object({ data: z.object({ markup: z.string(), status: z.string().regex(/^\w+$/) }) });

// Each field may be missing on one odd item: such an item is counted as unreadable, never a failed list.
const item = z.object({
  href: z.string().nullable(),
  title: z.string().nullable(),
  starts: z.string().nullable(),
  places: z.array(z.string()),
  categories: z.array(z.string()),
});

export default defineOperation({
  name: "GET /wp-json/mbm/v2/events",
  effect: "read",
  rest: {
    method: "GET",
    path: "/wp-json/mbm/v2/events",
    query: (v) => ({ "query[date][from]": v.from, "query[date][till]": v.till, posts_per_page: v.perPage, page: v.page }),
  },
  html: {
    // The markup is a bare run of <li>s (empty when no event matches): wrapped in a list of our own, which
    // also carries the answer's paging status ("end" on the last page).
    from: (body) => {
      const { markup, status } = answer.parse(body).data;
      return `<ul id="events" data-status="${status}">${markup}</ul>`;
    },
    fields: {
      status: { css: "ul#events", attr: "data-status" },
      links: { css: 'a[href*="/kalender/begivenhed/"]', attr: "href", all: true },
      items: {
        each: "li",
        in: "ul#events",
        fields: {
          href: { css: "h3 > a", attr: "href" },
          title: "h3 > a",
          // "18 dec": the first day; a run also shows its last
          starts: ".calendar-details time",
          places: { css: ".calendar-details a", all: true },
          categories: { css: "h3 > span a", all: true },
        },
      },
    },
  },
  variables: z.object({
    from: isoDate.optional(),
    till: isoDate.optional(),
    perPage: z.string().regex(/^\d+$/).optional(),
    page: z.string().regex(/^\d+$/).optional(),
  }),
  response: z
    .object({ status: z.string().min(1), links: z.array(z.string()), items: z.array(item) })
    .superRefine((r, ctx) => {
      // Links to events but no item with its title link: the list's layout changed.
      if (r.links.length > 0 && !r.items.some((i) => i.href && i.title)) {
        ctx.addIssue({ code: "custom", path: ["items"], message: "the list links to events, but no item has a title link" });
      }
    }),
});
