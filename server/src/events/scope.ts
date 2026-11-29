/** Which rows the website is about (hoaj/cph-activities#70): the two municipalities, and not what only KultuNaut lists beside events. */
import type { Item } from "../collect/types";

/** KultuNaut's own genre names (`kultunaut genre list`). Matches and tournaments, which people watch, are in scope. */
const OUT = new Set([
  // sports training: the site's "Motion"
  "Motion", "Bordtennis", "Løbetræning/Jogging", "Ketchersport", "Cykeltur", "Fodboldtræning", "Gymnastik/Aerobic", "Yoga", "Håndboldtræning",
  "Skøjteløb", "Kampsporttræning", "Ridning", "Svømmetræning", "Sejlads/Roning", "Powerwalk/Stavgang", "Danseundervisning", "Fitness/Styrketræning",
  "Skate/Rulleskøjte", "Skydning", "Andet boldspil", "Andet motionstilbud",
  // courses
  "Undervisning",
  // church services
  "Gudstjeneste", "Online gudstjeneste",
  // cinema: the site's "Film"
  "Film", "Komedie/Romantik", "Dokumentar", "Action/Drama", "Tegnefilm/Animation", "Science Fiction", "Thriller/Gyser", "Familiefilm", "Andre Film",
]);

/** Training and courses filed under another genre. "Hold 2" is a class; "Hold dig skarp" is a talk. */
const CLASS = /(?<!\p{L})(?:kursus|weekendkursus|forløb|sæsonkort|medlemskab|tilmelding|u\d{1,2}(?![\p{L}\d])|årgang|hold(?!\p{L}|\s+(?:dig|jer|os|fast|op|øje|vejret)(?!\p{L}))|holdet|træning|trin \d|ugentlig)/iu;

export const inScope = (row: Pick<Item, "source" | "title" | "categories" | "area">): boolean =>
  row.area !== "outside" &&
  (row.source !== "kultunaut" || !(row.categories.some((c) => OUT.has(c)) || CLASS.test(row.title)));
