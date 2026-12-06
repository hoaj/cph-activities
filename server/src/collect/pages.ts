/** An event's own page (KultuNaut, brugbyen, Facebook): the command that reads it, and what it adds to the event's row. */
import type { StoredPage } from "../store";
import type { Item, Source } from "./types";

/** The sources whose list rows lack what their pages have, read after their days. Facebook's are read at its own pace (./facebook). */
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
      // Facebook's ticket link is the organiser's own booking page
      home: output.home ?? output.ticketUrl ?? null,
      ...(output.endTime && output.start && { start: output.start, endTime: output.endTime }),
      ...(output.days && { days: output.days }),
    },
    point: output.point ?? null,
  };
}
