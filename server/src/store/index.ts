/** What the collector has fetched, in SQLite: the rows of each source and date, when they were fetched, and the events' own pages. */
import { Database } from "bun:sqlite";
import { addDays } from "../clock";
import type { Item, Point, Source } from "../collect/types";
import type { Row, RowPage } from "../events";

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
}

export class Store {
  private db: Database;

  constructor(path: string) {
    this.db = new Database(path, { create: true, strict: true });
    this.db.run("PRAGMA journal_mode = WAL");
    this.db.run("PRAGMA synchronous = NORMAL");
    this.db.run("PRAGMA busy_timeout = 5000");
    this.db.run(`CREATE TABLE IF NOT EXISTS fetches (
      source TEXT NOT NULL, date TEXT NOT NULL, ok_at TEXT, tried_at TEXT NOT NULL, error TEXT, PRIMARY KEY (source, date)
    ) WITHOUT ROWID`);
    this.db.run(`CREATE TABLE IF NOT EXISTS rows (
      source TEXT NOT NULL, date TEXT NOT NULL, n INTEGER NOT NULL, id TEXT NOT NULL, item TEXT NOT NULL, PRIMARY KEY (source, date, n)
    ) WITHOUT ROWID`);
    this.db.run("CREATE INDEX IF NOT EXISTS rows_id ON rows (id)");
    this.db.run(`CREATE TABLE IF NOT EXISTS pages (
      id TEXT PRIMARY KEY, read_at TEXT NOT NULL, page TEXT, point TEXT
    ) WITHOUT ROWID`);
  }

  /**
   * A fetch that succeeded: its rows replace the date's, so an event gone from the source is gone here. With `complete`
   * false the date's rows that it lacks stay, with the age they have; not one of the same title and venue as a row that
   * was fetched, since that may be the same event with another time or cancelled.
   */
  saveDay(source: Source, date: string, fetched: Item[], at: string, complete = true): void {
    this.db.transaction(() => {
      const same = (i: Item) => [i.id, `${i.title}\n${i.venue}`];
      const known = new Set(fetched.flatMap(same));
      const kept = complete ? [] : (this.db.query("SELECT item FROM rows WHERE source = ? AND date = ? ORDER BY n").all(source, date) as { item: string }[]).map((r) => JSON.parse(r.item) as Item).filter((i) => !same(i).some((k) => known.has(k)));
      const items = [...fetched, ...kept];
      this.db.query("DELETE FROM rows WHERE source = ? AND date = ?").run(source, date);
      const insert = this.db.query("INSERT INTO rows (source, date, n, id, item) VALUES (?, ?, ?, ?, ?)");
      for (const [n, i] of items.entries()) insert.run(source, date, n, i.id, JSON.stringify(i));
      this.db.query("INSERT INTO fetches (source, date, ok_at, tried_at, error) VALUES (?1, ?2, ?3, ?3, ?4) ON CONFLICT DO UPDATE SET ok_at = CASE WHEN ?4 IS NULL THEN ?3 ELSE COALESCE(ok_at, ?3) END, tried_at = ?3, error = ?4").run(source, date, at, complete ? null : "incomplete");
    })();
  }

  /** A fetch that failed: the date's rows stay, with the age they have. */
  failDay(source: Source, date: string, error: string, at: string): void {
    this.db
      .query("INSERT INTO fetches (source, date, ok_at, tried_at, error) VALUES (?1, ?2, NULL, ?3, ?4) ON CONFLICT DO UPDATE SET tried_at = ?3, error = ?4")
      .run(source, date, at, error);
  }

  /** From `from` to `to`, both included. */
  states(from: string, to: string): FetchState[] {
    return this.db.query("SELECT source, date, ok_at AS okAt, tried_at AS triedAt, error FROM fetches WHERE date BETWEEN ? AND ? ORDER BY source, date").all(from, to) as FetchState[];
  }

  /** What `toEvents` makes a day of: the rows of its date and of the next, whose early hours are the day's, with what their pages add. */
  rows(day: string): Row[] {
    const found = this.db
      .query("SELECT r.item, p.page, p.point FROM rows r LEFT JOIN pages p ON p.id = r.id WHERE r.date IN (?, ?) ORDER BY r.date, r.source, r.n")
      .all(day, addDays(day, 1)) as { item: string; page: string | null; point: string | null }[];
    return found.map((r) => {
      const item = JSON.parse(r.item) as Item;
      return { ...item, point: item.point ?? (r.point ? JSON.parse(r.point) : null), ...(r.page && { page: JSON.parse(r.page) as RowPage }) };
    });
  }

  /** Rows of a source from `from` on whose page has not been read, or was gone at `goneBefore` or earlier; the earliest first, one per event. */
  unread(source: Source, from: string, goneBefore: string): Item[] {
    const found = this.db
      .query("SELECT r.item, MIN(r.date) FROM rows r LEFT JOIN pages p ON p.id = r.id WHERE r.source = ? AND r.date >= ? AND (p.id IS NULL OR (p.page IS NULL AND p.read_at <= ?)) GROUP BY r.id ORDER BY MIN(r.date), r.id")
      .all(source, from, goneBefore) as { item: string }[];
    return found.map((r) => JSON.parse(r.item));
  }

  savePage(id: string, p: StoredPage, at: string): void {
    const json = (v: unknown) => (v === null ? null : JSON.stringify(v));
    this.db.query("INSERT OR REPLACE INTO pages (id, read_at, page, point) VALUES (?, ?, ?, ?)").run(id, at, json(p.page), json(p.point));
  }

  /** Drops the dates before `before`, and the pages read 30 days before it that no row is of any more. */
  prune(before: string): void {
    this.db.transaction(() => {
      this.db.query("DELETE FROM rows WHERE date < ?").run(before);
      this.db.query("DELETE FROM fetches WHERE date < ?").run(before);
      this.db.query("DELETE FROM pages WHERE read_at < ? AND id NOT IN (SELECT id FROM rows)").run(addDays(before, -30));
    })();
  }

  close(): void {
    this.db.close();
  }
}
