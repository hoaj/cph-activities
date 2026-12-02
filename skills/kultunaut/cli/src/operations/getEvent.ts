// From captures/event-show/GET-perl-arrmore-type-nynaut.shape.json: one event's own page.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

/** How the page begins, with status 200, for a number no event has ("… desværre ingen arrangementer"; the encoding may be wrong). */
export const NOT_FOUND = "KultuNaut kender desv";

export default defineOperation({
  name: "GET /perl/arrmore/type-nynaut",
  effect: "read",
  rest: { method: "GET", path: "/perl/arrmore/type-nynaut", query: (v) => ({ ArrNr: v.ArrNr }) },
  html: {
    fields: {
      content: "div#nautcontent",
      id: { css: "div#nautcontent [data-arrnr]", attr: "data-arrnr" },
      title: "h2.beta",
      genre: "h4.genre",
      venue: "div.event-place a",
      address: "div.event-place p",
      when: "div.event-date p",
      text: { css: "article.event-description > div", lines: true },
      paragraphs: { css: "article.event-description p", all: true },
      group: { css: "article.event-description section.event-group", lines: true },
      lonlat: { css: "div.lonlat", lines: true },
      // "Se hjemmeside": the organiser's own page, when the page has it
      home: { css: 'div.event-share a[title="Se hjemmeside"]', attr: "href" },
    },
  },
  variables: z.object({ ArrNr: z.string().regex(/^\d+$/) }),
  response: z
    .object({
      content: z.string().min(1),
      id: z.string().nullable(),
      title: z.string().nullable(),
      genre: z.string().nullable(),
      venue: z.string().nullable(),
      address: z.string().nullable(),
      when: z.string().nullable(),
      text: z.array(z.string()).nullable(),
      paragraphs: z.array(z.string()),
      group: z.array(z.string()).nullable(),
      lonlat: z.array(z.string()).nullable(),
      home: z.string().nullable(),
    })
    // only the page for an unknown number may lack them
    .refine((p) => !!p.id || p.content.startsWith(NOT_FOUND), { path: ["id"] })
    .refine((p) => !!p.title || p.content.startsWith(NOT_FOUND), { path: ["title"] })
    .refine((p) => !!p.when || p.content.startsWith(NOT_FOUND), { path: ["when"] })
    .refine((p) => p.paragraphs.length > 0 || p.content.startsWith(NOT_FOUND), { path: ["paragraphs"] }),
  needs: { ArrNr: { from: "GET /perl/arrlist/type-nynaut", pick: (r: { events: { id: string }[] }) => r.events[0]?.id } },
});
