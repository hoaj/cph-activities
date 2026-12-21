// From captures/event-list/GET-id-widget-product_list.shape.json: an event's own ticket widget in the bar's pretix
// shop, with its text and the tickets it sells and their prices, which the calendar does not give.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { slugOf } from "../lib/events";

const price = z.object({ gross: z.string() /* numeric string, 25.00 */ }).nullish();

export default defineOperation({
  name: "GET /:slug/widget/product_list",
  effect: "read",
  // an event in a series (none yet) names its date
  rest: { method: "GET", path: "/:slug/widget/product_list", query: (v) => ({ subevent: v.subevent }) },
  variables: z.object({ slug: z.string().min(1), subevent: z.string().optional() }),
  response: z.object({
    // the event's description, in HTML
    frontpage_text: z.string().nullish(),
    items_by_category: z.array(
      z.object({
        items: z.array(z.object({ name: z.string(), price, variations: z.array(z.object({ value: z.string(), price })).nullish() })),
      }),
    ),
  }),
  needs: {
    slug: {
      from: "GET /widget/product_list",
      pick: (r: { weeks: ({ events: { event_url: string }[] } | null)[][] }) =>
        r.weeks.flat().flatMap((d) => d?.events ?? []).map((e) => slugOf(e.event_url)).find(Boolean),
    },
  },
});
