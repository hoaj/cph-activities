// From captures/event-list/GET-calendar-get-items.shape.json: a Luma calendar's coming events, soonest first, a page
// at a time, as its page on luma.com lists them.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { LISTS, PAGE_SIZE } from "../lib/events";
import { page } from "../lib/entry";

export default defineOperation({
  name: "GET /calendar/get-items",
  effect: "read",
  rest: {
    method: "GET",
    path: "/calendar/get-items",
    query: (v) => ({ calendar_api_id: v.calendar, period: "future", pagination_limit: String(PAGE_SIZE), pagination_cursor: v.cursor }),
  },
  variables: z.object({ calendar: z.string().min(1), cursor: z.string().min(1).optional() }),
  response: page,
  needs: { calendar: { value: LISTS.kbh!.calendars[0]!.id } },
});
