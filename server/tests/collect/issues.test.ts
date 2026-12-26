import { expect, test } from "bun:test";
import { filerFromEnv, githubFiler, issueBody, loggingFiler } from "../../src/collect/issues";
import type { DriftReport } from "../../src/collect/issues";

const H = 3600_000;
const FP = "hvaskerder:kultunaut:GET /perl/arrlist/type-nynaut:zod:city:invalid_type";
const TITLE = `collector: kultunaut: drift: ${FP}`;
const report = (at = "2026-12-01T10:00:00.000Z"): DriftReport => ({ fingerprint: FP, source: "kultunaut", kind: "drift", skillVersion: "0.14.2", at });

/** A tiny fake of the GitHub REST calls the filer makes. */
function fakeGitHub(clockNow: () => number) {
  const issues: any[] = [];
  const comments: Record<number, any[]> = {};
  const calls: string[] = [];
  const fetch = (async (url: string, init: any = {}) => {
    const u = new URL(url);
    const method = init.method ?? "GET";
    calls.push(`${method} ${u.pathname}`);
    expect(init.headers.authorization).toBe("Bearer tok");
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (method === "GET" && u.pathname === "/repos/hoaj/hvaskerder/issues") {
      expect(u.searchParams.get("state")).toBe("open");
      return json(issues.filter((i) => i.state === "open"));
    }
    if (method === "POST" && u.pathname === "/repos/hoaj/hvaskerder/issues") {
      const b = JSON.parse(init.body);
      const i = { number: issues.length + 1, state: "open", created_at: new Date(clockNow()).toISOString(), ...b };
      issues.push(i);
      comments[i.number] = [];
      return json(i, 201);
    }
    const closing = u.pathname.match(/issues\/(\d+)$/);
    if (closing && method === "PATCH") {
      Object.assign(issues.find((i) => i.number === +closing[1]!)!, JSON.parse(init.body));
      return json({});
    }
    const m = u.pathname.match(/issues\/(\d+)\/comments$/);
    if (m && method === "GET") return json(comments[+m[1]!]!.filter((c) => c.at > Date.parse(u.searchParams.get("since")!)));
    if (m && method === "POST") {
      comments[+m[1]!]!.push({ body: JSON.parse(init.body).body, at: clockNow() });
      return json({}, 201);
    }
    return json({}, 404);
  }) as any;
  return { fetch, issues, comments, calls };
}

test("files one issue per Fingerprint: the collector's own title and label, shapes only", async () => {
  let now = Date.parse("2026-12-01T10:00:00Z");
  const gh = fakeGitHub(() => now);
  const filer = githubFiler({ token: "tok", fetch: gh.fetch, now: () => now });
  expect(await filer.file(report())).toBe("created");
  expect(gh.issues.length).toBe(1);
  expect(gh.issues[0]).toMatchObject({ title: TITLE, labels: ["collector"] });
  expect(gh.issues[0].body).toContain(FP);
  expect(gh.issues[0].body).toContain("kultunaut");
  expect(gh.issues[0].body).toContain("0.14.2");
  expect(gh.issues[0].body).toContain("2026-12-01T10:00:00.000Z");
});

test("no duplicate while an issue is open; at most one comment a day on it", async () => {
  let now = Date.parse("2026-12-01T10:00:00Z");
  const gh = fakeGitHub(() => now);
  const filer = githubFiler({ token: "tok", fetch: gh.fetch, now: () => now });
  await filer.file(report());
  now += 5 * H;
  expect(await filer.file(report())).toBe("skipped"); // the issue itself is from today
  now += 20 * H; // 25 h after creation
  expect(await filer.file(report())).toBe("commented");
  now += 3 * H;
  expect(await filer.file(report())).toBe("skipped"); // already commented today
  now += 22 * H;
  expect(await filer.file(report())).toBe("commented");
  expect(gh.issues.length).toBe(1);
  expect(gh.comments[1]!.length).toBe(2);
});

test("a closed issue does not block a new one; another Fingerprint gets its own", async () => {
  let now = Date.parse("2026-12-01T10:00:00Z");
  const gh = fakeGitHub(() => now);
  const filer = githubFiler({ token: "tok", fetch: gh.fetch, now: () => now });
  await filer.file(report());
  await filer.file({ ...report(), fingerprint: FP + "2" });
  expect(gh.issues.length).toBe(2);
  gh.issues[0].state = "closed";
  await filer.file(report());
  expect(gh.issues.length).toBe(3);
});

