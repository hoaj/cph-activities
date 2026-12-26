import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCollector, createShare, type CollectorOptions } from "../../src/collect/collector";
import { EXTRA_SKILL, type DayFetch, type SourceError } from "../../src/collect/fetch-day";
import type { HomeAnswer } from "../../src/collect/homes";
import type { DriftReport } from "../../src/collect/issues";
import { DAYS } from "../../src/collect/schedule";
import type { Item, Source } from "../../src/collect/types";
import { Store } from "../../src/store";
import { row } from "../events/helpers";

const START = Date.parse("2026-12-01T12:00:00+01:00");
const FP = "hvaskerder:kultunaut:GET /x:zod:a:invalid_type";
let store: Store;
let time: number;
let logs: [string, any][];
let filed: DriftReport[];
let resolved: string[];
let kept: [string, string | null][];
beforeEach(() => {
  store = new Store(":memory:");
  time = START;
  logs = [];
  filed = [];
  resolved = [];
  kept = [];
});
afterEach(() => store.close());

const result = (source: Source, date: string, items: Item[], errors: SourceError[] = [], warnings: SourceError[] = [], asked: string[] = EXTRA_SKILL[source] ?? []): DayFetch => ({ source, date, ok: !errors.length, complete: true, items, errors, warnings, asked, rawCount: items.length, unreadable: 0, calls: 1 });
const drift = (fingerprint = FP): SourceError => ({ kind: "drift", code: 3, message: "no longer matches", command: "event list", fingerprint });
const network: SourceError = { kind: "network", code: 5, message: "no answer", command: "event list" };
const unread = () => store.unread("kultunaut", "2026-12-01", "2026-01-01");
const collector = (o: Partial<CollectorOptions>) =>
  createCollector({
    store, log: (e, f) => void logs.push([e, f]), stateRoot: "/nowhere", now: () => time, pagePauseMs: 0, tickMs: 0, sources: ["kultunaut"],
    filer: { file: async (r) => (filed.push(r), "created"), resolve: async (s) => (resolved.push(s), 0), keep: async (_, label, body) => (kept.push([label, body]), true) },
    fetchDay: async (s, d) => result(s, d, []),
    runSkill: async () => ({ ok: true, output: {} }),
    geocode: async () => null, geocodePauseMs: 0,
    ...o,
  });

describe("days", () => {
  test("a round fetches what is due, one date of a source at a time, the sources side by side", async () => {
    const now = new Map<Source, number>();
    let most = 0, together = 0;
    const seen: string[] = [];
    await collector({
      sources: ["kultunaut", "absalon"],
      fetchDay: async (s, d) => {
        now.set(s, (now.get(s) ?? 0) + 1);
        most = Math.max(most, now.get(s)!);
        together = Math.max(together, [...now.values()].reduce((a, b) => a + b, 0));
        await Bun.sleep(1);
        now.set(s, now.get(s)! - 1);
        seen.push(`${s} ${d}`);
        return result(s, d, [row({ id: `${s}-${d}`, source: s, date: d })]);
      },
    }).round();
    expect(seen).toHaveLength(2 * (DAYS + 1));
    expect([most, together]).toEqual([1, 2]);
    expect(store.rows("2026-12-14").map((r) => r.id).sort()).toEqual(["absalon-2026-12-14", "absalon-2026-12-15", "kultunaut-2026-12-14", "kultunaut-2026-12-15"]);
  });
  test("so many sources at once at most, and the others get their turn, also after one that fails", async () => {
    let now = 0, most = 0;
    const seen = new Set<Source>();
    await collector({
      sources: ["kultunaut", "absalon", "vega", "icc", "rust"], share: createShare(2),
      fetchDay: async (s, d) => {
        most = Math.max(most, ++now);
        await Bun.sleep(1);
        now--;
        seen.add(s);
        if (s === "kultunaut") throw new Error("planted");
        return result(s, d, []);
      },
    }).round();
    expect(most).toBe(2);
    expect(seen.size).toBe(5);
  });
  test("a source that waits its turn when the collector stops is not begun", async () => {
    const seen = new Set<Source>();
    const c = collector({ sources: ["kultunaut", "absalon"], share: createShare(1), fetchDay: async (s, d) => (seen.add(s), c.stop(), result(s, d, [])) });
    await c.round();
    expect([...seen]).toEqual(["kultunaut"]);
  });
  test("one call answers the dates after today, not today, which is asked alone (#299)", async () => {
    time = Date.parse("2026-12-02T02:10:00Z"); // 03:10
    const visits: string[][] = [];
    await collector({ fetchDay: async (s, d, o) => (visits.push(o!.visit!.dates), result(s, d, [])) }).round();
    expect(visits[0]![0]).toBe("2026-12-03");
    expect(visits).toHaveLength(visits[0]!.length + 1);
  });
  test("the Shopify shops, which answer 429 and ask for a minute, are retried after a minute; the others as their skill does", async () => {
    const given = new Map<Source, number[] | undefined>();
    await collector({
      sources: ["forelsketienfart", "sydhavnensvinbar", "kultunaut"],
      fetchDay: async (s, d, o) => (given.set(s, o!.deps!.retryDelays), result(s, d, [])),
    }).round();
    expect(Object.fromEntries(given)).toEqual({ forelsketienfart: [60_000], sydhavnensvinbar: [60_000], kultunaut: undefined });
  });

  test("SMK and the two Shopify shops, which refuse the server's address, are read through the proxy when there is one; the others never are", async () => {
    const read = async (facebookProxy?: string) => {
      const seen = new Set<string>();
      await collector({
        sources: ["smk", "forelsketienfart", "sydhavnensvinbar", "kultunaut"], facebookProxy,
        fetch: (async (url: string, init?: { proxy?: string; method?: string }) => (seen.add(`${url} ${init?.method} ${init?.proxy ?? "own"}`), new Response())) as unknown as typeof fetch,
        fetchDay: async (s, d, o) => (await o!.deps!.fetch!(`https://${s}.example/`, { method: "GET" }), result(s, d, [])),
      }).round();
      return [...seen].sort();
    };
    const via = (s: string, p = "http://planted:pw@proxy.example:80") => `https://${s}.example/ GET ${p}`;
    expect(await read("http://planted:pw@proxy.example:80")).toEqual([via("forelsketienfart"), via("kultunaut", "own"), via("smk"), via("sydhavnensvinbar")]);
    store.close();
    store = new Store(":memory:");
    expect(await read()).toEqual(["forelsketienfart", "kultunaut", "smk", "sydhavnensvinbar"].map((s) => via(s, "own")));
  });
  test("a second round under way is the first one", async () => {
    let n = 0;
    const c = collector({ fetchDay: async (s, d) => (n++, result(s, d, [])) });
    await Promise.all([c.round(), c.round()]);
    expect(n).toBe(DAYS + 1);
    await c.round();
    expect(n).toBe(DAYS + 1);
  });
  test("a failed fetch keeps the last good rows, even when it brought some", async () => {
    let fail = false;
    const c = collector({ fetchDay: async (s, d) => (fail ? result(s, d, [row({ id: "half", date: d })], [network]) : result(s, d, [row({ id: `a-${d}`, date: d })])) });
    await c.round();
    fail = true;
    time = START + 2 * 3600_000; // 14:00: the 13 o'clock round
    await c.round();
    expect(store.rows("2026-12-01").map((r) => r.id)).toEqual(["a-2026-12-01", "a-2026-12-02"]);
    expect(store.states("2026-12-01", "2026-12-01")[0]).toMatchObject({ okAt: new Date(START).toISOString(), error: "network" });
    expect(filed).toEqual([]);
  });
  test("an answer that is not complete removes nothing, and leaves the rows their age", async () => {
    let part = false;
    const c = collector({ fetchDay: async (s, d) => (part ? { ...result(s, d, [row({ id: `b-${d}`, date: d, title: "B" })]), complete: false } : result(s, d, [row({ id: `a-${d}`, date: d }), row({ id: `b-${d}`, date: d, title: "B", time: "21:00" })])) });
    await c.round();
    part = true;
    time = Date.parse("2026-12-01T13:00:00+01:00");
    await c.round();
    expect(store.rows("2026-12-01").filter((r) => r.date === "2026-12-01").map((r) => [r.id, r.time])).toEqual([["b-2026-12-01", "19:00"], ["a-2026-12-01", "19:00"]]);
    expect(store.states("2026-12-01", "2026-12-01")[0]).toEqual({ source: "kultunaut", date: "2026-12-01", okAt: new Date(START).toISOString(), triedAt: new Date(time).toISOString(), error: "incomplete", changedAt: new Date(time).toISOString() });
  });
  test("a fetch is dated by its start", async () => {
    await collector({ fetchDay: async (s, d) => ((time += 1000), result(s, d, [])) }).round();
    expect(store.states("2026-12-01", "2026-12-01")[0]!.triedAt).toBe(new Date(START).toISOString());
  });
  test("one source's fault stops no other, and no date after it", async () => {
    await collector({ sources: ["kultunaut", "absalon"], fetchDay: async (s, d) => result(s, d, [], s === "absalon" ? [network] : []) }).round();
    const states = store.states("2026-12-01", "2026-12-15");
    expect(states.filter((s) => s.source === "kultunaut" && !s.error)).toHaveLength(DAYS + 1);
    expect(states.filter((s) => s.source === "absalon" && s.error)).toHaveLength(DAYS + 1);
  });
  test("the requests are counted and logged", async () => {
    await collector({ fetch: (async () => new Response("x")) as unknown as typeof fetch, fetchDay: async (s, d, o) => (await o!.deps!.fetch!("https://x"), await o!.deps!.fetch!("https://x"), result(s, d, [])) }).round();
    expect(logs.filter(([e]) => e === "day_collected")).toHaveLength(DAYS + 1);
    expect(logs[0]![1]).toMatchObject({ source: "kultunaut", date: "2026-12-01", rows: 0, requests: 2 });
  });
  test("a skill that sends from its own Chrome gets no fetch, which would replace its Chrome", async () => {
    const given = new Map<Source, boolean>();
    await collector({
      sources: ["kultunaut", "facebook"], stateRoot: mkdtempSync(join(tmpdir(), "collector-test-")), facebookPages: ["planted"],
      fetchDay: async (s, d, o) => (given.set(s, !!o?.deps?.fetch), result(s, d, [])),
      runSkill: async (s, _argv, deps) => (given.set(s, !!deps?.fetch), { ok: true, output: { events: [] } }),
    }).round();
    expect(Object.fromEntries(given)).toEqual({ kultunaut: true, facebook: false });
  });
});

