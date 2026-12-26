/** What the collector has fetched, in SQLite: the rows of each source and date, when they were fetched, the events' own pages, what their organisers' pages say, what an LLM read out of each event, and the past days' events. */
import { Database } from "bun:sqlite";
import { addDays } from "../clock";
import type { Item, Point, Source } from "../collect/types";
import type { City } from "../../cities/city";
import KBH from "../../cities/kbh";
import type { Analysis } from "../analyse";
import type { Event, Row, RowPage } from "../events";
import type { Place } from "../places";

/** An event's own page, read once. `page` is null when the source has no such page (any more). */
export interface StoredPage {
  page: RowPage | null;
  point: Point | null;
}

export interface FetchState {
  source: Source;
  date: string;
  /** The last fetch that succeeded and was complete (ISO), or the first that was not: how old the rows may be. Null when none has. */
  okAt: string | null;
  triedAt: string;
  /** How the last try failed, or "incomplete"; null when it succeeded. */
  error: string | null;
  /** When a fetch last gave other rows than the one before (ISO); null before it was kept. The longer ago, the less often it is asked again. */
  changedAt: string | null;
}

/** A source's turns of one day in Copenhagen: how much it was asked. */
export interface Load {
  source: string;
  day: string;
  runs: number;
  requests: number;
}

/** An event of a past day as the website showed it, with its place and its analysis (null when it had none). */
export interface ArchivedEvent {
  event: Event;
  place: Place | null;
  analysis: Analysis | null;
}

export class Store {
  private db: Database;
  /** Another number after each write. */
  version = 0;

  /** One city's. */
  constructor(path: string, readonly city: City = KBH) {
    this.db = new Database(path, { create: true, strict: true });
    this.db.run("PRAGMA journal_mode = WAL");
    this.db.run("PRAGMA synchronous = NORMAL");
    this.db.run("PRAGMA busy_timeout = 5000");
    this.db.run(`CREATE TABLE IF NOT EXISTS fetches (
      source TEXT NOT NULL, date TEXT NOT NULL, ok_at TEXT, tried_at TEXT NOT NULL, error TEXT, PRIMARY KEY (source, date)
    ) WITHOUT ROWID`);
    // a store from before what changed was kept
    if (!this.db.query("SELECT 1 FROM pragma_table_info('fetches') WHERE name = 'changed_at'").get()) this.db.run("ALTER TABLE fetches ADD COLUMN changed_at TEXT");
    // when each event of a date was first fetched, and how much each source is asked a day: how often to ask it
    this.db.run(`CREATE TABLE IF NOT EXISTS seen (
      id TEXT NOT NULL, date TEXT NOT NULL, source TEXT NOT NULL, first_at TEXT NOT NULL, PRIMARY KEY (id, date)
    ) WITHOUT ROWID`);
    this.db.run("CREATE INDEX IF NOT EXISTS seen_source ON seen (source, date)");
    this.db.run(`CREATE TABLE IF NOT EXISTS load (
      source TEXT NOT NULL, day TEXT NOT NULL, runs INTEGER NOT NULL, requests INTEGER NOT NULL, PRIMARY KEY (source, day)
    ) WITHOUT ROWID`);
    this.db.run(`CREATE TABLE IF NOT EXISTS rows (
      source TEXT NOT NULL, date TEXT NOT NULL, n INTEGER NOT NULL, id TEXT NOT NULL, item TEXT NOT NULL, PRIMARY KEY (source, date, n)
    ) WITHOUT ROWID`);
    this.db.run("CREATE INDEX IF NOT EXISTS rows_id ON rows (id)");
    this.db.run(`CREATE TABLE IF NOT EXISTS places (
      key TEXT PRIMARY KEY, text TEXT NOT NULL, lat REAL, lng REAL, by TEXT NOT NULL, at TEXT NOT NULL
    ) WITHOUT ROWID`);
    this.db.run(`CREATE TABLE IF NOT EXISTS pages (
      id TEXT PRIMARY KEY, read_at TEXT NOT NULL, page TEXT, point TEXT
    ) WITHOUT ROWID`);
    this.db.run(`CREATE TABLE IF NOT EXISTS homes (
      id TEXT NOT NULL, date TEXT NOT NULL, read_at TEXT NOT NULL, cancelled INTEGER NOT NULL, key TEXT, PRIMARY KEY (id, date)
    ) WITHOUT ROWID`);
    // a store from before the model was asked
    if (!this.db.query("SELECT 1 FROM pragma_table_info('homes') WHERE name = 'key'").get()) this.db.run("ALTER TABLE homes ADD COLUMN key TEXT");
    this.db.run(`CREATE TABLE IF NOT EXISTS analyses (
      key TEXT PRIMARY KEY, result TEXT NOT NULL, model TEXT NOT NULL, at TEXT NOT NULL
    ) WITHOUT ROWID`);
    this.db.run(`CREATE TABLE IF NOT EXISTS archive (
      day TEXT NOT NULL, n INTEGER NOT NULL, event TEXT NOT NULL, place TEXT, analysis TEXT, at TEXT NOT NULL, PRIMARY KEY (day, n)
    ) WITHOUT ROWID`);
  }

