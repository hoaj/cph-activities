// The site this CLI skill wraps: ICC – Improv Comedy Copenhagen's shows on the Culmas booking platform. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Booking tickets, joining a waitlist or sending anything to ICC is the user's own, on the site";

export default defineSite({
  plugin: "cph-activities",
  skill: "icc",
  repo: "hoaj/cph-activities",
  version: "0.41.0",
  generatedWith: "0.35.1",
  origin: "https://icc.culmas.io",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`. add-skill
  // asks; false keeps the skill out of it (a site that must not see traffic from CI, a short-lived sign-in).
  dailyCheck: true,
  // A server-rendered Nuxt page, read through an HTML Operation (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // Non-GET requests the pages send that change no data (token refresh, post-login), so
  // check --writes lets them through; every other non-GET is aborted while a trigger runs.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says. robots.txt disallows nothing.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
  ],
  accounts: async () => [],
});