describe("Drift", () => {
  test("14 days of one Fingerprint are one report the second visit in a row, filed one at a time and with the skill's version", async () => {
    let filing = 0;
    const file = async (r: DriftReport) => {
      expect(++filing).toBe(1);
      await Bun.sleep(1);
      filing--;
      filed.push(r);
      return "created" as const;
    };
    const c = collector({ filer: { file, keep: async () => true, resolve: async () => 0 }, fetchDay: async (s, d) => result(s, d, [], [drift(), drift(FP + "2")]) });
    await c.round();
    expect(filed).toEqual([]);
    time = Date.parse("2026-12-01T13:00:00+01:00");
    await c.round();
    expect(filed.map((r) => r.fingerprint)).toEqual([FP, FP + "2"]);
    expect(filed[0]).toMatchObject({ source: "kultunaut", kind: "drift", at: new Date(time).toISOString() });
    expect(filed[0]!.skillVersion).toMatch(/^\d+\.\d+\.\d+$/);
  });
  test("while it lasts, again at each visit, at most once an hour", async () => {
    const c = collector({ fetchDay: async (s, d) => result(s, d, [], [drift()]) });
    await c.round();
    time = Date.parse("2026-12-01T13:00:00+01:00");
    await c.round();
    expect(filed).toHaveLength(1);
    time = Date.parse("2026-12-01T16:00:00+01:00");
    await c.round();
    expect(filed).toHaveLength(2);
  });
});

