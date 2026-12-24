/**
 * Map engine loader.
 *
 * The viewer is written against the Mapbox GL JS API surface, which MapLibre GL
 * also implements. That lets the site run on open tiles with no account today,
 * and switch to Mapbox — vector styles, terrain, custom Studio layers — by
 * dropping a token into config.js, with no other code change.
 */

import { MAPBOX_TOKEN, MAP_ENGINE, PROTOMAPS_ARCHIVE, PROTOMAPS_MAXZOOM } from '../config.js';
import { bywaysStyle, PROTOMAPS_SCHEMA, MAPBOX_SCHEMA } from './byways-style.js';
import { registerPMTilesProtocol } from './pmtiles.js';
import { openTileStore } from './pmtiles-store.js';
import { withForecastTime } from './forecast-reading.js';

const MAPLIBRE_VERSION = '4.7.1';
const MAPBOX_VERSION = '3.7.0';

/*
 * MapLibre is served from this origin; Mapbox is not, and cannot be.
 *
 * MapLibre used to come from unpkg, which cost three things that only showed
 * up where this app is meant to work. The service worker could not cache it -
 * it is cross-origin, and the worker deliberately touches nothing cross-origin
 * but downloaded tiles - so a first load with no signal had no map library and
 * drew no map, with only the browser's own evictable HTTP cache in the way. It
 * sat on the critical path behind a cold DNS lookup, TCP connection and TLS
 * handshake to a host the page had no other reason to talk to. And unpkg could
 * serve any code it liked into the app; pinning a version narrows that without
 * closing it. Vendored under assets/, it is precached with everything else.
 *
 * Mapbox GL stays on api.mapbox.com because it is proprietary and its terms
 * require Mapbox to serve it. It loads only for somebody who has configured a
 * token, which means somebody who has accepted those terms.
 *
 * The version is in the path rather than a query, so an upgrade is a new URL
 * that the service worker precaches as a new file - and tools/vendor-maplibre.mjs
 * deletes the old directory so the previous megabyte does not ship beside it.
 */
const SOURCES = {
  maplibre: {
    js: `assets/vendor/maplibre-gl-${MAPLIBRE_VERSION}/maplibre-gl.js`,
    css: `assets/vendor/maplibre-gl-${MAPLIBRE_VERSION}/maplibre-gl.css`,
    global: 'maplibregl',
  },
  mapbox: {
    js: `https://api.mapbox.com/mapbox-gl-js/v${MAPBOX_VERSION}/mapbox-gl.js`,
    css: `https://api.mapbox.com/mapbox-gl-js/v${MAPBOX_VERSION}/mapbox-gl.css`,
    global: 'mapboxgl',
  },
};

/**
 * The engine's stylesheet goes in FIRST, ahead of ours.
 *
 * It used to be appended, which put it last in document order — and since our
 * popup rules and its popup rules have exactly the same specificity
 * (`.mapboxgl-popup-content` either way), last one wins. So every override
 * this app makes to the engine's chrome was being quietly reverted the moment
 * the engine loaded: in dark mode the popup card came back `#fff` while the
 * panel behind it stayed dark, which is precisely what got reported twice.
 *
 * Inserting it before our own stylesheets makes vendor CSS the base it should
 * always have been, and fixes the whole class rather than the one rule anybody
 * happened to notice.
 */
function loadStylesheet(href) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;

  const ours = document.head.querySelector('link[rel="stylesheet"], style');
  if (ours) document.head.insertBefore(link, ours);
  else document.head.append(link);
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === 'true') resolve();
      else existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.addEventListener('load', () => { script.dataset.loaded = 'true'; resolve(); }, { once: true });
    script.addEventListener('error', () => reject(new Error(`Failed to load the map library from ${src}`)), { once: true });
    document.head.append(script);
  });
}

