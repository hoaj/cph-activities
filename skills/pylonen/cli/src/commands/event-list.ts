import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import { Failure } from "../runtime/envelope";
import { driftFingerprint } from "../runtime/fingerprint";
import getEvent from "../operations/getEvent";
import listEvents from "../operations/listEvents";
import site from "../site";
import { isRealDate, selectRows, toRow, withPage, type EventPage, type Row } from "../lib/events";

const MAX_EVENT_PAGES = 30; // each event's page is one request, read one at a time
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine(isRealDate, "no such date");
const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: isoDate,
  time: z.string().nullable(),
  endDate: z.string().nullable(),
  endTime: z.string().nullable(),
  venue: z.string().min(1),
  address: z.string().min(1),
  area: z.literal("cph"),
  organiser: z.string().nullable(),
  price: z.string().nullable(),
  priceMinDKK: z.number().nullable(),
  priceMaxDKK: z.number().nullable(),
  free: z.boolean().nullable(),
  soldOut: z.null(),
  cancelled: z.boolean(),
  url: z.string().url(),
  ticketUrl: z.string().nullable(),
  description: z.string().nullable(),
  detailsRead: z.boolean(),
});
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const drift = (operation: string, path: string, code: string, message: string) =>
  new Failure("drift", `${operation}: ${message}`, { fingerprint: driftFingerprint(site, operation, "html", path, code), diff: [{ path, code }] });

/** One event page, or why not: Drift on this page, or a network failure. A block by the site always ends the run. */
async function readPage(read: () => Promise<EventPage>): Promise<{ page?: EventPage; drift?: Failure }> {
  try {
    return { page: await read() };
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
    "Events at Pylonen, the cultural free zone under Langebro (Copenhagen), on a day or period, soonest first: start and end, organiser, entrance price, the event's text, and links to its page and tickets",
  args: z.object({
    from: isoDate.optional().describe("first date an event starts on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event starts on, YYYY-MM-DD (default: the same as --from)"),
    includeCancelled: z.boolean().default(false).describe("also events whose title says cancelled or postponed"),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  output: z.object({
    from: isoDate,
    to: isoDate,
    total: z.number().int().min(0),
    complete: z.boolean(),
    unreadable: z.number().int().min(0),
    withoutDetails: z.number().int().min(0),
    events: z.array(row),
  }),
  uses: [listEvents, getEvent],
  run: async (args, { call, note }) => {
    const from = args.from ?? today();
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");

    const list = await call(listEvents, {});
    // The page's own event links with no list item to read them from: the lists' layout changed.
    if (list.items.length === 0 && list.eventLinks.some(Boolean)) throw drift(listEvents.name, "items", "no_items", "the page links to events but no list item was found.");
    const rows = list.items.map((i) => toRow(i, site.origin));
    const readable = [...new Map(rows.filter((r): r is Row => r !== null).map((r) => [r.id, r])).values()];
    if (list.items.length > 0 && readable.length === 0) throw drift(listEvents.name, "items[].start", "no_dates", "no list item has a readable date and link.");
    const unreadable = rows.length - rows.filter(Boolean).length;

    const matched = selectRows(readable, { from, to, includeCancelled: args.includeCancelled });
    const shown = matched.slice(0, args.limit);

    // One odd or missing page leaves its row without details. Drift is when the pages in general are gone.
    const events: Row[] = [...shown];
    let requests = 1;
    let read = 0;
    let firstDrift: Failure | null = null;
    let struggling = false;
    const toRead = shown.slice(0, MAX_EVENT_PAGES);
    for (let i = 0; i < toRead.length && !struggling; i++) {
      requests++;
      const outcome = await readPage(() => call(getEvent, { id: toRead[i]!.id.slice(0, toRead[i]!.id.lastIndexOf(":")) }));
      if (outcome.page) {
        read++;
        events[i] = withPage(toRead[i]!, outcome.page);
      } else if (outcome.drift) firstDrift ??= outcome.drift;
      else struggling = true; // the site is not answering: send it nothing more
    }
    if (read === 0 && firstDrift && !struggling) {
      // No page read: ask one event outside the result, to tell odd pages from a changed layout.
      const other = readable.find((r) => !toRead.some((t) => t.id === r.id));
      if (other) {
        requests++;
        const control = await readPage(() => call(getEvent, { id: other.id.slice(0, other.id.lastIndexOf(":")) }));
        if (control.drift) throw firstDrift;
      } else if (toRead.length > 1) throw firstDrift;
    }
    note(`${requests} requests`);

    return {
      from,
      to,
      total: matched.length,
      // the page lists every event, past ones too, so nothing is missing unless a row could not be read or the limit cut it
      complete: unreadable === 0 && matched.length <= args.limit,
      unreadable,
      withoutDetails: events.filter((e) => !e.detailsRead).length,
      events,
    };
  },
});
