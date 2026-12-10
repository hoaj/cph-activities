// From captures/event-list/GET-id-upcoming_hosted_events.shape.json (GET /:page/upcoming_hosted_events, signed out).
// The page carries its events in no JSON call: one of its `<script type="application/json">` holds the Relay
// data of the page's events section (`section_type: "EVENTS"`), deep in a `require` list whose indexes move.
// The HTML field picks every such script's text, and the response transform finds the section by its type and
// checks it. A page with no upcoming events still has the section, with no upcoming collection in it; a page
// that does not exist or is not public has no section at all, and only "Facebook" as its title.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const event = z.object({
  id: z.string().min(1),
  name: z.string(),
  is_canceled: z.boolean(),
  url: z.string().min(1),
  event_creator: z.object({ name: z.string() }).nullish(),
  // a FreeformPlace holds what the host typed (an address, or a name); a place that is a page has its name there
  event_place: z.object({ __typename: z.string(), contextual_name: z.string().nullish() }).nullable(),
});

const section = z.object({
  nav_collections: z.object({ nodes: z.array(z.object({ id: z.string(), url: z.string().nullish() })) }),
  all_collections: z.object({
    nodes: z.array(
      z.object({
        id: z.string(),
        style_renderer: z.object({
          collection: z.object({
            pageItems: z.object({
              edges: z.array(
                z.object({
                  node: z.object({
                    node: event,
                    actions_renderer: z.object({ event: z.object({ start_timestamp: z.number() }) }),
                  }),
                }),
              ),
              page_info: z.object({ has_next_page: z.boolean() }),
            }),
          }),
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
  html: { fields: { title: "title", scripts: { css: 'script[type="application/json"]', all: true } } },
  variables: z.object({ page: z.string().min(1) }),
  needs: { page: { value: "ANKER2450" } },
  response: z.object({ title: z.string().nullable(), scripts: z.array(z.string()) }).transform((v, ctx) => {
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
    return {
      pageName,
      section: {
        events: collection.pageItems.edges.map((e) => ({ ...e.node.node, start_timestamp: e.node.actions_renderer.event.start_timestamp })),
        hasNextPage: collection.pageItems.page_info.has_next_page,
      },
    };
  }),
});
