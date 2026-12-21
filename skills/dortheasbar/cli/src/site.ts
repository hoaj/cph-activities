// The site this CLI skill wraps. Public, no sign-in.
// Dorthea's Bar's own site (dortheasbar.dk) links its events to its ticket shop on pretix, billetter.dortheasbar.dk,
// which holds every dated event with its price and availability. So the origin is the shop, and the bar's site is
// not asked.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Buying tickets, joining a waiting list or sending anything to Dorthea's Bar is the user's own, on the site";
const ROBOTS = "pretix's robots.txt disallows it";

export default defineSite({
  plugin: "cph-activities",
  skill: "dortheasbar",
  repo: "hoaj/cph-activities",
  version: "0.73.3",
  generatedWith: "0.35.3",
  origin: "https://billetter.dortheasbar.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // Two public JSON widgets (operations/); no cookie or token needed.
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
    { path: "/*/cart/*", why: ROBOTS },
    { path: "/*/checkout/*", why: ROBOTS },
    { path: "/*/order/*", why: ROBOTS },
    { path: "/control/*", why: ROBOTS },
    { path: "/api/*", why: ROBOTS },
  ],
  accounts: async () => [],
});
