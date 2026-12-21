import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { analyseDays, ask, CATEGORIES, keysOf, parseAnalysis, PROMPT, PROMPT_VERSION, SUBCATEGORIES, TRIES, upgraded, type Analysis } from "../../src/analyse";
import { placedDay } from "../../src/places";
import { Store } from "../../src/store";
import { DAY, row } from "../events/helpers";

const AT = "2026-12-05T09:00:00.000Z";
const LLM = { baseUrl: "https://llm.example.test/v1", apiKey: "planted-key", model: "planted-model" };
const ANSWER: Analysis = { category: "koncert", subcategory: null, forKids: false, minAge: null, maxAge: null, adultsOnly: false, free: null, lowestPrice: 150, language: "none", outdoor: false, access: "open", belongs: true, reason: "", startTime: null };
let store: Store;
let logs: [string, any][];
beforeEach(() => {
  store = new Store(":memory:");
  logs = [];
});
afterEach(() => store.close());

const opts = (over: Partial<Parameters<typeof analyseDays>[2]> = {}) => ({ llm: LLM, log: (e: string, f?: any) => void logs.push([e, f]), now: () => Date.parse(AT), stopped: () => false, ...over });
const counting = (answer: (input: string) => Analysis = () => ANSWER) => {
  const inputs: string[] = [];
  return { inputs, ask: async (_: unknown, input: string) => (inputs.push(input), { analysis: answer(input), tokens: 800 }) };
};

