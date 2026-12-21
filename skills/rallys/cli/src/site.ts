// The site this CLI skill wraps. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Signing up, buying a gift card or sending anything to Rallys is the user's own, on the site";

export default defineSite({
  plugin: "cph-activities",
  skill: "rallys",
  repo: "hoaj/cph-activities",
  version: "0.70.2",
  generatedWith: "0.35.3",
  origin: "https://rallys.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: true,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`. add-skill
  // asks; false keeps the skill out of it (a site that must not see traffic from CI, a short-lived sign-in).
  dailyCheck: true,
  // The host's firewall (simply.com) answers plain fetch with a "Checking your browser" page (HTTP 454),
  // which a real Chrome passes: every request goes from a Chrome tab on the site (the maintainer agreed).
  transport: "browser",
  // One server-rendered PHP page whose events section is read through an HTML Operation (operations/);
  // no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // Non-GET requests the pages send that change no data, so check --writes lets them through.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
  ],
  accounts: async () => [],
});
