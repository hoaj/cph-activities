// From captures/event-list/GET-wp-json-wp-v2-cpt_event.shape.json (GET /wp-json/wp/v2/cpt_event): WordPress's own
// REST list of the calendar's event posts, asked for by id (`include`, at most 100). A post whose page books through
// Understory holds the booking widget in its content, `<div class="understory-availability-widget" …
// data-experience-ids="<id>,<id>">`, which the widget's script asks Understory for (the understory skill).
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { experienceIdsOf } from "../lib/events";

export default defineOperation({
  name: "GET /wp-json/wp/v2/cpt_event",
  effect: "read",
  rest: { method: "GET", path: "/wp-json/wp/v2/cpt_event", query: (v) => ({ include: v.include, per_page: 100, _fields: "id,content" }) },
  variables: z.object({ include: z.string().regex(/^\d+(,\d+){0,99}$/, "up to 100 post ids, comma-separated") }),
  // a post the calendar lists now: a fixed one would be gone in time
  needs: { include: { from: "GET /kalender/", pick: (r: { events: { postId: number }[] }) => (r.events[0] ? String(r.events[0].postId) : undefined) } },
  response: z
    .array(z.object({ id: z.number(), content: z.object({ rendered: z.string() }) }))
    .transform((posts) => posts.map((p) => ({ postId: p.id, experienceIds: experienceIdsOf(p.content.rendered) }))),
});
