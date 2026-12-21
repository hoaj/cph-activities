/**
 * A showing at SMK, Statens Museum for Kunst, from the feed of its own calendar: a tour, the open workshop, an SMK Fridays evening. "Gratis med entrébillet" is not free, since the entrance is paid: the price text says it.
 * Collected: the guided tours, the open workshop and the SMK Fridays evenings of Statens Museum for Kunst, one row per showing, from the feed of its calendar; its exhibitions are not in it.
 */
import type { SourceDef } from "./source";

const SMK_TOUR = /omvisning|rundvisning|familietur|et værk på \d+ minutter/i;

const SMK_KIDS = /familie(?:tur|omvisning|værksted|dag)|for (?:børn|familier)|børneværksted/i;

const source: SourceDef = {
  name: "SMK",
  venue: "Statens Museum for Kunst",
  throughProxy: true,
  row: (e) => {
    const text = `${e.title} ${e.description ?? ""}`;
    return { audience: SMK_KIDS.test(text) ? ["børn"] : [], categories: SMK_TOUR.test(text) ? ["Omvisning"] : /værksted/i.test(e.title) ? ["Åbent værksted"] : [] };
  },
};
export default source;
