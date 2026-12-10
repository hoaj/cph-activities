// The site this CLI skill wraps: Understory's public booking API, which the booking widget on a venue's own site
// (Folkehuset Absalon's event pages) asks for an experience's times and the seats left. Never store personal data.
import { defineSite, type Auth } from "./runtime/site";

const BOOKING = "Booking or paying through Understory is the user's own, on the venue's site";

export default defineSite({
  plugin: "cph-activities",
  skill: "understory",
  repo: "hoaj/cph-activities",
<<<<<<< HEAD
  version: "0.37.2",
=======
  version: "0.38.0",
>>>>>>> cb2d042 (add-skill: parken)
  generatedWith: "0.35.1",
  origin: "https://bfui7akuui.execute-api.eu-west-1.amazonaws.com",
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
    { method: "POST", path: "/*", why: BOOKING },
    { method: "PUT", path: "/*", why: BOOKING },
    { method: "PATCH", path: "/*", why: BOOKING },
    { method: "DELETE", path: "/*", why: BOOKING },
  ],
  accounts: async () => [],
});
