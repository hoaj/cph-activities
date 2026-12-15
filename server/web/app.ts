/** The page (hoaj/cph-activities#89, #145): the day, the time, the filters, the list, the map, the pressed event and a place's coming days. */
import { days } from "../src/clock";
import { lang, pickLang, setLang, t } from "./i18n";
import type { CityMap } from "./map";
import { AREAS, clock, colorOf, COLORS, dayChoice, dayLabel, dayTitle, detail, filtered, filtersOn, heading, hm, inArea, inWindow, isNight, KINDS, MAX, meta, MIN, minutes, anyReportUrl, NO_FILTERS, notes, pins, reportUrl, sections, PARTS, slotSpans, stateOf, stripDay, tags, timeAt, timeNow, todayOf, toggled, toggleSlot, whatLabel, whenLabel, where, whereLabel, whereMore, type Category, type Day, type Event, type Filters, type Place, type Slot, type Time } from "./model";
import { registerTools } from "./webmcp";

const REFRESH_MS = 10 * 60_000;
/** The same width as in style.css. */
const PHONE = matchMedia("(max-width: 760px)");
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
const saved = (): string | null => {
  try {
    return localStorage.getItem(LANG_KEY);
  } catch {
    return null;
  }
};
setLang(pickLang(saved(), navigator.languages));
document.documentElement.lang = lang;
document.title = t.title;
document.querySelector<HTMLMetaElement>('meta[name="description"]')!.content = t.description;
for (const el of document.querySelectorAll<HTMLElement>("[data-t]")) el.textContent = t[el.dataset.t as keyof typeof t] as string;
for (const el of document.querySelectorAll<HTMLElement>("[data-t-label]")) el.setAttribute("aria-label", t[el.dataset.tLabel as keyof typeof t] as string);
for (const a of document.querySelectorAll<HTMLAnchorElement>("#pages a")) {
  a.textContent = t.landings[a.pathname.slice(1) as keyof typeof t.landings];
  if (lang === "en") a.search = "lang=en";
}
/** The other language, by its code on a quiet round button over the map. The page is made anew in it, the map's names too. */
const langButton = $("lang");
langButton.textContent = t.other.short;
langButton.lang = t.other.lang;
langButton.title = t.other.name;
langButton.setAttribute("aria-label", t.other.name);
langButton.onclick = () => {
  try {
    localStorage.setItem(LANG_KEY, t.other.lang);
  } catch {}
  location.reload();
};

const BACK = '<path d="M15 5l-7 7 7 7"/>';
const CLOSE = '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>';
const CHECK = '<path d="M5 12.5l4.5 4.5L19 7.5"/>';
const OUT = '<path d="M8 16L17 7"/><path d="M9.5 7H17v7.5"/>';

let now: Time = timeNow();
/** Null: today, whichever day that is. */
let chosen: string | null = null;
/** «Lige meget» to «Hvornår?», or the day chosen pressed again: the 14 days. */
let everyDay = false;
/** The times chosen under «Hvornår?»; none is the rest of today, or the whole of another day. */
let times: Slot[] = [];
type Screen = "when" | "what" | "where" | "list" | "search";
/** The two questions, one at a time, then the list; the search is over the list. */
let screen: Screen = "when";
/** The list has been shown: the questions' buttons go straight back to it. */
let seen = false;
let query = "";
/** The areas chosen under «Hvor skal det være?»; none is the whole city. */
let areas: string[] = [];
let filters: Filters = NO_FILTERS;
let data: Day | null = null;
/** The day's places by id. */
let byId = new Map<string, Place>();
let etag: string | null = null;
let loadedAt = 0;
let eventId: string | null = null;
let placeId: string | null = null;
/** What was pressed to open the card: focus goes back there. */
let opener: { event?: string; place?: string } | null = null;
/** On a phone, the sheet's height before a card was opened. */
let cardFrom: Sheet | null = null;
/** The answers, kept in this page's history entry when an event's own page is opened in its place: back from it, they are as they were. A day that has passed is today. */
type Kept = { screen: Screen; seen: boolean; chosen: string | null; everyDay: boolean; times: Slot[]; filters: Filters; query: string; areas: string[] };
const keep = () => history.replaceState({ screen, seen, chosen, everyDay, times, filters, query, areas } satisfies Kept, "");
const kept = history.state as Kept | null;
if (kept?.screen) {
  ({ screen, seen, everyDay, filters, query } = kept);
  times = kept.times ?? [];
  areas = kept.areas ?? [];
  chosen = kept.chosen && kept.chosen > todayOf(now) ? kept.chosen : null;
}
let map: CityMap | null = null;
/** A place's events on the coming 14 days, and the day each is on: while it is open the list is of them. */
let venue: { place: Place; events: Event[]; dayOf: Map<string, string>; state: "loading" | "failed" | "done" } | null = null;
/** The 14 days at once, for every day and the search. An event is on the first day it is on. */
let week: { day: string; events: Event[]; dayOf: Map<string, string>; places: Map<string, Place>; state: "loading" | "failed" | "done"; at: number } | null = null;

