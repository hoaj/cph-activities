// From captures/event-show/GET-events-id.shape.json (GET /events/:id/, signed out). A recurring event's link is
// redirected to /events/:id/:id/ (the series, then the date's own), which fetch follows. The page carries the event in
// no JSON call: its `<script type="application/json">` hold Relay data, in which the event is an object with its id and
// an `event_description` (other events on the page, suggestions, have neither); its start and end are in an object of
// their own (`tz_display_name`, with an `end_timestamp` of 0 when the host gave none). A page that is gone or private
// has neither the event nor a title of its own ("Facebook"); one with a title and no event is Drift.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { findObjects } from "../lib/event-page";

const event = z.object({
  id: z.string().min(1),
  event_description: z.object({ text: z.string().nullish() }).nullish(),
  event_buy_ticket_url: z.string().nullish(),
});
const time = z.object({ start_timestamp: z.number().nullish(), end_timestamp: z.number().nullish() });

export default defineOperation({
  name: "GET /events/:id/",
  effect: "read",
  rest: { method: "GET", path: "/events/:id/" },
  html: { fields: { title: "title", scripts: { css: 'script[type="application/json"]', all: true } } },
  variables: z.object({ id: z.string().regex(/^\d+$/) }),
  // an event a followed page lists now: a fixed one would be gone in time
  needs: { id: { from: "GET /:page/upcoming_hosted_events", pick: (r: { section: { events: { id: string }[] } | null }) => r.section?.events[0]?.id } },
  response: z.object({ title: z.string().nullable(), scripts: z.array(z.string()) }).transform((v, ctx) => {
    const data = v.scripts.flatMap((s) => {
      try {
        return [JSON.parse(s) as unknown];
      } catch {
        return [];
      }
    });
    // the event's name as served, without " | Facebook"; only "Facebook" on a page that shows no event
    const name = v.title?.replace(/\s*\|\s*Facebook$/, "").trim() ?? "";
    const title = name && name !== "Facebook" ? name : null;
    const found = findObjects(data, (o) => "event_description" in o && typeof o.id === "string");
    if (!found.length) {
      if (title) {
        ctx.addIssue({ code: "custom", path: ["event"], message: "the page has an event's title but no event with an event_description" });
        return z.NEVER;
      }
      return { title, events: [], start: null, end: null };
    }
    const events = z.array(event).safeParse(found);
    if (!events.success) {
      for (const issue of events.error.issues) ctx.addIssue({ code: "custom", path: ["event", ...issue.path], message: issue.message });
      return z.NEVER;
    }
    const times = findObjects(data, (o) => "tz_display_name" in o && "end_timestamp" in o).map((o) => time.safeParse(o));
    const t = times.find((x) => x.success)?.data;
    return { title, events: events.data, start: t?.start_timestamp ?? null, end: t?.end_timestamp ?? null };
  }),
});
