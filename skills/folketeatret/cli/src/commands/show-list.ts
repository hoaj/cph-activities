import { z } from "zod";
import { defineCommand } from "../runtime/command";
import { Failure } from "../runtime/envelope";
import { driftFingerprint } from "../runtime/fingerprint";
import getProduction from "../operations/getProduction";
import site from "../site";
import { toShows, type Page, type Show } from "../lib/shows";

// A production with no show left on sale (its last one has started), or no such production: its page sends the visitor
// on to the theatre's own site, which the runtime reports as this Drift. It has no shows.
const GONE = driftFingerprint(site, getProduction.name, "http", "", "302");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export default defineCommand({
  name: "show list",
  summary:
    "The coming shows of Folketeatret's productions, each with whether it is sold out or cancelled, soonest first; read from each production's booking page at Folketeatret's ticket shop (Tixly), one page a production. A show leaves the page once it has started; a production with none left, or no such production, gives no shows. The production id is the number in the bookingUrl `teaterbilletter show list` gives (https://billet.folketeatret.dk/da/buyingflow/tickets/<id>/)",
  args: z.object({
    production: z.array(z.string().regex(/^\d+$/, "a production id: the number in the booking page's address")).min(1).describe("the production's id, from its bookingUrl …/buyingflow/tickets/<id>/; repeat for several"),
  }),
  uses: [getProduction],
  output: z.object({
    shows: z.array(
      z.object({
        productionId: z.string().min(1),
        showId: z.string().min(1),
        title: z.string().min(1),
        date: isoDate,
        time: hhmm,
        soldOut: z.boolean(),
        cancelled: z.boolean(),
      }),
    ),
  }),
  run: async ({ production }, { call }) => {
    const shows: Show[] = [];
    for (const id of new Set(production)) {
      let page: Page;
      try {
        page = (await call(getProduction, { id })) as Page;
      } catch (e) {
        if (e instanceof Failure && e.kind === "drift" && e.fingerprint === GONE) continue;
        throw e;
      }
      const read = toShows(id, page);
      if (!read) {
        throw new Failure("drift", `${getProduction.name}: the page has neither a list of shows nor their calendar, or a show's date cannot be read.`, {
          fingerprint: driftFingerprint(site, getProduction.name, "html", "rows", "no_layout"),
          diff: [{ path: "rows", code: "no_layout" }],
        });
      }
      shows.push(...read);
    }
    return { shows };
  },
});
