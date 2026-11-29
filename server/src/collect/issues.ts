// One GitHub issue per Drift Fingerprint the collector meets, titled `collector: <Fingerprint>` and labelled
// `collector`. The bare Fingerprint with label `drift` is the daily drift check's: the fixer acts only on that
// one, so the collector must not file it first. The filer is an interface: tests use a fake, a server without
// GITHUB_TOKEN only logs the issue it would file. Issue text holds shapes only (the Fingerprint, the
// source, the skill version, the time), never a value from the site: there is no field to carry one.
import type { Log } from "../log";

const LABEL = "collector";
export const issueTitle = (r: DriftReport) => `collector: ${r.fingerprint}`;

export interface DriftReport {
  /** `plugin:skill:operation:class:path:code`. */
  fingerprint: string;
  source: string;
  skillVersion: string;
  /** ISO time of this occurrence. */
  at: string;
}

export type FileResult = "created" | "commented" | "skipped" | "logged";

export interface IssueFiler {
  /** Files the report: a new issue, a comment (at most one a day) on the open one, or nothing (also when an issue titled with the bare Fingerprint is open). Never throws. */
  file(report: DriftReport): Promise<FileResult>;
}

export const issueBody = (r: DriftReport) =>
  [
    `Fingerprint: \`${r.fingerprint}\``,
    `Source: ${r.source}`,
    `Skill version: ${r.skillVersion}`,
    `Seen: ${r.at}`,
    "",
    "Filed by the website's collector when a source's response no longer matched its Contract. The website shows what was last collected until this is fixed (site-cli-creator `fix` mode).",
  ].join("\n");

const MARKER = "<!-- cph-drift -->";
export const commentBody = (r: DriftReport) => `${MARKER}\nStill drifting. Seen: ${r.at} (skill version ${r.skillVersion}).`;

/** Logs what it would file. For a server without GITHUB_TOKEN. */
export function loggingFiler(log: Log): IssueFiler {
  return {
    async file(r) {
      log("drift_issue_would_file", { title: issueTitle(r), labels: [LABEL], body: issueBody(r) });
      return "logged";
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
        "user-agent": "cph-activities-server",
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
  /** Default hoaj/cph-activities. */
  repo?: string;
  fetch?: typeof fetch;
  log?: Log;
  now?: () => number;
}

/** REST API filer: a token with issues scope only. */
export function githubFiler(o: GitHubFilerOptions): IssueFiler {
  const repo = o.repo ?? "hoaj/cph-activities";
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
        if (issues.some((i) => i.title === r.fingerprint)) return "skipped";
        const open = issues.find((i) => i.title === title);
        if (!open) {
          const made = await api("POST", `/repos/${repo}/issues`, { title, body: issueBody(r), labels: [LABEL] });
          log("drift_issue_created", { issue: made.number, title });
          return "created";
        }
        const since = new Date(now() - 24 * 3600_000).toISOString();
        if (Date.parse(open.created_at) > now() - 24 * 3600_000) return "skipped";
        const comments = await api("GET", `/repos/${repo}/issues/${open.number}/comments?since=${encodeURIComponent(since)}&per_page=100`);
        if (comments.some((c: any) => String(c.body).startsWith(MARKER))) return "skipped";
        await api("POST", `/repos/${repo}/issues/${open.number}/comments`, { body: commentBody(r) });
        log("drift_issue_commented", { issue: open.number, title });
        return "commented";
      } catch (e) {
        log("drift_issue_failed", { title, message: (e as Error).message });
        return "skipped";
      }
    },
  };
}

/** GITHUB_TOKEN set: the REST filer; otherwise the logging one. */
export function filerFromEnv(env: Record<string, string | undefined>, log: Log, f?: typeof fetch): IssueFiler {
  const token = env.GITHUB_TOKEN?.trim();
  return token ? githubFiler({ token, log, fetch: f, ...(env.GITHUB_REPO ? { repo: env.GITHUB_REPO } : {}) }) : loggingFiler(log);
}
