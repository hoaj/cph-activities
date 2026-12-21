// From captures/event-list/GET-arrangement-id.shape.json: an event's own page, with its place (Hvor) and price (Pris) in
// the fact line, the ticket button and the text. What an event has not filled in stands there hidden and empty.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { isExhibition, slugOf } from "../lib/events";

export default defineOperation({
  name: "GET /arrangement/:id",
  effect: "read",
  rest: { method: "GET", path: "/arrangement/:id" },
  html: {
    fields: {
      title: ".main-section-arrangementer h1",
      facts: {
        each: ".div-block-27:not(.w-condition-invisible)",
        in: ".main-section-arrangementer .div-block-28",
        fields: { label: ".br-dtekst-lille-br-dtekst", value: ".br-dtekst-stor-br-dtekst" },
      },
      button: ".main-section-arrangementer a.button.sort:not(.w-condition-invisible)",
      ticket: { css: ".main-section-arrangementer a.button.sort:not(.w-condition-invisible)", attr: "href" },
      text: { css: ".main-section-arrangementer .div-block-12 .w-richtext", lines: true },
      practical: { css: ".main-section-arrangementer .rich-text-block-2", lines: true },
      links: {
        each: 'a[href*="billetto.dk/e/"]',
        in: ".main-section-arrangementer",
        fields: { href: { css: ":scope", attr: "href" }, text: ":scope" },
      },
    },
  },
  variables: z.object({ id: z.string().regex(/^[a-z0-9-]+$/i) }),
  response: z.object({
    title: z.string().min(1),
    facts: z.array(z.object({ label: z.string().nullable(), value: z.string().nullable() })).min(1),
    button: z.string().nullable(),
    ticket: z.string().nullable(),
    text: z.array(z.string()).nullable(),
    practical: z.array(z.string()).nullable(),
    links: z.array(z.object({ href: z.string().nullable(), text: z.string().nullable() })),
  }),
  needs: {
    id: {
      from: "GET /kalender",
      pick: (r: { items: { href: string | null; kind: string | null }[] }) => slugOf((r.items.find((i) => slugOf(i.href) && !isExhibition(i)) ?? r.items.find((i) => slugOf(i.href)))?.href),
    },
  },
});
