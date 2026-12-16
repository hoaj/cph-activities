// The site this CLI skill wraps. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Booking, buying gift cards or sending anything to Citizen is the user's own, on the site";
const ROBOTS = "Citizen's robots.txt disallows this part of the site";

export default defineSite({
  plugin: "cph-activities",
  skill: "citizen",
  repo: "hoaj/cph-activities",
  version: "0.60.0",
  generatedWith: "0.35.2",
  origin: "https://citizencph.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // A server-rendered page (React Router on Understory's storefront), read through an HTML Operation
  // (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // Non-GET requests the pages send that change no data, so check --writes lets them through.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says. The pages' own statistics
  // (POST /api/v2/t, /api/v2/beacon) are writes too, so they fall under the first rule.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
    { path: "/checkout/*", why: ROBOTS },
    { path: "/*/checkout/*", why: ROBOTS },
    { path: "/booking/*", why: ROBOTS },
    { path: "/*/booking/*", why: ROBOTS },
  ],
  accounts: async () => [],
});
