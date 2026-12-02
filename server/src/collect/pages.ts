/** An event's own page (KultuNaut, brugbyen): the command that reads it, and what it adds to the event's row. */
import type { StoredPage } from "../store";
import type { Item, Source } from "./types";

/** The sources whose list rows lack what their pages have. */
export const PAGED = ["kultunaut", "brugbyen"] as const satisfies readonly Source[];

export const pageArgs = (row: Item): string[] => ["event", "show", "--url", row.url ?? ""];

/* eslint-disable @typescript-eslint/no-explicit-any */
export function toPage(output: any): StoredPage {
  return {
    page: {
      priceText: output.price?.text ?? null,
      priceMin: output.price?.minDKK ?? null,
      priceMax: output.price?.maxDKK ?? null,
      free: output.price?.free ?? null,
      // brugbyen's own short text, else the whole one
      description: output.description ?? output.text ?? null,
      text: output.text ?? null,
      address: output.address ?? null,
      home: output.home ?? null,
      ...(output.days && { days: output.days }),
    },
    point: output.point ?? null,
  };
}
