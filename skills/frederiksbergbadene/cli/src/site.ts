// The site this CLI skill wraps. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Booking or buying a ticket, signing in or sending anything to Frederiksberg Badene's booking is the user's own, on the site";

export default defineSite({
  plugin: "cph-activities",
  skill: "frederiksbergbadene",
  repo: "hoaj/cph-activities",
  version: "0.73.3",
  generatedWith: "0.35.3",
  origin: "https://frederiksbergbadene.halbooking.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // A server-rendered Halbooking page in Latin-1, read through an HTML Operation (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // A client that says what it is, as the plugin's other skills that read a venue's own pages do.
  headers: { "user-agent": "cph-activities (+https://github.com/hoaj/cph-activities)" },
  // Non-GET requests the pages send that change no data, so check --writes lets them through.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says. Another day of the list, a session's own
  // page, the basket and the sign-in are all form POSTs on this site: none of them is read.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
  ],
  accounts: async () => [],
});
