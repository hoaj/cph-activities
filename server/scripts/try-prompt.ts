// Asks the analysis model with this checkout's prompt, for the weekly check of the analysis (maintainer/analysis.md): what a changed prompt answers
// before it is merged. Reads a JSON array of inputs (the archive's `input`), prints a JSON array of the answers in their
// order, null for one that failed. Needs LLM_API_KEY (LLM_BASE_URL, LLM_MODEL), e.g. from the service's variables:
//   railway run -s hvaskerder -e production -- bun server/scripts/try-prompt.ts <inputs.json> [city]
import { cities } from "../cities";
import { ask, llmFromEnv, PROMPT_VERSION, type Analysis } from "../src/analyse";

const [file, id = "kbh"] = process.argv.slice(2);
const city = cities[id as keyof typeof cities];
if (!file || !city) throw new Error("usage: bun server/scripts/try-prompt.ts <inputs.json> [city]");
const llm = llmFromEnv(process.env);
if (!llm) throw new Error("LLM_API_KEY is not set");
const inputs = (await Bun.file(file).json()) as string[];
const answers: (Analysis | null)[] = new Array(inputs.length).fill(null);
let next = 0, failed = 0;
// four at once, as the collector asks
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < inputs.length) {
    const i = next++;
    try {
      answers[i] = (await ask(llm, city, inputs[i]!)).analysis;
    } catch (e) {
      failed++;
      console.error(`input ${i}: ${(e as Error).message}`);
    }
  }
}));
console.error(`PROMPT_VERSION ${PROMPT_VERSION}, model ${llm.model}: ${inputs.length - failed} answered, ${failed} failed`);
console.log(JSON.stringify(answers));
