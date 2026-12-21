// The site this CLI skill wraps. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Buying tickets, signing up or sending anything to Nordhus is the user's own, on the site";
const ADMIN = "The site's WordPress sign-in and admin are not for this CLI";

export default defineSite({
  plugin: "cph-activities",
  skill: "nordhus",
  repo: "hoaj/cph-activities",
  version: "0.74.0",
  generatedWith: "0.35.3",
  origin: "https://nordhus.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // A WordPress site whose events page asks its theme's admin-ajax action for the list (a read sent as POST) and links
  // to a server-rendered page per event, both read through HTML Operations (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // Every request says what it is, as the plugin's other WordPress venues do (rust.dk refused a Chrome user-agent from
  // what is not Chrome); nordhus.dk answers it.
  headers: { "user-agent": "cph-activities (+https://github.com/hoaj/cph-activities)" },
  // Non-GET requests the pages send that change no data, so check --writes lets them through.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says. The events list is a POST to admin-ajax, which
  // only reads; the theme's other admin-ajax actions differ from it only in a body field, so that path has no entry.
  never: [
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
    { method: "POST", path: "/wp-json/*", why: WRITES },
    { method: "POST", path: "/wp-comments-post.php*", why: WRITES },
    { path: "/wp-admin/admin-post.php*", why: WRITES },
    { path: "/wp-admin/post.php*", why: ADMIN },
    { path: "/wp-login.php*", why: ADMIN },
    { path: "/xmlrpc.php*", why: ADMIN },
  ],
  accounts: async () => [],
});
