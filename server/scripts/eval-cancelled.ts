// What the model says of organisers' pages (#154), before its verdicts are trusted: every page of the store's coming days
// that is about its event and has a cancel word, read live, and the fixed cases in server/tests/collect/homes, each with
// what it should say. One line a case: expected (? for the store's), the answer (- when the page has no cancel word or is
// not about the event), whether it counts as cancelled, the case and the quote; then a summary with the wrong drops (a
// showing that goes ahead counted as cancelled) and the missed cancellations. The gate before a change to the prompt or
// the check is merged: exits non-zero on a wrong drop, a question that failed, or when no model was asked; a miss shows a
// cancelled event, the safe side. Needs LLM_API_KEY (LLM_BASE_URL, LLM_MODEL); without it only the prefilter runs. From
// the repo's root, in a directory linked to the service:
//   railway run bun server/scripts/eval-cancelled.ts [DATA_DIR, default ~/.cache/cph-activities]
import { homedir } from "node:os";
import { join } from "node:path";
import { llmFromEnv } from "../src/analyse";
import { askHome, homeKey, homeOf, homePage, homeQuestion, quotedYes, readHome, type HomePage } from "../src/collect/homes";
import { today } from "../src/collect/schedule";
import type { Row } from "../src/events";
import { inScope } from "../src/events/scope";
import { Store } from "../src/store";
import { CASES } from "../tests/collect/homes/cases";
import { row } from "../tests/events/helpers";

const dir = process.argv[2] ?? join(homedir(), ".cache", "cph-activities");
const llm = llmFromEnv(process.env);
if (!llm) console.log("LLM_API_KEY is not set: only the prefilter runs, no model is asked\n");

let asked = 0, tokens = 0, drops = 0, missed = 0, judged = 0, errors = 0;
const keys = new Set<string>();
/** One case: asks the model when the page reaches it, and prints the line. */
async function evaluate(name: string, r: Row, page: HomePage | null, expected: boolean | null): Promise<void> {
  const q = page && homeQuestion(page, r);
  // of the store's, only what reaches the model is a case
  if (!q && expected === null) return;
  if (q && expected === null) {
    // a row of another source with the same question is the same case
    if (keys.has(homeKey(q.input, ""))) return;
    keys.add(homeKey(q.input, ""));
  }
  let answer = "-", quote = "", counted = false;
  if (q && llm) {
    try {
      const a = await askHome(llm, q.input);
      asked++;
      tokens += a.tokens;
      [answer, quote, counted] = [a.cancelled, a.quote, quotedYes(a, q.text, r)];
    } catch (e) {
      answer = `failed (${(e as Error).message})`;
      errors++;
    }
  } else if (q) answer = "?";
  // without the model, only what the prefilter settles is judged
  const settled = expected !== null && (!q || !!llm);
  if (settled) judged++;
  // a question that failed judged nothing
  const ok = !settled || (counted === expected && !answer.startsWith("failed"));
  if (!ok && counted) drops++;
  if (!ok && !counted && expected) missed++;
  const said = expected === null ? "?" : expected ? "yes" : "no";
  console.log(`${ok ? "  " : "! "}${said.padEnd(4)}${answer.padEnd(8)}${(counted ? "cancelled" : "-").padEnd(10)}${name}${quote ? ` «${quote}»` : ""}`);
}

console.log(`expected, answer, counted, case («quote»)\n\nThe store's coming days (${dir}):`);
const store = new Store(join(dir, "events.sqlite"));
const rows = store.rowsFrom(today(Date.now())).filter((r) => inScope(r) && homeOf(r));
store.close();
const pages = new Map<string, HomePage | null | undefined>();
let failed = 0;
for (const r of rows) {
  const url = homeOf(r)!;
  if (!pages.has(url)) pages.set(url, await readHome(url).then((html) => (html === null ? null : homePage(html)), () => (failed++, undefined)));
  const page = pages.get(url);
  if (page) await evaluate(`${r.date} ${r.time ?? "--:--"} ${r.title} (${r.source}) ${url}`, r, page, null);
}
const withWord = [...pages.values()].filter(Boolean).length;

console.log(`\nThe fixed cases (server/tests/collect/homes):`);
for (const c of CASES) await evaluate(c.name, row(c.row), homePage(c.html), c.cancelled);

console.log(
  `\n${rows.length} rows of the coming days with an organiser's page, ${pages.size} pages read (${failed} could not be), ${withWord} with a cancel word, ` +
    `${keys.size} questions about their event. Fixed cases: ${CASES.length} (${CASES.filter((c) => c.cancelled).length} yes, ${CASES.filter((c) => !c.cancelled).length} no), ` +
    `${judged} judged: ${drops} wrong drops (expected no, counted yes), ${missed} missed cancellations. ` +
    (llm ? `The model (${llm.model}) was asked ${asked} times, ${tokens} tokens, ${errors} questions failed.` : "No model was asked."),
);
process.exit(drops || errors || !llm ? 1 : 0);
