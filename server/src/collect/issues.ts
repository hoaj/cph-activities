// One GitHub issue per failure the collector meets twice in a row, labelled `collector` and titled
// `collector: <subject>: <kind>`, with a Drift's Fingerprint after `drift: `. The collector closes a subject's issues
// when it works again. The bare Fingerprint with label `drift` is the daily drift check's, which the
// maintainer routine fixes by maintainer/drift.md, so the collector must not file it first. The filer is an interface: tests use a fake, a server without
// GITHUB_TOKEN only logs what it would file. Issue text holds shapes only (the source, the kind, the Fingerprint, the
// skill version, the time), never a value from the site: there is no field to carry one.
import type { City } from "../../cities/city";
import type { Log } from "../log";

const LABEL = "collector";

export interface FailureReport {
  /** What failed: a source's days (`kultunaut`), its event pages (`kultunaut pages`), or a step (`places`, `prune`). */
  source: string;
  /** The envelope's kind (`drift`, `network`, `input`, `session`, `bug`, `timeout`), or `crash`, `failed` and `empty`. */
  kind: string;
  /** Drift only: `plugin:skill:operation:class:path:code`. */
  fingerprint?: string;
  /** A source's only. */
  skillVersion?: string;
  /** ISO time of this occurrence. */
  at: string;
}
/** The name the filer's first users knew. */
export type DriftReport = FailureReport;

export const issueTitle = (r: FailureReport) => `collector: ${r.source}: ${r.kind}${r.fingerprint ? `: ${r.fingerprint}` : ""}`;
/** Whether an open issue's title is one of this subject's. */
export const titleOf = (subject: string, title: string) => title.startsWith(`collector: ${subject}: `);

export type FileResult = "created" | "commented" | "skipped" | "logged";

export interface IssueFiler {
  /** Files the report: a new issue, a comment (at most one a day) on the open one, or nothing (also when an issue titled with the bare Fingerprint is open). Never throws. */
  file(report: FailureReport): Promise<FileResult>;
  /** Closes the open issues of a subject that works again, with a comment saying when: how many, or null when GitHub could not be asked (then try again later). Never throws. */
  resolve(source: string, at: string): Promise<number | null>;
  /** Keeps one open issue of this title with this text: opens it, changes its text, or closes it when the text is null. False when GitHub could not be asked. Never throws. */
  keep(title: string, label: string, body: string | null): Promise<boolean>;
}

export const issueBody = (r: FailureReport) =>
  [
    ...(r.fingerprint ? [`Fingerprint: \`${r.fingerprint}\``] : []),
    `Source: ${r.source}`,
    `Kind: ${r.kind}`,
    ...(r.skillVersion ? [`Skill version: ${r.skillVersion}`] : []),
    `Seen: ${r.at}`,
    "",
    r.fingerprint
      ? "Filed by the website's collector when a source's response no longer matched its Contract twice in a row. The website shows what was last collected until this is fixed (site-cli-creator `fix` mode)."
      : r.kind === "empty"
        ? "Filed by the website's collector when a visit to this source gave no row twice in a row, though its command did not fail: it had given at least 3 events for the dates it was asked, or some and its answer could not read more than one of its rows. The server's log on Railway has the counts (`source_done`, `empty`). The website keeps the source's rows of the dates whose answer called itself incomplete; an answer that called itself complete has removed them."
        : `Filed by the website's collector when this failed twice in a row (kind \`${r.kind}\`). The server's log on Railway has the message. The website shows what was last collected until then.`,
    "",
    "The collector closes this issue when it works again.",
  ].join("\n");

const MARKER = "<!-- cph-drift -->";
export const commentBody = (r: FailureReport) => `${MARKER}\nStill failing. Seen: ${r.at}${r.skillVersion ? ` (skill version ${r.skillVersion})` : ""}.`;
export const resolvedBody = (at: string) => `Works again: ${at}. Closed by the website's collector.`;

/** One city's reports: each subject, and so each title, begins with the city, "kbh kultunaut". */
export const filerFor = (city: City, filer: IssueFiler): IssueFiler => ({
  file: (r) => filer.file({ ...r, source: `${city.id} ${r.source}` }),
  resolve: (subject, at) => filer.resolve(`${city.id} ${subject}`, at),
  keep: (title, label, body) => filer.keep(`${city.id} ${title}`, label, body),
});

/** Logs what it would file. For a server without GITHUB_TOKEN. */
export function loggingFiler(log: Log): IssueFiler {
  return {
    async file(r) {
      log("issue_would_file", { title: issueTitle(r), labels: [LABEL], body: issueBody(r) });
      return "logged";
    },
    async resolve(source, at) {
      log("issue_would_close", { source, at });
      return 0;
    },
    async keep(title, label, body) {
      log(body === null ? "issue_would_close" : "issue_would_file", { title, ...(body !== null && { labels: [label], body }) });
      return true;
    },
  };
}