const today = () => todayOf(now);
const day = () => chosen ?? today();
const isToday = () => day() === today();
/** A shared event, ?d=<its day>&e=<its id>: its day's list is opened, and its card when the day has come. */
let linked: string | null = null;
{
  const params = new URLSearchParams(location.search);
  const [d, e] = [params.get("d"), params.get("e")];
  if (d && e && days(today()).includes(d)) {
    linked = e;
    chosen = d === today() ? null : d;
    everyDay = false;
    screen = "list";
    seen = true;
  }
}
/** The address names the event shown, so that it can be shared; with none, it is the page's own. */
function syncUrl(): void {
  if (linked) return;
  const e = eventOf(eventId);
  const want = e ? `?d=${dayOf(e)}&e=${encodeURIComponent(e.id).replace(/%3A/g, ":").replace(/%40/g, "@")}` : "";
  if (location.search !== want) history.replaceState(history.state, "", want || location.pathname);
}
/** The shared event, once its day is here: its card, with what was chosen widened if that hid it. A gone one is let go. */
function openLinked(): void {
  if (!linked || data?.day !== day()) return;
  const id = linked;
  linked = null;
  const e = data.events.find((x) => x.id === id);
  if (!e) return syncUrl();
  if (!listed().some((x) => x.id === id)) {
    times = ["all"];
    filters = NO_FILTERS;
    areas = [];
    render();
  }
  press(e);
  rowEl(id)?.scrollIntoView({ block: "center" });
}
/** An event shown for the visitor's AI agent, as a shared one is: its day's list, and its card. False when it is not there. */
async function showEvent(d: string, id: string): Promise<boolean> {
  exitVenue();
  everyDay = false;
  go("list");
  linked = id;
  await choose(d === today() ? null : d);
  openLinked();
  if (linked === id) linked = null;
  return eventId === id;
}
/** The 14 days are listed: every day, or the search. */
const multi = () => !venue && (everyDay || screen === "search");
/** The places of what is listed. */
const placesNow = (): Map<string, Place> => (venue ? venuePlaces() : multi() ? (week?.places ?? new Map()) : byId);
/** The day an event is on: of the place's coming days, of the 14 days, or the chosen one. */
const dayOf = (e: Event) => venue?.dayOf.get(e.id) ?? (multi() ? week?.dayOf.get(e.id) : undefined) ?? day();
/** Null on another day than today: nothing has begun. */
const clockOf = (e: Event) => (dayOf(e) === today() ? now : null);
const eventOf = (id: string | null) => (id === null ? null : (data?.events.find((e) => e.id === id) ?? week?.events.find((e) => e.id === id) ?? venue?.events.find((e) => e.id === id) ?? null));
const placeOf = (e: Event | null): Place | undefined => (e?.placeId ? (placesNow().get(e.placeId) ?? byId.get(e.placeId) ?? (venue?.place.id === e.placeId ? venue.place : undefined)) : undefined);
const venuePlaces = () => new Map(venue ? [[venue.place.id, venue.place]] : []);
const inAreaNow = (a = areas) => (data ? inArea(data.events, byId, a) : []);

// --- «Hvornår?»: a day, or every day, and a time

