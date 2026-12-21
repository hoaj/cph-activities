/**
 * fetchDay(source, date, opts): one source, one day, normalised. Each call runs the skill's own `run()`
 * in-process (decision on hoaj/cph-activities#23) with fixed broad arguments, then maps the rows to Item.
 * A failing source never throws: the result says what failed, so a caller can keep its last good data.
 */
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as N from "./normalise";
import { AUDIENCES } from "./types";
import type { Audience, Item, Source } from "./types";

/** What a skill's runtime needs to run a command. Loosely typed on purpose: each skill has its own copy. */
interface SkillApp {
  run: (argv: string[], app: unknown) => Promise<{ output: any; code: number }>;
  site: unknown;
  operations: unknown;
  commands: unknown;
}
/** The skills sit in this repo's `skills/`; each is imported by path, with its own node_modules, or in the server's image one they share (scripts/install-skills.ts). */
const load = async (m: Promise<any>, s: Promise<any>, r: Promise<any>): Promise<SkillApp> => {
  const [main, site, registry] = await Promise.all([m, s, r]);
  return { run: main.run, site: site.default, operations: registry.operations, commands: registry.commands };
};
/**
 * A skill a source's day also asks, besides its own: Understory, the booking system behind Absalon's sold-out times;
 * Billetten and Folketeatret's Tixly shop, the ticket systems behind teaterbilletter's.
 */
