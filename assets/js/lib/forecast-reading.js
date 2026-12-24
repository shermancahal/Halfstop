/**
 * The forecast at one point, said as a number.
 *
 * The National Weather Service draws its forecast on a 2.5 km grid. Across a
 * state that is a weather map; at the zoom a photographer stands at, the whole
 * screen falls inside one or two cells and the layer is a flat tint over
 * everything. Reported as the layers doing nothing at all - they were drawing,
 * there was simply no edge anywhere to show it. So the layer also asks the
 * service for the value under the middle of the map and says it beside the
 * scale, where it can be read without decoding a color.
 *
 * Pure, so the tests can hold it to what the service actually returns.
 */

/*
 * Half the side of the box asked about, in degrees. GetFeatureInfo answers for
 * a pixel of a picture, so the picture is drawn three pixels square around the
 * point and the middle pixel is asked for. Far smaller than one grid cell,
 * so the answer is the cell the point is in.
 */
const HALF = 0.005;

/** The request for the value at one point, from a template with `{bbox}` in it. */
export function readingURL(template, lng, lat) {
  // WMS 1.3.0 in EPSG:4326 takes latitude first. Longitude first asks about a
  // point in Antarctica, and the service answers that cheerfully.
  const box = [lat - HALF, lng - HALF, lat + HALF, lng + HALF].map((value) => value.toFixed(4)).join(',');
  return template.replace('{bbox}', box);
}

/*
 * The forecast hour a layer is drawn for.
 *
 * Most of the forecast grids default to the hour that is starting, which is
 * what anyone means by "the forecast". Snowfall does not: its default is
 * April 10, 2015, a stale entry at the head of its list, so asked without a
 * time it drew an empty grid from years ago and looked switched off.
 * Asked for a time it does not hold - 13:00 on a six-hour grid - it answers
 * with an error instead of a picture. So the layer names the slot outright:
 * the first one after now, on its own step from midnight UTC, which is where
 * the service's list starts.
 */
export function forecastSlot(stepHours, now = new Date()) {
  const step = stepHours * 3600 * 1000;
  const slot = Math.floor(now.getTime() / step) * step + step;
  return new Date(slot).toISOString().replace('.000Z', 'Z');
}

/** A template with its `{time}` filled for this layer; anything else as it is. */
export function withForecastTime(template, overlay, now = new Date()) {
  if (!overlay?.timeStep || typeof template !== 'string') return template;
  return template.replaceAll('{time}', forecastSlot(overlay.timeStep, now));
}

/** Whether a point is inside [west, south, east, north]. No bounds is everywhere. */
export function insideBounds(bounds, lng, lat) {
  if (!Array.isArray(bounds) || bounds.length !== 4) return true;
  const [west, south, east, north] = bounds;
  return lng >= west && lng <= east && lat >= south && lat <= north;
}

/**
 * The answer as the scale's own unit would say it, or null for no answer.
 *
 * `reading` is the layer's config: `suffix` follows the number, `decimals`
 * says how many places, `none` is said when the grid has nothing there - the
 * snowfall grid answers with no features at all where no snow is forecast,
 * which is a real answer and not a failure.
 *
 * The field is not named in the config. Each grid names its own (sky_cover,
 * temperature, wind_speed, pop_12hr), and the first number in the answer is
 * the value; naming it would be one more thing to get wrong per layer.
 */
export function readingText(data, reading = {}) {
  const features = data?.features;
  if (!Array.isArray(features)) return null;
  const first = features[0]?.properties;
  const value = first
    ? Object.values(first).find((entry) => typeof entry === 'number' && Number.isFinite(entry))
    : undefined;
  if (value === undefined) return features.length ? null : (reading.none ?? null);
  const places = reading.decimals ?? 0;
  const rounded = Number(value.toFixed(places));
  if (rounded === 0 && reading.none) return reading.none;
  // -0 from rounding a small negative temperature reads as a typo.
  const number = Object.is(rounded, -0) ? 0 : rounded;
  return `${number.toFixed(places)}${reading.suffix || ''}`;
}

/*
 * Words a name keeps in lower case, unless one starts it. Short on purpose:
 * agency trail names are mostly nouns, and a long list turns "Over" in
 * "Over Mountain" into a preposition it is not.
 */
const SMALL = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to']);

/**
 * An agency's all-capitals name in ordinary case: SENECA ROCKS TRAIL becomes
 * Seneca Rocks Trail.
 *
 * A word with a digit in it is a code and keeps its capitals (FR79, 501A), as
 * does anything already in mixed case, which somebody typed that way on
 * purpose. Apostrophes and hyphens split nothing: BOAR'S NEST is Boar's Nest,
 * not Boar'S Nest.
 */
export function titleCase(text) {
  if (typeof text !== 'string') return text;
  if (text !== text.toUpperCase()) return text;
  let first = true;
  return text.toLowerCase().replace(/[a-z0-9][a-z0-9']*/g, (word, offset, whole) => {
    const original = whole.slice(offset, offset + word.length).toUpperCase();
    const start = first;
    first = false;
    if (/\d/.test(word)) return original;
    if (!start && SMALL.has(word)) return word;
    return word[0].toUpperCase() + word.slice(1);
  });
}
