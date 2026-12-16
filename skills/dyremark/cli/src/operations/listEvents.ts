// From captures/event-list/GET-wp-json-tribe-events-v1-events.shape.json (GET /wp-json/tribe/events/v1/events):
// The Events Calendar's public REST API behind the farm's events page.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const venue = z.object({
  venue: z.string().nullable().optional(),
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
    query: (v) => ({ ends_after: v.ends_after, starts_before: v.starts_before, per_page: v.per_page, page: v.page }),
  },
  variables: z.object({
    // YYYY-MM-DD: the events that end after the end of ends_after and start before starts_before, so ones already running come too
    ends_after: z.string(),
    starts_before: z.string(),
    per_page: z.string(),
    page: z.string(),
  }),
  response: z.object({
    events: z.array(
      z.object({
        id: z.number(),
        title: z.string(),
        // HTML
        description: z.string().nullable().optional(),
        url: z.string(),
        all_day: z.boolean(),
        // the wall clock in Copenhagen, "YYYY-MM-DD HH:MM:SS"; the site labels it UTC+0, but it is the time as entered
        start_date: z.string(),
        end_date: z.string(),
        // free text, empty when the event has no price
        cost: z.string().nullable().optional(),
        hide_from_listings: z.boolean().optional(),
        // an event with no place has an empty list here
        venue: z.union([venue, z.array(z.unknown()).max(0)]).nullable().optional(),
      }),
    ),
    total: z.number(),
    total_pages: z.number(),
  }),
  needs: { ends_after: { value: "2026-11-01" }, starts_before: { value: "2027-12-31" }, per_page: { value: "50" }, page: { value: "1" } },
});
