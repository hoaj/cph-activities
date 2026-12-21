// maintainer/next and the scripts that end an issue (ask, later, close): which issue the maintainer routine takes, with
// a stand-in for gh that answers from files.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DIR = join(import.meta.dir, "../maintainer");
let dir: string, home: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "maintainer-next-"));
  home = join(dir, "home");
  // A GET answers from the file named after its path (every other character an underscore), through --jq; any other
  // call is written to `calls`, and then runs `gh-hook` when there is one.
  writeFileSync(join(dir, "gh"), `#!/bin/bash
cd "${dir}"
[ "$1" = api ] || exit 9; shift
m=GET; p=; j=; f=()
while [ $# -gt 0 ]; do
  case "$1" in
    --paginate) ;;
    -X) m="$2"; shift;;
    -f) f+=("$2"); shift;;
    --jq) j="$2"; shift;;
    *) p="$1";;
  esac
  shift
done
if [ "$m" != GET ]; then printf '%s %s %s\\n' "$m" "$p" "\${f[*]}" >> calls; [ ! -f gh-hook ] || . ./gh-hook; exit 0; fi
k="$(printf '%s' "$p" | tr -c 'A-Za-z0-9' _)"
[ -f "$k" ] || exit 1
if [ -n "$j" ]; then jq -r "$j" "$k"; else cat "$k"; fi
`);
  chmodSync(join(dir, "gh"), 0o755);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  rmSync(home, { recursive: true, force: true });
  mkdirSync(join(home, ".maintainer"), { recursive: true });
  // the once-a-session setup done
  for (const f of ["ready", "seen"]) writeFileSync(join(home, ".maintainer", f), "");
  for (const f of new Bun.Glob("repos_*").scanSync(dir)) rmSync(join(dir, f));
  rmSync(join(dir, "gh-hook"), { force: true });
  writeFileSync(join(dir, "calls"), "");
  locks(); answer("pulls?state=open&per_page=100", []);
});

const key = (p: string) => join(dir, `repos/owner/repo/${p}`.replace(/[^A-Za-z0-9]/g, "_"));
const answer = (p: string, v: unknown) => writeFileSync(key(p), JSON.stringify(v));
/** An ISO time `h` hours ago, as GitHub writes it. */
const ago = (h: number) => new Date(Date.now() - h * 3600e3).toISOString().replace(/\.\d+Z$/, "Z");
const day = (d: number) => new Date(Date.now() + d * 86400e3).toISOString().slice(0, 10);
const issue = (number: number, over: { user?: string; labels?: string[]; title?: string } = {}) => ({
  number, title: over.title ?? `Issue ${number}`, user: { login: over.user ?? "hoaj" }, labels: (over.labels ?? []).map((name) => ({ name })),
});
/** The issues that hold the lock's label, in any state. */
const locks = (...list: number[]) => answer("issues?state=all&labels=maintainer-working&per_page=100", list.map((n) => issue(n)));
const open = (...list: ReturnType<typeof issue>[]) => answer("issues?state=open&per_page=100", list);
const comments = (n: number, ...list: { user?: string; body?: string; at: string; app?: string }[]) =>
  answer(`issues/${n}/comments?per_page=100`, list.map((c) => ({ user: { login: c.user ?? "hoaj" }, body: c.body ?? "An answer.", created_at: c.at,
    performed_via_github_app: c.app ? { slug: c.app } : null })));
const labelled = (n: number, ...list: [string, string][]) =>
  answer(`issues/${n}/events?per_page=100`, list.map(([name, at]) => ({ event: "labeled", label: { name }, created_at: at })));
const run = (script: string, args: string[] = [], env: Record<string, string> = {}) => {
  const p = Bun.spawnSync([join(DIR, script), ...args], { env: { PATH: `${dir}:${process.env.PATH}`, HOME: home, GH_REPO: "owner/repo", PAUSE: "0", SAY_TRIES: "1", SAY_ID: "x1", JITTER: "0", CLAIM_WAIT: "0", ...env } });
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
};
const next = (...args: string[]) => run("next", args);
// `until` is a time from now
const calls = () => readFileSync(join(dir, "calls"), "utf8").replace(/\[until\]=\d{10}/g, "[until]=T");

