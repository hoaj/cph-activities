// The events of the 14 days the analysis says do not belong on the website, with its reason, by source: what /api/days
// leaves out (#144). It reads the store only.
//   bun server/scripts/not-belonging.ts <DATA_DIR> [city]
import { join } from "node:path";
import { cities, dirOf } from "../cities";
import { keysOf } from "../src/analyse";
import { days } from "../src/clock";
import { today } from "../src/collect/schedule";
import { placedDay } from "../src/places";
import { Store } from "../src/store";

const [dir, id = "kbh"] = process.argv.slice(2);
const city = cities[id as keyof typeof cities];
if (!dir || !city) throw new Error("usage: bun server/scripts/not-belonging.ts <DATA_DIR> [city]");
const store = new Store(join(dirOf(dir, city), "events.sqlite"), city);
const by = new Map<string, Set<string>>();
let all = 0, analysed = 0;
for (const day of days(today(Date.now()))) {
  const placed = placedDay(store, day);
  const keys = keysOf(placed).map((k) => k.key);
  const found = store.analyses(keys);
  all += keys.length;
  placed.events.forEach((e, n) => {
    const a = found.get(keys[n]!);
    if (a) analysed++;
    if (!a || a.belongs) return;
    const source = e.rows[0]!.source;
    (by.get(source) ?? by.set(source, new Set()).get(source)!).add(`${e.title} | ${a.reason}`);
  });
}
store.close();
console.log(`${all} events, ${analysed} analysed, ${[...by.values()].reduce((n, s) => n + s.size, 0)} that do not belong`);
for (const [source, list] of [...by].sort((a, b) => b[1].size - a[1].size)) {
  console.log(`\n${source}: ${list.size}`);
  for (const line of list) console.log(`  ${line}`);
}
