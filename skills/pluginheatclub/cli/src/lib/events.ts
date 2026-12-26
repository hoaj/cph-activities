// Pure helpers that turn Plugin Heat Club's sessions into the command's rows.

type Text = string | null | undefined;
export type Class = {
  id: string;
  name: string;
  start_date: string;
  start_time: string;
  is_cancelled?: boolean | null;
  is_free_class?: boolean | null;
  is_remaining_spot_count_public?: boolean | null;
  available_spot_count?: number | null;
  class_tags: { id: string }[];
  class_type: { duration?: number | null; description?: Text; is_live_stream?: boolean | null };
  location: { id: string; name: string; address_line_one?: Text; postal_code?: Text; latitude?: Text; longitude?: Text };
};
export type BuyPage = {
  buy_page_sections: { product_listings: { product_type: string; price_incl_tax?: number | null; tags?: number[] | null; product_display_attributes?: { name: string; value?: Text }[] | null }[] }[];
};

export type Row = {
  id: string;
  title: string;
  date: string;
  time: string;
  endTime: string | null;
  venue: string;
  address: string | null;
  point: { lat: number; lng: number } | null;
  area: "kbh";
  priceDKK: number | null;
  free: boolean | null;
  priceText: string | null;
  soldOut: true | null;
  cancelled: boolean;
  url: string;
  ticketUrl: string;
  description: string | null;
};

export function isRealDate(s: string): boolean {
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** Text on one line, without emoji; null when empty. */
export const plain = (s: Text): string | null => (s ?? "").replace(/[\p{So}\p{Sk}\u200d\ufe0f]/gu, " ").replace(/\s+/g, " ").trim() || null;

/** The session's page in the booking system, where one signs in and books. */
export const bookingUrl = (id: string) => `https://pluginheatclub.marianaiframes.com/iframe/classes/${id}/reserve`;

/** "🧘‍♂️Deep Session - 1 Hotel" at "1 Hotel CPH" is "Deep Session": the place is the row's venue. */
export function titleOf(name: string, location: string): string | null {
  const title = plain(name);
  const at = title?.lastIndexOf(" - ") ?? -1;
  return title && at > 0 && fold(location).startsWith(fold(title.slice(at + 3))) ? title.slice(0, at) : title;
}

function endOf(time: string, minutes: number | null | undefined): string | null {
  if (!minutes || minutes <= 0) return null;
  const end = Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + minutes;
  return `${String(Math.floor(end / 60) % 24).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}

/** The single ticket for a session with these tags: one credit, no intro offer; the cheapest, tax included. */
export function ticketPrice(page: BuyPage, tags: readonly string[]): number | null {
  const prices = page.buy_page_sections
    .flatMap((s) => s.product_listings)
    .filter((p) => {
      const is = (name: string, value: string) => p.product_display_attributes?.some((a) => a.name === name && a.value === value);
      return p.product_type === "credits" && is("Credit Quantity", "1") && !is("Intro Offer", "True") && p.tags?.some((t) => tags.includes(String(t)));
    })
    .flatMap((p) => (p.price_incl_tax ? [p.price_incl_tax] : []));
  return prices.length ? Math.min(...prices) : null;
}

/** One session as a row; null for a livestream, "unreadable" for one without a name, a real date or a start. */
export function toRow(c: Class, page: BuyPage | undefined): Row | null | "unreadable" {
  if (c.class_type.is_live_stream) return null;
  const title = titleOf(c.name, c.location.name);
  const time = /^((?:[01]\d|2[0-3]):[0-5]\d)(?::\d\d)?$/.exec(c.start_time)?.[1];
  if (!title || !time || !isRealDate(c.start_date)) return "unreadable";
  const free = c.is_free_class === true;
  const price = free ? 0 : page ? ticketPrice(page, c.class_tags.map((t) => t.id)) : null;
  const lat = Number(c.location.latitude || NaN);
  const lng = Number(c.location.longitude || NaN);
  return {
    id: c.id,
    title,
    date: c.start_date,
    time,
    endTime: endOf(time, c.class_type.duration),
    venue: `Plugin Heat Club ${c.location.name.trim()}`,
    address: c.location.address_line_one ? `${c.location.address_line_one}, ${c.location.postal_code ?? ""} København`.replace(/\s+/g, " ") : null,
    point: Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null,
    area: "kbh",
    priceDKK: price,
    free: price === null ? null : free,
    priceText: price === null ? null : free ? "Gratis" : `${price} kr.`,
    soldOut: c.is_remaining_spot_count_public !== false && c.available_spot_count === 0 ? true : null,
    cancelled: c.is_cancelled === true,
    url: bookingUrl(c.id),
    ticketUrl: bookingUrl(c.id),
    description: plain(c.class_type.description),
  };
}

export type Selection = { query?: string; includeCancelled: boolean; limit: number; lastPage: boolean };

export function selectEvents(classes: readonly Class[], pages: ReadonlyMap<string, BuyPage>, sel: Selection) {
  const words = fold(sel.query ?? "").split(/\s+/).filter(Boolean);
  const all = classes.map((c) => toRow(c, pages.get(c.location.id)));
  const unreadable = all.filter((r) => r === "unreadable").length;
  const rows = all
    .filter((r): r is Row => r !== null && r !== "unreadable")
    .filter((r) => sel.includeCancelled || !r.cancelled)
    .filter((r) => words.every((w) => fold(`${r.title} ${r.venue} ${r.description ?? ""}`).includes(w)))
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) || a.venue.localeCompare(b.venue));
  return {
    source: "Plugin Heat Club",
    total: rows.length,
    // Today's sessions stay in the answer after they have begun, so a period with today in it can be complete.
    complete: sel.lastPage && unreadable === 0 && rows.length <= sel.limit,
    unreadable,
    events: rows.slice(0, sel.limit),
  };
}
