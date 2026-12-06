// From captures/event-show/GET-events-id.shape.json (GET /events/:id/, signed out). A recurring event's link is
// redirected to /events/:id/:id/ (the series, then the date's own), which fetch follows. The page carries the event in
// no JSON call: its `<script type="application/json">` hold Relay data, in which the event is the object with its id
// and an `event_description`; its start and end are in another object of their own (`tz_display_name`, with an
// `end_timestamp` of 0 when the host gave none). A page that is gone, private or no event has no such object.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { findObject } from "../lib/event-page";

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
  needs: { id: { value: "1909715077106349" } },
  response: z.object({ title: z.string().nullable(), scripts: z.array(z.string()) }).transform((v, ctx) => {
    const data = v.scripts.flatMap((s) => {
      try {
        return [JSON.parse(s) as unknown];
      } catch {
        return [];
      }
    });
    const found = findObject(data, (o) => "event_description" in o && typeof o.id === "string");
    if (!found) return { title: null, event: null, start: null, end: null };
    const parsed = event.safeParse(found);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", path: ["event", ...issue.path], message: issue.message });
      return z.NEVER;
    }
    const t = time.safeParse(findObject(data, (o) => "tz_display_name" in o && "end_timestamp" in o) ?? {});
    // the page's name as served, without " | Facebook"
    const title = v.title?.replace(/\s*\|\s*Facebook$/, "").trim() || null;
    return { title, event: parsed.data, start: t.success ? (t.data.start_timestamp ?? null) : null, end: t.success ? (t.data.end_timestamp ?? null) : null };
  }),
});
