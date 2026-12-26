import { z } from "zod";
import { citiesOf, CITY_HELP } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import listProducts from "../operations/listProducts";
import { COLLECTIONS, doorsOf, isRealDate, linesOf, ORIGIN, titleParts } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
/** The oEmbed document holds at most this many products; a collection that fills it may hold more. */
const MOST_PRODUCTS = 50;

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
  venue: z.null(),
  address: z.null(),
  area: z.string().min(1),
  priceDKK: z.number().min(0),
  soldOut: z.boolean(),
  cancelled: z.boolean(),
  description: z.string().min(1).nullable(),
  url: z.string().min(1),
  ticketUrl: z.string().min(1),
});
type Row = z.infer<typeof row>;

export default defineCommand({
  name: "event list",
  summary:
    "Upcoming singles events of Forelsket i en fart in Copenhagen, from its shop's Copenhagen events collection, on a day or period, soonest first: speed dating by age group (15–17 men and women, about 2.5 hours), mingle evenings (Pool, Matchbox) and parties, with when the doors open (speed dating), price per ticket, whether every ticket is sold out, text and the page that sells the ticket. The place is not given: it is on the event's page",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    city: z.enum(citiesOf(COLLECTIONS)).default("kbh").describe(CITY_HELP),
    includeCancelled: z.boolean().default(false).describe("also events marked as cancelled («aflyst»)"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listProducts],
  output: z.object({
    source: z.string().min(1),
    total: z.number().int().min(0),
    complete: z.boolean(),
    unreadable: z.number().int().min(0),
    events: z.array(row),
  }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");

    const { products } = await call(listProducts, { collection: COLLECTIONS[args.city]! });
    const rows: Row[] = [];
    let unreadable = 0;
    for (const p of products) {
      const parts = titleParts(p.title, now);
      if (!parts) {
        unreadable++;
        continue;
      }
      if (parts.date < from || parts.date > to) continue;
      const cancelled = /aflyst/i.test(p.title);
      if (cancelled && !args.includeCancelled) continue;
      const lines = linesOf(p.description);
      const url = `${ORIGIN}/products/${p.product_id}`;
      rows.push({
        id: p.product_id,
        title: parts.name,
        date: parts.date,
        time: doorsOf(lines),
        venue: null,
        address: null,
        area: args.city,
        priceDKK: Math.min(...p.offers.map((o) => o.price)),
        soldOut: p.offers.every((o) => !o.in_stock),
        cancelled,
        // the text's first two sentences-long lines; a heading («Om eventet», «Program») is left out
        description: lines.filter((l) => /[.!?]$/.test(l) || l.split(" ").length > 4).slice(0, 2).join(" ") || null,
        url,
        ticketUrl: url,
      });
    }
    rows.sort((a, b) => `${a.date} ${a.time ?? "99:99"}`.localeCompare(`${b.date} ${b.time ?? "99:99"}`));
    return {
      source: "Forelsket i en fart (forelsketienfart.dk)",
      total: rows.length,
      // The shop may take an event down once it has begun, so a period that takes in today may miss some.
      complete: products.length < MOST_PRODUCTS && unreadable === 0 && from > now && rows.length <= args.limit,
      unreadable,
      events: rows.slice(0, args.limit),
    };
  },
});
