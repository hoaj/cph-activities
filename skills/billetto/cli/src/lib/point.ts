/** Billetto gives an event it cannot place the city centre's own coordinates: that is no point. */
const PLACEHOLDER = { lat: 55.6761, lng: 12.5683 };

export const pointOf = (g: { lat: number; lng: number } | null | undefined): { lat: number; lng: number } | null =>
  !g || (g.lat === PLACEHOLDER.lat && g.lng === PLACEHOLDER.lng) ? null : { lat: g.lat, lng: g.lng };
