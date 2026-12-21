// From captures/event-list/GET-event-id.shape.json: an event's own page, with its days and hours
// (Dato og tid), room (Sted) and price (Pris or Entré) beside its title.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { slugOf } from "../lib/events";
import { eventFields, eventPage, slug } from "../lib/pages";

export default defineOperation({
  name: "GET /event/:id/",
  effect: "read",
  rest: { method: "GET", path: "/event/:id/" },
  html: { fields: eventFields },
  variables: z.object({ id: slug }),
  response: eventPage,
  needs: { id: { from: "GET /event/", pick: (r: { events: { href: string | null; kind: string | null }[] }) => slugOf((r.events.find((e) => e.kind === "permanent") ?? r.events[0])?.href) } },
});
