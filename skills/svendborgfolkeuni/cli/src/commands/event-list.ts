import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import { Failure } from "../runtime/envelope";
import getTalk from "../operations/getTalk";
import listTalks from "../operations/listTalks";
import { cardOf, isRealDate, selectRows, toRow, type Card, type Row } from "../lib/events";

/** A season is about a dozen talks; two weeks have at most three. */
const MAX_PAGES = 40;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: z.string().min(1),
  time: z.string().min(1),
  endTime: z.string().nullable(),
  venue: z.string().min(1).nullable(),
  address: z.string().min(1).nullable(),
  area: z.string().min(1),
  priceDKK: z.number().nullable(),
  free: z.boolean().nullable(),
  priceText: z.string().min(1).nullable(),
  soldOut: z.literal(true).nullable(),
  cancelled: z.boolean(),
  url: z.string().min(1),
  ticketUrl: z.string().min(1).nullable(),
  description: z.string().min(1).nullable(),
});

export default defineCommand({
  name: "event list",
  summary:
    "The talks (foredrag) of Folkeuniversitetet i Svendborg on a day or period, soonest first: world politics, society, cultural history, genealogy, and science talks streamed live from Aarhus Universitet to a hall in Svendborg, each with its start, end, place, price, ticket link and text; anyone can come to one talk",
  args: z.object({
    from: isoDate.optional().describe("first date a talk is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date a talk is on, YYYY-MM-DD (default: the same as --from)"),
    includeCancelled: z.boolean().default(false).describe("also talks the site marks as cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most talks to return (default 40)"),
  }),
  uses: [listTalks, getTalk],
  output: z.object({ source: z.string().min(1), events: z.array(row), total: z.number(), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { call, note }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const { season, talks } = await call(listTalks, {});
    const cards = talks.map((t) => cardOf(t, season)).filter((c) => c !== null);
    // A talk with no readable day may be in any period, and one with no page has no place or price.
    let unreadable = cards.filter((c) => !c.date || (!c.slug && c.date >= from && c.date <= to)).length;
    const inPeriod = cards.filter((c): c is Card & { slug: string } => !!c.slug && !!c.date && c.date >= from && c.date <= to);
    const toRead = inPeriod.slice(0, MAX_PAGES);
    const rows: Row[] = [];
    let drift: Failure | null = null;
    let read = 0;
    // One page per talk of the period, one after the other: only there are the place and the price.
    for (const card of toRead) {
      try {
        const found = toRow(card, await call(getTalk, { slug: card.slug }));
        read++;
        if (!found) unreadable++;
        else if (found !== "out") rows.push(found);
      } catch (e) {
        // One odd page is an unreadable talk; Drift is when none can be read.
        if (!(e instanceof Failure) || e.kind !== "drift") throw e;
        drift ??= e;
        unreadable++;
      }
    }
    if (drift && read === 0) throw drift;
    note(`${1 + toRead.length} requests`);
    // Between two seasons the list may be empty, which looks the same as one that could not be filled.
    const cut = toRead.length < inPeriod.length || cards.length === 0;
    return selectRows(rows, { unreadable, cut }, { today: now, from, to, includeCancelled: args.includeCancelled, limit: args.limit });
  },
});
