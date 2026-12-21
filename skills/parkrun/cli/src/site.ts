// The site this CLI skill wraps. Public, no sign-in.
//
// parkrun.dk is a server-rendered site: each event's "Fremtidig vagtplan" page (/<event>/futureroster/) lists the
// coming dates it is held, and /cancellations/ the cancellations of the next three weeks. Both are read as HTML with
// plain fetch and the runtime's usual browser headers (the site refuses Bun's and curl's own user-agents with 403).
// Which events are read is a fixed list in lib/events.ts. Nothing personal is read: no results, no runners, and the
// roster's volunteer names are never parsed.
import { defineSite, type Auth } from "./runtime/site";

const WRITES = "parkrun.dk is parkrun's own: the CLI only reads its event pages";
const PEOPLE = "Results and runners' pages hold people's data: the CLI reads only event dates and cancellations";

export default defineSite({
  plugin: "cph-activities",
  skill: "parkrun",
  repo: "hoaj/cph-activities",
  version: "0.73.3",
  generatedWith: "0.35.3",
  origin: "https://www.parkrun.dk",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`. add-skill
  // asks; false keeps the skill out of it (a site that must not see traffic from CI, a short-lived sign-in).
  // parkrun's AWS WAF answers every request from GitHub's runners with a captcha page as HTTP 405 (x-amzn-waf-action:
  // captcha), whatever the headers, which check reads as Drift (#311, #312). The website's collector on Railway gets
  // through and files the skill's real Drift as a collector issue.
  dailyCheck: false,
  // Non-GET requests the pages send that change no data, so check --writes lets them through.
  readOnlyRequests: [],
  // Requests this CLI never sends, whatever a command or --confirm says.
  never: [
    { method: "POST", path: "/*", why: WRITES },
    { method: "PUT", path: "/*", why: WRITES },
    { method: "PATCH", path: "/*", why: WRITES },
    { method: "DELETE", path: "/*", why: WRITES },
    { path: "/*/results/*", why: PEOPLE },
    { path: "/parkrunner/*", why: PEOPLE },
  ],
  accounts: async () => [],
});