/** One authenticated call to the GitHub REST API. An error names the method, path and status, never the body. */
export function githubApi(o: { token: string; fetch?: typeof fetch }) {
  const f = o.fetch ?? fetch;
  return async (method: string, path: string, body?: unknown): Promise<any> => {
    const res = await f(`https://api.github.com${path}`, {
      method,
      headers: {
        authorization: `Bearer ${o.token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "hvaskerder-server",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) throw new Error(`GitHub ${method} ${path.split("?")[0]} answered ${res.status}`);
    return res.json();
  };
}

export interface GitHubFilerOptions {
  token: string;
  /** Default hoaj/hvaskerder. */
  repo?: string;
  fetch?: typeof fetch;
  log?: Log;
  now?: () => number;
}

/** REST API filer: a token with issues scope only. */
export function githubFiler(o: GitHubFilerOptions): IssueFiler {
  const repo = o.repo ?? "hoaj/hvaskerder";
  const now = o.now ?? Date.now;
  const log: Log = o.log ?? (() => {});
  const api = githubApi({ token: o.token, fetch: o.fetch });

  /** The open issues, listed (not searched: the search index lags a new issue, which would allow a duplicate). Any label: a user's report may lack its own. */
  const listOpen = async (): Promise<any[]> => {
    const open: any[] = [];
    for (let page = 1; page <= 5; page++) {
      const list = await api("GET", `/repos/${repo}/issues?state=open&per_page=100&page=${page}`);
      open.push(...list.filter((i: any) => !i.pull_request));
      if (list.length < 100) break;
    }
    return open;
  };

  return {
    async file(r) {
      const title = issueTitle(r);
      try {
        const issues = await listOpen();
        // the daily check's own issue, or another city's of the same Drift, stands for it: the maintainer routine has it
        if (r.fingerprint && issues.some((i) => i.title !== title && (i.title === r.fingerprint || i.title.endsWith(`: drift: ${r.fingerprint}`)))) return "skipped";
        const open = issues.find((i) => i.title === title);
        if (!open) {
          const made = await api("POST", `/repos/${repo}/issues`, { title, body: issueBody(r), labels: [LABEL] });
          log("issue_created", { issue: made.number, title });
          return "created";
        }
        const since = new Date(now() - 24 * 3600_000).toISOString();
        if (Date.parse(open.created_at) > now() - 24 * 3600_000) return "skipped";
        const comments = await api("GET", `/repos/${repo}/issues/${open.number}/comments?since=${encodeURIComponent(since)}&per_page=100`);
        if (comments.some((c: any) => String(c.body).startsWith(MARKER))) return "skipped";
        await api("POST", `/repos/${repo}/issues/${open.number}/comments`, { body: commentBody(r) });
        log("issue_commented", { issue: open.number, title });
        return "commented";
      } catch (e) {
        log("issue_failed", { title, message: (e as Error).message });
        return "skipped";
      }
    },
    async resolve(source, at) {
      let closed = 0;
      try {
        for (const i of await listOpen()) {
          if (!titleOf(source, i.title)) continue;
          await api("POST", `/repos/${repo}/issues/${i.number}/comments`, { body: resolvedBody(at) });
          await api("PATCH", `/repos/${repo}/issues/${i.number}`, { state: "closed", state_reason: "completed" });
          log("issue_closed", { issue: i.number, title: i.title });
          closed++;
        }
      } catch (e) {
        log("issue_failed", { title: `collector: ${source}`, message: (e as Error).message });
        return null;
      }
      return closed;
    },
    async keep(title, label, body) {
      try {
        const open = (await listOpen()).find((i) => i.title === title);
        if (body === null) {
          if (!open) return true;
          await api("PATCH", `/repos/${repo}/issues/${open.number}`, { state: "closed", state_reason: "completed" });
          log("issue_closed", { issue: open.number, title });
        } else if (!open) {
          const made = await api("POST", `/repos/${repo}/issues`, { title, body, labels: [label] });
          log("issue_created", { issue: made.number, title });
        } else if (String(open.body).replaceAll("\r", "").trim() !== body.trim()) {
          await api("PATCH", `/repos/${repo}/issues/${open.number}`, { body });
          log("issue_changed", { issue: open.number, title });
        }
        return true;
      } catch (e) {
        log("issue_failed", { title, message: (e as Error).message });
        return false;
      }
    },
  };
}

/** GITHUB_TOKEN set: the REST filer; otherwise the logging one. */
export function filerFromEnv(env: Record<string, string | undefined>, log: Log, f?: typeof fetch): IssueFiler {
  const token = env.GITHUB_TOKEN?.trim();
  return token ? githubFiler({ token, log, fetch: f, ...(env.GITHUB_REPO ? { repo: env.GITHUB_REPO } : {}) }) : loggingFiler(log);
}