describe("the answer", () => {
  test("is taken when it has the shape asked for, in a code fence too", () => {
    expect(parseAnalysis(JSON.stringify(ANSWER))).toEqual(ANSWER);
    expect(parseAnalysis("```json\n" + JSON.stringify({ ...ANSWER, minAge: 3.4 }) + "\n```")).toEqual({ ...ANSWER, minAge: 3 });
  });
  test("has one of the twelve categories, and one of its own kinds or none", () => {
    expect(parseAnalysis(JSON.stringify({ ...ANSWER, category: "spil", subcategory: "quiz" }))).toMatchObject({ category: "spil", subcategory: "quiz" });
    expect(parseAnalysis(JSON.stringify({ ...ANSWER, category: "scene", subcategory: "comedy" }))).toMatchObject({ category: "scene", subcategory: "comedy" });
    // a kind of another category, or none it knows, is none; the answer stands
    expect(parseAnalysis(JSON.stringify({ ...ANSWER, category: "koncert", subcategory: "comedy" }))?.subcategory).toBeNull();
    expect(parseAnalysis(JSON.stringify({ ...ANSWER, category: "koncert" }))?.subcategory).toBeNull();
    expect(parseAnalysis(JSON.stringify({ ...ANSWER, category: "comedy" }))).toBeNull();
    expect(parseAnalysis(JSON.stringify({ ...ANSWER, category: "quiz" }))).toBeNull();
  });
  test("the prompt lists the categories and each one's kinds by the keys the page knows, in their order", () => {
    const listed: Record<string, string[]> = {};
    let at = "";
    for (const line of PROMPT.slice(PROMPT.indexOf("\ncategory,"), PROMPT.indexOf("\nforKids:")).split("\n")) {
      const c = /^- "([a-z-]+)":/.exec(line), k = /^  - "([a-z-]+)":/.exec(line);
      if (c) listed[(at = c[1]!)] = [];
      else if (k) listed[at]!.push(k[1]!);
    }
    expect(listed).toEqual(Object.fromEntries(CATEGORIES.map((c) => [c, [...SUBCATEGORIES[c]]])));
  });
  test("an event is filed by what is done at it, not the room it is in: a reading in a sauna is a talk, not sauna (#359)", () => {
    expect(PROMPT_VERSION).toBeGreaterThanOrEqual(12);
    const wellness = PROMPT.split("\n").find((l) => l.startsWith('- "wellness":'))!;
    expect(wellness).toContain("A reading, a talk or a concert one comes to listen to is scene or koncert even when it is held in a sauna");
    // the other way round stays sauna: a gus with music is no concert
    expect(wellness).toContain("a saunagus with music, a story or a theme is still sauna");
  });
  test("an answer under the prompt before is read in today's categories: stand-up and talks on the stage, exhibitions as art", () => {
    expect(upgraded({ category: "comedy", forKids: false })).toEqual({ category: "scene", subcategory: "comedy", forKids: false });
    expect(upgraded({ category: "foredrag" })).toEqual({ category: "scene", subcategory: "foredrag" });
    expect(upgraded({ category: "udstilling" })).toEqual({ category: "kunst", subcategory: null });
    expect(upgraded({ category: "koncert" })).toEqual({ category: "koncert", subcategory: null });
    expect(upgraded({ category: "spil", subcategory: "quiz" })).toEqual({ category: "spil", subcategory: "quiz" });
  });
  test("an answer under the prompt before 11 is read in today's categories: yoga and meditation as wellness, play rooms as play, film and the merged kinds where they went", () => {
    const moved = (category: string, subcategory: string | null) => { const a = upgraded({ category, subcategory }); return [a.category, a.subcategory]; };
    expect(moved("sport", "yoga")).toEqual(["wellness", "yoga"]);
    expect(moved("sport", "meditation")).toEqual(["wellness", "meditation"]);
    expect(moved("andet", "ceremoni")).toEqual(["wellness", "meditation"]);
    expect(moved("andet", "legestue")).toEqual(["leg", "legestue"]);
    expect(moved("film", "opera")).toEqual(["scene", "opera"]);
    expect(moved("film", "biograf")).toEqual(["scene", null]);
    expect([moved("koncert", "hiphop"), moved("scene", "dans"), moved("scene", "litteratur"), moved("kunst", "museum"), moved("workshop", "reparation"), moved("spil", "bingo")]).toEqual([["koncert", "rock-pop"], ["scene", "opera"], ["scene", "foredrag"], ["kunst", "udstilling"], ["workshop", "tekstil"], ["spil", "quiz"]]);
    // what did not move stays, its kind too
    expect([moved("sport", "loeb"), moved("andet", "dating"), moved("andet", null)]).toEqual([["sport", "loeb"], ["andet", "dating"], ["andet", null]]);
    // every answer of the prompt before lands in a category and a kind of today's
    for (const [c, ks] of Object.entries({ koncert: ["rock-pop", "jazz", "klassisk", "faellessang", "hiphop", "folk"], klub: ["klubnat", "fest", "dansefest"], scene: ["teater", "comedy", "dans", "opera", "foredrag", "litteratur"], kunst: ["udstilling", "museum", "rundvisning", "byvandring"], film: ["biograf", "opera", "festival"], marked: ["jul", "loppe", "design", "mad"], mad: ["faellesspisning", "smagning", "middag", "kursus"], workshop: ["tegning", "keramik", "tekstil", "reparation", "skrivning", "krea"], sport: ["yoga", "dans", "meditation", "loeb", "traening", "tilskuer"], spil: ["quiz", "bingo", "braetspil", "barspil"], andet: ["snak", "dating", "legestue", "ceremoni"] }))
      for (const k of [...ks, null]) {
        const [cat, sub] = moved(c, k);
        expect(CATEGORIES).toContain(cat as never);
        if (sub !== null) expect(SUBCATEGORIES[cat as keyof typeof SUBCATEGORIES] as readonly string[]).toContain(sub);
      }
  });
  test("has the ages it is for in whole years, the oldest too", () => {
    const ages = (minAge: unknown, maxAge: unknown) => parseAnalysis(JSON.stringify({ ...ANSWER, forKids: true, minAge, maxAge }));
    expect([ages(3, 8), ages(0.4, 1.2), ages(5, null)].map((a) => [a?.minAge, a?.maxAge])).toEqual([[3, 8], [0, 1], [5, null]]);
    // an answer without the oldest age is not the shape asked for
    const { maxAge: _, ...old } = ANSWER;
    expect(parseAnalysis(JSON.stringify(old))).toBeNull();
  });
  test("is none when a field is not of its kind", () => {
    for (const bad of [{ category: "Koncert" }, { language: "english" }, { forKids: "yes" }, { minAge: -1 }, { maxAge: "8" }, { free: "maybe" }, { access: "closed" }, { access: null }]) expect(parseAnalysis(JSON.stringify({ ...ANSWER, ...bad }))).toBeNull();
    expect(parseAnalysis("no json")).toBeNull();
  });

  test("belongs only when anyone may go (access open)", () => {
    const belongs = (access: string) => parseAnalysis(JSON.stringify({ ...ANSWER, access, belongs: true }))?.belongs;
    expect(["open", "members", "course", "service", "aid", "advert"].map(belongs)).toEqual([true, false, false, false, false, false]);
  });

  test("a start time is HH:MM, and anything else none (#187)", () => {
    const time = (startTime: unknown) => parseAnalysis(JSON.stringify({ ...ANSWER, startTime }))?.startTime;
    expect([time("20:00"), time("19.00"), time("9:30"), time(" 11:30 ")]).toEqual(["20:00", "19:00", "09:30", "11:30"]);
    for (const no of [null, undefined, "", "kl. 19", "24:00", "19:60", 1900, "19:00-21:00"]) expect(time(no)).toBeNull();
  });
  test("is asked of an OpenAI-compatible endpoint, which answers no shape: thrown", async () => {
    const sent: any[] = [];
    const answering = (content: string) => (async (url: string, init: RequestInit) => (sent.push([url, JSON.parse(init.body as string), (init.headers as any).Authorization]), Response.json({ choices: [{ message: { content } }], usage: { total_tokens: 812 } }))) as unknown as typeof fetch;
    expect(await ask(LLM, "Title: Planted", answering(JSON.stringify(ANSWER)))).toEqual({ analysis: ANSWER, tokens: 812 });
    expect(sent[0][0]).toBe("https://llm.example.test/v1/chat/completions");
    expect(sent[0][1]).toMatchObject({ model: "planted-model", temperature: 0, response_format: { type: "json_object" } });
    expect(sent[0][1].messages[1]).toEqual({ role: "user", content: "Title: Planted" });
    expect(sent[0][2]).toBe("Bearer planted-key");
    await expect(ask(LLM, "x", answering("{}"))).rejects.toThrow("no analysis");
    await expect(ask(LLM, "x", (async () => new Response("", { status: 503 })) as unknown as typeof fetch)).rejects.toThrow("503");
  });
});

