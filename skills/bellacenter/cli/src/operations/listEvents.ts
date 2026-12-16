// From captures/event-list/GET-besoegende-kommende-events.shape.json: the "Kommende events" page itself,
// server-rendered. One load carries every coming event and the filter buttons that tag them, so the command
// reads no other page.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { PUBLIC, publicKey, toEvent } from "../lib/events";

// Each field may be missing on one odd card: such a card is counted as unreadable, never a failed list.
const card = z.object({
  tags: z.string().nullable(),
  dates: z.array(z.string()),
  title: z.string().nullable(),
  description: z.string().nullable(),
  href: z.string().nullable(),
});

const filter = z.object({ key: z.string().nullable(), label: z.string().nullable() });

export default defineOperation({
  name: "GET /besoegende/kommende-events",
  effect: "read",
  rest: { method: "GET", path: "/besoegende/kommende-events" },
  html: {
    fields: {
      // The buttons above the list: "Offentlige Events" names the tag the public events carry.
      filters: {
        each: ".js-event-section-filter[data-tag-key]",
        in: ".js-event-section",
        fields: { key: { css: ":scope", attr: "data-tag-key" }, label: ":scope" },
      },
      cards: {
        each: ".js-event",
        in: ".js-event-section",
        fields: {
          tags: { css: ":scope", attr: "data-tag-keys" },
          // The first and last day, as dd-mm-yyyy; one <time> for a one-day event.
          dates: { css: "time", attr: "datetime", all: true },
          title: "h2",
          description: ".prose",
          // "Læs mere": the organiser's own page, often on another site; missing on some cards.
          href: { css: "ul a", attr: "href" },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ filters: z.array(filter), cards: z.array(card) }).superRefine((page, ctx) => {
    // Without the public filter the command cannot tell public events from trade fairs and congresses.
    if (publicKey(page.filters) === null) {
      ctx.addIssue({ code: "custom", path: ["filters"], message: `no filter button reads "${PUBLIC}"` });
    }
    // Cards none of which can be read are a changed layout.
    if (page.cards.length > 0 && !page.cards.some((c) => toEvent(c) !== null)) {
      ctx.addIssue({ code: "custom", path: ["cards"], message: "no card on the events page has a title and a date" });
    }
  }),
});
