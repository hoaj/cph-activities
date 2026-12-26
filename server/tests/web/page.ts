/** Stands in for the page the code of web/ runs in: Copenhagen's. Imported before anything of web/ that reads the city. */
import KBH from "../../cities/kbh";
import { cityPage } from "../../src/site";

const page = cityPage(KBH, { areas: "/a.geojson", stations: "/s.geojson", lines: "/l.geojson" }, (name) => `/${name}`);
(globalThis as { document?: unknown }).document ??= { getElementById: (id: string) => (id === "city" ? { textContent: JSON.stringify(page) } : null) };
