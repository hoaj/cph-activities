// An account's newest posts, from the instagram-posts binary, which keeps a reading for MAX_AGE.
import { join } from "node:path";
import { z } from "zod";
import { Failure } from "../runtime/envelope";

/** Minutes a reading is used again: Instagram is asked at most four times a day per account. */
const MAX_AGE = 360;
const TIMEOUT_MS = 60_000;

const post = z.object({ id: z.string(), url: z.string(), time: z.string(), text: z.string().nullable(), images: z.array(z.string()), pinned: z.boolean() });
export type Post = z.infer<typeof post>;
const answer = z.object({ readAt: z.string(), posts: z.array(post) });
export type Reading = z.infer<typeof answer>;

type Env = Record<string, string | undefined>;

/** Runs `instagram-posts post list`. Throws a Failure: `blocked` in its details when Instagram showed its sign-in page. */
export async function readPosts(user: string, home: string, env: Env, proxy?: string): Promise<Reading> {
  const bin = env.INSTAGRAM_POSTS_BIN ?? "instagram-posts";
  let child;
  try {
    child = Bun.spawn([bin, "post", "list", "--user", user, "--max-age", String(MAX_AGE)], {
      // only what it needs: it never sees the model's key
      env: { PATH: env.PATH, HOME: env.HOME, SITE_CLI_HOME: join(home, "posts"), SITE_CLI_NONINTERACTIVE: "1", ...(proxy && { SITE_CLI_PROXY: proxy }) },
      stdout: "pipe", stderr: "ignore", timeout: TIMEOUT_MS,
    });
  } catch {
    throw new Failure("input", "The instagram-posts program is missing: install https://github.com/hoaj/instagram-posts-plugin and set INSTAGRAM_POSTS_BIN to its binary.");
  }
  const [out, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  let json: any;
  try {
    json = JSON.parse(out);
  } catch {
    throw new Failure(child.signalCode ? "network" : "bug", `instagram-posts gave no JSON for ${user} (exit ${code})`);
  }
  if (code === 5) throw new Failure("network", `Instagram did not answer for ${user}`, json.error?.blocked ? { blocked: json.error.blocked } : {});
  // the program's own message holds no site data
  if (code !== 0) throw new Failure("bug", `instagram-posts failed for ${user} (exit ${code}): ${json.error?.fingerprint ?? json.error?.message ?? "no message"}`);
  return answer.parse(json);
}
