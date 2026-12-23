/**
 * The colors a pin or a folder can wear.
 *
 * Eight bright ones, picked for being easy to find on any basemap: on the tan
 * and green of a topo map, on aerial imagery and on the dark map. Eight fit on
 * one row in both pin editors, and each is a color with a plain name, so
 * "the gold ones" means the same thing to everybody.
 *
 * A pin is a disc of its color with the symbol drawn in white on top, so every
 * color here is held to at least 3:1 against white, the contrast asked of
 * icons and other graphics. Most clear 4.5:1; Orange and Gold are brighter
 * than that and do not. The test suite holds every entry to 3:1, so a pale
 * color cannot be added by accident.
 *
 * Ink comes first: it is the pin ink, and the color of a pin nobody has colored.
 */
export const PALETTE = [
  { hex: '#24242e', name: 'Ink' },
  { hex: '#e0301e', name: 'Red' },
  { hex: '#e05a00', name: 'Orange' },
  { hex: '#b98500', name: 'Gold' },
  { hex: '#14995a', name: 'Green' },
  { hex: '#1a7fe0', name: 'Blue' },
  { hex: '#8e44ec', name: 'Purple' },
  { hex: '#e0237a', name: 'Pink' },
];

/*
 * The four that were cut from twelve, and the kept color each is now drawn as.
 *
 * Kept for matching rather than shown: a color is first matched against all
 * twelve, whose hues sit closer together, and then folded into the color that
 * replaced it. Matched against the eight alone, a deep blue lands nearer
 * purple than the sky blue that is now the only blue.
 */
export const RETIRED = [
  { hex: '#4a9a00', name: 'Lime', into: '#14995a' },
  { hex: '#008f8c', name: 'Teal', into: '#1a7fe0' },
  { hex: '#3d5afe', name: 'Indigo', into: '#1a7fe0' },
  { hex: '#9a5b2e', name: 'Brown', into: '#e05a00' },
];

export const PALETTE_COLORS = PALETTE.map((entry) => entry.hex);
export const PALETTE_NAMES = Object.fromEntries(PALETTE.map((entry) => [entry.hex, entry.name]));

/** "#abc" and "#aabbcc" alike, as a number, or null if it is neither. */
export function readColor(value) {
  const hex = String(value ?? '').trim().replace(/^#/, '');
  const full = hex.length === 3 ? hex.replace(/./g, (c) => c + c) : hex;
  return /^[0-9a-f]{6}$/i.test(full) ? parseInt(full, 16) : null;
}

const channel = (value) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** WCAG relative luminance of a color read by readColor. */
function luminanceOf(n) {
  return 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** The contrast ratio between a color and white, or 0 for one this cannot read. */
export function contrastWithWhite(value) {
  const n = readColor(value);
  return n === null ? 0 : 1.05 / (luminanceOf(n) + 0.05);
}

/** CIELAB, for asking which palette color a person would call a color. */
function labOf(n) {
  const r = channel(n >> 16);
  const g = channel((n >> 8) & 255);
  const b = channel(n & 255);
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** Lightness, chroma and hue angle in degrees: the terms people match colors in. */
function lchOf(n) {
  const [l, a, b] = labOf(n);
  return [l, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
}

const MATCHED = [...PALETTE_COLORS, ...RETIRED.map((entry) => entry.hex)];
const FOLDED = new Map(RETIRED.map((entry) => [entry.hex, entry.into]));
const LCHS = new Map(MATCHED.map((hex) => [hex, lchOf(readColor(hex))]));

/** Below this chroma a color is a grey, and has no hue worth matching. */
const GREY_CHROMA = 12;

/*
 * Matched on hue first.
 *
 * A color people bring in - Gaia's sky blue, a highlighter yellow, a pin saved
 * in the muted palette this one replaced - is rarely as bright or as dark as
 * the palette's. Plain distance asks which palette color is about as light,
 * and sends a pale yellow to grey and a deep blue to purple. Asked "which is
 * that hue", a blue is blue, a yellow is gold and a red is red, which is what
 * anyone would have picked. Chroma and lightness break ties between colors of
 * one hue - red from brown, sky from blue.
 */
function gapBetween([l, c, h], [pl, pc, ph]) {
  if (c < GREY_CHROMA || pc < GREY_CHROMA) {
    // A grey matches a grey by lightness, and never a hue: white, black and
    // every grey between are Ink, the one neutral, rather than whichever hue
    // happens to be about as light.
    const apart = c < GREY_CHROMA && pc < GREY_CHROMA ? 0 : 100000;
    return (l - pl) ** 2 + (1.5 * (c - pc)) ** 2 + apart;
  }
  let dh = Math.abs(h - ph);
  if (dh > 180) dh = 360 - dh;
  return dh ** 2 + (0.6 * (c - pc)) ** 2 + (0.8 * (l - pl)) ** 2;
}

/**
 * The palette color closest to the one given, or null for a color this
 * cannot read. Exact matches, in any case or length, are their own nearest.
 */
export function nearestColor(value, palette = PALETTE_COLORS) {
  const target = readColor(value);
  if (target === null) return null;
  // The palette's own colors, matched against the retired ones as well and
  // then folded into what replaced them (see RETIRED).
  const candidates = palette === PALETTE_COLORS ? MATCHED : palette;
  const exact = candidates.find((hex) => readColor(hex) === target);
  let found = exact || null;
  if (!found) {
    const lch = lchOf(target);
    let best = null;
    for (const hex of candidates) {
      const gap = gapBetween(lch, LCHS.get(hex) || lchOf(readColor(hex)));
      if (!best || gap < best.gap) best = { hex, gap };
    }
    found = best ? best.hex : null;
  }
  return palette === PALETTE_COLORS ? (FOLDED.get(found) || found) : found;
}

/** Whether a color is one of the palette's, however it was spelled. */
export function inPalette(value, palette = PALETTE_COLORS) {
  const target = readColor(value);
  return target !== null && palette.some((entry) => readColor(entry) === target);
}

/**
 * The color a stored color is drawn in: its palette color.
 *
 * A pin colored before the palette changed keeps the color it was saved
 * with, and is drawn in the palette color nearest to it - nothing is
 * rewritten behind anybody's back, and no folder is pushed to sync just
 * because the palette moved. Restyling the pin writes the palette color,
 * which is how an old color leaves the data.
 */
export function shownColor(value, fallback = null) {
  return nearestColor(value) || fallback;
}
