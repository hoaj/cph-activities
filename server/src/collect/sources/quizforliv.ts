/**
 * A pub quiz of Quiz For Liv in a Copenhagen bar (Pub & Sport, ØB-Ølbar), from the organiser's own list. "200 kr. pr. holdbillet" is a whole team's ticket, so it gives no amount: the price text says it.
 * Collected: Quiz For Liv's pub quizzes in Copenhagen bars; those in other towns are left out.
 */
import type { SourceDef } from "./source";

const source: SourceDef = {
  name: "Quiz For Liv",
  row: (e) => ({ categories: ["Quiz"], url: e.ticketUrl ?? e.url ?? null }),
};
export default source;
