// From captures/event-list/GET-root.shape.json: the front page itself, server-rendered by Squarespace, is the
// programme: every coming event as a card with its start and end, place, categories and the link to its
// tickets, then the latest past ones. The command reads no event page, nor the site's JSON or iCal formats,
// which robots.txt disallows.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

// Each field may be missing on one odd card: such a card is counted as unreadable, never a failed list.
const card = z.object({
  href: z.string().nullable(),
  title: z.string().nullable(),
  cats: z.array(z.string()),
  calendarLink: z.string().nullable() /* Google Calendar link with dates=<UTC start>/<UTC end> */,
  dates: z.array(z.string().nullable()),
  clocks: z.array(z.string().nullable()),
  place: z.string().nullable(),
  mapLink: z.string().nullable(),
  // null: the card has no excerpt
  lines: z.array(z.string()).nullable(),
  links: z.array(z.string().nullable()),
});

export default defineOperation({
  name: "GET /",
  effect: "read",
  rest: { method: "GET", path: "/" },
  html: {
    fields: {
      cards: {
        each: "article.eventlist-event",
        in: ".sqs-events-collection-list",
        fields: {
          href: { css: "a.eventlist-title-link", attr: "href" },
          title: "a.eventlist-title-link",
          cats: { css: ".eventlist-cats a", all: true },
          calendarLink: { css: "a.eventlist-meta-export-google", attr: "href" },
          dates: { css: "time.event-date", attr: "datetime", all: true },
          clocks: { css: "time.event-time-24hr, .event-time-24hr time", all: true },
          place: ".eventlist-meta-address",
          mapLink: { css: "a.eventlist-meta-address-maplink", attr: "href" },
          lines: { css: ".eventlist-excerpt", lines: true },
          links: { css: ".eventlist-excerpt a", attr: "href", all: true },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ cards: z.array(card) }).superRefine((page, ctx) => {
    // The page always shows its latest past events too, so no readable card at all is a changed layout.
    if (!page.cards.some((c) => toRow(c) !== null)) {
      ctx.addIssue({ code: "custom", path: ["cards"], message: "no card on the front page has a link, a date and a title" });
    }
  }),
});
