/**
 * Raw command output of each skill -> Item[]. Pure: no I/O, so the shapes the skills return are tested
 * against recorded outputs. The skills' outputs are read loosely (`any`): a shape that changed is a
 * Drift the skill's own Contract reports before it reaches here.
 */
import { STREET } from "../places/query";
import type { Item } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = any;

/** The longest description an item keeps. */
export const DESCRIPTION_MAX = 300;
const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  aelig: "æ", oslash: "ø", aring: "å", AElig: "Æ", Oslash: "Ø", Aring: "Å", eacute: "é", Eacute: "É", auml: "ä", ouml: "ö", uuml: "ü",
};
export const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1]!.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e] ?? m;
  });

/** Plain text: tags dropped, entities decoded, whitespace collapsed, cut at a word boundary with "…" (at most `max` characters). "" when there is nothing. */
export function cleanText(s: unknown, max = DESCRIPTION_MAX): string {
  if (typeof s !== "string") return "";
  const t = decode(s.replace(/<(?:\/?[a-z]|!)[^>]*>/gi, " ")).replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const head = t.slice(0, max - 1);
  // cut on the last space when the next character is not the rest of the same word
  const at = t[max - 1] === " " ? max - 1 : head.lastIndexOf(" ");
  const base = at > max * 0.5 ? head.slice(0, at) : head;
  return base.replace(/[\s,;:.\-–—]+$/, "") + "…";
}
/** extra.description: the cleaned text of the first non-empty parts, joined; undefined when there is none. */
const describe = (...parts: unknown[]): { description?: string; text?: string } => {
  const d = cleanText(parts.map((p) => cleanText(p, 1000)).filter(Boolean).join(" "));
  const text = parts.map((p) => cleanText(p, Infinity)).filter(Boolean).join(" ");
  return d ? { description: d, ...(text !== d && { text }) } : {};
};
const num = (x: unknown): number | null => (typeof x === "number" ? x : null);
const hhmm = (s: unknown): string | null => (typeof s === "string" && /^\d\d:\d\d/.test(s) ? s.slice(0, 5) : null);

/** "20-120 kr." -> {min:20, max:120}; text without a kr. or dkk unit gives nothing (a pointer, not a price). */
export function parsePrice(text: string | null | undefined): { min: number | null; max: number | null } {
  if (!text || !/kr|dkk/i.test(text)) return { min: null, max: null };
  const ns = [...text.matchAll(/(\d+(?:[.,]\d+)?)/g)].map((m) => Number(m[1]!.replace(",", ".")));
  return ns.length ? { min: Math.min(...ns), max: Math.max(...ns) } : { min: null, max: null };
}

const base = (o: Partial<Item> & Pick<Item, "id" | "source" | "title" | "date">): Item => ({
  kind: "event", time: null, endTime: null, venue: null, address: null, area: "cph", priceText: null, priceMin: null,
  priceMax: null, free: null, ageFrom: null, audience: [], categories: [], indoor: null, url: null, extra: {}, ...o,
});

/** A stable id from what identifies a row when the source gives none (no list position: it shifts). */
const rowId = (source: string, date: string, time: string | null, title: string, venue?: string | null) =>
  `${source}:${date}:${time ?? "-"}:${title}${venue ? ":" + venue : ""}`;

/** "Kl. 10-17." in a text: the end of what begins at `time`, when the text gives one for that start only. */
export function endInText(time: string | null, text: string | null | undefined): string | null {
  if (!time || !text) return null;
  const at = (h: string, mm = "00") => `${h.padStart(2, "0")}:${mm}`;
  const ends = new Set<string>();
  for (const m of text.matchAll(/\bkl\.?\s*(\d{1,2})(?:[.:](\d{2}))?\s*[-–]\s*(\d{1,2})(?:[.:](\d{2}))?(?!\d)/gi)) {
    if (at(m[1]!, m[2]) === time && Number(m[3]) <= 24) ends.add(at(m[3]!, m[4]));
  }
  return ends.size === 1 ? [...ends][0]! : null;
}

export function kulturkbh(raw: Raw, date: string): Item[] {
  return (raw?.events ?? []).map((e: Raw) => {
    const p = parsePrice(e.price);
    const d = e.date ?? date;
    return base({
      id: rowId("kulturkbh", d, hhmm(e.time), e.title, e.venue), source: "kulturkbh", title: e.title, date: d, time: hhmm(e.time),
      endTime: endInText(hhmm(e.time), e.description),
      // the source's own address when it gives one; else the place's text, which often holds it
      venue: e.venue?.split(",")[0] ?? null, address: e.address ?? e.venue ?? null, area: e.area ?? "cph", priceText: e.price ?? null,
      priceMin: e.free ? 0 : p.min, priceMax: e.free ? 0 : p.max, free: e.free ?? null, categories: [e.type].filter(Boolean),
      indoor: ["film", "teater", "udstilling", "foredrag", "litteratur"].includes(e.type) ? true : null,
      url: e.url ?? null, extra: { ...describe(e.description), alsoAt: e.alsoAt ?? [] },
    });
  });
}

/** A night may end the next morning; an end a day or more away is not the showing's. */
const endsSoon = (start: unknown, end: unknown): boolean => {
  const ms = Date.parse(`${String(end).slice(0, 16)}Z`) - Date.parse(`${String(start).slice(0, 16)}Z`);
  return ms > 0 && ms < 24 * 3600_000;
};

export function billetto(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => !e.ongoing)
    .map((e: Raw) => {
      const startDate = (e.startsAt ?? date).slice(0, 10);
      return base({
        id: `billetto:${e.id}`, source: "billetto", title: e.title, date: startDate, time: hhmm(e.startsAt?.slice(11)),
        endTime: endsSoon(e.startsAt, e.endsAt) ? hhmm(e.endsAt.slice(11)) : null,
        venue: e.venue ?? null, address: e.address ?? null, priceText: e.priceRange ?? null, priceMin: e.free ? 0 : num(e.price),
        priceMax: e.free ? 0 : (parsePrice(e.priceRange).max ?? num(e.price)), free: e.free ?? null,
        categories: [e.category, e.subcategory].filter(Boolean), url: e.url ?? null, times: e.times ?? undefined,
        ...(e.point ? { point: e.point } : {}),
        extra: { ...describe(e.text || e.description), onSale: e.soldOut == null ? e.onSale : !e.soldOut, slots: e.slots, ...(e.timeMayDiffer ? { timeMayDiffer: true } : {}) },
      });
    });
}

export function kultunaut(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => !e.ongoing)
    .map((e: Raw) => {
      const genres = String(e.genre ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      const times = (e.times ?? []) as { time: string; endTime: string | null }[];
      return base({
        id: `kultunaut:${e.id}`, source: "kultunaut", title: e.title, date: e.date ?? date, time: hhmm(e.time), endTime: hhmm(times.length > 1 ? times.at(-1)!.endTime : e.endTime),
        ...(times.length > 1 && { times: times.map((t) => t.time), endTimes: times.map((t) => t.endTime) }),
        venue: e.venue ?? null, area: e.area ?? "cph", categories: genres, audience: genres.some((g) => /børn/i.test(g)) ? ["børn"] : [],
        indoor: genres.some((g) => /biograf|film|teater|udstilling|foredrag/i.test(g)) ? true : null,
        url: e.url ?? null, extra: describe(e.description),
      });
    });
}

export function brugbyen(raw: Raw, date: string, group: string): Item[] {
  return (raw?.events ?? []).map((e: Raw) =>
    base({
      id: `brugbyen:${e.id}`, source: "brugbyen", title: e.title, date: e.date ?? date, time: hhmm(e.time), endTime: hhmm(e.endTime),
      venue: e.venue ?? null, area: e.area ?? "cph", audience: [group], url: e.url ?? null,
      extra: {
        timeMayDiffer: !!e.timeMayDiffer, recurring: !!e.recurring, group, ...(e.shownDate ? { shownDate: e.shownDate } : {}),
        ...(e.ribbon === "Aflyst" ? { cancelled: true } : {}), ...(e.ribbon === "Udsolgt" ? { onSale: false } : {}),
      },
    }),
  );
}

/** A teaterbilletter bookingUrl at Folketeatret's ticket shop (Tixly), with the production's id. */
export const FOLKETEATRET_BOOKING = /^https:\/\/billet\.folketeatret\.dk\/da\/buyingflow\/tickets\/(\d+)\//;

/**
 * Whether a teaterbilletter show's ticket system says it is sold out: Billetten's show of its eventNo at its date and
 * start (or, when none starts then and it is its eventNo's only show that date, that date's only one: the two may give
 * different times), or the show at its date and start on the booking page of the Folketeatret production its
 * bookingUrl names.
 */
