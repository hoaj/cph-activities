// From captures/event-show/GET-det-sker-slug.shape.json: one event's own page (Drupal, server-rendered).
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const occurrence = z.object({ date: z.object({ hour_start: z.string().nullish(), hour_end: z.string().nullish() }) });
/** The page's own entry among `eventCalendar`'s, by its node id: the others are related events, usually listed first. */
export const ownEvent = z.object({
  // a list may come as an object with number keys
  event_defaults: z.object({ price_value: z.union([z.string(), z.array(z.string()), z.record(z.string(), z.string())]).nullish(), status_key: z.string().nullish(), place: z.string().nullish() }),
  event_occurrences: z.union([z.array(z.unknown()), z.record(z.string(), z.union([z.array(occurrence), z.record(z.string(), occurrence)]))]).nullish(), // [] when the event does not repeat
});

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
      // The place's own lines: before its postcode, its <br> and the next heading. A contact person's stand after them and are not read.
      heading: "div#places .kk-contact__info > h2",
      street: { css: "div#places .kk-contact__info:first-of-type > p:has(~ div.kontact__postal-city):not(br ~ p):not(div.kontact__postal-city ~ p):not(h2 ~ h2 ~ p)", all: true },
      postal: "div#places .kk-contact__info > div.kontact__postal-city span.kk-contact__postal",
      city: "div#places .kk-contact__info > div.kontact__postal-city span.kk-contact__city",
      // "Se eventet på <the house>": the house's own page of the event. Not the contact box's "Hjemmeside", which is the contact's.
      home: { css: "div.field--name-external-url a", attr: "href" },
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
    heading: z.string().nullable(),
    home: z.string().nullable(),
    settings: z.object({ eventCalendar: z.record(z.string(), z.unknown()) }),
  })
  .superRefine((p, ctx) => {
    for (const i of ownEvent.safeParse(p.settings.eventCalendar[p.nodeId]).error?.issues ?? []) ctx.addIssue({ ...i, path: ["settings", "eventCalendar", "own", ...i.path] } as never);
  }),
  needs: {
    slug: {
      from: "GET /det-sker",
      pick: (r: { events: { href: string }[] }) => r.events.map((e) => /^\/det-sker\/([^/?#]+)\/?$/.exec(e.href)?.[1]).find(Boolean),
    },
  },
});
