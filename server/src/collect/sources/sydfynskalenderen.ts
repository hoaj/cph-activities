/**
 * An event that a local organiser has entered in Sydfynskalenderen, the shared calendar of Svendborg, Langeland, Ærø and Faaborg-Midtfyn: many of them small ones with no website of their own.
 * Collected: what its front page shows of the city, the next ten days or so. As with KultuNaut, no church services and no cinema. Its titles are written in capitals, so any other source of an event leads.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Sydfynskalenderen",
  keep: (e) => e.category !== "Film" && !/gudstjeneste/i.test(e.title),
  row: (e) => ({
    categories: e.category && e.category !== "Diverse/Andet" ? [e.category] : [],
    audience: e.category === "For Børn/familie" ? ["børn"] : [],
    indoor: e.category === "Teater" ? true : null,
  }),
};
export default source;
