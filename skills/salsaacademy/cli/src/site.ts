// The site this CLI skill wraps. Public, no sign-in.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Buying tickets, signing up or sending anything to Copenhagen Salsa Academy is the user's own, on the site";
const ROBOTS = "Copenhagen Salsa Academy's robots.txt disallows this part of the site";

export default defineSite({
  plugin: "cph-activities",
  skill: "salsaacademy",
  repo: "hoaj/cph-activities",
  version: "0.74.5",
  generatedWith: "0.35.3",
  origin: "https://copenhagensalsaacademy.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  // A server-rendered WordPress page, read through an HTML Operation (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // Not a sign-in page: copenhagensalsaacademy.dk's host shows some addresses its "One moment, please..." page (HTTP 200) instead of every
  // page (measured from GitHub's machines 2026-12-25). It passes with time as a sign-in wall does, so it is no Drift.
  signInWall: { selector: "#outer-container > #container > .throbber" },
  // Non-GET requests the pages send that change no data, so check --writes lets them through.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says. The list cannot name a query
  // string, so tests/event-list.test.ts holds the rule that no request carries one (robots.txt
  // disallows `?add-to-cart=` on every path).
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
    { path: "/wp-admin/*", why: ROBOTS },
    { path: "/wp-content/uploads/wc-logs/*", why: ROBOTS },
    { path: "/wp-content/uploads/woocommerce_transient_files/*", why: ROBOTS },
    { path: "/wp-content/uploads/woocommerce_uploads/*", why: ROBOTS },
  ],
  accounts: async () => [],
});
