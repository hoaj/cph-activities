// From captures/event-list/GET-kalender-begivenhed-id.shape.json: one event's own page. Its schema.org data (one
// @graph, the Event first) holds the exact start and end in Copenhagen time and the cheapest ticket with its link;
// the title bar under the heading shows the end only when the site shows one, and the ticket button says "(Gratis)"
// when a price of 0 means free. WordPress's JSON stopped carrying these in December 2026 (hoaj/cph-activities#316).
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { slugOf } from "../lib/events";

const event = z.object({
  "@type": z.literal("Event"),
  // "2026-12-19 14:00:00", in Copenhagen time
  startDate: z.string().min(1),
  endDate: z.string().nullish(),
  offers: z.object({ price: z.union([z.string(), z.number()]).nullish(), url: z.string().nullish() }).nullish(),
});

export default defineOperation({
  name: "GET /kalender/begivenhed/:id/",
  effect: "read",
  rest: { method: "GET", path: "/kalender/begivenhed/:id/" },
  html: {
    fields: {
      ld: { css: 'script[type="application/ld+json"]:contains("startDate")', json: true },
      // ["19. december 2026", "Kl. 14:00 - 15:15"], or "Kl. 12:45" alone when the site shows no end
      when: { css: ".single-event article > .title-bar", lines: true },
      // "(Gratis)", "(210 DKK)"; null when the event has no ticket button
      ticketLabel: ".single-event article > .buttons .dimming",
    },
  },
  // the slug the list links to, such as `jul-paa-dansk`
  variables: z.object({ id: z.string().regex(/^[\w%-]+$/) }),
  response: z.object({
    ld: z.object({
      "@graph": z
        // the other entries (the site, its organisation) are not read; an Event that is not the shape above is Drift,
        // never one of them, so it is not stripped down to its @type and silently counted unreadable
        .array(z.union([event, z.object({ "@type": z.unknown() }).refine((t) => t["@type"] !== "Event", "an Event that is not the shape above")]))
        .refine((g) => g.some((t) => t["@type"] === "Event"), "the page's schema.org data holds no Event"),
    }),
    // required: without it the command could not tell an end the site shows from one it does not
    when: z.array(z.string()),
    ticketLabel: z.string().nullable(),
  }),
  needs: {
    id: {
      from: "GET /wp-json/mbm/v2/events",
      pick: (r: { items: { href: string | null }[] }) => r.items.map((i) => slugOf(i.href)).find((s) => s !== null) ?? undefined,
    },
  },
});
