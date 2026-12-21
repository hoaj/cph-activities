// From captures/event-list/GET-events-quiz-night-taphouse.shape.json. An event's own page, for the one thing the list
// lacks: the venue's point, in the page's schema.org Event.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { pointOf } from "../lib/events";

export default defineOperation({
  name: "GET /events/:slug",
  effect: "read",
  rest: { method: "GET", path: "/events/:slug" },
  html: { fields: { scripts: { css: "script", all: true } } },
  variables: z.object({ slug: z.string().min(1) }),
  response: z.object({ scripts: z.array(z.string()) }).transform((page) => ({ point: pointOf(page.scripts) })),
  needs: { slug: { from: "GET /events/copenhagen", pick: (r: { events: { slug: string }[] }) => r.events[0]?.slug } },
});
