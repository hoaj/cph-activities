// The site this CLI skill wraps. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Buying tickets or gift cards, booking a table or signing up for the newsletter is the user's own, on the site";
const ADMIN = "The site's WordPress sign-in and admin are not for this CLI";

export default defineSite({
  plugin: "cph-activities",
  skill: "kareten",
  repo: "hoaj/cph-activities",
  version: "0.71.0",
  generatedWith: "0.35.3",
  origin: "https://kareten.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // Server-rendered WordPress pages, read through HTML Operations (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // The user-agent says what this is, as for rust.dk, rather than claiming a Chrome it is not.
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