  /**
   * A fetch that succeeded: its rows replace the date's, so an event gone from the source is gone here. With `complete`
   * false the date's rows that it lacks stay, with the age they have; not one of the same title and venue as a row that
   * was fetched, since that may be the same event with another time or cancelled. With `whole` the rows replace the
   * date's even so: they are all the source knows of the date, though not all it has (Facebook's last good readings).
   */
  saveDay(source: Source, date: string, fetched: Item[], at: string, complete = true, whole = complete): void {
    this.version++;
    this.db.transaction(() => {
      const same = (i: Item) => [i.id, `${i.title}\n${i.venue}`];
      const known = new Set(fetched.flatMap(same));
      const kept = whole ? [] : (this.db.query("SELECT item FROM rows WHERE source = ? AND date = ? ORDER BY n").all(source, date) as { item: string }[]).map((r) => JSON.parse(r.item) as Item).filter((i) => !same(i).some((k) => known.has(k)));
      const items = [...fetched, ...kept];
      // changed: other rows than before, in any order, or the date's first fetch
      const before = (this.db.query("SELECT item FROM rows WHERE source = ? AND date = ?").all(source, date) as { item: string }[]).map((r) => r.item).sort();
      const after = items.map((i) => JSON.stringify(i)).sort();
      const first = !this.db.query("SELECT 1 FROM fetches WHERE source = ? AND date = ? AND ok_at IS NOT NULL").get(source, date);
      const changed = first || before.length !== after.length || before.some((x, i) => x !== after[i]);
      const seen = this.db.query("INSERT OR IGNORE INTO seen (id, date, source, first_at) VALUES (?, ?, ?, ?)");
      for (const i of fetched) seen.run(i.id, date, source, at);
      this.db.query("DELETE FROM rows WHERE source = ? AND date = ?").run(source, date);
      const insert = this.db.query("INSERT INTO rows (source, date, n, id, item) VALUES (?, ?, ?, ?, ?)");
      for (const [n, i] of items.entries()) insert.run(source, date, n, i.id, JSON.stringify(i));
      this.db.query("INSERT INTO fetches (source, date, ok_at, tried_at, error, changed_at) VALUES (?1, ?2, ?3, ?3, ?4, ?3) ON CONFLICT DO UPDATE SET ok_at = CASE WHEN ?4 IS NULL THEN ?3 ELSE COALESCE(ok_at, ?3) END, tried_at = ?3, error = ?4, changed_at = CASE WHEN ?5 OR changed_at IS NULL THEN ?3 ELSE changed_at END").run(source, date, at, complete ? null : "incomplete", changed ? 1 : 0);
    })();
  }

  /** A fetch that failed: the date's rows stay, with the age they have. */
  failDay(source: Source, date: string, error: string, at: string): void {
    this.version++;
    this.db
      .query("INSERT INTO fetches (source, date, ok_at, tried_at, error) VALUES (?1, ?2, NULL, ?3, ?4) ON CONFLICT DO UPDATE SET tried_at = ?3, error = ?4")
      .run(source, date, at, error);
  }

  /** From `from` to `to`, both included. */
  states(from: string, to: string): FetchState[] {
    return this.db.query("SELECT source, date, ok_at AS okAt, tried_at AS triedAt, error, changed_at AS changedAt FROM fetches WHERE date BETWEEN ? AND ? ORDER BY source, date").all(from, to) as FetchState[];
  }

  /** One turn of a source, a day's fetch or its pages, and the requests it made, on `day` in Copenhagen. */
  countLoad(source: string, day: string, requests: number): void {
    this.db.query("INSERT INTO load (source, day, runs, requests) VALUES (?, ?, 1, ?) ON CONFLICT DO UPDATE SET runs = runs + 1, requests = requests + excluded.requests").run(source, day, requests);
  }

  /** Each source's load of each day from `from` on. */
  loads(from: string): Load[] {
    return this.db.query("SELECT source, day, runs, requests FROM load WHERE day >= ? ORDER BY source, day").all(from) as Load[];
  }

