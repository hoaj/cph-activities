// The site this CLI skill wraps. Public, no sign-in.
// DGI Byen's own site (www.dgibyen.dk) describes the saunagus and links "Book her" to its booking system on
// Halbooking, whose server-rendered list holds every dated saunagus: so the origin is Halbooking.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Booking a saunagus, joining a waiting list, signing in or creating an account is the user's own, on the site";
const UA = "cph-activities (+https://github.com/hoaj/cph-activities)";

export default defineSite({
  plugin: "cph-activities",
  skill: "dgibyen",
  repo: "hoaj/cph-activities",
  version: "0.74.3",
  generatedWith: "0.35.3",
  origin: "https://dgi-byen.halbooking.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // A server-rendered list (operations/); no cookie or token needed. Its next page is read without the session the
  // site's own scroll keeps, by sending the category again with the next-page link's query.
  bootstrap: async () => ({ headers: {} }),
  // The user-agent says what this is, as for rust.dk, rather than claiming a Chrome it is not.
  headers: { "user-agent": UA },
  // Non-GET requests the pages send that change no data, so check --writes lets them through.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
    { path: "/newlook/proc_side.asp*", why: "Halbooking's robots.txt disallows it" },
    { path: "/newlook/proc_kvittering.asp*", why: "Halbooking's robots.txt disallows it, and it is a booking's receipt" },
  ],
  accounts: async () => [],
});