/**
 * The archive's own header against what the style claimed about it.
 *
 * PROTOMAPS_MAXZOOM has to be stated before anything is fetched, and the two
 * ways of being wrong are not equal: understating it costs detail, overstating
 * it draws blank ground past the archive's real depth. The archive knows the
 * answer and says so the moment it is opened, so this compares them and names
 * the fix — the alternative is a map that goes empty at one zoom level for
 * reasons nothing reports.
 */
function warnAboutDepth(url, header) {
  if (header.maxZoom < PROTOMAPS_MAXZOOM) {
    console.warn(
      `[maps] ${url} goes to zoom ${header.maxZoom}, but the style asks for ${PROTOMAPS_MAXZOOM}.`
      + ` Past zoom ${header.maxZoom} the map will be blank. Set ABMAP_PROTOMAPS_MAXZOOM to ${header.maxZoom}.`,
    );
  } else if (header.maxZoom > PROTOMAPS_MAXZOOM) {
    console.info(
      `[maps] ${url} goes to zoom ${header.maxZoom}; the style stops at ${PROTOMAPS_MAXZOOM}`
      + ` and stretches the last tile past it. Set ABMAP_PROTOMAPS_MAXZOOM to ${header.maxZoom} to use it all.`,
    );
  }
}

/** Overlays are raster layers named `overlay-<id>`; this is their draw order anchor. */
export const OVERLAY_LAYER_PREFIX = 'overlay-';

/**
 * Whether a basemap can only be drawn by one of the two engines.
 *
 * Two of them can, for opposite reasons.
 *
 * Protomaps needs MapLibre, because reading a `.pmtiles` archive means
 * registering a URL scheme and `addProtocol` is a MapLibre API. Mapbox GL JS
 * has no equivalent — `transformRequest` can rewrite a URL but cannot answer
 * one with bytes — so this is a hard requirement rather than a preference.
 *
 * Mapbox needs Mapbox GL, and that one is a licensing line rather than a
 * technical one. This style addresses everything by plain https URL, so
 * MapLibre would render it perfectly well; Mapbox's terms reserve their tiles
 * to their own renderer, and "it works" is not permission.
 *
 * Everything else — every raster basemap — draws identically on either, so
 * this returns null and whatever is already loaded is used.
 *
 * @returns {'mapbox'|'maplibre'|null}
 */
export function engineFor(basemap) {
  if (!basemap) return null;
  if (typeof basemap.style === 'string' && basemap.style.startsWith('mapbox://')) return 'mapbox';
  if (basemap.custom === 'byways-mapbox') return MAPBOX_TOKEN ? 'mapbox' : null;
  if (basemap.custom === 'byways') {
    if (PROTOMAPS_ARCHIVE) return 'maplibre';
    return MAPBOX_TOKEN ? 'mapbox' : null;
  }
  return null;
}

/**
 * Which engine to load.
 *
 * The basemap decides where it can: the two vector families cannot be drawn by
 * the same library, so the choice has to follow the map rather than the
 * configuration. Called with nothing it answers for the configuration alone,
 * which is what the callers that only want to know "is there a token" mean.
 */
export function resolveEngineName(basemap) {
  if (MAP_ENGINE === 'mapbox') return 'mapbox';
  if (MAP_ENGINE === 'maplibre') return 'maplibre';
  return engineFor(basemap) || (MAPBOX_TOKEN ? 'mapbox' : 'maplibre');
}

export function hasMapboxToken() {
  return typeof MAPBOX_TOKEN === 'string' && MAPBOX_TOKEN.trim().length > 0;
}

/**
 * The token itself, for the few callers that need to build a URL with it.
 *
 * Exported from here rather than imported from config all over the app, so
 * there is one place that knows whether a token exists and what it is.
 */
export function mapboxToken() {
  return hasMapboxToken() ? MAPBOX_TOKEN : '';
}

/**
 * Load the chosen GL library.
 * @returns {Promise<{gl: object, engine: 'mapbox'|'maplibre'}>}
 */