describe("one question per event", () => {
  const series = (date: string, time: string) => row({ id: `kultunaut:9@${date}`, title: "Planted jazz", venue: "Planted Hus", date, time, extra: { description: "Planted text." } });
  test("an event's key has no date or time: a series on three days and at two hours is one question", async () => {
    for (const [d, t] of [[DAY, "19:00"], ["2026-12-06", "20:30"], ["2026-12-07", "19:00"]] as const) store.saveDay("kultunaut", d, [series(d, t)], AT);
    const c = counting();
    expect(await analyseDays(store, DAY, opts({ ask: c.ask }))).toEqual({ asked: 1, answered: 1, tokens: 800 });
    expect(c.inputs[0]).toBe("Title: Planted jazz\nPlace: Planted Hus\nText: Planted text.");
    expect(c.inputs[0]).not.toContain("2026");
    expect(store.analyses(keysOf(placedDay(store, "2026-12-07")).map((k) => k.key)).size).toBe(1);
  });
  test("what was asked once is never asked again; a changed text is", async () => {
    store.saveDay("kultunaut", DAY, [series(DAY, "19:00")], AT);
    const c = counting();
    await analyseDays(store, DAY, opts({ ask: c.ask }));
    await analyseDays(store, DAY, opts({ ask: c.ask }));
    expect(c.inputs).toHaveLength(1);
    store.saveDay("kultunaut", DAY, [{ ...series(DAY, "19:00"), extra: { description: "Planted new text." } }], AT);
    await analyseDays(store, DAY, opts({ ask: c.ask }));
    expect(c.inputs).toHaveLength(2);
  });
  test("the model reads the longest text, the sources' categories, audience and age, and the price", async () => {
    store.saveDay("brugbyen", DAY, [row({ source: "brugbyen", title: "Planted puppets", venue: "Planted Bibliotek", categories: ["Teater"], audience: ["børn"], ageFrom: 3, priceText: "Gratis", free: true, extra: { description: "Short.", text: "A much longer planted text about puppets." } })], AT);
    const c = counting();
    await analyseDays(store, DAY, opts({ ask: c.ask }));
    expect(c.inputs[0]).toBe("Title: Planted puppets\nPlace: Planted Bibliotek\nPrice: Gratis; free\nSource categories: Teater\nAudience: børn\nAge from: 3\nText: A much longer planted text about puppets.");
  });
  test("a house's name of the day does not change the key: the event's own place is read", async () => {
    store.saveDay("kultunaut", DAY, [{ ...series(DAY, "19:00"), address: "Planted Vej 1" }], AT);
    const others = (d: string) => [1, 2].map((k) => row({ id: `kultunaut:o${k}@${d}`, title: `Planted other ${k}`, venue: "Planted Pavillon", address: "Planted Vej 1", date: d }));
    store.saveDay("kultunaut", "2026-12-06", [{ ...series("2026-12-06", "19:00"), address: "Planted Vej 1" }, ...others("2026-12-06")], AT);
    const c = counting();
    await analyseDays(store, DAY, opts({ ask: c.ask }));
    expect(c.inputs.filter((i) => i.startsWith("Title: Planted jazz")).map((i) => i.split("\n")[1])).toEqual(["Place: Planted Hus, Planted Vej 1"]);
  });
  test("the key changes with the prompt's version", () => {
    expect(PROMPT_VERSION).toBeGreaterThan(0);
  });
  test("what is kept when its dates are pruned", async () => {
    store.saveDay("kultunaut", DAY, [series(DAY, "19:00")], AT);
    await analyseDays(store, DAY, opts({ ask: counting().ask }));
    const keys = keysOf(placedDay(store, DAY)).map((k) => k.key);
    store.prune("2026-12-20");
    expect(store.analyses(keys).size).toBe(1);
  });
});

