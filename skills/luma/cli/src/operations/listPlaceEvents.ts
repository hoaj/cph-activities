// From captures/event-list/GET-discover-get-paginated-events.shape.json: the events of Luma's Copenhagen page
// (luma.com/copenhagen), soonest first, a page at a time.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { DISCOVER_PLACE, PAGE_SIZE } from "../lib/events";
import { page } from "../lib/entry";

export default defineOperation({
  name: "GET /discover/get-paginated-events",
  effect: "read",
  rest: {
    method: "GET",
    path: "/discover/get-paginated-events",
    query: (v) => ({ discover_place_api_id: v.place, pagination_limit: String(PAGE_SIZE), pagination_cursor: v.cursor }),
  },
  variables: z.object({ place: z.string().min(1), cursor: z.string().min(1).optional() }),
  response: page,
  needs: { place: { value: DISCOVER_PLACE } },
});
