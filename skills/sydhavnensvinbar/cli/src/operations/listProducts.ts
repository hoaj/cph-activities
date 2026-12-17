// From captures/event-list/GET-collections-id.shape.json (the Capture wrote arrangementer.oembed as :id):
// the events collection as the oEmbed document its page links (<link rel="alternate">): every product
// with its options, prices, availability and whole text in one answer. On 2026-12-17 the shop answered
// 429 (Retry-After: 60) to a second HTML page within a minute, and to products.json at once, but not to
// this document, so nothing else is read. It holds at most 50 products.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const offer = z.object({ offer_id: z.number().int(), title: z.string(), price: z.number().min(0), in_stock: z.boolean() });

export default defineOperation({
  name: "GET /collections/arrangementer.oembed",
  effect: "read",
  rest: { method: "GET", path: "/collections/arrangementer.oembed" },
  variables: z.object({}),
  response: z.object({
    // product_id is the product's handle, the last part of its page's path. The collection sells gift
    // cards too, so it is never empty.
    products: z.array(z.object({ product_id: z.string().min(1), title: z.string().min(1), description: z.string().nullable(), offers: z.array(offer).min(1) })).min(1),
  }),
});
