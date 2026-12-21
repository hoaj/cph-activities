// The site this CLI skill wraps: Sauna Svala's booking storefront on Understory. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Booking a session, buying a gift card or punch card, or sending anything to Sauna Svala is the user's own, on the site";

export default defineSite({
  plugin: "cph-activities",
  skill: "saunasvala",
  repo: "hoaj/cph-activities",
  version: "0.72.1",
  generatedWith: "0.35.3",
  origin: "https://sauna-svala.understory.io",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // The front page and each gus type's page data (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // An honest name, as for rust.dk, rather than a Chrome one.
  headers: { "user-agent": "cph-activities (+https://github.com/hoaj/cph-activities)" },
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
