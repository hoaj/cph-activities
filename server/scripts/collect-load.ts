// How much each source is asked a day, and how many of its events are first fetched each day and how far ahead of
// their date (hoaj/cph-activities#299). It reads the store only.
//   bun server/scripts/collect-load.ts <DATA_DIR> [from YYYY-MM-DD, default a week ago]
import { join } from "node:path";
import { Store } from "../src/store";

const [dir, from = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10)] = process.argv.slice(2);
if (!dir) throw new Error("usage: bun server/scripts/collect-load.ts <DATA_DIR> [from]");
const store = new Store(join(dir, "events.sqlite"));
console.log("runs and requests a day (Copenhagen):");
for (const l of store.loads(from)) console.log(`  ${l.source.padEnd(22)} ${l.day}  runs ${String(l.runs).padStart(4)}  requests ${String(l.requests).padStart(5)}`);
console.log("\nevents first fetched a day (UTC), and how many days ahead of their date at the median:");
for (const s of store.firstSeen(from)) console.log(`  ${s.source.padEnd(22)} ${s.day}  new ${String(s.events).padStart(4)}  ahead ${s.aheadDays.toFixed(1)} days`);
store.close();
