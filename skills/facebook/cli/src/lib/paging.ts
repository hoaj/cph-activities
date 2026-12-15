// Reading a page's events tab past its first 8 events. Signed out, the tab's HTML holds the soonest 8; scrolled, the
// page asks its own pagination query for the rest, 8 at a time (measured on 2026-12-11: Bastard Café's 8 became 23 in
// two answers, the last with has_next_page false). When the scrolling stops early (a dialog, a slow answer), the same
// query is sent again from the page with the last answer's end_cursor. These helpers decide what to send and when to
// stop; the Operation's steps send it. Never logs values. After hoaj/facebook-groups-plugin's lib/paging.ts.

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** The events tab's pagination query, as Facebook names it in the x-fb-friendly-name header. */
export const PAGINATION = "ProfileCometAppCollectionEventsRendererPaginationQuery";

/**
 * The requests the tab must be let send: the pagination query, and the query with which the page at times loads its
 * events section again before it pages (measured on 2026-12-13: never from some addresses, every time from others). With
 * that one aborted the tab stays empty and never asks for more than its first 8 events. Both only read.
 */
export const TAB_QUERIES = /^ProfileComet(?:AppCollectionEventsRendererPagination|TopAppSection)Query$/;

/** At most this many calls past the scrolling in one reading (about 80 more events). */
export const MAX_CALLS = 10;

/** The headers the page's own pagination request carried that the replay needs; the browser adds the rest. */
export const REPLAY_HEADERS = ["content-type", "x-fb-friendly-name", "x-fb-lsd", "x-asbd-id"];

/** The cursor of the next page in an answer's documents: the last page_info that has a next page, else undefined. */
export function nextCursor(docs: unknown[]): string | undefined {
  let cursor: string | undefined;
  const walk = (x: unknown, depth: number): void => {
    if (depth > 60 || !x || typeof x !== "object") return;
    if (Array.isArray(x)) return x.forEach((y) => walk(y, depth + 1));
    const v = x as Obj;
    if (typeof v.end_cursor === "string" && v.has_next_page === true) cursor = v.end_cursor;
    for (const y of Object.values(v)) walk(y, depth + 1);
  };
  docs.forEach((d) => walk(d, 0));
  return cursor;
}

/** The ids of the events in an answer's documents. */
export function eventIdsIn(docs: unknown[]): string[] {
  const ids: string[] = [];
  const walk = (x: unknown, depth: number): void => {
    if (depth > 60 || !x || typeof x !== "object") return;
    if (Array.isArray(x)) return x.forEach((y) => walk(y, depth + 1));
    const v = x as Obj;
    if (v.__typename === "Event" && typeof v.id === "string") ids.push(v.id);
    for (const y of Object.values(v)) walk(y, depth + 1);
  };
  docs.forEach((d) => walk(d, 0));
  return ids;
}

/** The pagination request's form body again, asking for the page after `cursor`. Undefined when it has no variables. */
export function withCursor(body: string, cursor: string): string | undefined {
  const form = new URLSearchParams(body);
  const raw = form.get("variables");
  if (raw === null) return undefined;
  let vars: unknown;
  try {
    vars = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isObj(vars)) return undefined;
  form.set("variables", JSON.stringify({ ...vars, cursor }));
  return form.toString();
}