const STEP = 15;
/** The minute it is now, within the day. */
const startNow = () => Math.min(Math.max(minutes(today(), now), MIN), MAX - STEP);
const spans = () => slotSpans(times, startNow(), isToday() && !everyDay);
/** The list begins at the time now: today, with «Fra nu af» or no time chosen. */
const fromNow = () => !everyDay && isToday() && (!times.length || times.includes("now"));
const from = () => timeAt(day(), spans()[0]![0]);
const inSpans = (e: Event, d: string) => spans().some(([a, b]) => inWindow(e, timeAt(d, a), timeAt(d, b)));
const inTime = (a = areas) => inAreaNow(a).filter((e) => inSpans(e, day()));
/** The 14 days' in the area, each in the time chosen on its own day. */
function inWeek(a = areas): Event[] {
  if (!week) return [];
  const w = week;
  return inArea(w.events, w.places, a).filter((e) => inSpans(e, w.dayOf.get(e.id)!));
}
/** The day's, or the 14 days', in an area and the time chosen, with the filters. */
const answered = (a = areas) => (everyDay ? filtered(inWeek(a), placesNow(), filters) : filtered(inTime(a), byId, filters));
/** What the list shows: a place's coming days; what the search finds in the 14 days; the day's, or the 14 days', in the area and the time chosen; then the filters. */
function listed(): Event[] {
  if (venue) return filtered(venue.events, venuePlaces(), filters);
  if (screen === "search") return query.trim() && week ? filtered(inArea(week.events, week.places, areas), week.places, { ...NO_FILTERS, q: query }) : [];
  return answered();
}
/** «Fra nu af» today, «Hele dagen» another day; then the parts of the day. */
const tiles = (): Slot[] => [isToday() && !everyDay ? "now" : "all", ...PARTS];
function pickSlot(s: Slot): void {
  times = toggleSlot(times, s);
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
  if (data?.day !== wanted) {
    data = null;
    byId = new Map();
    render();
  }
  let got: Day | null = null;
  let tag: string | null = null;
  try {
    const res = await fetch(`/api/days/${wanted}`, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(String(res.status));
    tag = res.headers.get("etag");
    got = await res.json();
  } catch {}
  if (n !== loading) return;
  asked = null;
  loadedAt = Date.now();
  // what is shown stays; only a day with nothing to show says so
  if (!got) return data ? renderNotes() : render();
  if (data !== null && tag !== null && tag === etag) return renderNotes();
  etag = tag;
  data = got;
  byId = new Map(got.places.map((p) => [p.id, p]));
  render();
  openLinked();
}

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
  const got = await Promise.all(days(today()).map((d) =>
    fetch(`/api/days/${d}`, { signal: AbortSignal.timeout(30_000) }).then((r) => (r.ok ? (r.json() as Promise<Day>) : null)).catch(() => null)));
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

// --- the day: a strip of the next five, and a list of all 14

const strip = $("strip");
const dayButton = $("day");
const dayList = $("days");
const CALENDAR = '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>';
const STRIP = 5;
function renderFilters(): void {
  const all = days(today());
  const at = chosen === null ? 0 : all.indexOf(chosen);
  const focusedAt = [...strip.children].indexOf(document.activeElement!);
  strip.replaceChildren(...all.slice(0, STRIP).map((d, i) => {
    const { main, num } = stripDay(d, i, now);
    const { main: name, sub } = dayChoice(d, i, now);
    return h("button", { type: "button", class: "date", "aria-pressed": String(!everyDay && i === at), "aria-label": `${name}, ${sub}`, click: () => pickDay(i === 0 ? null : d) }, h("span", {}, main), h("b", {}, num));
  }));
  if (focusedAt >= 0) (strip.children[focusedAt] as HTMLElement).focus();
  // a later day is on the button for the list
  const later = !everyDay && at >= STRIP;
  dayButton.classList.toggle("on", later);
  if (later) {
    const { main, num } = stripDay(chosen!, at, now);
    dayButton.replaceChildren(h("span", {}, main), h("b", {}, num));
  } else dayButton.replaceChildren(icon(22, CALENDAR));
  dayButton.setAttribute("aria-label", later ? `${t.day}: ${dayLabel(chosen!, at, now)}` : t.otherDay);
  everyDayButton.setAttribute("aria-pressed", String(everyDay));
  const focused = dayList.contains(document.activeElement);
  dayList.replaceChildren(...all.map((d, i) => {
    const value = i === 0 ? null : d;
    const on = !everyDay && value === chosen;
    const { main, sub } = dayChoice(d, i, now);
    return h("li", { role: "none" },
      h("button", { type: "button", role: "option", "aria-selected": String(on), click: () => (pickDay(value), dayButton.focus()) }, h("span", {}, h("b", {}, main), h("small", {}, sub)), on && icon(16, CHECK)));
  }));
  // made anew while open (at 05:00): the focus stays in it
  if (focused) dayList.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
}
/** When the list was last closed: the click that closed it must not also close a card on the map. */
let daysClosedAt = 0;
function showDays(open: boolean): void {
  if (!open && !dayList.hidden) daysClosedAt = performance.now();
  dayList.hidden = !open;
  dayButton.setAttribute("aria-expanded", String(open));
  // no lower than the panel's, or the sheet's, bottom: what does not fit scrolls
  if (open) dayList.style.maxHeight = `${Math.max(150, Math.min(380, Math.min(innerHeight, $("side").getBoundingClientRect().bottom) - dayList.getBoundingClientRect().top - 12))}px`;
  if (open) (dayList.querySelector<HTMLElement>('[aria-selected="true"]') ?? dayList.querySelector("button"))?.focus();
}
/** The day chosen, pressed again, is every day. */
function pickDay(value: string | null): void {
  showDays(false);
  if (value === chosen && !everyDay) return setEveryDay();
  everyDay = false;
  choose(value);
}
function setEveryDay(): void {
  everyDay = true;
  times = times.filter((s) => s !== "now");
  clear();
  renderFilters();
  render();
  void loadWeek();
}
dayButton.onclick = () => showDays(dayList.hidden);
/** «Alle 14 dage», on the hint's line: on, or off again to the day that was chosen. */
const everyDayButton = $("every-day");
everyDayButton.prepend(icon(16, CHECK));
everyDayButton.onclick = () => (everyDay ? ((everyDay = false), choose(chosen)) : setEveryDay());
dayButton.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  e.preventDefault();
  showDays(true);
});
dayList.addEventListener("keydown", (e) => {
  const all = [...dayList.querySelectorAll<HTMLElement>("button")];
  const at = all.indexOf(document.activeElement as HTMLElement);
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
  if (to !== undefined) {
    e.preventDefault();
    all[Math.max(0, Math.min(all.length - 1, to))]?.focus();
  } else if (e.key === "Escape") {
    // the list, not the card under it
    e.stopPropagation();
    showDays(false);
    dayButton.focus();
  } else if (e.key === "Tab") showDays(false);
});
// a press anywhere else, a drag on the map too, or the focus leaving it, closes the list
document.addEventListener("pointerdown", (e) => !dayList.hidden && !(e.target as Element).closest(".day") && showDays(false), true);
dayButton.parentElement!.addEventListener("focusout", (e) => !dayList.hidden && !(e.relatedTarget as Element | null)?.closest(".day") && e.relatedTarget && showDays(false));
/** Another day, at the times chosen; «Fra nu af» is today's, «Hele dagen» the other days'. */
function choose(d: string | null): Promise<void> {
  chosen = d;
  times = times.filter((s) => s !== (isToday() ? "all" : "now"));
  clear();
  renderFilters();
  if (data?.day === day()) render();
  return load();
}

// --- the map's buttons: the area chosen, all of it again, where the visitor is, and the language

