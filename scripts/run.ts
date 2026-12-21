// What the scripts of CI and the release share: the command runner, git, --flag lookup and the --dir value.

export type Run = (cmd: string[]) => Promise<string>;

/** Runs a command and returns its stdout; a non-zero exit throws with its stderr. */
export const spawn: Run = async (cmd) => {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  if (code !== 0) throw new Error(`${cmd.slice(0, 3).join(" ")} failed (${code}): ${err.trim()}`);
  return out;
};

export type Git = (args: string[], cwd: string) => { code: number; stdout: string; stderr: string };

export const git: Git = (args, cwd) => {
  const p = Bun.spawnSync(["git", ...args], { cwd, stdout: "pipe", stderr: "pipe" });
  return { code: p.exitCode, stdout: p.stdout.toString(), stderr: p.stderr.toString() };
};

export function flag(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

/**
 * The plugin's folder in its repo as --dir names it (`plugins/shop`, `./plugins/shop/`), without
 * leading `./` or trailing slashes; "" when the plugin is the repo's root (no --dir, or `.`).
 */
export function pluginDir(dir: string | undefined): string {
  const clean = (dir ?? "").replace(/^(\.\/+)+|\/+$/g, "");
  return clean === "." ? "" : clean;
}
