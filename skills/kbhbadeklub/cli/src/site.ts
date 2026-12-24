// The site this CLI skill wraps. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Booking a gus, buying a membership or sending anything to Københavns Badeklub is the user's own, on the site";

export default defineSite({
  plugin: "cph-activities",
  skill: "kbhbadeklub",
  repo: "hoaj/cph-activities",
  version: "0.74.3",
  generatedWith: "0.35.3",
  origin: "https://kbhbadeklub.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // The club's site on the Sportyfriends platform answers its activity list as public JSON; no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // Says what the client is, as rust does, rather than claiming to be Chrome.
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