/** «Hele byen», or an area added or taken away under «Hvor skal det være?»; the map shows them. */
function pickArea(id: string): void {
  areas = id === "all" ? [] : AREAS.map((a) => a.id).filter((a) => (a === id) !== areas.includes(a));
  clear();
  render();
  map?.areas(areas);
}
// the map's three round buttons draw their icons at one size, so none looks smaller than the rest
const TOOL_ICON = 20;
$("zoom-out").prepend(icon(TOOL_ICON, '<path d="M14 3h7v7M10 21H3v-7M21 3l-7 7M3 21l7-7"/>'));
// a speech bubble with «!»: something wrong, or an event the page does not have; the form says what was looked at
const reportAny = $<HTMLAnchorElement>("report-any");
reportAny.prepend(icon(TOOL_ICON, '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M12 7v4"/><path d="M12 14h.01"/>'));
reportAny.title = t.reportAny;
reportAny.addEventListener("click", () => (reportAny.href = anyReportUrl(everyDay ? "alle dage" : day(), [whenLabel(everyDay ? null : day(), days(today()).indexOf(day()), times, now), whatLabel(filters), whereLabel(areas)])));
$("zoom-out").onclick = () => map?.areas(areas);
// «3D»: a pressed place is flown to, close and tilted among the buildings, or the map only moves to it; on until the visitor turns it off, and remembered.
// Shown only while the map is at a pressed place: elsewhere it would change nothing that is seen.
const TILT_KEY = "tilt";
const tiltButton = $<HTMLButtonElement>("tilt");
// the map at a pressed place, and a card or a place's coming days open: a card can go without the map leaving (a search, a filter)
let atPlace = false;
let opened = false;
const showTilt = () => (tiltButton.hidden = !(map?.tilts && atPlace && opened));
let flyIn = (() => {
  try {
    return localStorage.getItem(TILT_KEY) !== "off";
  } catch {
    return true;
  }
})();
function setTilt(on: boolean): void {
  flyIn = on;
  tiltButton.setAttribute("aria-pressed", String(on));
  tiltButton.title = on ? t.tiltOn : t.tiltOff;
  map?.fly(on);
}
setTilt(flyIn);
tiltButton.onclick = () => {
  setTilt(!flyIn);
  try {
    localStorage.setItem(TILT_KEY, flyIn ? "on" : "off");
  } catch {}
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

// --- the two questions, the answers over the list, and the search

const SEARCH = '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>';
const search = $<HTMLInputElement>("search");
search.placeholder = t.searchHint;
search.value = query;
search.before(icon(18, SEARCH));
$("open-search").append(icon(20, SEARCH));
const TOGGLES = [["f-kids", "kids"], ["f-adults", "adults"], ["f-free", "free"]] as const;
for (const [id] of TOGGLES) $(id).prepend(icon(16, CHECK));
function setFilters(f: Filters): void {
  filters = f;
  clear();
  render();
}
const toggleKind = (c: Category) => setFilters({ ...filters, kinds: filters.kinds.includes(c) ? filters.kinds.filter((k) => k !== c) : [...filters.kinds, c] });
for (const [id, key] of TOGGLES) $(id).onclick = () => setFilters(toggled(filters, key));
/** To a question, the list or the search. On a phone the search has the sheet high, above the keyboard. */
function go(s: Screen): void {
  screen = s;
  if (s === "list" || s === "search") seen = true;
  if (s === "search") search.value = query = "";
  clear();
  if (PHONE.matches) {
    // to the search the sheet is at its height at once, with the keyboard: grown in steps it lags behind it
    side.classList.toggle("dragged", s === "search");
    setSheet(listSheet());
    void side.offsetHeight;
    side.classList.remove("dragged");
  }
  scroller.scrollTop = 0;
  atStart = s === "list";
  render();
  if (multi()) void loadWeek();
  (s === "when" ? $("when-title") : s === "what" ? $("what-title") : s === "where" ? $("where-title") : s === "search" ? search : list).focus({ preventScroll: true });
}
$("next-when").onclick = () => go(seen ? "list" : "what");
$("back-when").onclick = () => go("when");
$("show").onclick = () => go(seen ? "list" : "where");
$("back-what").onclick = () => go("what");
$("show-where").onclick = () => go("list");
$("a-when").onclick = () => go("when");
$("a-what").onclick = () => go("what");
$("a-where").onclick = () => go("where");
$("open-search").onclick = () => go("search");
$("search-cancel").onclick = () => go("list");
// Escape in the search goes back to the list, unless it closes a card
search.addEventListener("keydown", (e) => e.key === "Escape" && !eventId && !placeId && go("list"));
search.addEventListener("input", () => {
  query = search.value;
  clear();
  render();
});
/** What is shown of the questions, the answers and the search, and what they say. */
function renderAsk(): void {
  const ask = venue ? null : screen;
  $("ask-when").hidden = ask !== "when";
  $("ask-what").hidden = ask !== "what";
  $("ask-where").hidden = ask !== "where";
  $("answers").hidden = ask !== "list";
  $("searchbar").hidden = ask !== "search";
  $("results").hidden = ask === "when" || ask === "what" || ask === "where";
  const when = whenLabel(everyDay ? null : day(), days(today()).indexOf(day()), times, now);
  const n = listed().length;
  const waiting = multi() ? week?.state !== "done" : !data;
  const show = waiting ? t.loading : t.show(n);
  $("when-hint").textContent = everyDay ? t.whenHintAll : t.whenHint;
  const focused = (document.activeElement as HTMLElement | null)?.dataset;
  $("slots").replaceChildren(...tiles().map((s) => h("button", { type: "button", class: "slot", "data-slot": s, "aria-pressed": String(times.includes(s) || (!times.length && !PARTS.includes(s))), click: () => pickSlot(s) },
    h("b", {}, t.slots[s][0]!), h("span", {}, s === "now" ? t.fromTime(hm(startNow())) : t.slots[s][1]!))));
  if (focused?.slot) $("slots").querySelector<HTMLElement>(`[data-slot="${focused.slot}"]`)?.focus();
  $("next-when").textContent = seen ? show : t.nextWhat;
  $("back-when").replaceChildren(icon(20, BACK));
  $("back-when").setAttribute("aria-label", t.backTo(when));
  // «Alt» first, pressed while no category is: as «Hele byen» is for the areas
  $("kinds-list").replaceChildren(
    h("button", { type: "button", class: "kind", "data-kind": "all", "aria-pressed": String(!filters.kinds.length), click: () => setFilters({ ...filters, kinds: [] }) }, t.everything),
    ...KINDS().map((c) =>
      h("button", { type: "button", class: "kind", "data-kind": c, "aria-pressed": String(filters.kinds.includes(c)), click: () => toggleKind(c) }, dot(COLORS[c]), t.categories[c])));
  if (focused?.kind) $("kinds-list").querySelector<HTMLElement>(`[data-kind="${focused.kind}"]`)?.focus();
  for (const [id, key] of TOGGLES) $(id).setAttribute("aria-pressed", String(filters[key]));
  const none = !waiting && n === 0;
  $("show").textContent = seen || none ? show : t.nextWhere;
  $<HTMLButtonElement>("show").disabled = none;
  $("back-what").replaceChildren(icon(20, BACK));
  $("back-what").setAttribute("aria-label", t.backTo(whatLabel(filters)));
  // each area with how many there are in it, counted only while the question is asked
  if (ask === "where") {
    $("areas").replaceChildren(...[{ id: "all", name: t.allCity }, ...AREAS].map(({ id, name }) => {
      const k = waiting ? null : answered(id === "all" ? [] : [id]).length;
      return h("button", { type: "button", class: `kind${k === 0 ? " zero" : ""}`, "data-area": id, "aria-pressed": String(id === "all" ? !areas.length : areas.includes(id)), click: () => pickArea(id) }, name, k !== null && h("small", {}, String(k)));
    }));
    if (focused?.area) $("areas").querySelector<HTMLElement>(`[data-area="${focused.area}"]`)?.focus();
  }
  $("show-where").textContent = show;
  $<HTMLButtonElement>("show-where").disabled = none;
  $("a-when").querySelector("b")!.textContent = when;
  $("a-what").querySelector("b")!.textContent = whatLabel(filters);
  $("a-where").querySelector("b")!.textContent = whereLabel(areas);
}

// --- a place's coming days

/** Its events on today and the 13 days after, from the same days the page asks for. */
async function enterVenue(id: string): Promise<void> {
  const place = placesNow().get(id) ?? (venue?.place.id === id ? venue.place : undefined);
  if (!place) return;
  const mine = { place, events: [] as Event[], dayOf: new Map<string, string>(), state: "loading" as "loading" | "failed" | "done" };
  venue = mine;
  clear();
  if (PHONE.matches) setSheet("open");
  render();
  scroller.scrollTop = 0;
  $("venue").querySelector("button")?.focus({ preventScroll: true });
  if (place.point) map?.show(place, true, 0);
  const got = await Promise.all(days(today()).map((d) =>
    fetch(`/api/days/${d}`, { signal: AbortSignal.timeout(30_000) }).then((r) => (r.ok ? (r.json() as Promise<Day>) : null)).catch(() => null)));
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
  if (PHONE.matches) setSheet(listSheet());
  render();
  map?.areas(areas);
  scroller.scrollTop = 0;
  if (focused) list.focus({ preventScroll: true });
}
function renderVenue(): void {
  const box = $("venue");
  box.hidden = !venue;
  if (!venue) return box.replaceChildren();
  const p = venue.place;
  const bar = h("div", { class: "placebar" },
    h("div", {}, h("small", {}, t.venueKicker, venue.state === "done" && ` · ${t.venueCount(venue.events.length)}`), h("b", { class: "name" }, p.name || t.unnamed), h("span", {}, whereMore(p))),
    h("button", { type: "button", class: "close", "aria-label": t.closePlace, click: exitVenue }, icon(18, CLOSE)));
  if (!box.firstElementChild?.isEqualNode(bar)) {
    const focused = box.contains(document.activeElement);
    box.replaceChildren(bar);
    if (focused) bar.querySelector("button")!.focus({ preventScroll: true });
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
  const p = placeOf(e);
  const second = venue ? meta(e, p) : where(p);
  const third = venue ? "" : meta(e, p);
  const marks = tags(e);
  return h("li", e.soldOut ? { class: "sold" } : {},
    h("button", { type: "button", "data-event": e.id, "aria-pressed": String(e.id === eventId) },
      h("span", { class: "at" }, e.start ? clock(e.start) : "–"),
      h("span", { class: "what" },
        h("span", { class: "title" }, e.title),
        second && h("span", { class: "where" }, dot(colorOf(e)), h("span", {}, second)),
        third && h("span", { class: "meta" }, third),
        marks.length > 0 && h("span", { class: "tags" }, ...marks.map((x) => h("span", { class: x.kind }, x.text))))));
}
const part = (title: string | null, events: Event[], cls = "", count = "") => h("section", { class: `part ${cls}` }, title && h("h3", {}, title, count && h("small", {}, count)), h("ul", {}, ...events.map(rowOf)));
/** The list was just opened, and is to begin at what begins once it is there. */
let atStart = false;
function renderList(): void {
  $("heading").textContent = venue ? `${t.venueKicker}: ${venue.place.name || t.unnamed}` : screen === "search" ? t.search : everyDay ? whenLabel(null, 0, times, now) : heading(day(), now);
  renderNotes();
  const events = listed();
  const q = query.trim();
  const ready = !venue && (multi() ? week?.state === "done" : !!data);
  $("count").textContent = !ready || !events.length ? "" : screen === "search" ? t.searchCount(events.length, q) : t.count(events.length, everyDay);
  $("count").hidden = !$("count").textContent;
  if (!events.length) return renderNone();
  const [top, focused] = [scroller.scrollTop, (document.activeElement as HTMLElement | null)?.dataset.event];
  let parts: (HTMLElement | false)[];
  if (venue || multi()) {
    const all = days(today());
    const byDay = new Map<string, Event[]>();
    for (const e of events) (byDay.get(dayOf(e)) ?? byDay.set(dayOf(e), []).get(dayOf(e))!).push(e);
    parts = all.filter((d) => byDay.has(d)).map((d) => part(dayTitle(d, all.indexOf(d), now), byDay.get(d)!, "", venue ? "" : t.count(byDay.get(d)!.length, false)));
  } else {
    const { going, later, untimed } = sections(events, from());
    const live = fromNow();
    // what goes on already at the time's start is above where the list opens: at what begins in it
    parts = [
      going.length > 0 && part(live ? t.goingNow : t.goingAt(hm(spans()[0]![0])), going, live ? "going live" : "going"),
      later.length > 0 && part(going.length ? t.comingUp : null, later, "later"),
      untimed.length > 0 && part(t.untimed, untimed),
    ];
    // the count on the first heading's line, when the list begins with one
    const lead = parts.find((x): x is HTMLElement => !!x)?.querySelector("h3");
    if (lead && !$("count").hidden) {
      lead.append(h("small", {}, $("count").textContent!));
      $("count").hidden = true;
    }
  }
  list.replaceChildren(...parts.filter((x): x is HTMLElement => !!x));
  scroller.scrollTop = top;
  // opened, the list begins at what begins, under the answers; what goes on already is above it
  if (atStart && ready) {
    atStart = false;
    const first = list.querySelector<HTMLElement>(".part.later");
    if (first) scroller.scrollTop += first.getBoundingClientRect().top - scroller.getBoundingClientRect().top - $("answers").offsetHeight;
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
    say = v.state === "loading" ? t.loading : v.state === "failed" ? t.failed : v.events.length ? t.noMatch : t.venueNone;
    help = [v.state === "failed" ? button(t.retry, () => void enterVenue(v.place.id)) : v.events.length > 0 && filtersOn(filters) > 0 && button(t.reset, () => setFilters(NO_FILTERS))];
  } else if (multi() && week?.state !== "done") {
    say = week?.state === "failed" ? t.failed : t.loading;
    if (week?.state === "failed") help = [button(t.retry, () => void loadWeek(true))];
  } else if (screen === "search") {
    const q = query.trim();
    say = q ? t.searchNone(q) : t.searchStart;
    more = q ? t.searchNoneMore : t.searchStartMore;
    if (q) help = [button(t.backToList, () => go("list"))];
  } else if (!multi() && !data) {
    const failed = !asked;
    say = failed ? t.failed : t.loading;
    if (failed) help = [button(t.retry, () => void load())];
  } else if (!(multi() ? inArea(week!.events, week!.places, areas) : inAreaNow()).length) {
    say = t.none;
    help = [button(t.otherTime, () => go("when")), areas.length > 0 && button(t.otherArea, () => go("where"))];
  } else if (!filtersOn(filters)) {
    say = t.noTime;
    help = [button(t.otherTime, () => go("when"))];
  } else {
    say = t.noMatchBoth;
    more = t.noMatchMore;
    help = [button(t.otherTime, () => go("when")), button(t.moreKinds, () => go("what"))];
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
const focusCard = () => cardOf()?.querySelector("button")?.focus({ preventScroll: true });
/** What is pressed has changed, and nothing else: the list stays, its marks change. */
function select(): void {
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
  // in a place's coming days the map stays at the place
  if (!venue) map?.level();
  const el = back?.event ? rowEl(back.event) : back?.place ? pinElement(back.place) : null;
  el?.focus({ preventScroll: !PHONE.matches });
}
const pinElement = (id: string) => document.querySelector<HTMLElement>(`.pin[data-place="${CSS.escape(id)}"]`);
// a card first, then a place's coming days
// (Escape in the search clears it, and no more)
document.addEventListener("keydown", (e: KeyboardEvent) => e.key === "Escape" && (eventId || placeId ? close() : (e.target as Element).matches("input") || exitVenue()));

const pinned = () => pins(listed(), placesNow());
const cardOf = () => document.querySelector<HTMLElement>(".card");

/** The way back, when there is one, and the close button; with no way back the button is in the card's corner. */
const bar = (back: Node | false | null) => h("div", { class: back ? "bar" : "bar solo" }, back, h("button", { type: "button", class: "close", "aria-label": t.close, click: close }, icon(18, CLOSE)));
const backButton = (label: string, click: () => void) => h("button", { type: "button", class: "back", click }, icon(18, BACK), h("span", {}, label));
/** To the place's coming days. */
const allDays = (p: Place | undefined) => !venue && p && h("button", { type: "button", class: "all", click: () => void enterVenue(p.id) }, t.allDays(p.name || p.address || t.place));

function eventCard(e: Event, at: Event[]): HTMLElement {
  const p = placeOf(e);
  const d = detail(e, p, dayOf(e), clockOf(e));
  const several = at.length > 1;
  const name = p?.name || t.place;
  // from the list on a phone the way back is the list
  const toPlace = several && !(PHONE.matches && opener?.event);
  const back = toPlace ? `${name} (${at.length})` : PHONE.matches ? (screen === "search" ? t.toSearch : t.list) : null;
  const fact = (paths: string, label: string, main: string | Node, more: string, cls = "") => h("div", { class: "fact" }, icon(20, paths, label), h("div", {}, h("b", {}, main), more ? h("small", cls ? { class: cls } : {}, more) : null));
  // the place opens on Google Maps, for the way there
  const place = d.maps ? h("a", { class: "maps", href: d.maps, target: "_blank", rel: "noopener", title: t.onMaps, "aria-label": `${d.place}, ${t.onMaps}` }, d.place, icon(14, OUT)) : d.place;
  // sold out is said by the price
  const marks = tags(e).filter((x) => x.kind !== "sold");
  return h("div", { class: "card", role: "dialog", "aria-label": t.chosenEvent },
    bar(back ? backButton(back, () => (toPlace ? toEvents() : close())) : null),
    h("div", { class: "body" },
      (e.analysis || marks.length > 0) && h("div", { class: "kicker" }, e.analysis && h("span", { class: "cat" }, dot(colorOf(e)), t.categories[e.analysis.category]), ...marks.map((x) => h("span", { class: `tag ${x.kind}` }, x.text))),
      h("h2", {}, d.title),
      h("div", { class: "facts" },
        fact('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', t.time, d.time, d.timeNote),
        fact('<path d="M12 21c4.5-5 7-8.4 7-11.4A7 7 0 0 0 5 9.6c0 3 2.5 6.4 7 11.4z"/><circle cx="12" cy="9.6" r="2.5"/>', t.where, place, d.address),
        fact('<path d="M4 7h16v3.5a1.8 1.8 0 0 0 0 3.6V17H4v-2.9a1.8 1.8 0 0 0 0-3.6z"/><path d="M14 7v10" stroke-dasharray="2 2.5"/>', t.price, d.price, d.soldOut ? t.soldOut : "", "sold-out")),
      d.link && h("a", { class: "more", href: d.link.url, click: keep }, d.link.label, icon(16, OUT)),
      d.text && h("p", { class: "text" }, d.text),
      h("div", { class: "from" }, h("span", {}, d.from), h("a", { class: "report", href: reportUrl(e, p, dayOf(e)), target: "_blank", rel: "noopener" }, t.report)),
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
      dot(colorOf(e)), h("b", {}, e.start ? clock(e.start) : "–"), h("span", {}, e.title), icon(16, '<path d="M9 5l7 7-7 7"/>')));
  // of the 14 days, each day's under its name: a time alone does not say which day
  const all = days(today());
  const rows = multi()
    ? all.flatMap((d, i) => {
        const on = at.filter((e) => dayOf(e) === d);
        return on.length ? [h("li", { class: "on-day", role: "presentation" }, dayTitle(d, i, now)), ...on.map(row)] : [];
      })
    : at.map(row);
  return h("div", { class: "card", role: "dialog", "aria-label": t.chosenPlace },
    bar(PHONE.matches && backButton(t.list, close)),
    h("div", { class: "spot" }, h("h2", {}, p.name || t.unnamed), h("small", {}, whereMore(p))),
    h("ul", {}, ...rows),
    h("div", { class: "foot" }, allDays(p)));
}

/** The card is at its pin, in the map's corner when the event is on no pin, and in the sheet on a phone. */
function renderCard(pinMap = pinned()): void {
  const e = eventOf(eventId);
  const p = e ? placeOf(e) : placeId ? placesNow().get(placeId) : undefined;
  const at = (!venue && p && pinMap.get(p.id)) || [];
  if (!e) eventId = null;
  const card = e ? eventCard(e, at) : placeId && p && at.length ? placeCard(p, at) : null;
  opened = !!card || !!venue;
  showTilt();
  const onMap = !PHONE.matches && !!p?.point && !!map;
  const host = !card ? "" : PHONE.matches ? "panel" : onMap ? "map" : "corner";
  const old = cardOf();
  card?.setAttribute("data-of", `${host} ${e ? `e ${e.id}` : `p ${placeId}`} ${p?.point?.lng},${p?.point?.lat}`);
  // left as it is, with what is focused and how far it is scrolled, when it would say the same
  if (card && old?.isEqualNode(card)) return;
  const same = !!card && old?.dataset.of === card.dataset.of;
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
    if (focused !== null) (presses.find((el) => nameOf(el) === focused) ?? presses[0])?.focus({ preventScroll: true });
  }
}
/** Each pin in the colour of its first event's category, with a ring when one goes on now. */
function renderPins(pinMap = pinned()): void {
  const on = placeOf(eventOf(eventId))?.id ?? placeId;
  const going = (at: Event[]) => !multi() && !venue && isToday() && at.some((e) => stateOf(e, now) === "going");
  map?.pins([...pinMap].map(([id, at]) => ({ place: placesNow().get(id)!, n: at.length, on: !!venue || id === on, color: colorOf(at[0]), now: going(at) })));
}
function render(): void {
  renderVenue();
  renderAsk();
  renderList();
  const at = pinned();
  renderCard(at);
  renderPins(at);
  syncUrl();
}

// --- the sheet on a phone

/** Open is the height of a pressed event's card, which the questions and the list have too; high is the search's, above the keyboard. */
type Sheet = "low" | "open" | "high";
let sheet: Sheet = "open";
/** The questions and the list have the card's height, the map above; the search fills the page, above the keyboard. */
const listSheet = (): Sheet => (screen === "search" ? "high" : "open");
const side = $("side");
const height = (s: Sheet): number => ({ low: 76, open: innerHeight * 0.66, high: innerHeight - 68 })[s];
const setPx = (px: number, name = "--sheet") => document.documentElement.style.setProperty(name, `${Math.round(px)}px`);
const stage = $("stage");
/**
 * While the sheet is dragged the map is as large as under the lowest sheet, once, and stays so until it is let go:
 * a map made another size is blank, grey, until it is drawn again, so made so in every frame of a drag it flickers.
 * What is on it stays where it was.
 */
function under(): void {
  const was = stage.offsetHeight;
  stage.style.bottom = `${height("low") - 24}px`;
  map?.resize(stage.offsetHeight - was);
}
/** The map is above the sheet, but no smaller than when an event is shown; what is on it stays where it was. */
function setSheet(s: Sheet): void {
  sheet = s;
  const was = stage.offsetHeight;
  stage.style.removeProperty("bottom");
  side.style.removeProperty("--sheet");
  setPx(height(s));
  setPx(Math.min(height(s), height("open")), "--under");
  map?.resize(stage.offsetHeight - was);
}
setSheet(listSheet());
let drag: { from: number; height: number; moved: boolean } | null = null;
for (const handle of [$("grip")]) {
  handle.addEventListener("pointerdown", (e) => {
    if (!PHONE.matches) return;
    drag = { from: e.clientY, height: side.offsetHeight, moved: false };
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const by = drag.from - e.clientY;
    if (!drag.moved && Math.abs(by) < 6) return;
    if (!drag.moved) under();
    drag.moved = true;
    side.classList.add("dragged");
    // on the sheet alone while it moves: on the root every element's style would be worked out again
    const h = Math.round(Math.max(height("low"), Math.min(height("high"), drag.height + by)));
    side.style.setProperty("--sheet", `${h}px`);
  });
  const end = () => {
    side.classList.remove("dragged");
    if (drag?.moved) {
      const at = side.offsetHeight;
      setSheet((["low", "open", "high"] as const).toSorted((a, b) => Math.abs(height(a) - at) - Math.abs(height(b) - at))[0]!);
    }
    setTimeout(() => (drag = null));
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}
$("grip").onclick = () => drag?.moved || setSheet(sheet === "low" ? "open" : sheet === "high" ? "low" : "high");

/** Inside the map's buttons at its top. */
const padding = () => (PHONE.matches ? { top: 72, right: 16, left: 16, bottom: 48 } : { top: 88, right: 32, left: 32, bottom: 40 });
const foldCredit = () => ($<HTMLDetailsElement>("credit").open = !PHONE.matches);
const layout = () => {
  foldCredit();
  setSheet(sheet);
  render();
};
PHONE.addEventListener("change", layout);
// the map follows its own box; only the sheet's heights are of the window's
addEventListener("resize", () => PHONE.matches && setSheet(sheet));
foldCredit();

// --- start, and the time that passes

/** Put in when the page is bundled (src/site.ts): the server's MAPBOX_TOKEN, or "". */
declare const MAPBOX_TOKEN: string;
/** A pin under the mouse: its place and first events, so they are seen before the map flies there. */
const PEEK = 3;
function peekOf(id: string): HTMLElement | null {
  const at = pinned().get(id);
  const p = placesNow().get(id);
  if (!at?.length || !p) return null;
  const all = days(today());
  // of the 14 days, the day too: a time alone does not say which
  const when = (e: Event) => (multi() ? `${dayLabel(dayOf(e), all.indexOf(dayOf(e)), now)} ` : "") + (e.start ? clock(e.start) : "–");
  return h("div", {}, h("strong", {}, p.name || where(p)),
    ...at.slice(0, PEEK).map((e) => h("p", {}, dot(colorOf(e)), h("b", {}, when(e)), h("span", {}, e.title))),
    ...(at.length > PEEK ? [h("small", {}, t.peekMore(at.length - PEEK))] : []));
}
const mapOptions = { padding, onPin: pressPin, onLocated: located, peek: peekOf, onEmpty: () => performance.now() - daysClosedAt > 500 && (foldCredit(), close()), onPlace: (here: boolean) => ((atPlace = here), showTilt()) };
/** Mapbox's map when the server has its token, else ours, and ours when Mapbox's cannot be had. Each is loaded only when it is used. */
async function startMap(mapbox: boolean): Promise<void> {
  map = null;
  try {
    map = mapbox ? (await import("./mapbox")).createMapbox($("map"), mapOptions, MAPBOX_TOKEN, () => void startMap(false)) : (await import("./maplibre")).createMap($("map"), mapOptions);
  } catch {
    // what a library that could not start left in it
    $("map").replaceChildren();
    $("map").className = "";
    if (mapbox) return startMap(false);
    // no WebGL: the list is the page
    $("map").replaceChildren(h("p", { class: "nomap" }, t.noMap));
    $("zoom-out").hidden = true;
    locate.hidden = true;
    return;
  }
  // what was chosen while it loaded
  showTilt();
  map.fly(flyIn);
  if (areas.length) map.areas(areas);
  const p = venue?.place ?? placeOf(eventOf(eventId)) ?? (placeId ? placesNow().get(placeId) : undefined);
  if (p?.point) map.show(p, true, PHONE.matches || venue ? 0 : 250);
  select();
}
void startMap(MAPBOX_TOKEN !== "");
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
    if (newDay || isNight(now) !== isNight(before)) renderFilters();
    if (day() !== data?.day) {
      if (asked !== day()) void load();
      return;
    }
    // «Fra nu» moves with the time
    // and the «Fra nu» tile says it
    if (turned || fromNow() || screen === "when") render();
    else {
      $("heading").textContent = venue || multi() ? $("heading").textContent : heading(day(), now);
      select();
    }
  }
  if (!asked && Date.now() - loadedAt > REFRESH_MS) void load();
  if (multi()) void loadWeek();
}
setInterval(tick, 5_000);
document.addEventListener("visibilitychange", tick);
renderFilters();
void load();
if (multi()) void loadWeek();
registerTools(showEvent, timeNow);
// Page views go to Cloudflare Web Analytics, cookieless: Cloudflare adds the beacon itself on kbh.hvaskerder.dk, which it proxies.
