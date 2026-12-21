// From captures/event-list/GET-kampprogram-kvindeligaen.shape.json: a league's match programme for the season, server-rendered,
// with the page's own filter set to one club's home matches. It names no hall: getMatch does.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const match = z.object({
  start: z.string().nullable() /* 13-01-27 18:30 */,
  teams: z.array(z.string()) /* the home team, the away team, then an empty text per TV logo */,
  score: z.string().nullable() /* 30-29, or VS before the match */,
  href: z.string().nullable() /* /match/7891 */,
});

export default defineOperation({
  name: "GET /kampprogram/:league",
  effect: "read",
  rest: { method: "GET", path: "/kampprogram/:league", query: (v) => ({ team: v.team, home_game: "1", away_game: "0" }) },
  html: {
    fields: {
      // the club the filter is set to: null when the league no longer has it
      club: "select#team option[selected]",
      matches: {
        each: ".match-program__row",
        in: ".match-program",
        fields: {
          start: ".match-program__row__date",
          teams: { css: ".match-program__row__team", all: true },
          score: ".match-program__row__score",
          href: { css: 'a[href^="/match/"]', attr: "href" },
        },
      },
      // every match's link, wherever it stands: a new markup of the rows must be Drift, not a season without matches
      links: { css: '.match-program a[href^="/match/"]', attr: "href", all: true },
    },
  },
  variables: z.object({ league: z.string().min(1), team: z.string().min(1) }),
  response: z.object({ club: z.string().min(1), matches: z.array(match), links: z.array(z.string()) }).superRefine((page, ctx) => {
    if (page.links.some((l) => !page.matches.some((m) => m.href === l))) {
      ctx.addIssue({ code: "custom", path: ["matches"], message: "the page links a match that is in none of the rows read" });
    }
    if (page.matches.length > 0 && !page.matches.some((m) => m.teams[0] === page.club)) {
      ctx.addIssue({ code: "custom", path: ["matches"], message: "no match on the page is a home match of the club asked for" });
    }
  }),
  needs: { league: { value: "kvindeligaen" }, team: { value: "16" } },
});
