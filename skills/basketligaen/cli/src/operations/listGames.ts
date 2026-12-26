// From captures/event-list/GET-api-sports-v2-game-schedule.shape.json: every match of one part of a season, played or not.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { CLUBS, hallOf } from "../lib/events";
import getSeason from "./getSeason";

/** Null, or without names, for a team not yet decided in the play-offs. */
const team = z.object({ code: z.string().nullish(), names: z.object({ long: z.string().nullish() }).nullish() }).nullish();
const game = z.object({
  uuid: z.string().min(1),
  ssgtUuid: z.string().min(1),
  startDateTime: z.string().nullable() /* 2027-01-02 17:00:00, Copenhagen's; null for a postponed match without a new day */,
  state: z.string().min(1) /* pre-game, live-game, post-game */,
  homeTeamInfo: team,
  awayTeamInfo: team,
  venueInfo: z.object({ name: z.string().nullish() }).nullish(),
});

export default defineOperation({
  name: "GET /api/sports-v2/game-schedule",
  effect: "read",
  rest: {
    method: "GET",
    path: "/api/sports-v2/game-schedule",
    query: (v) => ({ seasonUuid: v.season, seriesUuid: v.series, gameTypeUuid: v.gameType, gamePlace: "all", played: "all" }),
  },
  variables: z.object({ season: z.string().min(1), series: z.string().min(1), gameType: z.string().min(1) }),
  response: z.object({ gameInfo: z.array(game) }).superRefine((page, ctx) => {
    // A hall with a new name, or a new hall: Drift, not a club whose matches are all played out of town.
    for (const { code } of Object.values(CLUBS).flat()) {
      const home = page.gameInfo.filter((g) => g.homeTeamInfo?.code === code);
      if (home.length >= 3 && !home.some((g) => hallOf(code, g.venueInfo?.name))) {
        ctx.addIssue({ code: "custom", path: ["gameInfo"], message: "a club's home matches are all in halls this CLI does not know" });
      }
    }
  }),
  needs: {
    season: { from: getSeason.name, pick: (r) => r.defaultSsgtFilter.season },
    series: { from: getSeason.name, pick: (r) => r.defaultSsgtFilter.series },
    gameType: { from: getSeason.name, pick: (r) => r.gameType[0]?.uuid },
  },
});
