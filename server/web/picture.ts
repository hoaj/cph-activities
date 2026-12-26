/** The map before it is live: a ready-made picture of it with the pins on it, so that the page is there at once. It lies over the live map until that one is drawn. */
import { city } from "./city";
import type { CityMap } from "./map";
import { common, dress, isDark, mercator, NEAREST, PICTURED, pinButton, square, type Box, type Options, type Pin, type View } from "./view";

const PICTURES = (["phone", "desk"] as const).map((k) => ({ ...city.pictures[k], ...PICTURED[k] }));

const between = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** Where the live map opens, `frame` (the city, or its pins) within the padding, no closer than NEAREST, and nothing past the edge. `size`: the whole world's side in pixels; `x`, `y`: the box's top left corner in it. */
export function opening(width: number, height: number, p: ReturnType<Options["padding"]>, max: Box, frame: Box = city.frame) {
  const whole = square(frame), edge = square(max);
  const fit = Math.min(512 * 2 ** NEAREST, (width - p.left - p.right) / (whole.b.x - whole.a.x), (height - p.top - p.bottom) / (whole.b.y - whole.a.y));
  const size = Math.max(fit, width / (edge.b.x - edge.a.x), height / (edge.b.y - edge.a.y));
  const x = ((whole.a.x + whole.b.x) / 2) * fit - (p.left + width - p.right) / 2;
  const y = ((whole.a.y + whole.b.y) / 2) * fit - (p.top + height - p.bottom) / 2;
  // the middle stays when the edge makes it zoom in
  const [cx, cy] = [(x + width / 2) / fit, (y + height / 2) / fit];
  return {
    size,
    x: between(cx * size - width / 2, edge.a.x * size, edge.b.x * size - width),
    y: between(cy * size - height / 2, edge.a.y * size, edge.b.y * size - height),
  };
}

/** `live`: the live map is asked for, as what is wanted is more than a picture can do. */
export function createPicture(container: HTMLElement, o: Options, live: () => void) {
  const img = new Image();
  img.alt = "";
  container.append(img);
  container.addEventListener("click", o.onEmpty);
  const buttons = new Map<string, HTMLButtonElement>();
  const points = new Map<string, { x: number; y: number }>();
  let at = { size: 0, x: 0, y: 0 };
  let shown = PICTURES[0]!;
  let width = 0;
  let held = false;
  let framed = city.frame;
  const put = (id: string) => {
    const { x, y } = points.get(id)!;
    buttons.get(id)!.style.transform = `translate(${x * at.size - at.x}px, ${y * at.size - at.y}px) translate(-50%, -50%)`;
  };
  const paint = () => {
    const src = isDark() ? shown.dark : shown.light;
    if (width && img.getAttribute("src") !== src) img.src = src;
  };
  function place(): void {
    // the page may not be laid out yet; and once it is held, a sheet that moves leaves what is on the map where it was
    if (!container.clientWidth || !container.clientHeight || (held && width === container.clientWidth)) return;
    width = container.clientWidth;
    at = opening(width, container.clientHeight, o.padding(), common().maxBounds, framed);
    const zoom = Math.log2(at.size / 512);
    container.dataset.zoom = zoom < 11 ? "far" : "mid";
    shown = PICTURES.toSorted((a, b) => Math.abs(a.zoom - zoom) - Math.abs(b.zoom - zoom))[0]!;
    paint();
    const { box, zoom: made } = shown;
    const { a, b } = square(box);
    const full = 512 * 2 ** made;
    // moved and scaled, not laid out anew: that would be a layout shift
    Object.assign(img.style, { width: `${(b.x - a.x) * full}px`, height: `${(b.y - a.y) * full}px`, transform: `translate(${a.x * at.size - at.x}px, ${a.y * at.size - at.y}px) scale(${at.size / full})` });
    for (const id of buttons.keys()) put(id);
  }
  const watch = new ResizeObserver(place);
  watch.observe(container);
  /** Opens on this box, also when held. */
  const frame = (box: Box): void => {
    framed = box;
    width = 0;
    place();
  };
  const map: CityMap = {
    pins(pins: Pin[]): void {
      const ids = new Set(pins.map((p) => p.place.id));
      for (const [id, el] of buttons) if (!ids.has(id)) (el.remove(), buttons.delete(id));
      for (const pin of pins) {
        const { id, point } = pin.place;
        let el = buttons.get(id);
        if (!el) buttons.set(id, (el = pinButton(id, o))), container.append(el);
        points.set(id, mercator(point!.lng, point!.lat));
        dress(el, pin);
        put(id);
      }
    },
    // in the corner, until there is a map to have it at its pin
    card() {},
    show: live,
    frame(box: Box): void {
      frame(box);
      if (!width) return;
      // much closer than the picture was made for it is blurry: the live map is asked for
      const zoom = Math.log2(at.size / 512), whole = Math.log2(opening(width, container.clientHeight, o.padding(), common().maxBounds).size / 512);
      if (zoom > shown.zoom + 1 && zoom > whole + 0.5) live();
    },
    // the whole city is something a picture can show
    areas: (ids) => (ids.length ? live() : frame(city.frame)),
    resize: place,
    theme: paint,
    locate: () => (live(), true),
  };
  return {
    map,
    /** From now on it stays where it is, for the live map to come up under it. */
    hold: () => void (held = true),
    /** Where it is, for the live map to open at. */
    view(): View {
      const x = (at.x + container.clientWidth / 2) / at.size, y = (at.y + container.clientHeight / 2) / at.size;
      return { center: [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI], zoom: Math.log2(at.size / 512) };
    },
    remove: () => (watch.disconnect(), container.remove()),
  };
}
