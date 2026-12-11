// Facebook pages' upcoming events, read signed out from the page's own events tab. Never store personal data.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "Posting, reacting, answering an event or changing anything on Facebook: the skill only reads public pages";

export default defineSite({
  plugin: "cph-activities",
  skill: "facebook",
  repo: "hoaj/cph-activities",
  version: "0.44.1",
  generatedWith: "0.35.1",
  origin: "https://www.facebook.com",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: true,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`. add-skill
  // asks; false keeps the skill out of it (a site that must not see traffic from CI, a short-lived sign-in).
  dailyCheck: true,
  // When the site refuses plain fetch but answers a browser (a 403 or a challenge page where the
  // Capture saw JSON), send every request from a Chrome tab on the site instead. Slower: Chrome
  // starts once per run. browserWindow: true when it also refuses headless Chrome.
  // headers: { "x-requested-with": "XMLHttpRequest" }, // sent with every request to the origin, for a site that refuses plain fetch without them
  // Plain fetch gets HTTP 400 from Facebook; a Chrome tab gets the page.
  transport: "browser",
  bootstrap: async () => ({ headers: {} }),
  // Facebook shows a signed-out address that has asked much lately its sign-in page instead of the page (measured
  // 2026-12-06: a 302 to /login/?next=…, or that page in place): a block that passes with time, not Drift. The form's
  // id was read off the real sign-in page; a page's events tab holds no <form> at all.
  signInWall: { paths: ["/login", "/login.php"], selector: "form#login_form" },
  // Non-GET requests the pages send that change no data (token refresh, post-login), so
  // check --writes lets them through; every other non-GET is aborted while a trigger runs.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says: what the maintainer decided
  // it must never do (place an order, pay, delete the account). { method?, path, why } or
  // { graphql, why }; see the generator's reference/contracts.md.
  // A page read also aborts every request its page sends that is no GET and not collected (the events tab's own
  // pagination query, which only reads), so Facebook's own GraphQL mutations never leave; these hold for every request
  // the CLI or its Chrome sends.
  never: [
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
    { method: "POST", path: "/ajax/*", why: WRITES },
  ],
  accounts: async () => [],
});
