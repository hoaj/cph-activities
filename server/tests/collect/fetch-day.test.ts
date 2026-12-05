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

  test("kglteater, hangaren, vega and loppemarkeder are asked for what is cancelled too, and billetto for the whole text", async () => {
    const source = await Bun.file(new URL("../../src/collect/fetch-day.ts", import.meta.url)).text();
    expect(source.split("\n").find((l) => /N\.billetto/.test(l))).toContain("--full-text");
    for (const call of [/N\.kglteater/, /N\.hangaren/, /N\.vega/, /N\.loppemarkeder/]) expect(source.split("\n").find((l) => call.test(l))).toContain("--include-cancelled");
  });
});
