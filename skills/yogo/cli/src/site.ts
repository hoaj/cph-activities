// The site this CLI skill wraps: YOGO's public API, which the booking apps of the sauna studios (https://<studio>.yogo.dk)
// read their schedules from. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Booking a session, buying a ticket or a membership, or sending anything to YOGO is the user's own, in the studio's app";

export default defineSite({
  plugin: "cph-activities",
  skill: "yogo",
  repo: "hoaj/cph-activities",
  version: "0.70.0",
  generatedWith: "0.35.3",
  origin: "https://api.yogo.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // Public JSON (operations/), the studio named by its client id in the query; no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // Say what this client is, as rust and the other sources do.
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