test("a Drift that one city's collector has filed is not filed again by another's; another kind of failure is", async () => {
  const gh = fakeGitHub(() => Date.parse("2026-12-01T10:00:00Z"));
  const filer = githubFiler({ token: "tok", fetch: gh.fetch, now: () => Date.parse("2026-12-01T10:00:00Z") });
  expect(await filer.file({ ...report(), source: "kbh yogo" })).toBe("created");
  expect(await filer.file({ ...report(), source: "svendborg yogo" })).toBe("skipped");
  expect(await filer.file({ source: "kbh yogo", kind: "network", at: "" })).toBe("created");
  expect(await filer.file({ source: "svendborg yogo", kind: "network", at: "" })).toBe("created");
});

test("files nothing while an issue titled with the bare Fingerprint is open, whatever its label", async () => {
  let now = Date.parse("2026-12-01T10:00:00Z");
  const gh = fakeGitHub(() => now);
  const filer = githubFiler({ token: "tok", fetch: gh.fetch, now: () => now });
  gh.issues.push({ number: 1, state: "open", title: FP, labels: [], created_at: new Date(now).toISOString() });
  gh.comments[1] = [];
  now += 48 * H;
  expect(await filer.file(report())).toBe("skipped");
  expect(gh.issues.length).toBe(1);
  expect(gh.comments[1]!.length).toBe(0);
  gh.issues[0].state = "closed";
  expect(await filer.file(report())).toBe("created");
  gh.issues[0].state = "open"; // the daily check filed it after the collector: the collector's own stays quiet too
  now += 48 * H;
  expect(await filer.file(report())).toBe("skipped");
});

test("the second page of open issues counts, and a pull request with the title does not", async () => {
  const pages = [Array.from({ length: 100 }, (_, i) => ({ number: i + 1, title: FP, pull_request: {} })), [{ number: 101, title: FP }]];
  const fetch = (async (url: string) => new Response(JSON.stringify(pages[Number(new URL(url).searchParams.get("page")) - 1]))) as any;
  expect(await githubFiler({ token: "tok", fetch }).file(report())).toBe("skipped");
  const posted: string[] = [];
  const prOnly = (async (_: string, init: any) => (init.method === "POST" ? (posted.push(JSON.parse(init.body).title), new Response('{"number":1}')) : new Response(JSON.stringify([{ number: 1, title: FP, pull_request: {} }])))) as any;
  expect(await githubFiler({ token: "tok", fetch: prOnly }).file(report())).toBe("created");
  expect(posted).toEqual([TITLE]);
});

test("a GitHub failure is logged and never thrown", async () => {
  const logs: string[] = [];
  const filer = githubFiler({ token: "tok", fetch: (async () => new Response("no", { status: 403 })) as any, log: (e) => logs.push(e) });
  expect(await filer.file(report())).toBe("skipped");
  expect(logs).toEqual(["issue_failed"]);
  expect(await filer.resolve("kultunaut", "2026-12-01T10:00:00.000Z")).toBe(null);
  expect(logs).toEqual(["issue_failed", "issue_failed"]);
});

test("the issue body has no values: only the report's four fields, nothing else from an error", () => {
  const planted = "Roskilde-secret-42";
  // a report built from an error whose message holds a value can only carry its own fields
  const dirty = { ...report(), message: `city was ${planted}`, items: [planted] } as any;
  const body = issueBody(dirty);
  expect(body).not.toContain(planted);
  expect(body).toContain(FP);
});

test("without GITHUB_TOKEN the filer logs the issue it would file", async () => {
  const lines: [string, any][] = [];
  const filer = filerFromEnv({}, (e, x) => lines.push([e, x]));
  expect(await filer.file(report())).toBe("logged");
  expect(lines[0]![0]).toBe("issue_would_file");
  expect(lines[0]![1]).toMatchObject({ title: TITLE, labels: ["collector"] });
  expect(await loggingFiler(() => {}).file(report())).toBe("logged");
});

