// From captures/event-list/GET-wp-json-tribe-events-v1-events.shape.json (GET /wp-json/tribe/events/v1/events):
// The Events Calendar's public REST API behind the events page of Tapperiet BRUS.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRows } from "../lib/events";

const venue = z.object({
  venue: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  zip: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
});

const event = z.object({
  id: z.number(),
  title: z.string(),
  // HTML
  description: z.string().nullable().optional(),
  url: z.string(),
  all_day: z.boolean(),
  // the wall clock in Copenhagen, "YYYY-MM-DD HH:MM:SS" (the site's timezone is Europe/Copenhagen)
  start_date: z.string(),
  end_date: z.string(),
  // free text ("Free"), empty when the event states no price
  cost: z.string().nullable().optional(),
  // the event's own link, empty for most
  website: z.string().nullable().optional(),
  hide_from_listings: z.boolean().optional(),
  categories: z.array(z.object({ name: z.string() })).optional(),
  // an event with no place has an empty list here
  venue: z.union([venue, z.array(z.unknown()).max(0)]).nullable().optional(),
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
  response: z
    .object({
      events: z.array(event),
      total: z.number(),
      total_pages: z.number(),
    })
    .superRefine((page, ctx) => {
      // An empty calendar is an empty list; entries none of which can be read are a changed calendar.
      if (page.events.length > 0 && !page.events.some((e) => toRows(e, "0000-01-01", "9999-12-31") !== null)) {
        ctx.addIssue({ code: "custom", path: ["events"], message: "no event in the calendar has a title and readable dates" });
      }
    }),
  needs: { ends_after: { value: "2026-11-01" }, starts_before: { value: "2027-12-31" }, per_page: { value: "50" }, page: { value: "1" } },
});
