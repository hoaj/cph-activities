/** The page (hoaj/cph-activities#89, #145): the day, area and other filters, the search, the list, the map and the pressed event. */
import { days } from "../src/clock";
import { lang, pickLang, setLang, t } from "./i18n";
import { createMap, still, type CityMap } from "./map";
import { AREAS, clock, dayChoice, dayLabel, detail, filtered, filtersOn, groupByStart, heading, inArea, isNight, KINDS, kindCounts, kindsLabel, meta, NO_FILTERS, notes, pins, reportUrl, tags, timeNow, todayOf, where, whereMore, type Category, type Day, type Event, type Filters, type Place, type Time } from "./model";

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
/** The other language, in its own words, by a globe. The page is made anew in it, the map's names too. */
const GLOBE = '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>';
const langButton = $("lang");
langButton.replaceChildren(icon(16, GLOBE), h("span", { class: "code" }, t.other.short));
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

let now: Time = timeNow();
/** Null: today, whichever day that is. */
let chosen: string | null = null;
let area = "all";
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
let map: CityMap | null = null;

const today = () => todayOf(now);
const day = () => chosen ?? today();
/** Null on another day than today: nothing has begun. */
const clockOf = () => (day() === today() ? now : null);
const eventOf = (id: string | null) => data?.events.find((e) => e.id === id) ?? null;
const placeOf = (e: Event | null): Place | undefined => (e?.placeId ? byId.get(e.placeId) : undefined);
const inAreaNow = () => (data ? inArea(data.events, byId, area) : []);
const listed = () => filtered(inAreaNow(), byId, filters);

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
  const first = data === null;
  if (!first && tag !== null && tag === etag) return renderNotes();
  etag = tag;
  data = got;
  byId = new Map(got.places.map((p) => [p.id, p]));
  render();
  if (first) toLine(false);
}

// --- the filters

