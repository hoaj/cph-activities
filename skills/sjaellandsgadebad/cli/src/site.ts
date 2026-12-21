// The site this CLI skill wraps. Public, no sign-in.
// Sjællandsgade Bad's own site (www.sjaellandsgadebad.dk, Squarespace) holds no dated showings: its "Book billetter"
// links to the bath's event list on place2book, whose page asks place2book's sales API. So the origin is
// place2book, as an API on another host is (the generator's reference/contracts.md), and the bath's site is not asked.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Buying tickets, joining a waiting list or signing up for the newsletter is the user's own, on place2book";

export default defineSite({
  plugin: "cph-activities",
  skill: "sjaellandsgadebad",
  repo: "hoaj/cph-activities",
  version: "0.74.0",
  generatedWith: "0.35.3",
  origin: "https://place2book.com",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // One public JSON list (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // What the event list page sends with every call to the API: camelCase keys and the web client's type. The
  // user-agent says what this is, as for rust.dk, rather than claiming a Chrome that place2book's Cloudflare may check.
  headers: {
    accept: "application/json",
    "key-inflection": "camel",
    "x-place2book-api-v3-type": "web",
    "user-agent": "cph-activities (+https://github.com/hoaj/cph-activities)",
  },
  // Non-GET requests the pages send that change no data, so check --writes lets them through.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
    { path: "/*/event_api*", why: "place2book's robots.txt disallows its event_api" },
    { path: "/*/purchase_completed_sales_workflow*", why: "place2book's robots.txt disallows it, and it is a purchase" },
  ],
  accounts: async () => [],
});
