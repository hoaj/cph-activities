// Every account's posts and the events read out of them, kept in one file: a post is asked of the model once, and an
// account that cannot be read keeps its events for KEEP_FOR.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Failure, type Kind } from "../runtime/envelope";
import { ensureStateDir, stateDir, writePrivateJson } from "../runtime/session";
import site from "../site";
import type { Account } from "./accounts";
import { readPosts, type Post } from "./posts";
import { copenhagen, PROMPT_VERSION, readEvents, type Llm, type PostEvent } from "./read";

const HOUR = 3600_000;
const KEEP_FOR = 72 * HOUR;
/** After its sign-in page Instagram is not asked from this address for so long, nor for an account that failed. */
const REST = 2 * HOUR;
/** Older posts are not read: what they announced has been. */
const MAX_AGE_DAYS = 45;

/** A post whose events have been read. */
interface Read {
  time: string;
  url: string;
  text: string | null;
  /** Of the text: an edited one is read again. */
  hash: string;
  events: PostEvent[];
}
interface State {
  prompt: number;
  walledUntil: number;
  /** `at`: the last good reading, 0 before the first. `failed`: the last try, when it failed. */
  accounts: Record<string, { at: number; posts: Record<string, Read>; failed?: { at: number; kind: Kind; message: string; blocked?: string } }>;
}

type Env = Record<string, string | undefined>;
/** On the website's server its data folder, which outlives a release; else the skill's own state folder. */
const homeOf = (env: Env): string => (env.DATA_DIR ? join(env.DATA_DIR, "state", "instagram") : stateDir(site, env));
const hashOf = (p: Post): string => createHash("sha256").update(p.text ?? "").digest("hex").slice(0, 16);

function load(file: string): State {
  try {
    const s = JSON.parse(readFileSync(file, "utf8")) as State;
    // a new prompt: every post still on its account's page is read again, the others keep their events
    if (s.prompt !== PROMPT_VERSION) for (const a of Object.values(s.accounts)) for (const p of Object.values(a.posts)) p.hash = "";
    return { ...s, prompt: PROMPT_VERSION };
  } catch {
    // none yet, or unreadable: every post is read once
  }
  return { prompt: PROMPT_VERSION, walledUntil: 0, accounts: {} };
}

export interface Found {
  account: Account;
  /** `<post>-<number>`, the same as long as the post is not edited. */
  id: string;
  post: Read;
  event: PostEvent;
  /** The post announces this event alone, so its whole text is about it. */
  alone: boolean;
}

export async function collect(accounts: readonly Account[], llm: Llm, env: Env, note: (s: string) => void, now = Date.now()): Promise<{ found: Found[]; whole: boolean; unread: number }> {
  const home = ensureStateDir(homeOf(env));
  const file = join(home, "events.json");
  const state = load(file);
  let whole = true, unread = 0, answered = 0;
  let gone: Failure | undefined;

  /** From this address, and through the server's proxy while Instagram shows this address its sign-in page. */
  const read = async (user: string) => {
    const proxy = env.FACEBOOK_PROXY;
    if (now >= state.walledUntil) {
      try {
        return await readPosts(user, home, env);
      } catch (e) {
        if (!(e instanceof Failure) || !e.details.blocked) throw e;
        state.walledUntil = now + REST;
        if (!proxy) throw e;
      }
    }
    if (!proxy) throw new Failure("network", "Instagram showed its sign-in page lately and is not asked now", { blocked: "sign-in-wall" });
    return readPosts(user, home, env, proxy);
  };

  for (const { user } of accounts) {
    const kept = (state.accounts[user] ??= { at: 0, posts: {} });
    try {
      const { failed } = kept;
      if (failed && now - failed.at < REST) throw new Failure(failed.kind, failed.message, failed.blocked ? { blocked: failed.blocked } : {});
      const { posts } = await read(user);
      const before = kept.posts;
      const oldest = posts.filter((p) => !p.pinned).map((p) => p.time).sort()[0] ?? "";
      // a post the page no longer has room for is kept while an event of it is to come; a newer one that is gone was deleted
      const next = Object.fromEntries(Object.entries(before).filter(([id, p]) => !posts.some((q) => q.id === id) && p.time < oldest && p.events.some((e) => e.dates.some((d) => d >= copenhagen(now)))));
      await Promise.all(
        posts.map(async (p) => {
          const hash = hashOf(p);
          if (before[p.id]?.hash === hash) return void (next[p.id] = before[p.id]!);
          if (now - Date.parse(p.time) > MAX_AGE_DAYS * 24 * HOUR) return;
          try {
            next[p.id] = { time: p.time, url: p.url, text: p.text, hash, events: await readEvents(llm, user, p) };
            answered++;
          } catch (e) {
            // tried again the next time, since it is not kept
            unread++;
            note(`${user}: a post could not be read: ${(e as Error).name}`);
            if (before[p.id]) next[p.id] = before[p.id]!;
          }
        }),
      );
      state.accounts[user] = { at: now, posts: next };
    } catch (e) {
      const f = e instanceof Failure ? e : new Failure("bug", `${user}: ${(e as Error).name}`);
      if (!kept.failed || now - kept.failed.at >= REST) kept.failed = { at: now, kind: f.kind, message: f.message, ...(f.details.blocked && { blocked: f.details.blocked }) };
      whole = false;
      // the other accounts are read all the same, and kept for when this one works again or is taken off the list
      if (now - kept.at > KEEP_FOR) gone ??= f;
      note(`${user}: not read now, its events are from the last reading`);
    }
    // another city's accounts, in the same file, may have been read meanwhile
    const latest = load(file);
    state.walledUntil = Math.max(state.walledUntil, latest.walledUntil);
    writePrivateJson(file, { ...latest, walledUntil: state.walledUntil, accounts: { ...latest.accounts, [user]: state.accounts[user] } });
  }
  if (gone) throw gone;
  // several posts and not one answer: the model or its key is gone, which an incomplete answer would never tell
  if (unread > 1 && !answered) throw new Failure("network", `The model answered for none of ${unread} posts`);

  const found = accounts.flatMap((account) =>
    Object.entries(state.accounts[account.user]?.posts ?? {}).flatMap(([id, post]) => post.events.map((event, i) => ({ account, id: `${id}-${i}`, post, event, alone: post.events.length === 1 }))),
  );
  return { found, whole: whole && unread === 0, unread };
}
