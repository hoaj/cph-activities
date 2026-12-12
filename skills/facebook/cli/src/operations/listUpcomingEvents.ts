// From captures/event-list/ (GET /:page/upcoming_hosted_events signed out, and its POST /api/graphql/ pagination calls).
// The page carries its soonest 8 events in no JSON call: one of its `<script type="application/json">` holds the Relay
// data of the page's events section (`section_type: "EVENTS"`), deep in a `require` list whose indexes move. The rest
// come as the visitor scrolls, from the tab's own pagination query, 8 at a time, which answers signed out. So this is
// a page read (runtime/page-read.ts): the page is opened in Chrome, its dialogs closed and the tab scrolled until the
// last answer has no next page; when the scrolling stops early, the steps send the query again from the page with the
// last end_cursor (lib/paging.ts). The response transform finds the section by its type, checks it, and adds the
// events of every answer for the upcoming collection. A page with no upcoming events still has the section, with no
// upcoming collection in it; a page that does not exist or is not public has no section at all, and only "Facebook"
// as its title.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { jsonDocuments } from "../runtime/page-read";
import { eventIdsIn, MAX_CALLS, nextCursor, PAGINATION, REPLAY_HEADERS, withCursor } from "../lib/paging";

/** Buttons a signed-out visitor closes, in English and Danish (Chrome takes the computer's language). */
const DISMISS = ["Decline optional cookies", "Afvis valgfrie cookies", "Close", "Luk"];

const event = z.object({
  id: z.string().min(1),
  name: z.string(),
  is_canceled: z.boolean(),
  url: z.string().min(1),
  event_creator: z.object({ name: z.string() }).nullish(),
  // a FreeformPlace holds what the host typed (an address, or a name); a place that is a page has its name there
  event_place: z.object({ __typename: z.string(), contextual_name: z.string().nullish() }).nullable(),
});

const pageItems = z.object({
  edges: z.array(
    z.object({
      node: z.object({
        node: event,
        actions_renderer: z.object({ event: z.object({ start_timestamp: z.number() }) }),
      }),
    }),
  ),
  page_info: z.object({ has_next_page: z.boolean() }),
});

/** An answer of the pagination query: the next events of one collection of the page (upcoming or past). */
const answer = z.object({ data: z.object({ node: z.object({ id: z.string(), pageItems }) }) });

const section = z.object({
  nav_collections: z.object({ nodes: z.array(z.object({ id: z.string(), url: z.string().nullish() })) }),
  all_collections: z.object({
    nodes: z.array(
      z.object({
        id: z.string(),
        style_renderer: z.object({
          collection: z.object({ pageItems }),
        }),
      }),
    ),
  }),
});

/** The first object anywhere in `v` whose `section_type` is "EVENTS". */
function findSection(v: unknown): unknown {
  if (!v || typeof v !== "object") return undefined;
  if ((v as Record<string, unknown>).section_type === "EVENTS") return v;
  for (const x of Object.values(v)) {
    const found = findSection(x);
    if (found) return found;
  }
  return undefined;
}

