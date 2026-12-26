// From captures/event-list/GET-wp-json-tribe-events-v1-events.shape.json (GET /wp-json/tribe/events/v1/events):
// The Events Calendar's public REST API, which the site's own pages link to.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const text = z.string().nullable().optional();
const venue = z.object({ venue: text, address: text, zip: text });

export default defineOperation({
  name: "GET /wp-json/tribe/events/v1/events",
  effect: "read",
  rest: {
    method: "GET",
    path: "/wp-json/tribe/events/v1/events",
    query: (v) => ({ start_date: v.start_date, end_date: v.end_date, per_page: v.per_page, page: v.page }),
  },
  variables: z.object({
    // YYYY-MM-DD: the calendar returns only events that start on or after start_date and end on or before end_date
    start_date: z.string(),
    end_date: z.string(),
    per_page: z.string(),
    page: z.string(),
  }),
  response: z.object({
    events: z.array(
      z.object({
        id: z.number(),
        title: z.string(),
        description: z.string().nullable().optional(),
        url: z.string(),
        all_day: z.boolean(),
        // local time in the event's timezone, "YYYY-MM-DD HH:MM:SS"
        start_date: z.string(),
        end_date: z.string(),
        cost: z.string().nullable().optional(),
        website: z.string().nullable().optional(),
        hide_from_listings: z.boolean().optional(),
        categories: z.array(z.object({ name: z.string() })).optional(),
        // an event with no place has an empty list here
        venue: z.union([venue, z.array(z.unknown()).max(0)]).nullable().optional(),
      }),
    ),
    total: z.number(),
    total_pages: z.number(),
  }),
  needs: { start_date: { value: "2026-12-01" }, end_date: { value: "2027-01-31" }, per_page: { value: "50" }, page: { value: "1" } },
});
