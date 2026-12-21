/** fetchDay runs the real skill code in-process; the network is a fake `deps.fetch`, so nothing leaves the machine. */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchDay } from "../../src/collect/fetch-day";

const stateRoot = mkdtempSync(join(tmpdir(), "collect-test-"));
process.on("exit", () => rmSync(stateRoot, { recursive: true, force: true }));

function counting(respond: () => Response) {
  const urls: string[] = [];
  const fake = (async (input: RequestInfo | URL) => {
    urls.push(String(input instanceof Request ? input.url : input));
    return respond();
  }) as typeof fetch;
  return { fake, urls };
}

describe("fetchDay", () => {
  test("a 404 is Drift: the envelope's kind and Fingerprint come back, nothing throws, upstream calls are counted", async () => {
    const { fake, urls } = counting(() => new Response("nope", { status: 404 }));
    const r = await fetchDay("kultunaut", "2026-11-21", { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.ok).toBe(false);
    expect(r.items).toEqual([]);
    expect(r.calls).toBe(1);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatchObject({ kind: "drift", code: 3 });
    expect(r.errors[0]!.fingerprint).toMatch(/:kultunaut:/);
    expect(urls.length).toBeGreaterThanOrEqual(1);
  });

  test("a 503 is network, not Drift, and carries no Fingerprint", async () => {
    const { fake } = counting(() => new Response("down", { status: 503 }));
    const r = await fetchDay("absalon", "2026-11-21", { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r.errors[0]).toMatchObject({ kind: "network", code: 5 });
    expect(r.errors[0]!.fingerprint).toBeUndefined();
  });

  test("brugbyen with an audience makes one call; without, one per group", async () => {
    const { fake } = counting(() => new Response("down", { status: 503 }));
    const one = await fetchDay("brugbyen", "2026-11-21", { audience: "børn", deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(one.calls).toBe(1);
    expect(one.errors[0]!.command).toBe("event list --group børn");
    const all = await fetchDay("brugbyen", "2026-11-21", { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(all.calls).toBe(3);
  });

  test("a call that takes too long is a timeout error, not a hang", async () => {
    const slow = (() => new Promise<Response>(() => {})) as unknown as typeof fetch;
    const r = await fetchDay("kultunaut", "2026-11-21", { timeoutMs: 50, deps: { fetch: slow, stateRoot } });
    expect(r.errors.map((e) => e.kind)).toEqual(["timeout"]);
  });

  test("a day that does not end is not complete", async () => {
    let n = 0;
    const card = () => `<div class="product" data-arrnr="${++n}"><a class="product-content" href="/x?ArrNr=${n}"></a><h3><strong>T</strong></h3><time>Lør. 21. nov. 2026 kl. 20, <b>Huset</b></time></div>`;
    const { fake, urls } = counting(() => new Response(`<!doctype html><html><body><div id="nautcontent">${Array.from({ length: 12 }, card).join("")}</div></body></html>`, { headers: { "content-type": "text/html" } }));
    const r = await fetchDay("kultunaut", "2026-11-21", { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(urls).toHaveLength(120);
    expect(r).toMatchObject({ ok: true, complete: false });
  });

  test("kglteater, hangaren, vega, parken, salsaacademy, jernbanecafeen, pylonen, rallys, femoeren, ffi, bellacenter, bartof, citizen, dyremark, parkrun, cykom, sydhavnensvinbar, forelsketienfart, mojo, rust, smk, knockknock, tivoli, salsavida, rundetaarn, sjaellandsgadebad, centralhjornet, stengade, tapperietbrus, dialektbar, cafebopa, kayakbar, taphouse, dortheasbar, kareten, nordhus, yogo, frederiksbergbadene, dgibyen, kbhbadeklub, saunasvala, luma, bodenhoffs, amagerrecords, cafeen, mato, kellervenner, quizforliv, kappabar, theglobe, dac, designmuseum, nordatlantens, vartov, swingshoes, tangodk, empirebio, tophaandbold, kbhallen, ungdomshuset, loppemarkeder and migogkbh are asked for what is cancelled too, and billetto for the whole text", async () => {
    const source = await Bun.file(new URL("../../src/collect/fetch-day.ts", import.meta.url)).text();
    expect(source.split("\n").find((l) => /N\.billetto/.test(l))).toContain("--full-text");
    for (const call of [/N\.kglteater/, /N\.hangaren/, /N\.vega/, /N\.parken/, /N\.salsaacademy/, /N\.jernbanecafeen/, /N\.pylonen/, /N\.rallys/, /N\.femoeren/, /N\.ffi/, /N\.bellacenter/, /N\.bartof/, /N\.citizen/, /N\.dyremark/, /N\.parkrun/, /N\.cykom/, /N\.sydhavnensvinbar/, /N\.forelsketienfart/, /N\.mojo/, /N\.rust/, /N\.smk/, /N\.knockknock/, /N\.tivoli/, /N\.salsavida/, /N\.rundetaarn/, /N\.sjaellandsgadebad/, /N\.centralhjornet/, /N\.stengade/, /N\.tapperietbrus/, /N\.dialektbar/, /N\.cafebopa/, /N\.kayakbar/, /N\.taphouse/, /N\.dortheasbar/, /N\.kareten/, /N\.nordhus/, /N\.yogo/, /N\.frederiksbergbadene/, /N\.dgibyen/, /N\.kbhbadeklub/, /N\.saunasvala/, /N\.luma/, /N\.bodenhoffs/, /N\.amagerrecords/, /N\.cafeen/, /N\.mato/, /N\.kellervenner/, /N\.quizforliv/, /N\.kappabar/, /N\.theglobe/, /N\.dac/, /N\.designmuseum/, /N\.nordatlantens/, /N\.vartov/, /N\.swingshoes/, /N\.tangodk/, /N\.empirebio/, /N\.tophaandbold/, /N\.kbhallen/, /N\.ungdomshuset/, /N\.loppemarkeder/, /N\.migogkbh/]) expect(source.split("\n").find((l) => call.test(l))).toContain("--include-cancelled");
  });
});

describe("absalon and Understory (#141)", () => {
  const D = "2030-12-11";
  // planted values only
  const calendar = [
    { title: "PLANTED JULEFROKOST", start: `${D}T17:00:00`, end: `${D}T23:00:00`, details: "350 kr.", permalink: "https://absaloncph.dk/begivenhed/a/", postId: 11, classNames: [] },
    { title: "PLANTED YOGA", start: `${D}T09:00:00`, end: `${D}T10:00:00`, details: "100 kr.", permalink: "https://absaloncph.dk/begivenhed/b/", postId: 12, classNames: [] },
    { title: "PLANTED BAR", start: `${D}T22:00:00`, end: `${D}T23:00:00`, details: "Gratis", permalink: "https://absaloncph.dk/begivenhed/c/", postId: 13, classNames: [] },
  ];
  const widget = (ids: string) => `<p>x</p><div class="understory-availability-widget" data-experience-ids="${ids}"></div>`;
  const posts = [{ id: 11, content: { rendered: widget("exp-1") } }, { id: 12, content: { rendered: widget("exp-2") } }, { id: 13, content: { rendered: "<p>no widget</p>" } }];
  const seats = (id: string, time: string, left: number) => ({ id, name: "N", time, endTime: null, availableSeats: { total: left }, totalSeats: { total: 10 }, displayPrice: null });
  const upcoming = { items: [{ date: D, times: [seats("exp-1", "17:00", 0), seats("exp-2", "09:00", 4)] }] };
  const site = (understory: () => Response) =>
    (async (input: RequestInfo | URL) => {
      const u = new URL(String(input instanceof Request ? input.url : input));
      if (u.hostname.endsWith("amazonaws.com")) return understory();
      if (u.pathname.startsWith("/wp-json/")) return Response.json(posts);
      return new Response(`<!doctype html><html><body><script>let piecalAJAX = {}; recurringEvents = ${JSON.stringify(calendar)};</script></body></html>`, { headers: { "content-type": "text/html" } });
    }) as typeof fetch;

  test("an occurrence whose Understory time has no seat left is sold out", async () => {
    const r = await fetchDay("absalon", D, { deps: { fetch: site(() => Response.json(upcoming)), stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ ok: true, calls: 2, warnings: [] });
    const onSale = Object.fromEntries(r.items.map((i) => [i.title, i.extra.onSale]));
    expect(onSale).toEqual({ "PLANTED JULEFROKOST": false, "PLANTED YOGA": undefined, "PLANTED BAR": undefined });
  });

  test("Understory down: the day keeps Absalon's events, without sold out, and says so as a warning", async () => {
    const r = await fetchDay("absalon", D, { deps: { fetch: site(() => new Response("down", { status: 503 })), stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ ok: true, complete: true, errors: [] });
    expect(r.items).toHaveLength(3);
    expect(r.items.some((i) => i.extra.onSale === false)).toBe(false);
    expect(r.warnings).toEqual([expect.objectContaining({ kind: "network", command: "understory availability list" })]);
  });
});

describe("teaterbilletter, Billetten and Tixly (#230)", () => {
  const D = "2030-12-11";
  // planted values only
  const item = (eventNo: number, title: string, url: string, utc: string) => ({
    eventNo, title, slug: title.toLowerCase(), ticketOperator: { url }, venue: { name: "Planted Scene", municipality: "Københavns Kommune" },
    scheduledShows: [{ dateTime: `${D}T${utc}:00`, type: "Almindelig åben" }],
  });
  const FOLKETEATRET = "https://billet.folketeatret.dk/da/buyingflow/tickets/30513/";
  const events = [
    item(146001, "PLANTED IDIOTER", FOLKETEATRET, "16:00"), // 17:00 in Copenhagen
    item(146307, "PLANTED HOLMES", "https://www.teaterbilletter.dk/link/eventcode/EV1", "13:00"), // 14:00
    item(146308, "PLANTED ANDET", "https://www.teaterbilletter.dk/link/eventcode/EV2", "18:30"), // 19:30
  ];
  const calendar = [
    { event_no: 146307, no: 9, event_name: "PLANTED HOLMES", location_name: "Planted Scene", show_date: `${D} 14:00:00`, availability: "1" },
    { event_no: 146308, no: 2, event_name: "PLANTED ANDET", location_name: "Planted Scene", show_date: `${D} 19:30:00`, availability: "2" },
  ];
  const tixly = `<html><body><table id="EventSelector"><tbody><tr class="event-select" data-value="85640"><td class="name">PLANTED IDIOTER</td><td class="price strong">Udsolgt!</td><td class="date">ons 11. dec 2030</td><td class="time">17:00</td></tr></tbody></table></body></html>`;
  const site = (o: { billetten?: () => Response; events?: object[] } = {}) => {
    const urls: URL[] = [];
    const fake = (async (input: RequestInfo | URL) => {
      const u = new URL(String(input instanceof Request ? input.url : input));
      urls.push(u);
      if (u.hostname === "teaterbilletter.billetten.dk") return (o.billetten ?? (() => Response.json({ status: 1, message: "ok", data: calendar })))();
      if (u.hostname === "billet.folketeatret.dk") return new Response(tixly, { headers: { "content-type": "text/html; charset=utf-8" } });
      return Response.json({ pagination: { pageCount: 1 }, items: o.events ?? events });
    }) as typeof fetch;
    return { fake, urls };
  };
  const onSale = (r: { items: { title: string; extra: { onSale?: boolean | null } }[] }) => Object.fromEntries(r.items.map((i) => [i.title, i.extra.onSale]));

  test("a show is sold out when Billetten's calendar or the Folketeatret production's booking page says so", async () => {
    const { fake, urls } = site();
    const r = await fetchDay("teaterbilletter", D, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ ok: true, complete: true, calls: 3, warnings: [], asked: ["billetten", "folketeatret"] });
    expect(onSale(r)).toEqual({ "PLANTED IDIOTER": false, "PLANTED HOLMES": false, "PLANTED ANDET": undefined });
    expect(urls.filter((u) => u.hostname === "billet.folketeatret.dk").map((u) => u.pathname)).toEqual(["/da/buyingflow/tickets/30513/"]);
    expect(urls.filter((u) => u.hostname === "teaterbilletter.billetten.dk").map((u) => [u.pathname, u.searchParams.get("year"), u.searchParams.get("month")])).toEqual([["/basm/get-calendar", "2030", "12"]]);
  });

  test("Billetten down: the day keeps its shows and Folketeatret's sold out, and says so as a warning", async () => {
    const r = await fetchDay("teaterbilletter", D, { deps: { fetch: site({ billetten: () => new Response("down", { status: 503 }) }).fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ ok: true, complete: true, errors: [] });
    expect(onSale(r)).toEqual({ "PLANTED IDIOTER": false, "PLANTED HOLMES": undefined, "PLANTED ANDET": undefined });
    expect(r.warnings).toEqual([expect.objectContaining({ kind: "network", command: "billetten availability list" })]);
  });

  test("no Folketeatret production that day: Folketeatret is not asked", async () => {
    const { fake, urls } = site({ events: events.slice(1) });
    const r = await fetchDay("teaterbilletter", D, { deps: { fetch: fake, stateRoot, retryDelays: [] } });
    expect(r).toMatchObject({ ok: true, calls: 2, warnings: [], asked: ["billetten"] });
    expect(urls.some((u) => u.hostname === "billet.folketeatret.dk")).toBe(false);
  });
});
