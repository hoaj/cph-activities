// From captures/event-show/GET-det-sker-slug.shape.json: one event's own page (Drupal, server-rendered).
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const occurrences = z.record(z.string(), z.array(z.object({ date: z.object({ hour_start: z.string().nullish(), hour_end: z.string().nullish() }) })));

export default defineOperation({
  name: "GET /det-sker/:slug",
  effect: "read",
  rest: { method: "GET", path: "/det-sker/:slug" },
  html: {
    fields: {
      title: "h1.page-title",
      // Both are absent on an event with no text; the page's other texts are not read.
      teaser: "div.field--name-teaser",
      body: "div.field--name-body",
      nodeId: { css: "article.node--type-event.node--view-mode-full", attr: "data-node-id" },
      dateText: "div.event-info div.date-text, aside div.date-text",
      // The place's own lines: they stand before its postcode. A contact person's stand after it, or where there is none, and are not read.
      street: { css: "div#places .kk-contact__info p:has(~ div.kontact__postal-city)", all: true },
      postal: "div#places .kk-contact__info span.kk-contact__postal",
      city: "div#places .kk-contact__info span.kk-contact__city",
      settings: { css: 'script[data-drupal-selector="drupal-settings-json"]', json: true },
    },
  },
  variables: z.object({ slug: z.string().min(1) }),
  response: z.object({
    title: z.string().min(1),
    teaser: z.string().nullable(),
    body: z.string().nullable(),
    nodeId: z.string().min(1),
    dateText: z.string().nullable(),
    street: z.array(z.string()),
    postal: z.string().nullable(),
    city: z.string().nullable(),
    settings: z.object({
      eventCalendar: z.record(
        z.string(),
        z.object({
          event_defaults: z.object({ price_value: z.union([z.string(), z.array(z.string())]).nullish(), status_key: z.string().nullish(), place: z.string().nullish() }),
          event_occurrences: z.union([occurrences, z.array(z.unknown())]).nullish(), // [] when the event does not repeat
        }),
      ),
    }),
  })
  // by node id: the page's own event is not the first when it shows related ones
  .refine((p) => p.settings.eventCalendar[p.nodeId] !== undefined, { path: ["settings", "eventCalendar"] }),
  needs: {
    slug: {
      from: "GET /det-sker",
      pick: (r: { events: { href: string }[] }) => r.events.map((e) => /^\/det-sker\/([^/?#]+)\/?$/.exec(e.href)?.[1]).find(Boolean),
    },
  },
});