export async function loadEngine(basemap) {
  let engine = resolveEngineName(basemap);
  if (engine === 'mapbox' && !hasMapboxToken()) {
    // Explicitly configured for Mapbox but no token: fail soft rather than
    // showing an empty map, since the open basemaps work perfectly well.
    console.warn('[maps] MAP_ENGINE is "mapbox" but MAPBOX_TOKEN is empty — falling back to MapLibre.');
    engine = 'maplibre';
  }

  const source = SOURCES[engine];
  loadStylesheet(source.css);
  await loadScript(source.js);

  const gl = window[source.global];
  if (!gl) throw new Error(`The ${engine} library loaded but did not register itself.`);
  if (engine === 'mapbox') gl.accessToken = MAPBOX_TOKEN;
  /*
   * `pmtiles://` is registered whenever MapLibre is what loaded, whether or not
   * an archive is configured. It costs one function call, and registering it
   * lazily would mean the first Protomaps tile request arrived before the
   * scheme existed - which GL reports as an unknown protocol somewhere deep in
   * a worker, long after the useful stack has gone.
   */
  if (engine === 'maplibre') {
    /*
     * The store is opened before the protocol is registered, not inside it.
     *
     * The handler has to answer synchronously enough to serve the first tile,
     * and a downloaded region is only useful if it is consulted from the very
     * first request - the one that happens before anything has established
     * whether there is a network at all.
     */
    registerPMTilesProtocol(gl, { onArchive: warnAboutDepth, store: await openTileStore() });
  }
  return { gl, engine };
}

/**
 * Build a raster style spec for a basemap plus its overlays.
 *
 * Keeping our own style (rather than a hosted one) means switching basemaps is
 * a source swap, not a full setStyle, so loaded tracks never have to be torn
 * down and re-added.
 */
/**
 * An overlay's raster sources, as a list.
 *
 * Most overlays are one tile service, but some answer a single question that no
 * one agency covers — "where can I camp" spans BLM and the Forest Service — and
 * splitting those into separate switches makes the user do the agency's
 * paperwork. Such an overlay declares `sources: [...]`, and each entry becomes
 * its own raster layer under one toggle, so one service failing does not blank
 * the other.
 *
 * Layer ids are `overlay-<id>` for the first part and `overlay-<id>--<n>` after
 * it, so everything keyed on the overlay id still finds its layers by prefix.
 */
export function overlayParts(overlay) {
  const base = { tileSize: overlay.tileSize, maxzoom: overlay.maxzoom, attribution: overlay.attribution };

  /*
   * A queried overlay is three layers over one source: a fill, the outline
   * that makes a pale fill findable, and a dot.
   *
   * The dot is here because a fill and a line render nothing at all over point
   * geometry, and several services answer with points where their titles
   * promise areas - Colorado's is facilities, Maine's is park sites, Michigan's
   * campgrounds are campgrounds. Those layers switched on and drew nothing, and
   * nothing anywhere said why. A circle layer costs nothing over lines and
   * polygons, which never render as circles, so it is added unconditionally
   * rather than from a flag somebody has to remember to set.
   *
   * All three are listed so everything that tears an overlay down by its parts
   * still finds all of it.
   */
  if (overlay.query) {
    return [
      { ...base, query: overlay.query, role: 'fill', layerId: `${OVERLAY_LAYER_PREFIX}${overlay.id}` },
      { ...base, query: overlay.query, role: 'casing', layerId: `${OVERLAY_LAYER_PREFIX}${overlay.id}--1` },
      { ...base, query: overlay.query, role: 'line', layerId: `${OVERLAY_LAYER_PREFIX}${overlay.id}--2` },
      { ...base, query: overlay.query, role: 'dot', layerId: `${OVERLAY_LAYER_PREFIX}${overlay.id}--3` },
      { ...base, query: overlay.query, role: 'label', layerId: `${OVERLAY_LAYER_PREFIX}${overlay.id}--4` },
    ];
  }

  const parts = Array.isArray(overlay.sources) && overlay.sources.length
    ? overlay.sources.map((source) => ({ ...base, ...source }))
    : [{ ...base, tiles: (overlay.tiles || []).map((template) => withForecastTime(template, overlay)) }];

  return parts.map((part, index) => ({
    ...part,
    layerId: index === 0 ? `${OVERLAY_LAYER_PREFIX}${overlay.id}` : `${OVERLAY_LAYER_PREFIX}${overlay.id}--${index}`,
  }));
}

