// From captures/event-list/GET-collections-id.shape.json (the Capture wrote events-kobenhavn.oembed as :id):
// a city's events collection as the oEmbed document its page links (<link rel="alternate">): every
// event (a product) with its title, which starts with the day, its tickets (offers) and its text. It
// holds at most 50 products.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { COLLECTIONS } from "../lib/events";

const offer = z.object({ title: z.string(), price: z.number().min(0), in_stock: z.boolean() });

export default defineOperation({
  name: "GET /collections/:collection.oembed",
  effect: "read",
  rest: { method: "GET", path: "/collections/:collection.oembed" },
  variables: z.object({ collection: z.string().regex(/^[a-z0-9-]+$/) }),
  response: z.object({
    // product_id is the product's handle, the last part of its page's path. Empty between seasons.
    products: z.array(z.object({ product_id: z.string().min(1), title: z.string().min(1), description: z.string().nullable(), offers: z.array(offer).min(1) })),
  }),
  needs: { collection: { value: COLLECTIONS.kbh } },
});
