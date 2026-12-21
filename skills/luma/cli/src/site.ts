// The site this CLI skill wraps. Public, no sign-in: Luma's own JSON API, which luma.com's pages call.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Registering, buying tickets, subscribing to a calendar or sending anything to Luma is the user's own, on the site";

export default defineSite({
  plugin: "cph-activities",
  skill: "luma",
  repo: "hoaj/cph-activities",
  version: "0.71.2",
  generatedWith: "0.35.3",
  origin: "https://api.luma.com",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // Public JSON lists (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // The user-agent says what this is, as for rust.dk, rather than claiming a Chrome it is not.
  headers: { accept: "application/json", "user-agent": "cph-activities (+https://github.com/hoaj/cph-activities)" },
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
