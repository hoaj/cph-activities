// The site this CLI skill wraps: the booking system of Plugin Heat Club (https://pluginheatclub.com), Mariana Tek, whose
// public customer API its booking pages read the schedule and the tickets from. Public, no sign-in. The host's robots.txt
// asks robots to stay out; the maintainer decided on 2026-12-26 to read the schedule all the same.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Booking a session, buying a ticket or a membership, or sending anything to Plugin Heat Club is the user's own, on its booking page";

export default defineSite({
  plugin: "cph-activities",
  skill: "pluginheatclub",
  repo: "hoaj/cph-activities",
  version: "0.74.5",
  generatedWith: "0.35.6",
  origin: "https://pluginheatclub.marianatek.com",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // Public JSON (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // Say what this client is, as yogo and the other sources do.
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