describe("next", () => {
  test("nothing open: NONE", () => {
    open();
    expect(next().out).toBe("NONE\n");
  });
  test("takes the maintainer's issue and marks it", () => {
    open(issue(5));
    expect(next().out).toBe("5 general\n");
    expect(calls()).toBe("POST repos/owner/repo/issues/5/labels labels[]=maintainer-working\n");
  });
  test("an issue of github-actions counts too", () => {
    open(issue(5, { user: "github-actions[bot]" }));
    expect(next().out).toBe("5 general\n");
  });
  test("a stranger's issue is skipped", () => {
    open(issue(5, { user: "someone" }));
    expect(next().out).toBe("NONE\n");
    comments(5, { user: "someone", body: "Please do it.", at: ago(1) });
    expect(next().out).toBe("NONE\n");
  });
  test("a stranger's issue the maintainer commented on is adopted", () => {
    open(issue(5, { user: "someone" }));
    comments(5, { at: ago(1) });
    expect(next().out).toBe("5 general\n");
  });
  test("the routine's own comment, the collector's and the fixer's relay adopt nothing", () => {
    open(issue(5, { user: "someone" }));
    comments(5, { body: "Found it.\n\n<!-- maintainer -->", at: ago(1) }, { body: "<!-- cph-drift -->\nStill failing.", at: ago(1) },
      { body: "drift-fixer: RESULT gave-up x", at: ago(1) });
    expect(next().out).toBe("NONE\n");
  });
  test("a comment made through an app (a routine, as the maintainer) is not the maintainer's", () => {
    open(issue(5, { user: "someone" }));
    comments(5, { body: "Found it.", at: ago(1), app: "claude" });
    expect(next().out).toBe("NONE\n");
    open(issue(6, { labels: ["needs-you"] }));
    labelled(6, ["needs-you", ago(2)]);
    comments(6, { body: "Looked at it.", at: ago(1), app: "claude" });
    expect(next().out).toBe("NONE\n");
  });
  test("the weekly judge's report is skipped", () => {
    open(issue(5, { labels: ["analysis-judge"] }));
    expect(next().out).toBe("NONE\n");
  });
  test("fixer-passes waits for the next daily check, or for the maintainer; fixer-seen-again does not", () => {
    const at = (label: string) => issue(5, { user: "github-actions[bot]", title: "cph-activities:shop:x:zod:y:z", labels: ["drift", label] });
    open(at("fixer-passes"));
    labelled(5, ["fixer-passes", ago(2)]);
    comments(5);
    expect(next().out).toBe("NONE\n");
    comments(5, { at: ago(1) });
    expect(next().out).toStartWith("5 drift\nanswered: ");
    expect(calls()).toContain("DELETE repos/owner/repo/issues/5/labels/fixer-passes");
    writeFileSync(join(home, ".maintainer", "seen"), "");
    comments(5);
    open(at("fixer-seen-again"));
    expect(next().out).toBe("5 drift\n");
  });
  test("a wait for the daily check does not count as a try", () => {
    open(issue(5, { user: "github-actions[bot]", title: "cph-activities:shop:x:zod:y:z", labels: ["drift", "fixer-seen-again"] }));
    comments(5);
    const tries = [["maintainer-working", ago(50)], ["fixer-passes", ago(49)], ["maintainer-working", ago(40)], ["fixer-seen-again", ago(30)]] as [string, string][];
    labelled(5, ...tries);
    expect(next().out).toBe("5 drift\n");
    writeFileSync(join(home, ".maintainer", "seen"), "");
    labelled(5, ...tries, ["maintainer-working", ago(20)], ["maintainer-working", ago(10)]);
    expect(next().out).toBe("NONE\n");
  });
  test("needs-you waits for the maintainer's answer, then loses the label", () => {
    open(issue(5, { labels: ["needs-you"] }));
    labelled(5, ["needs-you", ago(2)]);
    comments(5, { body: "A question?\n\n<!-- maintainer asks -->\n\n<!-- maintainer -->", at: ago(2) });
    expect(next().out).toBe("NONE\n");
    comments(5, { at: ago(3) }); // an older comment of the maintainer's answers nothing
    expect(next().out).toBe("NONE\n");
    comments(5, { at: ago(1) });
    const r = next();
    expect(r.out).toBe("5 general\nanswered: the maintainer commented since it was labelled needs-you: their comments say how to go on\n");
    expect(calls()).toContain("DELETE repos/owner/repo/issues/5/labels/needs-you");
  });
  test("a stop of the drift fixer is answered the same way", () => {
    open(issue(5, { labels: ["fixer-stopped", "needs-you"] }));
    labelled(5, ["fixer-stopped", ago(2)], ["needs-you", ago(2)]);
    comments(5, { at: ago(1) });
    expect(next().out).toStartWith("5 general\n");
    expect(calls()).toContain("DELETE repos/owner/repo/issues/5/labels/needs-you");
    expect(calls()).toContain("DELETE repos/owner/repo/issues/5/labels/fixer-stopped");
  });
  test("a drift fixer's pull request a run left open is taken despite fixer-stopped, but not with needs-you", () => {
    const title = "cph-activities:vega:listEvents:zod:x:invalid_type";
    answer("pulls?state=open&per_page=100", [{ number: 30, head: { ref: "claude/drift-fixer-5-20261218T120000", repo: { full_name: "owner/repo" } } }]);
    open(issue(5, { labels: ["drift", "fixer-stopped"], user: "github-actions[bot]", title }));
    labelled(5, ["fixer-stopped", ago(2)]);
    comments(5);
    expect(next().out).toBe("5 drift\n");
    expect(calls()).not.toContain("DELETE repos/owner/repo/issues/5/labels/fixer-stopped");
    rmSync(join(home, ".maintainer", "seen")); writeFileSync(join(home, ".maintainer", "seen"), "");
    open(issue(5, { labels: ["drift", "fixer-stopped", "needs-you"], user: "github-actions[bot]", title }));
    labelled(5, ["fixer-stopped", ago(2)], ["needs-you", ago(2)]);
    expect(next().out).toBe("NONE\n");
  });
  test("waiting: skipped until its date, then taken and the label gone", () => {
    open(issue(5, { labels: ["waiting"] }));
    labelled(5, ["waiting", ago(30)]);
    comments(5, { body: `Why.\n\nI look at this again on ${day(1)}.\n<!-- maintainer waiting ${day(1)} -->\n\n<!-- maintainer -->`, at: ago(30) });
    expect(next().out).toBe("NONE\n");
    comments(5, { body: `<!-- maintainer waiting ${day(0)} -->`, at: ago(30) });
    expect(next().out).toBe("5 general\n");
    // the date the bot wrote counts as well
    writeFileSync(join(home, ".maintainer", "seen"), "");
    rmSync(join(home, ".maintainer", "claimed"), { force: true });
    comments(5, { user: "hvaskerder-bot[bot]", body: `<!-- maintainer waiting ${day(1)} -->`, at: ago(30), app: "hvaskerder-bot" });
    expect(next().out).toBe("NONE\n");
    comments(5, { user: "hvaskerder-bot[bot]", body: `<!-- maintainer waiting ${day(0)} -->`, at: ago(30), app: "hvaskerder-bot" });
    expect(next().out).toBe("5 general\n");
    expect(calls()).toContain("DELETE repos/owner/repo/issues/5/labels/waiting");
  });
  test("waiting: a date from anyone but the maintainer counts for nothing", () => {
    open(issue(5, { labels: ["waiting"] }));
    labelled(5, ["waiting", ago(30)]);
    comments(5, { user: "someone", body: `<!-- maintainer waiting ${day(-5)} -->`, at: ago(1) });
    expect(next().out).toBe("NONE\n");
  });
  test("waiting by hand, without a date: until the maintainer comments", () => {
    open(issue(5, { labels: ["waiting"] }));
    labelled(5, ["waiting", ago(2)]);
    expect(next().out).toBe("NONE\n");
    comments(5, { at: ago(1) });
    expect(next().out).toStartWith("5 general\nanswered:");
  });
  test("another run's lock: BUSY; a lock older than 3 hours is a run that died", () => {
    open(issue(5));
    locks(6);
    labelled(6, ["maintainer-working", ago(1)]);
    expect(next().out).toBe("BUSY\n");
    expect(calls()).toBe("");
    labelled(6, ["maintainer-working", ago(4)]);
    expect(next().out).toBe("5 general\n");
  });
  test("an issue a dead run left is taken anew, the lock's time now", () => {
    open(issue(5, { labels: ["maintainer-working"] }));
    locks(5);
    labelled(5, ["maintainer-working", ago(4)]);
    expect(next().out).toBe("5 general\nleft: a run took this issue and did not end it\n");
    expect(calls()).toBe("DELETE repos/owner/repo/issues/5/labels/maintainer-working \nPOST repos/owner/repo/issues/5/labels labels[]=maintainer-working\n");
  });
  test("two runs at once: the one that labelled later leaves its issue", () => {
    open(issue(5));
    locks(3);
    labelled(3, ["maintainer-working", ago(4)]); // first only a dead run's lock: not BUSY
    // while this run labels #5 and waits, another run labels #3, a moment earlier
    const later = (p: string, v: unknown) => writeFileSync(`${key(p)}.later`, JSON.stringify(v));
    later("issues?state=all&labels=maintainer-working&per_page=100", [issue(5), issue(3)]);
    later("issues/5/events?per_page=100", [{ event: "labeled", label: { name: "maintainer-working" }, created_at: ago(0) }]);
    later("issues/3/events?per_page=100", [{ event: "labeled", label: { name: "maintainer-working" }, created_at: ago(0.01) }]);
    writeFileSync(join(dir, "gh-hook"), 'for f in *.later; do cp "$f" "${f%.later}"; done');
    expect(next().out).toBe("BUSY\n");
    expect(calls()).toContain("DELETE repos/owner/repo/issues/5/labels/maintainer-working");
  });
  test("taken twice without an end: not a third time, but the maintainer asked", () => {
    open(issue(5), issue(6));
    labelled(5, ["maintainer-working", ago(8)], ["maintainer-working", ago(4)]);
    comments(5, { body: "Found something.\n\n<!-- maintainer -->", at: ago(3), app: "claude" }); // a comment that ends nothing
    expect(next().out).toBe("6 general\n");
    expect(calls()).toContain("POST repos/owner/repo/issues/5/comments body=I took this issue up 3 times without finishing it. How should I go on?");
    expect(calls()).toContain("POST repos/owner/repo/issues/5/labels labels[]=needs-you");
  });
  test("the count starts anew after an end or a comment of the maintainer's", () => {
    open(issue(5));
    labelled(5, ["maintainer-working", ago(8)], ["maintainer-working", ago(4)]);
    for (const c of [{ at: ago(1) }, { body: `x\n<!-- maintainer waiting ${day(0)} -->`, at: ago(1), app: "claude" },
      { body: "Which one?\n\n<!-- maintainer asks -->", at: ago(5), app: "claude" }]) {
      rmSync(join(home, ".maintainer", "seen")); writeFileSync(join(home, ".maintainer", "seen"), "");
      writeFileSync(join(dir, "calls"), "");
      comments(5, c);
      expect(next().out).toBe("5 general\n");
      expect(calls()).not.toContain("needs-you");
    }
  });
  test("a fixer's fresh lock is skipped, unless the maintainer commented since", () => {
    open(issue(5, { labels: ["crash-fixer-working"] }));
    labelled(5, ["crash-fixer-working", ago(1)]);
    expect(next().out).toBe("NONE\n");
    comments(5, { at: ago(0.5) });
    expect(next().out).toStartWith("5 ");
  });
  test("the order: the website, then the collector's and the daily check's, then the rest; oldest first", () => {
    open(issue(2), issue(9, { labels: ["collector"], title: "collector: vega: empty" }), issue(7, { labels: ["drift"], user: "github-actions[bot]" }),
      issue(12, { labels: ["website"], title: "website: down or not collecting" }));
    const seen = [next().out, next().out, next().out, next().out, next().out];
    expect(seen).toEqual(["12 crash\n", "7 general\n", "9 general\n", "2 general\n", "NONE\n"]);
  });
  test("each call ends the issue handed out before: its lock goes, and it is not handed out again", () => {
    open(issue(5));
    expect(next().out).toBe("5 general\n");
    writeFileSync(join(dir, "calls"), "");
    expect(next().out).toBe("NONE\n");
    expect(calls()).toBe("DELETE repos/owner/repo/issues/5/labels/maintainer-working \n");
  });
  test("kinds: the website and a collector's crash are the crash fixer's, the daily check's Drift the drift fixer's", () => {
    const kind = (i: ReturnType<typeof issue>) => {
      open(i); rmSync(join(home, ".maintainer", "seen")); writeFileSync(join(home, ".maintainer", "seen"), "");
      return next().out.split("\n")[0];
    };
    expect(kind(issue(5, { labels: ["website"], title: "website: down or not collecting" }))).toBe("5 crash");
    for (const k of ["bug", "crash", "timeout", "input", "failed"]) expect(kind(issue(5, { labels: ["collector"], title: `collector: kultunaut pages: ${k}` }))).toBe("5 crash");
    for (const k of ["empty", "network", "session", "drift: cph-activities:vega:x"]) expect(kind(issue(5, { labels: ["collector"], title: `collector: vega: ${k}` }))).toBe("5 general");
    expect(kind(issue(5, { labels: ["drift"], user: "github-actions[bot]", title: "cph-activities:vega:listEvents:zod:x:invalid_type" }))).toBe("5 drift");
    expect(kind(issue(5, { user: "github-actions[bot]", title: "check: cph-activities:vega: the daily check failed (timeout)" }))).toBe("5 drift");
    expect(kind(issue(5, { user: "github-actions[bot]", title: "check: cph-activities:vega: the daily check failed (blocked)" }))).toBe("5 general");
    expect(kind(issue(5, { labels: ["drift"], title: "cph-activities:vega:listEvents:zod:x:invalid_type" }))).toBe("5 general");
  });
  test("names its open pull request", () => {
    open(issue(5));
    answer("pulls?state=open&per_page=100", [{ number: 30, head: { ref: "claude/maintainer-5-20261218T120000", repo: { full_name: "owner/repo" } } },
      { number: 31, head: { ref: "claude/maintainer-55-20261218T120000", repo: { full_name: "owner/repo" } } }]);
    expect(next().out).toBe("5 general\npull request: #30 is open: end it with maintainer/merge 30\n");
  });
  test("--peek writes nothing, and says by its exit whether there is work", () => {
    rmSync(join(home, ".maintainer"), { recursive: true });
    open(issue(5, { labels: ["needs-you"] }));
    labelled(5, ["needs-you", ago(2)]);
    comments(5, { at: ago(1) });
    expect(next("--peek")).toMatchObject({ code: 0, out: "5 general\n" });
    open();
    expect(next("--peek")).toMatchObject({ code: 1, out: "NONE\n" });
    locks(6);
    labelled(6, ["maintainer-working", ago(1)]);
    expect(next("--peek")).toMatchObject({ code: 1, out: "BUSY\n" });
    expect(calls()).toBe("");
  });
});

