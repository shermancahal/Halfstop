/**
 * Pins drawn as numbered groups where they crowd.
 *
 * A few thousand saved places over three states drew as a few thousand
 * overlapping discs, which hid the map they were on and each other. Where pins
 * fall within a finger's width of one another at the current zoom they are
 * drawn as one disc with the count on it; zooming in, or tapping the group,
 * splits it, and past street zoom every pin stands on its own.
 *
 * The map engine does the grouping (a GeoJSON source with `cluster: true`). It
 * only groups points, so pins live in a source of their own and tracks stay in
 * theirs: a line handed to the clusterer comes out as nonsense.
 *
 * The count is drawn into an image rather than set as map text. Text needs
 * the basemap to carry glyphs, and some do not; an image needs nothing from
 * the style, the same reason the pin symbols are images.
 */

import { PIN_INK } from './pin-icons.js';

/*
 * Grouped only where five or more crowd within 45 pixels, and never past zoom 13.
 *
 * Grouping any two pins that were near each other was too eager: a pair
 * outside a town, plainly two pins with room around them, became a "2" that
 * had to be tapped to be read. A group now needs five pins within 45 pixels,
 * about two pins' width at the regional view, which is a crowd that would hide
 * the map; fewer than that are drawn as themselves even if they touch. Over a
 * city with hundreds of pins the groups form as before. At zoom 14 and in,
 * where "Zoom to" lands, every pin is drawn.
 */
export const PIN_CLUSTER_OPTIONS = { cluster: true, clusterRadius: 45, clusterMinPoints: 5, clusterMaxZoom: 13 };

/** Filters for the two kinds of feature a clustered source hands back. */
export const IS_CLUSTER = ['has', 'point_count'];
export const NOT_CLUSTER = ['!', ['has', 'point_count']];

// Not "pin-": that prefix is read as a symbol id when the map asks for an image.
export const CLUSTER_IMAGE_PREFIX = 'group-badge-';

/** The image a group is drawn with, named by the count the engine abbreviates. */
export const CLUSTER_IMAGE = ['concat', CLUSTER_IMAGE_PREFIX, ['to-string', ['get', 'point_count_abbreviated']]];

/** Points to the clustered source, everything else to the plain one. */
export function splitPins(features = []) {
  const pins = [];
  const rest = [];
  for (const feature of features) {
    (feature?.geometry?.type === 'Point' ? pins : rest).push(feature);
  }
  return { pins, rest };
}

/** "12" -> 12, "1.2k" -> 1200, "15k" -> 15000; the engine's own abbreviation read back. */
export function countFromLabel(label) {
  const text = String(label ?? '').trim().toLowerCase();
  const value = Number.parseFloat(text);
  if (!Number.isFinite(value)) return 0;
  return text.endsWith('k') ? Math.round(value * 1000) : Math.round(value);
}

/*
 * Bigger groups are bigger discs, in four steps rather than continuously, so
 * one more pin does not make a new image or nudge a disc's size.
 */
export function clusterDiameter(count) {
  if (count < 10) return 30;
  if (count < 100) return 36;
  if (count < 1000) return 42;
  return 48;
}

/**
 * A group's badge: the count in white on an ink disc, edged in white like a pin.
 *
 * Ink rather than any one pin's color, because a group can hold a dozen
 * colors and naming one of them would say something untrue about the rest.
 */
export function rasterizeClusterBadge(label, { pixelRatio = 2 } = {}) {
  const text = String(label ?? '');
  const diameter = clusterDiameter(countFromLabel(text));
  const px = Math.round(diameter * pixelRatio);
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.scale(pixelRatio, pixelRatio);

  const middle = diameter / 2;
  // A hairline of shadow outside the white edge, as the pins have, so the
  // white does not melt into a pale basemap.
  ctx.beginPath();
  ctx.arc(middle, middle, middle - 0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(middle, middle, middle - 1.2, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(middle, middle, middle - 3.4, 0, Math.PI * 2);
  ctx.fillStyle = PIN_INK;
  ctx.fill();

  const size = text.length >= 4 ? diameter * 0.3 : text.length === 3 ? diameter * 0.34 : diameter * 0.4;
  ctx.font = `700 ${size.toFixed(1)}px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, middle, middle + size * 0.04);

  return ctx.getImageData(0, 0, px, px);
}

/**
 * How far to zoom to open a group, from the engine's answer.
 *
 * GL 4 answers with a promise; older builds and some wrappers took a
 * callback. Both are accepted, and a failure resolves to two zooms in from
 * where the map is, which always opens the group a step.
 */
export function expansionZoom(source, clusterId, fallback) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (zoom) => {
      if (settled) return;
      settled = true;
      resolve(Number.isFinite(zoom) ? zoom : fallback);
    };
    // A callback build that never calls back still opens the group.
    setTimeout(() => done(fallback), 1500);
    try {
      const answer = source?.getClusterExpansionZoom?.(clusterId, (error, zoom) => done(error ? fallback : zoom));
      if (answer && typeof answer.then === 'function') answer.then(done, () => done(fallback));
      else if (answer === undefined && !source?.getClusterExpansionZoom) done(fallback);
    } catch {
      done(fallback);
    }
  });
}
