// The site this CLI skill wraps. Public, no sign-in: its members' daily online quiz is not read.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Buying tickets, signing up a team or sending anything to Quiz For Liv is the user's own, on the site";
const ADMIN = "The site's WordPress sign-in and admin are not for this CLI";

export default defineSite({
  plugin: "cph-activities",
  skill: "quizforliv",
  repo: "hoaj/cph-activities",
  version: "0.70.2",
  generatedWith: "0.35.3",
  origin: "https://quizforliv.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // A server-rendered WordPress page, read through an HTML Operation (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // Says what it is, rather than the default Chrome.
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