type Skill = Source | "understory" | "billetten" | "folketeatret";
/** Each source's extra skills, by name: each a subject of its own in the collector's issues. */
export const EXTRA_SKILL: Partial<Record<Source, Exclude<Skill, Source>[]>> = { absalon: ["understory"], teaterbilletter: ["billetten", "folketeatret"] };
/** Folkehuset Absalon's company at Understory. */
const ABSALON_COMPANY = "9cb90a4674d340d1962b92603c06db31";
const LOADERS: Record<Skill, () => Promise<SkillApp>> = {
  kulturkbh: () => load(import("../../../skills/kulturkbh/cli/src/main"), import("../../../skills/kulturkbh/cli/src/site"), import("../../../skills/kulturkbh/cli/src/registry")),
  billetto: () => load(import("../../../skills/billetto/cli/src/main"), import("../../../skills/billetto/cli/src/site"), import("../../../skills/billetto/cli/src/registry")),
  kultunaut: () => load(import("../../../skills/kultunaut/cli/src/main"), import("../../../skills/kultunaut/cli/src/site"), import("../../../skills/kultunaut/cli/src/registry")),
  brugbyen: () => load(import("../../../skills/brugbyen/cli/src/main"), import("../../../skills/brugbyen/cli/src/site"), import("../../../skills/brugbyen/cli/src/registry")),
  teaterbilletter: () => load(import("../../../skills/teaterbilletter/cli/src/main"), import("../../../skills/teaterbilletter/cli/src/site"), import("../../../skills/teaterbilletter/cli/src/registry")),
  kglteater: () => load(import("../../../skills/kglteater/cli/src/main"), import("../../../skills/kglteater/cli/src/site"), import("../../../skills/kglteater/cli/src/registry")),
  absalon: () => load(import("../../../skills/absalon/cli/src/main"), import("../../../skills/absalon/cli/src/site"), import("../../../skills/absalon/cli/src/registry")),
  visitorservice: () => load(import("../../../skills/visitorservice/cli/src/main"), import("../../../skills/visitorservice/cli/src/site"), import("../../../skills/visitorservice/cli/src/registry")),
  culturebox: () => load(import("../../../skills/culturebox/cli/src/main"), import("../../../skills/culturebox/cli/src/site"), import("../../../skills/culturebox/cli/src/registry")),
  hangaren: () => load(import("../../../skills/hangaren/cli/src/main"), import("../../../skills/hangaren/cli/src/site"), import("../../../skills/hangaren/cli/src/registry")),
  vega: () => load(import("../../../skills/vega/cli/src/main"), import("../../../skills/vega/cli/src/site"), import("../../../skills/vega/cli/src/registry")),
  loppemarkeder: () => load(import("../../../skills/loppemarkeder/cli/src/main"), import("../../../skills/loppemarkeder/cli/src/site"), import("../../../skills/loppemarkeder/cli/src/registry")),
  facebook: () => load(import("../../../skills/facebook/cli/src/main"), import("../../../skills/facebook/cli/src/site"), import("../../../skills/facebook/cli/src/registry")),
  migogkbh: () => load(import("../../../skills/migogkbh/cli/src/main"), import("../../../skills/migogkbh/cli/src/site"), import("../../../skills/migogkbh/cli/src/registry")),
  parken: () => load(import("../../../skills/parken/cli/src/main"), import("../../../skills/parken/cli/src/site"), import("../../../skills/parken/cli/src/registry")),
  salsaacademy: () => load(import("../../../skills/salsaacademy/cli/src/main"), import("../../../skills/salsaacademy/cli/src/site"), import("../../../skills/salsaacademy/cli/src/registry")),
  icc: () => load(import("../../../skills/icc/cli/src/main"), import("../../../skills/icc/cli/src/site"), import("../../../skills/icc/cli/src/registry")),
  thepond: () => load(import("../../../skills/thepond/cli/src/main"), import("../../../skills/thepond/cli/src/site"), import("../../../skills/thepond/cli/src/registry")),
  rort: () => load(import("../../../skills/rort/cli/src/main"), import("../../../skills/rort/cli/src/site"), import("../../../skills/rort/cli/src/registry")),
  jernbanecafeen: () => load(import("../../../skills/jernbanecafeen/cli/src/main"), import("../../../skills/jernbanecafeen/cli/src/site"), import("../../../skills/jernbanecafeen/cli/src/registry")),
  pylonen: () => load(import("../../../skills/pylonen/cli/src/main"), import("../../../skills/pylonen/cli/src/site"), import("../../../skills/pylonen/cli/src/registry")),
  rallys: () => load(import("../../../skills/rallys/cli/src/main"), import("../../../skills/rallys/cli/src/site"), import("../../../skills/rallys/cli/src/registry")),
  femoeren: () => load(import("../../../skills/femoeren/cli/src/main"), import("../../../skills/femoeren/cli/src/site"), import("../../../skills/femoeren/cli/src/registry")),
  ffi: () => load(import("../../../skills/ffi/cli/src/main"), import("../../../skills/ffi/cli/src/site"), import("../../../skills/ffi/cli/src/registry")),
  bellacenter: () => load(import("../../../skills/bellacenter/cli/src/main"), import("../../../skills/bellacenter/cli/src/site"), import("../../../skills/bellacenter/cli/src/registry")),
  bartof: () => load(import("../../../skills/bartof/cli/src/main"), import("../../../skills/bartof/cli/src/site"), import("../../../skills/bartof/cli/src/registry")),
  citizen: () => load(import("../../../skills/citizen/cli/src/main"), import("../../../skills/citizen/cli/src/site"), import("../../../skills/citizen/cli/src/registry")),
  dyremark: () => load(import("../../../skills/dyremark/cli/src/main"), import("../../../skills/dyremark/cli/src/site"), import("../../../skills/dyremark/cli/src/registry")),
  parkrun: () => load(import("../../../skills/parkrun/cli/src/main"), import("../../../skills/parkrun/cli/src/site"), import("../../../skills/parkrun/cli/src/registry")),
  cykom: () => load(import("../../../skills/cykom/cli/src/main"), import("../../../skills/cykom/cli/src/site"), import("../../../skills/cykom/cli/src/registry")),
  sydhavnensvinbar: () => load(import("../../../skills/sydhavnensvinbar/cli/src/main"), import("../../../skills/sydhavnensvinbar/cli/src/site"), import("../../../skills/sydhavnensvinbar/cli/src/registry")),
  forelsketienfart: () => load(import("../../../skills/forelsketienfart/cli/src/main"), import("../../../skills/forelsketienfart/cli/src/site"), import("../../../skills/forelsketienfart/cli/src/registry")),
  mojo: () => load(import("../../../skills/mojo/cli/src/main"), import("../../../skills/mojo/cli/src/site"), import("../../../skills/mojo/cli/src/registry")),
  nationalmuseet: () => load(import("../../../skills/nationalmuseet/cli/src/main"), import("../../../skills/nationalmuseet/cli/src/site"), import("../../../skills/nationalmuseet/cli/src/registry")),
  rust: () => load(import("../../../skills/rust/cli/src/main"), import("../../../skills/rust/cli/src/site"), import("../../../skills/rust/cli/src/registry")),
  smk: () => load(import("../../../skills/smk/cli/src/main"), import("../../../skills/smk/cli/src/site"), import("../../../skills/smk/cli/src/registry")),
  knockknock: () => load(import("../../../skills/knockknock/cli/src/main"), import("../../../skills/knockknock/cli/src/site"), import("../../../skills/knockknock/cli/src/registry")),
  tivoli: () => load(import("../../../skills/tivoli/cli/src/main"), import("../../../skills/tivoli/cli/src/site"), import("../../../skills/tivoli/cli/src/registry")),
  salsavida: () => load(import("../../../skills/salsavida/cli/src/main"), import("../../../skills/salsavida/cli/src/site"), import("../../../skills/salsavida/cli/src/registry")),
  rundetaarn: () => load(import("../../../skills/rundetaarn/cli/src/main"), import("../../../skills/rundetaarn/cli/src/site"), import("../../../skills/rundetaarn/cli/src/registry")),
  sjaellandsgadebad: () => load(import("../../../skills/sjaellandsgadebad/cli/src/main"), import("../../../skills/sjaellandsgadebad/cli/src/site"), import("../../../skills/sjaellandsgadebad/cli/src/registry")),
  centralhjornet: () => load(import("../../../skills/centralhjornet/cli/src/main"), import("../../../skills/centralhjornet/cli/src/site"), import("../../../skills/centralhjornet/cli/src/registry")),
  stengade: () => load(import("../../../skills/stengade/cli/src/main"), import("../../../skills/stengade/cli/src/site"), import("../../../skills/stengade/cli/src/registry")),
  tapperietbrus: () => load(import("../../../skills/tapperietbrus/cli/src/main"), import("../../../skills/tapperietbrus/cli/src/site"), import("../../../skills/tapperietbrus/cli/src/registry")),
  dialektbar: () => load(import("../../../skills/dialektbar/cli/src/main"), import("../../../skills/dialektbar/cli/src/site"), import("../../../skills/dialektbar/cli/src/registry")),
  cafebopa: () => load(import("../../../skills/cafebopa/cli/src/main"), import("../../../skills/cafebopa/cli/src/site"), import("../../../skills/cafebopa/cli/src/registry")),
  kayakbar: () => load(import("../../../skills/kayakbar/cli/src/main"), import("../../../skills/kayakbar/cli/src/site"), import("../../../skills/kayakbar/cli/src/registry")),
  taphouse: () => load(import("../../../skills/taphouse/cli/src/main"), import("../../../skills/taphouse/cli/src/site"), import("../../../skills/taphouse/cli/src/registry")),
  dortheasbar: () => load(import("../../../skills/dortheasbar/cli/src/main"), import("../../../skills/dortheasbar/cli/src/site"), import("../../../skills/dortheasbar/cli/src/registry")),
  kareten: () => load(import("../../../skills/kareten/cli/src/main"), import("../../../skills/kareten/cli/src/site"), import("../../../skills/kareten/cli/src/registry")),
  nordhus: () => load(import("../../../skills/nordhus/cli/src/main"), import("../../../skills/nordhus/cli/src/site"), import("../../../skills/nordhus/cli/src/registry")),
  yogo: () => load(import("../../../skills/yogo/cli/src/main"), import("../../../skills/yogo/cli/src/site"), import("../../../skills/yogo/cli/src/registry")),
  inipi: () => load(import("../../../skills/inipi/cli/src/main"), import("../../../skills/inipi/cli/src/site"), import("../../../skills/inipi/cli/src/registry")),
  frederiksbergbadene: () => load(import("../../../skills/frederiksbergbadene/cli/src/main"), import("../../../skills/frederiksbergbadene/cli/src/site"), import("../../../skills/frederiksbergbadene/cli/src/registry")),
  dgibyen: () => load(import("../../../skills/dgibyen/cli/src/main"), import("../../../skills/dgibyen/cli/src/site"), import("../../../skills/dgibyen/cli/src/registry")),
  kbhbadeklub: () => load(import("../../../skills/kbhbadeklub/cli/src/main"), import("../../../skills/kbhbadeklub/cli/src/site"), import("../../../skills/kbhbadeklub/cli/src/registry")),
  saunasvala: () => load(import("../../../skills/saunasvala/cli/src/main"), import("../../../skills/saunasvala/cli/src/site"), import("../../../skills/saunasvala/cli/src/registry")),
  luma: () => load(import("../../../skills/luma/cli/src/main"), import("../../../skills/luma/cli/src/site"), import("../../../skills/luma/cli/src/registry")),
  bodenhoffs: () => load(import("../../../skills/bodenhoffs/cli/src/main"), import("../../../skills/bodenhoffs/cli/src/site"), import("../../../skills/bodenhoffs/cli/src/registry")),
  amagerrecords: () => load(import("../../../skills/amagerrecords/cli/src/main"), import("../../../skills/amagerrecords/cli/src/site"), import("../../../skills/amagerrecords/cli/src/registry")),
  cafeen: () => load(import("../../../skills/cafeen/cli/src/main"), import("../../../skills/cafeen/cli/src/site"), import("../../../skills/cafeen/cli/src/registry")),
  mato: () => load(import("../../../skills/mato/cli/src/main"), import("../../../skills/mato/cli/src/site"), import("../../../skills/mato/cli/src/registry")),
  polomaps: () => load(import("../../../skills/polomaps/cli/src/main"), import("../../../skills/polomaps/cli/src/site"), import("../../../skills/polomaps/cli/src/registry")),
  kellervenner: () => load(import("../../../skills/kellervenner/cli/src/main"), import("../../../skills/kellervenner/cli/src/site"), import("../../../skills/kellervenner/cli/src/registry")),
  quizforliv: () => load(import("../../../skills/quizforliv/cli/src/main"), import("../../../skills/quizforliv/cli/src/site"), import("../../../skills/quizforliv/cli/src/registry")),
  kappabar: () => load(import("../../../skills/kappabar/cli/src/main"), import("../../../skills/kappabar/cli/src/site"), import("../../../skills/kappabar/cli/src/registry")),
  theglobe: () => load(import("../../../skills/theglobe/cli/src/main"), import("../../../skills/theglobe/cli/src/site"), import("../../../skills/theglobe/cli/src/registry")),
  dac: () => load(import("../../../skills/dac/cli/src/main"), import("../../../skills/dac/cli/src/site"), import("../../../skills/dac/cli/src/registry")),
  designmuseum: () => load(import("../../../skills/designmuseum/cli/src/main"), import("../../../skills/designmuseum/cli/src/site"), import("../../../skills/designmuseum/cli/src/registry")),
  nordatlantens: () => load(import("../../../skills/nordatlantens/cli/src/main"), import("../../../skills/nordatlantens/cli/src/site"), import("../../../skills/nordatlantens/cli/src/registry")),
  vartov: () => load(import("../../../skills/vartov/cli/src/main"), import("../../../skills/vartov/cli/src/site"), import("../../../skills/vartov/cli/src/registry")),
  swingshoes: () => load(import("../../../skills/swingshoes/cli/src/main"), import("../../../skills/swingshoes/cli/src/site"), import("../../../skills/swingshoes/cli/src/registry")),
  tangodk: () => load(import("../../../skills/tangodk/cli/src/main"), import("../../../skills/tangodk/cli/src/site"), import("../../../skills/tangodk/cli/src/registry")),
  empirebio: () => load(import("../../../skills/empirebio/cli/src/main"), import("../../../skills/empirebio/cli/src/site"), import("../../../skills/empirebio/cli/src/registry")),
  tophaandbold: () => load(import("../../../skills/tophaandbold/cli/src/main"), import("../../../skills/tophaandbold/cli/src/site"), import("../../../skills/tophaandbold/cli/src/registry")),
  kbhallen: () => load(import("../../../skills/kbhallen/cli/src/main"), import("../../../skills/kbhallen/cli/src/site"), import("../../../skills/kbhallen/cli/src/registry")),
  ungdomshuset: () => load(import("../../../skills/ungdomshuset/cli/src/main"), import("../../../skills/ungdomshuset/cli/src/site"), import("../../../skills/ungdomshuset/cli/src/registry")),
  understory: () => load(import("../../../skills/understory/cli/src/main"), import("../../../skills/understory/cli/src/site"), import("../../../skills/understory/cli/src/registry")),
  billetten: () => load(import("../../../skills/billetten/cli/src/main"), import("../../../skills/billetten/cli/src/site"), import("../../../skills/billetten/cli/src/registry")),
  folketeatret: () => load(import("../../../skills/folketeatret/cli/src/main"), import("../../../skills/folketeatret/cli/src/site"), import("../../../skills/folketeatret/cli/src/registry")),
};
/** The Facebook pages whose events the map shows, chosen by hand: their names in the address. */
export const FACEBOOK_PAGES: string[] = JSON.parse(readFileSync(new URL("../../data/facebook-pages.json", import.meta.url), "utf8"));
const apps = new Map<Skill, Promise<SkillApp>>();
const appOf = (source: Skill) => {
  if (!apps.has(source)) apps.set(source, LOADERS[source]());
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
/**
 * Sources whose rows of a date may carry another date (an exhibition's first day), so one answer cannot be split by
 * date; and MATO, slow and read a page a day, whose busy days one long visit would cut. Every other source's normaliser keeps only the asked date's events (tests/collect/visit.test.ts).
 */
export const PER_DATE: readonly Source[] = ["kulturkbh", "billetto", "kultunaut", "brugbyen", "mato"];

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
    case "kulturkbh":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-outside"], into: (o) => { raw(o, "events"); collected.push(...N.kulturkbh(o, D)); } });
      break;
    case "billetto":
      calls.push({ argv: ["event", "search", "--from", D, "--to", D, "--limit", "300", "--full-text"], into: (o) => { raw(o, "events"); collected.push(...N.billetto(o, D)); } });
      break;
    case "kultunaut":
      calls.push({ argv: ["event", "list", "--from", D, "--all"], into: (o) => { raw(o, "events"); collected.push(...N.kultunaut(o, D)); } });
      break;
    case "brugbyen":
      for (const g of opts.audience ? [opts.audience] : AUDIENCES) {
        calls.push({ argv: ["event", "list", "--from", D, "--limit", "200", "--group", g], into: (o) => { raw(o, "events"); collected.push(...N.brugbyen(o, D, g)); } });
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
          const id = s.date === D ? N.FOLKETEATRET_BOOKING.exec(s.bookingUrl ?? "")?.[1] : undefined;
          if (id) ids.add(id);
        }
        if (!ids.size) return [];
        return [{ skill: "folketeatret", argv: ["show", "list", ...[...ids].flatMap((id) => ["--production", id])], into: (o) => { tixly = o?.shows; } }];
      };
      finish = () => { if (shows) collected.push(...N.teaterbilletter(shows, D, billetten, tixly)); };
      break;
    }
    case "absalon": {
      // each event names its Understory experiences; Understory says which of their times are sold out
      let events: any;
      let slots: any[] | undefined;
      calls.push({ argv: ["event", "list", "--from", D, "--limit", "300"], into: (o) => { raw(o, "events"); events = o; } });
      calls.push({ skill: "understory", argv: ["availability", "list", "--company", ABSALON_COMPANY, "--from", D, "--to", D, "--limit", "1000"], into: (o) => { slots = o?.slots; } });
      finish = () => { if (events) collected.push(...N.absalon(events, D, slots)); };
      break;
    }
    case "kglteater":
      calls.push({ argv: ["show", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "shows"); collected.push(...N.kglteater(o, D)); } });
      break;
    case "visitorservice":
      calls.push({ argv: ["market", "list", "--from", D, "--to", D, "--limit", "60"], into: (o) => { raw(o, "markets"); collected.push(...N.visitorservice(o, D)); } });
      break;
    case "culturebox":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "60"], into: (o) => { raw(o, "events"); collected.push(...N.culturebox(o, D)); } });
      break;
    case "hangaren":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.hangaren(o, D)); } });
      break;
    case "parken":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.parken(o, D)); } });
      break;
    case "salsaacademy":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.salsaacademy(o, D)); } });
      break;
    case "thepond":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.thepond(o, D)); } });
      break;
    case "jernbanecafeen":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.jernbanecafeen(o, D)); } });
      break;
    case "pylonen":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.pylonen(o, D)); } });
      break;
    case "rallys":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.rallys(o, D)); } });
      break;
    case "femoeren":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.femoeren(o, D)); } });
      break;
    case "dyremark":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.dyremark(o, D)); } });
      break;
    case "parkrun":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.parkrun(o, D)); } });
      break;
    case "cykom":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.cykom(o, D)); } });
      break;
    case "sydhavnensvinbar":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.sydhavnensvinbar(o, D)); } });
      break;
    case "forelsketienfart":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.forelsketienfart(o, D)); } });
      break;
    case "mojo":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.mojo(o, D)); } });
      break;
    case "nationalmuseet":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300"], into: (o) => { raw(o, "events"); collected.push(...N.nationalmuseet(o, D)); } });
      break;
    case "rust":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.rust(o, D)); } });
      break;
    case "smk":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.smk(o, D)); } });
      break;
    case "knockknock":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.knockknock(o, D)); } });
      break;
    case "tivoli":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.tivoli(o, D)); } });
      break;
    case "salsavida":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.salsavida(o, D)); } });
      break;
    case "rundetaarn":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.rundetaarn(o, D)); } });
      break;
    case "sjaellandsgadebad":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.sjaellandsgadebad(o, D)); } });
      break;
    case "centralhjornet":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.centralhjornet(o, D)); } });
      break;
    case "stengade":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.stengade(o, D)); } });
      break;
    case "tapperietbrus":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.tapperietbrus(o, D)); } });
      break;
    case "dialektbar":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.dialektbar(o, D)); } });
      break;
    case "cafebopa":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.cafebopa(o, D)); } });
      break;
    case "kayakbar":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.kayakbar(o, D)); } });
      break;
    case "taphouse":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.taphouse(o, D)); } });
      break;
    case "dortheasbar":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.dortheasbar(o, D)); } });
      break;
    case "kareten":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.kareten(o, D)); } });
      break;
    case "nordhus":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.nordhus(o, D)); } });
      break;
    case "yogo":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.yogo(o, D)); } });
      break;
    case "inipi":
      // the site shows no cancelled session, so the command has no --include-cancelled
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300"], into: (o) => { raw(o, "events"); collected.push(...N.inipi(o, D)); } });
      break;
    case "frederiksbergbadene":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.frederiksbergbadene(o, D)); } });
      break;
    case "dgibyen":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.dgibyen(o, D)); } });
      break;
    case "kbhbadeklub":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.kbhbadeklub(o, D)); } });
      break;
    case "saunasvala":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.saunasvala(o, D)); } });
      break;
    case "luma":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.luma(o, D)); } });
      break;
    case "bodenhoffs":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.bodenhoffs(o, D)); } });
      break;
    case "amagerrecords":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.amagerrecords(o, D)); } });
      break;
    case "cafeen":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.cafeen(o, D)); } });
      break;
    case "mato":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.mato(o, D)); } });
      break;
    case "polomaps":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.polomaps(o, D)); } });
      break;
    case "kellervenner":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.kellervenner(o, D)); } });
      break;
    case "quizforliv":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.quizforliv(o, D)); } });
      break;
    case "kappabar":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.kappabar(o, D)); } });
      break;
    case "theglobe":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.theglobe(o, D)); } });
      break;
    case "dac":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.dac(o, D)); } });
      break;
    case "designmuseum":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.designmuseum(o, D)); } });
      break;
    case "nordatlantens":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.nordatlantens(o, D)); } });
      break;
    case "vartov":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.vartov(o, D)); } });
      break;
    case "swingshoes":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.swingshoes(o, D)); } });
      break;
    case "tangodk":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.tangodk(o, D)); } });
      break;
    case "empirebio":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.empirebio(o, D)); } });
      break;
    case "tophaandbold":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.tophaandbold(o, D)); } });
      break;
    case "kbhallen":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.kbhallen(o, D)); } });
      break;
    case "ungdomshuset":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.ungdomshuset(o, D)); } });
      break;
    case "ffi":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.ffi(o, D)); } });
      break;
    case "bellacenter":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.bellacenter(o, D)); } });
      break;
    case "bartof":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.bartof(o, D)); } });
      break;
    case "citizen":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.citizen(o, D)); } });
      break;
    case "vega":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.vega(o, D)); } });
      break;
    case "icc":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.icc(o, D)); } });
      break;
    case "loppemarkeder":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.loppemarkeder(o, D)); } });
      break;
    case "rort":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.rort(o, D)); } });
      break;
    case "migogkbh":
      calls.push({ argv: ["event", "list", "--from", D, "--to", D, "--limit", "300", "--include-cancelled"], into: (o) => { raw(o, "events"); collected.push(...N.migogkbh(o, D)); } });
      break;
    case "facebook":
      // read page by page by the collector, never by the day (./facebook.ts)
      break;
  }

  // one call for a date answers every date of the visit (Visit)
  const visit = opts.visit;
  const once = visit?.dates.includes(D) && !visit.perDate && !PER_DATE.includes(source) && calls.length === 1 && then === noThen && finish === noFinish && calls[0]!.argv.includes("--to") ? calls[0]! : undefined;
  const own = () => N.dedupe(collected.filter((i) => i.date === D));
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

  const skillDeps = async (skill: Skill) => {
    const env = { ...process.env, ...deps.env, SITE_CLI_HOME: join(deps.stateRoot ?? join(tmpdir(), "cph-state"), skill), SITE_CLI_NONINTERACTIVE: "1" };
    return {
      env,
      note: deps.note ?? (() => {}),
      ...(deps.fetch ? { fetch: await browserLike(skill, deps.fetch, env) } : {}),
      ...(deps.retryDelays ? { retryDelays: deps.retryDelays } : {}),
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
      const run = a.run(c.argv, { site: a.site, operations: a.operations, commands: a.commands, deps: await skillDeps(c.skill ?? source) });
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
      const alone = await fetchDay(source, date, { ...opts, visit: undefined });
      return { ...alone, calls: alone.calls + result.calls };
    }
    result.items = own();
    return result;
  }
  result.items = N.dedupe(collected);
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
  const env = { ...process.env, ...deps.env, SITE_CLI_HOME: join(deps.stateRoot ?? join(tmpdir(), "cph-state"), source), SITE_CLI_NONINTERACTIVE: "1" };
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
