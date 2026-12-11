// The site this CLI skill wraps. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Booking, buying a membership, signing up or sending anything to Rört is the user's own, on the site";

export default defineSite({
  plugin: "cph-activities",
  skill: "rort",
  repo: "hoaj/cph-activities",
  version: "0.44.1",
  generatedWith: "0.35.1",
  origin: "https://rort.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // A server-rendered WordPress page whose events are in its JSON-LD and its cards, read through an HTML
  // Operation (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // Non-GET requests the pages send that change no data, so check --writes lets them through.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says. Rört's robots.txt disallows nothing.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
  ],
  accounts: async () => [],
});