test("with GITHUB_TOKEN set, the REST filer is used", async () => {
  const gh = fakeGitHub(() => Date.now());
  const filer = filerFromEnv({ GITHUB_TOKEN: "tok" }, () => {}, gh.fetch);
  expect(await filer.file(report())).toBe("created");
});

test("any other failure is titled with its subject and kind, and its body has no Fingerprint", async () => {
  const gh = fakeGitHub(() => Date.parse("2026-12-01T10:00:00Z"));
  const filer = githubFiler({ token: "tok", fetch: gh.fetch });
  expect(await filer.file({ source: "absalon", kind: "network", skillVersion: "0.27.1", at: "2026-12-01T10:00:00.000Z" })).toBe("created");
  expect(await filer.file({ source: "places", kind: "failed", at: "2026-12-01T10:00:00.000Z" })).toBe("created");
  expect(gh.issues.map((i) => i.title)).toEqual(["collector: absalon: network", "collector: places: failed"]);
  expect(gh.issues[0].body).toContain("Kind: network");
  expect(gh.issues[0].body).not.toContain("Fingerprint");
  expect(gh.issues[1].body).not.toContain("Skill version");
  expect(gh.issues[0].body).toContain("closes this issue when it works again");
});

test("a subject that works again has its open issues closed with a comment, and no one else's", async () => {
  let now = Date.parse("2026-12-01T10:00:00Z");
  const gh = fakeGitHub(() => now);
  const filer = githubFiler({ token: "tok", fetch: gh.fetch, now: () => now });
  await filer.file(report());
  await filer.file({ source: "kultunaut", kind: "network", at: "x" });
  await filer.file({ source: "kultunaut pages", kind: "network", at: "x" });
  await filer.file({ source: "kultunautx", kind: "network", at: "x" });
  gh.issues.push({ number: 9, state: "open", title: FP }); // the daily check's own
  gh.comments[9] = [];
  expect(await filer.resolve("kultunaut", "2026-12-01T13:00:00.000Z")).toBe(2);
  expect(gh.issues.filter((i) => i.state === "open").map((i) => i.title)).toEqual(["collector: kultunaut pages: network", "collector: kultunautx: network", FP]);
  expect(gh.issues[0]).toMatchObject({ state: "closed", state_reason: "completed" });
  expect(gh.comments[1]!.at(-1).body).toBe("Works again: 2026-12-01T13:00:00.000Z. Closed by the website's collector.");
  expect(await filer.resolve("kultunaut", "y")).toBe(0);
  expect(gh.calls.filter((c) => c.startsWith("PATCH"))).toHaveLength(2);
});

test("without GITHUB_TOKEN closing is logged", async () => {
  const lines: [string, any][] = [];
  expect(await loggingFiler((e, x) => lines.push([e, x])).resolve("absalon", "t")).toBe(0);
  expect(lines).toEqual([["issue_would_close", { source: "absalon", at: "t" }]]);
});

test("keep holds one issue of a title: opened, its text changed, closed, and opened anew", async () => {
  const gh = fakeGitHub(() => 0);
  const filer = githubFiler({ token: "tok", fetch: gh.fetch });
  expect(await filer.keep("t", "pins", null)).toBe(true);
  expect(gh.issues).toHaveLength(0);
  await filer.keep("t", "pins", "one");
  await filer.keep("t", "pins", "one");
  expect(gh.issues).toMatchObject([{ title: "t", labels: ["pins"], body: "one", state: "open" }]);
  expect(gh.calls.filter((c) => c.startsWith("PATCH"))).toHaveLength(0);
  await filer.keep("t", "pins", "two");
  expect(gh.issues).toMatchObject([{ body: "two", state: "open" }]);
  await filer.keep("t", "pins", null);
  expect(gh.issues).toMatchObject([{ state: "closed" }]);
  await filer.keep("t", "pins", "three");
  expect(gh.issues).toMatchObject([{ state: "closed" }, { body: "three", state: "open" }]);
});
test("keep says when GitHub could not be asked", async () => {
  const filer = githubFiler({ token: "tok", fetch: (async () => new Response("no", { status: 502 })) as any });
  expect(await filer.keep("t", "pins", "one")).toBe(false);
});