const dayButton = $("day");
const dayList = $("days");
const CHECK = '<path d="M5 12.5l4.5 4.5L19 7.5"/>';
/** One button for the day; its list has today and the 13 after it. */
function renderFilters(): void {
  const all = days(today());
  const label = chosen === null ? (isNight(now) ? t.tonight : t.today) : dayLabel(chosen, all.indexOf(chosen), now);
  $("day-label").textContent = label;
  // a screen reader hears what it chooses, not only the day
  dayButton.setAttribute("aria-label", `${t.day}: ${label}`);
  const focused = dayList.contains(document.activeElement);
  dayList.replaceChildren(...all.map((d, i) => {
    const value = i === 0 ? null : d;
    const on = value === chosen;
    const { main, sub } = dayChoice(d, i, now);
    return h("li", { role: "none" },
      h("button", { type: "button", role: "option", "aria-selected": String(on), click: () => pickDay(value) }, h("span", {}, h("b", {}, main), h("small", {}, sub)), on && icon(16, CHECK)));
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
  if (open) (dayList.querySelector<HTMLElement>('[aria-selected="true"]') ?? dayList.querySelector("button"))?.focus();
}
/** Today again goes back to the time now, and keeps what is open where there is room for both. */
function pickDay(value: string | null): void {
  showDays(false);
  dayButton.focus();
  if (value === chosen && value !== null) return;
  if (value !== null || chosen !== null) return choose(value);
  // on a phone the card covers the list
  if (PHONE.matches && (eventId || placeId)) close();
  toLine(true);
}
dayButton.onclick = () => showDays(dayList.hidden);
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
$("day").parentElement!.addEventListener("focusout", (e) => !dayList.hidden && !(e.relatedTarget as Element | null)?.closest(".day") && e.relatedTarget && showDays(false));
function choose(d: string | null): void {
  chosen = d;
  clear();
  renderFilters();
  if (data?.day === day()) {
    render();
    toLine(true);
  }
  void load();
}
$("area").append(h("option", { value: "all" }, t.allCity), ...AREAS.map((a) => h("option", { value: a.id }, a.name)));
$("area").onchange = (e) => {
  area = (e.target as HTMLSelectElement).value;
  clear();
  render();
  toLine(false);
  map?.area(area);
};

// --- the other filters and the search (#145): in the header on a computer, in a sheet on a phone

const filterBox = $("filters");
const kindsButton = $("kinds");
const kindsMenu = $("kinds-menu");
const search = $<HTMLInputElement>("search");
const openButton = $("filter-open");
search.placeholder = t.searchHint;
search.before(icon(18, '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'));
$("search-clear").replaceChildren(icon(16, CLOSE));
$("filter-close").replaceChildren(icon(18, CLOSE));
openButton.prepend(icon(16, '<path d="M4 6h16M7 12h10M10 18h4"/>'));
kindsButton.append(icon(12, '<path d="M6 9l6 6 6-6"/>'));
const TOGGLES = [["f-free", "free"], ["f-kids", "kids"], ["f-english", "english"]] as const;
function renderFilterControls(): void {
  const n = filtersOn(filters);
  const counts = kindCounts(inAreaNow(), byId, filters);
  $("kinds-label").textContent = kindsLabel(filters.kinds);
  kindsButton.classList.toggle("set", filters.kinds.length > 0);
  const focused = (document.activeElement as HTMLElement | null)?.dataset.kind;
  $("kinds-list").replaceChildren(...KINDS().map((c) =>
    h("li", {}, h("button", { type: "button", "data-kind": c, "aria-pressed": String(filters.kinds.includes(c)), click: () => toggleKind(c) }, h("span", {}, t.categories[c]), h("small", {}, String(counts.get(c) ?? 0))))));
  if (focused) $("kinds-list").querySelector<HTMLElement>(`[data-kind="${focused}"]`)?.focus();
  for (const [id, key] of TOGGLES) {
    $(id).setAttribute("aria-pressed", String(filters[key]));
    $(id).classList.toggle("set", filters[key]);
  }
  $("reset").hidden = n === 0;
  $("search-clear").hidden = !filters.q;
  if (search.value !== filters.q) search.value = filters.q;
  openButton.classList.toggle("set", n > 0);
  $("filter-n").hidden = n === 0;
  $("filter-n").textContent = String(n);
  openButton.setAttribute("aria-label", n ? t.filtersOn(n) : t.filters);
  $("filter-show").textContent = t.show(listed().length);
}
function setFilters(f: Filters): void {
  filters = f;
  clear();
  render();
  toLine(false);
}
const toggleKind = (c: Category) => setFilters({ ...filters, kinds: filters.kinds.includes(c) ? filters.kinds.filter((k) => k !== c) : [...filters.kinds, c] });
for (const [id, key] of TOGGLES) $(id).onclick = () => setFilters({ ...filters, [key]: !filters[key] });
for (const id of ["reset", "reset-all"]) $(id).onclick = () => setFilters(NO_FILTERS);
search.addEventListener("input", () => setFilters({ ...filters, q: search.value }));
$("search-clear").onclick = () => (setFilters({ ...filters, q: "" }), search.focus());
/** The category menu on a computer; on a phone it lies open in the sheet. */
function showKinds(open: boolean): void {
  kindsMenu.classList.toggle("open", open);
  kindsButton.setAttribute("aria-expanded", String(open));
  if (open) kindsMenu.querySelector<HTMLElement>("button")?.focus();
}
kindsButton.onclick = () => showKinds(!kindsMenu.classList.contains("open"));
$("kinds-all").onclick = () => setFilters({ ...filters, kinds: [] });
$("kinds-done").onclick = () => (showKinds(false), kindsButton.focus());
/** The sheet on a phone. */
function showSheet(open: boolean): void {
  filterBox.classList.toggle("open", open);
  openButton.setAttribute("aria-expanded", String(open));
  // not the search: on a phone that would bring up the keyboard
  if (open) $("filter-close").focus({ preventScroll: true });
  else openButton.focus({ preventScroll: true });
}
openButton.onclick = () => showSheet(true);
$("filter-close").onclick = () => showSheet(false);
$("filter-show").onclick = () => showSheet(false);
filterBox.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  // the menu or the sheet, not the card under it; with neither open, the card
  if (kindsMenu.classList.contains("open")) (e.stopPropagation(), showKinds(false), kindsButton.focus());
  else if (filterBox.classList.contains("open")) (e.stopPropagation(), showSheet(false));
});
$("kinds").parentElement!.addEventListener("focusout", (e) => kindsMenu.classList.contains("open") && e.relatedTarget && !(e.relatedTarget as Element).closest(".kinds") && showKinds(false));
/** A press outside the sheet closes it, and does no more: the click it makes is not also on the list or the map. */
let swallow = false;
document.addEventListener("pointerdown", (e) => {
  const at = e.target as Element;
  swallow = false;
  if (kindsMenu.classList.contains("open") && !at.closest(".kinds")) showKinds(false);
  if (filterBox.classList.contains("open") && !at.closest("#filters, #filter-open")) (showSheet(false), (swallow = true));
}, true);
document.addEventListener("click", (e) => swallow && (e.stopPropagation(), e.preventDefault(), (swallow = false)), true);
PHONE.addEventListener("change", () => (filterBox.classList.remove("open"), showKinds(false)));

// --- the list

const list = $("list");
function renderNotes(): void {
  $("notes").replaceChildren(...(data ? notes(data.collectedAt, Date.now()).map((n) => h("p", {}, h("b", {}, n.sources), n.text)) : []));
}
function renderList(): void {
  $("heading").textContent = heading(day(), now);
  renderNotes();
  const events = listed();
  if (!events.length) {
    const failed = !data && !asked;
    const unmatched = !!data && filtersOn(filters) > 0 && inAreaNow().length > 0;
    const say = failed ? t.failed : !data ? t.loading : unmatched ? t.noMatch : t.none;
    list.replaceChildren(h("div", { class: "say", role: "status" }, h("p", {}, say),
      failed && h("button", { type: "button", class: "chip", click: () => void load() }, t.retry),
      unmatched && h("button", { type: "button", class: "chip", click: () => setFilters(NO_FILTERS) }, t.reset)));
    return placeLine();
  }
  const [top, focused] = [list.scrollTop, (document.activeElement as HTMLElement | null)?.dataset.event];
  list.replaceChildren(
    ...groupByStart(events).map((g) =>
      h("section", { class: `group${g.start === null ? " untimed" : ""}`, "data-start": g.start ?? "" },
        h("h3", {}, g.start === null ? t.untimed : clock(g.start)),
        h("ul", {}, ...g.events.map((e) => {
          const p = placeOf(e);
          return h("li", e.soldOut ? { class: "sold" } : {},
            h("button", { type: "button", "data-event": e.id, "aria-pressed": String(e.id === eventId) },
              h("span", { class: "title" }, e.title), h("span", { class: "where" }, where(p)), h("span", { class: "meta" }, meta(e, p)),
              tags(e).length > 0 && h("span", { class: "tags" }, ...tags(e).map((x) => h("span", {}, x)))));
        })),
      ),
    ),
  );
  placeLine();
  list.scrollTop = top;
  if (focused) row(focused)?.focus({ preventScroll: true });
}
list.addEventListener("click", (ev) => {
  const e = eventOf((ev.target as Element).closest<HTMLElement>("[data-event]")?.dataset.event ?? null);
  if (e) press(e);
});
const row = (id: string) => list.querySelector<HTMLElement>(`[data-event="${CSS.escape(id)}"]`);

const line = h("div", { id: "line" }, h("span"));
/** Puts the line before the first event that has not begun, and greys what has. */
function placeLine(): void {
  const at = clockOf();
  if (at === null) line.remove();
  const groups = [...list.querySelectorAll<HTMLElement>(".group")];
  for (const g of groups) g.classList.toggle("past", at !== null && g.dataset.start !== "" && g.dataset.start! <= at);
  if (at !== null && groups.length) {
    line.firstElementChild!.textContent = clock(at);
    const next = groups.find((g) => !g.classList.contains("past"));
    if (next ? line.nextElementSibling !== next : line.previousElementSibling !== groups.at(-1)) next ? next.before(line) : groups.at(-1)!.after(line);
  }
}
/** The list opens with the line near the top; another day's from the top. «I dag» brings the line back. */
function toLine(smooth: boolean): void {
  list.scrollTo({ top: line.isConnected ? line.offsetTop - 104 : 0, behavior: smooth && !still.matches ? "smooth" : "instant" });
}

// --- the pressed event and the pressed place

function press(e: Event): void {
  opener = { event: e.id };
  const p = placeOf(e);
  eventId = e.id;
  placeId = p?.point ? p.id : null;
  open(p, true);
}
function pressPin(id: string): void {
  const at = pinned().get(id);
  if (!at) return;
  opener = { place: id };
  placeId = id;
  eventId = at.length === 1 ? at[0]!.id : null;
  open(byId.get(id), false);
}
function open(p: Place | undefined, closer: boolean): void {
  if (PHONE.matches && sheet !== "high") setSheet("open");
  select();
  if (p?.point) map?.show(p, closer, PHONE.matches ? 0 : 250);
  focusCard();
}
const focusCard = () => cardOf()?.querySelector("button")?.focus({ preventScroll: true });
/** What is pressed has changed, and nothing else: the list stays, its marks change. */
function select(): void {
  for (const el of list.querySelectorAll('[aria-pressed="true"]')) el.setAttribute("aria-pressed", "false");
  if (eventId) row(eventId)?.setAttribute("aria-pressed", "true");
  const at = pinned();
  renderCard(at);
  renderPins(at);
}
/** Nothing is pressed. */
function clear(): void {
  eventId = placeId = opener = null;
  if (sheet === "open") setSheet("mid");
}
function close(): void {
  if (!eventId && !placeId) return;
  const back = opener;
  clear();
  select();
  const el = back?.event ? row(back.event) : back?.place ? pinElement(back.place) : null;
  el?.focus({ preventScroll: !PHONE.matches });
}
const pinElement = (id: string) => document.querySelector<HTMLElement>(`.pin[data-place="${CSS.escape(id)}"]`);
document.addEventListener("keydown", (e: KeyboardEvent) => e.key === "Escape" && close());

const pinned = () => pins(listed(), byId, clockOf(), eventId);
const cardOf = () => document.querySelector<HTMLElement>(".card");

function eventCard(e: Event, at: Event[]): HTMLElement {
  const p = placeOf(e);
  const d = detail(e, p, day(), clockOf());
  const several = at.length > 1;
  const name = p?.name || t.place;
  // from the list on a phone the way back is the list
  const toPlace = several && !(PHONE.matches && opener?.event);
  const back = toPlace ? `${name} (${at.length})` : PHONE.matches ? t.list : null;
  const fact = (paths: string, label: string, main: string | Node, more: string, cls = "") => h("div", { class: "fact" }, icon(20, paths, label), h("div", {}, h("b", {}, main), more ? h("small", cls ? { class: cls } : {}, more) : null));
  // the place opens on Google Maps, for the way there
  const place = d.maps ? h("a", { class: "maps", href: d.maps, target: "_blank", rel: "noopener", title: t.onMaps, "aria-label": `${d.place}, ${t.onMaps}` }, d.place, icon(14, '<path d="M8 16L17 7"/><path d="M9.5 7H17v7.5"/>')) : d.place;
  return h("div", { class: "card", role: "dialog", "aria-label": t.chosenEvent },
    // with no way back, the close button is on the title's line, as in the place's card
    back && h("div", { class: "bar" }, h("button", { type: "button", class: "back", click: () => (toPlace ? toEvents() : close()) }, icon(16, BACK), h("span", {}, back)), closeButton()),
    h("div", { class: "body" },
      back ? h("h2", {}, d.title) : h("div", { class: "head" }, h("h2", {}, d.title), closeButton()),
      h("div", { class: "facts" },
        fact('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', t.time, d.time, d.timeNote),
        fact('<path d="M12 21c4.5-5 7-8.4 7-11.4A7 7 0 0 0 5 9.6c0 3 2.5 6.4 7 11.4z"/><circle cx="12" cy="9.6" r="2.5"/>', t.where, place, d.address),
        fact('<path d="M4 7h16v3.5a1.8 1.8 0 0 0 0 3.6V17H4v-2.9a1.8 1.8 0 0 0 0-3.6z"/><path d="M14 7v10" stroke-dasharray="2 2.5"/>', t.price, d.price, d.soldOut ? t.soldOut : "", "sold-out")),
      d.text && h("p", {}, d.text),
      d.link && h("a", { class: "more", href: d.link.url, target: "_blank", rel: "noopener" }, d.link.label, icon(16, '<path d="M8 16L17 7"/><path d="M9.5 7H17v7.5"/>')),
      h("div", { class: "from" }, h("span", {}, d.from), h("a", { class: "report", href: reportUrl(e, p, day()), target: "_blank", rel: "noopener" }, t.report))));
}
function toEvents(): void {
  const was = eventId;
  eventId = null;
  opener = { place: placeId! };
  select();
  cardOf()?.querySelector<HTMLElement>(`[data-in="${CSS.escape(was!)}"]`)?.focus({ preventScroll: true }) ?? focusCard();
}
/** On a phone the card is closed by its way back. */
const closeButton = () => !PHONE.matches && h("button", { type: "button", class: "close", "aria-label": t.close, click: close }, icon(18, CLOSE));

function placeCard(p: Place, at: Event[]): HTMLElement {
  return h("div", { class: "card", role: "dialog", "aria-label": t.chosenPlace },
    PHONE.matches && h("div", { class: "bar" }, h("button", { type: "button", class: "back", click: close }, icon(16, BACK), h("span", {}, t.list))),
    h("div", { class: "spot" }, h("div", {}, h("h2", {}, p.name || t.unnamed), h("small", {}, whereMore(p))), closeButton()),
    h("ul", {}, ...at.map((e) =>
      h("li", {}, h("button", { type: "button", "data-in": e.id, click: () => { eventId = e.id; select(); focusCard(); } },
        h("b", {}, e.start ? clock(e.start) : "–"), h("span", {}, e.title), icon(16, '<path d="M9 5l7 7-7 7"/>'))))));
}

/** The card is at its pin, in the map's corner when the event is on no pin, and in the sheet on a phone. */
function renderCard(pinMap = pinned()): void {
  const e = eventOf(eventId);
  const p = e ? placeOf(e) : placeId ? byId.get(placeId) : undefined;
  const at = (p && pinMap.get(p.id)) ?? [];
  if (!e) eventId = null;
  const card = e ? eventCard(e, at) : placeId && p && at.length ? placeCard(p, at) : null;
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
  $("listing").inert = host === "panel";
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
function renderPins(pinMap = pinned()): void {
  const on = placeOf(eventOf(eventId))?.id ?? placeId;
  map?.pins([...pinMap].map(([id, at]) => ({ place: byId.get(id)!, n: at.length, on: id === on })));
}
function render(): void {
  renderFilterControls();
  renderList();
  const at = pinned();
  renderCard(at);
  renderPins(at);
}

// --- the sheet on a phone

type Sheet = "low" | "mid" | "open" | "high";
let sheet: Sheet = "mid";
const side = $("side");
const height = (s: Sheet): number => ({ low: 76, mid: innerHeight * 0.526, open: innerHeight * 0.66, high: innerHeight - 68 })[s];
const setPx = (px: number, name = "--sheet") => document.documentElement.style.setProperty(name, `${Math.round(px)}px`);
/** The map is above the sheet, but no smaller than when an event is shown. */
function setSheet(s: Sheet): void {
  sheet = s;
  side.style.removeProperty("--sheet");
  setPx(height(s));
  setPx(Math.min(height(s), height("open")), "--under");
  map?.resize();
}
setSheet("mid");
let drag: { from: number; height: number; moved: boolean } | null = null;
for (const handle of [$("grip"), $("heading")]) {
  handle.addEventListener("pointerdown", (e) => {
    if (!PHONE.matches) return;
    drag = { from: e.clientY, height: side.offsetHeight, moved: false };
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const by = drag.from - e.clientY;
    if (!drag.moved && Math.abs(by) < 6) return;
    drag.moved = true;
    side.classList.add("dragged");
    // on the sheet alone while it moves: on the root every element's style would be worked out again
    side.style.setProperty("--sheet", `${Math.round(Math.max(height("low"), Math.min(height("high"), drag.height + by)))}px`);
  });
  const end = () => {
    side.classList.remove("dragged");
    if (drag?.moved) {
      const at = side.offsetHeight;
      setSheet((["low", eventId || placeId ? "open" : "mid", "high"] as const).toSorted((a, b) => Math.abs(height(a) - at) - Math.abs(height(b) - at))[0]!);
    }
    setTimeout(() => (drag = null));
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}
$("grip").onclick = () => drag?.moved || setSheet(sheet === "low" ? "mid" : sheet === "high" ? "low" : "high");

const padding = () => (PHONE.matches ? { top: 68, right: 16, left: 16, bottom: 48 } : { top: 32, right: 32, left: 32, bottom: 40 });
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

try {
  map = createMap($("map"), { padding, onPin: pressPin, onEmpty: () => performance.now() - daysClosedAt > 500 && (foldCredit(), close()) });
} catch {
  // no WebGL: the list is the page
  $("map").replaceChildren(h("p", { class: "nomap" }, t.noMap));
}
function tick(): void {
  if (document.hidden) return;
  const before = now;
  now = timeNow();
  if (now !== before) {
    const newDay = todayOf(now) !== todayOf(before);
    if (chosen !== null && chosen <= today()) chosen = null;
    if (newDay || isNight(now) !== isNight(before)) renderFilters();
    const turned = newDay && day() === today();
    if (turned) clear();
    if (day() !== data?.day) {
      if (asked !== day()) void load();
      return;
    }
    if (turned) {
      // the day that was chosen is today now
      render();
      return toLine(false);
    }
    $("heading").textContent = heading(day(), now);
    placeLine();
    select();
  }
  if (!asked && Date.now() - loadedAt > REFRESH_MS) void load();
}
setInterval(tick, 5_000);
document.addEventListener("visibilitychange", tick);
renderFilters();
void load();
