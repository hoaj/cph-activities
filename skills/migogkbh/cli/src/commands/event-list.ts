import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import { Failure } from "../runtime/envelope";
import { driftFingerprint } from "../runtime/fingerprint";
import getEventPage from "../operations/getEventPage";
import getEvents from "../operations/getEvents";
import listEvents from "../operations/listEvents";
import site from "../site";
import { isRealDate, selectEvents, slugOf, startsIn, type Detail, type Item, type Page } from "../lib/events";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** The command's own Drift: its result is no longer what the site holds. */
const drift = (path: string, code: string, message: string) =>
  new Failure("drift", `event list: ${message}`, { fingerprint: driftFingerprint(site, "event list", "output", path, code), diff: [{ path, code }] });

/** The list's pages asked for at most: 100 events each. */
const MAX_PAGES = 10;
const PER_PAGE = 100;

/** One event's page, or why not: Drift on this page, or a network failure. A block by the site always ends the run. */
async function readPage(read: () => Promise<Page>): Promise<{ page?: Page; drift?: Failure }> {
  try {
    return { page: await read() };
  } catch (e) {
    if (!(e instanceof Failure)) throw e;
    if (e.kind === "drift") return { drift: e };
    if (e.kind === "network" && !e.details.blocked) return {};
    throw e;
  }
}

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: hhmm.nullable(),
  endTime: hhmm.nullable(),
  venue: z.string().min(1).nullable(),
  district: z.string().min(1).nullable(),
  address: z.null(),
  area: z.literal("cph"),
  categories: z.array(z.string().min(1)),
  priceDKK: z.number().min(0).nullable(),
  free: z.literal(true).nullable(),
  soldOut: z.null(),
  cancelled: z.boolean(),
  url: z.string().min(1),
  ticketUrl: z.string().min(1).nullable(),
  description: z.string().min(1).nullable(),
});

export default defineCommand({
  name: "event list",
  summary:
    "Events in MigogKBH's Copenhagen calendar (migogkbh.dk/kalender) on a day or period, soonest first: concerts, talks, markets, family and Christmas events, with time, place (or only the district when the calendar names no house), categories, the cheapest ticket price and links to the event and its ticket seller. Single-day events only: multi-day runs (exhibitions, Tivoli's season) are counted, not listed",
  args: z.object({
    from: isoDate.optional().describe("first date, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date, YYYY-MM-DD (default: the same as --from)"),
    includeCancelled: z.boolean().default(false).describe("also events whose title says they are cancelled"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [listEvents, getEvents, getEventPage],
  output: z.object({
    source: z.string().min(1),
    total: z.number().int().min(0),
    complete: z.boolean(),
    skipped: z.object({ severalDays: z.number().int().min(0), unreadable: z.number().int().min(0) }),
    events: z.array(row),
  }),
  run: async (args, { call }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const items: Item[] = [];
    let stoppedEarly = true;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const r = await call(listEvents, { from, till: to, perPage: String(PER_PAGE), page: String(page) });
      items.push(...r.items);
      if (r.status === "end" || r.items.length === 0) {
        stoppedEarly = false;
        break;
      }
    }
    // only the events that start in the period have a row in it: the others are counted, their pages not read
    const slugs = [...new Set(items.filter((i) => startsIn(i.starts, from, to)).map((i) => slugOf(i.href)).filter((s): s is string => s !== null))];
    const details = new Map<string, Detail>();
    for (let i = 0; i < slugs.length; i += PER_PAGE) {
      for (const d of await call(getEvents, { slugs: slugs.slice(i, i + PER_PAGE) })) details.set(d.slug, d);
    }
    const pages = new Map<string, Page>();
    let firstDrift: Failure | null = null;
    let struggling = false;
    for (const slug of slugs) {
      const outcome = await readPage(() => call(getEventPage, { id: slug }));
      if (outcome.page) pages.set(slug, outcome.page);
      else if (outcome.drift) firstDrift ??= outcome.drift;
      else {
        struggling = true; // the site is not answering: send it nothing more
        break;
      }
    }
    const out = selectEvents(items, details, pages, { today: now, from, to, includeCancelled: args.includeCancelled, limit: args.limit, stoppedEarly });
    // No event of the period readable means the site's answers changed, not one odd event: Drift, so it is filed, never
    // an empty list (hoaj/cph-activities#316). One event alone may be odd, and a site that stopped answering is no Drift.
    const noSlug = items.filter((i) => !slugOf(i.href)).length;
    if (slugs.length > 1 && !struggling && out.skipped.unreadable - noSlug === slugs.length) {
      throw firstDrift ?? drift("events", "all_unreadable", `none of the period's ${slugs.length} events has a readable start: their details or pages changed.`);
    }
    return out;
  },
});
