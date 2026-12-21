// The site this CLI skill wraps. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Buying tickets, signing up or sending anything to Knock Knock Comedy Club is the user's own, on the site";

export default defineSite({
  plugin: "cph-activities",
  skill: "knockknock",
  repo: "hoaj/cph-activities",
  version: "0.73.1",
  generatedWith: "0.35.3",
  origin: "https://www.knockknockcomedyclub.com",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // A Wix page whose events are in its inline JSON, read through an HTML Operation (operations/); no cookie or token needed.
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