describe("a looking", () => {
  test("logs what does not belong, and keeps it", async () => {
    store.saveDay("kultunaut", DAY, [row({ title: "Planted course" })], AT);
    await analyseDays(store, DAY, opts({ ask: counting(() => ({ ...ANSWER, belongs: false, reason: "A course over weeks." })).ask }));
    expect(logs.find(([e]) => e === "not_belonging")?.[1]).toEqual({ source: "kultunaut", title: "Planted course", reason: "A course over weeks." });
  });
  test("ends at three failures in a row, and throws", async () => {
    store.saveDay("kultunaut", DAY, Array.from({ length: 6 }, (_, k) => row({ title: `Planted ${k}` })), AT);
    let n = 0;
    const failing = async () => (n++, Promise.reject(new Error("LLM answered 401")));
    await expect(analyseDays(store, DAY, opts({ ask: failing, concurrency: 1 }))).rejects.toThrow("401");
    expect(n).toBe(3);
    expect(logs.filter(([e]) => e === "analyse_failed")).toHaveLength(3);
  });
  test("one failure among answers is asked again the next time", async () => {
    store.saveDay("kultunaut", DAY, [row({ title: "Planted a" }), row({ title: "Planted b" })], AT);
    let first = true;
    const once = async (_: unknown, input: string) => {
      if (first && input.includes("Planted a")) return (first = false), Promise.reject(new Error("timeout"));
      return { analysis: ANSWER, tokens: 1 };
    };
    expect(await analyseDays(store, DAY, opts({ ask: once, concurrency: 1 }))).toMatchObject({ asked: 2, answered: 1 });
    expect(await analyseDays(store, DAY, opts({ ask: once, concurrency: 1 }))).toMatchObject({ asked: 1, answered: 1 });
  });
  test("an event the model cannot answer is asked TRIES times, then not again", async () => {
    store.saveDay("kultunaut", DAY, [row({ title: "Planted poison" }), row({ title: "Planted fine" })], AT);
    const tries = new Map<string, number>();
    let poisoned = 0;
    const ask = async (_: unknown, input: string) => (input.includes("poison") ? (poisoned++, Promise.reject(new Error("LLM answered no analysis"))) : { analysis: ANSWER, tokens: 1 });
    for (let k = 0; k < TRIES + 3; k++) await analyseDays(store, DAY, opts({ ask, tries, concurrency: 1 }));
    expect(poisoned).toBe(TRIES);
    expect(logs.filter(([e, f]) => e === "analyse_failed" && f.gaveUp)).toHaveLength(1);
  });
  test("stops asking when stopped", async () => {
    store.saveDay("kultunaut", DAY, Array.from({ length: 5 }, (_, k) => row({ title: `Planted ${k}` })), AT);
    const c = counting();
    let stop = false;
    await analyseDays(store, DAY, opts({ ask: async (l, i) => ((stop = true), c.ask(l, i)), stopped: () => stop, concurrency: 1 }));
    expect(c.inputs).toHaveLength(1);
  });
});
