// From captures/event-list/GET-newlook-proc_liste.asp.shape.json: the booking system's list of Gus-gus-gus sessions
// (holdtype 266), server-rendered by Halbooking in Latin-1. The page load itself carries every session from today and
// 30 days on, with date, hours, place, free places and price; another day, or a session's own page, is a form POST.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { toRow } from "../lib/events";

const session = z.object({
  id: z.string().nullable() /* item98682 */,
  title: z.string().nullable() /* Gus-gus-gus - Kun onlinekøb */,
  // Man 21. dec 2026 / 17:00 - 18:05 / Frederiksberg Svømmehal: FREDERIKSBERG KURBAD / 10 ledige pladser / DKK  195,00
  lines: z.array(z.string()).nullable(),
});

export default defineOperation({
  name: "GET /newlook/proc_liste.asp",
  effect: "read",
  rest: { method: "GET", path: "/newlook/proc_liste.asp", query: (v) => ({ type: v.type }) },
  html: {
    fields: {
      start: { css: "input#dato", attr: "value" } /* 21-12-2026 */,
      heading: "h1.nostyle" /* Tider fra 21. december og 30 dage frem. */,
      about: { css: 'meta[property="og:title"]', attr: "content" } /* Kurbad (65 minutter) med 3 saunagus */,
      // the page's infinite scroll (js/infinite.min.js) loads more sessions from this link; today the list has none
      more: { css: "a.infinite-more-link", attr: "href" },
      sessions: {
        each: 'tr.infinite-item[id^="item"]',
        in: "section#content", // on the page even when no session is listed
        fields: {
          id: { css: ":scope", attr: "id" },
          // the narrow cell holds the whole session in one block, its values a line each
          title: "td.liste_narrow div.holdinfo > span.strong",
          lines: { css: "td.liste_narrow div.holdinfo", lines: true },
        },
      },
    },
  },
  variables: z.object({ type: z.string().min(1) }),
  needs: { type: { value: "266" } },
  response: z
    .object({ start: z.string().min(1), heading: z.string().nullable(), about: z.string().nullable(), more: z.string().nullable(), sessions: z.array(session) })
    .superRefine((page, ctx) => {
      // An empty list is an empty list; sessions none of which can be read are a changed layout.
      if (page.sessions.length > 0 && !page.sessions.some((s) => toRow(s, null) !== null)) {
        ctx.addIssue({ code: "custom", path: ["sessions"], message: "no session on the list has an id, a title and a date" });
      }
    }),
});