/** The overlay id a layer or source id belongs to, or '' if it is not one. */
export function overlayIdFromLayer(layerId = '') {
  if (!layerId.startsWith(OVERLAY_LAYER_PREFIX)) return '';
  return layerId.slice(OVERLAY_LAYER_PREFIX.length).split('--')[0];
}

/**
 * The style document for a basemap, and whether it is vector.
 *
 * Three cases, and the difference matters to the caller: a raster style bakes
 * the overlays into the document, while both vector paths start with only the
 * basemap's own layers and need overlays added once the style has loaded.
 *
 * @returns {{style: object|string, vector: boolean}}
 */
/**
 * The schema a basemap's style was built from.
 *
 * The runtime needs this: shield layers are rewritten when the map crosses
 * into another state, and those rewrites are expressions over field names.
 * Built against the wrong schema they read Mapbox's names out of Protomaps
 * tiles — and they would do it several minutes into a drive rather than at
 * load, which is the worst time for a map to lose its route numbers.
 */
export function schemaFor(basemap) {
  return basemap?.custom === 'byways' && PROTOMAPS_ARCHIVE ? PROTOMAPS_SCHEMA : MAPBOX_SCHEMA;
}

/**
 * What is worth saying about a basemap beyond what it looks like.
 *
 * Byways Topo has three possible foundations and looks broadly the same on all
 * of them, which is the point of the seam and also the problem: from the map
 * itself you cannot tell which one is live.
 *
 * The first attempt at this said "Drawing from Mapbox — metered, and cannot be
 * taken offline", and the report back was a question: what does that mean?
 * Which is the answer. It was two facts stapled together, one of them written
 * in the vocabulary of whoever is paying the bill, in a list read mostly by
 * people who are not. "Metered" is a billing arrangement; nobody choosing a
 * map cares whose.
 *
 * So the two audiences are separated. Everyone is told the one thing that
 * changes what they can do — whether this map can be taken with them — in the
 * same words the download button uses. Where the geometry comes from is shown
 * to editors, because that is the person comparing the two sources and the
 * only one for whom the answer is actionable.
 *
 * The sources are arguments so all the branches can be tested. They are read
 * from config at import time otherwise, and a test cannot vary a module
 * constant — which would leave whichever branches are not currently
 * configured untested, and those are the interesting ones.
 *
 * @returns {string} Empty for a basemap where none of this applies.
 */
export function sourceNoteFor(basemap, {
  archive = PROTOMAPS_ARCHIVE, token = MAPBOX_TOKEN, editor = false,
} = {}) {
  if (basemap?.custom !== 'byways' && basemap?.custom !== 'byways-mapbox') return '';

  const fromArchive = basemap.custom === 'byways' && archive;
  if (!fromArchive && !token) {
    // Neither source configured. The panel already carries a banner explaining
    // the substitution in full, so this does not repeat it.
    return '';
  }

  const everyone = fromArchive
    ? 'Can be downloaded for offline use.'
    : 'Cannot be downloaded for offline use.';
  // The Mapbox twin's own description already says where it is drawn from,
  // so an editor reading it gets the same sentence everyone does rather than
  // the provenance twice in one card.
  if (!editor || basemap.custom === 'byways-mapbox') return everyone;

  return fromArchive
    ? `Drawn from our own map archive. ${everyone}`
    : `Drawn from Mapbox, which bills per view. ${everyone}`;
}