  /** How many events a source has ever given for these dates (`seen`), whether or not they are still there; without dates, for any date. */
  seenOn(source: Source, dates?: readonly string[]): number {
    if (!dates) return (this.db.query("SELECT COUNT(*) AS n FROM seen WHERE source = ?").get(source) as { n: number }).n;
    return (this.db.query("SELECT COUNT(*) AS n FROM seen WHERE source = ? AND date IN (SELECT value FROM json_each(?))").get(source, JSON.stringify(dates)) as { n: number }).n;
  }

  /** How many events of each source were first fetched on each day in UTC from `from` on, and how far ahead of their date, in days, at the median. */
  firstSeen(from: string): { source: string; day: string; events: number; aheadDays: number }[] {
    const rows = this.db.query("SELECT source, substr(first_at, 1, 10) AS day, date FROM seen WHERE first_at >= ? ORDER BY source, day").all(from) as { source: string; day: string; date: string }[];
    const by = new Map<string, number[]>();
    for (const r of rows) (by.get(`${r.source} ${r.day}`) ?? by.set(`${r.source} ${r.day}`, []).get(`${r.source} ${r.day}`)!).push((Date.parse(r.date) - Date.parse(r.day)) / 86_400_000);
    return [...by].map(([k, ahead]) => {
      const [source, day] = k.split(" ") as [string, string];
      ahead.sort((a, b) => a - b);
      return { source, day, events: ahead.length, aheadDays: ahead[Math.floor(ahead.length / 2)]! };
    });
  }

  /** What `toEvents` makes a day of: the rows of its date and of the next, whose early hours are the day's, with what their pages add. */
  rows(day: string): Row[] {
    return this.select("r.date IN (?, ?)", day, addDays(day, 1)).map(({ pageRead: _, homeReadAt: __, ...row }) => row);
  }

  private select(where: string, ...values: string[]): (Row & { pageRead: boolean; homeReadAt: string | null })[] {
    const found = this.db
      .query(`SELECT r.item, p.page, p.point, p.id IS NOT NULL AS read, h.read_at AS homeReadAt, h.cancelled FROM rows r LEFT JOIN pages p ON p.id = r.id LEFT JOIN homes h ON h.id = r.id AND h.date = r.date WHERE ${where} ORDER BY r.date, r.source, r.n`)
      .all(...values) as { item: string; page: string | null; point: string | null; read: number; homeReadAt: string | null; cancelled: number | null }[];
    return found.map((r) => {
      const item = JSON.parse(r.item) as Item;
      return {
        ...item, point: item.point ?? (r.point ? JSON.parse(r.point) : null), ...(r.page && { page: JSON.parse(r.page) as RowPage }), ...(r.cancelled === 1 && { homeCancelled: true }),
        pageRead: r.read === 1, homeReadAt: r.homeReadAt,
      };
    });
  }

  /** Rows of a source from `from` on whose page has not been read, or was gone at `goneBefore` or earlier; the earliest first, one per event. */
  unread(source: Source, from: string, goneBefore: string): Item[] {
    const found = this.db
      .query("SELECT r.item, MIN(r.date) FROM rows r LEFT JOIN pages p ON p.id = r.id WHERE r.source = ? AND r.date >= ? AND (p.id IS NULL OR (p.page IS NULL AND p.read_at <= ?)) GROUP BY r.id ORDER BY MIN(r.date), r.id")
      .all(source, from, goneBefore) as { item: string }[];
    return found.map((r) => JSON.parse(r.item));
  }

  /** Every row from `from` on, with what its page adds, whether its page has been asked for, and when its organiser's page was read. */
  rowsFrom(from: string): (Row & { pageRead: boolean; homeReadAt: string | null })[] {
    return this.select("r.date >= ?", from);
  }

  /** The points that have been found, kept for good; null for a house nobody knew. */
  places(): Map<string, Point | null> {
    const found = this.db.query("SELECT key, lat, lng FROM places").all() as { key: string; lat: number | null; lng: number | null }[];
    return new Map(found.map((p) => [p.key, p.lat === null || p.lng === null ? null : { lat: p.lat, lng: p.lng }]));
  }

  /** `by`: which source or geocoder knew the point; "none" when none did. */
  savePlace(key: string, text: string, point: Point | null, by: string, at: string): void {
    this.version++;
    this.db.query("INSERT OR REPLACE INTO places (key, text, lat, lng, by, at) VALUES (?, ?, ?, ?, ?, ?)").run(key, text, point?.lat ?? null, point?.lng ?? null, by, at);
  }

