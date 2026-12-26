/** The page (hoaj/hvaskerder#89, #145): the day, the time, the filters, the list, the map, the pressed event and a place's coming days. */
import { days } from "../src/clock";
import { city } from "./city";
import { da, en, lang, pickLang, setLang, t } from "./i18n";
import type { CityMap } from "./map";
import { createPicture } from "./picture";
import { ageName, cardBack, AREAS, choiceFrom, choiceLink, colorOf, kidsName, startClock, startMinute, subName, COLORS, dayLabel, dayTitle, detail, filtered, filtersOn, heading, hm, inAddressBar, inArea, inWindow, isNight, KINDS, kindChosen, meta, anyReportUrl, NO_FILTERS, notes, periodLabel, pins, placeAs, begun, pressDay, reportUrl, sections, slideAge, PARTS, slotLabel, slotSpans, SUBS, subKey, stateOf, tags, timeAt, timeNow, todayOf, toggled, toggleSlot, toggleSub, toggleWhole, weekdays, weeks, whatLabel, where, whereLabel, whereMore, type Category, type Day, type Event, type Filters, type Place, type Slot, type Time } from "./model";
import { boxOf, isDark, type Box, type Pin } from "./view";
import { registerTools } from "./webmcp";

const REFRESH_MS = 10 * 60_000;
/** The same width as in style.css. */
const PHONE = matchMedia("(max-width: 760px)");
const STILL = matchMedia("(prefers-reduced-motion: reduce)");
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type Child = Node | string | false | null | undefined;
/** An element. Every text from a source goes in as text, never as HTML. */
function h(tag: string, attrs: Record<string, string | ((e: globalThis.Event) => void)> = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) typeof v === "string" ? el.setAttribute(k, v) : el.addEventListener(k, v);
  el.append(...children.filter((c): c is Node | string => !!c));
  return el;
}
/** `paths` is markup of ours. */
function icon(size: number, paths: string, label = ""): Node {
  const t = document.createElement("template");
  t.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${paths}</svg>`;
  return t.content;
}
/** A coloured dot: a category's. */
const dot = (color: string) => h("i", { class: "dot", style: `background:${color}` });
/** Stored when the visitor picks a language; until then their browser's decides. */
const LANG_KEY = "lang";
/** Stored when the visitor picks light or dark against their system's; read before the page is drawn, too (src/theme.ts). */
const THEME_KEY = "theme";
/** The browser's storage, which may be closed to the page: then nothing is kept. */
const stored = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {}
};
setLang(pickLang(stored(LANG_KEY), navigator.languages));
document.documentElement.lang = lang;
const words = city.words[lang];
/** The page's own words by name; some take the city's. */
const said = (key: string): string => {
  const it = t[key as keyof typeof t] as string | ((c: typeof words) => string);
  return typeof it === "string" ? it : it(words);
};
document.title = said("title");
document.querySelector<HTMLMetaElement>('meta[name="description"]')!.content = said("description");
for (const el of document.querySelectorAll<HTMLElement>("[data-t]")) el.textContent = said(el.dataset.t!);
for (const el of document.querySelectorAll<HTMLElement>("[data-t-label]")) el.setAttribute("aria-label", said(el.dataset.tLabel!));
// «Gratis» and «For børn» are links to their pages, for search engines; pressed, they filter here
if (lang === "en") for (const a of document.querySelectorAll<HTMLAnchorElement>("a.flag")) a.search = "lang=en";
/** The other language, by its code on a quiet round button over the map. The page is made anew in it, the map's names too. */
const langButton = $("lang");
langButton.textContent = t.other.short;
langButton.lang = t.other.lang;
langButton.title = t.other.name;
langButton.setAttribute("aria-label", t.other.name);
const pickLanguage = (l: string) => {
  store(LANG_KEY, l);
  location.reload();
};
langButton.onclick = () => pickLanguage(t.other.lang);

const BACK = '<path d="M15 5l-7 7 7 7"/>';
const CLOSE = '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>';
const SHARE = '<path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M5 12v7h14v-7"/>';
const DONE = '<path d="M5 12.5l4.5 4.5L19 7.5"/>';
const CHECK = '<path d="M5 12.5l4.5 4.5L19 7.5"/>';
const OUT = '<path d="M8 16L17 7"/><path d="M9.5 7H17v7.5"/>';

let now: Time = timeNow();
/** Null: today, whichever day that is. */
let chosen: string | null = null;
/** «Lige meget» to «Hvornår?», or the day chosen pressed again: the 14 days. */
let everyDay = false;
/** The times chosen under «Hvornår?»; none is the rest of today, or the whole of another day. */
let times: Slot[] = [];
/** On a phone, what the sheet under the map shows: the overview of the kinds, the list, or the search. Wider, the overview and the list are side by side, and the search is over them. */
type View = "map" | "list" | "search";
let view: View = "map";
/** Where the search goes back to. */
let beforeSearch: View = "map";
/** The last day of a period chosen in the calendar; null: one day. */
let until: string | null = null;
/** The calendar's first press, while a second may make a period of it. */
let pending: string | null = null;
/** The box open under the pill over the map, or the categories' box when nothing is found. */
type Pop = "when" | "where" | "what" | "kids" | "filters" | "others";
let pop: Pop | null = null;
/** The ages asked for from the sheet of filters: closed, they give it back. */
let popUnder: "filters" | null = null;
/** In the age box, more children than one: the youngest's slider and the oldest's, also while they are the same age. */
let siblings = false;
let query = "";
/** The areas chosen under «Hvor skal det være?»; none is the whole city. */
let areas: string[] = [];
let filters: Filters = NO_FILTERS;
let data: Day | null = null;
/** The day's places by id. */
let byId = new Map<string, Place>();
let etag: string | null = null;
let loadedAt = 0;
/** What is shown is the day as it was last seen here, and the server has not answered since. */
let unsure = false;
let eventId: string | null = null;
let placeId: string | null = null;
/** What was pressed to open the card: focus goes back there. */
let opener: { event?: string; place?: string } | null = null;
/** On a phone, the sheet's height before a card was opened. */
let cardFrom: Sheet | null = null;
/** The answers, kept in this page's history entry when an event's own page is opened in its place: back from it, they are as they were. A day that has passed is today. */
type Kept = { view: View; chosen: string | null; until: string | null; everyDay: boolean; times: Slot[]; filters: Filters; query: string; areas: string[] };
const keep = () => history.replaceState({ view, chosen, until, everyDay, times, filters, query, areas } satisfies Kept, "");
const kept = history.state as Kept | null;
if (kept?.view) {
  ({ view, everyDay, query } = kept);
  // a state kept before the ages has none, and one kept before the kinds may name a category or a kind there is no more
  filters = { ...NO_FILTERS, ...kept.filters, kinds: (kept.filters?.kinds ?? []).filter((c) => KINDS().includes(c)), subs: (kept.filters?.subs ?? []).filter((k) => KINDS().some((c) => SUBS(c).some((s) => subKey(c, s) === k))) };
  times = kept.times ?? [];
  areas = kept.areas ?? [];
  chosen = kept.chosen && kept.chosen > todayOf(now) ? kept.chosen : null;
  until = kept.until && kept.until > (chosen ?? todayOf(now)) ? kept.until : null;
}
let map: CityMap | null = null;
/** A place's events on the coming 14 days, and the day each is on: while it is open the list is of them. */
let venue: { place: Place; events: Event[]; dayOf: Map<string, string>; state: "loading" | "failed" | "done" } | null = null;
/** A card or a place's coming days are open. */
const isOpen = () => !!(venue || eventId || placeId);
/** A card, a place's days and the search keep the sheet's own heights; the overview and the list are one sheet, the bar under the map at its foot. */
const ownSheet = () => isOpen() || view === "search";
/** The 14 days at once, for every day and the search. An event is on the first day it is on. */
let week: { day: string; events: Event[]; dayOf: Map<string, string>; places: Map<string, Place>; state: "loading" | "failed" | "done"; at: number } | null = null;

const today = () => todayOf(now);
const day = () => chosen ?? today();
const isToday = () => day() === today();
/** A shared event, ?d=<its day>&e=<its id>: its day's list is opened, and its card when the day has come. */
let linked: string | null = null;
/** A shared place, ?p=<its id>: its coming days are opened once they are here. */
let linkedPlace: string | null = null;
{
  const params = new URLSearchParams(location.search);
  const [d, e] = [params.get("d"), params.get("e")];
  if (d && e && days(today()).includes(d)) {
    linked = e;
    chosen = d === today() ? null : d;
    everyDay = false;
    until = null;
  } else if (params.has("p")) linkedPlace = params.get("p");
  else if (!e) {
    const choice = choiceFrom(params, today());
    if (choice) ({ chosen, until, everyDay, times, areas, filters } = choice);
  }
}
/** The address of an event: its day and its id. */
const linkOf = (e: Event) => `?d=${dayOf(e)}&e=${inAddressBar(e.id)}`;
/** The address of a place's coming days. */
const placeLink = (p: Place) => `?p=${inAddressBar(p.id)}`;
/** The address names the event shown, else the place whose coming days are open, else what is chosen: the days, the times, the filters and the areas, so that it can be shared; with nothing chosen, it is the page's own. */
function syncUrl(): void {
  if (linked || linkedPlace) return;
  const e = eventOf(eventId);
  const want = e ? linkOf(e) : venue ? placeLink(venue.place) : choiceLink({ chosen, until, everyDay, times, areas, filters }, today());
  if (location.search !== want) history.replaceState(history.state, "", want || location.pathname);
}
/** The shared event, once its day is here: its card, with what was chosen widened if that hid it. A gone one is let go. */
function openLinked(): void {
  if (!linked || data?.day !== day()) return;
  const id = linked;
  linked = null;
  const e = data.events.find((x) => x.id === id);
  if (!e) return syncUrl();
  // the box would lie over its card
  pop = pending = null;
  if (!listed().some((x) => x.id === id)) {
    times = ["all"];
    filters = NO_FILTERS;
    areas = [];
    render();
  }
  press(e);
  rowEl(id)?.scrollIntoView({ block: "center" });
}
/** The shared place's coming days. One with nothing on in them, or a visitor who has opened something else meanwhile, lets it go. */
async function openLinkedPlace(id: string): Promise<void> {
  const got = await fetchDays();
  if (linkedPlace !== id) return;
  linkedPlace = null;
  if (!isOpen()) await enterVenue(id, got);
  syncUrl();
}
/** An event shown for the visitor's AI agent, as a shared one is: its day's list, and its card. False when it is not there. */
async function showEvent(d: string, id: string): Promise<boolean> {
  exitVenue();
  everyDay = false;
  until = linkedPlace = null;
  linked = id;
  await choose(d === today() ? null : d);
  openLinked();
  if (linked === id) linked = null;
  return eventId === id;
}
/** One day is chosen, not a period or the 14. */
const single = () => !everyDay && until === null;
/** More days than one are listed: a period, every day, or the search. */
const multi = () => !venue && (!single() || view === "search");
/** The places of what is listed. */
const placesNow = (): Map<string, Place> => (venue ? venuePlaces() : multi() ? (week?.places ?? new Map()) : byId);
/** The day an event is on: of the place's coming days, of the 14 days, or the chosen one. */
const dayOf = (e: Event) => venue?.dayOf.get(e.id) ?? (multi() ? week?.dayOf.get(e.id) : undefined) ?? day();
/** Null on another day than today: nothing has begun. */
const clockOf = (e: Event) => (dayOf(e) === today() ? now : null);
const eventOf = (id: string | null) => (id === null ? null : (data?.events.find((e) => e.id === id) ?? week?.events.find((e) => e.id === id) ?? venue?.events.find((e) => e.id === id) ?? null));
const placeOf = (e: Event | null): Place | undefined => (e?.placeId ? (placesNow().get(e.placeId) ?? byId.get(e.placeId)) : undefined);
const venuePlaces = () => new Map(venue ? [[venue.place.id, venue.place]] : []);
const inAreaNow = (a = areas) => (data ? inArea(data.events, byId, a) : []);

// --- «Hvornår?»: a day, or every day, and a time

/** The minute it is now, within the day. */
const startNow = () => startMinute(now);
const spans = () => slotSpans(times, startNow(), isToday() && single());
/** The list begins at the time now: today, with «Resten af dagen» or no time chosen. */
const fromNow = () => single() && isToday() && (!times.length || times.includes("now"));
const from = () => timeAt(day(), spans()[0]![0]);
/** Whether an event is in the times chosen on its day `d`: the spans, worked out once for a pass over many. */
// «Resten af dagen» also has what began without an end not long ago
const inSpans = (s = spans()) => (e: Event, d: string) => s.some(([a, b]) => inWindow(e, timeAt(d, a), timeAt(d, b), fromNow() && a === startNow()));
function inTime(a = areas): Event[] {
  const at = inSpans();
  return inAreaNow(a).filter((e) => at(e, day()));
}
/** The days chosen of the 14 in the area, each in the time chosen on its own day. */
function inWeek(a = areas): Event[] {
  if (!week) return [];
  const w = week;
  const inPeriod = (d: string) => everyDay || (d >= day() && d <= (until ?? day()));
  const at = inSpans();
  return inArea(w.events, w.places, a).filter((e) => {
    const d = w.dayOf.get(e.id)!;
    return inPeriod(d) && at(e, d);
  });
}
/** The day's, or the days', in an area and the time chosen, with the filters. */
const answered = (a = areas) => (single() ? filtered(inTime(a), byId, filters) : filtered(inWeek(a), placesNow(), filters));
/** What the list shows: all of a place's coming days, whatever is chosen; what the search finds in the 14 days; the day's, or the 14 days', in the area and the time chosen, with the filters. */
function listed(): Event[] {
  if (venue) return filtered(venue.events, venuePlaces(), NO_FILTERS);
  if (view === "search") return query.trim() && week ? filtered(inArea(week.events, week.places, areas), week.places, { ...NO_FILTERS, q: query }) : [];
  return answered();
}
/** «Resten af dagen» and «Hele dagen» today, «Hele dagen» on other days; then the parts of the day. */
const tiles = (): Slot[] => [...(isToday() && single() ? ["now" as const] : []), "all", ...PARTS];
/** Pressed: a time chosen, or with none the one that stands for none. */
const slotOn = (s: Slot) => times.includes(s) || (!times.length && s === (isToday() && single() ? "now" : "all"));
function pickSlot(s: Slot): void {
  times = toggleSlot(times, s);
  toStart();
  clear();
  render();
}

// --- what is collected

let loading = 0;
/** The day that is being asked for. */
let asked: string | null = null;
async function load(): Promise<void> {
  const n = ++loading;
  const wanted = (asked = day());
  const path = `/api/days/${wanted}`;
  const answer = fetch(path, { signal: AbortSignal.timeout(30_000) }).then((r) => (r.ok ? r : null)).catch(() => null);
  if (data?.day !== wanted) {
    data = null;
    byId = new Map();
    unsure = false;
    render();
    // as it was when it was last seen here, until the answer is in
    const seen = await lastSeen(path);
    const was = (await seen?.json().catch(() => null)) as Day | null | undefined;
    if (n !== loading) return;
    try {
      if (was) {
        show(was, seen!.headers.get("etag"));
        unsure = true;
        if (was.events.some((e) => e.id === linked)) openLinked();
      }
    } catch {
      // kept by an older version of the page, in a shape this one cannot show: the answer takes its place
      data = null;
      byId = new Map();
    }
  }
  let got: Day | null = null;
  let tag: string | null = null;
  const res = await answer;
  try {
    if (res) {
      tag = res.headers.get("etag");
      // the same day as is shown is not read again
      if (data !== null && tag !== null && tag === etag) got = data;
      else {
        const copy = res.clone();
        got = await res.json();
        void keepSeen(path, copy);
      }
    }
  } catch {}
  if (n !== loading) return;
  asked = null;
  if (got) unsure = false;
  // a day only last seen here is asked for again in a minute
  loadedAt = Date.now() - (unsure ? REFRESH_MS - 60_000 : 0);
  // what is shown stays; a day with nothing to show, or only what was last seen, says so
  if (!got && !data) return render();
  if (got && got !== data) show(got, tag);
  else renderOverview(), renderNotes();
  // the shared event was not in what was last seen, and another has been opened since: that one stays
  if (isOpen()) linked = null;
  openLinked();
  // the answer was what is already shown, or the shared event is no more
  if (!framed) select();
}
function show(got: Day, tag: string | null): void {
  etag = tag;
  data = got;
  byId = new Map(got.places.map((p) => [p.id, p]));
  render();
  // from here on the sheet slides to a new height; before, it only gets its first one
  requestAnimationFrame(() => side.classList.add("slides"));
}
/** The days seen here before, each as it last was, so that the page has its events at once; the server's answer then takes their place. */
const SEEN = "days";
const lastSeen = async (path: string): Promise<Response | undefined> => {
  try {
    return await (await caches.open(SEEN)).match(path);
  } catch {} // none in a private window or without https
};
async function keepSeen(path: string, res: Response): Promise<void> {
  try {
    const cache = await caches.open(SEEN);
    await cache.put(path, res);
    // the days gone by
    for (const { url } of await cache.keys()) if (url.slice(-10) < today()) await cache.delete(url);
  } catch {}
}

/** Today and the 13 days after, each null when it could not be had. */
const fetchDays = () =>
  Promise.all(days(today()).map((d) => fetch(`/api/days/${d}`, { signal: AbortSignal.timeout(30_000) }).then((r) => (r.ok ? (r.json() as Promise<Day>) : null)).catch(() => null)));
/** The 14 days, asked for once, and again when they are older than the day's own refresh or a new day has begun; after a failure, a minute later. What is shown stays while they load. */
let weekAsked = false;
async function loadWeek(retry = false): Promise<void> {
  const fresh = week?.day === today() && Date.now() - week.at < (week.state === "failed" ? 60_000 : REFRESH_MS);
  if (weekAsked || (fresh && !retry)) return;
  weekAsked = true;
  if (!week || week.state === "failed" || week.day !== today()) {
    week = { day: today(), events: [], dayOf: new Map(), places: new Map(), state: "loading", at: Date.now() };
    render();
  }
  const got = await fetchDays();
  weekAsked = false;
  const next = { day: today(), events: [] as Event[], dayOf: new Map<string, string>(), places: new Map<string, Place>(), state: got.some(Boolean) ? ("done" as const) : ("failed" as const), at: Date.now() };
  for (const g of got) {
    for (const p of g?.places ?? []) if (!next.places.has(p.id)) next.places.set(p.id, p);
    for (const e of g?.events ?? []) if (!next.dayOf.has(e.id)) (next.events.push(e), next.dayOf.set(e.id, g!.day));
  }
  // a reload that failed leaves what was had
  if (next.state === "failed" && week?.state === "done") return;
  week = next;
  render();
}

// --- the pill over the map: the days and times chosen, and the areas; each opens its box under it

const CALENDAR = '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>';
const PIN = '<path d="M12 21c4.5-5 7-8.4 7-11.4A7 7 0 0 0 5 9.6c0 3 2.5 6.4 7 11.4z"/><circle cx="12" cy="9.6" r="2.5"/>';
const whenButton = $("when-btn");
const whereButton = $("where-btn");
whenButton.prepend(icon(18, CALENDAR));
whereButton.prepend(icon(18, PIN));
const period = () => periodLabel(day(), until ?? day(), everyDay, now);
const slot = () => slotLabel(times, isToday() && single());
/** "Lør 19. dec., aften": the days and the times in a line. */
const when = () => `${period()}, ${slot().toLocaleLowerCase(t.locale)}`;
function renderPill(): void {
  whenButton.querySelector("b")!.textContent = period();
  whenButton.querySelector("small")!.textContent = slot();
  whenButton.setAttribute("aria-label", t.whenPill(when()));
  whenButton.setAttribute("aria-expanded", String(pop === "when"));
  const badge = whereButton.querySelector("i")!;
  badge.hidden = !areas.length;
  badge.textContent = String(areas.length);
  whereButton.classList.toggle("on", areas.length > 0);
  whereButton.setAttribute("aria-label", t.wherePill(AREAS.length ? `${words.name}, ${whereLabel(areas)}` : words.name));
  whereButton.setAttribute("aria-expanded", String(pop === "where"));
}
whenButton.onclick = () => openPop(pop === "when" ? null : "when");
whereButton.onclick = () => openPop(pop === "where" ? null : "where");
/** What opened the box: focus goes back there. */
let popFrom: HTMLElement | null = null;
/** When a box was last closed: the press that closed it must not also close a card on the map. */
let popClosedAt = 0;
/** A box opened, another in its place, or none. A card under it is closed, but not by «⋯», which changes nothing that is shown. */
function openPop(p: Pop | null): void {
  const was = pop;
  // from one box to another by a button outside it, as «For børn» is, focus goes back to that button
  if (p && (!was || !popBox.contains(document.activeElement))) popFrom = document.activeElement as HTMLElement | null;
  pop = p;
  pending = null;
  siblings = false;
  const under = popUnder;
  popUnder = p === "kids" && (was === "filters" || under) ? "filters" : null;
  // the sheet of filters begins at the categories and leaves no field open behind it; the ages, asked for from it, keep the one that is
  if (p === "filters" ? !was : !p && (was === "filters" || under)) leaveField();
  popBox.style.removeProperty("min-height");
  if (p && p !== "others") close();
  if (!p) popClosedAt = performance.now();
  render();
  // back from the ages: to the button that asked for them
  if (p) popBox.querySelector<HTMLElement>(was === "kids" && p === "filters" ? '[data-key="flag-kids"]' : "h2")?.focus({ preventScroll: true });
  else if (was && (!document.activeElement || document.activeElement === document.body)) popFrom?.focus({ preventScroll: true });
}
const popBox = $("pop");
/** The box: the calendar and the times, the areas, or the kinds with what each colour is. Each with how many there are, and a button that closes it. */
// a press anywhere else closes the box: the shade covers all but the box. On the click, not before it: a touch's click would land on what the shade uncovered
$("shade").addEventListener("click", () => openPop(popUnder));
function renderPop(): void {
  popBox.hidden = !pop;
  popBox.classList.toggle("sheet", pop === "filters" || !!popUnder);
  $("open-filters").setAttribute("aria-expanded", String(pop === "filters"));
  $("others").setAttribute("aria-expanded", String(pop === "others"));
  $("shade").hidden = !pop;
  if (!pop) return void popBox.replaceChildren();
  const active = document.activeElement as HTMLElement | null;
  const key = active && popBox.contains(active) ? active.dataset.key : undefined;
  const n = listed().length;
  const state = loadState();
  const waiting = state !== "done";
  const head = (title: string) => h("div", { class: "pop-head" }, h("h2", { id: "pop-title", tabindex: "-1" }, title), h("button", { type: "button", class: "close", "data-key": "close", "aria-label": t.close, click: () => openPop(popUnder) }, icon(18, CLOSE)));
  const show = h("button", { type: "button", class: "primary", "data-key": "show", click: () => openPop(null) }, state === "failed" ? t.failed : waiting ? t.loading : t.show(n)) as HTMLButtonElement;
  let body: (Node | false | null)[];
  if (pop === "when") {
    const all = days(today());
    const [from, to] = [day(), until ?? day()];
    const cells = weeks(today()).map((d) => {
      if (d === null) return h("span", {});
      const on = everyDay || (d >= from && d <= to);
      const end = !everyDay && (d === from || d === to);
      return h("button", { type: "button", class: `d${end ? " end" : on ? " in" : ""}${d === today() ? " today" : ""}`, "data-key": d, "aria-pressed": String(on), "aria-label": dayTitle(d, all.indexOf(d), now), click: () => pressCal(d) }, String(Number(d.slice(8))));
    });
    body = [
      head(t.when),
      h("div", { class: "hint-row" }, h("p", { class: "hint" }, t.periodHint), h("button", { type: "button", class: "flag", "data-key": "every", "aria-pressed": String(everyDay), click: () => (everyDay ? ((everyDay = false), void choose(chosen)) : setEveryDay()) }, t.everyDay)),
      h("div", { class: "cal", role: "group", "aria-label": t.day }, ...weekdays().map((w) => h("span", { class: "wd", "aria-hidden": "true" }, w)), ...cells),
      h("div", { class: "slots", role: "group", "aria-label": t.timeRange }, ...tiles().map((s) => h("button", { type: "button", class: "slot", "data-key": `slot-${s}`, "aria-pressed": String(slotOn(s)), click: () => pickSlot(s) },
        h("b", {}, t.slots[s][0]!), h("span", {}, s === "now" ? t.fromTime(hm(startNow())) : t.slots[s][1]!)))),
      show,
    ];
  } else if (pop === "kids") {
    // a slider for the child's age, from «Alle»; with more children one for the youngest and one for the oldest: what fits both fits those between
    const ages = filters.kids ? filters.ages : null;
    const two = !!ages && (siblings || ages[0] !== ages[1]);
    const withAges = (to: [number, number] | null): Filters => ({ ...filters, kids: true, adults: false, ages: to });
    const count = () => (state === "failed" ? t.failed : waiting ? t.loading : t.show(countOf(withAges(filters.kids ? filters.ages : null))));
    const go = h("button", { type: "button", class: "primary", "data-key": "show", click: () => { if (!filters.kids) setFilters(withAges(null)); openPop(null); } }, count());
    const said = (a: number) => (a < 0 ? t.allKids : t.ageLabel(a));
    const slider = (child: 0 | 1 | null): HTMLElement => {
      const name = child === null ? t.agesTitle : child === 0 ? t.youngest : t.oldest;
      const at = ages ? ages[child ?? 0] : -1;
      const value = h("b", {}, said(at));
      const input = h("input", { type: "range", min: "-1", max: "12", value: String(at), "data-key": `age-${child ?? 0}`, "aria-label": name, "aria-valuetext": said(at) }) as HTMLInputElement;
      // while it is dragged only the words change: a box drawn again would let go of the slider
      input.oninput = () => {
        const to = slideAge(ages, child, Number(input.value));
        filters = withAges(to);
        const a = to ? to[child ?? 0] : -1;
        input.value = String(a);
        value.textContent = said(a);
        input.setAttribute("aria-valuetext", said(a));
        go.textContent = count();
      };
      input.onchange = () => {
        if (!filters.ages) siblings = false;
        setFilters(filters);
      };
      const press = (a: number) => {
        input.value = String(a);
        input.dispatchEvent(new globalThis.Event("input"));
        input.dispatchEvent(new globalThis.Event("change"));
      };
      return h("div", { class: "age" }, h("p", {}, child !== null && h("small", {}, name), value), input,
        h("div", { class: "stops", "aria-hidden": "true" }, ...[...Array(14).keys()].map((i) => h("span", { style: `--i:${i}`, click: () => press(i - 1) }, i ? ageName(i - 1) : t.allStop))));
    };
    body = [
      head(t.agesTitle),
      ...(two ? [slider(0), slider(1)] : [slider(null)]),
      ages && h("button", { type: "button", class: "skip", "data-key": "siblings", click: () => { siblings = !two; setFilters(withAges(two ? [ages[0], ages[0]] : ages)); } }, two ? t.oneChild : t.moreChildren),
      go,
      filters.kids && h("button", { type: "button", class: "skip", "data-key": "kids-off", click: () => { setFilters(toggled(filters, "kids")); openPop(popUnder); } }, t.kidsOff),
    ];
  } else if (pop === "where") {
    // the cities, each a page of its own, which opens at what is chosen here; then this one's areas, each with how many there are in it
    const chose = choiceLink({ chosen, until, everyDay, times, areas: [], filters }, today());
    body = [
      head(t.whereTitle),
      h("h3", {}, t.city),
      h("div", { class: "cities", role: "group", "aria-label": t.city }, ...city.cities.map(({ id, name, url }) => id === city.id
        ? h("button", { type: "button", class: "city", "data-key": `city-${id}`, "aria-current": "true", click: () => openPop(null) }, name[lang], icon(16, CHECK))
        : h("a", { class: "city", "data-key": `city-${id}`, href: url + chose }, name[lang]))),
      AREAS.length > 0 && h("h3", {}, t.area),
      AREAS.length > 0 && h("div", { class: "areas", role: "group", "aria-label": t.area }, ...[{ id: "all", name: t.allCity }, ...AREAS].map(({ id, name }) => {
        const k = waiting ? null : answered(id === "all" ? [] : [id]).length;
        return h("button", { type: "button", class: `kind${k === 0 ? " zero" : ""}`, "data-key": `area-${id}`, "aria-pressed": String(id === "all" ? !areas.length : areas.includes(id)), click: () => pickArea(id) }, name, k !== null && h("small", {}, String(k)));
      })),
      AREAS.length > 0 && show,
    ];
  } else if (pop === "others") {
    // on a phone: what has a round button of its own beside a wider map
    const either = (label: string, key: string, options: [name: string, on: boolean, pick: () => void, lang?: string][]) => h("div", { class: "either" }, h("span", {}, label),
      h("div", { role: "group", "aria-label": label }, ...options.map(([name, on, pick, l], i) => h("button", { type: "button", ...(l && { lang: l }), "data-key": `${key}-${i}`, "aria-pressed": String(on), click: () => { if (!on) pick(); } }, name))));
    body = [
      head(t.others),
      either(t.theme, "theme", [[t.light, !isDark(), () => pickTheme(false)], [t.dark, isDark(), () => pickTheme(true)]]),
      either(t.language, "lang", [en.other, da.other].map((o) => [o.name, o.lang === lang, () => pickLanguage(o.lang), o.lang])),
      h("a", { class: "report-any", "data-key": "report", href: reportHref(), target: "_blank", rel: "noopener" }, icon(TOOL_ICON, REPORT), t.reportAny),
    ];
  } else if (pop === "filters") {
    // the sheet over a phone's list: the flags and the categories as under the map
    body = [
      head(t.filters),
      h("div", { class: "flags" }, ...FLAGS.map(([, key]) => flagButton(key, waiting))),
      h("div", { class: "kinds", role: "group", "aria-label": t.kinds }, ...kindNodes(waiting)),
      show,
    ];
  } else {
    const none = !filtersOn({ ...filters, q: "" });
    body = [
      head(t.what),
      h("div", { class: "flags" }, h("button", { type: "button", class: "flag", "data-key": "all", "aria-pressed": String(none), click: () => setFilters({ ...NO_FILTERS, q: filters.q }) }, t.everything), ...FLAGS.map(([, key]) => flagButton(key, waiting))),
      h("h3", {}, t.colorsTitle),
      h("ul", { class: "colors" }, ...KINDS().map((c) => h("li", {},
        h("button", { type: "button", "data-key": `kind-${c}`, "aria-pressed": String(filters.kinds.includes(c)), click: () => setFilters(toggleWhole(filters, c)) },
          h("i", { class: "swatch", style: `--c:${COLORS[c]}` }), h("span", {}, h("b", {}, t.categories[c]), h("small", {}, t.kindAbout[c])), h("em", {}, waiting ? "" : String(countOf({ ...filters, kinds: [c], subs: [] }))), h("span", { class: "box" }, icon(14, CHECK)))))),
      show,
    ];
  }
  popBox.replaceChildren(...body.filter((x): x is Node => !!x));
  popBox.setAttribute("aria-labelledby", "pop-title");
  if (key) popBox.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}
/** A day pressed in the calendar: that day, or with the one pressed before it the days between. */
function pressCal(d: string): void {
  const r = pressDay(pending, d);
  everyDay = false;
  until = r.to === r.from ? null : r.to;
  void choose(r.from === today() ? null : r.from);
  pending = r.pending;
}
function setEveryDay(): void {
  everyDay = true;
  until = pending = null;
  times = times.filter((s) => s !== "now");
  toStart();
  clear();
  render();
  void loadWeek();
}
/** Another day, or the first of a period, at the times chosen; «Resten af dagen» is one day's, today's. */
function choose(d: string | null): Promise<void> {
  chosen = d;
  times = times.filter((s) => s !== "now" || (isToday() && single()));
  toStart();
  clear();
  if (data?.day === day()) render();
  if (multi()) void loadWeek();
  return load();
}

// --- the map's buttons: the area chosen, all of it again, where the visitor is, the theme and the language

/** «Hele byen», or an area added or taken away under «Hvor skal det være?»; the map shows them. */
function pickArea(id: string): void {
  areas = id === "all" ? [] : AREAS.map((a) => a.id).filter((a) => (a === id) !== areas.includes(a));
  framed = true;
  clear();
  render();
  map?.areas(areas);
}
// the map's three round buttons draw their icons at one size, so none looks smaller than the rest
const TOOL_ICON = 20;
$("zoom-out").prepend(icon(TOOL_ICON, '<path d="M14 3h7v7M10 21H3v-7M21 3l-7 7M3 21l7-7"/>'));
// a speech bubble with «!»: something wrong, or an event the page does not have; the form says what was looked at
const REPORT = '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M12 7v4"/><path d="M12 14h.01"/>';
const reportHref = () => anyReportUrl(location.hostname, everyDay ? "alle dage" : until ? `${day()} til ${until}` : day(), [when(), whatLabel(filters), whereLabel(areas)]);
const reportAny = $<HTMLAnchorElement>("report-any");
reportAny.prepend(icon(TOOL_ICON, REPORT));
reportAny.title = t.reportAny;
reportAny.addEventListener("click", () => (reportAny.href = reportHref()));
// light or dark: the moon, or in the dark the sun, for the other. The page is as the system is until one chooses
const MOON = '<path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a7 7 0 0 0 10.7 10.7z"/>';
const SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>';
const themeButton = $("theme");
function nameTheme(): void {
  themeButton.replaceChildren(icon(TOOL_ICON, isDark() ? SUN : MOON));
  themeButton.title = isDark() ? t.toLight : t.toDark;
  themeButton.setAttribute("aria-label", themeButton.title);
}
nameTheme();
function setTheme(dark: boolean): void {
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = getComputedStyle(root).getPropertyValue("--bg");
  nameTheme();
  map?.theme();
  if (pop === "others") renderPop();
}
const systemDark = matchMedia("(prefers-color-scheme: dark)");
function pickTheme(dark: boolean): void {
  setTheme(dark);
  // the same as the system's: no choice of their own, and the page follows it again
  store(THEME_KEY, dark === systemDark.matches ? "" : dark ? "dark" : "light");
}
themeButton.onclick = () => pickTheme(!isDark());
systemDark.addEventListener("change", () => !stored(THEME_KEY) && setTheme(systemDark.matches));
// on a phone, for the three before it
const othersButton = $("others");
othersButton.prepend(icon(TOOL_ICON, '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.5"/>'));
othersButton.title = t.others;
othersButton.onclick = () => openPop(pop === "others" ? null : "others");
$("zoom-out").onclick = () => {
  // out to the areas, or the city: not back to the pins it opened on, nor to those a filter leaves
  framed = zoomedOut = true;
  openedOn = null;
  map?.areas(areas);
};
// a crosshair: where the visitor is; faint while it is looked for, and off once they have said no
const locate = $<HTMLButtonElement>("locate");
locate.prepend(icon(TOOL_ICON, '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'));
locate.title = t.findMe;
locate.onclick = () => map?.locate() && locate.classList.add("busy");
function located(denied: boolean): void {
  locate.classList.remove("busy");
  if (denied) (locate.disabled = true), (locate.title = t.notFound), locate.setAttribute("aria-label", t.notFound);
}

// --- the overview under the map: how many, the flags and the kinds, each with how many it has; the list, and the search

const SEARCH = '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>';
const LIST = '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>';
const MAP = '<path d="M9 4L3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>';
const search = $<HTMLInputElement>("search");
search.placeholder = t.searchHint;
search.value = query;
search.before(icon(18, SEARCH));
$("open-search").append(icon(18, SEARCH));
const FLAGS = [["f-free", "free"], ["f-kids", "kids"], ["f-adults", "adults"]] as const;
function setFilters(f: Filters): void {
  filters = f;
  clear();
  // beside the map, and in a phone's sheet over the list, the choices are there from anywhere in it: what they leave is seen from its start
  if (!PHONE.matches || pop === "filters" || popUnder) toStart();
  render();
}
/** The category whose field is open under the map: its kinds in place of the categories, each to choose, or all of them at once. */
let openKind: Category | null = null;
/** Into a category's field, or back to the categories; the button pressed gives its place to the one that leads back. */
function openField(c: Category | null): void {
  const from = openKind;
  const list = $("kinds-list");
  const chips = $("chips");
  // on a phone the field takes the place of the flags and the categories, at their height, so the sheet under the map stays where it is; over the list they are not there
  if (c && !from && PHONE.matches && side.dataset.view !== "list" && chips.offsetHeight > 0) list.style.setProperty("--kinds-h", `${chips.offsetHeight}px`);
  if (!c) list.style.removeProperty("--kinds-h");
  chips.toggleAttribute("data-field", !!c);
  // the sheet of filters keeps its height too: what is pressed in it does not move away under the finger
  if (pop === "filters" && c && !from) popBox.style.minHeight = `${popBox.offsetHeight}px`;
  openKind = c;
  render();
  (pop === "filters" ? popBox : $("kinds-list")).querySelector<HTMLElement>(`[data-kind="${c ? "back" : from}"]`)?.focus({ preventScroll: true });
}
function leaveField(): void {
  openKind = null;
  $("chips").removeAttribute("data-field");
  $("kinds-list").style.removeProperty("--kinds-h");
}
// «For børn» asks the children's ages first
for (const [id, key] of FLAGS) {
  $(id).onclick = (e) => {
    e.preventDefault();
    if (key === "kids") openPop(pop === "kids" ? null : "kids");
    else setFilters(toggled(filters, key));
  };
  // a link pressed as a button: Space too, as Enter
  $(id).onkeydown = (e) => { if (e.key === " " && $(id).tagName === "A") { e.preventDefault(); $(id).click(); } };
}
/** What the counts are of: the day's or the days' in the area and the time chosen. */
const pool = (): Event[] => (single() ? inTime() : inWeek());
const countOf = (f: Filters): number => filtered(pool(), placesNow(), f).length;
/** How many there would be with the flag on, «For børn» and «For voksne» each without the other. */
const withFlag = (key: "free" | "kids" | "adults"): Filters => toggled({ ...filters, [key]: false }, key);
/** A flag in the categories' box, as under the map. */
const flagButton = (key: "free" | "kids" | "adults", waiting: boolean) =>
  h("button", { type: "button", class: "flag", "data-key": `flag-${key}`, "aria-pressed": String(filters[key]), click: () => (key === "kids" ? openPop("kids") : setFilters(toggled(filters, key))) },
    h("span", {}, key === "kids" ? kidsName(filters) : t[`${key}Filter`]), h("small", {}, waiting ? "" : String(countOf(withFlag(key)))));
/** To the overview, the list or the search. On a phone the search has the sheet high, above the keyboard. */
function setView(v: View): void {
  const from = view;
  if (v === "search" && view !== "search") beforeSearch = view;
  view = v;
  if (v === "search") search.value = query = "";
  clear();
  const top = side.getBoundingClientRect().top;
  if (PHONE.matches) {
    // the bar's height is the overview's, which the search hides
    renderOverview();
    // to the search the sheet has its height at once, for the keyboard, and is only uncovered from below upwards
    side.classList.toggle("dragged", v === "search");
    setSheet(listSheet());
    void side.offsetHeight;
    side.classList.remove("dragged");
  }
  if (v === "list") toStart();
  else scroller.scrollTop = 0;
  render();
  if (multi()) void loadWeek();
  (v === "search" ? search : v === "list" ? list : from === "search" ? $("open-search") : $("to-list")).focus({ preventScroll: true });
  // the phone's browser may have scrolled the page itself for its keyboard
  if (from === "search") scrollTo(0, 0);
  if (STILL.matches) return;
  // uncovered, not moved: a sheet that starts further down makes the page one that scrolls, and the phone's browser then scrolls it to the field
  const by = top - side.getBoundingClientRect().top;
  if (v === "search" && PHONE.matches && by > 0) side.animate({ clipPath: [`inset(${by}px 0 0 round 24px 24px 0 0)`, "inset(0 0 0 round 24px 24px 0 0)"] }, { duration: 220, easing: "ease-out" });
  if (from === "search") for (const id of ["overview", "results"]) $(id).animate({ opacity: [0, 1] }, { duration: 200, easing: "ease-out" });
}
$("to-list").onclick = () => setView(view === "map" ? "list" : "map");
$("open-search").onclick = () => setView("search");
$("open-filters").onclick = () => openPop("filters");
$("search-cancel").onclick = () => setView(beforeSearch);
// Escape in the search goes back, unless it closes a card
search.addEventListener("keydown", (e) => e.key === "Escape" && !eventId && !placeId && setView(beforeSearch));
search.addEventListener("input", () => {
  query = search.value;
  clear();
  render();
});
/** Whether what is listed is here: a place's coming days, the days chosen, or the day. */
const loadState = (): "loading" | "failed" | "done" => (venue ? venue.state : multi() ? (week?.state ?? "loading") : data ? "done" : asked ? "loading" : "failed");
/** What could not be had asked for again. */
const retry = () => void (venue ? enterVenue(venue.place.id) : multi() ? loadWeek(true) : load());
/** Only the last seen is shown, and the server did not answer. */
const outdated = () => unsure && !asked && !venue && !multi();
const failedText = h("span");
$("failed").append(failedText, " ", h("button", { type: "button", class: "link", click: retry }, t.retry));
/** The categories, or the field of the one that is open, under the map and in the sheet of filters. */
function kindNodes(waiting: boolean): HTMLElement[] {
  /** How many the other filters leave of a category or a kind alone. */
  const only = (f: Partial<Filters>): string => (waiting ? "" : String(countOf({ ...filters, kinds: [], subs: [], ...f })));
  const c = openKind;
  if (c) {
    const { whole } = kindChosen(filters, c);
    return [h("div", { class: "field", style: `--c:${COLORS[c]}` },
      h("div", { class: "field-head" },
        h("button", { type: "button", class: "back", "data-kind": "back", "data-key": "kind-back", "aria-label": t.backToKinds, click: () => openField(null) }, icon(16, BACK), t.allKinds),
        h("b", {}, t.kindShort[c]),
        h("button", { type: "button", class: "all", "data-kind": "all", "data-key": "kind-all", "aria-pressed": String(whole), click: () => setFilters(toggleWhole(filters, c)) }, whole ? t.unpickAll : t.pickAll)),
      h("div", { class: "subs" }, ...SUBS(c).map((s) => {
        const on = whole || filters.subs.includes(subKey(c, s));
        const k = only({ subs: [subKey(c, s)] });
        const name = t.subcategories[c]![s]!;
        return h("button", { type: "button", class: "chip", "data-kind": subKey(c, s), "data-key": `kind-${subKey(c, s)}`, "aria-pressed": String(on), "aria-label": `${name}${k && `, ${k}`}`, click: () => setFilters(toggleSub(filters, c, s)) }, h("span", {}, name), h("small", {}, k));
      })))];
  }
  return KINDS().map((c) => {
    const { whole, some } = kindChosen(filters, c);
    const k = some ? t.someOf(some, SUBS(c).length) : only({ kinds: [c] });
    return h("button", { type: "button", class: "chip", "data-kind": c, "data-key": `kind-${c}`, "aria-pressed": whole ? "true" : some ? "mixed" : "false", "aria-label": `${t.categories[c]}${k && `, ${k}`}`, style: `--c:${COLORS[c]}`, click: () => openField(c) }, dot(COLORS[c]), t.kindShort[c], h("small", {}, k));
  });
}
/** The overview: how many there are and of what, and each flag and kind with how many it would show. */
function renderOverview(): void {
  const shown = venue ? "list" : view;
  side.dataset.view = shown;
  // a place's coming days have no search and no filters
  $("overview").hidden = view === "search" || !!venue;
  $("searchbar").hidden = view !== "search" || !!venue;
  $("results").hidden = PHONE.matches && shown === "map";
  const state = loadState();
  const waiting = state !== "done";
  // a place's coming days say it in their own list
  failedText.textContent = outdated() ? t.outdated : t.failed;
  $("failed").hidden = (state !== "failed" && !outdated()) || !!venue;
  $("to-list").replaceChildren(icon(20, view === "map" ? LIST : MAP));
  $("to-list").setAttribute("aria-label", view === "map" ? t.toList : t.toMap);
  if (venue) return;
  $("f-kids").querySelector("span")!.textContent = kidsName(filters);
  $("f-kids").setAttribute("aria-expanded", String(pop === "kids"));
  for (const [id, key] of FLAGS) {
    $(id).setAttribute("aria-pressed", String(filters[key]));
    $(id).querySelector("small")!.textContent = waiting ? "" : String(countOf(withFlag(key)));
  }
  const chosenOn = filtersOn({ ...filters, q: "" });
  $("open-filters").classList.toggle("on", chosenOn > 0);
  $("open-filters").querySelector("small")!.textContent = chosenOn ? String(chosenOn) : "";
  // the box over the page has its own
  const focused = popBox.contains(document.activeElement) ? undefined : (document.activeElement as HTMLElement | null)?.dataset.kind;
  $("kinds-list").replaceChildren(...kindNodes(waiting));
  if (focused) $("kinds-list").querySelector<HTMLElement>(`[data-kind="${focused}"]`)?.focus();
}

// --- a place's coming days

/** Its events on today and the 13 days after, from the same days the page asks for. `shared`: those days, had already for a shared place's address. */
async function enterVenue(id: string, shared?: (Day | null)[]): Promise<void> {
  const place = shared ? shared.flatMap((g) => g?.places ?? []).find((p) => p.id === id) : placesNow().get(id);
  if (!place) return;
  const mine = { place, events: [] as Event[], dayOf: new Map<string, string>(), state: "loading" as "loading" | "failed" | "done" };
  venue = mine;
  clear();
  if (PHONE.matches) setSheet("open");
  render();
  scroller.scrollTop = 0;
  // not with no click before: the button would wear the ring (see focusCard)
  if (!shared) $("venue").querySelector<HTMLElement>(PLACE_CLOSE)?.focus({ preventScroll: true });
  if (place.point) map?.show(place, true, 0);
  const got = shared ?? (await fetchDays());
  if (venue !== mine) return;
  for (const g of got) for (const e of g?.events ?? []) if (e.placeId === id && !mine.dayOf.has(e.id)) (mine.events.push(e), mine.dayOf.set(e.id, g!.day));
  mine.state = got.some(Boolean) ? "done" : "failed";
  render();
}
function exitVenue(): void {
  if (!venue) return;
  const focused = $("venue").contains(document.activeElement);
  venue = null;
  clear();
  // the bar's height is the overview's, which a place's days hide
  renderOverview();
  if (PHONE.matches) setSheet(listSheet());
  render();
  map?.areas(areas);
  scroller.scrollTop = 0;
  if (focused) list.focus({ preventScroll: true });
}
const PLACE_CLOSE = ".close:not(.share)";
function renderVenue(): void {
  const box = $("venue");
  box.hidden = !venue;
  if (!venue) return box.replaceChildren();
  const p = venue.place;
  const bar = h("div", { class: "placebar" },
    h("div", {}, h("small", {}, venue.state === "done" ? t.venueCount(venue.events.length) : t.venueKicker), h("b", { class: "name" }, p.name || t.unnamed), h("span", {}, whereMore(p))),
    sharePlace(p),
    h("button", { type: "button", class: "close", "aria-label": t.closePlace, click: exitVenue }, icon(18, CLOSE)));
  if (!box.firstElementChild?.isEqualNode(bar)) {
    const focused = box.contains(document.activeElement) && (document.activeElement!.matches(".share") ? ".share" : PLACE_CLOSE);
    box.replaceChildren(bar);
    if (focused) bar.querySelector<HTMLElement>(focused)!.focus({ preventScroll: true });
  }
}

// --- the list

const list = $("list");
const scroller = $("scroll");
function renderNotes(): void {
  $("notes").replaceChildren(...(data && !venue && !multi() ? notes(data.collectedAt, Date.now()).map((n) => h("p", {}, h("b", {}, n.sources), n.text)) : []));
}
/** An event in the list: its time, its title, where (in a place's own list: what), and its marks. */
function rowOf(e: Event): HTMLElement {
  const p = placeAs(e, placeOf(e));
  const second = venue ? meta(e, p) : where(p);
  const third = venue ? "" : meta(e, p);
  const marks = tags(e);
  return h("li", e.soldOut ? { class: "sold" } : {},
    h("button", { type: "button", "data-event": e.id, "aria-pressed": String(e.id === eventId) },
      h("span", { class: "at" }, startClock(e), begun(e, clockOf(e)) && h("small", {}, t.started)),
      h("span", { class: "what" },
        h("span", { class: "title" }, e.title),
        second && h("span", { class: "where" }, dot(colorOf(e)), h("span", {}, second)),
        third && h("span", { class: "meta" }, third),
        marks.length > 0 && h("span", { class: "tags" }, ...marks.map((x) => h("span", { class: `tag ${x.kind}` }, x.text))))));
}
const part = (title: string | null, events: Event[], cls = "", count = "") => h("section", { class: `part ${cls}` }, title && h("h3", {}, title, count && h("small", {}, count)), h("ul", {}, ...events.map(rowOf)));
/** The list was just opened, or its day or time chosen anew (the page's first too), and is to begin at what begins once it is there. */
let atStart = true;
/** The list begins again at what begins in the time chosen; what goes on already is above it. */
function toStart(): void {
  scroller.scrollTop = 0;
  atStart = true;
}
function renderList(): void {
  $("heading").textContent = venue ? `${t.venueKicker}: ${venue.place.name || t.unnamed}` : view === "search" ? t.search : !single() ? when() : heading(day(), now);
  renderNotes();
  const events = listed();
  const q = query.trim();
  const ready = !venue && (multi() ? week?.state === "done" : !!data);
  $("count").textContent = !ready || !events.length || view !== "search" ? "" : t.searchCount(events.length, q);
  $("count").hidden = !$("count").textContent;
  if (!events.length) return renderNone();
  const [top, focused] = [scroller.scrollTop, (document.activeElement as HTMLElement | null)?.dataset.event];
  let parts: (HTMLElement | false)[];
  if (venue || multi()) {
    const all = days(today());
    const byDay = new Map<string, Event[]>();
    for (const e of events) (byDay.get(dayOf(e)) ?? byDay.set(dayOf(e), []).get(dayOf(e))!).push(e);
    parts = all.filter((d) => byDay.has(d)).map((d) => part(dayTitle(d, all.indexOf(d), now), byDay.get(d)!, "", venue ? "" : t.count(byDay.get(d)!.length)));
  } else {
    const { going, later, untimed } = sections(events, from());
    const live = fromNow();
    // what goes on already at the time's start is above where the list opens: at what begins in it
    parts = [
      going.length > 0 && part(live ? t.goingNow : t.goingAt(hm(spans()[0]![0])), going, live ? "going live" : "going"),
      later.length > 0 && part(going.length ? t.comingUp : null, later, "later"),
      untimed.length > 0 && part(t.untimed, untimed),
    ];
  }
  list.replaceChildren(...parts.filter((x): x is HTMLElement => !!x));
  // room under what begins, so that it can be at the top with what goes on already above it, also when little begins later
  list.style.paddingBottom = "";
  const later = list.querySelector<HTMLElement>(".part.going ~ .part.later");
  if (later) list.style.paddingBottom = `${Math.max(0, innerHeight - (list.getBoundingClientRect().bottom - later.getBoundingClientRect().top))}px`;
  scroller.scrollTop = top;
  // opened, the list begins at what begins, under the answers; what goes on already is above it
  if (atStart && ready) {
    atStart = false;
    const first = list.querySelector<HTMLElement>(".part.later");
    if (first) scroller.scrollTop += first.getBoundingClientRect().top - scroller.getBoundingClientRect().top - $("overview").offsetHeight;
  }
  if (focused) rowEl(focused)?.focus({ preventScroll: true });
}
/** What the list says when it has nothing, and what may help. */
function renderNone(): void {
  const button = (label: string, click: () => void) => h("button", { type: "button", class: "flag", click }, label);
  let say: string;
  let more = "";
  let help: (HTMLElement | false)[] = [];
  if (venue) {
    const v = venue;
    say = v.state === "loading" ? t.loading : v.state === "failed" ? t.failed : t.venueNone;
    if (v.state === "failed") help = [button(t.retry, () => void enterVenue(v.place.id))];
  } else if (view === "search" && !query.trim()) {
    // nothing typed yet: the field says enough, also while the 14 days load
    return void list.replaceChildren();
  } else if (multi() && week?.state !== "done") {
    say = week?.state === "failed" ? t.failed : t.loading;
    if (week?.state === "failed") help = [button(t.retry, () => void loadWeek(true))];
  } else if (view === "search") {
    const q = query.trim();
    say = t.searchNone(q);
    more = t.searchNoneMore;
    help = [button(t.backToList, () => setView(beforeSearch))];
  } else if (!multi() && !data) {
    const failed = !asked;
    say = failed ? t.failed : t.loading;
    if (failed) help = [button(t.retry, () => void load())];
  } else if (!(multi() ? inArea(week!.events, week!.places, areas) : inAreaNow()).length) {
    say = t.none;
    help = [button(t.otherTime, () => openPop("when")), areas.length > 0 && button(t.otherArea, () => openPop("where"))];
  } else if (!filtersOn(filters)) {
    say = t.noTime;
    help = [button(t.otherTime, () => openPop("when"))];
  } else {
    say = t.noMatchBoth;
    more = t.noMatchMore;
    help = [button(t.otherTime, () => openPop("when")), button(t.moreKinds, () => openPop(PHONE.matches ? "filters" : "what"))];
  }
  list.replaceChildren(h("div", { class: "say", role: "status" }, h("p", { class: "lead" }, say), more && h("p", {}, more), help.some(Boolean) && h("div", {}, ...help)));
}
list.addEventListener("click", (ev) => {
  const e = eventOf((ev.target as Element).closest<HTMLElement>("[data-event]")?.dataset.event ?? null);
  if (e) press(e);
});
const rowEl = (id: string) => list.querySelector<HTMLElement>(`[data-event="${CSS.escape(id)}"]`);

// --- the pressed event and the pressed place

function press(e: Event): void {
  opener = { event: e.id };
  const p = placeOf(e);
  eventId = e.id;
  placeId = p?.point ? p.id : null;
  open(p, true);
}
function pressPin(id: string): void {
  // a place's own pin: its list is beside it
  if (venue) return;
  const at = pinned().get(id);
  if (!at) return;
  opener = { place: id };
  placeId = id;
  eventId = at.length === 1 ? at[0]!.id : null;
  open(placesNow().get(id), false);
}
function open(p: Place | undefined, closer: boolean): void {
  // the card is shown at its own height, with its pin above; closed, the sheet is as it was
  if (PHONE.matches) {
    cardFrom ??= sheet;
    setSheet("open");
  }
  select();
  if (p?.point) map?.show(p, closer, PHONE.matches ? 0 : 250);
  focusCard();
}
/** The card itself, not its first button: a button focused so, with no click before (a link opened, the page reloaded), would wear the ring. Tab goes on to its buttons. */
const focusCard = () => cardOf()?.focus({ preventScroll: true });
/** On a phone: the map's own buttons are left out while the list or the search covers the map,
 * and the list's button while a card or a place's days are open, where «3D» may take its room. */
function marks(): void {
  const open = isOpen();
  document.body.toggleAttribute("data-covered", PHONE.matches && !open && view !== "map" && sheet === "high");
  $("to-list").hidden = open;
}
/** What is pressed has changed, and nothing else: the list stays, its marks change. */
function select(): void {
  marks();
  for (const el of list.querySelectorAll('[aria-pressed="true"]')) el.setAttribute("aria-pressed", "false");
  if (eventId) rowEl(eventId)?.setAttribute("aria-pressed", "true");
  const at = pinned();
  renderCard(at);
  renderPins(at);
  syncUrl();
}
/** Nothing is pressed. */
function clear(): void {
  eventId = placeId = opener = cardFrom = null;
}
function close(): void {
  if (!eventId && !placeId) return;
  const back = opener;
  if (cardFrom) setSheet(cardFrom);
  clear();
  select();
  const el = back?.event ? rowEl(back.event) : back?.place ? pinElement(back.place) : null;
  el?.focus({ preventScroll: !PHONE.matches });
}
const pinElement = (id: string) => document.querySelector<HTMLElement>(`.pin[data-place="${CSS.escape(id)}"]`);
// Escape closes the box over the map first, then a card, then a place's coming days (in the search it clears it, and no more)
document.addEventListener("keydown", (e: KeyboardEvent) => e.key === "Escape" && (pop ? openPop(popUnder) : eventId || placeId ? close() : (e.target as Element).matches("input") || exitVenue()));

const pinned = () => pins(listed(), placesNow());
const cardOf = () => document.querySelector<HTMLElement>(".card");

/** The way back, when there is one, and the close button, after the share button; with no way back the buttons are in the card's corner. */
const bar = (back: Node | false | null, share: Node) => h("div", { class: back ? "bar" : "bar solo" }, back, share, h("button", { type: "button", class: "close", "aria-label": t.close, click: close }, icon(18, CLOSE)));
/** The phone's own sharing, with the event's or the place's name and address; where there is none, the address is copied, and the button says so a moment. */
function shareButton(title: string, link: string): HTMLElement {
  const url = location.origin + location.pathname + link;
  const button = h("button", { type: "button", class: "close share", "aria-label": t.share, title: t.share, click: async () => {
    if (navigator.share) return void navigator.share({ title, url }).catch(() => {});
    await navigator.clipboard.writeText(url);
    button.replaceChildren(icon(18, DONE));
    button.setAttribute("aria-label", t.copied);
    button.title = t.copied;
    setTimeout(() => (button.replaceChildren(icon(18, SHARE)), button.setAttribute("aria-label", t.share), (button.title = t.share)), 2000);
  } }, icon(18, SHARE));
  return button;
}
const sharePlace = (p: Place) => shareButton(p.name || p.address || t.place, placeLink(p));
const backButton = (label: string, click: () => void) => h("button", { type: "button", class: "back", click }, icon(18, BACK), h("span", {}, label));
/** To the place's coming days. */
const allDays = (p: Place | undefined) => !venue && p && h("button", { type: "button", class: "all", click: () => void enterVenue(p.id) }, t.allDays(p.name || p.address || t.place));

function eventCard(e: Event, at: Event[]): HTMLElement {
  const p = placeOf(e);
  // the event at its own place's name; its pin and its place's days at the place's
  const own = placeAs(e, p);
  const d = detail(e, own, dayOf(e), clockOf(e));
  const name = p?.name || t.place;
  const way = cardBack({ phone: PHONE.matches, pinEvents: at.length, fromRow: !!opener?.event, view, venue: !!venue });
  const toPlace = way === "place";
  const back = toPlace ? `${name} (${at.length})` : way === "list" ? t.list : way === "search" ? t.toSearch : null;
  const fact = (paths: string, label: string, main: string | Node, more: string, cls = "") => h("div", { class: "fact" }, icon(20, paths, label), h("div", {}, h("b", {}, main), more ? h("small", cls ? { class: cls } : {}, more) : null));
  // the place opens on Google Maps, for the way there
  const place = d.maps ? h("a", { class: "maps", href: d.maps, target: "_blank", rel: "noopener", title: t.onMaps, "aria-label": `${d.place}, ${t.onMaps}` }, d.place, icon(14, OUT)) : d.place;
  // sold out is said by the price
  const marks = tags(e).filter((x) => x.kind !== "sold");
  return h("div", { class: "card", role: "dialog", tabindex: "-1", "aria-label": t.chosenEvent },
    bar(back ? backButton(back, () => (toPlace ? toEvents() : close())) : null, shareButton(e.title, linkOf(e))),
    h("div", { class: "body" },
      (e.analysis || marks.length > 0) && h("div", { class: "kicker" }, e.analysis && h("span", { class: "cat" }, dot(colorOf(e)), [t.categories[e.analysis.category], subName(e.analysis)].filter(Boolean).join(" · ")), ...marks.map((x) => h("span", { class: `tag ${x.kind}` }, x.text))),
      h("h2", {}, d.title),
      h("div", { class: "facts" },
        fact('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', t.time, d.time, d.timeNote),
        fact(PIN, t.where, place, d.address),
        fact('<path d="M4 7h16v3.5a1.8 1.8 0 0 0 0 3.6V17H4v-2.9a1.8 1.8 0 0 0 0-3.6z"/><path d="M14 7v10" stroke-dasharray="2 2.5"/>', t.price, d.price, d.soldOut ? t.soldOut : "", "sold-out")),
      d.link && h("a", { class: "more", href: d.link.url, click: keep }, d.link.label, icon(16, OUT)),
      d.text && h("p", { class: "text" }, d.text),
      h("div", { class: "from" }, h("span", {}, d.from), h("a", { class: "report", href: reportUrl(location.hostname, e, own, dayOf(e)), target: "_blank", rel: "noopener" }, t.report)),
      allDays(p)));
}
function toEvents(): void {
  const was = eventId;
  eventId = null;
  opener = { place: placeId! };
  select();
  cardOf()?.querySelector<HTMLElement>(`[data-in="${CSS.escape(was!)}"]`)?.focus({ preventScroll: true }) ?? focusCard();
}

function placeCard(p: Place, at: Event[]): HTMLElement {
  const row = (e: Event) =>
    h("li", {}, h("button", { type: "button", "data-in": e.id, click: () => { eventId = e.id; select(); focusCard(); } },
      dot(colorOf(e)), h("b", {}, startClock(e)), h("span", {}, e.title), icon(16, '<path d="M9 5l7 7-7 7"/>')));
  // of the 14 days, each day's under its name: a time alone does not say which day
  const all = days(today());
  const rows = multi()
    ? all.flatMap((d, i) => {
        const on = at.filter((e) => dayOf(e) === d);
        return on.length ? [h("li", { class: "on-day", role: "presentation" }, dayTitle(d, i, now)), ...on.map(row)] : [];
      })
    : at.map(row);
  return h("div", { class: "card", role: "dialog", tabindex: "-1", "aria-label": t.chosenPlace },
    bar(PHONE.matches && view !== "map" && backButton(t.list, close), sharePlace(p)),
    h("div", { class: "spot" }, h("h2", {}, p.name || t.unnamed), h("small", {}, whereMore(p))),
    h("ul", {}, ...rows),
    h("div", { class: "foot" }, allDays(p)));
}

/** The card is at its pin, in the map's corner when the event is on no pin, and in the sheet on a phone. */
function renderCard(pinMap: Map<string, Event[]>): void {
  const e = eventOf(eventId);
  const p = e ? placeOf(e) : placeId ? placesNow().get(placeId) : undefined;
  const at = (!venue && p && pinMap.get(p.id)) || [];
  if (!e) eventId = null;
  const card = e ? eventCard(e, at) : placeId && p && at.length ? placeCard(p, at) : null;
  const onMap = !PHONE.matches && !!p?.point && !!map && map !== picture.map;
  const host = !card ? "" : PHONE.matches ? "panel" : onMap ? "map" : "corner";
  const old = cardOf();
  card?.setAttribute("data-of", `${host} ${e ? `e ${e.id}` : `p ${placeId}`} ${p?.point?.lng},${p?.point?.lat}`);
  // left as it is, with what is focused and how far it is scrolled, when it would say the same
  if (card && old?.isEqualNode(card)) return;
  // the same one may have moved, from the corner to its pin
  const about = (el?: HTMLElement | null) => el?.dataset.of?.replace(/^\w+ /, "");
  const same = !!card && about(old) === about(card);
  const top = old?.querySelector(".body, ul")?.scrollTop ?? 0;
  const nameOf = (el: Element) => (el as HTMLElement).dataset.in ?? el.className;
  const focused = old?.contains(document.activeElement) ? nameOf(document.activeElement!) : null;
  for (const id of ["panel", "corner"]) {
    $(id).replaceChildren(...(card && host === id ? [card] : []));
    $(id).hidden = host !== id;
  }
  scroller.inert = host === "panel";
  map?.card(host === "map" ? card : null, p);
  if (!card) {
    // what was pressed is over or gone
    clear();
    if (focused !== null) list.focus({ preventScroll: true });
  } else if (same) {
    card.querySelector(".body, ul")!.scrollTop = top;
    const presses = [...card.querySelectorAll<HTMLElement>("button, a")];
    if (focused !== null) ([card, ...presses].find((el) => nameOf(el) === focused) ?? presses[0])?.focus({ preventScroll: true });
  }
}
/** The map opens on the pins first shown, unless a card or a place is opened before them; true: it has, and nothing frames it again. */
let framed = false;
/** The box it opened on, and the areas chosen then. */
let openedOn: { box: Box; areas: string[] } | null = null;
function frameOnce(pins: Pin[]): void {
  if (framed || !map) return;
  if (isOpen()) return void (framed = true);
  // a shared event or place still on its way, or nothing to show yet
  if (linked || linkedPlace || !(multi() ? week?.state === "done" : data)) return;
  // the day as it was last seen here may have other pins than the answer still on its way
  framed = multi() || asked === null;
  const box = boxOf(pins);
  if (!box) return;
  openedOn = { box, areas };
  map.frame(box);
}
/** The pins on the map, by their places; the map is framed on others when a filter changes them. */
let pinsShown = "";
/** The visitor has zoomed out with the map's button: what it shows is their own choice. */
let zoomedOut = false;
/** Once it has opened, the map follows the pins a filter, a day or a time leaves, until the visitor moves it themselves (map.ts); not while a card or a place is open. */
function refit(pins: Pin[]): void {
  const key = pins.map((p) => p.place.id).sort().join();
  if (key === pinsShown) return;
  pinsShown = key;
  const box = boxOf(pins);
  if (framed && !zoomedOut && !isOpen() && box) map?.frame(box, true);
}
/** Each pin in the colour of its first event's category, with a ring when one goes on now. */
function renderPins(pinMap: Map<string, Event[]>): void {
  const on = placeOf(eventOf(eventId))?.id ?? placeId;
  const going = (at: Event[]) => !multi() && !venue && isToday() && at.some((e) => stateOf(e, now) === "going");
  const places = placesNow();
  const shown = [...pinMap].map(([id, at]) => ({ place: places.get(id)!, n: at.length, on: !!venue || id === on, color: colorOf(at[0]), now: going(at) }));
  map?.pins(shown);
  refit(shown);
  frameOnce(shown);
}
function render(): void {
  marks();
  renderVenue();
  renderPill();
  renderOverview();
  renderPop();
  renderList();
  select();
}

// --- the sheet on a phone

/** Down is the grip alone, over the foot's edge: the whole map. The bar is the overview's own height and its grip's, under the map; open is the height of a pressed event's card, which the list has too; high is the search's, above the keyboard. */
type Sheet = "down" | "bar" | "low" | "open" | "high";
let sheet: Sheet = "bar";
/** The overview under the map; the list, and the search above the keyboard, in the map's place under its buttons; a place's days at the card's height. */
const listSheet = (): Sheet => (view === "search" ? "high" : venue ? "open" : view === "list" ? "high" : "bar");
const side = $("side");
const height = (s: Sheet): number =>
  s === "down" ? $("grip").offsetHeight + parseFloat(getComputedStyle($("overview")).paddingBottom) : s === "bar" ? $("grip").offsetHeight + $("overview").offsetHeight : { low: 76, open: innerHeight * 0.66, high: innerHeight - 68 }[s];
const setPx = (px: number, name = "--sheet") => document.documentElement.style.setProperty(name, `${Math.round(px)}px`);
const stage = $("stage");
/**
 * While the sheet is dragged the map is as large as under the lowest sheet, once, and stays so until it is let go:
 * a map made another size is blank, grey, until it is drawn again, so made so in every frame of a drag it flickers.
 * What is on it stays where it was, and so do its own buttons at its foot.
 */
function under(): void {
  const was = stage.offsetHeight;
  stage.style.bottom = `${height("down") - 24}px`;
  stage.style.setProperty("--lower", `${stage.offsetHeight - was}px`);
  map?.resize(stage.offsetHeight - was);
}
/** The map is above the sheet, but no smaller than when an event is shown; what is on it stays where it was. Under the high sheet it keeps its size: made smaller, it leaves a gap over the sheet on its way up. */
function setSheet(s: Sheet): void {
  sheet = s;
  side.dataset.sheet = s;
  const was = stage.offsetHeight;
  stage.style.removeProperty("bottom");
  stage.style.removeProperty("--lower");
  side.style.removeProperty("--sheet");
  const px = height(s);
  setPx(px);
  if (s !== "high" || !document.documentElement.style.getPropertyValue("--under")) setPx(Math.min(px, height("open")), "--under");
  map?.resize(stage.offsetHeight - was);
  marks();
}
setSheet(listSheet());
// the bar follows the overview's height, which its counts and chips change
new ResizeObserver(() => PHONE.matches && sheet === "bar" && setSheet("bar")).observe($("overview"));
// a row scrolled to (a shared event, Tab through the list) is under the overview that stays at the top, never behind it
new ResizeObserver(() => list.style.setProperty("--overview-h", `${$("overview").offsetHeight}px`)).observe($("overview"));
let drag: { from: number; height: number; moved: boolean; min: number; max: number } | null = null;
const grip = $("grip");
grip.addEventListener("pointerdown", (e) => {
  if (!PHONE.matches) return;
  drag = { from: e.clientY, height: side.offsetHeight, moved: false, min: height("down"), max: height("high") };
  grip.setPointerCapture(e.pointerId);
});
grip.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const by = drag.from - e.clientY;
  if (!drag.moved && Math.abs(by) < 6) return;
  if (!drag.moved) under();
  drag.moved = true;
  side.classList.add("dragged");
  // on the sheet alone while it moves: on the root every element's style would be worked out again
  side.style.setProperty("--sheet", `${Math.round(Math.max(drag.min, Math.min(drag.max, drag.height + by)))}px`);
});
const endDrag = () => {
  side.classList.remove("dragged");
  if (drag?.moved) {
    const at = side.offsetHeight;
    const own = ownSheet();
    const to = ((own ? ["low", "open", "high"] : ["down", "bar", "open", "high"]) as Sheet[]).toSorted((a, b) => Math.abs(height(a) - at) - Math.abs(height(b) - at))[0]!;
    settle(to, own);
  }
  setTimeout(() => (drag = null));
};
grip.addEventListener("pointerup", endDrag);
grip.addEventListener("pointercancel", endDrag);
/** The sheet let go at a height: dragged up from the map's overview it is the list, down to the bar it is the map's overview again, further down the grip alone. */
function settle(to: Sheet, own: boolean): void {
  if (own) return setSheet(to);
  if (to === "bar" || to === "down") {
    if (view === "list") setView("map");
    return setSheet(to);
  }
  if (view === "map") setView("list");
  setSheet(to);
}
grip.onclick = () => {
  if (drag?.moved) return;
  if (ownSheet()) setSheet(sheet === "low" ? "open" : sheet === "high" ? "low" : "high");
  else settle(sheet === "down" ? "bar" : sheet === "bar" ? "open" : sheet === "open" ? "high" : "bar", false);
};

/** Inside the map's buttons at its top. */
const padding = () => (PHONE.matches ? { top: 72, right: 16, left: 16, bottom: 48 } : { top: 88, right: 32, left: 32, bottom: 40 });
const foldCredit = () => ($<HTMLDetailsElement>("credit").open = !PHONE.matches);
const layout = () => {
  foldCredit();
  // the sheet of filters, and «⋯», are a phone's
  if (!PHONE.matches && (pop === "filters" || pop === "others" || popUnder)) openPop(null);
  setSheet(sheet);
  render();
};
PHONE.addEventListener("change", layout);
// the map follows its own box; only the sheet's heights are of the window's
addEventListener("resize", () => PHONE.matches && setSheet(sheet));
foldCredit();

// --- start, and the time that passes

/** A pin under the mouse: its place and first events, so they are seen before the map flies there. */
const PEEK = 3;
function peekOf(id: string): HTMLElement | null {
  const at = pinned().get(id);
  const p = placesNow().get(id);
  if (!at?.length || !p) return null;
  const all = days(today());
  // of the 14 days, the day too: a time alone does not say which
  const when = (e: Event) => (multi() ? `${dayLabel(dayOf(e), all.indexOf(dayOf(e)), now)} ` : "") + startClock(e);
  return h("div", {}, h("strong", {}, p.name || where(p)),
    ...at.slice(0, PEEK).map((e) => h("p", {}, dot(colorOf(e)), h("b", {}, when(e)), h("span", {}, e.title))),
    ...(at.length > PEEK ? [h("small", {}, t.peekMore(at.length - PEEK))] : []));
}
const mapOptions = { padding, onPin: pressPin, onLocated: located, peek: peekOf, onEmpty: () => performance.now() - popClosedAt > 500 && (foldCredit(), close()) };
/** The map is a picture of it at first, with the pins on it: the live one is much to load and start, and is asked for when the visitor first does something. */
const picture = createPicture($("picture"), mapOptions, () => void goLive());
map = picture.map;
let started = false;
const waking = new AbortController();
async function goLive(): Promise<void> {
  if (started) return;
  started = true;
  // the press that wakes it may open a card, and the pins stay where they are pressed
  picture.hold();
  let live: typeof import("./maplibre");
  try {
    live = await import("./maplibre");
  } catch {
    // no way to the server: the picture stays, and the next press asks again
    started = false;
    locate.classList.remove("busy");
    // or the site is a newer one than this page, whose files are gone
    const own = document.querySelector("script[src]")!.getAttribute("src")!;
    const page = await fetch("/", { cache: "no-store" }).then((r) => (r.ok ? r.text() : null)).catch(() => null);
    if (page && !page.includes(own)) (keep(), location.reload());
    return;
  }
  waking.abort();
  // under the picture it is not for the keyboard yet
  $("map").inert = true;
  try {
    live.createMap($("map"), mapOptions, picture.view, (drawn) => {
      map = drawn;
      $("map").inert = false;
      // what was chosen while it loaded
      if (areas.length) {
        map.areas(areas);
        // the areas it opened with leave it at the pins; those chosen since move it
        if (openedOn?.areas === areas) map.frame(openedOn.box);
      }
      const p = venue?.place ?? placeOf(eventOf(eventId)) ?? (placeId ? placesNow().get(placeId) : undefined);
      if (p?.point) map.show(p, !opener?.place, PHONE.matches || venue ? 0 : 250);
      select();
      // the keyboard stays on the pin it was on
      const at = document.activeElement?.closest<HTMLElement>("#picture .pin")?.dataset.place;
      picture.remove();
      if (at) $("map").querySelector<HTMLElement>(`[data-place="${CSS.escape(at)}"]`)?.focus({ preventScroll: true });
      if (locate.classList.contains("busy") && !map.locate()) locate.classList.remove("busy");
    });
  } catch {
    // no WebGL: the picture stays, without what only the live map can do; and what a library that could not start left goes
    $("map").replaceChildren();
    $("map").className = "";
    $("map-tools").hidden = true;
    // nor can it be zoomed out: the whole city, or the areas, again
    picture.map.areas([]);
  }
}
for (const type of ["pointerdown", "pointermove", "wheel", "keydown"]) addEventListener(type, () => void goLive(), { passive: true, signal: waking.signal });
// a link to a place, an event or areas opens there
if (linked || linkedPlace || areas.length) void goLive();
function tick(): void {
  if (document.hidden) return;
  const before = now;
  now = timeNow();
  if (now !== before) {
    const newDay = todayOf(now) !== todayOf(before);
    if (chosen !== null && chosen <= today()) chosen = null;
    const turned = newDay && day() === today();
    // the day that was chosen is today now
    if (turned) clear();
    if (until !== null && until <= today()) until = null;
    if (newDay) pending = null;
    if (day() !== data?.day) {
      if (asked !== day()) void load();
      return;
    }
    // «Fra nu» moves with the time
    // and the «Fra nu» tile says it
    if (newDay || isNight(now) !== isNight(before) || fromNow() || pop === "when") render();
    else {
      if (!venue && !multi()) $("heading").textContent = heading(day(), now);
      select();
    }
  }
  if (!asked && Date.now() - loadedAt > REFRESH_MS) void load();
  if (multi()) void loadWeek();
}
setInterval(tick, 5_000);
document.addEventListener("visibilitychange", tick);
void load();
// the overview has its chips now: the sheet gets its height before it is first seen, not a frame after
if (PHONE.matches) setSheet(sheet);
if (multi()) void loadWeek();
if (linkedPlace) void openLinkedPlace(linkedPlace);
registerTools(showEvent, timeNow);
// Page views go to Cloudflare Web Analytics, cookieless: Cloudflare adds the beacon itself on hvaskerder.dk, which it proxies.
