// The events of the 14 days that have no pin, by source, with a few of each: what to look over after fixing a
// reported event, for others like it (server/README.md, "After a fix"). It reads the store only.
//   bun server/scripts/no-pin.ts <DATA_DIR>
import { join } from "node:path";
import { addDays } from "../src/clock";
import { DAYS, today } from "../src/collect/schedule";
import { placedDay } from "../src/places";
import { Store } from "../src/store";

const dir = process.argv[2];
if (!dir) throw new Error("usage: bun server/scripts/no-pin.ts <DATA_DIR>");
const store = new Store(join(dir, "events.sqlite"));
const by = new Map<string, string[]>();
let all = 0;
for (let i = 0; i < DAYS; i++) {
  const day = addDays(today(Date.now()), i);
  const { events, places, placeIds } = placedDay(store, day);
  all += events.length;
  events.forEach((e, n) => {
    const place = places.find((p) => p.id === placeIds[n]);
    if (place?.point) return;
    const source = e.rows[0]!.source;
    by.set(source, [...(by.get(source) ?? []), `${day} ${e.title} | ${place?.name || "-"} | ${place?.address || "-"}`]);
  });
}
store.close();
console.log(`${all} events, ${[...by.values()].flat().length} with no pin`);
for (const [source, list] of [...by].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`\n${source}: ${list.length}`);
  for (const line of list.slice(0, 8)) console.log(`  ${line}`);
}