describe("issues", () => {
  const fail = (errors: SourceError[]) => async (s: Source, d: string) => result(s, d, [], errors);
  const visit = async (c: ReturnType<typeof collector>, hour: string) => {
    time = Date.parse(`2026-12-01T${hour}:00:00+01:00`);
    await c.round();
  };
  test("one failed visit files nothing; the second in a row files one issue a kind; a visit that works closes them", async () => {
    let errors: SourceError[] = [network, { ...network, kind: "timeout" }, network];
    const c = collector({ fetchDay: async (s, d) => result(s, d, [], errors) });
    await visit(c, "12");
    expect(filed).toEqual([]);
    await visit(c, "13");
    expect(filed.map((r) => [r.source, r.kind, r.fingerprint])).toEqual([["kultunaut", "network", undefined], ["kultunaut", "timeout", undefined]]);
    expect(resolved).not.toContain("kultunaut");
    errors = [];
    await visit(c, "16");
    expect(resolved).toContain("kultunaut");
    resolved = [];
    await visit(c, "19");
    expect(resolved).not.toContain("kultunaut");
  });
  test("absalon's Understory is a subject of its own: its failure keeps the days and files under its name; working again closes it", async () => {
    let warnings: SourceError[] = [{ ...network, command: "understory availability list" }];
    const c = collector({ sources: ["absalon"], fetchDay: async (s, d) => result(s, d, [], [], warnings) });
    for (const day of ["01", "02"]) {
      time = Date.parse(`2026-12-${day}T12:00:00+01:00`);
      await c.round();
    }
    expect(filed.map((r) => [r.source, r.kind, r.skillVersion !== undefined])).toEqual([["understory", "network", true]]);
    // the days are kept: collected, with the warning in the log
    expect(logs.some(([e, f]) => e === "day_collected" && (f as any).warnings?.[0]?.command === "understory availability list")).toBe(true);
    expect(logs.some(([e]) => e === "day_failed")).toBe(false);
    warnings = [];
    time = Date.parse("2026-12-03T12:00:00+01:00");
    await c.round();
    expect(resolved).toContain("understory");
    expect(resolved).toContain("absalon");
  });
  test("teaterbilletter's Billetten and Folketeatret are subjects of their own: one failing files under its name only (#230)", async () => {
    let warnings: SourceError[] = [{ ...network, command: "folketeatret show list" }];
    const c = collector({ sources: ["teaterbilletter"], fetchDay: async (s, d) => result(s, d, [], [], warnings) });
    for (const day of ["01", "02"]) {
      time = Date.parse(`2026-12-${day}T12:00:00+01:00`);
      await c.round();
    }
    expect(filed.map((r) => [r.source, r.kind])).toEqual([["folketeatret", "network"]]);
    expect(resolved).toContain("billetten");
    expect(resolved).not.toContain("folketeatret");
    warnings = [];
    time = Date.parse("2026-12-03T12:00:00+01:00");
    await c.round();
    expect(resolved).toContain("folketeatret");
  });
  test("an extra skill that a visit did not ask is not counted as working: no day with a Folketeatret show keeps its issue open", async () => {
    let warnings: SourceError[] = [{ ...network, command: "folketeatret show list" }];
    let asked = ["billetten", "folketeatret"];
    const c = collector({ sources: ["teaterbilletter"], fetchDay: async (s, d) => result(s, d, [], [], warnings, asked) });
    for (const day of ["01", "02"]) {
      time = Date.parse(`2026-12-${day}T12:00:00+01:00`);
      await c.round();
    }
    expect(filed.map((r) => r.source)).toEqual(["folketeatret"]);
    warnings = [];
    asked = ["billetten"];
    time = Date.parse("2026-12-03T12:00:00+01:00");
    await c.round();
    expect(resolved).not.toContain("folketeatret");
    asked = ["billetten", "folketeatret"];
    time = Date.parse("2026-12-04T12:00:00+01:00");
    await c.round();
    expect(resolved).toContain("folketeatret");
  });
  test("a visit that works in between starts the count again", async () => {
    let n = 0;
    const c = collector({ fetchDay: async (s, d) => result(s, d, [], n % 2 ? [] : [network]) });
    for (const hour of ["12", "13", "16", "19", "22"]) {
      await visit(c, hour);
      n++;
    }
    expect(filed).toEqual([]);
  });
  test("at the start, a subject's first turn that works closes what may be open from before, once", async () => {
    const c = collector({});
    await visit(c, "12");
    expect(resolved.sort()).toEqual(["kultunaut", "prune"]); // places: nothing was looked up, so nothing is known of them
    resolved = [];
    await visit(c, "13");
    expect(resolved).toEqual([]);
  });
  test("at the start, a source's extra skill (absalon's understory) that works closes what may be open from before", async () => {
    const c = collector({ sources: ["absalon"] });
    await visit(c, "12");
    expect(resolved).toContain("understory");
  });
  test("a visit that threw counts as failed: crash", async () => {
    const c = collector({ fetchDay: async () => { throw new Error("planted"); } });
    await visit(c, "12");
    time += 3600_000;
    await c.round();
    expect(filed.map((r) => [r.source, r.kind])).toEqual([["kultunaut", "crash"]]);
  });
  test("a failure that comes back right after a close is reported at once", async () => {
    let bad = true;
    const pruned = store.prune.bind(store);
    store.prune = (d: string) => { if (bad) throw new Error("planted"); pruned(d); };
    const c = collector({});
    await c.round();
    await c.round();
    bad = false;
    await c.round();
    bad = true;
    await c.round();
    await c.round();
    expect(filed.filter((r) => r.source === "prune").map((r) => r.kind)).toEqual(["failed", "failed"]);
    expect(resolved).toContain("prune");
  });
  test("what GitHub could not close is tried again at the next turn that works", async () => {
    let up = false;
    const tries: string[] = [];
    let errors: SourceError[] = [network];
    const c = collector({ filer: { file: async (r) => (filed.push(r), "created"), keep: async () => true, resolve: async (s) => (tries.push(s), up ? 1 : null) }, fetchDay: async (s, d) => result(s, d, [], errors) });
    await visit(c, "12");
    await visit(c, "13");
    errors = [];
    await visit(c, "16");
    await visit(c, "19");
    up = true;
    await visit(c, "22");
    await visit(c, "23");
    expect(tries.filter((s) => s === "kultunaut")).toHaveLength(3);
  });
  test("a crash keeps the failures the visit met before it", async () => {
    let n = 0;
    const c = collector({ fetchDay: async (s, d) => { if (++n % 3 === 0) throw new Error("planted"); return result(s, d, [], [drift()]); } });
    await visit(c, "12");
    time += 3600_000;
    await c.round();
    expect(filed.map((r) => r.kind).sort()).toEqual(["crash", "drift"]);
  });
  test("a looking where every asking failed is a failed turn, also below three", async () => {
    const c = collector({ sources: ["absalon"], fetchDay: async (s, d) => result(s, d, d === "2026-12-02" ? [row({ id: `${time}`, source: "absalon", date: d, address: `Planted Gade ${time}` })] : []), geocode: async () => { throw new Error("planted 503"); } });
    await visit(c, "12");
    await visit(c, "13");
    expect(filed.map((r) => [r.source, r.kind])).toEqual([["places", "failed"]]);
  });
  test("a version that cannot be read is no reason to stop", async () => {
    const c = collector({ sources: ["nosuch" as Source], fetchDay: async (s, d) => result(s, d, [], [network]) });
    await visit(c, "12");
    await visit(c, "13");
    expect(filed.map((r) => [r.source, r.skillVersion])).toEqual([["nosuch", "unknown"]]);
  });
  test("the places step is a subject of its own", async () => {
    let throwing = true;
    const c = collector({ sources: ["absalon"], fetchDay: async (s, d) => result(s, d, d === "2026-12-02" ? [1, 2, 3].map((k) => row({ id: `${time}-${k}`, source: "absalon", date: d, address: `Planted Gade ${time}-${k}` })) : []), geocode: async () => { if (throwing) throw new Error("planted 429"); return null; } });
    await visit(c, "12");
    await visit(c, "13");
    expect(filed.map((r) => [r.source, r.kind, r.skillVersion])).toEqual([["places", "failed", undefined]]);
    throwing = false;
    await visit(c, "16");
    expect(resolved).toContain("places");
  });
});

