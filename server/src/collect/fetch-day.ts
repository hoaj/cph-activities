/**
 * fetchDay(source, date, opts): one source, one day, normalised. Each call runs the skill's own `run()`
 * in-process (decision on hoaj/hvaskerder#23) with fixed broad arguments, then maps the rows to Item.
 * A failing source never throws: the result says what failed, so a caller can keep its last good data.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { City } from "../../cities/city";
import type { CityId } from "../../../skills/cities";
import KBH from "../../cities/kbh";
import { dedupe } from "./normalise";
import { itemsOf } from "./sources";
import { everyEvent } from "./sources/source";
import { FOLKETEATRET_BOOKING } from "./sources/teaterbilletter";
import { AUDIENCES } from "./types";
import type { Audience, Item, Source } from "./types";

/** What a skill's runtime needs to run a command. Loosely typed on purpose: each skill has its own copy. */
interface SkillApp {
  run: (argv: string[], app: unknown) => Promise<{ output: any; code: number }>;
  site: unknown;
  operations: unknown;
  commands: { name: string; args: { shape: Record<string, unknown> } }[];
}
/** The skills sit in this repo's `skills/`; each is imported by path, with its own node_modules, or in the server's image one they share (scripts/install-skills.ts). */
async function load(skill: Skill): Promise<SkillApp> {
  const src = `../../../skills/${skill}/cli/src`;
  const [main, site, registry] = await Promise.all([import(`${src}/main`), import(`${src}/site`), import(`${src}/registry`)]);
  return { run: main.run, site: site.default, operations: registry.operations, commands: registry.commands };
}
/**
 * A skill a source's day also asks, besides its own: Understory, the booking system behind Absalon's sold-out times;
 * Billetten and Folketeatret's Tixly shop, the ticket systems behind teaterbilletter's.
 */
type Skill = Source | "understory" | "billetten" | "folketeatret";
/** Each source's extra skills, by name: each a subject of its own in the collector's issues. */
export const EXTRA_SKILL: Partial<Record<Source, Exclude<Skill, Source>[]>> = { absalon: ["understory"], teaterbilletter: ["billetten", "folketeatret"] };
/** Folkehuset Absalon's company at Understory. */
const ABSALON_COMPANY = "9cb90a4674d340d1962b92603c06db31";
const apps = new Map<Skill, Promise<SkillApp>>();
const appOf = (source: Skill) => {
  if (!apps.has(source)) apps.set(source, load(source));
  return apps.get(source)!;
};

/**
 * A fetch handed in replaces the skill's own, which sends its Chrome's user-agent and an accept-language where a request
 * names none (#111): without them the server's requests said `Bun/…`, which parkrun.dk refuses with 403. The skill's own
 * runtime adds them here too, so the server sends what the CLI and its daily check send.
 */
async function browserLike(skill: Skill, f: typeof fetch, env: Record<string, string | undefined>): Promise<typeof fetch> {
  const h = await import(`../../../skills/${skill}/cli/src/runtime/browser-headers`);
  return h.withBrowserHeaders(f, h.defaultSources(env)) as typeof fetch;
}

/** A command that covers several cities is asked for this one (`--city`, skills/cities.ts); one of a single city has no such flag. */
const forCity = (app: SkillApp, argv: string[], city: CityId): string[] =>
  "city" in (app.commands.find((c) => c.name === `${argv[0]} ${argv[1]}`)?.args.shape ?? {}) ? [...argv, "--city", city] : argv;

/** Per-call injection: the collector hands in a counting fetch and its own state directory. */
export interface FetchDayDeps {
  /** Replaces the skill's network fetch (to count or fake upstream requests). */
  fetch?: typeof fetch;
  /** Added to the skill's environment. Billetto reads SITE_CLI_CHROME from process.env instead. */
  env?: Record<string, string | undefined>;
  /** Parent of each skill's SITE_CLI_HOME (`<stateRoot>/<source>`). Default: a folder in the OS temp dir. */
  stateRoot?: string;
  /** Receives the skills' progress notes (default: dropped). */
  note?: (msg: string) => void;
  /** Pauses between a skill's retries of a 5xx or 429 (its default: 500 and 1500 ms). */
  retryDelays?: number[];
  /** Replaces a skill's page read (facebook's events tab, read in Chrome): what Chrome saw on the page, for tests. */
  pageRead?: (url: string, contract: unknown) => Promise<{ status: number; html: string; answers: { url: string; status: number; text: string }[] }>;
}

