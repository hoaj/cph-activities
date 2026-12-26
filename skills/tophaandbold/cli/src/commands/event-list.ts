import { z } from "zod";
import { citiesOf, CITY_HELP } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import getMatch from "../operations/getMatch";
import listMatches from "../operations/listMatches";
import { CLUBS, fold, isRealDate, startOf, toMatch, toRow, type Row } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: z.string().min(1),
  time: z.string().nullable(),
  endTime: z.string().nullable(),
  venue: z.string().min(1),
  address: z.string().min(1),
  area: z.string().min(1),
  priceDKK: z.number().nullable(),
  free: z.boolean().nullable(),
  priceText: z.string().nullable(),
  soldOut: z.literal(true).nullable(),
  cancelled: z.boolean(),
  url: z.string().min(1),
  ticketUrl: z.string().nullable(),
  description: z.string().min(1),
});

export default defineCommand({
  name: "event list",
  summary:
    "Top handball in Copenhagen on a day or period, soonest first: the league home matches of København Håndbold (women, Kvindeligaen, Frederiksberg-Hallerne) and Ajax København (women, 1. division, Bavnehøj Arena); or in another city with --city (Svendborg: GOG, men, Herreligaen, Arena Svendborg, and GOG Dame Elite, women, 1. division, in Gudme); with opponent, start, hall, league and round, and the club's ticket shop when it has one",
  args: z.object({
    from: isoDate.optional().describe("first date a match is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date a match is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title, the league or the hall (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also matches the site marks as called off or postponed"),
    city: z.enum(citiesOf(CLUBS)).default("kbh").describe(CITY_HELP),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most matches to return (default 40)"),
  }),
  uses: [listMatches, getMatch],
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
    for (const club of CLUBS[args.city]!) {
      const page = await call(listMatches, { league: club.league, team: club.team });
      for (const entry of page.matches) {
        // An entry dated outside the period says nothing about it.
        const date = startOf(entry.start)?.date;
        if (date && (date < from || date > to)) continue;
        if (entry.teams[0] && entry.teams[0] !== page.club) continue;
        const match = toMatch(entry);
        // The list names no hall, and a home match may be played out of town: a request per match of the period.
        const r = match && toRow(match, await call(getMatch, { id: match.id }), club, args.city);
        if (!r) unreadable++;
        else if (r === "elsewhere") elsewhere.push(`${match!.date} ${match!.title}`);
        else if ((args.includeCancelled || !r.cancelled) && words.every((w) => fold(`${r.title} ${r.description} ${r.venue}`).includes(w))) rows.push(r);
      }
    }
    rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
    return {
      source: "Tophåndbold (tophaandbold.dk)",
      total: rows.length,
      complete: from > now && unreadable === 0 && rows.length <= args.limit,
      unreadable,
      elsewhere,
      events: rows.slice(0, args.limit),
    };
  },
});