describe("a visit that gives nothing (#319)", () => {
  const at = (when: string) => (time = Date.parse(when));
  const three = (s: Source, d: string) => [1, 2, 3].map((k) => row({ id: `${s}:${d}-${k}`, source: s, date: d }));
  /** The dates after today, fetched before 12:00 and unchanged for a day: not due again before the evening. */
  const fetchedBefore = (s: Source, items: (d: string) => Item[]) => {
    for (const d of Array.from({ length: DAYS }, (_, i) => `2026-12-${String(i + 2).padStart(2, "0")}`)) {
      const same = items(d);
      store.saveDay(s, d, same, "2026-11-30T10:00:00.000Z");
      store.saveDay(s, d, same, "2026-12-01T10:30:00.000Z");
    }
  };
  test("migogkbh's: no row and every one unreadable, twice in a row, files `empty`, and closes nothing that is open", async () => {
    // one event before, tomorrow: too few to count by, so it is the unreadable rows that count
    store.saveDay("migogkbh", "2026-12-02", [row({ id: "migogkbh:1", source: "migogkbh", date: "2026-12-02" })], "2026-11-30T10:00:00.000Z");
    const c = collector({ sources: ["migogkbh"], fetchDay: async (s, d) => ({ ...result(s, d, []), complete: false, unreadable: 38 }) });
    await c.round();
    expect(filed).toEqual([]);
    at("2026-12-01T19:00:00+01:00"); // tomorrow again, after its wait
    await c.round();
    expect(filed.map((r) => [r.source, r.kind, r.fingerprint])).toEqual([["migogkbh", "empty", undefined]]);
    expect(filed[0]!.skillVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(resolved).not.toContain("migogkbh");
    expect(logs.find(([e, f]) => e === "source_done" && f.empty)?.[1]).toMatchObject({ source: "migogkbh", empty: true, unreadable: 38 });
  });
  test("a source that gave rows and then gives none, with nothing unreadable, twice in a row, files `empty`", async () => {
    let rows = true;
    const c = collector({ sources: ["vega"], fetchDay: async (s, d) => result(s, d, rows ? three(s, d) : []) });
    await c.round();
    rows = false;
    at("2026-12-01T13:00:00+01:00");
    await c.round();
    expect(filed).toEqual([]);
    // the first visit's answer replaced the rows with none: what the source has given before still counts
    at("2026-12-01T16:00:00+01:00");
    await c.round();
    expect(filed.map((r) => [r.source, r.kind])).toEqual([["vega", "empty"]]);
  });
  test("a venue whose today alone is asked and has nothing left, incomplete, files nothing", async () => {
    fetchedBefore("vega", (d) => three("vega", d));
    const asked: string[] = [];
    const c = collector({ sources: ["vega"], fetchDay: async (s, d) => (asked.push(d), { ...result(s, d, []), complete: false }) });
    for (const hour of ["12", "13"]) {
      at(`2026-12-01T${hour}:00:00+01:00`);
      await c.round();
    }
    expect(asked).toEqual(["2026-12-01", "2026-12-01"]);
    expect(filed).toEqual([]);
  });
  test("a small source that had one event and now has none files nothing, and works", async () => {
    store.saveDay("bartof", "2026-12-05", [row({ id: "bartof:1", source: "bartof", date: "2026-12-05" })], "2026-11-30T10:00:00.000Z");
    const c = collector({ sources: ["bartof"], fetchDay: async (s, d) => result(s, d, []) });
    await c.round();
    // what may be open from before is closed: the visit worked
    expect(resolved).toContain("bartof");
    for (const when of ["2026-12-01T13:00:00+01:00", "2026-12-02T03:10:00+01:00", "2026-12-02T10:00:00+01:00", "2026-12-03T03:10:00+01:00"]) {
      at(when);
      await c.round();
    }
    expect(filed).toEqual([]);
  });
  test("a visit with nothing of a source that gives events for its coming days is no turn; one with rows closes the issue", async () => {
    let rows = true;
    // never an event on the 3rd
    const c = collector({ sources: ["vega"], fetchDay: async (s, d) => result(s, d, rows && d !== "2026-12-03" ? three(s, d) : []) });
    const round = async (when: string) => (at(when), await c.round());
    await round("2026-12-01T12:00:00+01:00");
    rows = false;
    resolved = [];
    await round("2026-12-02T03:10:00+01:00"); // every date: empty
    await round("2026-12-02T10:00:00+01:00"); // today and tomorrow, the 3rd, which never had an event: no turn
    expect(logs.filter(([e]) => e === "day_collected").slice(-2).map(([, f]) => f.date)).toEqual(["2026-12-02", "2026-12-03"]);
    expect([filed, resolved.filter((s) => s === "vega")]).toEqual([[], []]);
    await round("2026-12-03T03:10:00+01:00"); // every date again: the second empty one in a row
    expect(filed.map((r) => [r.source, r.kind])).toEqual([["vega", "empty"]]);
    rows = true;
    await round("2026-12-03T10:00:00+01:00");
    expect(resolved).toContain("vega");
  });
  /** Every turn of the schedule's hours, from one date to another. */
  const hours = async (c: ReturnType<typeof collector>, from: number, to: number, each?: () => void) => {
    for (let d = from; d <= to; d++) for (const h of ["03", "07", "10", "13", "16", "19", "22"]) {
      at(`2026-12-${String(d).padStart(2, "0")}T${h}:10:00+01:00`);
      await c.round();
      each?.();
    }
  };
  test("an empty source stays open after the dates it had events for have passed (review)", async () => {
    let rows = true;
    const c = collector({ sources: ["vega"], fetchDay: async (s, d) => result(s, d, rows ? three(s, d) : []) });
    await c.round();
    rows = false;
    resolved = [];
    await hours(c, 2, 20);
    expect([...new Set(filed.map((r) => `${r.source}: ${r.kind}`))]).toEqual(["vega: empty"]);
    expect(resolved).not.toContain("vega");
  });
  test("a venue with two unreadable cards on its list and events on some days only files nothing (review)", async () => {
    // events on the 5th, 6th, 12th and 13th; the two cards it cannot read are on every answer, whatever its dates
    const on = (d: string) => ["05", "06", "12", "13"].includes(d.slice(8));
    const c = collector({ sources: ["citizen"], fetchDay: async (s, d) => ({ ...result(s, d, on(d) ? [row({ id: `citizen:${d}`, source: s, date: d })] : []), unreadable: 2, complete: false }) });
    await hours(c, 1, 14);
    expect(filed).toEqual([]);
  });
});

describe("issues of pages", () => {
  const page = { price: null, address: null, point: null, text: "Text." };
  const rows = Array.from({ length: 4 }, (_, i) => row({ id: `p${i}`, url: `https://example.test/p${i}`, date: "2026-12-02" }));
  test("a reading of pages is one turn: two readings in a row that fail file one issue, its own subject, and a reading that works closes it", async () => {
    let bad = true;
    const c = collector({ fetchDay: async (s, d) => result(s, d, rows.filter((r) => r.date === d)), runSkill: async () => (bad ? { ok: false, error: { ...network, command: "event show" } } : { ok: true, output: page }) });
    await c.round();
    expect(filed).toEqual([]);
    time += 3600_000; // the source's pages rest an hour after three failures
    await c.round();
    expect(filed.map((r) => [r.source, r.kind])).toEqual([["kultunaut pages", "network"]]);
    bad = false;
    time += 24 * 3600_000; // each failed page rests a day
    await c.round();
    expect(resolved).toContain("kultunaut pages");
  });
  test("one odd page among many is no failed turn", async () => {
    const many = Array.from({ length: 10 }, (_, i) => row({ id: `m${i}`, url: `https://example.test/m${i}`, date: "2026-12-02" }));
    let n = 0;
    const c = collector({ fetchDay: async (s, d) => result(s, d, many.filter((r) => r.date === d)), runSkill: async () => (n++ % 5 ? { ok: true, output: page } : { ok: false, error: { ...network, command: "event show" } }) });
    await c.round();
    many.push(...Array.from({ length: 10 }, (_, i) => row({ id: `n${i}`, url: `https://example.test/n${i}`, date: "2026-12-02" })));
    time += 3600_000;
    await c.round();
    expect(filed).toEqual([]);
  });
  test("a reading where half the pages fail is a failed turn", async () => {
    let n = 0;
    const c = collector({ fetchDay: async (s, d) => result(s, d, rows.filter((r) => r.date === d)), runSkill: async () => (n++ % 2 ? { ok: true, output: page } : { ok: false, error: drift() }) });
    await c.round();
    time += 24 * 3600_000;
    await c.round();
    expect(filed.map((r) => [r.source, r.kind])).toEqual([["kultunaut pages", "drift"]]);
    expect(resolved).not.toContain("kultunaut pages");
  });
  test("a reading that throws is a crash of the pages, not of the days", async () => {
    const c = collector({ fetchDay: async (s, d) => result(s, d, rows.filter((r) => r.date === d)), runSkill: async () => { throw new Error("planted"); } });
    await c.round();
    time += 3600_000;
    await c.round();
    expect(filed.map((r) => [r.source, r.kind])).toEqual([["kultunaut pages", "crash"]]);
    expect(logs.some(([e]) => e === "source_failed")).toBe(false);
  });
  test("one page that fails files nothing", async () => {
    let bad = 1;
    await collector({ fetchDay: async (s, d) => result(s, d, rows.filter((r) => r.date === d)), runSkill: async () => (bad-- > 0 ? { ok: false, error: drift() } : { ok: true, output: page }) }).round();
    expect(filed).toEqual([]);
  });
});

describe("pages", () => {
  const page = { price: { text: "50 kr", minDKK: 50, maxDKK: 50, free: false }, address: "Planted Gade 1", point: { lat: 55.6, lng: 12.5 }, text: "Whole text." };
  const days = (rows: Item[]) => async (s: Source, d: string) => result(s, d, rows.filter((r) => r.date === d));
  const A = row({ id: "a", date: "2026-12-03" });
  const B = row({ id: "b", date: "2026-12-02" });

  test("each event in scope is read once, the earliest first", async () => {
    const asked: string[][] = [];
    const out = row({ id: "out", date: "2026-12-02", categories: ["Yoga"] });
    const c = collector({ fetchDay: days([A, B, out]), runSkill: async (_s, argv) => (asked.push(argv), { ok: true, output: page }) });
    await c.round();
    await c.round();
    expect(asked).toEqual([["event", "show", "--url", B.url!], ["event", "show", "--url", A.url!]]);
    expect(store.rows("2026-12-03")[0]).toMatchObject({
      id: "a", point: { lat: 55.6, lng: 12.5 }, page: { priceText: "50 kr", priceMin: 50, priceMax: 50, free: false, description: "Whole text.", text: "Whole text.", address: "Planted Gade 1" },
    });
  });
  test("brugbyen's short text and days are kept too", async () => {
    const r = row({ id: "b", source: "brugbyen", date: "2026-12-03" });
    const listed = [{ date: "2026-12-03", time: "10:00", endTime: null }];
    await collector({ sources: ["brugbyen"], fetchDay: days([r]), runSkill: async () => ({ ok: true, output: { ...page, description: "Short.", days: listed } }) }).round();
    expect(store.rows("2026-12-03")[0]!.page).toMatchObject({ description: "Short.", text: "Whole text.", days: listed });
  });
  test("other sources have none to read", async () => {
    let n = 0;
    await collector({ sources: ["absalon"], fetchDay: days([row({ id: "x", source: "absalon", date: "2026-12-02" })]), runSkill: async () => (n++, { ok: true, output: page }) }).round();
    expect(n).toBe(0);
  });
  test("a page taken down is no Drift, and is asked for again after a day", async () => {
    const errors: SourceError[] = [{ ...drift("hvaskerder:brugbyen:GET /det-sker/{slug}:http::404") }, { kind: "input", code: 2, message: "has no event", command: "event show" }];
    let n = 0;
    const c = collector({ fetchDay: days([A, B]), runSkill: async () => (n < 2 ? { ok: false, error: errors[n++]! } : (n++, { ok: true, output: page })) });
    await c.round();
    time += 23 * 3600_000;
    await c.round();
    expect(n).toBe(2);
    expect(filed).toEqual([]);
    expect(logs.find(([e]) => e === "pages_read")![1]).toMatchObject({ read: 0, gone: 2, failed: 0 });
    time += 3600_000;
    await c.round();
    expect(n).toBe(4);
    expect(store.rows("2026-12-03")[0]!.page).toMatchObject({ priceMin: 50 });
  });
  test("a page that drifts is asked for again after a day (one alone is no issue)", async () => {
    let bad = true;
    const c = collector({ fetchDay: days([A]), runSkill: async () => (bad ? { ok: false, error: drift() } : { ok: true, output: page }) });
    await c.round();
    expect(filed).toHaveLength(0);
    expect(unread()).toHaveLength(1);
    bad = false;
    await c.round();
    expect(unread()).toHaveLength(1);
    time += 23 * 3600_000;
    await c.round();
    expect(unread()).toHaveLength(1);
    time += 3600_000;
    await c.round();
    expect(unread()).toHaveLength(0);
  });
  test("three in a row that cannot be read end the source's reading for an hour, and others come first then", async () => {
    const asked: string[] = [];
    const many = Array.from({ length: 5 }, (_, i) => row({ id: `p${i}`, url: `https://example.test/p${i}`, date: "2026-12-02" }));
    const c = collector({ fetchDay: days(many), runSkill: async (_s, argv) => (asked.push(argv[3]!.slice(-2)), asked.at(-1)! < "p3" ? { ok: false, error: { ...network, command: "event show" } } : { ok: true, output: page }) });
    await c.round();
    await c.round();
    expect(asked).toEqual(["p0", "p1", "p2"]);
    time += 3600_000;
    await c.round();
    expect(asked).toEqual(["p0", "p1", "p2", "p3", "p4"]);
  });
  test("days that are due interrupt the reading", async () => {
    const many = Array.from({ length: 5 }, (_, i) => row({ id: `p${i}`, date: "2026-12-02" }));
    let n = 0;
    const c = collector({ fetchDay: days(many), runSkill: async () => (++n === 2 && (time = Date.parse("2026-12-01T13:00:00+01:00")), { ok: true, output: page }) });
    await c.round();
    expect(n).toBe(2);
    await c.round();
    expect(n).toBe(5);
    expect(logs.filter(([e]) => e === "day_collected")).toHaveLength(DAYS + 1 + 2);
  });
  test("a restart in the middle goes on with the pages left", async () => {
    const many = Array.from({ length: 5 }, (_, i) => row({ id: `p${i}`, date: "2026-12-02" }));
    let n = 0;
    const first = collector({ fetchDay: days(many), runSkill: async () => (++n === 2 && first.stop(), { ok: true, output: page }) });
    await first.round();
    expect(n).toBe(2);
    await collector({ fetchDay: days(many), runSkill: async () => (n++, { ok: true, output: page }) }).round();
    expect(n).toBe(5);
  });
});

describe("organisers' pages", () => {
  const HOME = "https://planted.test/trine-therkelsen-juleminder/";
  const LLM = { baseUrl: "https://llm.example.test/v1", apiKey: "planted", model: "planted-model" };
  const ANALYSIS = { category: "koncert" as const, subcategory: null, forKids: false, minAge: null, maxAge: null, adultsOnly: false, free: null, lowestPrice: null, language: "none" as const, outdoor: null, belongs: true, reason: "", startTime: null };
  const QUOTE = "Bemærk: Grundet sygdom er denne koncert desværre aflyst.";
  const YES: HomeAnswer = { showings: ["2026-12-01 14:00"], quote: QUOTE, about: "event" };
  const said = (note: string) => `<html><head><title>Trine Therkelsen | Planted Hall</title></head><body><p>01. december 2026 KL. 14.00</p><p>${note}</p></body></html>`;
  const html = (page: string) => new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
  const rows = [row({ id: "trine", date: "2026-12-01", title: "Trine Therkelsen: Juleminder", time: "14:00" }), row({ id: "other", date: "2026-12-01", title: "Planted Other" }), row({ id: "fb", date: "2026-12-01", title: "Planted Facebook" })];
  const setUp = (o: Partial<CollectorOptions> & { page: () => Response; answer?: () => HomeAnswer }) => {
    const asked: string[] = [], questions: string[] = [];
    const c = collector({
      fetchDay: async (s, d) => result(s, d, rows.filter((r) => r.date === d)),
      runSkill: async (_s, argv) => ({ ok: true, output: { home: argv[3] === rows[2]!.url ? "https://www.facebook.com/events/1" : HOME } }),
      fetch: (async (url: string) => (asked.push(url), o.page())) as unknown as typeof fetch,
      llm: LLM,
      ask: async () => ({ analysis: ANALYSIS, tokens: 1 }),
      askHome: async (_llm, input) => (questions.push(input), { ...(o.answer ?? (() => YES))(), tokens: 700 }),
      ...o,
    });
    return { c, asked, questions };
  };
  const cancelled = () => store.rows("2026-12-01").map((r) => [r.id, r.homeCancelled ?? false]);

  test("#154: each one due is read once for all its rows; one about the event with a cancel word is put to the model, whose yes drops the date", async () => {
    let page = () => html(said(QUOTE));
    const { c, asked, questions } = setUp({ page: () => page() });
    await c.round();
    expect(asked).toEqual([HOME]);
    expect(questions).toHaveLength(1);
    expect(questions[0]).toStartWith("Event: Trine Therkelsen: Juleminder\nDate: 2026-12-01 (Tuesday, 1 December 2026)\nStart: 14:00\n");
    expect(cancelled()).toEqual([["trine", true], ["other", false], ["fb", false]]);
    expect(logs).toContainEqual(["home_cancelled", { title: "Trine Therkelsen: Juleminder", date: "2026-12-01", url: HOME, quote: QUOTE }]);
    expect(logs).toContainEqual(["homes_read", { read: 1, failed: 0, cancelled: 1, asked: 1, tokens: 700, requests: 1 }]);
    // read again after 3 hours: the same question is not asked again
    time += 3 * 3600_000;
    await c.round();
    expect([asked.length, questions.length]).toEqual([2, 1]);
    expect(cancelled()[0]).toEqual(["trine", true]);
    // one that cannot be read keeps what it said, and is no issue
    time += 3 * 3600_000;
    page = () => new Response("", { status: 503 });
    await c.round();
    expect(asked).toHaveLength(3);
    expect(cancelled()[0]).toEqual(["trine", true]);
    expect(filed).toEqual([]);
    // one with no cancel word is not asked, and says it goes ahead
    time += 3 * 3600_000;
    page = () => html(said("Kom og hør."));
    await c.round();
    expect(questions).toHaveLength(1);
    expect(store.rows("2026-12-01")[0]).not.toHaveProperty("homeCancelled");
  });
  test("nothing cancelled, a condition, or the event in words the page does not have drops nothing", async () => {
    for (const answer of [{ ...YES, quote: "", about: "none" as const }, { ...YES, about: "condition" as const }, { ...YES, quote: "Koncerten er aflyst." }]) {
      store.close();
      store = new Store(":memory:");
      await setUp({ page: () => html(said(QUOTE)), answer: () => answer }).c.round();
      expect(cancelled()[0]).toEqual(["trine", false]);
    }
  });
  test("without the model no page is read, and what it said before drops nothing: removing its key undoes a wrong verdict", async () => {
    await setUp({ page: () => html(said(QUOTE)) }).c.round();
    expect(cancelled()[0]).toEqual(["trine", true]);
    const off = setUp({ page: () => html(said(QUOTE)), llm: null });
    await off.c.round();
    expect([off.asked, off.questions]).toEqual([[], []]);
    expect(cancelled()[0]).toEqual(["trine", false]);
  });
  test("a failed question keeps what was said, three in a row leave the model alone for an hour", async () => {
    let down = false;
    const { c, questions } = setUp({ page: () => html(said(QUOTE)), answer: () => { if (down) throw new Error("LLM answered 500"); return YES; } });
    await c.round();
    expect(cancelled()[0]).toEqual(["trine", true]);
    // three more events of the page, and the model is down
    down = true;
    const more = [1, 2, 3].map((k) => row({ id: `more${k}`, date: "2026-12-01", title: `Trine Therkelsen: Juleminder ${k}`, time: "14:00" }));
    rows.push(...more);
    time += 3 * 3600_000;
    await c.round();
    expect(questions).toHaveLength(1 + 3);
    expect(logs.filter(([e]) => e === "home_ask_failed")).toHaveLength(3);
    expect(logs.at(-1)).toMatchObject(["homes_read", { asked: 3, stopped: true }]);
    expect(cancelled()[0]).toEqual(["trine", true]);
    time += 30 * 60_000;
    await c.round();
    expect(questions).toHaveLength(4);
    // after the hour, the one it stopped at is asked; the two that failed are asked when their page is read again
    down = false;
    time += 31 * 60_000;
    await c.round();
    expect(questions).toHaveLength(5);
    time += 3 * 3600_000;
    await c.round();
    expect(questions).toHaveLength(7);
    expect(cancelled().filter(([, v]) => v)).toHaveLength(4);
    expect(filed).toEqual([]);
    rows.splice(3);
  });
  test("a changed page whose question fails a third time in a row shows the event too", async () => {
    let [note, down] = [QUOTE, false];
    const { c } = setUp({ page: () => html(said(note)), answer: () => { if (down) throw new Error("LLM answered 500"); return YES; } });
    rows.push(...[1, 2].map((k) => row({ id: `more${k}`, date: "2026-12-01", title: `Trine Therkelsen: Juleminder ${k}`, time: "14:00" })));
    await c.round();
    expect(cancelled().filter(([, v]) => v)).toHaveLength(3);
    [note, down] = ["Opdatering: Koncerten er alligevel ikke aflyst, den gennemføres som planlagt.", true];
    time += 3 * 3600_000;
    await c.round();
    expect(logs.at(-1)).toMatchObject(["homes_read", { asked: 3, stopped: true }]);
    expect(cancelled().filter(([, v]) => v)).toEqual([]);
    rows.splice(3);
  });
  test("a changed page whose question fails shows the event: a yes of the old page is not kept, and it is asked again when next read", async () => {
    let [note, down] = [QUOTE, false];
    const { c, questions } = setUp({ page: () => html(said(note)), answer: () => { if (down) throw new Error("LLM answered no verdict"); return YES; } });
    await c.round();
    expect(cancelled()[0]).toEqual(["trine", true]);
    [note, down] = ["Opdatering: Koncerten er alligevel ikke aflyst, den gennemføres som planlagt.", true];
    for (let i = 0; i < 4; i++) {
      time += 3 * 3600_000;
      await c.round();
      expect(cancelled()[0]).toEqual(["trine", false]);
    }
    expect(questions).toHaveLength(1 + 3);
    expect(logs.filter(([e]) => e === "home_ask_failed").at(-1)).toMatchObject(["home_ask_failed", { gaveUp: true }]);
  });
});

describe("places", () => {
  const at = (address: string) => row({ source: "absalon", date: "2026-12-02", address });
  const days = (rows: Item[]) => async (s: Source, d: string) => result(s, d, rows.filter((r) => r.date === d));
  const POINT = { lat: 55.6642, lng: 12.5118 };

  test("are looked for once the sources are done, and again only when something has changed", async () => {
    const asked: string[] = [];
    let rows = [at("Planted Gade 1")];
    const c = collector({ sources: ["absalon"], fetchDay: (s, d) => days(rows)(s, d), geocode: async (_, q) => (asked.push(q.key), { point: POINT, by: "nominatim" }) });
    await c.round();
    await c.round();
    expect(asked).toEqual(["a:planted gade 1"]);
    rows = [at("Planted Gade 1"), at("Planted Gade 2")];
    time = Date.parse("2026-12-01T13:00:00+01:00");
    await c.round();
    expect(asked).toEqual(["a:planted gade 1", "a:planted gade 2"]);
    expect(store.places().get("a:planted gade 2")).toEqual(POINT);
  });
  test("a geocoder that cannot be asked is left alone for an hour", async () => {
    let n = 0;
    const c = collector({ sources: ["absalon"], fetchDay: days([1, 2, 3].map((k) => ({ ...at(`Planted Gade ${k}`), source: "absalon" as const }))), geocode: async () => { if (++n <= 3) throw new Error("planted 429"); return { point: POINT, by: "nominatim" }; } });
    await c.round();
    await c.round();
    expect(n).toBe(3);
    expect(logs.find(([e]) => e === "places_failed")![1]).toEqual({ message: "planted 429" });
    time += 3600_000;
    await c.round();
    expect(n).toBe(6);
  });
  test("the pause holds from one looking to the next", async () => {
    const asked: number[] = [];
    let n = 1;
    const c = collector({ sources: ["absalon"], geocodePauseMs: 40, fetchDay: (s, d) => days(Array.from({ length: n }, (_, k) => at(`Planted Gade ${k + 1}`)))(s, d), geocode: async () => (asked.push(performance.now()), null) });
    await c.round();
    for (const hour of ["13", "16"]) {
      n++;
      time = Date.parse(`2026-12-01T${hour}:00:00+01:00`);
      await c.round();
    }
    expect(asked).toHaveLength(3);
    for (const i of [1, 2]) expect(asked[i]! - asked[i - 1]!).toBeGreaterThanOrEqual(30);
  });
  test("those nobody knew are kept in one issue, which follows the list and closes with it", async () => {
    let rows: Item[] = [row({ id: "a1", source: "absalon", date: "2026-12-02", address: undefined, venue: "Planted Venue" }), row({ id: "a2", source: "absalon", date: "2026-12-02", address: undefined, venue: "Known Venue", title: "Another evening" })];
    const c = collector({ sources: ["absalon"], fetchDay: (s, d) => days(rows)(s, d), geocode: async (_, q) => (q.key === "n:known venue" ? { point: POINT, by: "nominatim" } : null) });
    await c.round();
    await c.round();
    expect(kept).toHaveLength(1);
    expect(kept[0]![0]).toBe("pins");
    expect(kept[0]![1]).toContain("`n:planted venue`: `Planted Venue`");
    expect(kept[0]![1]).not.toContain("nown");
    rows = rows.slice(1);
    time = Date.parse("2026-12-01T13:00:00+01:00");
    await c.round();
    expect(kept.slice(1)).toEqual([["pins", null]]);
  });
  test("an issue GitHub did not take is tried again after an hour, not at each source's turn", async () => {
    let up = false, n = 0;
    const c = collector({ sources: ["absalon"], fetchDay: days([at("Planted Gade 1")]), filer: { file: async () => "created", resolve: async () => 0, keep: async () => (n++, up) } });
    for (let i = 0; i < 3; i++) await c.round();
    expect(n).toBe(1);
    up = true;
    time += 3600_000;
    for (let i = 0; i < 3; i++) await c.round();
    expect(n).toBe(2);
  });
  test("a slow geocoder holds back no source", async () => {
    let days = 0;
    const c = collector({ sources: ["absalon"], fetchDay: async (s, d) => (days++, result(s, d, d === "2026-12-02" ? [at("Planted Gade 1")] : [])), geocode: () => new Promise(() => {}), tickMs: 1 });
    void c.run();
    await Bun.sleep(30);
    time = Date.parse("2026-12-01T13:00:00+01:00");
    await Bun.sleep(30);
    expect(days).toBe(DAYS + 1 + 2);
    c.stop();
  });
});

describe("run", () => {
  test("a source that threw waits an hour, the others go on, and it ends when stopped", async () => {
    const n = { kultunaut: 0, absalon: 0 } as Record<string, number>;
    const c = collector({
      sources: ["kultunaut", "absalon"],
      fetchDay: async (s, d) => {
        n[s]!++;
        if (s === "kultunaut" && n[s] === 1) throw new Error("planted");
        return result(s, d, []);
      },
      tickMs: 1,
    });
    const running = c.run();
    await Bun.sleep(30);
    expect(n).toEqual({ kultunaut: 1, absalon: DAYS + 1 });
    expect(logs.find(([e]) => e === "source_failed")![1]).toEqual({ source: "kultunaut", message: "planted" });
    time += 3600_000 - 1;
    await Bun.sleep(30);
    expect(n.kultunaut).toBe(1);
    time += 1;
    await Bun.sleep(30);
    expect(n.kultunaut).toBe(1 + DAYS + 1);
    c.stop();
    await running;
  });
  test("a slow source holds back no other", async () => {
    let absalon = 0;
    const c = collector({ sources: ["kultunaut", "absalon"], fetchDay: (s, d) => (s === "kultunaut" ? new Promise(() => {}) : (absalon++, Promise.resolve(result(s, d, [])))), tickMs: 1 });
    void c.run();
    await Bun.sleep(20);
    time = Date.parse("2026-12-01T13:00:00+01:00");
    await Bun.sleep(20);
    expect(absalon).toBe(DAYS + 1 + 2);
    c.stop();
  });
  test("a filer that fails stops no later report", async () => {
    let n = 0;
    const c = collector({ filer: { file: async (r) => { if (++n === 1) throw new Error("planted"); filed.push(r); return "created"; }, keep: async () => true, resolve: async () => 0 }, fetchDay: async (s, d) => result(s, d, [], [drift(), drift(FP + "2")]) });
    await c.round();
    time = Date.parse("2026-12-01T13:00:00+01:00");
    await c.round();
    expect(filed.map((r) => r.fingerprint)).toEqual([FP + "2"]);
  });
});

describe("analysis", () => {
  const LLM = { baseUrl: "https://llm.example.test/v1", apiKey: "planted", model: "planted-model" };
  const ANSWER = { category: "koncert" as const, subcategory: null, forKids: false, minAge: null, maxAge: null, adultsOnly: false, free: null, lowestPrice: null, language: "none" as const, outdoor: null, belongs: true, reason: "", startTime: null };
  const oneEvent = (s: Source, d: string) => result(s, d, d === "2026-12-02" ? [row({ id: "kultunaut:1", source: s, date: d, title: "Planted jazz" })] : []);
  test("asks for each event once the sources are done, and not again until the store changes", async () => {
    let asked = 0;
    const c = collector({ fetchDay: async (s, d) => oneEvent(s, d), llm: LLM, ask: async () => (asked++, { analysis: ANSWER, tokens: 1 }) });
    await c.round();
    expect(asked).toBe(1);
    expect(logs.find(([e]) => e === "analysed")?.[1]).toEqual({ asked: 1, answered: 1, tokens: 1, left: 0 });
    await c.round();
    await c.round();
    expect(asked).toBe(1);
  });
  test("is off without an LLM", async () => {
    let asked = 0;
    await collector({ fetchDay: async (s, d) => oneEvent(s, d), llm: null, ask: async () => (asked++, { analysis: ANSWER, tokens: 1 }) }).round();
    expect(asked).toBe(0);
  });
  test("an endpoint that fails is left alone for an hour; failing twice files `analyse`, working again resolves it", async () => {
    let down = true;
    const c = collector({ fetchDay: async (s, d) => result(s, d, d === "2026-12-02" ? [1, 2, 3].map((k) => row({ source: s, date: d, title: `Planted ${k}` })) : []), llm: LLM, ask: async () => { if (down) throw new Error("LLM answered 401"); return { analysis: ANSWER, tokens: 1 }; } });
    await c.round();
    expect(logs.filter(([e]) => e === "analyse_stopped")).toHaveLength(1);
    await c.round();
    expect(logs.filter(([e]) => e === "analyse_stopped")).toHaveLength(1);
    time += 61 * 60_000;
    await c.round();
    expect(filed).toEqual([expect.objectContaining({ source: "analyse", kind: "failed" })]);
    down = false;
    time += 61 * 60_000;
    await c.round();
    expect(resolved).toContain("analyse");
  });
});

describe("past days", () => {
  test("are archived before their rows are pruned; when archiving fails, nothing is pruned", async () => {
    store.saveDay("kultunaut", "2026-11-30", [row({ id: "a", date: "2026-11-30", title: "Planted past" })], "2026-11-30T03:00:00.000Z");
    const archiveDay = store.archiveDay.bind(store);
    store.archiveDay = () => { throw new Error("planted"); };
    await collector({}).round();
    expect(store.rowsFrom("2026-11-30").map((r) => r.id)).toEqual(["a"]);
    store.archiveDay = archiveDay;
    await collector({}).round();
    expect(store.rowsFrom("2026-11-30")).toEqual([]);
    expect(store.archived("2026-11-30").map((k) => k.event.title)).toEqual(["Planted past"]);
  });
});