describe("the ends", () => {
  // maintainer-says.yml, as the stand-in for gh runs it: the text of the dispatch becomes the bot's comment
  const bot = (id = "x1") => {
    answer("as-bot", [{ id: 1, user: { login: "hvaskerder-bot[bot]" }, body: `Which one?\n<!-- say ${id} -->` }]);
    writeFileSync(join(dir, "gh-hook"), `case "$p" in */dispatches) cp "${key("as-bot")}" "${key("issues/5/comments?per_page=100")}";; esac\n`);
  };
  test("ask: the question with the marks as the bot, then needs-you, the maintainer assigned, the lock gone", () => {
    bot();
    expect(run("ask", ["5", "Which one?"]).code).toBe(0);
    expect(calls()).toBe([
      "POST repos/owner/repo/dispatches event_type=maintainer-says client_payload[issue]=5 client_payload[until]=T client_payload[body]=Which one?\n\n<!-- maintainer asks -->\n\n<!-- maintainer -->\n<!-- say x1 -->",
      "POST repos/owner/repo/issues/5/labels labels[]=needs-you",
      "POST repos/owner/repo/issues/5/assignees assignees[]=hoaj",
      "DELETE repos/owner/repo/issues/5/labels/maintainer-working ",
    ].join("\n") + "\n");
  });
  test("ask: a question that does not come through as the bot (another comment of its own does not count) is asked as the maintainer", () => {
    bot("another");
    expect(run("ask", ["5", "Which one?"]).code).toBe(0);
    expect(calls()).toBe([
      "POST repos/owner/repo/dispatches event_type=maintainer-says client_payload[issue]=5 client_payload[until]=T client_payload[body]=Which one?\n\n<!-- maintainer asks -->\n\n<!-- maintainer -->\n<!-- say x1 -->",
      "POST repos/owner/repo/issues/5/comments body=Which one?\n\n<!-- maintainer asks -->\n\n<!-- maintainer -->",
      "POST repos/owner/repo/issues/5/labels labels[]=needs-you",
      "POST repos/owner/repo/issues/5/assignees assignees[]=hoaj",
      "DELETE repos/owner/repo/issues/5/labels/maintainer-working ",
    ].join("\n") + "\n");
  });
  test("open-pr: opened as the bot, and its number printed; one that is open already is not opened again", () => {
    const branch = "claude/maintainer-5-20261219T120000", path = `pulls?state=open&head=owner:${branch}`;
    answer(path, []);
    answer("as-bot", [{ number: 12 }]);
    writeFileSync(join(dir, "gh-hook"), `case "$p" in */dispatches) cp "${key("as-bot")}" "${key(path)}";; esac\n`);
    expect(run("open-pr", [branch, "A fix", "Refs #5"])).toMatchObject({ code: 0, out: "12\n" });
    expect(calls()).toBe(`POST repos/owner/repo/dispatches event_type=maintainer-opens client_payload[branch]=${branch} client_payload[until]=T client_payload[title]=A fix client_payload[body]=Refs #5\n`);
    writeFileSync(join(dir, "calls"), "");
    expect(run("open-pr", [branch, "A fix", "Refs #5"]).out).toBe("12\n");
    expect(calls()).toBe("");
    expect(run("open-pr", ["main", "A fix", "x"]).code).toBe(2);
  });
  test("later: the date that next reads, and waiting", () => {
    expect(run("later", ["5", day(2), "A check after the weekend."]).code).toBe(0);
    expect(calls()).toContain(`<!-- maintainer waiting ${day(2)} -->`);
    expect(calls()).toContain("POST repos/owner/repo/issues/5/labels labels[]=waiting");
    for (const d of [day(-1), day(0), "2026-02-30", "soon"]) expect(run("later", ["5", d, "x"]).code).toBe(2);
  });
  test("close: the reason, then closed; never a collector's or the website's issue, but a TEST: one", () => {
    answer("issues/5", issue(5));
    expect(run("close", ["5", "Done in #4."]).code).toBe(0);
    expect(calls()).toContain("PATCH repos/owner/repo/issues/5 state=closed");
    writeFileSync(join(dir, "calls"), "");
    answer("issues/5", issue(5, { labels: ["collector"], title: "collector: vega: empty" }));
    expect(run("close", ["5", "x"]).code).toBe(2);
    expect(calls()).toBe("");
    answer("issues/5", issue(5, { labels: ["website"], title: "TEST: does it start" }));
    expect(run("close", ["5", "It started."]).code).toBe(0);
  });
});
