// From captures/availability-list/GET-basm-get-calendar.shape.json (GET /basm/get-calendar), the call the "Find
// billetter" widget on teaterbilletter.dk's pages makes. It answers every Billetten show of one month, each with its
// availability: 1 sold out ("P.t. udsolgt"), 2 few tickets, 3 tickets. It answers without the page's _basmtoken;
// `k` is always "second".
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const thisMonth = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" }).split("-");

export default defineOperation({
  name: "GET /basm/get-calendar",
  effect: "read",
  rest: { method: "GET", path: "/basm/get-calendar", query: (v) => ({ year: v.year, month: v.month, k: "second" }) },
  variables: z.object({
    year: z.string().regex(/^\d{4}$/),
    month: z.string().regex(/^([1-9]|1[0-2])$/),
  }),
  needs: { year: { value: thisMonth()[0]! }, month: { value: String(Number(thisMonth()[1])) } },
  response: z.object({
    status: z.number(),
    data: z.array(
      z.object({
        event_no: z.number() /* teaterbilletter's eventNo */,
        no: z.number(),
        event_name: z.string(),
        location_name: z.string().nullish(),
        show_date: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/) /* Copenhagen time */,
        availability: z.union([z.string(), z.number()]) /* numeric: 1, 2 or 3 */,
        label: z.string().nullish(),
        show_info: z.string().nullish(),
      }),
    ),
  }),
});
