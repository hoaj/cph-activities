// From captures/event-list/GET-api-sports-v2-season-series-game-types-filter.shape.json: the season the site's match
// programme opens on, and the parts it has so far ("Grundspil"; the play-offs, "Slutspil", are added in the spring).
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const uuid = z.string().min(1);

export default defineOperation({
  name: "GET /api/sports-v2/season-series-game-types-filter",
  effect: "read",
  rest: { method: "GET", path: "/api/sports-v2/season-series-game-types-filter" },
  variables: z.object({}),
  response: z.object({
    defaultSsgtFilter: z.object({ season: uuid, series: uuid }),
    gameType: z.array(z.object({ uuid, code: z.string() /* regular, finals */ })).min(1),
  }),
});
