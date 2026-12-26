// The Instagram accounts whose posts are read, chosen by hand: a place that announces its events nowhere else, or a guide.
export interface Account {
  user: string;
  /** The account's own place, where its events are when a post names no other. A guide has none. */
  venue?: string;
  address?: string;
}

export const ACCOUNTS: Account[] = [
  { user: "raindogs_nv", venue: "Rain Dogs NV", address: "Borgskrivervej 1, 2400 København NV" },
  { user: "ingolfskaffebar", venue: "Ingolfs Kaffebar", address: "Ingolfs Allé 3, 2300 København S" },
  { user: "broensstreetfood", venue: "Broens Gadekøkken", address: "Strandgade 95, 1401 København K" },
  // a weekly round-up of what is on in the city: weekday, title, price and the place's account
  { user: "cphevents" },
];
