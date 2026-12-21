// Events that venues and guides announce on Instagram only. This CLI sends Instagram nothing itself: the posts come from
// the binary of https://github.com/hoaj/instagram-posts-plugin (lib/posts.ts), and a model reads the events out of them (lib/read.ts).
import { defineSite, type Auth } from "./runtime/site";

const WHY = "This skill sends Instagram nothing itself: instagram-posts reads the public accounts";

export default defineSite({
  plugin: "cph-activities",
  skill: "instagram",
  repo: "hoaj/cph-activities",
  version: "0.74.1",
  generatedWith: "0.35.3",
  origin: "https://www.instagram.com",
  graphqlPath: "/graphql",
  auth: "none" as Auth,
  needsChrome: false,
  // The daily check runs Operations, and this skill has none; instagram-posts-plugin checks Instagram's page itself.
  dailyCheck: false,
  bootstrap: async () => ({ headers: {} }),
  readOnlyRequests: [],
  never: [
    { path: "/api/*", why: WHY },
    { path: "/graphql/*", why: WHY },
  ],
  accounts: async () => [],
});
