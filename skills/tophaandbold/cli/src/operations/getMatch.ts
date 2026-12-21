// From captures/event-list/GET-match-id.shape.json: one match, with the hall it is played in.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { matchId } from "../lib/events";

export default defineOperation({
  name: "GET /match/:id.json",
  effect: "read",
  rest: { method: "GET", path: "/match/:id.json" },
  variables: z.object({ id: z.string().regex(/^\d+$/) }),
  response: z.object({
    round: z.number().nullable(),
    league: z.object({ name: z.string().min(1) }),
    bracket: z.object({ name: z.string().nullable() }).nullable() /* Grundspil */,
    arena: z.object({ name: z.string().nullable() }).nullable(),
    status: z.string().nullable() /* pending, ended */,
  }),
  // the season's last match: one not played yet is a small answer, a played one lists every event of it
  needs: { id: { from: "GET /kampprogram/:league", pick: (r: { matches: { href: string | null }[] }) => matchId(r.matches.at(-1)?.href ?? null) ?? undefined } },
});
