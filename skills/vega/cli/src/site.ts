// The site this CLI skill wraps. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Buying tickets, signing up or sending anything to VEGA is the user's own, on the site";

export default defineSite({
  plugin: "cph-activities",
  skill: "vega",
  repo: "hoaj/cph-activities",
<<<<<<< HEAD
  version: "0.37.2",
=======
  version: "0.38.0",
>>>>>>> cb2d042 (add-skill: parken)
  generatedWith: "0.35.1",
  origin: "https://vega.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // The calendar's own JSON route (a Next.js API route over Payload CMS); no cookie or token needed.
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
