// The site this CLI skill wraps. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Signing up, booking the café, buying anything or sending anything to Caféen? is the user's own, on the site";
const ADMIN = "The site's sign-in and admin are not for this CLI";

export default defineSite({
  plugin: "cph-activities",
  skill: "cafeen",
  repo: "hoaj/cph-activities",
  version: "0.72.2",
  generatedWith: "0.35.3",
  origin: "https://cafeen.org",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // One public route data document (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // A client that says what it is, as every source of cph-activities does.
  headers: { "user-agent": "cph-activities (+https://github.com/hoaj/cph-activities)" },
  // Non-GET requests the pages send that change no data, so check --writes lets them through.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
    { path: "/login*", why: ADMIN },
    { path: "/admin*", why: ADMIN },
    { path: "/member*", why: "Becoming a member of Caféen? is the user's own, on the site" },
  ],
  accounts: async () => [],
});
