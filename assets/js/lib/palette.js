/**
 * The colors a pin or a folder can wear.
 *
 * Twelve natural hues - earth, water, woods and stone - chosen to stand out on
 * a topo map and to carry a white symbol: a pin is a disc of its color with
 * the symbol drawn in white on top, so every color here is at least 4.5:1
 * against white, the contrast asked of body text. The test suite holds every
 * entry to that, so a pale color cannot be added by accident.
 *
 * Charcoal is the pin ink, and the color of a pin nobody has colored.
 */
export const PALETTE = [
  { hex: '#2a2118', name: 'Charcoal' },
  { hex: '#a8321e', name: 'Brick' },
  { hex: '#a3541e', name: 'Sienna' },
  { hex: '#8f6a0c', name: 'Ochre' },
  { hex: '#4f7a24', name: 'Fern' },
  { hex: '#21573a', name: 'Pine' },
  { hex: '#16706f', name: 'Spruce' },
  { hex: '#2b52a3', name: 'Lake' },
  { hex: '#713f80', name: 'Heather' },
  { hex: '#922a52', name: 'Berry' },
  { hex: '#6e4a2c', name: 'Umber' },
  { hex: '#5c625a', name: 'Stone' },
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

const LCHS = new Map(PALETTE_COLORS.map((hex) => [hex, lchOf(readColor(hex))]));

/** Below this chroma a color is a grey, and has no hue worth matching. */
const GREY_CHROMA = 12;

/*
 * Matched on hue first.
 *
 * Every color in the palette is deep and a little muted, and most colors
 * people bring in - Gaia's sky blue, a highlighter yellow - are bright. Plain
 * distance between the two asks which palette color is about as bright, and
 * sends a vivid blue to heather and yellow to grey stone. Asked "which is
 * that hue", a blue is lake, a yellow is ochre and a red is brick, which is
 * what anyone would have picked. Chroma and lightness break ties between
 * colors of one hue - brick from umber, pine from fern.
 */
function gapBetween([l, c, h], [pl, pc, ph]) {
  if (c < GREY_CHROMA || pc < GREY_CHROMA) {
    // A grey matches a grey by lightness; a grey and a hue are far apart.
    const apart = c < GREY_CHROMA && pc < GREY_CHROMA ? 0 : 400;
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
  const exact = palette.find((hex) => readColor(hex) === target);
  if (exact) return exact;
  const lch = lchOf(target);
  let best = null;
  for (const hex of palette) {
    const gap = gapBetween(lch, LCHS.get(hex) || lchOf(readColor(hex)));
    if (!best || gap < best.gap) best = { hex, gap };
  }
  return best ? best.hex : null;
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
