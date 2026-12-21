// From captures/event-list/GET-newlook-proc_liste.asp.shape.json: DGI Byen's Halbooking list of holds, server-rendered,
// 48 holds a page from today on. With ?kategori=508 it is every saunagus in Saunahuset (the regular classes and the
// events); the next page is the same path with the query of the page's a.infinite-more-link. The site's own scroll
// reads that link against the session its first page started; sent with the category again it needs none (the
// session the CLI would keep has long expired by the next run, and then gives another list). Each hold is drawn three
// times, for wide, medium and narrow screens: the narrow box holds every value, the place and the price too.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { isSaunagus, moreQuery, toRow } from "../lib/events";

const hold = z.object({
  id: z.string().nullable() /* item110033 */,
  // title, date, time, place, the gusmester, the places left, the price (only while places are left)
  lines: z.array(z.string()).nullable(),
});

export default defineOperation({
  name: "GET /newlook/proc_liste.asp",
  effect: "read",
  rest: {
    method: "GET",
    path: "/newlook/proc_liste.asp",
    query: (v) => ({ kategori: v.kategori, liste: v.liste, dato: v.dato, forrigetype: v.forrigetype, seson: v.seson, scroll: v.scroll }),
  },
  html: {
    fields: {
      holds: {
        each: "tr.infinite-item[id]",
        in: "tbody.infinite-container",
        fields: {
          id: { css: ":scope", attr: "id" },
          lines: { css: "td.liste_narrow div.holdinfo", lines: true },
        },
      },
      more: { css: "a.infinite-more-link", attr: "href" },
    },
  },
  variables: z.object({
    kategori: z.string().min(1),
    liste: z.string().optional(),
    dato: z.string().optional() /* 18-01-2027 */,
    forrigetype: z.string().optional(),
    seson: z.string().optional(),
    scroll: z.string().optional(),
  }),
  response: z.object({ holds: z.array(hold), more: z.string().nullable() }).superRefine((page, ctx) => {
    // An empty list is an empty list; holds none of which can be read, or none of which is a saunagus (the
    // category no longer filters), and a next-page link of another shape are a changed site.
    if (page.holds.length > 0 && !page.holds.some((h) => toRow(h) !== null)) {
      ctx.addIssue({ code: "custom", path: ["holds"], message: "no hold on the page has an id, a title, a date and a time" });
    }
    if (page.holds.length > 0 && !page.holds.some(isSaunagus)) {
      ctx.addIssue({ code: "custom", path: ["holds"], message: "no hold on the page is a saunagus" });
    }
    if (page.more !== null && !moreQuery(page.more)) {
      ctx.addIssue({ code: "custom", path: ["more"], message: "the next-page link has another shape" });
    }
  }),
  needs: { kategori: { value: "508" } },
});
