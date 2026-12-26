// The site this CLI skill wraps: Inipi, the saunagus place on Amager Strand (https://www.inipi.dk). Its pages hold no
// sessions: they ask Inipi's database service (Supabase, the origin here) from the browser, with the public key the
// page's own script carries. bootstrap reads that key from the script, as a visitor's browser does. No sign-in.
import { defineSite, type Auth } from "./runtime/site";

const ORIGIN = "https://uumaizqduratxmciylff.supabase.co";
const PAGE = "https://www.inipi.dk/sessions";
const WRITES = "Booking a session, buying a punch card or sending anything to Inipi is the user's own, on inipi.dk";

export default defineSite({
  plugin: "cph-activities",
  skill: "inipi",
  repo: "hoaj/cph-activities",
  version: "0.74.5",
  generatedWith: "0.35.6",
  origin: "https://uumaizqduratxmciylff.supabase.co",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // Whether the plugin repo's daily drift check (.github/workflows/drift-check.yml) runs this skill's read-only `check`.
  dailyCheck: true,
  bootstrap: async (ctx) => {
    const html = await (await ctx.fetch(PAGE)).text();
    const scripts = [...new Set([...html.matchAll(/\/_next\/static\/[^"'\\\s]+?\.js/g)].map((m) => m[0]))];
    const texts = await Promise.all(scripts.map(async (s) => (await ctx.fetch(new URL(s, PAGE))).text()));
    const key = texts.find((t) => t.includes(ORIGIN))?.match(/["'`](eyJ[\w-]+\.[\w-]+\.[\w-]+|sb_publishable_[\w-]+)["'`]/)?.[1];
    if (!key) throw new Error("no script of inipi.dk's sessions page holds the public key of the database service site.ts names");
    return { headers: { apikey: key } };
  },
  // Say what this client is, as yogo and the other sources do.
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
