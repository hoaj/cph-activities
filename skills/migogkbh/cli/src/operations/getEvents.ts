// From captures/event-list/GET-wp-json-wp-v2-events.shape.json: the calendar's events in WordPress's own JSON,
// asked for by slug. It holds the text and the page's link; the start, end and ticket are on the event's own page
// (GET /kalender/begivenhed/:id/), since this answer stopped carrying the event form's fields in December 2026.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { slugOf } from "../lib/events";

/** The fields asked for: WordPress leaves the rest out of its answer. */
export const FIELDS = "slug,link,title,content";

export default defineOperation({
  name: "GET /wp-json/wp/v2/events",
  effect: "read",
  rest: {
    method: "GET",
    path: "/wp-json/wp/v2/events",
    query: (v) => ({ per_page: "100", _fields: FIELDS, "slug[]": v.slugs }),
  },
  variables: z.object({ slugs: z.array(z.string().min(1)).min(1).max(100) }),
  response: z.array(
    z.object({
      slug: z.string().min(1),
      link: z.string().min(1),
      title: z.object({ rendered: z.string() }),
      content: z.object({ rendered: z.string() }).nullable().optional(),
    }),
  ),
  needs: {
    slugs: {
      from: "GET /wp-json/mbm/v2/events",
      pick: (r: { items: { href: string | null }[] }) => {
        const slug = r.items.map((i) => slugOf(i.href)).find((s) => s !== null);
        return slug ? [slug] : undefined;
      },
    },
  },
});
