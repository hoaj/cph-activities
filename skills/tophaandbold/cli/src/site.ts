// The site this CLI skill wraps. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Buying tickets, signing up or sending anything to the league or a club is the user's own, on the site";
const ADMIN = "The site's admin is not for this CLI";

export default defineSite({
  plugin: "cph-activities",
  skill: "tophaandbold",
  repo: "hoaj/cph-activities",
  version: "0.74.2",
  generatedWith: "0.35.3",
  origin: "https://tophaandbold.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // A server-rendered match list and a public JSON document per match (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  headers: { "user-agent": "cph-activities (+https://github.com/hoaj/cph-activities)" },
  // Non-GET requests the pages send that change no data, so check --writes lets them through.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
    { path: "/admin*", why: ADMIN },
  ],
  accounts: async () => [],
});
