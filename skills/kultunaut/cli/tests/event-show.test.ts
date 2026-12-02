import { afterEach, beforeEach, expect, test } from "bun:test";
import { Client } from "../src/runtime/call";
import eventShow from "../src/commands/event-show";
import site from "../src/site";
import { fakeFetch, makeDeps, tempHome } from "./helpers";

let home: ReturnType<typeof tempHome>;
beforeEach(() => (home = tempHome()));
afterEach(() => home.cleanup());

// The elements of a real event page (ArrNr=20565174) that the Operation reads, with planted words.
const page = (share: string) => `<!doctype html><html><body><div id="nautcontent"><div data-arrnr="1">
<h2 class="beta">Planted sangcafé</h2><div class="event-place"><a href="/perl/sted/type-nynaut/nr-1">Planted Kirke</a><p>Planted Gade 1, Valby</p></div>
<div class="event-date"><p>Ons. d. 2. december 2026, kl. 10.</p></div><div class="event-share">${share}</div>
<article class="event-description"><div><p>Planted tekst.</p></div><a class="bluebutton" href="https://www.planted-kirke.example/b/sangcafe-1" title="Se hjemmeside"><span>Læs mere på hjemmesiden</span></a></article>
</div></div></body></html>`;
const run = async (body: string) => {
  const f = fakeFetch(() => new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }));
  const c = new Client(site, makeDeps(f.fetch, home.dir).deps, { confirm: false });
  return (await eventShow.run(eventShow.args.parse({ url: "1" }), { call: (op, vars) => c.call(op, vars), session: { ids: {} }, note: () => {} })) as any;
};

test("the organiser's own page, from the share box's «Se hjemmeside»", async () => {
  const out = await run(page('<div><a class="whitebutton" href="https://www.planted-kirke.example/b/sangcafe-1" title="Se hjemmeside" target="_blank"><span class="ticket">Se hjemmeside</span></a></div>'));
  expect(out).toMatchObject({ title: "Planted sangcafé", home: "https://www.planted-kirke.example/b/sangcafe-1", url: "https://www.kultunaut.dk/perl/arrmore/type-nynaut?ArrNr=1" });
});
test("none when the page has no such link, or one to KultuNaut itself", async () => {
  expect((await run(page(""))).home).toBeNull();
  expect((await run(page('<a class="whitebutton" href="https://www.kultunaut.dk/perl/x" title="Se hjemmeside">Se hjemmeside</a>'))).home).toBeNull();
});
