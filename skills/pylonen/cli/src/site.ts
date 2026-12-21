// The site this CLI skill wraps. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Buying tickets, signing up or sending anything to Pylonen is the user's own, on the site";
const ROBOTS = "Pylonen's robots.txt disallows this part of the site";

export default defineSite({
  plugin: "cph-activities",
  skill: "pylonen",
  repo: "hoaj/cph-activities",
  version: "0.71.2",
  generatedWith: "0.35.3",
  origin: "https://pylonen.horse",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // A server-rendered WordPress page, read through HTML Operations (operations/); no cookie or token needed.
  // Its REST API (/wp-json/wp/v2/event) has the events' titles but not their dates.
  bootstrap: async () => ({ headers: {} }),
  // Non-GET requests the pages send that change no data, so check --writes lets them through.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says. The pages' own visitor
  // statistics (POST stats.pylonen.horse/api/send) are on another host, which the CLI never calls.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
    { path: "/wp-admin/*", why: ROBOTS },
  ],
  accounts: async () => [],
});