export function styleFor(basemap, overlays = []) {
  /*
   * Byways Topo, drawn from whichever geometry is configured.
   *
   * The archive wins where there is one: it is free to look at and it can be
   * downloaded, which are the two things the Mapbox source cannot offer. The
   * cartography is identical either way — same palette, same road hierarchy,
   * same shields — because only the schema underneath changes.
   */
  if (basemap?.custom === 'byways' && PROTOMAPS_ARCHIVE) {
    return {
      style: bywaysStyle('', {
        schema: PROTOMAPS_SCHEMA,
        archive: PROTOMAPS_ARCHIVE,
        maxzoom: PROTOMAPS_MAXZOOM,
      }),
      vector: true,
      fallback: '',
    };
  }
  if ((basemap?.custom === 'byways' || basemap?.custom === 'byways-mapbox') && MAPBOX_TOKEN) {
    return { style: bywaysStyle(MAPBOX_TOKEN), vector: true, fallback: '' };
  }
  if (basemap?.style && MAPBOX_TOKEN) {
    return { style: basemap.style, vector: true, fallback: '' };
  }

  /*
   * No token: raster tiles instead.
   *
   * `fallback` exists because this substitution used to be silent, and a silent
   * substitution is a lie the interface tells. Byways Topo without a token
   * renders CyclOSM — somebody else's cycling map, with pale lavender
   * motorways, no route shields and none of our palette — while the panel went
   * on calling it Byways Topo. The report that came back was that the style had
   * a cycling layer on it and the colours were wrong, which is exactly right
   * and had nothing to do with the style.
   */
  const fallback = basemap?.custom && !MAPBOX_TOKEN
    ? 'Byways Topo renders from vector tiles, and neither source is configured'
      + ' — no Protomaps archive and no Mapbox token.'
      + ' Showing CyclOSM raster instead — different colors, and no route shields.'
    : '';

  return { style: buildRasterStyle(basemap, overlays), vector: false, fallback };
}

export function buildRasterStyle(basemap, overlays = []) {
  const sources = {};
  const layers = [];

  if (basemap?.tiles) {
    sources.basemap = {
      type: 'raster',
      tiles: basemap.tiles,
      tileSize: basemap.tileSize || 256,
      maxzoom: basemap.maxzoom || 19,
      attribution: basemap.attribution || '',
    };
    layers.push({ id: 'basemap', type: 'raster', source: 'basemap', paint: { 'raster-fade-duration': 180 } });
  }

  for (const overlay of overlays) {
    // A queried overlay has no tiles to bake in — its data depends on where the
    // map is looking, so it is added at runtime on both engines rather than
    // written into the style document here.
    if (overlay.query) continue;
    for (const part of overlayParts(overlay)) {
      sources[part.layerId] = {
        type: 'raster',
        tiles: part.tiles,
        tileSize: part.tileSize || 256,
        maxzoom: part.maxzoom || 19,
        attribution: part.attribution || '',
      };
      layers.push({
        id: part.layerId,
        type: 'raster',
        source: part.layerId,
        paint: { 'raster-opacity': overlay.opacity ?? 1, 'raster-fade-duration': 180 },
      });
    }
  }

  /*
   * Glyphs, when we have a token to fetch them with.
   *
   * The note that used to sit here said a style with no symbol layers does not
   * need glyphs, which was true when it was written and stopped being true the
   * day the viewer started adding its own label layers to whatever style is
   * loaded. Mapbox GL rejects a symbol layer with a text-field against a style
   * with no glyphs URL — at addLayer time, so the layer never arrives — and
   * that showed up in the console as
   *   layers.light-label.layout.text-field: use of "text-field" requires a
   *   style "glyphs" property
   * with the sun and moon bearings drawing unlabelled.
   *
   * `glyphs: undefined` is itself a spec violation, so the key is set or
   * absent, never present-and-empty. Without a token there is no free font
   * endpoint here worth depending on, so the caller is told there are no
   * glyphs and leaves its label layers out rather than watching them fail.
   */
  const style = { version: 8, sources, layers };
  if (MAPBOX_TOKEN) {
    style.glyphs = `https://api.mapbox.com/fonts/v1/mapbox/{fontstack}/{range}.pbf?access_token=${MAPBOX_TOKEN}`;
  }
  return style;
}