export function teaterbilletterSoldOut(e: Raw, billetten: Raw[] | undefined, tixly: Raw[] | undefined, alone = true): boolean {
  const day = (billetten ?? []).filter((s: Raw) => s.eventNo === e.eventNo && s.date === e.date);
  const atStart = day.filter((s: Raw) => s.time === hhmm(e.time));
  const hit = atStart.length ? atStart : alone && day.length === 1 ? day : [];
  if (hit.some((s: Raw) => s.soldOut === true)) return true;
  const production = FOLKETEATRET_BOOKING.exec(e.bookingUrl ?? "")?.[1];
  return !!production && (tixly ?? []).some((s: Raw) => s.productionId === production && s.date === e.date && s.time === hhmm(e.time) && s.soldOut === true);
}

export function teaterbilletter(raw: Raw, date: string, billetten?: Raw[], tixly?: Raw[]): Item[] {
  const shows: Raw[] = (raw?.shows ?? []).filter((e: Raw) => e.date === date);
  const showsOf = new Map<unknown, number>();
  for (const e of shows) showsOf.set(e.eventNo, (showsOf.get(e.eventNo) ?? 0) + 1);
  return shows
    .map((e: Raw) =>
      base({
        id: rowId("teaterbilletter", e.date, hhmm(e.time), e.title, e.venue), source: "teaterbilletter", kind: "show", title: e.title,
        date: e.date, time: hhmm(e.time), venue: e.venue ?? null, address: e.address ?? null, point: e.point ?? null, area: e.area ?? "cph",
        priceText: e.priceMinDKK != null ? `${e.priceMinDKK}–${e.priceMaxDKK} kr.` : null, priceMin: num(e.priceMinDKK),
        priceMax: num(e.priceMaxDKK), free: e.priceMaxDKK === 0, ageFrom: num(e.ageFrom),
        audience: (e.ageFrom != null && e.ageFrom <= 12) || /børn/i.test(e.subCategory ?? "") ? ["børn"] : [],
        categories: [e.category, e.subCategory].filter(Boolean), indoor: true, url: e.bookingUrl ?? e.url ?? null,
        extra: { ...describe(e.teaser ?? e.subtitle, e.description), premiere: !!e.premiere, ...(teaterbilletterSoldOut(e, billetten, tixly, showsOf.get(e.eventNo) === 1) && { onSale: false }) },
      }),
    );
}

/** A club night stays on the date it opens, also when it ends the next morning. "Natklub" puts it under the age and nightlife rules. */
const clubNight = (source: "culturebox" | "hangaren", e: Raw, ageFrom: number | null, artists: string[], priceText: string | null, indoor: boolean | null): Item => {
  const free = e.free === true;
  return base({
    id: `${source}:${e.id}`, source, title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null,
    address: e.address ?? null, area: e.area ?? "cph", priceText, priceMin: free ? 0 : num(e.priceMinDKK), priceMax: free ? 0 : num(e.priceMaxDKK),
    free: e.free ?? null, ageFrom, categories: ["Natklub"], indoor, url: e.url ?? null,
    extra: { ...describe(artists.join(", ")), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
  });
};

export function culturebox(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => clubNight("culturebox", e, num(e.ageFrom) ?? num(raw.houseAgeFrom), (e.rooms ?? []).flatMap((r: Raw) => r.artists ?? []), e.price ?? null, true));
}

export function hangaren(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => clubNight("hangaren", e, num(e.ageFrom), e.artists ?? [], e.priceText ?? null, null));
}

/** An event at Parken from the stadium's own calendar: a match of F.C. København or another team, or a stadium concert. */
export function parken(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `parken:${e.id}`, source: "parken", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? "Parken", address: e.address ?? null,
        area: e.area ?? "cph", categories: /(?<!\p{L})(?:F\.?\s?C\.?|FCK)(?!\p{L})|landskamp|(?<!\p{L})Danmark\s*[-–]/iu.test(e.title) ? ["Fodbold"] : [], url: e.url ?? null,
        extra: e.cancelled ? { cancelled: true } : {},
      }),
    );
}

/** A salsa social, matinée or workshop from Copenhagen Salsa Academy's own calendar, at the school unless the event says otherwise. */
export function salsaacademy(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `salsaacademy:${e.id}`, source: "salsaacademy", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? "Copenhagen Salsa Academy",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceMinDKK), priceMax: num(e.priceMaxDKK),
        free: e.free ?? null, audience: /(?<!\p{L})(?:kids|børn)(?!\p{L})/iu.test(e.title) ? ["børn"] : [], categories: ["Dans"], indoor: true,
        url: e.ticketUrl ?? e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** An event at The Pond, a queer café and community space on Nørrebro, from its own events page. */
export function thepond(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `thepond:${e.id}`, source: "thepond", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "The Pond",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceMinDKK), priceMax: num(e.priceMaxDKK),
        free: e.free ?? null, indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** Live music or a pub quiz at Jernbanecaféen, the pub by Copenhagen Central Station, from its own calendar. */
