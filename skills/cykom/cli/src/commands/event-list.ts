import { z } from "zod";
import { CITY_HELP, CITY_IDS } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import { Failure } from "../runtime/envelope";
import { driftFingerprint } from "../runtime/fingerprint";
import getActivity from "../operations/getActivity";
import listActivities from "../operations/listActivities";
import site from "../site";
import { addDays, cardDay, countOf, isIn, isRealDate, placeOf, slugOf, toRow, type Card, type Page, type Row } from "../lib/activities";

/** Activity pages read at most in one run, one at a time: a day takes a few, the whole list some twenty. */
const MAX_PAGES = 40;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const drift = (operation: string, path: string, code: string, message: string) =>
  new Failure("drift", `${operation}: ${message}`, {
    fingerprint: driftFingerprint(site, operation, "html", path, code),
    diff: [{ path, code }],
  });

/** One activity's page, or why not: Drift on this page, or a network failure. A block by the site always ends the run. */
async function readPage(read: () => Promise<{ event: Page }>): Promise<{ page?: Page; drift?: Failure }> {
  try {
    return { page: (await read()).event };
  } catch (e) {
    if (!(e instanceof Failure)) throw e;
    if (e.kind === "drift") return { drift: e };
    if (e.kind === "network" && !e.details.blocked) return {};
    throw e;
  }
}

export default defineCommand({
  name: "event list",
  summary:
    "Public CYKOM activities in Copenhagen and Frederiksberg, or in another city with --city, on a day or period, soonest first: free drop-in run-club runs, rides and other group activities, with start and end, meeting point when the text names one, organiser, capacity, state and the activity's page",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    includeCancelled: z.boolean().default(false).describe("also activities CYKOM marks as cancelled or postponed"),
    city: z.enum(CITY_IDS).default("kbh").describe(CITY_HELP),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most activities to return (default 40)"),
  }),
  uses: [listActivities, getActivity],
  output: z.object({
    source: z.string().min(1),
    total: z.number().int().min(0),
    complete: z.boolean(),
    unreadable: z.number().int().min(0),
    events: z.array(
      z.object({
        id: z.string().min(1),
        title: z.string().min(1),
        date: isoDate,
        time: hhmm,
        endTime: hhmm.nullable(),
        venue: z.string().min(1).nullable(),
        address: z.string().min(1).nullable(),
        area: z.string().min(1),
        place: z.string().min(1).nullable(),
        organiser: z.string().min(1).nullable(),
        categories: z.array(z.string().min(1)),
        sport: z.string().min(1).nullable(),
        free: z.boolean().nullable(),
        priceDKK: z.number().min(0).nullable(),
        capacity: z.number().int().positive().nullable(),
        status: z.string().min(1).nullable(),
        soldOut: z.boolean(),
        cancelled: z.boolean(),
        url: z.string().url(),
        ticketUrl: z.string().min(1).nullable(),
        description: z.string().min(1).nullable(),
      }),
    ),
  }),
  run: async (args, { call, note }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");

    const list = await call(listActivities, {});
    const count = countOf(list.count);
    // The header counts activities but no card was found: the cards' layout changed.
    if (list.cards.length === 0 && count) throw drift(listActivities.name, "cards", "no_cards", `the page counts ${count} activities but no card was found.`);

    // The card's day is a day either side of the page's start at most (it has no year, and "Today" is the server's).
    let unreadable = 0;
    const wanted: { slug: string; card: Card; checkPlace: boolean }[] = [];
    for (const card of list.cards) {
      const place = placeOf(card.meta);
      // a card that names no place is read, and its page's place decides
      if (place && !isIn(args.city, place)) continue;
      const slug = slugOf(card.href);
      if (!slug) {
        unreadable++;
        continue;
      }
      const day = cardDay(card.meta[0], now);
      if (day && (day < addDays(from, -1) || day > addDays(to, 1))) continue;
      wanted.push({ slug, card, checkPlace: !place });
    }

    const toRead = wanted.slice(0, MAX_PAGES);
    const rows: Row[] = [];
    let requests = 1;
    let read = 0;
    let missed = wanted.length - toRead.length;
    let firstDrift: Failure | null = null;
    for (let i = 0; i < toRead.length; i++) {
      requests++;
      const { slug, card, checkPlace } = toRead[i]!;
      const outcome = await readPage(() => call(getActivity, { id: slug }));
      if (!outcome.page) {
        missed++;
        if (outcome.drift) {
          firstDrift ??= outcome.drift;
          continue;
        }
        missed += toRead.length - i - 1; // the site is not answering: send it nothing more
        break;
      }
      read++;
      if (checkPlace) {
        const where = [outcome.page.location?.address?.addressLocality, outcome.page.location?.name].find((p) => p?.trim());
        if (!where) {
          unreadable++;
          continue;
        }
        if (!isIn(args.city, where)) continue;
      }
      const row = toRow(slug, outcome.page, card, args.city);
      if (!row) unreadable++;
      else if (row.date >= from && row.date <= to) rows.push(row);
    }
    // Every page read failed the same way: the pages changed, not one odd activity.
    if (read === 0 && firstDrift && toRead.length > 1) throw firstDrift;
    note(`${requests} requests`);

    const shown = rows
      .filter((r) => args.includeCancelled || !r.cancelled)
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) || a.id.localeCompare(b.id));
    return {
      source: "cykom",
      total: shown.length,
      // An activity leaves the list once it has started, so a period with today in it may lack some.
      complete: from > now && count === list.cards.length && unreadable === 0 && missed === 0 && shown.length <= args.limit,
      unreadable,
      events: shown.slice(0, args.limit),
    };
  },
});
