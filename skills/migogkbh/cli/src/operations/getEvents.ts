// From captures/event-list/GET-wp-json-wp-v2-events.shape.json: the calendar's events in WordPress's own JSON,
// asked for by slug. It holds what the list leaves out: the exact start and end, the ticket and the text.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { slugOf } from "../lib/events";

/** The fields asked for: WordPress leaves the rest out of its answer. */
export const FIELDS = "slug,link,title,content,several_days,only_show_start_time,start_time,end_time,tickets_0_price,tickets_0_link,tickets_0_hide_free_label_from_ticket_link";

// The custom fields are the event form's: another event may leave any of them empty or out.
const text = z.string().nullable().optional();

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
      several_days: text,
      only_show_start_time: text,
      // "2026-12-06 16:00:00", in Copenhagen time
      start_time: text,
      end_time: text,
      tickets_0_price: z.union([z.string(), z.number()]).nullable().optional(),
      tickets_0_link: text,
      // "1": the site hides its "Gratis" label, so a price of 0 is no stated price
      tickets_0_hide_free_label_from_ticket_link: text,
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
