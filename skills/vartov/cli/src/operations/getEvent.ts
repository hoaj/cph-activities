// From captures/event-list/GET-kalender-id.shape.json: an event's own page, with its day (Dato), hours (Tid) and place (Sted)
// beside the title, and its text, where the price stands.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { slugOf } from "../lib/events";

export default defineOperation({
  name: "GET /kalender/:slug",
  effect: "read",
  rest: { method: "GET", path: "/kalender/:slug" },
  html: {
    fields: {
      title: ".event-top__heading",
      day: '.event-top__details dt:contains("Dato") + dd',
      hours: '.event-top__details dt:contains("Tid") + dd',
      place: { css: '.event-top__details dt:contains("Sted") + dd', lines: true },
      ticketLabel: "a.event-top__ticket",
      ticketUrl: { css: "a.event-top__ticket", attr: "href" },
      texts: {
        each: ".block--text .text__content",
        in: ".event-content",
        fields: { lines: { css: ":scope", lines: true } },
      },
      links: {
        each: ".block--text .text__content a[href]",
        in: ".event-content",
        fields: { label: ":scope", href: { css: ":scope", attr: "href" } },
      },
    },
  },
  variables: z.object({ slug: z.string().min(1) }),
  response: z.object({
    title: z.string().min(1),
    day: z.string().min(1),
    hours: z.string().nullable(),
    place: z.array(z.string()).nullable(),
    ticketLabel: z.string().nullable(),
    ticketUrl: z.string().nullable(),
    texts: z.array(z.object({ lines: z.array(z.string()) })),
    links: z.array(z.object({ label: z.string().nullable(), href: z.string() })),
  }),
  needs: {
    slug: { from: "GET /kalender", pick: (r: { events: { url: string }[] }) => r.events.map((e) => slugOf(e.url)).find(Boolean) },
  },
});