export interface FetchDayOptions {
  /** Whose day. Default: Copenhagen. */
  city?: City;
  /** brugbyen only: one call for this audience group. Default: all three, merged. */
  audience?: Audience;
  /** Give up on a call after this long (default 120 s). */
  timeoutMs?: number;
  deps?: FetchDayDeps;
  /** One visit of a source (the collector's), shared by the fetches of its dates: see `Visit`. */
  visit?: Visit;
}

/**
 * The dates one visit of a source fetches with one call (#299): those after today, which is asked alone, since many
 * skills call an answer that takes in today incomplete, and that would hold for every date of it. A source asked with one call for a date (`--from D --to D`, every
 * venue built by add-site) is asked once, from the visit's first date to its last, and each date keeps its own events of
 * that answer, instead of the same list once a date. When that answer fails, or fills its `--limit` (so it may
 * lack the last dates), the visit fetches each date on its own (`perDate`).
 */
export interface Visit {
  dates: string[];
  answer?: { from: string; to: string; output: any };
  perDate?: boolean;
}
export type SourceErrorKind = "drift" | "network" | "input" | "session" | "bug" | "timeout";
export interface SourceError {
  kind: SourceErrorKind;
  /** The skill's exit code (3 drift, 5 network, 2 input, 4 session, 1 bug); 0 for a timeout. */
  code: number;
  message: string;
  /** Drift only: `plugin:skill:operation:class:path:code`. File one issue titled with it. */
  fingerprint?: string;
  /** The command that failed, e.g. "event list --group børn". */
  command: string;
}

export interface DayFetch {
  source: Source;
  date: string;
  /** true when every call of this fetch succeeded. */
  ok: boolean;
  /** false when the source's answer says that rows are missing, so what it lacks is not gone. */
  complete: boolean;
  items: Item[];
  errors: SourceError[];
  /** Failed calls of the extra skill (EXTRA_SKILL), which the day does without: its rows are kept, without what that skill adds. */
  warnings: SourceError[];
  /** The extra skills (EXTRA_SKILL) this fetch called: one it did not call has not been tested. */
  asked: string[];
  /** Rows before dedupe, summed over the calls. */
  rawCount: number;
  /** The rows the source's answer says it could not read (its `unreadable`, migogkbh's `skipped.unreadable`), the most of its calls; 0 when it does not count them. */
  unreadable: number;
  /** How many `run()` calls this fetch made. */
  calls: number;
}

const ERROR_KINDS: Record<number, SourceErrorKind> = { 1: "bug", 2: "input", 3: "drift", 4: "session", 5: "network" };

interface Call {
  /** argv for the skill's run(). */
  argv: string[];
  /** Turns the skill's output into items for this call. */
  into: (output: any) => void;
  /** Another skill than the source's own (EXTRA_SKILL): its failure is a warning, and its answer never makes the day incomplete. */
  skill?: Skill;
}