  savePage(id: string, p: StoredPage, at: string): void {
    this.version++;
    const json = (v: unknown) => (v === null ? null : JSON.stringify(v));
    this.db.query("INSERT OR REPLACE INTO pages (id, read_at, page, point) VALUES (?, ?, ?, ?)").run(id, at, json(p.page), json(p.point));
  }

  /**
   * What the organiser's page said of a row's date (collect/homes.ts), and the key of the question the model answered, if
   * any; null when it could not be read or asked, which keeps what it said before.
   */
  saveHome(id: string, date: string, cancelled: boolean | null, at: string, key: string | null = null): void {
    this.version++;
    this.db
      .query("INSERT INTO homes (id, date, read_at, cancelled, key) VALUES (?1, ?2, ?3, COALESCE(?4, 0), IIF(?4 IS NULL, NULL, ?5)) ON CONFLICT DO UPDATE SET read_at = ?3, cancelled = COALESCE(?4, cancelled), key = IIF(?4 IS NULL, key, ?5)")
      .run(id, date, at, cancelled === null ? null : Number(cancelled), key);
  }

  /** Forgets what every organiser's page said: without the model nothing is dropped. */
  forgetHomes(): void {
    if (this.db.query("DELETE FROM homes").run().changes) this.version++;
  }

  /** What the model said to a question of that key, for any row; undefined when it has not been asked. */
  homeVerdict(key: string): boolean | undefined {
    const found = this.db.query("SELECT cancelled FROM homes WHERE key = ? LIMIT 1").get(key) as { cancelled: number } | null;
    return found ? found.cancelled === 1 : undefined;
  }

  /** The analyses of those keys that have one. Kept for good: what was asked once is never asked again. */
  analyses(keys: string[]): Map<string, Analysis> {
    const get = this.db.query("SELECT result FROM analyses WHERE key = ?");
    const found = new Map<string, Analysis>();
    for (const key of new Set(keys)) {
      const r = get.get(key) as { result: string } | null;
      if (r) found.set(key, JSON.parse(r.result));
    }
    return found;
  }

  saveAnalysis(key: string, analysis: Analysis, model: string, at: string): void {
    this.version++;
    this.db.query("INSERT OR REPLACE INTO analyses (key, result, model, at) VALUES (?, ?, ?, ?)").run(key, JSON.stringify(analysis), model, at);
  }

  /** The dates before `before` that the next prune drops. From `fetches`, which every date with rows is in: it runs every minute. */
  pastDates(before: string): string[] {
    return (this.db.query("SELECT DISTINCT date FROM fetches WHERE date < ? ORDER BY date").all(before) as { date: string }[]).map((r) => r.date);
  }

  /** A past day's events, kept for good; they replace what the day had. Not a change: the website shows no past day. */
  archiveDay(day: string, events: ArchivedEvent[], at: string): void {
    const json = (v: unknown) => (v === null ? null : JSON.stringify(v));
    this.db.transaction(() => {
      this.db.query("DELETE FROM archive WHERE day = ?").run(day);
      const insert = this.db.query("INSERT INTO archive (day, n, event, place, analysis, at) VALUES (?, ?, ?, ?, ?, ?)");
      for (const [n, e] of events.entries()) insert.run(day, n, JSON.stringify(e.event), json(e.place), json(e.analysis), at);
    })();
  }

  archived(day: string): ArchivedEvent[] {
    const found = this.db.query("SELECT event, place, analysis FROM archive WHERE day = ? ORDER BY n").all(day) as { event: string; place: string | null; analysis: string | null }[];
    return found.map((r) => ({ event: JSON.parse(r.event), place: r.place === null ? null : JSON.parse(r.place), analysis: r.analysis === null ? null : JSON.parse(r.analysis) }));
  }

  /** Drops the dates before `before`, with what their organisers' pages said, and the pages read 30 days before it that no row is of any more. */
  prune(before: string): void {
    // it runs every minute: only what it removes is a change
    const removed = this.db.transaction(() =>
      this.db.query("DELETE FROM rows WHERE date < ?").run(before).changes +
      this.db.query("DELETE FROM fetches WHERE date < ?").run(before).changes +
      this.db.query("DELETE FROM homes WHERE date < ?").run(before).changes +
      this.db.query("DELETE FROM pages WHERE read_at < ? AND id NOT IN (SELECT id FROM rows)").run(addDays(before, -30)).changes,
    )();
    if (removed) this.version++;
  }

  close(): void {
    this.db.close();
  }
}
