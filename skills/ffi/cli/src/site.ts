// The site this CLI skill wraps. Public, no sign-in.
//
// FFI's calendar page (kobenhavnsstift.dk/ffi/calendar) holds no events in its HTML: an Elfsight Event
// Calendar widget on it asks Elfsight's data service (the origin here) for them, with a public widget
// token. bootstrap gets that token the way the widget's own script does, from Elfsight's boot call for
// the widget on that page, and sends it back as the x-widget-token header (captures/event-list). The
// token lasts two days; an expired one answers 401, which reruns bootstrap. Nothing personal is involved.
import { z } from "zod";
import { defineSite, type Auth } from "./runtime/site";
import { Failure, type DiffEntry } from "./runtime/envelope";
import { driftFingerprint, errorName, fieldPath, zodDiff, type BreakType } from "./runtime/fingerprint";
import { CALENDAR_URL, SOURCE_ID, WIDGET_ID } from "./lib/events";

const WRITES = "The calendar is FFI's own: the CLI only reads it";

const boot = z.object({
  data: z.object({
    widgets: z.record(
      z.string(),
      z.object({ data: z.object({ settings: z.object({ source: z.string() }), public_widget_token: z.string().min(1) }) }),
    ),
  }),
});

const NAMES = { plugin: "cph-activities", skill: "ffi" };
const BOOT = "GET /p/boot/";
/** Elfsight's boot call no longer answers as the widget's script expects it to: the site has changed. */
const bootDrift = (why: string, breakType: BreakType, path: string, code: string, diff: DiffEntry[] = []) =>
  new Failure("drift", `${BOOT} (Elfsight's boot call for FFI's calendar widget): ${why}.`, { fingerprint: driftFingerprint(NAMES, BOOT, breakType, path, code), diff });

export default defineSite({
  plugin: "cph-activities",
  skill: "ffi",
  repo: "hoaj/cph-activities",
  version: "0.51.0",
  generatedWith: "0.35.1",
  origin: "https://widget-data.service.elfsight.com",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  bootstrap: async (ctx) => {
    const url = `https://core.service.elfsight.com/p/boot/?page=${encodeURIComponent(CALENDAR_URL)}&w=${WIDGET_ID}`;
    let res: Response;
    try {
      res = await ctx.fetch(url);
    } catch (e) {
      if (e instanceof Failure) throw e; // a bot wall, a request site.never forbids
      throw new Failure("network", `Elfsight's boot call for FFI's calendar widget could not be reached (${errorName(e)}).`);
    }
    if (res.status === 429 || res.status >= 500) throw new Failure("network", `Elfsight's boot call for FFI's calendar widget answered HTTP ${res.status}.`);
    if (!res.ok) throw bootDrift(`answered HTTP ${res.status}`, "http", "", String(res.status));
    const body: unknown = await res.json().catch(() => undefined);
    const parsed = boot.safeParse(body);
    if (!parsed.success) {
      const first = parsed.error.issues[0]!;
      throw bootDrift("the answer no longer has the widget's token where the widget's script reads it", "zod", fieldPath(first.path, boot), first.code, zodDiff(parsed.error.issues, body, boot));
    }
    const widget = parsed.data.data.widgets[WIDGET_ID];
    if (!widget) throw bootDrift("it no longer answers for FFI's calendar widget", "zod", "data.widgets.{}", "missing");
    if (widget.data.settings.source !== SOURCE_ID) {
      throw bootDrift("FFI's calendar widget now reads another event source than lib/events.ts names", "zod", "data.widgets.{}.data.settings.source", "source_changed");
    }
    return { headers: { "x-widget-token": widget.data.public_widget_token } };
  },
  // Non-GET requests the pages send that change no data, so check --writes lets them through.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
  ],
  accounts: async () => [],
});
