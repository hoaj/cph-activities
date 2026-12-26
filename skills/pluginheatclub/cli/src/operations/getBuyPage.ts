// From captures/event-list/GET-api-customer-v1-locations-id-buy-page.shape.json: what one location sells. A product
// with product_type "credits" is a number of tickets, good for the sessions that carry one of its tags.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const product = z.object({
  product_type: z.string() /* credits, memberships, email_gift_card, … */,
  price_incl_tax: z.number().nullish(),
  tags: z.array(z.number()).nullish(),
  product_display_attributes: z.array(z.object({ name: z.string(), value: z.string().nullish() })).nullish(),
});

export default defineOperation({
  name: "GET /api/customer/v1/locations/:location/buy-page",
  effect: "read",
  rest: { method: "GET", path: "/api/customer/v1/locations/:location/buy-page" },
  variables: z.object({ location: z.string().regex(/^\d+$/) }),
  response: z.object({ buy_page_sections: z.array(z.object({ product_listings: z.array(product) })) }),
  needs: { location: { value: "48717" } },
});
