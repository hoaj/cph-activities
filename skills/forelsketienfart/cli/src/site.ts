// The site this CLI skill wraps: Forelsket i en fart's Shopify shop of singles events. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Buying a ticket, joining a waiting list or sending anything to Forelsket i en fart is the user's own, on the site";
const ROBOTS = "The shop's robots.txt disallows this part of the site";

export default defineSite({
  plugin: "cph-activities",
  skill: "forelsketienfart",
  repo: "hoaj/cph-activities",
  version: "0.72.2",
  generatedWith: "0.35.3",
  origin: "https://forelsketienfart.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`. add-skill
  // asks; false keeps the skill out of it (a site that must not see traffic from CI, a short-lived sign-in).
  dailyCheck: true,
  // The shop answers 429 (Retry-After: 60) to plain fetch that names itself Chrome, the CLI's default,
  // and 200 to one that says what it is.
  headers: { "user-agent": "cph-activities (+https://github.com/hoaj/cph-activities)" },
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
