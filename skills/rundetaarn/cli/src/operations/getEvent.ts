// From captures/event-list/GET-event-id.shape.json: an event's own page, with its days (Dato), time (Tid), room (Sted)
// and price (Pris) beside the title, and its text, which says on which weekdays an event over months is on.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { isExhibition, slugOf } from "../lib/events";

export default defineOperation({
  name: "GET /event/:id/",
  effect: "read",
  rest: { method: "GET", path: "/event/:id/" },
  html: {
    fields: {
      title: ".event-info h1",
      info: {
        each: ".info-item",
        in: ".event-info",
        fields: { label: ".small-header", lines: { css: ".info-text", lines: true } },
      },
      text: { css: ".content.regular p", all: true },
      ticket: { css: '.content.regular a[href*="shop.rundetaarn.dk/arrangement"]', attr: "href" },
    },
  },
  variables: z.object({ id: z.string().regex(/^[a-z0-9-]+$/i) }),
  response: z.object({
    title: z.string().min(1),
    info: z.array(z.object({ label: z.string().nullable(), lines: z.array(z.string()).nullable() })).min(1),
    text: z.array(z.string()),
    ticket: z.string().nullable(),
  }),
  needs: {
    id: {
      from: "GET /det-sker/",
      pick: (r: { events: { url: string; kind: string | null; header: string | null }[] }) =>
        slugOf((r.events.find((e) => slugOf(e.url) && !isExhibition(e)) ?? r.events.find((e) => slugOf(e.url)))?.url),
    },
  },
});