export async function fetchDay(source: Source, date: string, opts: FetchDayOptions = {}): Promise<DayFetch> {
  const deps = opts.deps ?? {};
  const city = opts.city ?? KBH;
  const def = city.sources[source]!;
  const result: DayFetch = { source, date, ok: true, complete: true, items: [], errors: [], warnings: [], asked: [], rawCount: 0, unreadable: 0, calls: 0 };
  const collected: Item[] = [];
  const raw = (output: any, ...lists: string[]) => {
    result.rawCount += lists.reduce((n, k) => n + (Array.isArray(output?.[k]) ? output[k].length : 0), 0);
  };
  const unreadable = (output: any) => {
    result.unreadable = Math.max(result.unreadable, Number(output?.unreadable ?? output?.skipped?.unreadable ?? 0) || 0);
  };

  const calls: Call[] = [];
  /** Calls that need the first calls' answers, run after them. */
  const noThen = (): Call[] => [];
  let then = noThen;
  /** Runs after every call: for a source whose rows need two calls' answers. */
  const noFinish = () => {};
  let finish = noFinish;
  const D = date;
  switch (source) {
    case "brugbyen":
      for (const g of opts.audience ? [opts.audience] : AUDIENCES) {
        calls.push({ argv: ["event", "list", "--from", D, "--limit", "200", "--group", g], into: (o) => { raw(o, "events"); collected.push(...itemsOf(source, o, D, g)); } });
      }
      break;
    case "teaterbilletter": {
      // teaterbilletter never says a show is sold out; its ticket systems do: Billetten's calendar, by eventNo, and the
      // booking page of each Folketeatret production that day, whose ids are in the shows' bookingUrl
      let shows: any;
      let billetten: any[] | undefined;
      let tixly: any[] | undefined;
      calls.push({ argv: ["show", "list", "--from", D, "--limit", "300"], into: (o) => { raw(o, "shows"); shows = o; } });
      calls.push({ skill: "billetten", argv: ["availability", "list", "--from", D, "--to", D, "--limit", "2000"], into: (o) => { billetten = o?.shows; } });
      then = () => {
        const ids = new Set<string>();
        for (const s of shows?.shows ?? []) {
          const id = s.date === D ? FOLKETEATRET_BOOKING.exec(s.bookingUrl ?? "")?.[1] : undefined;
          if (id) ids.add(id);
        }
        if (!ids.size) return [];
        return [{ skill: "folketeatret", argv: ["show", "list", ...[...ids].flatMap((id) => ["--production", id])], into: (o) => { tixly = o?.shows; } }];
      };
      finish = () => { if (shows) collected.push(...itemsOf(source, shows, D, billetten, tixly)); };
      break;
    }
    case "absalon": {
      // each event names its Understory experiences; Understory says which of their times are sold out
      let events: any;
      let slots: any[] | undefined;
      calls.push({ argv: ["event", "list", "--from", D, "--limit", "300"], into: (o) => { raw(o, "events"); events = o; } });
      calls.push({ skill: "understory", argv: ["availability", "list", "--company", ABSALON_COMPANY, "--from", D, "--to", D, "--limit", "1000"], into: (o) => { slots = o?.slots; } });
      finish = () => { if (events) collected.push(...itemsOf(source, events, D, slots)); };
      break;
    }
    case "facebook":
      // read page by page by the collector, never by the day (./facebook.ts)
      break;
    default: {
      const argv = (def.command ?? everyEvent)(D);
      // "event list" answers `events`, "show list" `shows`
      calls.push({ argv, into: (o) => { raw(o, `${argv[0]}s`); collected.push(...itemsOf(source, o, D)); } });
    }
  }

  // one call for a date answers every date of the visit (Visit)
  const visit = opts.visit;
  const once = visit?.dates.includes(D) && !visit.perDate && !def.perDate && calls.length === 1 && then === noThen && finish === noFinish && calls[0]!.argv.includes("--to") ? calls[0]! : undefined;
  const own = () => dedupe(collected.filter((i) => i.date === D));
  let range: { from: string; to: string } | undefined;
  if (once && visit) {
    if (visit.answer && visit.answer.from <= D && D <= visit.answer.to) {
      once.into(visit.answer.output);
      if (visit.answer.output?.complete === false) result.complete = false;
      unreadable(visit.answer.output);
      result.items = own();
      return result;
    }
    const to = visit.dates.reduce((a, b) => (b > a ? b : a), D);
    if (to > D) {
      range = { from: D, to };
      const at = once.argv.indexOf("--to");
      once.argv[at + 1] = to;
      const into = once.into;
      once.into = (o) => { visit.answer = { ...range!, output: o }; into(o); };
    }
  }

  let app: SkillApp;
  try {
    app = await appOf(source);
  } catch (e) {
    apps.delete(source);
    return { ...result, ok: false, errors: [{ kind: "bug", code: 1, command: "import", message: `could not load the ${source} skill: ${(e as Error).message}` }] };
  }

  // a visit that already asks date by date has had its one call fail: a source's long pause is not waited out again for each date
  const retryDelays = opts.visit?.perDate ? undefined : deps.retryDelays;
  const skillDeps = async (skill: Skill) => {
    const env = { ...process.env, ...deps.env, SITE_CLI_HOME: join(deps.stateRoot ?? join(tmpdir(), "hvaskerder-state"), skill), SITE_CLI_NONINTERACTIVE: "1" };
    return {
      env,
      note: deps.note ?? (() => {}),
      ...(deps.fetch ? { fetch: await browserLike(skill, deps.fetch, env) } : {}),
      ...(retryDelays ? { retryDelays } : {}),
    };
  };
  const timeoutMs = opts.timeoutMs ?? 120_000;

  const runCall = async (c: Call) => {
    result.calls++;
    const command = (c.skill ? `${c.skill} ` : "") + c.argv.slice(0, 2).join(" ") + (c.argv.includes("--group") ? ` --group ${c.argv[c.argv.indexOf("--group") + 1]}` : "");
    const errors = c.skill ? result.warnings : result.errors;
    if (c.skill && !result.asked.includes(c.skill)) result.asked.push(c.skill);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      let a = app;
      if (c.skill) {
        try {
          a = await appOf(c.skill);
        } catch (e) {
          apps.delete(c.skill);
          throw new Error(`could not load the ${c.skill} skill: ${(e as Error).message}`);
        }
      }
      const run = a.run(forCity(a, c.argv, city.id), { site: a.site, operations: a.operations, commands: a.commands, deps: await skillDeps(c.skill ?? source) });
      const timeout = new Promise<"timeout">((res) => { timer = setTimeout(() => res("timeout"), timeoutMs); });
      const r = await Promise.race([run, timeout]);
      if (r === "timeout") {
        errors.push({ kind: "timeout", code: 0, command, message: `${c.skill ?? source} ${c.argv.slice(0, 2).join(" ")} took longer than ${timeoutMs} ms` });
      } else if (r.code !== 0) {
        // the envelope's kind, never `instanceof`: each skill carries its own copy of the runtime
        const e = r.output?.error ?? {};
        errors.push({ kind: ERROR_KINDS[r.code] ?? "bug", code: r.code, command, message: String(e.message ?? "no message"), ...(e.fingerprint ? { fingerprint: String(e.fingerprint) } : {}) });
      } else {
        if (r.output?.complete === false && !c.skill) result.complete = false;
        if (!c.skill) unreadable(r.output);
        c.into(r.output);
      }
    } catch (e) {
      errors.push({ kind: "bug", code: 1, command, message: (e as Error).message });
    } finally {
      clearTimeout(timer);
    }
  };
  await Promise.all(calls.map(runCall));
  await Promise.all(then().map(runCall));
  finish();

  if (range && visit) {
    const at = calls[0]!.argv.indexOf("--limit");
    const full = at >= 0 && result.rawCount >= Number(calls[0]!.argv[at + 1]);
    if (result.errors.length || full) {
      // this visit asks date by date
      visit.answer = undefined;
      visit.perDate = true;
      const alone = await fetchDay(source, date, { ...opts, visit: undefined, deps: { ...deps, retryDelays: undefined } });
      return { ...alone, calls: alone.calls + result.calls };
    }
    result.items = own();
    return result;
  }
  result.items = dedupe(collected);
  result.ok = result.errors.length === 0;
  return result;
}

