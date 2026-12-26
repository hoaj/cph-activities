import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import eventList from "../src/commands/event-list";
import { ACCOUNTS } from "../src/lib/accounts";
import { collect } from "../src/lib/collect";
import { dated, type PostEvent } from "../src/lib/read";
import { failure, tempHome } from "./helpers";

// The program and the model are fakes: a script that prints what the test wrote, and a server that answers from the post's text.
const DAY = 86_400_000;
const day = (n: number) => new Date(Date.now() + n * DAY).toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const event = (o: object = {}) => ({ title: "Planted Quiz", dates: [day(3)], dateWords: "in three days", time: "19:00", endTime: null, venue: null, account: null, price: null, free: true, words: null, ...o });
const post = (id: string, o: object = {}) => ({ id, url: `https://www.instagram.com/p/${id}/`, time: new Date(Date.now() - DAY).toISOString(), text: `text of ${id}`, images: [], pinned: false, ...o });

let home: ReturnType<typeof tempHome>;
let model: ReturnType<typeof Bun.serve>;
let answers: Record<string, unknown[] | number>;
let asked: { text: string; pictures: number }[];
let env: Record<string, string>;
const saved = { ...process.env };

beforeAll(() => {
  model = Bun.serve({
    port: 0,
    async fetch(req) {
      if (new URL(req.url).pathname === "/poster.jpg") return new Response("jpg", { headers: { "content-type": "image/jpeg" } });
      const { messages } = (await req.json()) as any;
      const text = messages[1].content[0].text.split("Text:\n")[1];
      asked.push({ text, pictures: messages[1].content.filter((c: any) => c.type === "image_url" && c.image_url.url.startsWith("data:image/jpeg;base64,")).length });
      const a = answers[text] ?? [];
      return typeof a === "number" ? new Response("", { status: a }) : Response.json({ choices: [{ message: { content: JSON.stringify({ events: a }) } }] });
    },
  });
});
afterAll(() => void model.stop(true));
beforeEach(() => {
  home = tempHome();
  [answers, asked] = [{}, []];
  const bin = join(home.dir, "bin");
  writeFileSync(bin, `#!/bin/sh\necho "$4 \${SITE_CLI_PROXY:-own} \${LLM_API_KEY:-nokey}" >> ${home.dir}/calls\nf=${home.dir}/$4\nif [ -z "$SITE_CLI_PROXY" ] && [ -f "$f.wall" ]; then echo '{"error":{"blocked":"sign-in-wall"}}'; exit 5; fi\ncat "$f"; exit $(cat "$f.exit" 2>/dev/null || echo 0)\n`);
  chmodSync(bin, 0o755);
  for (const a of ACCOUNTS.kbh!) posts(a.user);
  env = { PATH: process.env.PATH!, HOME: home.dir, SITE_CLI_HOME: join(home.dir, "state"), INSTAGRAM_POSTS_BIN: bin, LLM_API_KEY: "planted", LLM_BASE_URL: String(model.url).replace(/\/$/, "") };
});
afterEach(() => {
  process.env = { ...saved };
  home.cleanup();
});
const posts = (user: string, ...ps: object[]) => writeFileSync(join(home.dir, user), JSON.stringify({ readAt: new Date().toISOString(), posts: ps }));
const calls = () => (existsSync(join(home.dir, "calls")) ? readFileSync(join(home.dir, "calls"), "utf8").trim().split("\n") : []);
const run = async (args: object = {}) => {
  process.env = { ...env };
  return (await eventList.run((eventList.args as any).parse({ from: day(1), to: day(14), ...args }), { note: () => {} } as never)) as any;
};
const llm = () => ({ baseUrl: env.LLM_BASE_URL!, apiKey: "planted", model: "planted" });

