// The site this CLI skill wraps. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Buying tickets, signing up or sending anything to Designmuseum Danmark is the user's own, on the site";
const ADMIN = "The site's WordPress sign-in and admin are not for this CLI";

export default defineSite({
  plugin: "cph-activities",
  skill: "designmuseum",
  repo: "hoaj/cph-activities",
  version: "0.74.3",
  generatedWith: "0.35.3",
  origin: "https://designmuseum.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // Server-rendered WordPress pages, read through HTML Operations (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // Not a sign-in page: designmuseum.dk's host shows some addresses its "One moment, please..." page (HTTP 200) instead of every
  // page (measured from GitHub's machines 2026-12-25). It passes with time as a sign-in wall does, so it is no Drift.
  signInWall: { selector: "#outer-container > #container > .throbber" },
  // Says what it is, rather than Chrome.
  headers: { "user-agent": "cph-activities (+https://github.com/hoaj/cph-activities)" },
  // Non-GET requests the pages send that change no data, so check --writes lets them through.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
    { path: "/wp-admin*", why: ADMIN },
    { path: "/wp-login.php*", why: ADMIN },
    { path: "/xmlrpc.php*", why: ADMIN },
  ],
  accounts: async () => [],
});