/**
 * One command of a skill, run in this process with the same env and counting `fetch` as `fetchDay`: for
 * what is no day's rows, such as one event's page (`event show`). Never throws.
 */
export async function runSkill(source: Source, argv: string[], deps: FetchDayDeps = {}, timeoutMs = 60_000): Promise<{ ok: true; output: any } | { ok: false; error: SourceError }> {
  const command = argv.slice(0, 2).join(" ");
  const fail = (kind: SourceErrorKind, code: number, message: string, fingerprint?: string): { ok: false; error: SourceError } => ({ ok: false, error: { kind, code, command, message, ...(fingerprint ? { fingerprint } : {}) } });
  let app: SkillApp;
  try {
    app = await appOf(source);
  } catch (e) {
    apps.delete(source);
    return fail("bug", 1, `could not load the ${source} skill: ${(e as Error).message}`);
  }
  const env = { ...process.env, ...deps.env, SITE_CLI_HOME: join(deps.stateRoot ?? join(tmpdir(), "hvaskerder-state"), source), SITE_CLI_NONINTERACTIVE: "1" };
  const skillDeps = { env, note: deps.note ?? (() => {}), ...(deps.fetch ? { fetch: await browserLike(source, deps.fetch, env) } : {}), ...(deps.retryDelays ? { retryDelays: deps.retryDelays } : {}), ...(deps.pageRead ? { pageRead: deps.pageRead } : {}) };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const run = app.run(argv, { site: app.site, operations: app.operations, commands: app.commands, deps: skillDeps });
    const r = await Promise.race([run, new Promise<"timeout">((res) => { timer = setTimeout(() => res("timeout"), timeoutMs); })]);
    if (r === "timeout") return fail("timeout", 0, `${source} ${command} took longer than ${timeoutMs} ms`);
    if (r.code !== 0) {
      const e = r.output?.error ?? {};
      return fail(ERROR_KINDS[r.code] ?? "bug", r.code, String(e.message ?? "no message"), e.fingerprint ? String(e.fingerprint) : undefined);
    }
    return { ok: true, output: r.output };
  } catch (e) {
    return fail("bug", 1, (e as Error).message);
  } finally {
    clearTimeout(timer);
  }
}