export default defineOperation({
  name: "GET /:page/upcoming_hosted_events",
  effect: "read",
  rest: { method: "GET", path: "/:page/upcoming_hosted_events" },
  page: {
    collect: { url: "/api/graphql/", header: { name: "x-fb-friendly-name", value: PAGINATION } },
    html: { title: "title", scripts: { css: 'script[type="application/json"]', all: true } },
    // The events' pictures, a video cover and the fonts are not read; Facebook's scripts and styles come from the cache.
    block: ["image", "media", "font", /^https:\/\/scontent[^/]*\.fbcdn\.net\//, /^https:\/\/video[^/]*\.fbcdn\.net\//],
    cache: true,
    steps: async (page, collected) => {
      // The tab's own pagination request and its answers, kept to send it again when the scrolling stops early.
      let template: { body: string; headers: Record<string, string> } | undefined;
      const texts: Promise<string>[] = [];
      let lastText = "";
      page.on("response", (r) => {
        const h = r.request().headers();
        if (h["x-fb-friendly-name"] !== PAGINATION) return;
        const body = r.request().postData();
        if (body) template = { body, headers: Object.fromEntries(REPLAY_HEADERS.flatMap((k) => (h[k] ? [[k, h[k]!]] : []))) };
        const text = r.text().catch(() => "");
        texts.push(text);
        void text.then((t) => (lastText = t));
      });
      // Scroll until the last answer has no next page, or no new answer came three times in a row. A tab whose HTML says
      // that more events follow is waited for longer before its first answer: on a slow machine Facebook's scripts took
      // more than the 8 seconds, and the page passed for one with at most 8 events.
      const more = await page.evaluate(() => Array.from(document.querySelectorAll('script[type="application/json"]')).some((s) => s.textContent?.includes('"section_type":"EVENTS"') && s.textContent.includes('"has_next_page":true')));
      let last = -1;
      let still = 0;
      for (let i = 0; (more && last <= 0 && i < 30) || (i < 15 && still < 3); i++) {
        for (const name of DISMISS) {
          const button = page.getByRole("button", { name, exact: true });
          if (await button.count()) await button.first().click({ timeout: 2000 }).catch(() => {});
        }
        await page.mouse.move(640, 400);
        await page.mouse.wheel(0, 3000);
        await page.waitForTimeout(2000);
        const n = collected();
        still = n === last ? still + 1 : 0;
        last = n;
        if (n > 0 && lastText && !nextCursor(jsonDocuments(lastText) ?? [])) break;
      }
      // Past the scrolling: the next page, again and again, from the last answer's cursor. Each answer is collected like
      // the page's own, so the Contract reads it the same way.
      const read = await Promise.all(texts);
      const seen = new Set(read.flatMap((t) => eventIdsIn(jsonDocuments(t) ?? [])));
      let cursor = nextCursor(jsonDocuments(read.at(-1) ?? "") ?? []);
      for (let calls = 0; template && cursor && calls < MAX_CALLS; calls++) {
        const body = withCursor(template.body, cursor);
        if (!body) break;
        const text = await page.evaluate(
          async ({ body, headers }) => {
            const r = await fetch("/api/graphql/", { method: "POST", body, headers, credentials: "include" });
            return r.ok ? r.text() : "";
          },
          { body, headers: template.headers },
        );
        const docs = jsonDocuments(text) ?? [];
        const before = seen.size;
        eventIdsIn(docs).forEach((id) => seen.add(id));
        if (seen.size === before) break; // no new event: the tab has ended, or Facebook stopped answering
        cursor = nextCursor(docs);
      }
    },
  },
  variables: z.object({ page: z.string().min(1) }),
  needs: { page: { value: "ANKER2450" } },
  response: z
    .object({
      html: z.object({ title: z.string().nullable(), scripts: z.array(z.string()) }),
      answers: z.array(z.unknown()),
    })
    .transform(({ html: v, answers }, ctx) => {
    // the page's name as served ("ANKER"; the page's script adds " | Facebook" later); only "Facebook" when the
    // page does not exist or is not public
    const title = v.title?.replace(/\s*\|\s*Facebook$/, "").trim() ?? "";
    const pageName = title && title !== "Facebook" ? title : null;
    const text = v.scripts.find((s) => s.includes('"section_type":"EVENTS"'));
    if (!text) {
      if (pageName) {
        ctx.addIssue({ code: "custom", path: ["section"], message: "the page has a name but no events section" });
        return z.NEVER;
      }
      return { pageName, section: null };
    }
    let raw: unknown;
    try {
      raw = findSection(JSON.parse(text));
    } catch {
      raw = undefined;
    }
    const parsed = section.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", path: ["section", ...issue.path], message: issue.message });
      return z.NEVER;
    }
    const s = parsed.data;
    // the tabs are known by their links: a tab without one, or with another, would read every page as empty. A page
    // with only a numeric id links its tabs as /people/<name>/<id>/?sk=upcoming_hosted_events
    if (s.nav_collections.nodes.some((n) => !/[/=](upcoming|past)_hosted_events/.test(n.url ?? ""))) {
      ctx.addIssue({ code: "custom", path: ["section", "nav_collections"], message: "a tab of the events section has no upcoming or past events link" });
      return z.NEVER;
    }
    const upcomingId = s.nav_collections.nodes.find((n) => /[/=]upcoming_hosted_events/.test(n.url ?? ""))?.id;
    // no upcoming tab: the page has no upcoming events
    if (!upcomingId) return { pageName, section: { events: [], hasNextPage: false } };
    const collection = s.all_collections.nodes.find((n) => n.id === upcomingId)?.style_renderer.collection;
    if (!collection) {
      ctx.addIssue({ code: "custom", path: ["section", "all_collections"], message: "the upcoming tab's collection is missing" });
      return z.NEVER;
    }
    // the answers for the upcoming collection, in the order they came; an answer for another collection is left out
    const more: z.output<typeof pageItems>[] = [];
    for (const [i, a] of answers.entries()) {
      const node = (a as { data?: { node?: { id?: unknown } } } | null)?.data?.node;
      if (!node || node.id !== upcomingId) continue;
      const parsed = answer.safeParse(a);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", path: ["answers", i, ...issue.path], message: issue.message });
        return z.NEVER;
      }
      more.push(parsed.data.data.node.pageItems);
    }
    if (answers.length > 0 && more.length === 0) {
      ctx.addIssue({ code: "custom", path: ["answers"], message: "no answer of the pagination query is for the upcoming tab" });
      return z.NEVER;
    }
    const all = [collection.pageItems, ...more];
    const events = new Map<string, z.output<typeof event> & { start_timestamp: number }>();
    for (const e of all.flatMap((p) => p.edges)) {
      if (!events.has(e.node.node.id)) events.set(e.node.node.id, { ...e.node.node, start_timestamp: e.node.actions_renderer.event.start_timestamp });
    }
    return { pageName, section: { events: [...events.values()], hasNextPage: all.at(-1)!.page_info.has_next_page } };
  }),
});
