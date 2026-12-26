// The Instagram accounts whose posts are read for each city, chosen by hand: a place that announces its events nowhere else, or a guide.
import type { CityId } from "../../../../cities";

export interface Account {
  user: string;
  /** The account's own place, where its events are when a post names no other. A guide has none. */
  venue?: string;
  address?: string;
}

export const ACCOUNTS: Partial<Record<CityId, readonly Account[]>> = {
  kbh: [
    { user: "raindogs_nv", venue: "Rain Dogs NV", address: "Borgskrivervej 1, 2400 København NV" },
    { user: "ingolfskaffebar", venue: "Ingolfs Kaffebar", address: "Ingolfs Allé 3, 2300 København S" },
    { user: "broensstreetfood", venue: "Broens Gadekøkken", address: "Strandgade 95, 1401 København K" },
    { user: "jolenebar", venue: "Jolene", address: "Flæsketorvet 81-85, 1711 København V" },
    { user: "baggenkbh", venue: "Baggen", address: "Flæsketorvet 17, 1711 København V" },
    // a weekly round-up of what is on in the city: weekday, title, price and the place's account
    { user: "cphevents" },
  ],
  svendborg: [
    { user: "105barogkoekken", venue: "105 bar & køkken", address: "Møllergade 105, 5700 Svendborg" },
    { user: "vinsted_svendborg", venue: "Vinsted", address: "Klosterplads 5A, 5700 Svendborg" },
  ],
};
