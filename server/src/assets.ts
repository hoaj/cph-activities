/** What is held in memory and sent whole: the page's files, and the days. */

export interface Asset {
  body: Uint8Array<ArrayBuffer>;
  /** Null when it would not be smaller. */
  gzip: Uint8Array<ArrayBuffer> | null;
  type: string;
  cache: string;
  etag: string;
}

export function asset(content: string | Uint8Array<ArrayBuffer>, type: string, cache: string): Asset {
  const body = typeof content === "string" ? new TextEncoder().encode(content) : content;
  const gzip = Bun.gzipSync(body);
  // weak: the same content, compressed or not
  return { body, gzip: gzip.length < body.length * 0.9 ? gzip : null, type, cache, etag: `W/"${new Bun.CryptoHasher("sha256").update(body).digest("hex").slice(0, 32)}"` };
}

export function send(req: Request, a: Asset, more: Record<string, string> = {}): Response {
  const headers: Record<string, string> = { etag: a.etag, "cache-control": a.cache, ...(a.gzip && { vary: "accept-encoding" }), ...more };
  if (req.headers.get("if-none-match")?.split(",").some((t) => t.trim() === a.etag)) return new Response(null, { status: 304, headers });
  const gzip = a.gzip && /\bgzip\b(?!\s*;\s*q=0(?:\.0+)?\s*(?:,|$))/i.test(req.headers.get("accept-encoding") ?? "") ? a.gzip : null;
  const body = gzip ?? a.body;
  return new Response(req.method === "HEAD" ? null : body, {
    headers: { ...headers, "content-type": a.type, "content-length": String(body.length), ...(gzip && { "content-encoding": "gzip" }) },
  });
}
