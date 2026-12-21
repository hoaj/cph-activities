// The site this CLI skill wraps: Billetten, the ticket system behind most of teaterbilletter.dk's productions. Its
// "Find billetter" widget on teaterbilletter.dk's pages asks this host's /basm/ API for each show's availability.
// Never store personal data.
import { defineSite, type Auth } from "./runtime/site";

const BUYING = "Buying tickets is the user's own, on teaterbilletter.dk";

export default defineSite({
  plugin: "cph-activities",
  skill: "billetten",
  repo: "hoaj/cph-activities",
  version: "0.73.3",
  generatedWith: "0.35.3",
  origin: "https://teaterbilletter.billetten.dk",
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
