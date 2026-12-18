// The site this CLI skill wraps: Folketeatret's ticket shop at Tixly, where teaterbilletter.dk sends the buyers of
// Folketeatret's productions. A production's booking page lists its coming shows and says which are sold out.
// Never store personal data.
import { defineSite, type Auth } from "./runtime/site";

const BUYING = "Buying tickets is the user's own, on Folketeatret's site";

export default defineSite({
  plugin: "cph-activities",
  skill: "folketeatret",
  repo: "hoaj/cph-activities",
  version: "0.62.1",
  generatedWith: "0.35.2",
  origin: "https://billet.folketeatret.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`. add-skill
  // asks; false keeps the skill out of it (a site that must not see traffic from CI, a short-lived sign-in).
  dailyCheck: true,
  // Non-GET requests the pages send that change no data (token refresh, post-login), so
  // check --writes lets them through; every other non-GET is aborted while a trigger runs.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says: what the maintainer decided
  // it must never do (place an order, pay, delete the account). { method?, path, why } or
  // { graphql, why }; see the generator's reference/contracts.md.
  never: [
    { method: "POST", path: "/*", why: BUYING },
    { method: "PUT", path: "/*", why: BUYING },
    { method: "PATCH", path: "/*", why: BUYING },
    { method: "DELETE", path: "/*", why: BUYING },
  ],
  accounts: async () => [],
});
