import { z } from "zod";
import { CITY_HELP, CITY_IDS } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import getSeason from "../operations/getSeason";
import listGames from "../operations/listGames";
import { CLUBS, fold, isRealDate, startOf, titleOf, toRow, type Row } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: z.string().min(1),
  time: z.string().min(1),
  endTime: z.string().nullable(),
  venue: z.string().min(1),
  address: z.string().min(1),
  area: z.string().min(1),
  priceDKK: z.number().nullable(),
  free: z.boolean(),
  priceText: z.string().nullable(),
  soldOut: z.literal(true).nullable(),
  cancelled: z.boolean(),
  url: z.string().min(1),
  ticketUrl: z.string().min(1),
  description: z.string().min(1),
});

export default defineCommand({
  name: "event list",
  summary:
    "Top men's basketball in Copenhagen on a day or period, soonest first: BC Copenhagen's home matches in Basketligaen (Nørrebrohallen, Valbyhallen), play-offs included; or in another city with --city (Svendborg: Svendborg Rabbits, Arena Svendborg); with opponent, start, hall and the club's ticket shop",
  args: z.object({
    from: isoDate.optional().describe("first date a match is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date a match is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title or the hall (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also matches called off (the site marks none, so this changes nothing)"),
    city: z.enum(CITY_IDS).default("kbh").describe(CITY_HELP),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most matches to return (default 40)"),
  }),
  uses: [getSeason, listGames],
  output: z.object({ events: z.array(row), total: z.number(), complete: z.boolean(), unreadable: z.number(), elsewhere: z.array(z.string()) }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const words = fold(args.query ?? "").split(/\s+/).filter(Boolean);
    const rows: Row[] = [];
    const elsewhere: string[] = [];
    let unreadable = 0;
    const { defaultSsgtFilter: season, gameType: parts } = await call(getSeason, {});
    for (const part of parts) {
      const { gameInfo } = await call(listGames, { season: season.season, series: season.series, gameType: part.uuid });
      for (const game of gameInfo) {
        const club = CLUBS[args.city].find((c) => c.code === game.homeTeamInfo?.code);
        // Without a day: postponed, and not on any day until it has a new one.
        if (!club || game.startDateTime === null) continue;
        const start = startOf(game.startDateTime);
        if (start && (start.date < from || start.date > to)) continue;
        const r = toRow(game, start, club, part.code !== "regular", args.city);
        if (!r) unreadable++;
        else if (r === "elsewhere") elsewhere.push(`${start!.date} ${titleOf(game)}`);
        else if (words.every((w) => fold(`${r.title} ${r.venue}`).includes(w))) rows.push(r);
      }
    }
    rows.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    return {
      source: "Basketligaen (basketligaen.dk)",
      total: rows.length,
      complete: from > now && unreadable === 0 && rows.length <= args.limit,
      unreadable,
      elsewhere,
      events: rows.slice(0, args.limit),
    };
  },
});
