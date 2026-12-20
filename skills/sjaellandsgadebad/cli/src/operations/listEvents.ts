// From captures/event-list/GET-sales-api-v3-events.shape.json: the list of showings place2book's event list page
// (EM3772, which sjaellandsgadebad.dk links to as "Book billetter") asks for, with the same filters, soonest first.
// The page asks 25 a time; one request of PER_PAGE holds the bath's whole list (about 50 showings).
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { MAKER, PER_PAGE, toRow } from "../lib/events";

const event = z.object({
  id: z.string() /* numeric */,
  seccode: z.string(),
  name: z.string(),
  venueName: z.string().nullish(),
  venueAddress: z.object({ address1: z.string().nullish(), postal: z.string().nullish(), city: z.string().nullish() }).nullish(),
  beginAt: z.string() /* 2026-12-22T17:00:00Z */,
  endAt: z.string().nullish(),
  soldOut: z.boolean().nullish(),
  ticketsLeft: z.number().nullish(),
});

export default defineOperation({
  name: "GET /sales/api/v3/events",
  effect: "read",
  rest: {
    method: "GET",
    path: "/sales/api/v3/events",
    query: () => ({
      event_maker_seccode: MAKER,
      "filter[not_ended]": "true",
      "filter[show_on_event_list]": "true",
      "filter[active]": "true",
      "filter[state][0]": "published",
      "filter[state][1]": "passive",
      order_by: "begin_at",
      per_page: String(PER_PAGE),
      page: "1",
    }),
  },
  variables: z.object({}),
  response: z.array(event).superRefine((events, ctx) => {
    // An empty list is an empty list; showings none of which can be read are a changed answer.
    if (events.length > 0 && !events.some((e) => toRow(e) !== null)) {
      ctx.addIssue({ code: "custom", path: [], message: "no showing in the list has a start, a title and a code" });
    }
  }),
});