/**
 * What a queried overlay's label reads, which may be more than one column.
 *
 * One layer can merge services that disagree about what a name is called. The
 * airspace layer reads NAME from the FAA's three; the wilderness service calls
 * it `wildernessname`, lower-case, because ArcGIS GeoJSON output lower-cases
 * field names whatever the service's own displayFieldName says. A single field
 * name there would leave every wilderness area unlabelled, which looks exactly
 * like a feature that has no name.
 *
 * A list rather than a rename because the alternative is copying values between
 * properties as they arrive, and a coalesce says the same thing declaratively
 * and stays visible in the config.
 */
export function labelExpression(label) {
  const names = Array.isArray(label) ? label : [label];
  return ['coalesce', ...names.filter(Boolean).map((name) => ['get', name]), ''];
}

/**
 * Whether a queried overlay has to ask its services again for this view.
 *
 * These are other people's servers, and one of them meters. The FAA's ArcGIS
 * org shares a quota across every service on it, measured today at 6,006
 * request units against a ceiling of 6,000 per minute - so the airspace layer
 * can be emptied by asking too often, and the empty layer looks exactly like
 * clear sky.
 *
 * A fetch covers a padded box, so panning a little stays inside what is
 * already held and asks nothing. Four things force a new request:
 *
 *   nothing held yet;
 *   what is held is older than `maxAgeMs` - these are live restrictions and a
 *     stale answer is the wrong kind of confident;
 *   the view has moved outside the box that was fetched;
 *   the last answer was truncated, so what is held is a partial picture and
 *     zooming into it would keep showing the gaps as open ground.
 *
 * Zooming in without any of those asks nothing: the service returns the same
 * features whatever the zoom, so a box already covered is already answered.
 */
export function viewNeedsFetch(last, view, { now = Date.now(), maxAgeMs = 5 * 60 * 1000 } = {}) {
  if (!last?.box || !view?.box) return true;
  if (last.truncated) return true;
  if (!(now - last.at < maxAgeMs)) return true;
  const [west, south, east, north] = view.box;
  const [heldWest, heldSouth, heldEast, heldNorth] = last.box;
  return west < heldWest || south < heldSouth || east > heldEast || north > heldNorth;
}

/** Whether a style can carry text at all — i.e. whether it declares glyphs. */
export const styleHasGlyphs = (style) => typeof style?.glyphs === 'string' && style.glyphs.length > 0;

/**
 * The font stack a layer added on top of this style is allowed to name.
 *
 * `text-font` names fonts the style's own `glyphs` URL has to be able to
 * serve, and the two foundations point at different servers. The basemap's own
 * layers have taken their fonts from the schema since the Protomaps port; the
 * layers this app adds afterwards — overlays, storm tracks, light bearings —
 * did not, and three of them named no font at all, which means GL's default
 * stack. Protomaps has neither.
 *
 * The consequence is worse than missing labels, which is what it looked like
 * for a day. A GeoJSON tile is parsed on the worker, and that parse builds
 * every layer's bucket including the symbol ones, glyphs and all. A glyph
 * range that 404s rejects the whole parse, so the tile ends up in state
 * `errored` and its fill and line buckets are never built either. Measured
 * over Charleston: 21 of 22 tiles errored, zero buckets, and the map raised
 * no error anyone could see.
 *
 * Derived from the style in hand rather than from the basemap id, so this
 * cannot fall out of step with which style is actually loaded — which is the
 * mistake, in this exact place, that it exists to end.
 */