export function jernbanecafeen(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `jernbanecafeen:${e.id}`, source: "jernbanecafeen", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Jernbanecaféen",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceMinDKK), priceMax: num(e.priceMaxDKK), free: e.free ?? null,
        categories: /(?<!\p{L})(?:live mus|koncert)/iu.test(e.title) ? ["Koncert"] : /quiz/i.test(e.title) ? ["Quiz"] : [], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** A public event at Bella Center Copenhagen in Ørestad from its own events page: fairs, festivals, sports and gaming events, one row per day of each, with no clock. */
export function bellacenter(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `bellacenter:${e.id}`, source: "bellacenter", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? "Bella Center Copenhagen",
        address: e.address ?? null, area: e.area ?? "cph", indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** An event at Rallys, the café and craft beer bar in Sydhavnen, from the events list on rallys.dk: mostly its monthly pub quiz and tap takeovers. */
export function rallys(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `rallys:${e.id}`, source: "rallys", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? "Rallys",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        categories: /quiz/i.test(e.title) ? ["Quiz"] : [], indoor: e.address ? true : null, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/**
 * An event of Folkekirken for Internationals (FFI), the Danish church's English-language congregation, from its calendar on
 * kobenhavnsstift.dk: Sunday jazz services, babysalmesang, playroom, concerts and groups, at Eliaskirken, the Church Ship and other churches.
 */
export function ffi(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `ffi:${e.id}`, source: "ffi", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null,
        address: e.address ?? null, area: e.area ?? "cph", free: e.free ?? null,
        audience: (e.types ?? []).some((t: string) => /kids|famil/i.test(t)) ? ["børn"] : [], categories: e.types ?? [], indoor: e.address ? true : null,
        url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

const BARTOF_COMEDY = /(?<!\p{L})(?:stand[\s-]?up|open[\s-]?mic|comedy[\s-]?show)(?!\p{L})/iu;
const BARTOF_MUSIC = /(?<!\p{L})(?:\p{L}*koncert\p{L}*|concerts?|\p{L}*jazz\p{L}*|blues|live|band|trio|duo|kvartet|quartet|kvintet|quintet|soul|funk|swing|americana|roots|folk|vokal|vocal|musik|music)(?!\p{L})/iu;

/** An event at Bartof Café on Nordre Fasanvej, Frederiksberg, from its own programme: the weekly stand-up open mic and concerts. */
export function bartof(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `bartof:${e.id}`, source: "bartof", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? "Bartof Café",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceMinDKK), priceMax: num(e.priceMaxDKK), free: e.free ?? null,
        categories: BARTOF_COMEDY.test(e.title) ? ["Comedy"] : BARTOF_MUSIC.test(`${e.title} ${e.description ?? ""}`) ? ["Koncert"] : [], indoor: true, url: e.ticketUrl ?? e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** A showing at Citizen, the cocktail bar on Valkendorfsgade, from its upcoming-events page: mostly stand-up comedy nights in Danish and English, now and then a live podcast or a party. */
export function citizen(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `citizen:${e.id}`, source: "citizen", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? "Citizen",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), free: typeof e.priceDKK === "number" ? e.priceDKK === 0 : null,
        categories: /comedy|stand-?up/i.test(e.title) ? ["Comedy"] : /podcast/i.test(e.title) ? ["Podcast"] : [], indoor: true, url: e.url ?? null,
        extra: { onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** A parkrun in Copenhagen, from the event's own roster on parkrun.dk: a free, timed 5 km run or walk outdoors, at the event's point from parkrun's own map. */
export function parkrun(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `parkrun:${e.id}`, source: "parkrun", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? null, address: e.address ?? null,
        point: e.point ?? null, area: e.area ?? "cph", priceText: "Gratis", priceMin: 0, priceMax: 0, free: true, categories: ["Løb"], indoor: false, url: e.url ?? null,
        extra: { ...describe(e.description), ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** A CYKOM activity in Copenhagen or Frederiksberg: mostly free drop-in run-club runs, now and then a ride or a run with sauna; out of doors when it is a run or a ride. */
export function cykom(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `cykom:${e.id}`, source: "cykom", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null,
        address: e.address ?? null, area: e.area ?? "cph", priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        categories: e.categories ?? [], indoor: e.sport === "running" || e.sport === "cycling" ? false : null, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** An event of Sydhavnens Vinbar, at the wine bar or its Minibaren or Cellar4: a wine quiz, a seating of a tasting, the knitting club. A price is per person. */
export function sydhavnensvinbar(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `sydhavnensvinbar:${e.id}`, source: "sydhavnensvinbar", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? "Sydhavnens Vinbar",
        address: e.address ?? null, area: e.area ?? "cph", priceMin: num(e.priceDKK), free: typeof e.priceDKK === "number" ? e.priceDKK === 0 : null,
        categories: /quiz/i.test(e.title) ? ["Quiz"] : /smagning/i.test(e.title) ? ["Wine tasting"] : [], indoor: true, url: e.ticketUrl ?? e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** A singles event of Forelsket i en fart (speed dating by age group, a mingle evening, a party), from its shop. Its place is only on its page, which the shop refuses to plain fetch: no venue. A price is per ticket. */
export function forelsketienfart(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `forelsketienfart:${e.id}`, source: "forelsketienfart", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? null,
        address: e.address ?? null, area: e.area ?? "cph", priceMin: num(e.priceDKK), free: typeof e.priceDKK === "number" ? e.priceDKK === 0 : null,
        audience: ["voksne"], categories: ["Dating"], indoor: true, url: e.ticketUrl ?? e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** A concert or a jam at Mojo Blues Bar, from its own calendar. It links to the event's page there, which is where a sold-out one says so. */
export function mojo(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `mojo:${e.id}`, source: "mojo", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? "Mojo Blues Bar",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        categories: ["Koncert"], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** One start of a guided tour at Nationalmuseet, from its own calendar, which states no price; what is on all day there (exhibitions, the daily family games) is no row. */
export function nationalmuseet(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `nationalmuseet:${e.id}`, source: "nationalmuseet", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Nationalmuseet",
        address: e.address ?? null, area: e.area ?? "cph", audience: (e.types ?? []).some((t: string) => /famili|børn/i.test(t)) ? ["børn"] : [], categories: e.types ?? [],
        indoor: true, url: e.url ?? null, extra: { ...describe(e.description), onSale: null },
      }),
    );
}

/** An event at RUST on Nørrebro, from the programme on its front page: a concert, the nightclub or a Latin night in its bar Conga; a concert it holds in another house is at that house. */
export function rust(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `rust:${e.id}`, source: "rust", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? "RUST", address: e.address ?? null,
        area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null, ageFrom: num(e.ageFrom),
        categories: [/natklub/i.test(e.category ?? "") ? "Natklub" : "Koncert"], indoor: true, url: e.ticketUrl ?? e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

const SMK_TOUR = /omvisning|rundvisning|familietur|et værk på \d+ minutter/i;
const SMK_KIDS = /familie(?:tur|omvisning|værksted|dag)|for (?:børn|familier)|børneværksted/i;

/** A showing at SMK, Statens Museum for Kunst, from the feed of its own calendar: a tour, the open workshop, an SMK Fridays evening. "Gratis med entrébillet" is not free, since the entrance is paid: the price text says it. */
export function smk(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const text = `${e.title} ${e.description ?? ""}`;
      return base({
        id: `smk:${e.id}`, source: "smk", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Statens Museum for Kunst",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: SMK_KIDS.test(text) ? ["børn"] : [], categories: SMK_TOUR.test(text) ? ["Omvisning"] : /værksted/i.test(e.title) ? ["Åbent værksted"] : [], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/** An event at Pylonen, the cultural free zone under Langebro, from its own events page: parties, concerts, markets, talks; the analysis tells which. */
export function pylonen(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `pylonen:${e.id}`, source: "pylonen", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Pylonen",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.price ?? null, priceMin: num(e.priceMinDKK), priceMax: num(e.priceMaxDKK), free: e.free ?? null,
        url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** A concert of Musikforeningen 5-øren, from its own calendar: indoors, in a hall it rents; the price as the site writes it ("Ståpladser 285,- DKK i forsalg"). */
export function femoeren(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const p = parsePrice(e.price);
      return base({
        id: `femoeren:${e.id}`, source: "femoeren", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? null, address: e.address ?? null,
        area: e.area ?? "cph", priceText: e.price ?? null, priceMin: p.min, priceMax: p.max, categories: ["Koncert"], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/**
 * An event at Børnenes Dyremark, the children's farm in Karens Minde park, from its own calendar: one row per day of an event that runs
 * for several days (the Christmas tree sale), mostly outdoors. The CLI already leaves out the waitlist sign-up evenings.
 */
export function dyremark(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const p = parsePrice(e.price);
      return base({
        id: `dyremark:${e.id}`, source: "dyremark", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Børnenes Dyremark",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.price ?? null, priceMin: p.min, priceMax: p.max, indoor: false, url: e.url ?? null,
        extra: { ...describe(e.description), ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/** A concert at VEGA: one row per hall and start; a moved concert is cancelled on its old date. */
export function vega(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `vega:${e.id}`, source: "vega", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? null, address: e.address ?? null,
        area: e.area ?? "cph", priceText: e.priceDKK != null ? `${e.priceDKK} kr.` : null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK),
        free: e.priceDKK === 0 ? true : null, audience: /(?<!\p{L})(?:for børn|børnekoncert)(?!\p{L})/iu.test(e.title) ? ["børn"] : [], categories: ["Koncert", ...(e.genres ?? [])],
        indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** An improv comedy show of ICC – Improv Comedy Copenhagen, from its own shows page; the page states no price. */
export function icc(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `icc:${e.id}`, source: "icc", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null,
        address: e.address ?? null, area: e.area ?? "cph", ageFrom: num(e.ageFrom), categories: ["Comedy", "Improv"], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/**
 * An event from Rört's "What's on" page (sauna, café and studio, Thoravej 35). A "Retreat & Festival" is held
 * away from Rört (in Sweden) though the page gives Rört's address, so it is left out. A course of several days
 * is one item on its first day, without an end time that belongs to another day.
 */
export function rort(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date && !/retreat/i.test(e.category ?? ""))
    .map((e: Raw) =>
      base({
        id: `rort:${e.id}`, source: "rort", title: e.title, date: e.date, time: hhmm(e.time), endTime: e.endDate === e.date ? hhmm(e.endTime) : null,
        venue: e.venue ?? null, address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null,
        priceMin: e.free === true ? 0 : num(e.priceDKK), priceMax: e.free === true ? 0 : num(e.priceDKK), free: e.free ?? null, audience: /^family$/i.test(e.category ?? "") ? ["børn", "familie"] : [],
        categories: [e.category].filter(Boolean), url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/**
 * An event from MigogKBH's calendar. One the calendar places only in a district ("København S", "Indre By") has
 * no house to put on the map and is left out; the other sources list most such events with their place.
 */
export function migogkbh(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date && typeof e.venue === "string" && e.venue.trim() !== "")
    .map((e: Raw) => {
      const price = num(e.priceDKK);
      const categories: string[] = (e.categories ?? []).filter((c: unknown) => typeof c === "string" && c);
      return base({
        id: `migogkbh:${e.id}`, source: "migogkbh", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue,
        address: null, area: e.area ?? "cph",
        // the site's price is its cheapest ticket ("Billet - Fra")
        priceText: price === null ? null : price === 0 ? "Gratis" : `Fra ${price} kr.`, priceMin: price, priceMax: price === 0 ? 0 : null,
        free: e.free === true ? true : null, audience: categories.some((c) => /^børn$/i.test(c)) ? ["børn"] : [], categories, url: e.url ?? null,
        extra: { ...describe(e.description), ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/** A market day from Loppemarkeder.dk: one row per day it is held; a Christmas market by the site's category, else a flea market. */
export function loppemarkeder(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `loppemarkeder:${e.id}`, source: "loppemarkeder", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime),
        // the site's place is often the address itself: "Blegdamsvej 132, 2100 Kbh Ø"
        venue: e.venue?.split(",")[0]?.trim() || null, address: e.address ?? e.venue ?? null, area: e.area ?? "cph", priceText: e.price ?? null,
        categories: [(e.categories ?? []).includes("Julemarked") ? "Julemarked" : "Loppemarked"], url: e.url ?? null,
        extra: { ...describe(e.description), home: e.website ?? null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** What a place's name ends with, when a text names one: "Rådhusplads", "Kongens Nytorv", "Kongens Have". */
const PLACE = /(?:have|park|kajen|bastion|slot|kirke|hallen|huset|centret|center|station|gården)$/iu;
/** "… på Frederiksberg Rådhusplads": the capitalised words after «på» that name a place, of a market whose page names none. */
export function placeInText(text: unknown): string | null {
  for (const m of cleanText(text, Infinity).matchAll(/(?<!\p{L})[Pp]å\s+(\p{Lu}[\p{L}.'-]*(?:\s+\p{Lu}[\p{L}.'-]*){0,3})/gu)) {
    // a sentence ends at a word's period, not an abbreviation's ("Torv." but "Kgs.")
    const words: string[] = [];
    for (const w of m[1]!.split(/\s+/)) {
      const end = /\p{L}{4,}\.$/u.test(w);
      words.push(end ? w.slice(0, -1) : w);
      if (end) break;
    }
    // the longest that ends like a place
    for (let n = words.length; n > 0; n--) {
      const name = words.slice(0, n).join(" ");
      if (STREET.test(name) || PLACE.test(name)) return name;
    }
  }
  return null;
}

/** A market row spans several open days: the item carries the asked day's hours, and no item when it is closed. */
export function visitorservice(raw: Raw, date: string): Item[] {
  return (raw?.markets ?? []).flatMap((e: Raw) => {
    const day = (e.days ?? []).find((d: Raw) => d.date === date);
    if (!day) return [];
    const p = parsePrice(e.price);
    const address = e.address ? (e.postcode ? `${e.address}, ${e.postcode}` : e.address) : null;
    return [
      base({
        id: `visitorservice:${e.id}`, source: "visitorservice", title: e.name, date, time: hhmm(day.time), endTime: hhmm(day.endTime),
        // a page with no place in its contact box often names it in its text: "julemarked på Frederiksberg Rådhusplads"
        venue: e.venue || e.address || placeInText(e.description), address, area: e.area ?? "cph", priceText: e.price ?? null, free: e.free ?? null,
        priceMin: e.free ? 0 : p.min, priceMax: e.free ? 0 : p.max, categories: ["Julemarked"], indoor: e.indoor ?? null, url: e.url ?? null, extra: { ...describe(e.description), home: e.home ?? null },
      }),
    ];
  });
}

/** `stage` is the place you go to (`venue` is the institution). The top price is there only with --details. */
export function kglteater(raw: Raw, date: string): Item[] {
  return (raw?.shows ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const free = e.free === true;
      const min = free ? 0 : num(e.priceMinDKK);
      const max = free ? 0 : num(e.priceMaxDKK);
      const priceText = free || min == null ? null : max != null ? `${min}–${max} kr.` : `fra ${min} kr.`;
      const onSale = e.availability == null ? null : e.availability !== "soldOut" && e.availability !== "cancelled";
      const cancelled = e.availability === "cancelled" ? { cancelled: true } : {};
      return base({
        // a cancelled performance and one put up in its place are two rows
        id: rowId("kglteater", e.date, hhmm(e.time), e.title, e.stage) + (e.availability === "cancelled" ? ":cancelled" : ""), source: "kglteater", kind: "show", title: e.title,
        date: e.date, time: hhmm(e.time), venue: e.stage ?? e.venue ?? null, address: e.venue ?? null, area: e.area ?? "cph",
        priceText, priceMin: min, priceMax: max, free, ageFrom: num(e.ageFrom), audience: e.forChildren ? ["børn"] : [],
        categories: [e.genre].filter(Boolean), indoor: true, url: e.bookingUrl ?? e.url ?? null,
        extra: { ...describe(e.description), premiere: !!e.premiere, onSale, ...cancelled },
      });
    });
}

/**
 * Whether Understory says an Absalon occurrence is sold out: the times of its experiences on its date, at its start
 * (or the date's only one, when none starts then and it is its post's only occurrence that date), all without a seat
 * left. Unknown (null) without such a time.
 */
export function absalonSoldOut(e: Raw, slots: Raw[] | undefined, alone = true): boolean | null {
  const ids: string[] = e.experienceIds ?? [];
  const day = (slots ?? []).filter((s: Raw) => ids.includes(s.experienceId) && s.date === e.date);
  const atStart = day.filter((s: Raw) => s.time === hhmm(e.time));
  const hit = atStart.length ? atStart : alone && day.length === 1 ? day : [];
  return hit.length ? hit.every((s: Raw) => s.soldOut === true) : null;
}

export function absalon(raw: Raw, date: string, slots?: Raw[]): Item[] {
  const events: Raw[] = (raw?.events ?? []).filter((e: Raw) => e.date === date);
  // a post's occurrences that date share its experiences
  const post = (e: Raw) => [...(e.experienceIds ?? [])].sort().join(",");
  const occurrences = new Map<string, number>();
  for (const e of events) occurrences.set(post(e), (occurrences.get(post(e)) ?? 0) + 1);
  return events
    .map((e: Raw) => {
      const cats: string[] = e.categories ?? [];
      const p = parsePrice(e.price);
      return base({
        id: rowId("absalon", e.date, hhmm(e.time), e.title), source: "absalon", title: e.title, date: e.date, time: hhmm(e.time),
        endTime: hhmm(e.endTime), venue: e.venue ?? null, address: e.address ?? null, priceText: e.price ?? null, free: e.free ?? null,
        priceMin: e.free ? 0 : p.min, priceMax: e.free ? 0 : p.max,
        audience: cats.some((c) => /børn/i.test(c)) ? ["børn", "familie"] : [], categories: cats,
        indoor: cats.some((c) => /ude-af-huset/i.test(c)) ? false : null, url: e.url ?? null,
        extra: { ...describe(e.description), ...(absalonSoldOut(e, slots, occurrences.get(post(e)) === 1) && { onSale: false }) },
      });
    });
}

/** A title that sells a subscription or a season pass, not one event: the map holds only what is free or paid per time. An "abonnementskoncert" also sells single tickets, so it stays. */
const SUBSCRIPTION = /(?:^|[^\p{L}])(?:(?:års|sæson)?abonnement|season (?:pass|ticket))(?!\p{L})|^(?:års|sæson)kort(?!\p{L})/iu;

/** The same row fetched twice (brugbyen's three audiences): one item, audiences joined. Subscriptions are left out. */
export function dedupe(items: Item[]): Item[] {
  const seen = new Map<string, Item>();
  const out: Item[] = [];
  for (const it of items) {
    if (SUBSCRIPTION.test(it.title)) continue;
    const k = it.id + "|" + it.date;
    const prev = seen.get(k);
    if (prev) {
      prev.audience = [...new Set([...prev.audience, ...it.audience])];
      continue;
    }
    seen.set(k, it);
    out.push(it);
  }
  return out;
}

/** Facebook pages' own events: no price, kind or text in the list, so those stay unknown. */
export function facebook(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `facebook:${e.id}`, source: "facebook", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? null, address: e.address ?? null,
        area: e.area ?? "cph", priceText: null, priceMin: null, priceMax: null, free: null, audience: [], categories: [], indoor: null, url: e.url ?? null,
        extra: { ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** A stand-up comedy show at Knock Knock Comedy Club on Strøget, from the programme on its own front page: open mics, Mandags Grin, Knock Knock Night, Late Night Comedy, some in English. The price has Wix's service fee in it; two prices are in the text only. */
export function knockknock(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const p = parsePrice(e.priceText);
      return base({
        id: `knockknock:${e.id}`, source: "knockknock", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Knock Knock Comedy Club",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK) ?? p.min, priceMax: num(e.priceDKK) ?? p.max, free: e.free ?? null,
        categories: ["Comedy"], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/** An event in Tivoli's own programme (/program/events): the fireworks, the illuminations on the lake, Santa's house, light installations; in the park, behind its paid entrance. One row a day, at its first start, the day's other starts in the text. */
export function tivoli(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const text = `${e.title} ${e.description ?? ""}`;
      return base({
        id: `tivoli:${e.id}`, source: "tivoli", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Tivoli",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: /julemand/i.test(e.title) ? ["børn"] : [],
        categories: /fyrværkeri/i.test(e.title) ? ["Fyrværkeri"] : /illumination|lysinstallation|lysspil|lysende|projektion/i.test(text) ? ["Lysshow"] : [],
        // Santa's house is a room; the rest is out in the park
        indoor: /(?<!\p{L})hus(?!\p{L})/iu.test(e.title), url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/** The days a weekly social is listed by Salsa Vida but hardly held: Christmas Eve and Day, New Year's Eve and Day. */
const SALSA_HOLIDAYS = /-(?:12-2[45]|12-31|01-01)$/;

/** A salsa or bachata social in Copenhagen or Frederiksberg, from Salsa Vida's guide: mostly a drop-in class, then the social. A weekly series is listed every week, also on a holiday, so the organiser's own page goes beside it, and its holidays are left out. */
export function salsavida(raw: Raw, date: string): Item[] {
  if (SALSA_HOLIDAYS.test(date)) return [];
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `salsavida:${e.id}`, source: "salsavida", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null,
        address: e.address ?? null, point: e.point ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK),
        free: e.free ?? null, audience: /(?<!\p{L})(?:kids|børn)(?!\p{L})/iu.test(e.title) ? ["børn"] : [], categories: [...(e.dances ?? []), ...(e.format ? [e.format] : [])],
        indoor: /(?<!\p{L})(?:outdoors?|open[- ]air|udendørs)(?!\p{L})/iu.test(`${e.title} ${e.description ?? ""}`) ? null : true, url: e.url ?? null,
        extra: { ...describe(e.description), home: e.organiserUrl ?? null, onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

const RUNDETAARN_KIDS = /for børn|i børnehøjde|børnefamilie|familie(?:dag|workshop|forestilling)/i;

/**
 * An event at Rundetaarn, the Round Tower, from its own "Det sker" pages: a concert, a talk, or an evening the observatory
 * on top is open (one row per evening). Indoors; "Inkluderet i entré" is not free, since the entrance is paid: the price text says it.
 */
export function rundetaarn(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `rundetaarn:${e.id}`, source: "rundetaarn", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Rundetaarn",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: RUNDETAARN_KIDS.test(`${e.title} ${e.description ?? ""}`) ? ["børn"] : [], categories: e.category ? [e.category] : [], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

const SJB_GUS = /gus(?:en)?(?!\p{L})|midnatsbad/iu;

/** A showing at Sjællandsgade Bad, the bath house an association runs on Nørrebro, from its ticket list on place2book: a saunagus (by its own word: Søndagsgus, Julegus, Metal-Gus), Midnatsbadet with gus all evening, the run club, croquis. The list gives no price and no text. A gus for women or for men is open to all of that group. */
export function sjaellandsgadebad(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const run = /run club|løb/i.test(e.title);
      return base({
        id: `sjaellandsgadebad:${e.id}`, source: "sjaellandsgadebad", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Sjællandsgade Bad",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: [],
        categories: SJB_GUS.test(e.title) ? ["Saunagus"] : run ? ["Løb"] : [], indoor: !run, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/**
 * A show at Centralhjørnet, the gay bar in Kattesundet, from its own calendar page: drag shows, revue songs and
 * sing-along afternoons on its small stage, Christmas evenings, the daily draw of its Christmas package calendar and a
 * lunch; indoors, no tickets (a table is booked by mail, a lunch in the bar).
 */
const CH_DRAG = /(?<!\p{L})drag/iu;
export function centralhjornet(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const text = `${e.title} ${e.description ?? ""}`;
      const age = /fyldt (\d{2}) år/i.exec(text)?.[1];
      return base({
        id: `centralhjornet:${e.id}`, source: "centralhjornet", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Centralhjørnet",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        ageFrom: age ? Number(age) : null, audience: [],
        categories: CH_DRAG.test(text) ? ["Dragshow"] : /revy/i.test(text) ? ["Revy"] : /pakkekalender|lodtrækning/i.test(text) ? ["Lodtrækning"] : /frokost/i.test(e.title) ? ["Frokost"] : [],
        indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/** An item in the calendar of Ungdomshuset, the user-run youth house on Dortheavej 61 in Nordvest: a punk or hardcore concert, a talk, a folk kitchen, a festival day, a demonstration that starts elsewhere. The house's own event type is the category; the weekly meetings and training are not in the calendar. */
export function ungdomshuset(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      // two prices ("70 / 200 kr (valgfri)") give no priceDKK: the text has both
      const p = typeof e.priceDKK === "number" ? { min: e.priceDKK, max: e.priceDKK } : parsePrice(e.priceText);
      return base({
        id: `ungdomshuset:${e.id}`, source: "ungdomshuset", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Ungdomshuset",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: p.min, priceMax: p.max, free: e.free ?? null,
        audience: /børn|famil/i.test(e.category ?? "") ? ["børn"] : [], categories: e.category ? [/^koncert/i.test(e.category) ? "Koncert" : e.category] : [],
        indoor: e.venue === "Ungdomshuset" ? true : null, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

const STENGADE_CONCERT = /^(?:concert|ekstra koncert|release party|showcase|live debut|reunion|jubilæum|battle of the bands|vinterjazz festival|first .*)$/i;
const STENGADE_PARTY = /^(?:club|dj'?s|christmas party|j-day)$/i;

/** An event at Spillestedet Stengade on Nørrebro, from the programme on its own front page: a concert, or a party or the free NATFEST DJ night in its bar. The venue's categories tell which; it states no prices, only "Free Entry" or a ticket link. */
export function stengade(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const cats: string[] = e.categories ?? [];
      const concert = cats.some((c) => STENGADE_CONCERT.test(c));
      const party = cats.some((c) => STENGADE_PARTY.test(c)) || /^(?:natfest\b|dj\b)/i.test(e.title);
      return base({
        id: `stengade:${e.id}`, source: "stengade", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Spillestedet Stengade",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        categories: concert ? ["Koncert"] : party ? ["Natklub"] : [], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

const BRUS_BEER = /(?<!\p{L})(?:beer|øl\p{L}*|\p{L}*porter|lager|hops?|brew\p{L}*|street party)(?!\p{L})/iu;

/**
 * An event at Tapperiet BRUS, To Øl's brewpub at Guldbergsgade 29F on Nørrebro, from its own events calendar: DJ nights on
 * Fridays and Saturdays (22-02, one row on the evening), beer days such as Baltic Porter Day, beer releases and the street
 * party outdoors. The CLI already leaves out closing notices, the weeks-long Christmas menu and members-only sessions.
 */
export function tapperietbrus(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const text = `${e.title} ${e.description ?? ""}`;
      return base({
        id: `tapperietbrus:${e.id}`, source: "tapperietbrus", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Tapperiet BRUS",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: ["voksne"], categories: /dj lineup/i.test(e.category ?? "") ? ["DJ"] : /quiz|bingo/i.test(`${e.category ?? ""} ${e.title}`) ? ["Quiz"] : BRUS_BEER.test(text) ? ["Øl"] : [], indoor: !/street party|gadefest/i.test(e.title),
        url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/** An event at dialekt Beer Bar on Vesterbro, from its own events page: the Dialekt Quiz League, a music bingo, Mød bryggeren (a brewery takes over the taps). A price only when the event's text gives one; the quiz is free to take part in. */
export function dialektbar(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `dialektbar:${e.id}`, source: "dialektbar", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Dialekt Beer Bar",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        categories: /quiz/i.test(e.title) ? ["Quiz"] : /bingo/i.test(e.title) ? ["Bingo"] : /mød bryggeren|tap takeover/i.test(e.title) ? ["Tap takeover"] : [], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** A named night at Café Bopa, the bistro bar on Bopa Plads (Østerbro), from its own events page: a DJ the café names with the genres, a band, or an evening of its own such as New Year's Eve. A night that ends after midnight stays on the date it begins. */
export function cafebopa(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const time = hhmm(e.time);
      return base({
        id: `cafebopa:${e.id}`, source: "cafebopa", title: e.title, date: e.date, time, endTime: hhmm(e.endTime), venue: e.venue ?? "Café Bopa",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: time && time >= "21:00" ? ["voksne"] : [],
        categories: /(?<!\p{L})dj(?!\p{L})/iu.test(e.title) ? ["DJ"] : /nytår/i.test(e.title) ? ["Nytår"] : /(?<!\p{L})(?:live|koncert|band|trio|kvartet|orkester|orchestra)(?!\p{L})/iu.test(`${e.title} ${e.description ?? ""}`) ? ["Koncert"] : [],
        indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/** An event at Kayak Bar, the harbour bar under Knippelsbro, from its own events list: concerts, DJ nights, music bingo, board games, Lucia i Kayak on the canals. An event with no price says nothing about it: free stays null. */
export function kayakbar(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const t = e.title ?? "";
      const category = /koncert|jazzfestival/i.test(t) ? "Koncert" : /\bdj\b|disco/i.test(t) ? "DJ" : /bingo/i.test(t) ? "Bingo" : /brætspil/i.test(t) ? "Brætspil" : /lucia/i.test(t) ? "Lucia" : null;
      return base({
        id: `kayakbar:${e.id}`, source: "kayakbar", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Kayak Bar",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        // Lucia i Kayak is on the canals; DJ nights can be on the quay in summer
        categories: category ? [category] : [], indoor: category === "Lucia" ? false : category === "DJ" || !category ? null : true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/** An event at Taphouse, the beer bar with 61 taps on Lavendelstræde by the City Hall Square, from its own events page (its Facebook events): the monthly pub quiz, the monthly blind beer tasting, now and then a release or a tap takeover. */
export function taphouse(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `taphouse:${e.id}`, source: "taphouse", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Taphouse",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null, audience: [],
        categories: /quiz/i.test(e.title) ? ["Quiz"] : /smagning|tasting/i.test(e.title) ? ["Ølsmagning"] : /takeover/i.test(e.title) ? ["Tap takeover"] : [], indoor: true,
        url: e.ticketUrl ?? e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

const DORTHEA_KINDS: [RegExp, string][] = [
  [/quiz/i, "Quiz"], [/banko|bingo/i, "Banko"], [/speed\s?dating/i, "Dating"], [/bogklub/i, "Bogklub"], [/broderi|strik|hækl/i, "Håndarbejde"], [/jul på torvet|julemarked/i, "Julemarked"],
];
/**
 * An event at Dorthea's Bar, the neighbourhood bar on Utterslev Torv in Nordvest, from its own ticket shop on pretix:
 * quizzes, banko, speed dating, the book club with Møllegades Boghandel, crafts nights, and stalls on the square in
 * December. A price is the ticket's (a quiz ticket is often the team's); several prices are a range in the text.
 */
export function dortheasbar(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const p = parsePrice(e.priceText);
      return base({
        id: `dortheasbar:${e.id}`, source: "dortheasbar", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Dorthea's Bar",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK) ?? p.min, priceMax: num(e.priceDKK) ?? p.max, free: e.free ?? null,
        audience: /speed\s?dating/i.test(e.title) ? ["voksne"] : [], categories: DORTHEA_KINDS.filter(([re]) => re.test(e.title)).map(([, c]) => c),
        indoor: !/på torvet/i.test(e.title), url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/** A ticketed event at Restaurant Kareten on Amager or its cellar bar Kellervenner, from the restaurant's own calendar: a stand-up night, a bingo night, a dinner with a programme (Burns Night, Christmas Eve, New Year's Eve). The price is only there when the event's text states it; the event's page links to the shop. */
export function kareten(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `kareten:${e.id}`, source: "kareten", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Restaurant Kareten",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: /dildo|\b18\s*\+|kun for voksne/i.test(`${e.title} ${e.description ?? ""}`) ? ["voksne"] : [],
        categories: e.category && !/^andet$/i.test(e.category) ? [e.category] : [], indoor: true, url: e.url ?? e.ticketUrl ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** The house's own categories, in the map's words; one it adds later keeps its own word. */
const NORDHUS_CATEGORY: Record<string, string> = { koncert: "Koncert", talk: "Foredrag", kreativ: "Workshop", workshop: "Workshop", "mad & drikke": "Mad og drikke", quiz: "Quiz", "dj & dans": "Dans" };
const NORDHUS_WALK = /^gå(?!\p{L})|gåtur/iu;

/** An event at Nordhus, the culture house with a bar and long-table dinners in Nordhavn, from its own events list: a concert, a talk, folk dance, a workshop, a theme dinner or a walk from the house. The dinner beside an evening is not its price. */
export function nordhus(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      // a talk or a concert whose text speaks of a gåtur is no walk
      const walk = NORDHUS_WALK.test(e.title) || (!e.categories?.length && NORDHUS_WALK.test(e.description ?? ""));
      const categories = (e.categories ?? []).map((c: string) => {
        const word = c.trim().toLowerCase();
        if (word === "musik & fællesskab") return /dans/i.test(e.title) ? "Dans" : "Musik";
        return NORDHUS_CATEGORY[word] ?? word.charAt(0).toUpperCase() + word.slice(1);
      });
      return base({
        id: `nordhus:${e.id}`, source: "nordhus", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Nordhus",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        categories: categories.length ? categories : walk ? ["Gåtur"] : [], indoor: !walk, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/**
 * A session with a single ticket at Butchers Heat (Margretheholm Havn), Sidste Mole (Sydhavn), Hitaya Sauna
 * (Sluseholmen), Innercise (Sydhavn and Vanløse), Sauna Yard or Sauna Club Sydhavn, from the studios' schedules in the YOGO booking system: mostly a saunagus led by a gus master, now and
 * then an open sauna, a banya or another event at the studio (a yoga class, a flea market); indoors, with dips in the
 * harbour between the sauna rounds. The price is the single ticket's.
 */
const YOGO_GUS = /gus(?:en)?(?!\p{L})/iu;
const YOGO_SAUNA = /sauna|banya|sweat/iu;
/** Sauna Club Sydhavn names its gus by the mood only ("Relax", "Deep"): say what it is. */
const yogoTitle = (e: Raw): string => (e.venue === "Sauna Club Sydhavn" && !YOGO_GUS.test(e.title) ? `Saunagus: ${e.title}` : e.title);
export function yogo(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    // "Åben sauna" is sauna time, not an event: no other sauna's plain slots are on the map either
    .filter((e: Raw) => e.date === date && !/^åben sauna/i.test(e.title))
    .map((e: Raw) =>
      base({
        id: `yogo:${e.id}`, source: "yogo", title: yogoTitle(e), date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null,
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: [], categories: YOGO_GUS.test(yogoTitle(e)) ? ["Saunagus"] : YOGO_SAUNA.test(e.title) ? ["Sauna"] : [], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/**
 * A public saunagus at Inipi on Amager Strand (Havkajakvej 8), from its own booking page: a single ticket for an hour in
 * its sweat lodges. Private and company events are left out by the CLI.
 */
export function inipi(raw: Raw, date: string): Item[] {
  const day: Raw[] = (raw?.events ?? []).filter((e: Raw) => e.date === date);
  // often two at the same start: the map shows them as one event, sold out only when both are
  const soldOut = (e: Raw) => day.every((o) => o.time !== e.time || o.title !== e.title || o.soldOut);
  return day.map((e: Raw) =>
    base({
      id: `inipi:${e.id}`, source: "inipi", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null,
      address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
      audience: [], categories: ["Saunagus"], indoor: true, url: e.url ?? null,
      extra: { ...describe(e.description), onSale: soldOut(e) ? false : null },
    }),
  );
}

/**
 * A Gus-gus-gus session in Frederiksberg Kurbad at Frederiksberg Svømmehal, from Frederiksberg Badene's own booking list on
 * Halbooking: 65 minutes in the spa bath with three saunagus, a single ticket bought online. From 16 years, as the baths'
 * page about it says. The CLI already leaves out sessions only for members.
 */
export function frederiksbergbadene(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const gus = /gus(?!\p{L})/iu.test(e.title);
      return base({
        id: `frederiksbergbadene:${e.id}`, source: "frederiksbergbadene", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Frederiksberg Svømmehal",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        ageFrom: gus ? 16 : null, audience: [], categories: gus ? ["Saunagus"] : [], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/** A saunagus at DGI Byen, in Saunahuset of Vandkulturhuset by the Central Station, from its booking list on Halbooking: the regular 40, 60 and 80 minute classes and the themed saunagus events (the New Year saunagus). The price is the drop-in one and includes entry to Vandkulturhuset; no membership is needed (members pay 50 kr. less), and a class only for members is left out in the CLI. DGI Byen sets the age limit at 16. */
export function dgibyen(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `dgibyen:${e.id}`, source: "dgibyen", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "DGI Byen",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        ageFrom: 16, audience: [], categories: /gus/i.test(e.title) ? ["Saunagus"] : [], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/**
 * A saunagus that guests can book at Københavns Badeklub's floating sauna at Fisketorvet, from the club's own activity
 * list ("Guest gus"): led by a gusmaster, 130 kr. a person, at least 18 years old as the club's text says. The members'
 * gus and the two-hour guest sauna slots are left out in the CLI.
 */
export function kbhbadeklub(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `kbhbadeklub:${e.id}`, source: "kbhbadeklub", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Københavns Badeklub",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null, ageFrom: 18,
        audience: [], categories: ["Saunagus"], indoor: true, url: e.url ?? null,
        // the list never says which of the club's two saunas; the public one is at Fisketorvet. That guests may come is said, or the analysis takes a club's gus for members only
        extra: { ...describe(e.description ?? "Saunagus for gæster: alle over 18 kan købe billet, også uden medlemskab. Klubben har saunaer ved Fisketorvet og Islands Brygge og skriver ikke hvilken: se stedet, når du booker."), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/**
 * A session with Sauna Svala, the mobile sauna at Sluseholmen, from its booking pages on Understory: guided saunagus of several kinds
 * and now and then a course for gus masters. "Fra 200 kr." is the cheapest ticket, so the highest price is not known.
 */
export function saunasvala(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `saunasvala:${e.id}`, source: "saunasvala", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Sauna Svala",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: /^fra\b/i.test(e.priceText ?? "") ? null : num(e.priceDKK), free: e.free ?? null,
        audience: [], categories: /kursus/i.test(e.title) ? ["Kursus"] : ["Saunagus"], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

const LUMA_RUN = /(?<!\p{L})(?:run club|runners|social run|løbeklub|nytårsløb|løb)(?!\p{L})/iu;

/** An event on Luma in Copenhagen or Frederiksberg, from Luma's Copenhagen page and the calendars of Kani bakery, Dear World and Zoku Copenhagen: a free social run, a quiz or bar night, a meetup, a talk, a party. Luma gives the place's point and its own categories; one registers on the event's Luma page. */
export function luma(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const own: string[] = (e.categories ?? []).filter((c: string) => c !== "Running");
      const run = (e.categories ?? []).includes("Running") || LUMA_RUN.test(e.title);
      return base({
        id: `luma:${e.id}`, source: "luma", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null,
        address: e.address ?? null, point: e.point ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK),
        // "79-800 kr.", "Fra 50 kr. (betal hvad du vil)", "Gratis eller op til 300 kr.": the lowest price is not the highest
        priceMax: /\d\s*-\s*\d|^Fra |op til/.test(e.priceText ?? "") ? null : num(e.priceDKK), free: e.free ?? null,
        categories: [...(run ? ["Løb"] : []), ...(/quiz/i.test(e.title) ? ["Quiz"] : []), ...own], indoor: run ? false : null, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/** An event of Bodenhoffs Bageri, from the season's calendar on its own events page: a social run from one of its shops, a saunagus at SaunaYard, a baking course, a Krummeklub event for children, the knitting club. A price is per person, paid per time. */
export function bodenhoffs(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const kind = `${e.category ?? ""} ${e.title}`;
      const run = !/saunagus/i.test(kind) && /(?<!for)løb/i.test(kind);
      return base({
        id: `bodenhoffs:${e.id}`, source: "bodenhoffs", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Bodenhoff",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: /krummeklub/i.test(kind) ? ["børn"] : [],
        categories: /saunagus/i.test(kind) ? ["Saunagus"] : run ? ["Løb"] : /kursus|krummeklub/i.test(kind) ? ["Kursus"] : /strikkeklub/i.test(kind) ? ["Strikkeklub"] : [],
        indoor: !run, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

const AMAGERRECORDS_MUSIC = /koncert|musik|jazz|sang|band|trio|kvartet|kvintet|duo|groove/i;

/** An event at Amager Records, the second-hand record shop with a café and bar on Amagerbrogade, from its ticket list on place2book: a small concert in the shop, often jazz, by its title and the act's own text. The price is the ticket's before place2book's fee, which the price text names. */
export function amagerrecords(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `amagerrecords:${e.id}`, source: "amagerrecords", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Amager Records",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: [], categories: AMAGERRECORDS_MUSIC.test(`${e.title} ${e.description ?? ""}`) ? ["Koncert"] : [], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** Words in a title at Caféen? and the category they give, in the café's own words. */
const CAFEEN_CATEGORIES: [RegExp, string][] = [
  [/quiz/i, "Quiz"],
  [/bingo/i, "Bingo"],
  [/livemusik|live music|koncert|concert/i, "Koncert"],
  [/festival/i, "Festival"],
  [/frebar|fredagsbar/i, "Fredagsbar"],
  [/board game|brætspil|meeple|game night|spilaften/i, "Brætspil"],
  [/fest(?!ival)|party/i, "Fest"],
];

/** An event at Caféen?, the student-run café-bar at Universitetsparken 15C on Nørre Campus, open to all, from the Facebook events its own site mirrors: the Wednesday pub quiz, bingo, concerts, parties, Friday bars, game nights and the festival on the campus lawn. Facebook gives no price: free only when the text says free entry. */
export function cafeen(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `cafeen:${e.id}`, source: "cafeen", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Caféen?",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: [], categories: CAFEEN_CATEGORIES.filter(([re]) => re.test(e.title)).map(([, c]) => c), indoor: /festival/i.test(e.title) ? null : true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** Instagram accounts of venues whose own programme is a source: Polomaps' reading of their posts would only add a second row with a worse start. */
const POLOMAPS_OWN_SOURCE = new Set(["absaloncph", "vegacph", "kglteater", "taphousecph"]);

/** An event Polomaps picks in Copenhagen from a venue's Instagram post: `url` is that post (or the account), never polomaps.com. No price; the point is the venue's, from Polomaps' guide. */
export function polomaps(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date && !POLOMAPS_OWN_SOURCE.has(e.account))
    .map((e: Raw) =>
      base({
        id: `polomaps:${e.id}`, source: "polomaps", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? null, address: null, point: e.point ?? null, area: e.area ?? "cph",
        // Polomaps' "other" and "special" say nothing
        categories: (e.categories ?? []).filter((c: string) => c !== "other" && c !== "special"), url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

const MATO_INDOOR = new Set(["Film", "Performing Arts", "Comedy", "Talks", "Workshops"]);

/** An event MATO (ma.to) collects in Copenhagen from a venue's or organiser's Instagram post: `url` is that post (or the account), never ma.to. Categories are MATO's own words. */
export function mato(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const categories: string[] = e.categories ?? [];
      return base({
        id: `mato:${e.id}`, source: "mato", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null, address: e.address ?? null,
        area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: categories.includes("Kids") ? ["børn"] : [], categories, indoor: categories.some((c) => MATO_INDOOR.has(c)) ? true : null, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/** An event at Kellervenner, the cellar bar on Amagerbro, from its own calendar: live music, comedy, DJ nights, bingo, jam nights, as the bar's own categories say. */
export function kellervenner(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const p = parsePrice(e.priceText);
      return base({
        id: `kellervenner:${e.id}`, source: "kellervenner", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Kellervenner",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK) ?? p.min, priceMax: num(e.priceDKK) ?? p.max, free: e.free ?? null,
        categories: e.categories ?? [], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/** A pub quiz of Quiz For Liv in a Copenhagen bar (Pub & Sport, ØB-Ølbar), from the organiser's own list. "200 kr. pr. holdbillet" is a whole team's ticket, so it gives no amount: the price text says it. */
export function quizforliv(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `quizforliv:${e.id}`, source: "quizforliv", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null,
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: [], categories: ["Quiz"], indoor: true, url: e.ticketUrl ?? e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** An event at Kappa Bar CPH, the gaming bar in Rådhusstræde, from its own events page: mostly the weekly themed quiz, now and then a tournament. The page states no price. */
export function kappabar(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `kappabar:${e.id}`, source: "kappabar", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Kappa Bar CPH",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        categories: /quiz/i.test(e.title) ? ["Quiz"] : /turnering|tournament/i.test(`${e.title} ${e.description ?? ""}`) ? ["Gaming"] : [], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** An event at The Globe, the Irish pub in Nørregade, from its own events page: a pub quiz, live music, a party. The CLI already leaves out the matches on its screens. */
export function theglobe(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `theglobe:${e.id}`, source: "theglobe", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "The Globe Irish Pub",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        categories: /quiz/i.test(e.title) ? ["Quiz"] : e.category === "Live Music" ? ["Koncert"] : [], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

const DAC_TOUR = /omvisning|rundvisning|guided (?:gallery |city )?tour|guidet tur/i;

/** A showing at DAC, Dansk Arkitektur Center, from its own calendar: a tour, an AfterDAC or MorgenDAC evening or morning, the family workshop. "Gratis (når entréen er betalt)" is not free, since the entrance is paid: the price text says it. A city walk or a debate in another house is at that place. */
export function dac(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `dac:${e.id}`, source: "dac", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Dansk Arkitektur Center",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: e.category === "Børn og familie" ? ["børn"] : [],
        categories: DAC_TOUR.test(`${e.category ?? ""} ${e.title}`) ? ["Omvisning"] : /værksted/i.test(e.title) ? ["Åbent værksted"] : e.category === "MorgenDAC" || /(?<!\p{L})talk(?!\p{L})/iu.test(e.title) ? ["Talk"] : [],
        indoor: e.venue === "Dansk Arkitektur Center" ? true : null, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** A showing at Designmuseum Danmark, from its own calendar: a Sunday tour, a talk, a workshop, a family day. A "gratis omvisning" is not free, since the entrance is paid: the price text says it. */
export function designmuseum(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const words = `${e.title} ${(e.tags ?? []).join(" ")}`;
      return base({
        id: `designmuseum:${e.id}`, source: "designmuseum", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Designmuseum Danmark",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: /for-born|for-children|familie(?:værksted|omvisning|dag)/i.test(words) ? ["børn"] : [],
        categories: /omvisning|guided.tour/i.test(words) ? ["Omvisning"] : /værksted|workshop/i.test(words) ? ["Værksted"] : /(?<!\p{L})talk|foredrag|morgenformat/iu.test(words) ? ["Foredrag"] : [],
        // the garden, or the garden when the weather allows it
        indoor: /^(?:i )?museumshaven$/i.test(e.room ?? "") ? false : /museumshaven/i.test(e.room ?? "") ? null : true,
        url: e.url ?? null, extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

const NORDATLANTENS_KINDS: [RegExp, string][] = [
  [/koncert/i, "Koncert"], [/workshop/i, "Workshop"], [/film(?!instruktør)/i, "Film"], [/teater|monolog|forestilling/i, "Teater"],
  [/nordord|foredrag|samtale|forfatter|artist talk|oplæsning|oplæg/i, "Foredrag"],
];

/** A showing at Nordatlantens Brygge, the house of Iceland, Greenland and the Faroe Islands, from its own calendar: an author evening in its salon NordOrd, a concert, a talk, a workshop, or a day of a festival (then mostly without a time). The kinds are read from the title and the teaser, the text's first line: the rest tells of books and people. Of "60 / 80 kr" the lower is the members' price; the row's price is the other. */
export function nordatlantens(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const lead = `${e.title} ${(e.description ?? "").split("\n")[0]}`;
      const venue = e.venue ?? "Nordatlantens Brygge";
      return base({
        id: `nordatlantens:${e.id}`, source: "nordatlantens", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue,
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: /for børn|børnefamilie/i.test(lead) ? ["børn"] : [],
        categories: [...(/festival/i.test(e.category ?? "") ? ["Festival"] : []), ...NORDATLANTENS_KINDS.filter(([word]) => word.test(lead)).map(([, kind]) => kind)],
        // the light on the front of the house is seen from the quay
        indoor: /gavl|facade/i.test(lead) ? false : venue === "Nordatlantens Brygge" ? true : null, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

/** What an event at Vartov is, by its title: the first that fits. By its text the last, since a talk's text often names singing too. */
const VARTOV_KINDS: [string, RegExp][] = [
  ["Folkedans", /folkedans/i],
  ["Koncert", /koncert/i],
  ["Fællessang", /(?:fælles|fyraftens|maraton|morgen|sommer|jule)sang|sangaften|højskolehits|(?<!\p{L})kor(?!\p{L})/iu],
  ["Debat", /samtalesalon|debat(?!\p{L})|paneldebat/iu],
  ["Foredrag", /foredrag|forelæsning|(?<!\p{L})oplæg|introduktion til/iu],
];

/**
 * An event at Vartov, Grundtvigsk Forum's house by Rådhuspladsen, from its own calendar: talks, salons, singing evenings, folk dance.
 * The CLI already leaves out members' meetings and lecture series sold as one ticket. A price is that of one who is no member.
 */
export function vartov(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const text = e.description ?? "";
      const kind = VARTOV_KINDS.find(([, re]) => re.test(e.title)) ?? VARTOV_KINDS.findLast(([, re]) => re.test(text));
      return base({
        id: `vartov:${e.id}`, source: "vartov", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Vartov",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        categories: kind ? [kind[0]] : [], indoor: /åben himmel|udendørs/i.test(text) ? null : true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}

const SWING_KIND: Record<string, string> = { dance: "Social dans", music: "Koncert", workshop: "Danseworkshop" };

/** A swing event in Copenhagen or Frederiksberg, from SwingShoes' calendar of every organiser: a social dance or a party, a concert or a jam, or a single workshop. The CLI leaves out what needs a membership. */
export function swingshoes(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `swingshoes:${e.id}`, source: "swingshoes", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null,
        address: e.address ?? null, point: e.point ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK),
        priceMax: /^(?:from|fra)(?!\p{L})/iu.test(e.priceText ?? "") ? null : num(e.priceDKK), free: e.free ?? null,
        categories: [SWING_KIND[e.kind], ...(e.genres ?? [])].filter(Boolean) as string[],
        indoor: /(?<!\p{L})(?:outdoors?|open[- ]air|udendørs)(?!\p{L})/iu.test(`${e.title} ${e.description ?? ""}`) ? null : true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** A milonga or a practica in Copenhagen or Frederiksberg, from tango.dk's calendar: an evening's hours and place. The calendar's page gives no price: it stands behind the link. */
export function tangodk(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `tangodk:${e.id}`, source: "tangodk", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null, address: e.address ?? null,
        area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        categories: ["Tango", e.kind === "practica" ? "Practica" : "Milonga"], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** An evening at Empire Bio that is a talk, a concert or a record played in the dark, by the cinema's own line above the title; anything else is a film. */
const EMPIRE_KIND = (category: string, title: string): string =>
  /pitchblack playback|albumpremiere/i.test(`${category} ${title}`) ? "Albumlytning"
  : /premiere|visning|film|movie|bio(?!g)/i.test(category) ? "Film"
  : /talk|bogklub|podcast|foredrag/i.test(category) ? "Foredrag"
  : /koncert/i.test(category) ? "Koncert" : "Film";

/** A special event at the cinema Empire Bio on Nørrebro, from its own events page: a preview, a film club, a talk. `category` is the page's line above the title, which says what the evening is, so it leads the description. A babybio is a film for the parent, not for children. The page names no price. */
export function empirebio(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `empirebio:${e.id}`, source: "empirebio", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? "Empire Bio",
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        audience: /børn|famil/i.test(e.category ?? "") ? ["børn"] : [], categories: [EMPIRE_KIND(e.category ?? "", e.title)], indoor: true, url: e.ticketUrl ?? e.url ?? null,
        extra: { ...describe(e.category ? `${e.category}:` : null, e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

/** A home match of København Håndbold or Ajax København, from the league's own programme: the CLI has already left out the ones moved out of town. The price is not given; the club's ticket shop is the link when it has one. */
export function tophaandbold(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) =>
      base({
        id: `tophaandbold:${e.id}`, source: "tophaandbold", title: e.title, date: e.date, time: hhmm(e.time), endTime: hhmm(e.endTime), venue: e.venue ?? null,
        address: e.address ?? null, area: e.area ?? "cph", priceText: e.priceText ?? null, priceMin: num(e.priceDKK), priceMax: num(e.priceDKK), free: e.free ?? null,
        categories: ["Håndbold"], indoor: true, url: e.ticketUrl ?? e.url ?? null,
        extra: { ...describe(e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      }),
    );
}

const KBHALLEN_SPORT = /(?<!\p{L})(?:mma|darts?|boksning|kickboks(?:ning|ing)|kampsport|håndbold|basket(?:ball)?|badminton|e-?sport)(?!\p{L})/iu;
const KBHALLEN_CONCERT = /(?<!\p{L})(?:\p{L}*koncert(?:en|er|erne)?|concert)(?!\p{L})/iu;

/** An event at K.B. Hallen on Frederiksberg, from its own calendar, which names no kind and no price: sport by the words of its title and the line under it (a band's text may name a sport), concerts by those of its text too; a show or a comedian is left to the analysis. */
export function kbhallen(raw: Raw, date: string): Item[] {
  return (raw?.events ?? [])
    .filter((e: Raw) => e.date === date)
    .map((e: Raw) => {
      const name = `${e.title} ${e.subtitle ?? ""}`;
      return base({
        id: `kbhallen:${e.id}`, source: "kbhallen", title: e.title, date: e.date, time: hhmm(e.time), venue: e.venue ?? "K.B. Hallen", address: e.address ?? null,
        area: e.area ?? "cph", categories: KBHALLEN_SPORT.test(name) ? ["Sport"] : KBHALLEN_CONCERT.test(`${name} ${e.description ?? ""}`) ? ["Koncert"] : [], indoor: true, url: e.url ?? null,
        extra: { ...describe(e.subtitle, e.description), onSale: e.soldOut ? false : null, ...(e.cancelled ? { cancelled: true } : {}) },
      });
    });
}
