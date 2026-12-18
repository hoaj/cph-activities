// The site this CLI skill wraps: the wine bar's Shopify shop. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Buying a seat, a gift card or wine, or sending anything to Sydhavnens Vinbar, is the user's own, on the site";
const ROBOTS = "The shop's robots.txt disallows this part of the site";

export default defineSite({
  plugin: "cph-activities",
  skill: "sydhavnensvinbar",
  repo: "hoaj/cph-activities",
  version: "0.63.0",
  generatedWith: "0.35.3",
  origin: "https://sydhavnensvinbar.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // One public JSON document (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // Non-GET requests the pages send that change no data, so check --writes lets them through.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says. The pages' own statistics
  // are writes too, so they fall under the first rule.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
    { path: "/cart*", why: ROBOTS },
    { path: "/checkout*", why: ROBOTS },
    { path: "/account*", why: ROBOTS },
    { path: "/orders*", why: ROBOTS },
  ],
  accounts: async () => [],
});
