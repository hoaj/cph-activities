// From captures/event-list/GET-wp-json-tribe-events-v1-events.shape.json (GET /wp-json/tribe/events/v1/events):
// The Events Calendar's public REST API behind the site's concert calendar.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const venue = z.object({
  venue: z.string().nullable().optional(),
  // most of the association's venues have no address on the site
  address: z.string().nullable().optional(),
  zip: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
});

export default defineOperation({
  name: "GET /wp-json/tribe/events/v1/events",
  effect: "read",
  rest: {
    method: "GET",
    path: "/wp-json/tribe/events/v1/events",
    query: (v) => ({ start_date: v.start_date, end_date: v.end_date, per_page: v.per_page, page: v.page }),
  },
  variables: z.object({
    // YYYY-MM-DD: the calendar returns the concerts that start on or after start_date and end by the end of end_date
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
        // HTML: the price and the ticket link come first, then the text
        description: z.string().nullable().optional(),
        url: z.string(),
        slug: z.string().optional(),
        all_day: z.boolean(),
        // the wall clock in Copenhagen, "YYYY-MM-DD HH:MM:SS" (the site's timezone is set to UTC+0, so it is not UTC)
        start_date: z.string(),
        end_date: z.string(),
        hide_from_listings: z.boolean().optional(),
        // an event with no place has an empty list here
        venue: z.union([venue, z.array(z.unknown()).max(0)]).nullable().optional(),
      }),
    ),
    total: z.number(),
    total_pages: z.number(),
  }),
  needs: { start_date: { value: "2026-12-01" }, end_date: { value: "2027-12-31" }, per_page: { value: "50" }, page: { value: "1" } },
});
