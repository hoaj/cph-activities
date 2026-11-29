const { loadDays } = await import(process.argv[2] + "/server/src/collect/days");
const r = await loadDays(["2026-12-05"], { timeoutMs: 80000, deps: { stateRoot: process.env.CLAUDE_JOB_DIR + "/tmp/state" } });
for (const x of r) console.log(x.source, x.ok, x.items.length, x.errors.map((e: any) => e.kind + ":" + e.message.slice(0, 80)));
await Bun.write(process.env.CLAUDE_JOB_DIR + "/tmp/proto/day.json", JSON.stringify(r.flatMap((x: any) => x.items)));
process.exit(0);