describe("event list", () => {
  test("a bar's quiz at the bar, read from the text and the poster, linking to the post", async () => {
    posts("raindogs_nv", post("P1", { images: [`${env.LLM_BASE_URL}/poster.jpg`] }));
    answers["text of P1"] = [event()];
    const r = await run();
    expect(r).toMatchObject({ total: 1, complete: true, unreadable: 0 });
    expect(r.events).toEqual([
      {
        id: `P1-0-${day(3)}`, title: "Planted Quiz", date: day(3), time: "19:00", endTime: null, venue: "Rain Dogs NV", address: "Borgskrivervej 1, 2400 København NV", area: "kbh", priceDKK: 0, priceText: null, free: true,
        soldOut: null, cancelled: false, url: "https://www.instagram.com/p/P1/", account: "raindogs_nv", ticketUrl: null, description: "text of P1",
      },
    ]);
    expect(asked).toEqual([{ text: "text of P1", pictures: 1 }]);
    expect((eventList.output as any).safeParse(r).success).toBe(true);
  });

  test("--city: only that city's accounts are read; a city with none is refused", async () => {
    expect((eventList.args as any).safeParse({ city: "plantedby" }).success).toBe(false);
    const own = ACCOUNTS.svendborg;
    ACCOUNTS.svendborg = [{ user: "plantedbar", venue: "Planted Bar", address: "Planted Gade 1, 5700 Svendborg" }];
    try {
      posts("plantedbar", post("S1"));
      posts("raindogs_nv", post("P1"));
      answers["text of S1"] = answers["text of P1"] = [event()];
      process.env = { ...env };
      const args = { ...(eventList.args as any).parse({ from: day(1), to: day(14) }), city: "svendborg" };
      const r = (await eventList.run(args, { note: () => {} } as never)) as any;
      expect(r.events.map((e: any) => [e.venue, e.address, e.area])).toEqual([["Planted Bar", "Planted Gade 1, 5700 Svendborg", "svendborg"]]);
      expect(calls()).toEqual(["plantedbar own nokey"]);
    } finally {
      ACCOUNTS.svendborg = own;
    }
  });

  test("two cities read at once: neither forgets what the other has read", async () => {
    posts("raindogs_nv", post("P1"));
    posts("plantedbar", post("S1"));
    answers["text of S1"] = answers["text of P1"] = [event()];
    const read = (user: string) => collect([{ user }], llm(), env, () => {});
    await Promise.all([read("raindogs_nv"), read("plantedbar")]);
    expect(asked).toHaveLength(2);
    await Promise.all([read("raindogs_nv"), read("plantedbar")]);
    expect(asked).toHaveLength(2);
  });

  test("a programme's later slides are read too", async () => {
    posts("broensstreetfood", post("B2", { images: Array(3).fill(`${env.LLM_BASE_URL}/poster.jpg`) }));
    await run();
    expect(asked).toEqual([{ text: "text of B2", pictures: 3 }]);
  });

  test("a later slide that cannot be had does not cost the post", async () => {
    posts("broensstreetfood", post("B3", { images: [`${env.LLM_BASE_URL}/poster.jpg`, "http://127.0.0.1:1/gone.jpg"] }));
    answers["text of B3"] = [event()];
    expect(await run()).toMatchObject({ total: 1, complete: true });
    expect(asked).toEqual([{ text: "text of B3", pictures: 1 }]);
  });

  test("Broens Gadekøkken's run, whose start only the month's programme picture gives, is at Broens", async () => {
    posts("broensstreetfood", post("B1", { images: [`${env.LLM_BASE_URL}/poster.jpg`] }));
    answers["text of B1"] = [event({ title: "Broens løbeklub", time: "18:00" })];
    expect((await run()).events.map((e: any) => [e.title, e.time, e.venue, e.address, e.account])).toEqual([
      ["Broens løbeklub", "18:00", "Broens Gadekøkken", "Strandgade 95, 1401 København K", "broensstreetfood"],
    ]);
  });

  test("the clubs Jolene's and Baggen's nights are at the clubs", async () => {
    posts("jolenebar", post("J1"));
    posts("baggenkbh", post("K1"));
    answers["text of J1"] = [event({ title: "Mainstream" })];
    answers["text of K1"] = [event({ title: "Bass Club" })];
    expect((await run()).events.map((e: any) => [e.title, e.venue, e.address]).sort()).toEqual([
      ["Bass Club", "Baggen", "Flæsketorvet 17, 1711 København V"],
      ["Mainstream", "Jolene", "Flæsketorvet 81-85, 1711 København V"],
    ]);
  });

  test("a guide's list: an event per line and date, each at its own place with its own words, never invented ones", async () => {
    posts("cphevents", post("G1", { text: "Sat: Market, free @planted.hall\nSun: Bingo, 50kr @plantedbar" }));
    answers["Sat: Market, free @planted.hall\nSun: Bingo, 50kr @plantedbar"] = [
      event({ title: "Market", dates: [day(4), day(5)], time: null, venue: "Planted Hall", account: "Planted.Hall", words: "Market, free @planted.hall" }),
      event({ title: "Bingo", dates: [day(5)], time: null, venue: "Planted Bar", account: "plantedbar", price: 50, free: null, words: "A great night of bingo" }),
    ];
    const r = await run();
    expect(r.events.map((e: any) => [e.date, e.title, e.venue, e.address, e.account, e.priceDKK, e.free, e.description])).toEqual([
      [day(4), "Market", "Planted Hall", null, "planted.hall", 0, true, "Market, free @planted.hall"],
      [day(5), "Bingo", "Planted Bar", null, "plantedbar", 50, false, null],
      [day(5), "Market", "Planted Hall", null, "planted.hall", 0, true, "Market, free @planted.hall"],
    ]);
  });

  test("an event on the month's poster and in a post of its own is one, from its own post; the poster's others get the poster's text", async () => {
    posts("raindogs_nv", post("OWN", { time: new Date(Date.now() - 3 * DAY).toISOString() }), post("MONTH"));
    answers["text of OWN"] = [event({ title: "RAP BINGO" })];
    answers["text of MONTH"] = [event({ title: "Rap Bingo" }), event({ title: "Darts", words: "not in the text" })];
    expect((await run()).events.map((e: any) => [e.title, e.url, e.description])).toEqual([
      ["Darts", "https://www.instagram.com/p/MONTH/", "text of MONTH"],
      ["RAP BINGO", "https://www.instagram.com/p/OWN/", "text of OWN"],
    ]);
  });

  test("a post is asked once, and again when it is edited", async () => {
    posts("raindogs_nv", post("P1"));
    answers["text of P1"] = [event()];
    await run();
    expect((await run()).total).toBe(1);
    expect(asked).toHaveLength(1);
    posts("raindogs_nv", post("P1", { text: "CANCELLED" }));
    expect((await run()).total).toBe(0);
  });

  test("an event stays when its post has left the page, and goes when the post was deleted", async () => {
    const at = (d: number) => ({ time: new Date(Date.now() - d * DAY).toISOString() });
    posts("raindogs_nv", post("NEW", at(1)), post("OLD", at(5)));
    answers["text of NEW"] = [event({ title: "New" })];
    answers["text of OLD"] = [event({ title: "Old" })];
    await run();
    posts("raindogs_nv", post("NEWEST", at(0)), post("MID", at(3)), post("PIN", { ...at(40), pinned: true }));
    expect((await run()).events.map((e: any) => e.title)).toEqual(["Old"]);
  });

  test("a post the model cannot read makes the answer incomplete, and is tried again", async () => {
    posts("raindogs_nv", post("P1"));
    answers["text of P1"] = 500;
    expect(await run()).toMatchObject({ events: [], complete: false, unreadable: 1 });
    answers["text of P1"] = [event()];
    expect(await run()).toMatchObject({ total: 1, complete: true });
  });

  test("no answer for several posts fails the run: the model is gone", async () => {
    posts("raindogs_nv", post("P1"), post("P2"));
    answers["text of P1"] = answers["text of P2"] = 401;
    expect(await failure(run())).toMatchObject({ kind: "network" });
  });

  test("a cancelled event is one, shown when asked for", async () => {
    posts("raindogs_nv", post("P1"));
    answers["text of P1"] = [event({ cancelled: true })];
    expect((await run()).total).toBe(0);
    expect((await run({ includeCancelled: true })).events[0].cancelled).toBe(true);
  });

  test("an event the model garbled costs itself alone; two starts are two showings, none is the same", async () => {
    posts("raindogs_nv", post("P1"));
    answers["text of P1"] = [event({ title: null }), event({ price: "50" }), event({ time: "21:00" }), event({ time: null })];
    expect((await run()).events.map((e: any) => [e.time, e.priceDKK])).toEqual([["19:00", 0], ["21:00", 0]]);
  });

  test("an account that is gone fails the run after the others are read, and is not asked again for two hours", async () => {
    writeFileSync(join(home.dir, "raindogs_nv"), '{"error":{"message":"no such account"}}');
    writeFileSync(join(home.dir, "raindogs_nv.exit"), "2");
    posts("cphevents", post("G1"));
    expect(await failure(run())).toMatchObject({ kind: "bug" });
    expect(asked.map((a) => a.text)).toEqual(["text of G1"]);
    expect(await failure(run())).toMatchObject({ kind: "bug" });
    expect(calls().filter((c) => c.startsWith("raindogs_nv"))).toHaveLength(1);
  });

  test("a wall: the address rests, an account's events stay from its last reading for three days, then the run fails", async () => {
    posts("raindogs_nv", post("P1"));
    answers["text of P1"] = [event()];
    await run();
    const before = calls().length;
    for (const a of ACCOUNTS.kbh!) writeFileSync(join(home.dir, `${a.user}.wall`), "");
    expect(await run()).toMatchObject({ total: 1, complete: false });
    expect(calls()).toHaveLength(before + 1); // the first wall ends the asking
    await run();
    expect(calls()).toHaveLength(before + 1);
    expect(await failure(collect(ACCOUNTS.kbh!, llm(), env, () => {}, Date.now() + 4 * DAY))).toMatchObject({ kind: "network", details: { blocked: "sign-in-wall" } });
  });

  test("with the server's proxy a walled account is read through it, and the program never sees the model's key", async () => {
    env.FACEBOOK_PROXY = "http://planted.example:80";
    writeFileSync(join(home.dir, "raindogs_nv.wall"), "");
    posts("raindogs_nv", post("P1"));
    answers["text of P1"] = [event()];
    expect(await run()).toMatchObject({ total: 1, complete: true });
    expect(calls().slice(0, 2)).toEqual(["raindogs_nv own nokey", "raindogs_nv http://planted.example:80 nokey"]);
  });

  test("no key, no program: wrong input that says what to do", async () => {
    env.INSTAGRAM_POSTS_BIN = join(home.dir, "nothing");
    expect(await failure(run())).toMatchObject({ kind: "input" });
    delete env.LLM_API_KEY;
    expect(await failure(run())).toMatchObject({ kind: "input" });
  });
});

test("dated: a date must be real, ahead, given by words, and on the weekday they name", () => {
  // 2030-12-20 is a Friday
  const ok = (dates: string[], dateWords: string | null) => dated({ dates, dateWords } as PostEvent, "2030-12-18");
  expect(ok(["2030-12-20"], "FRIDAY 20TH DECEMBER")).toBe(true);
  expect(ok(["2030-12-20"], "på fredag")).toBe(true);
  expect(ok(["2030-12-20", "2030-12-21", "2030-12-22"], "Fri–Sun")).toBe(true);
  expect(ok(["2030-12-20"], "20/12")).toBe(true);
  expect(ok(["2030-12-20"], "Thursday 20th")).toBe(false);
  expect(ok(["2030-12-20"], null)).toBe(false);
  expect(ok(["2030-12-17"], "17/12")).toBe(false);
  expect(ok(["2030-02-30"], "30/2")).toBe(false);
  expect(ok(["2031-12-20"], "20/12")).toBe(false);
  expect(ok(["2030-12-20", "2030-12-21", "2030-12-22", "2030-12-23"], "20-23/12")).toBe(false);
});