export function styleFont(style, { bold = false } = {}) {
  const glyphs = String(style?.glyphs || '');
  // Everything before {fontstack} identifies the server without the key.
  const owner = [MAPBOX_SCHEMA, PROTOMAPS_SCHEMA]
    .find((schema) => glyphs.startsWith(schema.glyphs('').split('{')[0]));
  // A style with no glyphs cannot carry text at all, so the answer is unused;
  // Mapbox is the right default because that is what buildRasterStyle sets.
  const schema = owner || MAPBOX_SCHEMA;
  return [...(bold ? schema.fontBold : schema.font)];
}


/**
 * The identify rows for one overlay feature, in the order the catalogue asked.
 *
 * A layer may name its own columns. Falling back on the column name works
 * while the column is called LANDS_NAME and stops working when it is called
 * APT1_LAANC, which becomes "Apt1 laanc" and tells a reader nothing they did
 * not already not know.
 *
 * `fields` is declarative rather than a set of formatter functions - a value
 * table survives being read, diffed and cached in a way a closure does not:
 *
 *   { CEILING: { label: 'Ceiling', suffix: ' ft AGL', values: { 0: 'None' } } }
 *
 * `values` wins over `suffix`, so a coded column can spell out the cases that
 * mean something and leave the rest to be printed plainly. A field with no
 * value on this feature is left out entirely rather than shown empty, and a
 * `values` entry of '' drops a row the catalogue would rather not show.
 *
 * @param {object} fields   the catalogue's `query.fields`
 * @param {object} properties the feature's properties
 * @param {(value: unknown) => string} humanise how a bare value is printed
 * @returns {Array<[string, string]>} label/value pairs
 */
export function overlayRows(fields, properties = {}, humanise = String) {
  const rows = [];
  for (const [key, spec] of Object.entries(fields || {})) {
    const value = properties[key];
    if (value === null || value === undefined || value === '') continue;
    // String(value) is explicit rather than load-bearing - JavaScript coerces
    // a property key to text on its own, so { 0: ... } is found by 0 as well
    // as by "0". Worth writing out only because the same table is fed to a
    // Mapbox `match` elsewhere, where the coercion does not happen and the
    // mismatch painted every ceiling the fallback colour.
    const coded = spec?.values && Object.hasOwn(spec.values, String(value));
    const text = coded ? spec.values[String(value)] : `${humanise(value)}${spec?.suffix || ''}`;
    if (text === '' || text === null || text === undefined) continue;
    rows.push([spec?.label || key, String(text)]);
  }
  return rows;
}

/**
 * The action links for one overlay feature.
 *
 * Templated against the feature, so a link can carry the thing that was
 * clicked: `{APT1_FAAID}` in an href becomes LEX. A link whose template names
 * a field this feature has no value for is dropped rather than shipped with a
 * hole in it - a URL ending `?airport=` is worse than no link, because it
 * looks like it worked.
 *
 * Only http(s), mailto and tel survive. The catalogue is ours, but this puts
 * a URL from a data file into an href, and the list of schemes that belong
 * there is short enough to write down.
 *
 * @param {Array<{label: string, href: string}>} links the catalogue's `query.links`
 * @param {object} properties the feature's properties
 * @returns {Array<{label: string, href: string}>}
 */
export function overlayLinks(links, properties = {}) {
  const out = [];
  for (const link of links || []) {
    if (!link?.href || !link?.label) continue;
    let missing = false;
    const href = String(link.href).replace(/\{([A-Za-z0-9_]+)\}/g, (whole, field) => {
      const value = properties[field];
      if (value === null || value === undefined || value === '') { missing = true; return ''; }
      return encodeURIComponent(String(value));
    });
    if (missing) continue;
    if (!/^(https?:|mailto:|tel:)/i.test(href)) continue;
    out.push({ label: link.label, href });
  }
  return out;
}
