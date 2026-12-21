// From captures/event-list/GET-da-sales-api-v2-events-id.shape.json: what an event's sale page
// (/da/sw2/sales/<code>, opened from the list) asks for: its text and its tickets with their prices in øre.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

export default defineOperation({
  name: "GET /da/sales/api/v2/events/:seccode",
  effect: "read",
  rest: { method: "GET", path: "/da/sales/api/v2/events/:seccode" },
  variables: z.object({ seccode: z.string().regex(/^[a-z0-9]+$/i) }),
  response: z.object({
    seccode: z.string(),
    soldOut: z.boolean().nullish(),
    eventDetail: z.object({ descriptionLong: z.string().nullish(), descriptionShort: z.string().nullish() }).nullish(),
    tickets: z.array(
      z.object({
        name: z.string().nullish(),
        priceAmount: z.number() /* øre */,
        fee: z.number().nullish(),
        soldOut: z.boolean().nullish(),
        ticketsDisabled: z.boolean().nullish(),
      }),
    ),
  }),
  needs: { seccode: { from: "GET /sales/api/v3/events", pick: (r) => r[0]?.seccode } },
});
