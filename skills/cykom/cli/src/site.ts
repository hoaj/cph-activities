// The site this CLI skill wraps. Public, no sign-in: signing up for an activity happens in CYKOM's app.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Signing up and anything else that changes data are the user's own, in CYKOM's app";

export default defineSite({
  plugin: "cph-activities",
  skill: "cykom",
  repo: "hoaj/cph-activities",
  version: "0.63.0",
  generatedWith: "0.35.3",
  origin: "https://explore.cykom.com",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`. add-skill
  // asks; false keeps the skill out of it (a site that must not see traffic from CI, a short-lived sign-in).
  dailyCheck: true,
  // When the site refuses plain fetch but answers a browser (a 403 or a challenge page where the
  // Capture saw JSON), send every request from a Chrome tab on the site instead. Slower: Chrome
  // starts once per run. browserWindow: true when it also refuses headless Chrome (check --writes's triggers too).
  // headers: { "x-requested-with": "XMLHttpRequest" }, // sent with every request to the origin, for a site that refuses plain fetch without them
  // transport: "browser",
  // Server-rendered pages, read through HTML Operations (operations/); no cookie or token needed.
  bootstrap: async () => ({ headers: {} }),
  // auth "none" only: a public site that shows a busy signed-out visitor its sign-in page instead
  // of the content. Name it, and it exits 5 (blocked "sign-in-wall") instead of Drift:
  // signInWall: { paths: ["/login"], selector: "form#login" },
  // Non-GET requests the pages send that change no data (token refresh, post-login), so
  // check --writes lets them through; every other non-GET is aborted while a trigger runs.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says: what the maintainer decided
  // it must never do (place an order, pay, delete the account). { method?, path, why } or
  // { graphql, why }; see the generator's reference/contracts.md.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
    { path: "/api/*", why: "The site's robots.txt keeps robots out of its API: the skill reads only the public pages" },
  ],
  accounts: async () => [],
});
