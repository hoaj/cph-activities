// The site this CLI skill wraps: the calendar tango.dk keeps at Brown Bear Software. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Adding or changing an event, and any setting of the calendar, is the editor's own, on the site";

export default defineSite({
  plugin: "cph-activities",
  skill: "tangodk",
  repo: "hoaj/cph-activities",
  version: "0.74.2",
  generatedWith: "0.35.3",
  origin: "https://www.brownbearsw.com",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // A server-rendered page, read through an HTML Operation (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // The CLI says what it is. The host's robots.txt keeps named crawlers from every calendar address with a query
  // (/cal/*?), so the CLI asks for the plain page alone: an event's own window and the other weeks are never read.
  headers: { "user-agent": "cph-activities (+https://github.com/hoaj/cph-activities)" },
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
