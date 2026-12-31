/**
 * Map viewer.
 *
 * Loads maps from the published catalogue (?m=slug,slug) or from files the user
 * drops in, renders them over a switchable basemap with independent overlays,
 * and reports distance/elevation statistics with an interactive profile.
 *
 * Written against the Mapbox GL JS API, which MapLibre GL also implements — see
 * lib/engine.js for why.
 */

import {
  SITE, BASEMAPS, DEFAULT_BASEMAP, DEFAULT_BASEMAP_WITH_TOKEN, OVERLAYS,
  DEFAULT_VIEW, DEFAULT_UNITS, TRACK_COLORS, STATE_NAMES, STATE_GROUP, PROTOMAPS_ARCHIVE, ROUTING,
  PROTOMAPS_MAXZOOM, BILLING,
} from './config.js';
import {
  loadEngine, buildRasterStyle, hasMapboxToken, mapboxToken, overlayParts, overlayIdFromLayer, overlayRows,
  overlayLinks, styleFor, styleHasGlyphs, styleFont, labelExpression, viewNeedsFetch,
  engineFor, schemaFor, sourceNoteFor,
} from './lib/engine.js';
import {
  forecastSlot, insideBounds, readingText, readingURL, titleCase, withForecastTime,
} from './lib/forecast-reading.js';
import { loadCatalog, findMap } from './lib/catalog.js';
import { parseMapFile, linePositions, findLinkSpans } from './lib/parse.js';
import { looksLikeGoogleList, readGoogleList, lookupPlaces, listDocument, placedAt } from './lib/google-list.js';
import {
  boundsAreValid, cumulativeDistances, formatDistance, formatDuration, formatElevation,
  formatTemperature, formatTemperatureDelta, geojsonBounds, mergeBounds, padBounds, zoomForAccuracy,
} from './lib/geo.js';
import { el, escapeHTML, createToaster, downloadText, saveBlob, applyStoredTheme, readTheme, setTheme, formatDate, withIcon, openDialog } from './lib/ui.js';
import { scaleFor, scaleTicks, rampGradient, stepLabel, needsGlossary } from './lib/color-scale.js';
import { WAYPOINT_SORTS, sortWaypoints, readSort } from './lib/waypoint-sort.js';
import { fogOutlook, nightHours, fogName, fogNote, fogBand } from './lib/fog.js';
import { icons } from './lib/icons.js';
import {
  FolderStore, FOLDER_COLORS, COLOR_NAMES, readColor, shownColor, readTrip, tripStanding, localDay,
  isUnfiled, unfiledFirst, UNFILED_NAME, folderTree, treeLabel,
} from './lib/folders.js';
import {
  PIN_ICONS, DEFAULT_PIN_ICON, pinIconGroups, pinIconSVG, pinImageId, registerPinImages, rasterizePinIcon, pinColorFor, searchPinIcons, getPinIcon,
  PIN_INK, resolvePinIconId,
} from './lib/pin-icons.js';
import {
  PIN_CLUSTER_OPTIONS, IS_CLUSTER, NOT_CLUSTER, CLUSTER_IMAGE, CLUSTER_IMAGE_PREFIX, splitPins,
  rasterizeClusterBadge, expansionZoom,
} from './lib/pin-clusters.js';
import { toGPX } from './lib/gpx-write.js';
import {
  TRIP_DEFAULTS, planTrip, optimiseOrder, spellHours,
} from './lib/trip-plan.js';
import {
  registerShieldImages, shieldRegistrationReport, shieldImageIds, stateDesign, rasterizeShieldById,
  shieldImageIdFor, loadShieldBlank, shieldImageId, hasShieldBlank, statesWithShields,
} from './lib/route-shields.js';
import { shieldLayerUpdates, PALETTE, MAPBOX_SCHEMA, PROTOMAPS_SCHEMA } from './lib/byways-style.js';
import { PMTilesArchive } from './lib/pmtiles.js';
import { openTileStore, tileKey } from './lib/pmtiles-store.js';
import { previewFor, swatchSVG, tileURL } from './lib/preview.js';
import { Account, isConfigured as accountsAvailable, displayName } from './lib/account.js';
import { createAccountPanel } from './lib/account-panel.js';
import { wireSettingsMenu as wireSharedSettingsMenu } from './lib/settings-menu.js';
import { CARD_MARGIN, afterFlight, cardShift, listHeightToFit, shiftAboveCard } from './lib/card-fit.js';
import {
  formatDD, formatDMS, formatDDM, toUTM, distanceBearing, compassPoint, reverseGeocode, searchPlaces,
  parseCoordinate, lookupProvider, mergeSearchResults, searchCredit,
} from './lib/place.js';
import {
  sunTimes, sunPosition, moonTimes, moonPosition, moonIllumination,
  lightPhases, lightDirections, currentDirections, destinationPoint, milkyWayGround, milkyWayTrack,
  moonTrack, sunTrack, milkyWayNight, bestMilkyWayNights, nightQuality, galacticCentre,
} from './lib/sky.js';
import { activeAlerts, describeMotion, alertsToGeoJSON } from './lib/storms.js';
import { fetchRoute, routeGeoJSON } from './lib/route.js';
// The purchase panel's half of this list went with it into
// lib/upgrade-plan.js; what is left is what the map itself asks about a plan.
import { can, gateReason, planSummary, featureForLayer, tierFor } from './lib/tiers.js';
import {
  RV_CAVEAT, RV_RANGES, normaliseProfile, isRV, routingFor, profileRows,
  explainFailure, readDimension, showDimension, showWeight, shortTonsToTonnes,
} from './lib/rv.js';
import { directionsFor, googleTripURL, GOOGLE_WAYPOINT_LIMIT } from './lib/directions.js';
import {
  runtimeLayers, runtimeSources, runtimeSourceOptions, IS_LINE, IS_POLY, IS_POINT,
  FOLDER_SOURCE, FOLDER_PIN_SOURCE, REGION_SOURCE, LIGHT_SOURCE, STORM_SOURCE, STORM_ARROW_IMAGE, TRIP_SOURCE,
} from './lib/runtime-layers.js';
import {
  landManager, forecast, weatherClass, publicLand, elevation, skyCover, fogIngredients,
  parseWMSLegend, arcgisLegendRows,
} from './lib/lookup.js';
import { registerNPSImages, npsIconSVG } from './lib/nps-draw.js';
import { kpNow, auroraChance, describeKp } from './lib/aurora.js';
import { lunarEclipses, describeEclipse, shadowGeometry } from './lib/eclipse.js';
import { describeSync } from './lib/sync.js';
import { registerServiceWorker, applyServiceWorkerUpdate, isInstalled } from './lib/pwa.js';
import { offerUpdate, arrivedOnNewBuild, noteUpdated, watchForUpdates } from './lib/update-notice.js';
import { appShell, sessionStore, takeOpenedFile } from './lib/native-shell.js';
import { readOpenedFile, asMapFile, pickerAccept } from './lib/opened-file.js';
import { holdPageScale } from './lib/page-zoom.js';
import {
  readLinkId, linkCollection, folderLinkParts, linkLastsUntil, LINK_DAYS, LINK_MAX_PLACES,
} from './lib/folder-link.js';
import { mayEdit } from './lib/editors.js';
import { settleCheckoutReturn } from './lib/checkout-return.js';
import { upgradePlanBlock } from './lib/upgrade-plan.js';
import {
  shareableURL, readSharedPin, pinLinkParts, linkCarriesView, cleanViewHash, copyWhenReady,
} from './lib/share.js';
import {
  canEdit, isShared, looksLikeEmail, describeShares, describeRole,
} from './lib/shares.js';
import {
  OfflineStore, MAX_ZOOM as OFFLINE_MAX_ZOOM, TILE_BUDGET,
  mayCacheTiles, tileURLsFor, downloadTiles, clearTiles, tileKeysFor, downloadArchiveTiles,
  regionTileKeys,
  measureRegion, regionsToGeoJSON, formatBytes as formatTileBytes, regionSizeProblem,
  REACH_CHOICES, reachKm, padBoundsKm, boundsAround, withEdge, normalizeBounds,
  keepStorage, storageStanding, keptNote,
  TILE_CACHE, presentSample, savedPresence, describeSaved,
} from './lib/offline.js';
import {
  putPhoto, photoURL, deletePhoto, pruneUnreferenced, fetchLinkedPhoto, formatBytes, photoAccept,
  listSnapshots, SNAPSHOT_SOURCE, getPhoto, keepFetchedPhoto,
} from './lib/photos.js';
import {
  photosToUpload, ownUploads, isUploaded, linkedPhoto, shownPhotos, PHOTO_SYNC_LIMIT,
} from './lib/photo-sync.js';
import { MAP_MEMORY_KEY, mapSync, parseMapMemory, sameMap, startingBasemap, worthKeeping } from './lib/map-memory.js';
import { LAUNCH_KEY, deviceStorage, keepCamera, resumeCamera, startRow } from './lib/start-page.js';

/* ------------------------------------------------------------------ state */

// Declared up here with the other module constants, not beside the function
// that uses it. `state` reads it while the module is still evaluating, and a
// `const` further down the file is in the temporal dead zone at that moment —
// which threw a ReferenceError that the storage try/catch swallowed, so the
// remembered sections silently came back empty on every load.
const DETAIL_SECTIONS_KEY = 'ab-maps-details-open-v1';
const SKY_PANEL_KEY = 'ab-maps-sky-panel-v1';
const COORD_FORMATS_KEY = 'ab-maps-coord-formats-v1';

/**
 * The directory the page's own assets are served from.
 *
 * The site has run at an origin root and under a repository-named subpath on
 * GitHub Pages, and a shield fetched from an absolute /assets path works in
 * the first case and 404s in the second. Derived from the document rather than
 * configured, so it cannot disagree with where the page actually is - which is
 * why moving to a custom domain, and off the subpath, needed nothing here.
 */
function assetBase() {
  const path = globalThis.location?.pathname || '/';
  return path.endsWith('/') ? path : `${path.slice(0, path.lastIndexOf('/') + 1)}`;
}

/**
 * A remembered display preference.
 *
 * Units used to live only in the URL, which meant they reset every time you
 * opened the site fresh and travelled with every link you shared. Both are
 * wrong in opposite directions: the choice is about the reader, not the view.
 * So it is stored, and a URL that names one still wins for that visit.
 */
function readSetting(key, fallback) {
  try {
    return globalThis.localStorage?.getItem(`ab-maps-${key}`) || fallback;
  } catch {
    return fallback;
  }
}

function rememberSetting(key, value) {
  try {
    globalThis.localStorage?.setItem(`ab-maps-${key}`, value);
  } catch {
    // Storage refused; the preference lasts for this session only.
  }
}

/** Which sky panel was last left open. '' means none. */
function readSkyPanel() {
  try {
    return globalThis.localStorage?.getItem(SKY_PANEL_KEY) || '';
  } catch {
    return '';
  }
}

function rememberSkyPanel() {
  try {
    globalThis.localStorage?.setItem(SKY_PANEL_KEY, state.skyPanel || '');
  } catch {
    // Storage refused; the preference lasts for this session only.
  }
}

/**
 * Whether the extra coordinate formats were left showing.
 *
 * Anyone who needs UTM or degrees-and-minutes needs them on every pin, not
 * once — so the disclosure is a preference, not a per-pin state.
 */
function readCoordFormats() {
  try {
    return globalThis.localStorage?.getItem(COORD_FORMATS_KEY) === 'open';
  } catch {
    return false;
  }
}

function rememberCoordFormats(open) {
  try {
    globalThis.localStorage?.setItem(COORD_FORMATS_KEY, open ? 'open' : '');
  } catch {
    // Storage refused; the preference lasts for this session only.
  }
}

/*
 * The same remembering, for who manages the land.
 *
 * Its own key rather than sharing the coordinates one: somebody who always
 * wants UTM does not necessarily always want the managing agency, and one
 * preference standing for two is the kind of tidiness that annoys people.
 */
const LAND_DETAIL_KEY = 'ab-maps-land-detail';

function readLandDetail() {
  try {
    return globalThis.localStorage?.getItem(LAND_DETAIL_KEY) === 'open';
  } catch {
    return false;
  }
}

function rememberLandDetail(open) {
  try {
    globalThis.localStorage?.setItem(LAND_DETAIL_KEY, open ? 'open' : '');
  } catch {
    // Storage refused; the preference lasts for this session only.
  }
}

const state = {
  // Tapping the map asks what is there. The pin has its own button, because
  // inspecting is what you do repeatedly and dropping a pin is deliberate.
  probing: true,
  gl: null,
  map: null,
  engine: null,
  catalog: { maps: [] },
  /** key -> { key, name, doc, color, visible, origin, slug } */
  documents: new Map(),
  basemapId: DEFAULT_BASEMAP,
  overlays: new Map(OVERLAYS.map((o) => [o.id, { visible: !!o.enabled, opacity: o.opacity ?? 1 }])),
  units: readSetting('units', DEFAULT_UNITS),
  // Kept apart from distance on purpose. Plenty of people want miles and
  // Celsius, or kilometres and Fahrenheit; one switch for both would be
  // somebody else's idea of a pair.
  temperature: readSetting('temp', 'F'),
  scaleControl: null,
  shieldStateName: '',
  activeKey: null,
  colorCursor: 0,
  profile: null,
  folders: null,
  dragItem: null,
  /** `${folderId}:${itemId}` for pins ticked for bulk styling. */
  selection: new Set(),
  /** Tile health per configured layer id, so dead sources can be flagged. */
  layerHealth: new Map(),
  /** { folderId, itemIds } while the pin editor is open, so re-renders keep it. */
  openEditor: null,
  account: null,
  /** Typed email, kept across re-renders so an error does not clear the form. */
  accountEmail: '',
  /** { name, email } while the profile is being edited, for the same reason. */
  accountEdit: null,
  /** The rectangle being dragged out on the map while a region is drawn. */
  regionDraft: null,
  /** When the last drawn region finished, so the tap that ended it is not also an identify. */
  regionDrawnAt: 0,
  /** The pointer event a feature layer has already answered, so a second layer does not answer it again. */
  claimedTap: null,
  /** { folderId, itemId } for the pin the Details tab is describing. */
  selectedPin: null,
  /** A saved pin being dragged to a new spot, while that is going on (see startPinMove). */
  movingPin: null,
  // What Details last drew a saved pin from (see shownPinSignature).
  detailsDrawnFor: '',
  waypointQuery: '',
  /** Which page of the waypoint list is showing. Reset by search and filter. */
  waypointPage: 0,
  /** folderId -> how many of its items are currently revealed in the tree. */
  folderReveal: new Map(),
  waypointFolderFilter: '',
  waypointSort: 'name',
  /*
   * The table editor: its own search, its own page, and what is ticked.
   *
   * Kept apart from the panel's list rather than shared with it, because they
   * are two views of the same collection used for different jobs - a filter
   * you set to bulk-edit a hundred pins should not silently change what the
   * panel shows when you close the table.
   */
  table: { open: false, query: '', folder: '', symbol: '', color: '', sort: 'name', dir: 1, page: 0, picked: new Set() },
  /** Saved offline regions, defined here and downloaded by the mobile app. */
  offline: null,
  /** Region id whose outline is emphasised on the map, or ''. */
  highlightRegion: '',
  /** Overlay category headings the user has opened, so re-renders keep them. */
  // The layer group open in the Layers tab, or null for the tiles.
  layerView: null,
  /** Which trips have their drive breakdown open, so a re-render keeps it. */
  openTripPlans: new Set(),
  /*
   * Which of the fold-away blocks in a folder are open, by name.
   *
   * Changing a knob re-renders the whole tab, and a <details> rebuilt from
   * markup comes back shut - so setting the vehicle to RV closed the block
   * containing the four fields you set it to RV in order to fill in. The trip
   * plan already survived this by remembering its own state; these do it the
   * same way rather than a second way.
   */
  openBlocks: new Set(),
  /** Details sections the reader has collapsed, remembered across pins. */
  openDetailSections: new Set(readOpenSections()),
  /** Set when the chosen basemap could not render as itself, and why. */
  basemapFallback: '',
  /** Which of the sky panels — twilight, moon, milkyway, lines — is open. */
  skyPanel: readSkyPanel(),
  /** Active NWS warnings for the selected pin, or null while unasked. */
  storms: null,
  /** Layer ids that answer clicks, so a map click can tell "empty" from "a pin". */
  interactiveLayers: new Set(),
  /** Layer ids whose pointer handlers are on the map already - see bindFeatureInteractions. */
  boundLayers: new Set(),
  // Layers of numbered pin groups. A tap on one opens the group; nothing else
  // under the finger answers it.
  clusterLayers: new Set(),
  /** Set once the out-of-range glyph warning has been logged, to log it once. */
  warnedGlyphRange: false,
  /** Two-letter code for the state under the map centre, for route shields. */
  shieldState: '',
  /**
   * The state whose markers the shield layers are *currently drawing*.
   *
   * Deliberately not the same field as `shieldState`, which is only what the
   * geocoder last said. Knowing the state and having applied it are different
   * facts, and collapsing them into one is what made every marker generic: the
   * lookup answers in a couple of hundred milliseconds, the vector style takes
   * longer, so the first answer arrived before `road-shield` existed, was
   * recorded as done, and never retried.
   */
  shieldsDrawnFor: '',
  /** { key, position, directions } while sun/moon bearings are drawn, else null. */
  lightLines: null,
  /** The dropped-pin popup, so a second click replaces it rather than stacking. */
  dropPopup: null,
  /** [lon, lat] of a place being described that is not a saved pin. */
  scratchPoint: null,
  /** Its name, when it arrived from somebody else's link rather than a tap. */
  scratchName: '',
  // Where the last "what is here" tap landed, so the map keeps a mark on the
  // spot the card is talking about.
  probeMark: null,
};

const dom = {};
let toast = () => {};

/* ------------------------------------------------------------------ helpers */

const basemapById = (id) => BASEMAPS.find((b) => b.id === id) || BASEMAPS[0];

/** With a token configured the Mapbox style is the better default; without one it is not selectable. */
function defaultBasemapId() {
  if (!hasMapboxToken()) return DEFAULT_BASEMAP;
  return BASEMAPS.some((b) => b.id === DEFAULT_BASEMAP_WITH_TOKEN) ? DEFAULT_BASEMAP_WITH_TOKEN : DEFAULT_BASEMAP;
}

/**
 * Whether the style has settled: parsed, and every source and image loaded.
 *
 * Stronger than anything that adds to the style needs; that is
 * `styleParsed()`, below. This is for questions about what is drawn — the
 * inspectors, the shield state, whether a layer that should be there is.
 */
function styleReady() {
  try {
    return Boolean(state.map && state.map.isStyleLoaded && state.map.isStyleLoaded());
  } catch {
    return false;
  }
}

/**
 * Whether a layer can be added to the style yet.
 *
 * Deliberately weaker than `styleReady()`. That asks whether everything has
 * finished, including every source; this asks the only question `addLayer`
 * cares about, which is whether there is a parsed style to add to. Things that
 * need the data settled still use the stronger one.
 */
function styleUsable() {
  try {
    return Boolean(state.map?.getStyle?.()?.layers?.length);
  } catch {
    return false;
  }
}

/**
 * Whether the style will take a source or a layer yet.
 *
 * The gate for everything this file adds to the map. Both engines refuse
 * addSource and addLayer on one flag, the style's own `_loaded`, which goes
 * true as the style document is parsed — just before 'style.load' fires.
 * `isStyleLoaded()` waits for every source and image too, which on a first
 * load means every tile on screen, and with no signal means never.
 *
 * Gating on that was the third way the app layers went missing, and the one
 * the backstop in keepAppLayersAlive caught on every first load. Startup
 * waited for 'style.load', found the style not "ready", and deferred the
 * build; each retry asked the stronger question again and put itself back at
 * the end of the queue, behind the backstop's own listener. So the first
 * settled frame reached the backstop first, with no folder source on the map,
 * and it rebuilt everything. The same gate, asked from inside a 'style.load'
 * handler, is what once made a basemap switch drop every saved pin.
 *
 * Read off the engine where it says. One that does not carry the flag (the
 * smoke test's stub, or an engine that renames it) is answered by
 * `styleReady()`, which only ever says yes later, never wrongly.
 */
function styleParsed() {
  try {
    const parsed = state.map?.style?._loaded;
    if (typeof parsed === 'boolean') return parsed;
  } catch {
    // Fall through to the slower answer.
  }
  return styleReady();
}

/** Run now if the style will take changes, otherwise once it will. */
function whenStyleParsed(run) {
  if (styleParsed()) { run(); return; }
  const map = state.map;
  if (!map) return;

  // Not 'style.load'. Both engines fire 'styledata' just before it, from the
  // same call with the style already parsed, so that catches it; 'idle' is
  // there for a style that gets parsed with no styledata after the call that
  // asked.
  let done = false;
  const attempt = () => {
    if (done || !styleParsed()) return;
    done = true;
    map.off('styledata', attempt);
    map.off('idle', attempt);
    /*
     * After the event, not inside it.
     *
     * Mapbox GL fires 'styledata' from inside a frame: at the end of
     * Style.update, after every layer has been evaluated for the frame and
     * before symbols are placed. A layer added from a handler there has never
     * been evaluated, and placement reads its layout - which is the
     * "Cannot read properties of undefined (reading 'get')" from
     * continuePlacement that USGS Topo threw on every first load, when this
     * added the folder pins. A microtask runs once the frame has returned;
     * the next frame evaluates what it added.
     */
    queueMicrotask(run);
  };

  map.on('styledata', attempt);
  map.on('idle', attempt);
}

/** Basemaps needing a Mapbox token are hidden entirely when none is configured. */
/*
 * The basemaps this visitor is offered.
 *
 * Two filters, and they answer different questions. `requiresToken` is about
 * whether the map can render at all; `audience` is about whether it belongs in
 * the list. The second is presentation - the token ships in the page either
 * way and the tileset is one fetch away - so this keeps a map out of a menu
 * rather than out of reach, which is all it claims to do.
 */
/*
 * The gates, asked against the plan this reader actually holds.
 *
 * `can()` takes a tier and falls back to Free when nobody passes one, and
 * nowhere in this file passed one. While BILLING.live is false that is
 * invisible - can() answers true for everything before it ever looks at a
 * tier - so every gate in the app was resolving against Free and no test or
 * screen could tell, because the short circuit came first.
 *
 * The day the billing flag is turned on, that stops being invisible and
 * becomes the opposite of the feature: premium basemaps locked, offline
 * downloads locked, routing locked, for the paying account most of all. The
 * flag would have read as "subscribing takes things away".
 *
 * So every gate goes through these two. `tierFor` is the only thing that knows
 * how to turn a plan into permissions, and it reads the plan the server sent -
 * the browser is not trusted to decide, it is only trusted to draw.
 */
const planTier = () => tierFor(state.account);
const allowed = (feature) => can(feature, { tier: planTier() });
const lockedBecause = (feature) => gateReason(feature, { tier: planTier() });
/*
 * Which service answers a place lookup: Mapbox on Premium, OpenStreetMap on a
 * free account. Asked at the moment of each lookup, so signing in or
 * subscribing changes the next search without a reload.
 */
const lookup = () => lookupProvider({ premium: allowed('addressSearch') });

const availableBasemaps = () => BASEMAPS.filter((basemap) => {
  if (basemap.requiresToken && !hasMapboxToken()) return false;
  /*
   * A paid basemap is listed for everybody once there is a plan to sell.
   *
   * Which is the whole point of marking one: layerRow draws it disabled with
   * the reason underneath, and somebody deciding whether to pay has to be able
   * to see what for. Before that - today - the same three are metered maps
   * with nothing in front of them, so they stay on the editors' rule below and
   * the public list is unchanged.
   */
  if (basemap.premium && BILLING.live) return true;
  if (basemap.audience === 'editors') return mayEdit(state.account?.user);
  return true;
});

const sourceIdFor = (key) => `data-${key}`;
const layerIdsFor = (key) => [
  `${key}-fill`, `${key}-fill-line`, `${key}-line-casing`, `${key}-line`, `${key}-point-halo`, `${key}-point`,
  `${key}-point-icon`, `${key}-cluster`,
];
// An open file's waypoints, apart from its tracks and areas, so they can be grouped.
const pinSourceIdFor = (key) => `data-${key}-pins`;


/*
 * How big a pin is, at every zoom, wherever one is drawn.
 *
 * They were sized for finding a waypoint on a state-wide view and stayed that
 * size when you drove into the ground they mark - at street zoom a symbol was
 * sixteen pixels on a screen with room for forty, which is the moment the
 * symbol matters most. They now grow with the zoom, and the glyph keeps about
 * seven tenths of the disc so it never crowds its own ring.
 *
 * One definition, used by both the folder layers and an open file's, so the
 * two cannot drift apart.
 */
/*
 * Popups never take focus for themselves.
 *
 * The engine focuses the first focusable thing inside a popup when it opens,
 * for a keyboard reader's sake. On iOS a focused <select> opens its picker, so
 * tapping a saved pin threw up a full-screen wheel of folder names - the
 * "Move to..." list - over the map, with the popup behind it and nothing
 * touched. That is the whole bug: not the select, the focus.
 *
 * Nothing is lost by refusing it. A popup opens because somebody clicked or
 * tapped the map, and the focus was already where they put it.
 */
const POPUP_FOCUS = { focusAfterOpen: false };

/*
 * On a touch screen, a card stays until its own close control is pressed.
 *
 * The engine closes a popup on any tap on the map, and the map-tap handlers
 * open a new card in its place. With a mouse that is what clicking elsewhere
 * means. With a finger it is mostly an accident: a pan that starts as a tap,
 * a thumb resting near the edge of the card, and the card is gone or replaced
 * before it was read. So on a touch screen the card ignores the map, and the
 * map ignores taps while a card is open; the cross, or the card's Close, is
 * the way out.
 */
const touchScreen = () => globalThis.matchMedia?.('(pointer: coarse)').matches === true;

/*
 * On a phone a card is docked at the foot of the map.
 *
 * Reported from the 1.1 TestFlight build: the card rode along with the spot
 * it was about, so after a pan it was off the screen and the only way to close
 * it was to find it again. Docked, it slides up from the bottom and stays
 * there while the map moves underneath, until its own Close or cross. The
 * engine still places it on every frame; the stylesheet's `.card-docked`
 * rules outrank the engine's inline position, so nothing here has to fight
 * the engine's update loop.
 *
 * Computers and tablets keep the card beside its spot, where there is room.
 */
const CARD_DOCKED = 'card-docked';
/** What a docked card leaves clear above it: the stylesheet's 76px, the same number. */
const DOCKED_CARD_CLEAR = 76;

/** The options every map card is made with. */
function cardOptions(extra = {}) {
  const docked = sheetLayout();
  const className = [extra.className, docked ? CARD_DOCKED : ''].filter(Boolean).join(' ');
  return {
    ...POPUP_FOCUS, ...extra, ...(className ? { className } : {}),
    ...(touchScreen() ? { closeOnClick: false } : {}),
  };
}

/** Whether a card is docked at the foot of the map. */
const cardDocked = (popup) => Boolean(popup?.getElement?.()?.classList.contains(CARD_DOCKED));

/**
 * Once a docked card is open, slide the map if the card covers the spot it is
 * about, so the two can be seen together. A card beside its spot needs none.
 */
function settleCard(popup) {
  if (!cardDocked(popup)) return;
  requestAnimationFrame(() => keepCardInView(popup));
}

/**
 * A card that has grown, put back where all of it can be seen.
 *
 * The engine places a card when it opens and leaves it there. Editing a pin
 * makes its card taller, and the symbol list taller again, so on a phone the
 * top of it - the button that says what is chosen, the search box - ran up
 * under the header. Now the map slides until the card is whole: above the
 * sheet, inside the map. Where even that cannot fit it, the list of symbols
 * is the part that gets shorter and scrolls, never the buttons.
 */
function keepCardInView(popup) {
  const map = state.map;
  const card = popup?.getElement?.();
  if (!map?.panBy || !card?.isConnected) return;
  // A card opened as the map flies to its spot is measured where it lands.
  if (afterFlight(map, popup, () => keepCardInView(popup))) return;
  const area = map.getContainer().getBoundingClientRect();
  const sheet = map.getPadding?.()?.bottom || 0;
  const top = area.top + CARD_MARGIN;
  const bottom = area.bottom - sheet - CARD_MARGIN;

  const docked = cardDocked(popup);
  const rows = card.querySelector('.symbol-list:not([hidden]) .symbol-rows');
  if (rows) {
    rows.style.maxHeight = '';
    // A docked card's own height is already capped by the stylesheet, so its
    // content's full height is the one to measure, against that cap.
    const prefix = state.engine === 'mapbox' ? 'mapboxgl' : 'maplibregl';
    const content = card.querySelector(`.${prefix}-popup-content`);
    const height = docked && content ? content.scrollHeight : card.getBoundingClientRect().height;
    const room = docked ? area.height - sheet - DOCKED_CARD_CLEAR : bottom - top;
    const fit = listHeightToFit(height, rows.clientHeight, room);
    if (fit !== null) rows.style.maxHeight = `${fit}px`;
  }

  if (docked) {
    // The card cannot move; what can be kept in sight is the spot it is
    // about, above it and below the search bar.
    const lngLat = popup.getLngLat?.();
    if (!lngLat) return;
    const point = map.project(lngLat);
    const shift = shiftAboveCard(point.y, card.getBoundingClientRect().top - area.top, CARD_MARGIN + 56);
    if (Math.abs(shift) < 1) return;
    const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    map.panBy([0, shift], { duration: still ? 0 : 250 });
    return;
  }

  const shift = cardShift(card.getBoundingClientRect(), top, bottom);
  if (Math.abs(shift) < 1) return;
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  map.panBy([0, -shift], { duration: still ? 0 : 250 });
}

/**
 * Watches a card's body and keeps the card in view each time it changes size.
 * Stops when the card closes.
 */
function keepCardInViewAsItGrows(host, popup) {
  if (!host || typeof ResizeObserver !== 'function' || host.dataset.keptInView) return;
  host.dataset.keptInView = 'true';
  let frame = 0;
  const watcher = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => keepCardInView(popup));
  });
  watcher.observe(host);
  popup.once?.('close', () => { cancelAnimationFrame(frame); watcher.disconnect(); });
}

/** Whether a card is open that a tap on the map should leave alone. */
function cardHeld() {
  // Moving a pin, a tap on the map says where it goes, and nothing else.
  if (state.movingPin) return true;
  if (!touchScreen()) return false;
  // Either engine's class: the card is whichever drew it.
  return Boolean(document.querySelector(['maplibregl', 'mapboxgl'].map((prefix) => `.${prefix}-popup`).join(', ')));
}

/** What a link with no wording of its own is called. */
const DEFAULT_LINK_LABEL = 'More info';

/**
 * A note, with any web address in it turned into something you can tap.
 *
 * Built out of text nodes and anchors rather than by writing HTML, so a note
 * containing "<" or a stray tag is shown as what was typed. That is the whole
 * reason this is not a string of markup: the text is the user's, and some of
 * it came out of a file somebody else wrote.
 */
function linkedText(text, className) {
  const node = el('p', { class: className });
  const value = String(text || '');
  let at = 0;
  for (const span of findLinkSpans(value)) {
    if (span.at < at) continue;
    if (span.at > at) node.append(value.slice(at, span.at));
    // Shown as it was written. A bare "www.nps.gov" gets a scheme to be
    // followed, and does not get one to be read.
    node.append(el('a', {
      href: span.href, target: '_blank', rel: 'noopener noreferrer', text: span.text,
    }));
    at = span.at + span.text.length;
  }
  node.append(value.slice(at));
  return node;
}

/**
 * The link a pin carries, as a button, or null.
 *
 * A pin may name its link - GPX carries the wording in <link><text>, and the
 * editor lets anyone write their own - and falls back to the app's word when
 * it does not.
 */
function pinLinkButton(props, { className = 'button button-ghost button-small' } = {}) {
  if (!props?.link) return null;
  return el('a', {
    class: className,
    href: props.link,
    target: '_blank',
    rel: 'noopener noreferrer',
    text: props.linkLabel || DEFAULT_LINK_LABEL,
    title: props.link,
  });
}

/*
 * Pins grow as you zoom in, from a size that reads at the regional view.
 *
 * At zoom 8 to 10, where the map opens over a state or two, a pin was a disc
 * 13 to 17 pixels across and its symbol too small to tell from the next. They
 * start at 18 and 22 now and reach the same size as before at street zoom.
 * The symbol is always the same share of its disc.
 */
const PIN_DISC_RADIUS = ['interpolate', ['linear'], ['zoom'], 8, 9, 10, 11, 14, 14, 17, 17];
const PIN_HALO_RADIUS = ['interpolate', ['linear'], ['zoom'], 8, 11, 10, 13, 14, 16, 17, 19];
const PIN_ICON_SIZE = ['interpolate', ['linear'], ['zoom'], 8, 0.57, 10, 0.70, 14, 0.89, 17, 1.08];

const FOLDER_LAYERS = [
  'folders-line-casing', 'folders-line', 'folders-point-halo', 'folders-point', 'folders-point-icon',
  'folders-cluster',
];


function nextColor() {
  const color = TRACK_COLORS[state.colorCursor % TRACK_COLORS.length];
  state.colorCursor++;
  return color;
}

function uniqueKey(base) {
  const slug = String(base).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'map';
  let key = slug;
  let n = 2;
  while (state.documents.has(key)) key = `${slug}-${n++}`;
  return key;
}

/* ------------------------------------------------------------------ boot */

async function main() {
  // First, before anything can be tapped: a page zoomed in by accident here
  // cannot be zoomed back out. See lib/page-zoom.js.
  holdPageScale(document);
  cacheDom();
  document.title = SITE.name;
  applyBranding();
  toast = createToaster(dom.toasts);
  // No toggle in this header any more - the choice lives in the settings menu
  // with the other three - but the stored choice still has to reach the page.
  applyStoredTheme();
  state.folders = new FolderStore();
  /*
   * Before anything reads the collection, and before sync is wired up.
   *
   * Folders live in IndexedDB now, which cannot be read synchronously, so the
   * constructor brings up whatever localStorage still holds and this replaces
   * it with the real thing. Awaited rather than left to settle later, because
   * a sign-in that ran against a half-loaded collection would push an empty
   * one over the top of a full one.
   */
  await state.folders.hydrate();
  state.offline = new OfflineStore();
  state.offline.addEventListener('change', () => {
    renderOfflineTab();
    refreshRegionData();
    // The list under Folders says the same about each region, so it follows.
    renderSavedOffline();
  });
  state.account = new Account(state.folders);
  accountPanel = createAccountPanel({
    container: dom.account,
    account: state.account,
    // The map is the page that has folders, so it is the page that offers to
    // sync them.
    folders: state.folders,
    toast,
    // Same gear, same rule: the profile and the password are on account.html.
    compact: true,
  });
  state.account.addEventListener('change', () => {
    renderAccount();
    syncMapWithAccount();
    // A sign-in, a plan arriving or a sync finishing can each leave photos
    // to upload; the check is cheap when there are none.
    scheduleSyncPhotos();
    /*
     * The plan is drawn by the settings menu, not by renderAccount, so it has
     * to be told too.
     *
     * Without this the menu painted whatever the plan was when it opened and
     * never again. my_plan() answers a moment after load, so opening the gear
     * in that moment showed Free and went on showing it - to somebody who
     * subscribes - until the page was reloaded. Reported as the map taking a
     * long time to load the plan and needing a refresh, which is exactly what
     * it looked like. Every other page has done this since the gear shipped;
     * only the map was missing it.
     */
    settingsMenu?.paint();
    /*
     * The basemap list depends on who is signed in, so it has to be rebuilt
     * when that changes - otherwise an editor signs in and the maps gated to
     * them appear only after a reload, which reads as the gate not working.
     */
    renderLayersTab();

    /*
     * Every emailed link lands here, and this is where nothing was listening.
     *
     * The homepage forwards any address carrying an auth fragment straight to
     * map.html - see the redirect at the top of index.html - so a reset link
     * asked for on the landing page is followed, exchanged for a recovery
     * session, and finishes on the map. Supabase fires PASSWORD_RECOVERY, the
     * panel is ready to draw the new-password form, and the gear is shut: the
     * map simply appears with somebody signed in and no sign of why they came.
     * Reported exactly that way, and the auth log agreed - a 303 and a login,
     * a link that worked perfectly, and a page that said nothing about it.
     *
     * The other pages have done this since the reset route shipped. Only the
     * map, which is where the links actually arrive, did not.
     */
    if (state.account.recovering) settingsMenu?.setOpen(true);

    /*
     * And the same for a link that did not work, which is the other half.
     *
     * Opened once and the message said out loud, because the explanation
     * renders inside a panel somebody has no reason to open. Cleared
     * immediately so a later redraw does not repeat it.
     */
    if (state.account.linkFailed) {
      state.account.linkFailed = false;
      settingsMenu?.setOpen(true);
      if (state.account.message) toast(state.account.message, { tone: 'error' });
    }
  });

  state.folders.onChange((_store, changed) => {
    // Push the folders that changed straight away; a full sync still runs on
    // sign-in and catches anything a failed push missed. A bulk edit names
    // several at once, which is why this takes a list as readily as an id.
    if (!changed || !state.account?.user) return;
    for (const folderId of [].concat(changed)) {
      const folder = state.folders.get(folderId);
      // Hiding somebody else's folder is a view preference on this device
      // rather than an edit to their data, and on a folder shared only to look
      // at, the policy would refuse the write anyway. A folder shared for
      // editing is a different thing and travels like your own.
      if (folder && canEdit(folder)) state.account.pushFolder(folder);
    }
  });
  state.folders.onChange(() => {
    renderFoldersTab();
    renderWaypointsTab();
    renderTableEditor();
    renderDropTarget();
    refreshFolderData();
    refreshShownPin();
    if (state.folders.lastError) toast(state.folders.lastError, { tone: 'error', timeout: 10000 });
  });
  // A vault write finishes after the change that caused it, so a failure has
  // to announce itself rather than wait for the next render to notice.
  state.folders.onError((message) => toast(message, { tone: 'error', timeout: 10000 }));
  // On a phone the panel covers the map, so the map is what you should land on.
  // Desktop has room for both, so it stays open there.
  /*
   * Closed until asked for, and opening lands on Layers.
   *
   * It used to open on every wide screen and show Folders, so the first thing
   * anybody saw was an empty list of their own files rather than the map they
   * came for - and the map was narrower for it. The panel is a tool you reach
   * for; the map is the thing.
   */
  selectTab('layers');
  setPanelOpen(false);

  wirePanel();
  wireFolders();
  wireDropzone();
  renderStorageNote();

  /*
   * The URL is read before the engine is loaded, because the basemap decides
   * which engine to load.
   *
   * Protomaps and Mapbox cannot be drawn by the same library — one needs
   * MapLibre's `addProtocol` to read a `.pmtiles` archive, the other is
   * Mapbox's data and reserved to Mapbox's renderer — so "which engine" is
   * downstream of "which map", and asking in the other order picks the engine
   * before there is anything to pick it for.
   *
   * Hoisting this call to the top of main() to overlap the library's download
   * with the panel wiring was tried and measured at no difference: main() does
   * not run at all until the whole module graph has been fetched and
   * evaluated, and the wiring it would have overlapped with is microseconds.
   * The load-time win is in the preload links in map.html, not here.
   */
  const initial = readURL();
  /*
   * A shared view with the message that came with it stuck on the end, put
   * right before the map reads it - which it does once, as it is built, and
   * an unreadable one sends it to the default view. See cleanViewHash.
   */
  const cleanHash = cleanViewHash(location.hash);
  if (cleanHash !== location.hash) {
    history.replaceState(null, '', `${location.pathname}${location.search}${cleanHash}`);
  }
  /*
   * Read before the map exists, which is the whole reason it is a separate
   * line. `hash: 'view'` below means the map writes the camera into the hash
   * as it moves - including the move centreOnYou() makes - so asking after
   * the map is up always answers "yes, there is a view", and the check turns
   * itself off.
   */
  const arrivedWithAView = linkCarriesView(location.hash);
  /*
   * Where it was left, for a device set to open on the map, when nothing in
   * the address says where to go - see lib/start-page.js. Built there rather
   * than moved there, so the first tiles asked for are the right ones.
   */
  const resume = arrivedWithAView || initial.pin || initial.slugs.length || initial.link
    ? null : resumeCamera(deviceStorage());
  // This visit has begun, so the home page is reached from here, not launched.
  try { sessionStore()?.setItem(LAUNCH_KEY, '1'); } catch { /* storage refused */ }
  // The map you were last on, unless a link names one - see lib/map-memory.js.
  const memory = parseMapMemory(readSetting(MAP_MEMORY_KEY, ''));
  state.mapFromLink = Boolean(initial.basemap || initial.overlays);
  state.basemapId = startingBasemap({
    link: initial.basemap, memory, fallback: defaultBasemapId(), usable: usableBasemap,
  });

  const { gl, engine } = await loadEngine(basemapById(state.basemapId));
  state.gl = gl;
  state.engine = engine;
  if (initial.overlays) {
    for (const [id, entry] of state.overlays) entry.visible = initial.overlays.includes(id);
  } else if (memory) {
    for (const [id, entry] of state.overlays) entry.visible = memory.overlays.includes(id);
  }
  // What it opened on, which is not a choice until something changes it.
  state.mapAtStart = mapOnScreen();
  if (initial.units) state.units = initial.units;

  const basemap = basemapById(state.basemapId);
  const initialStyle = styleFor(basemap, activeOverlays());
  state.basemapFallback = initialStyle.fallback || '';
  state.map = new gl.Map({
    container: 'map',
    style: initialStyle.style,
    center: resume?.center || DEFAULT_VIEW.center,
    zoom: resume?.zoom ?? DEFAULT_VIEW.zoom,
    bearing: resume?.bearing || 0,
    pitch: resume?.pitch || 0,
    hash: 'view',
    attributionControl: { compact: true },
    maxPitch: 75,
    /*
     * Needed to read the map back out as an image.
     *
     * WebGL is allowed to throw away the drawing buffer after each frame, and
     * by default it does — which makes `toDataURL` return a blank rectangle
     * rather than failing, so a snapshot feature built without this looks like
     * it works and saves nothing.
     *
     * It costs a little memory and, on some mobile GPUs, a little speed. Worth
     * it: a saved picture of the map is the one form of offline that needs no
     * tiles, no token and no network at all.
     */
    preserveDrawingBuffer: true,
  });
  // The account may have been known before there was a map to switch.
  state.map.once('load', () => syncMapWithAccount());
  // Kept only while this device opens on the map; a no-op otherwise.
  state.map.on('moveend', () => keepCamera(deviceStorage(), cameraNow()));

  /*
   * The image healer, wired before anything is awaited.
   *
   * It used to be set up with the other listeners, a hundred and sixty lines
   * and one `await waitForStyle()` further down. GL does not wait for that:
   * the style loads, the workers start laying tiles out, and they ask for
   * every icon those tiles name - which is the whole shield set, before the
   * registrar has drawn one and with nobody listening for the event that says
   * so. Reported from Indiana as `Image "abmap-shield-circle-3" could not be
   * loaded`, on a road whose marker is drawn rather than fetched and should
   * never have been missing at all.
   *
   * Listening from the same tick the map exists closes that window. The
   * handler already guards on `hasImage` and catches a throw from a style that
   * is not up, so being early costs it nothing.
   */
  healMissingImages();

  /*
   * Ours first, so the tool you use constantly is not under the ones you do not.
   *
   * A real control rather than a floating div, so it stacks with the engine's
   * own group instead of having to be positioned against it - and so it moves
   * with them if the corner ever changes. Added before the engine's, because
   * order in the corner is order on screen: identify is the thing you press on
   * every road you think about driving, and it was sitting at the bottom of a
   * column of eight under zoom buttons that a touch screen makes redundant.
   */
  state.map.addControl({
    onAdd: () => {
      /*
       * The engine's own class names, not Mapbox's under every engine.
       *
       * This said `mapboxgl-ctrl mapboxgl-ctrl-group` always. Under Mapbox that
       * is correct and under MapLibre it names nothing: MapLibre's stylesheet
       * styles `.maplibregl-ctrl`, and a control group carrying neither sits
       * behind the canvas, which then swallows every click. All three buttons -
       * identify, drop a pin, take a picture - were dead on the default
       * basemap, and looked exactly like buttons, which is how it went
       * unreported for so long.
       *
       * Another Mapbox-era decision carried across the schema seam. Taken from
       * the engine that actually loaded rather than assumed.
       */
      const prefix = state.engine === 'mapbox' ? 'mapboxgl' : 'maplibregl';
      const group = el('div', { class: `${prefix}-ctrl ${prefix}-ctrl-group map-tools` });

      /*
       * Inspecting first, and on by default.
       *
       * Asking what a line is turns out to be the thing you do over and over —
       * every road you consider driving — while dropping a pin is deliberate
       * and occasional. So the tap does the frequent thing, the button stays
       * lit to say so, and the pin has its own control below.
       */
      const probe = el('button', {
        class: 'map-tool is-on', type: 'button',
        title: 'Tap the map to see what is there',
        'aria-label': 'Tap the map to see what is there',
        'aria-pressed': 'true',
        html: icons.search,
      });
      probe.addEventListener('click', () => armProbe(probe));
      group.append(probe);
      state.probeButton = probe;

      // Drops the pin at the middle of the screen rather than where a finger
      // landed. On a phone that is the useful half: you can pan the map under
      // the crosshair far more precisely than you can tap a spot.
      group.append(el('button', {
        class: 'map-tool', type: 'button',
        title: 'Drop a pin at the center of the map',
        'aria-label': 'Drop a pin at the center of the map',
        html: icons.pin,
        onclick: () => {
          const centre = state.map.getCenter();
          showDropPin([centre.lng, centre.lat]);
        },
      }));

      /*
       * No camera here. It lived on the map for a while on the reasoning that
       * a picture is the one export needing no account, no network and no
       * tiles - true, and still not a reason to spend a slot in the corner
       * twice. Download > Save as a picture is the same call, one tap further
       * in, next to the other exports where someone looking for it will look.
       */

      return group;
    },
    onRemove: () => {},
  }, 'top-right');
  state.map.addControl(new gl.NavigationControl({ visualizePitch: true }), 'top-right');
  state.scaleControl = new gl.ScaleControl({ unit: state.units === 'metric' ? 'metric' : 'imperial' });
  state.map.addControl(state.scaleControl, 'bottom-left');
  state.map.addControl(new gl.GeolocateControl({
    positionOptions: { enableHighAccuracy: true },
    trackUserLocation: true,
    showUserHeading: true,
  }), 'top-right');
  /*
   * No fullscreen control.
   *
   * It was one more button in a corner that already holds zoom, compass,
   * geolocate and this app's own three, and what it does is the one thing
   * every browser and every phone already has its own way of doing. Wrapped
   * as an app there is no chrome for it to hide, so it does nothing at all.
   */


  state.map.on('sourcedata', (event) => {
    if (event.sourceId && event.isSourceLoaded) noteLayerHealth(event.sourceId, true);
  });

  state.map.on('error', (event) => {
    if (event?.sourceId) noteLayerHealth(event.sourceId, false);
    const message = event?.error?.message || '';
    // Individual tile 404s are noisy and self-correcting; everything else is
    // worth seeing, because a style-level failure is otherwise silent.
    if (/Failed to fetch|NetworkError|AbortError/i.test(message)) return;

    // "glyphs > 65535 not supported" means a label contains a character outside
    // the Basic Multilingual Plane, which the glyph pipeline cannot fetch. It
    // fires once per affected tile, it is not caused by anything the reader did
    // or can fix, and the only consequence is that one label does not draw. It
    // belongs in the console, not over the map.
    if (/glyphs > \d+ not supported/i.test(message)) {
      if (!state.warnedGlyphRange) {
        state.warnedGlyphRange = true;
        console.warn('[map] a label uses characters outside the fetchable glyph range; that label will not draw.');
      }
      return;
    }
    console.error('[map]', message || event);
    if (/401|403|unauthorized|forbidden|not authorized/i.test(message)) {
      toast(
        'Mapbox refused the request — the token is missing, expired, or restricted to other '
        + 'web addresses. Check the URL restrictions on the token in your Mapbox account.',
        { tone: 'error', timeout: 16000 },
      );
      return;
    }
    if (/style|glyph|sprite|token|access/i.test(message)) {
      toast(`Map style problem: ${message}`, { tone: 'error', timeout: 12000 });
    }
  });

  const started = await waitForStyle();
  if (!started) {
    // The panel, catalogue and folders are all still usable without a rendered
    // map, so carry on rather than leaving a half-initialised page.
    toast('The basemap did not load. Try another basemap under Layers.', { tone: 'error', timeout: 14000 });
  }

  // A Mapbox vector style starts without our overlays; the raster path bakes
  // them into the initial style. The exception is a queried overlay, which
  // cannot be baked into either — it has no tiles, only an answer that depends
  // on the view — so it is added here on both paths.
  //
  // Before the app's own layers, as setBasemap does it. An overlay asks to go
  // under the first data layer, and firstDataLayerId() has no answer until the
  // style settles, which it has not yet - so it goes on top of whatever is
  // there, and this order is what keeps saved pins, tracks and storm outlines
  // above it. It used to come last and still land underneath, but only
  // because the app layers were always late.
  for (const overlay of activeOverlays()) {
    if (initialStyle.vector || overlay.query) addOverlayLayer(overlay);
  }
  addAppLayers();
  addFolderLayers();
  refreshFolderData();
  refreshRegionData();
  refreshLightLines();
  refreshStormData();
  wireMapClicks();
  exposeMap();
  exposeRoadInspector();
  exposeShieldInspector();
  exposeOverlayInspector();
  exposeWaypointInspector();
  keepMapSized();
  keepAppLayersAlive();
  trackShieldState();
  trackQueryOverlays();
  trackReadings();
  trackSkyScale();
  trackNearestWaypoints();
  renderBuildStamp();
  checkForNewerBuild();
  // And again on coming back to an app left open, which can be days later.
  registerServiceWorker({ onUpdate: offerNewerBuild })
    .then((registration) => watchForUpdates({ registration, check: checkForNewerBuild }));
  renderLayersTab();
  renderOfflineTab();
  renderFoldersTab();
  renderWaypointsTab();
  renderDropTarget();
  renderAccount();
  state.account.init()
    // After init rather than beside it: a return from Stripe has to ask the
    // server what this account now holds, and there is nobody to ask about
    // until the session has been restored.
    .then(() => settleCheckoutReturn({ account: state.account, toast }))
    .catch((error) => console.warn('[account]', error.message));
  // Photos whose pin was deleted linger in IndexedDB; clear them once per load
  // rather than at deletion time, where a shared photo could be lost.
  /*
   * Not when there are no folders at all.
   *
   * The sweep deletes every photo no pin points at, which is right after a pin
   * is deleted and catastrophic when the collection is empty: photographs are
   * never uploaded, so this device holds the only copy, and "nothing
   * references them" is exactly what an empty collection says about all of
   * them. Empty happens for reasons that are not deletion - signing out now
   * clears the folders, and a browser that refuses storage hydrates to
   * nothing - and neither is an instruction to destroy somebody's pictures.
   */
  if (state.folders.list().length) {
    pruneUnreferenced(state.folders.referencedPhotoIds()).catch(() => {});
  }

  // The catalogue is optional: the viewer still works as a drop-and-view tool.
  try {
    state.catalog = await loadCatalog();
  } catch (error) {
    console.warn('[catalog]', error.message);
  }
  renderMapsTab();

  if (initial.slugs.length) {
    await Promise.all(initial.slugs.map((slug) => loadFromCatalog(slug, { fit: false })));
    fitAll();
  } else {
    setStatus(false);
  }

  /*
   * A pin somebody sent, opened on arrival.
   *
   * After the catalogue, deliberately: fitAll() moves the camera to whatever
   * files were on the link, and doing this first would show the pin and then
   * pan away from it.
   *
   * On the map, as the card a dropped pin gets, named, with Save on it. It
   * used to open the Details tab and nothing else - which on a phone is a
   * closed panel, so the person sent a pin saw a map with no pin on it. The
   * Details tab still has it, and opens by itself only where there is room
   * beside the map.
   *
   * The link's view puts the camera over the point. One that lost its view on
   * the way - or whose view does not include the pin - is put there anyway.
   */
  if (initial.pin) {
    const { lon, lat, name } = initial.pin;
    const bounds = state.map.getBounds();
    const inView = lon >= bounds.getWest() && lon <= bounds.getEast()
      && lat >= bounds.getSouth() && lat <= bounds.getNorth();
    if (!arrivedWithAView || !inView) {
      state.map.jumpTo({ center: [lon, lat], zoom: Math.max(state.map.getZoom(), 14) });
    }
    showPointDetails([lon, lat], name, { open: !isNarrow() });
    showDropPin([lon, lat], { name });
    /*
     * On a phone the card hangs below the pin and is taller than half the
     * screen, so with the pin in the middle its Save buttons were off the
     * bottom. The pin goes a quarter of the way down instead.
     */
    if (isNarrow()) {
      const height = document.getElementById('map')?.clientHeight || 0;
      if (height) state.map.easeTo({ center: [lon, lat], offset: [0, -Math.round(height * 0.25)], duration: 0 });
    }
  }

  /*
   * Last, because everything above this line is a place somebody asked for and
   * this is only where you happen to be standing.
   */
  // A map file another app opened Halfstop with - Android's "Open with" -
  // read before deciding where the map goes, because the file decides that.
  const handed = takeOpenedFile(sessionStore());

  if (!arrivedWithAView && !initial.pin && !initial.slugs.length && !handed && !initial.link && !resume) centreOnYou();

  renderDetailsTab();
  if (handed) openHandedFile(handed);
  if (initial.link) openSentFolder(initial.link);
}

/**
 * Open a folder somebody sent as a link: map.html?f=<id>.
 *
 * Read from the server - open_folder_link() needs no account - and then
 * opened as a GeoJSON file would be, through handleFiles, so it lands on the
 * map and asks which folder to go into, the same as any import. The id comes
 * off the address once it is read: a reload should not offer the same folder
 * a second time.
 */
async function openSentFolder(id) {
  setStatus(true, 'Opening the folder you were sent\u2026');
  const result = state.account
    ? await state.account.openFolderLink(id)
    : { ok: false, reason: 'Folder links are not available here.' };
  setStatus(false);
  writeURL();
  if (!result.ok) {
    toast(result.reason, { tone: 'error', timeout: 10000 });
    return;
  }
  const name = String(result.name || 'Shared places').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Shared places';
  const file = new File([JSON.stringify(result.geojson)], `${name}.geojson`, { type: 'application/geo+json' });
  await handleFiles([file], { arrived: `Opened \u201c${name}\u201d, sent to you as a link.` });
}

/**
 * Open a file another app handed to this one, the way a dropped file opens.
 *
 * Read by lib/opened-file.js, which works out what it is from its bytes, and
 * then given to handleFiles like anything chosen in the Folders tab - so it
 * is filed, or offered a folder to go into, exactly as an import is.
 */
async function openHandedFile(url) {
  try {
    const file = await readOpenedFile(url);
    await handleFiles([file]);
  } catch (error) {
    toast(error.message, { tone: 'error', timeout: 9000 });
  }
}

/**
 * Open the map where the reader is, on a visit that did not say where to open.
 *
 * Every other way in names a place: a shared view in the hash, a pin in the
 * query, a map file to fit to, or your own reload of a map you had already
 * moved - the hash carries the camera, so a second visit to the same tab
 * arrives with one. What is left is a first, cold open, where the alternative
 * is the default view over east Tennessee and a pinch across three states to
 * wherever the reader actually is.
 *
 * Three things it deliberately does not do:
 *
 *   It does not start tracking. GeolocateControl is on the map for that, a tap
 *   away, and it watches continuously - which is the right trade when asked
 *   for and the wrong one to sign a reader up for on a device they may be
 *   navigating from all day with no charger.
 *
 *   It does not insist. A fix can take ten seconds, by which time the reader
 *   may have started panning somewhere else, and a camera that jumps out from
 *   under a moving hand is worse than one that never moved. The first
 *   user-driven move cancels it.
 *
 *   It does not jump further than the fix can support. An IP-derived fix is
 *   accurate to tens of kilometres and drawing it at street zoom states a
 *   confidence nothing here has; zoomForAccuracy sizes the move to the
 *   accuracy that came back with it.
 */
/** Where the map is looking, as lib/start-page.js keeps it. */
function cameraNow() {
  if (!state.map) return null;
  return {
    center: state.map.getCenter(),
    zoom: state.map.getZoom(),
    bearing: state.map.getBearing?.() || 0,
    pitch: state.map.getPitch?.() || 0,
  };
}

function centreOnYou() {
  if (!navigator.geolocation || !state.map) return;

  let handedOver = false;
  /* A programmatic move carries no originalEvent; a drag, a pinch or a scroll
     does. Only the second means somebody is using the map. */
  const theyMoved = (event) => { if (event.originalEvent) handedOver = true; };
  state.map.on('movestart', theyMoved);
  const done = () => state.map.off('movestart', theyMoved);

  navigator.geolocation.getCurrentPosition(
    (fix) => {
      done();
      if (handedOver) return;
      const { longitude, latitude, accuracy } = fix.coords || {};
      if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return;

      const canvas = state.map.getCanvas();
      const viewport = Math.min(canvas?.clientWidth || 0, canvas?.clientHeight || 0) || 640;
      /*
       * A jump rather than a flight. The map is one frame old and showing a
       * default nobody chose; animating away from it spends two seconds
       * telling the reader about a view that was never the answer.
       */
      state.map.jumpTo({
        center: [longitude, latitude],
        zoom: zoomForAccuracy(accuracy, latitude, viewport),
      });
    },
    /*
     * Silent on refusal, and that is the point. Declining to share a location
     * is an answer, and a map sitting where it already was is what that answer
     * looks like; a toast explaining the consequence of a choice just made
     * would be nagging.
     */
    done,
    /*
     * Coarse and quick. This is choosing which part of the country to draw,
     * not marking a spot - high accuracy costs a GPS fix and the seconds it
     * takes, for a zoom that is capped before either would matter. A fix from
     * the last five minutes is the same fix.
     */
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
  );
}

/**
 * Resolve once the map has loaded, or false if it never does.
 *
 * Awaiting 'load' unconditionally means a style that fails to load hangs the
 * rest of startup forever — no catalogue, no layer list, no explanation.
 */
function waitForStyle(timeoutMs = 15000) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => {
      console.error(`[map] the style did not finish loading within ${timeoutMs}ms`);
      finish(false);
    }, timeoutMs);

    /*
     * The style, not the whole first picture.
     *
     * 'load' waits for every tile on screen to arrive or fail, and offline
     * - or with no service, where requests hang - the tiles that were never
     * downloaded do neither, so folders, pins and regions sat off the map
     * for the whole fifteen seconds. Anything this file adds needs only the
     * style, which 'style.load' says is ready. Whichever comes first.
     */
    // `style._loaded` is the flag 'style.load' is fired on, for a style that
    // finished before anybody was listening; isStyleLoaded() also waits on tiles.
    if (state.map.style?._loaded === true
      || (state.map.isStyleLoaded && state.map.isStyleLoaded())
      || (state.map.loaded && state.map.loaded())) {
      finish(true);
      return;
    }
    state.map.once('style.load', () => finish(true));
    state.map.once('load', () => finish(true));
  });
}

/** Push the configured site identity into the shared page chrome. */
function applyBranding() {
  // Both copies, from the one source. The panel carries the name on screens too
  // narrow for the header to hold it, and a rename that reached only one of
  // them would leave the old name showing on exactly the devices where it is
  // the only place the name appears at all.
  for (const id of ['brand-name', 'panel-brand-name']) {
    const node = document.getElementById(id);
    if (node) node.textContent = SITE.name;
  }
  // A phone held upright shows neither copy: the header has the mark alone
  // and the sheet has no room for a line that only names the app. The link
  // still says what it is to anybody hearing the page rather than seeing it.
  document.querySelector('.site-header .brand')?.setAttribute('aria-label', SITE.name);
  /*
   * The parent line goes away entirely when there is no parent to name.
   *
   * Writing only when there is a name would leave the markup's fallback on
   * screen - which is how a rename ships with the old name still showing under
   * the new one.
   */
  const parent = document.getElementById('brand-parent');
  if (parent) {
    parent.textContent = SITE.parent?.name || '';
    parent.hidden = !SITE.parent?.name;
  }
}

function cacheDom() {
  dom.app = document.querySelector('.app');
  dom.panel = document.getElementById('panel');
  dom.tabs = [...document.querySelectorAll('.panel-tab')];
  dom.tabPanels = {
    layers: document.getElementById('tab-layers'),
    waypoints: document.getElementById('tab-waypoints'),
    folders: document.getElementById('tab-folders'),
    details: document.getElementById('tab-details'),
  };
  dom.basemapList = document.getElementById('basemap-list');
  dom.overlayList = document.getElementById('overlay-list');
  dom.catalogList = document.getElementById('catalog-list');
  dom.waypointList = document.getElementById('waypoint-list');
  dom.openTable = document.getElementById('open-table');
  dom.tableEditor = document.getElementById('table-editor');
  dom.waypointSearch = document.getElementById('waypoint-search');
  dom.waypointFolder = document.getElementById('waypoint-folder');
  dom.waypointSort = document.getElementById('waypoint-sort');
  dom.waypointCount = document.getElementById('waypoint-count');
  dom.loadedList = document.getElementById('loaded-list');
  dom.loadedCount = document.getElementById('loaded-count');
  dom.details = document.getElementById('details-body');
  dom.dropzone = document.getElementById('dropzone');
  dom.fileInput = document.getElementById('file-input');
  dom.toasts = document.getElementById('toasts');
  dom.status = document.getElementById('map-status');
  dom.statusText = document.getElementById('map-status-text');
  dom.folderList = document.getElementById('folder-list');
  dom.offlineSaved = document.getElementById('offline-saved');
  dom.offlineSavedCount = document.getElementById('offline-saved-count');
  dom.folderTotals = document.getElementById('folder-totals');
  dom.newFolder = document.getElementById('new-folder');
  dom.newTrip = document.getElementById('new-trip');
  dom.importIntoFolder = document.getElementById('import-into-folder');
  dom.railActions = document.getElementById('rail-actions');
  dom.dropTarget = document.getElementById('drop-target');
  dom.importAsk = document.getElementById('import-ask');
  /*
   * Built here rather than written in the header, because it is no longer in
   * the header. The settings menu adopts it on every paint; renderAccount()
   * goes on writing into this one element wherever it has been put.
   */
  dom.account = el('div', { id: 'account-panel', role: 'group', 'aria-label': 'Account' });
  dom.foldersHome = document.getElementById('folders-home');
  dom.importPage = document.getElementById('import-page');
  dom.importBack = document.getElementById('import-back');
  dom.importTitle = document.getElementById('import-title');
  dom.loadedBlock = document.getElementById('loaded-block');
  dom.openFilesLink = document.getElementById('open-files-link');
  dom.offline = document.getElementById('offline-panel');
  dom.offlineCount = document.getElementById('offline-count');
  dom.buildStamp = document.getElementById('build-stamp');
  // The line and, when there is one, the offer of a newer build under it.
  // Kept out of the page and moved into the settings menu each time it is
  // drawn (see wireSettingsMenu's footer).
  dom.buildInfo = dom.buildStamp ? el('div', { class: 'build-info' }, [dom.buildStamp]) : null;
  dom.placeSearch = document.getElementById('place-search');
  dom.placeResults = document.getElementById('place-results');
}

/* ------------------------------------------------------------------ URL state */

function readURL() {
  const params = new URLSearchParams(location.search);
  return {
    slugs: (params.get('m') || '').split(',').map((s) => s.trim()).filter(Boolean),
    basemap: params.get('b'),
    overlays: params.has('o') ? (params.get('o') || '').split(',').filter(Boolean) : null,
    units: params.get('u') === 'metric' ? 'metric' : params.get('u') === 'imperial' ? 'imperial' : null,
    /*
     * A pin somebody sent. Read here rather than trusted: this is the one
     * value on this list that arrives from another person's device, and a
     * coordinate off the globe would move the map somewhere it cannot draw.
     */
    pin: readSharedPin(params),
    // A folder somebody sent as a link: see lib/folder-link.js.
    link: readLinkId(params),
  };
}

/** Keep the address bar shareable without adding history entries on every toggle. */
function writeURL() {
  const params = new URLSearchParams();
  const slugs = [...state.documents.values()].map((d) => d.slug).filter(Boolean);
  if (slugs.length) params.set('m', slugs.join(','));
  if (state.basemapId !== defaultBasemapId()) params.set('b', state.basemapId);

  const visibleOverlays = [...state.overlays].filter(([, v]) => v.visible).map(([id]) => id);
  const defaultOverlays = OVERLAYS.filter((o) => o.enabled).map((o) => o.id);
  if (visibleOverlays.join(',') !== defaultOverlays.join(',')) params.set('o', visibleOverlays.join(','));
  if (state.units !== DEFAULT_UNITS) params.set('u', state.units);

  const query = params.toString();
  history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`);
  rememberMap();
}

/* ------------------------------------------------------------------ the last map */

/** A basemap this deployment can draw: one it lists, with the token it needs. */
function usableBasemap(id) {
  const basemap = BASEMAPS.find((entry) => entry.id === id);
  return Boolean(basemap) && (!basemap.requiresToken || hasMapboxToken());
}

/** The basemap and layers on screen now. */
function mapOnScreen() {
  return {
    basemap: state.basemapId,
    overlays: [...state.overlays].filter(([, entry]) => entry.visible).map(([id]) => id),
  };
}

let mapPush = 0;

/**
 * Keep the map on screen as the last map: on this device at once, and on the
 * account a moment later, so toggling five layers is one save rather than
 * five. Called wherever the address bar is rewritten, which is every change
 * of basemap or layer.
 */
function rememberMap() {
  if (state.map) keepMap(mapOnScreen());
}

function keepMap(map) {
  const kept = parseMapMemory(readSetting(MAP_MEMORY_KEY, ''));
  if (!worthKeeping({ now: map, saved: kept, atStart: state.mapAtStart, fromLink: state.mapFromLink })) return;
  const saved = { ...map, at: new Date().toISOString() };
  rememberSetting(MAP_MEMORY_KEY, JSON.stringify(saved));
  clearTimeout(mapPush);
  mapPush = setTimeout(() => state.account?.saveMapPrefs(saved), 2000);
}

/**
 * Bring this device and the account into line, once the account is known.
 *
 * Asked on every account change, and cheap when they agree. The account's map
 * is adopted when it is the newer of the two, which is what makes a choice
 * made on the laptop the one the phone opens on; this device's is sent up
 * when it is.
 */
function syncMapWithAccount() {
  const account = state.account;
  if (!account?.user || !state.map) return;
  const mine = parseMapMemory(readSetting(MAP_MEMORY_KEY, ''));
  const theirs = account.mapPrefs();
  const action = mapSync({ mine, theirs, fromLink: state.mapFromLink });
  if (action === 'push') account.saveMapPrefs(mine);
  if (action === 'adopt') adoptMap(theirs);
}

/** Switch to a saved map: its layers, then its basemap. */
function adoptMap(choice) {
  const drawable = usableBasemap(choice.basemap);
  /*
   * Kept first: a basemap from the other map library reloads the page, and
   * the reloaded page has to open on this map. At the account's own time, and
   * with this build's basemap when it cannot draw the account's - so the two
   * copies are one choice, and neither is sent back over the other.
   */
  rememberSetting(MAP_MEMORY_KEY, JSON.stringify(drawable ? choice : { ...choice, basemap: state.basemapId }));
  const wanted = new Set(choice.overlays);
  const basemap = drawable && choice.basemap !== state.basemapId ? choice.basemap : '';
  for (const [id, entry] of state.overlays) {
    const on = wanted.has(id);
    if (entry.visible === on) continue;
    entry.visible = on;
    // A basemap change re-adds the layers that are on; otherwise add or drop each here.
    if (basemap) continue;
    const overlay = OVERLAYS.find((candidate) => candidate.id === id);
    if (on && overlay) addOverlayLayer(overlay);
    if (!on) removeOverlayLayer(id);
  }
  if (basemap) {
    setBasemap(basemap);
    return;
  }
  renderLayersTab();
  writeURL();
}

/* ------------------------------------------------------------------ panel chrome */

/*
 * Android's back button puts away what is on top: the table, then the panel.
 *
 * With nothing open it does what it always did - back a page, or out of the
 * app from the first one. Listening at all takes that default away, which is
 * why both are done here. iOS has no back button and never sends the event.
 */
function wireBackButton() {
  const shell = appShell();
  const app = shell.platform === 'android' ? shell.plugin('App') : null;
  if (!app?.addListener) return;
  app.addListener('backButton', (event) => {
    if (stopPinMove()) return;
    if (state.table.open) { closeTableEditor(); return; }
    if (!dom.panel.hidden) { setPanelOpen(false); return; }
    if (event?.canGoBack) window.history.back();
    else app.exitApp?.();
  });
}

function wirePanel() {
  for (const tab of dom.tabs) {
    tab.addEventListener('click', () => selectTab(tab.dataset.tab));
  }
  wireRail();
  wireSheet();
  wireBackButton();
  document.getElementById('panel-toggle')?.addEventListener('click', () => {
    setPanelOpen(dom.panel.hidden);
  });
  document.getElementById('panel-close')?.addEventListener('click', () => setPanelOpen(false));

  // Escape closes the panel on phones, where it is a full-screen overlay.
  // The table sits over everything, so it gets first refusal on the key.
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (state.table.open) { closeTableEditor(); return; }
    if (!dom.panel.hidden && isNarrow()) setPanelOpen(false);
  });

  dom.openTable?.addEventListener('click', () => {
    if (!state.folders.totals().waypoints) {
      toast('No saved waypoints to edit yet.', { tone: 'info' });
      return;
    }
    openTableEditor();
  });
  wireSettingsMenu();
  /*
   * The floating Layers and Folders buttons are gone.
   *
   * They were a second way into two tabs that the panel's own tab strip
   * already offers, sitting in the corner of the map and taking a strip of it
   * for the privilege. One route to a thing is enough; the toggle opens the
   * panel and the tabs do the rest.
   */
  dom.waypointSearch?.addEventListener('input', (event) => {
    state.waypointQuery = event.target.value;
    state.waypointPage = 0;
    renderWaypointsTab();
  });
  dom.waypointFolder?.addEventListener('change', (event) => {
    state.waypointFolderFilter = event.target.value;
    state.waypointPage = 0;
    renderWaypointsTab();
  });
  if (dom.waypointSort) {
    state.waypointSort = readWaypointSort();
    dom.waypointSort.replaceChildren(...WAYPOINT_SORTS.map((sort) => el('option', {
      value: sort.id, text: sort.label, selected: sort.id === state.waypointSort,
    })));
    dom.waypointSort.addEventListener('change', (event) => {
      state.waypointSort = readSort(event.target.value);
      state.waypointPage = 0;
      keepWaypointSort(state.waypointSort);
      renderWaypointsTab();
    });
  }
  document.getElementById('share-button')?.addEventListener('click', shareView);
  wireOfflineMenu();
  wirePlaceSearch();
  // Photos taken with no signal go up when it comes back.
  window.addEventListener('online', () => scheduleSyncPhotos(3000));
}

/**
 * Type a place, go there.
 *
 * The map could already answer "what is this" for somewhere you had found; it
 * had no answer at all for "take me to Hazard" short of pinching across three
 * states. Forward geocoding, biased to where the map is looking, because "Elk
 * Creek" matches a dozen places out west and the one you mean is the one on
 * the screen.
 *
 * Requests are debounced and the previous one is aborted rather than left to
 * land later: typing "camp" fires four searches and the third answering after
 * the fourth would show results for a query nobody is looking at any more.
 */
function wirePlaceSearch() {
  const input = dom.placeSearch;
  const results = dom.placeResults;
  if (!input || !results) return;

  let timer = 0;
  let inFlight = null;

  const close = () => { results.hidden = true; results.replaceChildren(); };

  const note = (text) => {
    results.replaceChildren(el('p', { class: 'map-search-note', text }));
    results.hidden = false;
  };

  /*
   * Your own places first, and without waiting for anyone.
   *
   * A saved waypoint is the thing most often being looked for — you named it,
   * you know it is there — and it is in memory, so it can answer in the time
   * it takes to type. The geocoder's results land underneath a moment later.
   * Tracks and routes are searched too: a folder full of them is exactly where
   * "where was that forest road" gets answered.
   */
  const savedMatches = (query) => {
    const needle = query.toLowerCase();
    const found = [];

    for (const folder of state.folders.list()) {
      if (folder.name.toLowerCase().includes(needle)) {
        const centre = folderCentre(folder);
        if (centre) {
          found.push({
            kind: 'Folder',
            name: folder.name,
            context: `${folder.items.length} saved`,
            center: centre.center,
            bbox: centre.bbox,
          });
        }
      }

      for (const item of folder.items) {
        const properties = item.feature.properties || {};
        const haystack = `${properties.name || ''} ${properties.description || ''}`.toLowerCase();
        if (!haystack.includes(needle)) continue;
        const centre = featureCentre(item.feature);
        if (!centre) continue;
        found.push({
          kind: properties.kind === 'waypoint' ? 'Waypoint' : 'Track',
          name: properties.name || 'Unnamed',
          context: folder.name,
          center: centre.center,
          bbox: centre.bbox,
          saved: { folderId: folder.id, itemId: item.id },
        });
      }
    }

    // Ten of your own would fill the list and push the geocoder off it.
    return found.slice(0, 5);
  };

  /*
   * A coordinate, if that is what was typed.
   *
   * The other way people say where they mean. It comes off a GPS screen, out
   * of a message, over a radio, or out of this app's own details panel - which
   * prints all three of the formats parseCoordinate reads, so anything shown
   * there can be pasted back here.
   *
   * Offered rather than acted on: the row carries the coordinate written back
   * out in full, so an order this had to infer is visible before it is used
   * rather than after. It needs no network, which is the point on a road with
   * no signal, and the geocoder still runs underneath it because a coordinate
   * is worth naming when the name is available.
   */
  const coordinateMatches = (query) => {
    const point = parseCoordinate(query);
    if (!point) return [];
    return [{
      kind: 'Coordinate',
      name: formatDD([point.lon, point.lat]),
      // Two things worth saying, in the space of one line: the same point in
      // the notation on a paper map, and a warning when the order was a guess.
      context: point.swapped
        ? `Read longitude first · ${formatDMS([point.lon, point.lat])}`
        : formatDMS([point.lon, point.lat]),
      center: [point.lon, point.lat],
      bbox: null,
    }];
  };

  const run = async (query) => {
    inFlight?.abort();
    const controller = new AbortController();
    inFlight = controller;

    const centre = state.map?.getCenter?.();
    const near = centre ? [centre.lng, centre.lat] : null;
    const provider = lookup();
    /*
     * Premium asks both services at once. Mapbox answers towns, businesses
     * and addresses best, and first; OpenStreetMap knows the arches, springs
     * and trailheads a commercial geocoder often does not. The Mapbox list is
     * shown the moment it arrives, and OpenStreetMap's additions join it when
     * they do, rather than the fast answer waiting on the slow one.
     */
    const alongside = provider === 'mapbox'
      ? searchPlaces(query, { near, signal: controller.signal, provider: 'osm' }).catch(() => null)
      : null;
    let answer;
    try {
      answer = await searchPlaces(query, { near, signal: controller.signal, provider });
    } catch {
      return;   // aborted; a newer query is already running
    }
    if (controller !== inFlight) return;

    const mine = savedMatches(query);
    const typed = coordinateMatches(query);
    const offline = [...typed, ...mine];

    const render = (found, reason) => {
      if (!found.length && !offline.length) {
        note(reason || `Nothing found for “${query}”.`);
        return;
      }
      show([...offline, ...found]);
      // Said under the results rather than instead of them: your own places
      // still answered, and the reason the rest did not is worth one line.
      if (reason) results.append(el('p', { class: 'map-search-note', text: reason }));
      /*
       * Whose places these are, which both services ask to be told. And on a
       * free account, the one line that says what Premium's search would add -
       * the reason somebody searching for a restaurant's address found nothing.
       */
      const credit = searchCredit(found);
      if (credit) {
        const more = found.some((place) => place.source === 'mapbox') || allowed('addressSearch')
          ? '' : ' Premium search also finds businesses and street addresses.';
        results.append(el('p', { class: 'map-search-note', text: `${credit}${more}` }));
      }
    };

    render(answer.ok ? answer.results : [], answer.ok ? '' : answer.reason);
    if (!alongside) return;

    const extra = await alongside;
    if (controller !== inFlight || !extra?.ok || !extra.results.length) return;
    // If Mapbox could not answer at all, OpenStreetMap's list stands in for it.
    render(mergeSearchResults(answer.ok ? answer.results : [], extra.results, { extra: answer.ok ? 3 : 6 }), '');
  };

  const show = (places) => {
    results.replaceChildren(...places.map((place) => el('button', {
      class: `map-search-result${place.saved || place.kind === 'Folder' ? ' is-mine' : ''}`,
      type: 'button',
      role: 'option',
      onclick: () => { close(); input.blur(); goToPlace(place); },
    }, [
      el('span', { class: 'map-search-kind', text: place.kind }),
      el('span', { class: 'map-search-name', text: place.name }),
      place.context ? el('span', { class: 'map-search-where', text: place.context }) : null,
    ])));
    results.hidden = false;
  };

  input.addEventListener('input', () => {
    const query = input.value.trim();
    clearTimeout(timer);
    if (query.length < 2) { inFlight?.abort(); close(); return; }
    // Straight away, from memory. Holding your own waypoints back for a third
    // of a second so they can arrive alongside a network answer is a delay
    // paid for nothing.
    const instant = [...coordinateMatches(query), ...savedMatches(query)];
    if (instant.length) show(instant);
    // Long enough that a typed word is one request rather than five, short
    // enough that the list feels like it is keeping up.
    timer = window.setTimeout(() => run(query), 320);
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { close(); input.blur(); }
    if (event.key === 'Enter') {
      event.preventDefault();
      clearTimeout(timer);
      const first = results.querySelector('.map-search-result');
      if (first) first.click();
      else if (input.value.trim().length >= 2) run(input.value.trim());
    }
  });

  // Clicking the map, or anywhere else, puts the list away. Without this it
  // hangs over the map until the next keystroke.
  document.addEventListener('pointerdown', (event) => {
    if (!results.hidden && !event.target.closest('.map-search')) close();
  });
}

/**
 * Where one saved feature is, as a point and an extent.
 *
 * A waypoint is a point and has no extent worth fitting to; a track is a line
 * whose extent is the whole answer. Returning both lets one search row handle
 * either without the caller knowing which it got.
 */
function featureCentre(feature) {
  const bounds = geojsonBounds(feature);
  if (!boundsAreValid(bounds)) return null;

  if (feature.geometry?.type === 'Point') {
    return { center: feature.geometry.coordinates, bbox: null };
  }
  return {
    center: [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2],
    bbox: bounds,
  };
}

/** The same for a whole folder, which is the extent of everything in it. */
function folderCentre(folder) {
  const bounds = geojsonBounds({
    type: 'FeatureCollection',
    features: folder.items.map((item) => item.feature),
  });
  if (!boundsAreValid(bounds)) return null;
  return {
    center: [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2],
    bbox: bounds,
  };
}

/**
 * Fly to a search result and say what it is.
 *
 * Marked and named rather than silently centred: the map after a jump looks
 * like any other patch of ground, and "did it find the right Elk Creek" is the
 * first thing anybody wants to know. It reuses the identify card, because the
 * answer to "what is at this spot" should not look different depending on how
 * you got there.
 */
function goToPlace(place) {
  /*
   * A saved waypoint has a home already.
   *
   * Opening the identify card on top of it would describe the ground under a
   * pin the app knows everything about — its folder, its notes, its photos —
   * so a saved result hands off to the panel that holds those instead.
   */
  if (place.saved) {
    // Picked first: on a phone that opens the sheet, and the flight then ends
    // in the part of the map the sheet leaves showing.
    selectPin(place.saved.folderId, place.saved.itemId);
    if (place.bbox) fitTo(place.bbox);
    else state.map.flyTo({ center: place.center, zoom: Math.max(state.map.getZoom() || 0, 14), duration: 900 });
    return;
  }

  if (place.bbox && place.bbox.length === 4) {
    fitTo([place.bbox[0], place.bbox[1], place.bbox[2], place.bbox[3]]);
  } else {
    state.map.flyTo({ center: place.center, zoom: Math.max(state.map.getZoom() || 0, 12), duration: 900 });
  }

  setProbeMark(place.center);
  showIdentifyResults(place.center, [{
    source: place.kind,
    designation: place.name,
    named: Boolean(place.name),
    attributes: null,
    rows: place.context ? [['Where', place.context]] : [],
  }]);
}

const isNarrow = () => window.matchMedia('(max-width: 820px)').matches;

/*
 * A phone held upright: the four tabs along the bottom and the panel rising
 * over the map as a sheet. The same query as the stylesheet's; the two have
 * to agree, or the script drags a sheet the page is drawing as a column.
 */
const SHEET_QUERY = '(max-width: 767px) and (min-height: 480px)';
const sheetLayout = () => window.matchMedia(SHEET_QUERY).matches;
/** How much of the map an open sheet covers, before it is dragged. */
const SHEET_SHARE = 0.5;

/**
 * Open or close the side panel.
 *
 * The floating map buttons live in the same corner the panel covers, so they
 * are hidden whenever it is open rather than left floating on top of it.
 */
function setPanelOpen(open) {
  // A sheet opens halfway, and is put away from wherever it had been dragged.
  if (!open || dom.panel.hidden) setSheetFull(false);
  dom.panel.hidden = !open;
  dom.app.classList.toggle('is-panel-open', open);
  document.getElementById('panel-toggle')?.setAttribute('aria-expanded', String(open));
  syncRail();
  drawStaleTabs();
  syncSheetPadding();
}

function setSheetFull(full) {
  dom.app?.classList.toggle('is-sheet-full', Boolean(full));
  if (dom.panel) dom.panel.style.height = '';
}

/*
 * The map's middle is the middle of what the sheet leaves showing.
 *
 * With the sheet halfway up, a pin flown to the middle of the map landed on
 * the sheet's top edge, and one framed with its neighbors was half under it.
 * Padding the map by the sheet's height moves the middle up into the part
 * that can be seen - and MapLibre adds that padding to every fit as well.
 *
 * The map is not moved to do it. The point now at the new middle is made the
 * center as the padding changes, so nothing on screen shifts; only where the
 * next flight ends does. A full-height sheet keeps the halfway padding, since
 * there is no map showing to center anything in.
 */
let sheetPaddingHooked = false;
function syncSheetPadding({ landed = false } = {}) {
  const map = state.map;
  if (!map?.getPadding || !map.getContainer) return;
  if (!sheetPaddingHooked) {
    sheetPaddingHooked = true;
    map.on('resize', () => syncSheetPadding());
  }
  const box = map.getContainer();
  const width = box.clientWidth;
  const height = box.clientHeight;
  if (!width || !height) return;
  const bottom = sheetLayout() && !dom.panel.hidden ? Math.round(height * SHEET_SHARE) : 0;
  const now = map.getPadding() || {};
  if ((now.bottom || 0) === bottom && !now.top && !now.left && !now.right) return;
  // A docked card sits on the sheet's top edge rather than under the sheet.
  box.style.setProperty('--card-dock', `${bottom}px`);
  /*
   * A sheet opened mid-flight waits for the landing; setting the padding now
   * would stop the flight where it is. Then the place landed on is what goes
   * to the new middle, rather than whatever is there.
   */
  if (afterFlight(map, syncSheetPadding, () => syncSheetPadding({ landed: true }))) return;
  const center = landed ? map.getCenter() : map.unproject([width / 2, (height - bottom) / 2]);
  map.jumpTo({ center, padding: { top: 0, right: 0, bottom, left: 0 } });
}

/*
 * The sheet's handle: the grip at its top and the name under it.
 *
 * Dragged, the sheet follows the finger and settles on the nearest of three
 * places when it is let go: put away, halfway, or the whole screen. Tapped,
 * the grip goes between halfway and the whole screen. The pointer is
 * captured, so a drag that strays off the handle still moves the sheet.
 */
function wireSheet() {
  const grip = document.getElementById('sheet-grip');
  const handles = [grip, document.getElementById('panel-heading')].filter(Boolean);
  const room = () => {
    const body = dom.panel.parentElement;
    const bar = document.getElementById('rail');
    return Math.max(1, (body?.clientHeight || 0) - (bar?.offsetHeight || 0));
  };
  let drag = null;
  let dragged = false;
  const start = (event) => {
    if (!sheetLayout() || dom.panel.hidden || (event.button ?? 0) !== 0) return;
    drag = { id: event.pointerId, y: event.clientY, height: dom.panel.getBoundingClientRect().height, moved: false };
    dragged = false;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const move = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.abs(dy) < 6) return;
    if (!drag.moved) {
      drag.moved = true;
      dom.panel.classList.add('is-dragging');
    }
    dom.panel.style.height = `${Math.max(0, Math.min(room(), drag.height - dy))}px`;
    event.preventDefault();
  };
  const end = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { moved } = drag;
    drag = null;
    if (!moved) return;
    dragged = true;
    const share = dom.panel.getBoundingClientRect().height / room();
    dom.panel.classList.remove('is-dragging');
    if (share < 0.3) setPanelOpen(false);
    else setSheetFull(share > 0.72);
  };
  for (const handle of handles) {
    handle.addEventListener('pointerdown', start);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }
  // A drag ends in a click on the grip as well; that one is not a tap.
  grip?.addEventListener('click', () => {
    if (dragged) { dragged = false; return; }
    if (!sheetLayout() || dom.panel.hidden) return;
    setSheetFull(!dom.app.classList.contains('is-sheet-full'));
  });
  // Turned on its side, or a window resized past the phone layout: the sheet
  // starts again from halfway and the map's middle is worked out afresh.
  window.matchMedia(SHEET_QUERY).addEventListener?.('change', () => {
    setSheetFull(false);
    syncSheetPadding();
  });
}

function selectTab(name) {
  if (name !== 'folders') showImportPage(false);
  for (const tab of dom.tabs) {
    const selected = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', String(selected));
    dom.tabPanels[tab.dataset.tab].hidden = !selected;
  }
  const heading = document.getElementById('panel-heading');
  const label = [...dom.tabs].find((tab) => tab.dataset.tab === name)?.textContent.trim();
  if (heading && label) heading.textContent = label;
  syncRail();
  drawStaleTabs();
}

/** The tab on show, or null while the panel is shut. */
function openTabName() {
  if (!dom.panel || dom.panel.hidden) return null;
  return [...(dom.tabs || [])].find((tab) => tab.getAttribute('aria-selected') === 'true')?.dataset.tab || null;
}

/** The rail lights the button for what is open, and nothing while the panel is shut. */
function syncRail() {
  const open = openTabName();
  for (const button of document.querySelectorAll('.rail-button')) {
    button.setAttribute('aria-pressed', String(button.dataset.tab === open));
  }
  renderRailActions();
}

/*
 * What the open tab can do, on the rail under a line.
 *
 * Folders makes folders and trips and imports files; Waypoints opens the
 * table; a saved pin in Details is zoomed to, edited, shared and given
 * photos. Those were buttons at the top of each tab, so reaching one meant
 * opening the tab and then finding it. On the rail they sit under the tab's
 * own button, one press from the map.
 *
 * Each one presses the panel's own button rather than repeating what it
 * does, so there is one implementation of New trip, not two. The panel's
 * copies are hidden while the rail is on screen and come back where the
 * screen is too narrow for a rail.
 */
const RAIL_ACTIONS = {
  folders: [
    { label: 'New folder', icon: 'folderPlus', target: () => dom.newFolder },
    { label: 'New trip', icon: 'calendar', target: () => dom.newTrip },
    { label: 'Import', icon: 'upload', target: () => dom.importIntoFolder },
  ],
  waypoints: [
    { label: 'Edit as table', icon: 'table', target: () => dom.openTable },
  ],
  details: [
    { label: 'Zoom to', icon: 'crosshair', target: () => dom.details?.querySelector('[data-rail="zoom"]') },
    { label: 'Edit', icon: 'pencil', target: () => dom.details?.querySelector('[data-rail="edit"]') },
    { label: 'Share', icon: 'share', target: () => dom.details?.querySelector('[data-rail="share"]') },
    { label: 'Add photos', icon: 'image', target: () => dom.details?.querySelector('[data-rail="photos"]') },
    { label: 'Take photo', icon: 'camera', target: () => dom.details?.querySelector('[data-rail="camera"]') },
  ],
};

function renderRailActions() {
  const box = dom.railActions;
  if (!box) return;
  const actions = (RAIL_ACTIONS[openTabName()] || [])
    .map((action) => ({ ...action, node: action.target() }))
    .filter((action) => action.node);
  box.replaceChildren(...actions.map((action) => {
    const button = el('button', {
      class: 'rail-action', type: 'button',
      title: action.node.title || action.label,
      html: `${icons[action.icon]}<span>${escapeHTML(action.label)}</span>`,
      // Looked up again on the press: Details redraws its buttons whenever
      // the pin changes, and the one found when the rail was drawn may be gone.
      onclick: () => action.target()?.click(),
    });
    button.dataset.rail = action.label;
    // A photo button is off on a plan without photos; so is its rail copy.
    button.disabled = Boolean(action.node.disabled);
    return button;
  }));
  box.hidden = !actions.length;
}

/*
 * A rail button opens its tab, or shuts the panel if that tab is what is open.
 *
 * The second half is what makes it a rail rather than four links: the button
 * that brought the panel out is the one that puts it away, where the hand
 * already is.
 */
function wireRail() {
  for (const button of document.querySelectorAll('.rail-button')) {
    button.addEventListener('click', () => {
      if (openTabName() === button.dataset.tab) setPanelOpen(false);
      else openTab(button.dataset.tab);
    });
  }
  syncRail();
}

/*
 * A list nobody can see is drawn when it is next looked at, not on every edit.
 *
 * Every change to a folder redrew Folders and Waypoints in full, open or not -
 * and Folders is every pin in every folder. With a few hundred saved, each pin
 * saved rebuilt some ten thousand elements and three thousand handlers behind
 * a closed panel. Now a hidden tab notes that it is out of date and is drawn
 * the moment it is shown, which is before anybody can see the difference.
 */
const staleTabs = new Set();

/** True when `name` is out of sight, so its renderer should stop and wait. */
function drawnWhenSeen(name) {
  const panel = dom.tabPanels?.[name];
  if (!dom.panel || !panel) return false;
  if (!dom.panel.hidden && !panel.hidden) { staleTabs.delete(name); return false; }
  staleTabs.add(name);
  return true;
}

function drawStaleTabs() {
  if (!staleTabs.size || !dom.panel || dom.panel.hidden) return;
  const renderers = { folders: renderFoldersTab, waypoints: renderWaypointsTab };
  for (const name of [...staleTabs]) {
    if (dom.tabPanels?.[name]?.hidden) continue;
    staleTabs.delete(name);
    renderers[name]?.();
  }
}

/**
 * Show a tab and make sure the panel itself is open — on narrow screens the
 * panel is collapsed by default, so selecting a tab alone would appear to do
 * nothing. This is what the floating map buttons call.
 */
function openTab(name) {
  selectTab(name);
  if (dom.panel.hidden) setPanelOpen(true);
  dom.panel.querySelector(`.panel-tab[data-tab="${name}"]`)?.focus();
}

function setStatus(busy, text = 'Loading…') {
  if (!dom.status) return;
  dom.status.hidden = !busy;
  if (busy) dom.statusText.textContent = text;
}

/* ------------------------------------------------------------------ basemaps & overlays */

/**
 * Every source id that is "the basemap" to a reader.
 *
 * Built from the schemas rather than written out, so it cannot fall behind
 * them — which is exactly how 'protomaps' came to be missing.
 */
const BASEMAP_SOURCE_IDS = new Set(['basemap', ...[MAPBOX_SCHEMA, PROTOMAPS_SCHEMA]
  .flatMap((schema) => [schema.source, schema.reliefSource])
  .filter(Boolean)]);

/**
 * Track whether a tile source is actually serving tiles.
 *
 * Third-party tile endpoints move and retire without notice, and a dead one is
 * indistinguishable from a slow one until enough requests have failed. Counting
 * outcomes per source lets the layer picker say so instead of leaving the user
 * staring at an empty map wondering what they broke.
 */
function noteLayerHealth(sourceId, ok) {
  // 'basemap' is our raster source; the rest are the vector sources the Byways
  // style declares, under whichever schema built it. All of them are the
  // basemap as far as the user is concerned, and without this line a vector
  // basemap that is failing reports nothing at all — the map is simply empty.
  //
  // 'protomaps' was missing from this list for as long as the Protomaps path
  // existed, which is how an archive that answered nothing produced a map with
  // a background colour, no roads, and a layer picker that called the basemap
  // healthy. The list is now every source either schema names, so adding a
  // third foundation cannot repeat it.
  const isBasemapSource = BASEMAP_SOURCE_IDS.has(sourceId);
  const layerId = isBasemapSource ? state.basemapId : overlayIdFromLayer(sourceId);
  if (!layerId) return;

  const health = state.layerHealth.get(layerId) || { ok: 0, failed: 0 };
  if (ok) health.ok++; else health.failed++;
  state.layerHealth.set(layerId, health);

  // Only call it dead once several requests have failed with none succeeding.
  if (ok || health.failed !== 4 || health.ok !== 0) return;
  renderLayersTab();

  /*
   * And say it out loud when it is the basemap.
   *
   * The error handler drops "Failed to fetch" on the floor, correctly: a
   * single tile 404 is noisy and self-correcting. But a whole basemap
   * answering nothing is the same message repeated, and dropping it is how a
   * map that renders its background colour and nothing else arrives with an
   * empty console and no explanation anywhere.
   *
   * The threshold is what makes this safe to shout about: four failures with
   * no successes at all is not a slow network, it is a source that is not
   * answering. And the most common reason it is not answering is the one
   * reason a browser will never print — a cross-origin refusal, which the page
   * only ever sees as a fetch that failed.
   */
  if (!isBasemapSource) return;
  toast(
    `${basemapById(state.basemapId)?.name || 'The basemap'} is not returning any tiles. `
    + 'If it reads from a map archive, the host may be refusing cross-origin range requests. '
    + 'Try another basemap under Layers.',
    { tone: 'error', timeout: 16000 },
  );
}

function layerIsBroken(id) {
  const health = state.layerHealth.get(id);
  return Boolean(health && health.ok === 0 && health.failed >= 4);
}

/**
 * The overlays that apply where the map is looking.
 *
 * Most apply everywhere. A few are one state's own data — Kentucky publishes
 * aerial imagery of a quality no national service comes near, and it stops at
 * the state line. Fifty states' worth of those in one flat list would be
 * unusable, so an overlay can name the states it covers and the panel only
 * offers it inside them.
 *
 * Before the map has been placed, state layers are held back rather than shown
 * everywhere: a layer that draws nothing is worse than one that is not there.
 */
function inScopeOverlays() {
  return OVERLAYS.filter((overlay) => !overlay.states
    || (state.shieldState && overlay.states.includes(state.shieldState)));
}

function activeOverlays() {
  return inScopeOverlays()
    .filter((o) => state.overlays.get(o.id)?.visible)
    .map((o) => ({ ...o, opacity: state.overlays.get(o.id).opacity }));
}

/**
 * Add or drop the state layers as the map crosses a line.
 *
 * A switched-on layer keeps its setting while you are outside the state it
 * covers, so coming back turns it on again rather than making you find it
 * twice — but it comes off the map, because it has nothing to draw there.
 */
function syncStateOverlays() {
  if (!state.map || !styleReady()) return;

  for (const overlay of OVERLAYS) {
    if (!overlay.states) continue;
    const wanted = state.overlays.get(overlay.id)?.visible
      && state.shieldState && overlay.states.includes(state.shieldState);
    const present = Boolean(state.map.getLayer(overlayLayerIds(overlay)[0]));
    if (wanted && !present) addOverlayLayer(overlay);
    else if (!wanted && present) removeOverlayLayer(overlay.id);
  }
}

function renderLayersTab() {
  // Rebuilt on every change, so a switch flipped from the keyboard would
  // otherwise leave focus nowhere. Put it back on whatever had it, by id.
  const focused = dom.overlayList.contains(document.activeElement) ? document.activeElement.id : '';
  dom.basemapList.replaceChildren();

  /*
   * Say when the map on screen is not the map that was chosen.
   *
   * Without a Mapbox token Byways Topo cannot render — it is a vector style —
   * and falls back to a raster cycling map. That is a reasonable fallback and
   * an unreasonable thing to do quietly: the panel said Byways Topo, the screen
   * showed lavender motorways and no route shields, and the only way to find
   * out why was to ask.
   */
  if (state.basemapFallback) {
    dom.basemapList.append(el('div', { class: 'basemap-fallback' }, [
      el('span', { class: 'basemap-fallback-mark', text: '!' }),
      el('div', {}, [
        el('div', { text: state.basemapFallback }),
        el('div', {
          class: 'basemap-fallback-fix',
          text: 'Set MAPBOX_TOKEN in the deploy secrets to get the real one.',
        }),
      ]),
    ]));
  }

  // Group by name rather than by position, so config order cannot produce two
  // headings with the same label.
  const grouped = new Map();
  for (const basemap of availableBasemaps()) {
    if (!grouped.has(basemap.group)) grouped.set(basemap.group, []);
    grouped.get(basemap.group).push(basemap);
  }

  for (const [group, entries] of grouped) {
    dom.basemapList.append(el('div', { class: 'layer-group-label', text: group }));
    for (const basemap of entries) {
      const selected = basemap.id === state.basemapId;
      dom.basemapList.append(layerRow({
        entry: basemap,
        selected,
        preview: true,
        control: el('input', {
          type: 'radio', name: 'basemap', value: basemap.id, checked: selected,
          onchange: () => setBasemap(basemap.id),
        }),
      }));
    }
  }

  /*
   * Counted from what the list shows, not from everything that exists.
   *
   * A state's layers stay switched on when you pan out of that state - which
   * is the right behaviour, they come back when you return - but they are
   * neither drawn nor listed while you are elsewhere. Counting all of OVERLAYS
   * therefore reported "20 on" over a list showing one, and the twenty were
   * not on any map. `activeOverlays` is scoped the same way, so this now
   * counts exactly the layers that are actually drawn.
   */
  const activeCount = inScopeOverlays().filter((o) => state.overlays.get(o.id)?.visible).length;
  const counter = document.getElementById('overlay-count');
  if (counter) counter.textContent = activeCount ? `${activeCount} on` : '';

  dom.overlayList.replaceChildren();

  const overlayGroups = new Map();
  for (const overlay of inScopeOverlays()) {
    /*
     * One heading for every state's data, with the state on each row.
     *
     * It used to be a heading per state — "Kentucky" — which reads well with
     * one state in the list and becomes fifty headings of two layers each as
     * more are added. The subject is "this state publishes its own imagery";
     * which state is a property of the layer, so that is where it goes.
     */
    const name = overlay.states ? STATE_GROUP : (overlay.group || 'Other');
    if (!overlayGroups.has(name)) overlayGroups.set(name, []);
    overlayGroups.get(name).push(overlay);
  }

  /*
   * What is on, then a tile per group, then one group's layers.
   *
   * The groups were a column of folding headings, centered, each a tap to see
   * inside and the next layer down pushed off the screen by the last one
   * opened. Now the first screen is the layers already on the map, each with
   * its opacity and a way off, and a tile for each group saying how many of
   * its layers are on. A tile opens its group in place of the tiles, with a
   * way back.
   *
   * Every group's rows are built each time, and only the open one is shown,
   * so the rest of the app (and its tests) can find a layer by its id without
   * knowing which group holds it.
   */
  if (state.layerView && !overlayGroups.has(state.layerView)) state.layerView = null;
  const view = state.layerView;
  const on = inScopeOverlays().filter((o) => state.overlays.get(o.id)?.visible);

  const home = el('div', { class: 'layer-home', hidden: Boolean(view) }, [
    on.length ? el('div', { class: 'layer-on-card' }, [
      el('div', { class: 'layer-on-title', text: 'On the map' }),
      ...on.map((overlay) => onTheMapRow(overlay)),
    ]) : null,
    el('div', { class: 'layer-tiles' }, [...overlayGroups].map(([groupName, entries]) => {
      const count = entries.filter((o) => state.overlays.get(o.id)?.visible).length;
      const total = `${entries.length} layer${entries.length === 1 ? '' : 's'}`;
      return el('button', {
        class: `layer-tile${count ? ' has-on' : ''}`, type: 'button',
        dataset: { group: groupName },
        'aria-label': `${groupName}: ${count ? `${count} on` : total}`,
        html: `${layerGroupIcon(groupName)}<span class="layer-tile-name">${escapeHTML(groupName)}</span>`
          + `<span class="layer-tile-count">${count ? `${count} on` : total}</span>`,
        onclick: () => showLayerGroup(groupName),
      });
    })),
  ]);
  dom.overlayList.append(home);

  for (const [groupName, entries] of overlayGroups) {
    const page = el('div', { class: 'layer-page', dataset: { group: groupName }, hidden: view !== groupName }, [
      el('button', {
        class: 'layer-back', type: 'button',
        html: `${icons.chevronLeft}<span>All layers</span>`,
        onclick: () => showLayerGroup(null),
      }),
      el('h3', { class: 'layer-page-title', html: `${layerGroupIcon(groupName)}<span>${escapeHTML(groupName)}</span>` }),
    ]);
    const body = el('div', { class: 'layer-group-body' });
    page.append(body);
    dom.overlayList.append(page);
    renderOverlayRows(body, entries);
  }

  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
  renderScaleStrip();
}

/** The mark on a layer group's tile and heading. */
const LAYER_GROUP_ICONS = {
  'Land & access': 'map', Conditions: 'sparkle', Terrain: 'mountain', Airspace: 'plane',
  Routes: 'route', Weather: 'cloud', [STATE_GROUP]: 'flag', Reference: 'text',
};
function layerGroupIcon(name) {
  return icons[LAYER_GROUP_ICONS[name]] || icons.layers;
}

/**
 * Show one group's layers in place of the tiles, or the tiles again.
 *
 * Shown and hidden rather than redrawn, so a slider being dragged in one view
 * is not rebuilt under the pointer by a tap in the other.
 */
function showLayerGroup(name) {
  const was = state.layerView;
  state.layerView = name;
  const home = dom.overlayList.querySelector('.layer-home');
  if (home) home.hidden = Boolean(name);
  let shown = null;
  for (const page of dom.overlayList.querySelectorAll('.layer-page')) {
    page.hidden = page.dataset.group !== name;
    if (!page.hidden) shown = page;
  }
  if (shown) {
    const back = shown.querySelector('.layer-back');
    back?.scrollIntoView({ block: 'nearest' });
    back?.focus({ preventScroll: true });
  } else {
    // Back to the tile that was opened, where the hand already is.
    const tile = [...dom.overlayList.querySelectorAll('.layer-tile')].find((node) => node.dataset.group === was);
    (tile || dom.overlayList.querySelector('.layer-tile'))?.focus({ preventScroll: true });
  }
}

/** A layer that is on, in the card at the top: its name, a way off, and its opacity. */
function onTheMapRow(overlay) {
  const entry = state.overlays.get(overlay.id);
  return el('div', { class: 'layer-on', dataset: { layer: overlay.id } }, [
    el('div', { class: 'layer-on-head' }, [
      el('span', { class: 'layer-on-name', text: layerName(overlay) }),
      layerBadge(overlay),
      el('button', {
        class: 'layer-off', type: 'button', title: 'Turn off', 'aria-label': `Turn off ${overlay.name}`,
        html: icons.close,
        onclick: () => setOverlayVisible(overlay, false),
      }),
    ]),
    opacitySlider(overlay, entry),
  ]);
}

/** Switch a layer on or off, and say so everywhere it is listed. */
function setOverlayVisible(overlay, visible) {
  const entry = state.overlays.get(overlay.id);
  if (!entry) return;
  entry.visible = visible;
  if (visible) addOverlayLayer(overlay); else removeOverlayLayer(overlay.id);
  renderLayersTab();
  writeURL();
}

/**
 * A layer's opacity slider.
 *
 * A layer that is on has two: one in the card at the top and one in its
 * group. Moving either moves the other, so the one not on screen is not left
 * saying a number that is no longer true.
 */
function opacitySlider(overlay, entry) {
  return el('div', { class: 'opacity-row', hidden: !entry.visible }, [
    el('input', {
      type: 'range', min: '0', max: '100', step: '5', value: String(Math.round(entry.opacity * 100)),
      'aria-label': `${overlay.name} opacity`,
      dataset: { opacity: overlay.id },
      oninput: (event) => {
        const value = Number(event.target.value) / 100;
        entry.opacity = value;
        for (const twin of dom.overlayList.querySelectorAll('input[data-opacity]')) {
          if (twin.dataset.opacity !== overlay.id) continue;
          if (twin !== event.target) twin.value = event.target.value;
          twin.nextElementSibling.value = `${Math.round(value * 100)}%`;
        }
        for (const layerId of overlayLayerIds(overlay)) {
          const layer = state.map.getLayer(layerId);
          if (!layer) continue;
          const [property, amount] = opacityPaint(layer.type, value);
          state.map.setPaintProperty(layerId, property, amount);
        }
      },
    }),
    el('output', { text: `${Math.round(entry.opacity * 100)}%` }),
  ]);
}

/** The switch, opacity slider and colour key for each overlay in one group. */
/**
 * What "opacity" means for a layer, which depends on what kind it is.
 *
 * `raster-opacity` on a fill layer is not a dimmer, it is a spec error — and
 * the slider is one control over both kinds since queried overlays arrived. The
 * fill sits well under the slider's value so the map stays readable through it,
 * and the outline well over, so a faint area still has a findable edge.
 */
function opacityPaint(type, value) {
  if (type === 'fill') return ['fill-opacity', value * 0.45];
  if (type === 'line') return ['line-opacity', Math.min(1, value + 0.25)];
  // A circle layer has no raster-opacity, and setting one is a spec error the
  // slider was committing on every point layer.
  if (type === 'circle') return ['circle-opacity', Math.min(1, value + 0.25)];
  if (type === 'symbol') return ['icon-opacity', Math.min(1, value + 0.25)];
  return ['raster-opacity', value];
}

function renderOverlayRows(container, entries) {
  for (const overlay of entries) {
    const entry = state.overlays.get(overlay.id);
    const item = layerRow({
      entry: overlay,
      selected: entry.visible,
      trailing: true,
      control: el('input', {
        type: 'checkbox', checked: entry.visible,
        onchange: (event) => setOverlayVisible(overlay, event.target.checked),
      }),
    });
    item.append(opacitySlider(overlay, entry));
    container.append(item);
  }
}

/**
 * One row per symbol, not one per sublayer.
 *
 * Cabins and shelters are different USGS sublayers drawn with the same glyph,
 * so listing every entry would put the same picture in the key twice under two
 * names — which reads as a rendering fault rather than as a shared symbol.
 */
function dedupeByIcon(points) {
  const seen = new Map();
  for (const kind of points) {
    if (seen.has(kind.icon)) continue;
    seen.set(kind.icon, kind);
  }
  return [...seen.values()];
}

/** A colour key for a raster overlay whose colours mean something. */
function legendList(entries, note = '') {
  /*
   * One column, two, or three, by how many steps there are.
   *
   * A temperature ramp is twenty-odd steps. In a 320px panel that is a stripe
   * of text taller than the panel, which pushes every layer below it out of
   * reach. Two columns fixes the merely-long ones; the longest still want
   * three, and their labels are short enough to take it — a colour ramp is
   * numbered, so the widest cell is about four characters.
   *
   * Under the first threshold it stays in one column: two columns of three
   * reads as a mistake rather than as a layout.
   */
  const columns = entries.length >= WIDE_LEGEND_AT ? ' is-wide'
    : entries.length >= SPLIT_LEGEND_AT ? ' is-split' : '';
  const list = el('ul', { class: `legend${columns}` },
    entries.map((item) => el('li', { class: 'legend-item' }, [
      el('span', { class: 'legend-swatch', style: `background:${item.color}` }),
      el('span', { text: item.label }),
    ])));
  if (!note) return list;

  const wrap = document.createDocumentFragment();
  wrap.append(list, el('p', { class: 'legend-note', text: note }));
  return wrap;
}

/**
 * The colour key an ArcGIS service draws for itself.
 *
 * Some services publish no legend graphic to fetch — the NOHRSC snow analysis
 * is one — but every ArcGIS map service will describe its key as JSON, each
 * class carrying its own swatch as base64. That is the real scale rather than
 * an approximation of it, which matters for a depth map: a shade of blue with
 * no number beside it says nothing at all.
 *
 * Failure is silent on purpose. A missing key is a layer with no key, not an
 * error worth putting in front of somebody who just opened a description.
 */
const SPLIT_LEGEND_AT = 9;
const WIDE_LEGEND_AT = 16;

/**
 * Fetch a GeoServer colormap and draw it as the same swatch list radar uses.
 *
 * Replaces a fetched PNG of the key. The picture was legible only after being
 * asked for at three times the size and allowed to scroll sideways, and it
 * still did not match the layer sitting above it in the same group. This is the
 * service's own colours and its own labels, drawn in the panel's own type.
 */
async function fillWMSLegend(host, url) {
  if (!host || !url) return;
  const entries = parseWMSLegend(await legendBody(url));
  // A key that will not load leaves the layer's name and nothing else, which
  // is better than a broken image where the explanation should be.
  if (!entries.length) return;
  host.replaceChildren(legendList(entries));
}

async function fillArcGISLegend(host, { url, layer } = {}) {
  if (!host || !url) return;
  // Which sublayers, and whether a row is named by its class or by the
  // sublayer it came from, is decided in lookup.js beside the other
  // service-response readers — and tested there.
  const classes = arcgisLegendRows(await legendBody(url), layer);
  // No key. The description above it still says what the layer is.
  if (!classes.length) return;

  host.replaceChildren(el('ul', { class: 'legend' }, classes.map((item) => el('li', { class: 'legend-item' }, [
    el('img', {
      class: 'legend-swatch is-image',
      src: `data:${item.contentType};base64,${item.imageData}`,
      alt: '',
    }),
    el('span', { text: item.label }),
  ]))));
}

/**
 * A service's key, asked for once.
 *
 * The same key is now wanted in two places — the layer's (i) and the scale
 * along the bottom of the map — and the layer list is redrawn on every switch.
 * Fetching on each of those was a request per redraw for an answer that does
 * not change. A failure is not remembered, so the next look tries again,
 * which is what you want after walking back into signal.
 *
 * @returns {Promise<object|null>} The parsed body, or null.
 */
const legendBodies = new Map();
function legendBody(url) {
  if (!url) return Promise.resolve(null);
  if (!legendBodies.has(url)) {
    const request = fetch(url)
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null);
    request.then((body) => { if (!body) legendBodies.delete(url); });
    legendBodies.set(url, request);
  }
  return legendBodies.get(url);
}

/**
 * The steps of a layer's colour scale, whichever way the layer publishes them.
 *
 * @returns {Promise<{color?: string, image?: string, label: string, short?: string}[]>}
 */
async function scaleSteps(scale) {
  if (!scale || scale.kind === 'ramp') return [];
  if (scale.kind === 'steps') return scale.steps;
  const body = await legendBody(scale.url);
  if (scale.kind === 'service') return parseWMSLegend(body);
  return arcgisLegendRows(body, scale.layer).map((row) => ({
    image: `data:${row.contentType};base64,${row.imageData}`,
    label: row.label,
  }));
}

/**
 * A colour scale as a bar, with its labels underneath.
 *
 * A handful of steps gets a label each; a long ramp gets its two ends and a
 * few evenly spaced steps between them, which is the range and the shape of
 * it — all anybody reads off a scale at a glance.
 */
function scaleBar(scale, steps, { name = '' } = {}) {
  const head = name || scale.unit
    ? el('div', { class: 'scale-head' }, [
      name ? el('span', { class: 'scale-name', text: name }) : null,
      scale.unit ? el('span', { class: 'scale-unit', text: scale.unit }) : null,
    ])
    : null;

  if (scale.kind === 'ramp') {
    return el('div', { class: 'scale' }, [
      head,
      el('div', { class: 'scale-bar is-ramp', style: `background:${rampGradient(scale.colors)}` }),
      el('div', { class: 'scale-labels is-ends' }, [
        el('span', { text: scale.from }),
        el('span', { text: scale.to }),
      ]),
    ]);
  }

  const bar = el('div', { class: 'scale-bar' }, steps.map((step) => el('span', {
    class: 'scale-step', title: step.label,
    style: step.color ? `background:${step.color}` : null,
  }, step.image ? [el('img', { src: step.image, alt: '' })] : [])));

  const labels = steps.length <= 8
    ? el('div', { class: 'scale-labels is-cells' }, steps.map((step) => el('span', { text: stepLabel(step) })))
    : el('div', { class: 'scale-labels is-ticks' }, scaleTicks(steps.length, 5).map((index) => el('span', {
      class: index === 0 ? 'is-first' : index === steps.length - 1 ? 'is-last' : null,
      style: `left:${((index + 0.5) / steps.length) * 100}%`,
      text: stepLabel(steps[index]),
    })));

  return el('div', { class: 'scale' }, [head, bar, labels]);
}

/**
 * Fill a slot with a layer's scale once its steps are known.
 *
 * The slot stays empty, rather than showing an error, when a service will not
 * answer: the layer still says what it is, and somebody with no signal is not
 * helped by being told so twice.
 */
async function fillScale(host, scale, { name = '', glossary = false } = {}) {
  const steps = await scaleSteps(scale);
  if (scale.kind !== 'ramp' && !steps.length) {
    host.remove();
    return;
  }
  host.replaceChildren(scaleBar(scale, steps, { name }));
  // "3" says where on the Bortle scale a colour is; "rural" says what that
  // means. Under the bar in the (i), where there is room for both.
  if (glossary && needsGlossary(steps)) host.append(legendList(steps));
}

/**
 * Keep the scales clear of the engine's own footer.
 *
 * The attribution is one line on a quiet map and two or three once a few
 * layers each add their credit, and it has to stay readable — showing it is a
 * condition of using the tiles. So the strip is lifted by however tall the
 * bottom corners actually are, measured, rather than by a guess that is right
 * until somebody switches on one more layer.
 */
function watchMapFoot(surface) {
  if (state.mapFootWatch || typeof ResizeObserver !== 'function') return;
  // The corners' class names come from whichever engine loaded.
  const prefix = state.engine === 'mapbox' ? 'mapboxgl' : 'maplibregl';
  const corners = [...surface.querySelectorAll(`.${prefix}-ctrl-bottom-left, .${prefix}-ctrl-bottom-right`)];
  if (!corners.length) return;
  const measure = () => {
    const tallest = Math.max(0, ...corners.map((corner) => corner.getBoundingClientRect().height));
    surface.style.setProperty('--map-foot', `${Math.ceil(tallest)}px`);
  };
  state.mapFootWatch = new ResizeObserver(measure);
  for (const corner of corners) state.mapFootWatch.observe(corner);
  measure();
}

/**
 * The scales of the colour layers that are switched on, along the bottom of
 * the map.
 *
 * Where every printed atlas puts its key, and for the same reason: a colour
 * means nothing until there is a number beside it, and the number should be
 * where the colour is rather than three taps away in a panel. Redrawn with the
 * layer list, which is redrawn on every switch.
 */
function renderScaleStrip() {
  const surface = document.querySelector('.map-surface');
  if (!surface) return;
  let strip = document.getElementById('scale-strip');
  const showing = inScopeOverlays().filter((overlay) => state.overlays.get(overlay.id)?.visible && scaleFor(overlay));
  const ids = showing.map((overlay) => overlay.id).join(',');
  if (!showing.length) {
    strip?.remove();
    placeCentreMark(false);
    return;
  }
  // Unchanged: leave it, rather than flashing every bar empty while the
  // same keys are fetched from the cache again.
  if (strip && strip.dataset.layers === ids) return;
  if (!strip) {
    strip = el('div', { class: 'scale-strip', id: 'scale-strip', role: 'group', 'aria-label': 'Color scales' });
    surface.append(strip);
    watchMapFoot(surface);
  }
  strip.dataset.layers = ids;
  strip.replaceChildren(...showing.map((overlay) => {
    const host = el('div', { class: 'scale-slot', dataset: { layer: overlay.id } });
    // The reading may arrive before the key does; it waits on the slot and
    // is put in the heading once there is one.
    fillScale(host, scaleFor(overlay), { name: layerName(overlay) }).then(() => paintReading(host));
    return host;
  }));
  refreshReadings();
}

/* ------------------------------------------------------------------ forecast readings */

/*
 * The number under the middle of the map, beside each forecast scale.
 *
 * See lib/forecast-reading.js for why: zoomed in, a 2.5 km grid is one flat
 * tint, and a tint with nothing to compare it against says nothing. Asked
 * when the map stops and when the scales change, never while it moves.
 *
 * Remembered per layer and per hundredth of a degree for ten minutes, so
 * panning back and forth asks nothing; the forecast does not change faster.
 */
const READING_MS = 10 * 60 * 1000;
const readingCache = new Map();
let readingTimer = 0;
let readingTurn = 0;

function readingOverlays() {
  const strip = document.getElementById('scale-strip');
  if (!strip) return [];
  return [...strip.querySelectorAll('.scale-slot')]
    .map((slot) => [slot, OVERLAYS.find((overlay) => overlay.id === slot.dataset.layer)])
    .filter(([, overlay]) => overlay?.reading?.url);
}

async function readingAt(overlay, lng, lat) {
  // The slot is part of the place: a new forecast hour is a new answer.
  const slot = overlay.timeStep ? forecastSlot(overlay.timeStep) : '';
  const key = `${overlay.id}:${slot}:${lng.toFixed(2)}:${lat.toFixed(2)}`;
  const kept = readingCache.get(key);
  if (kept && Date.now() - kept.at < READING_MS) return kept.text;
  try {
    const response = await fetch(readingURL(withForecastTime(overlay.reading.url, overlay), lng, lat));
    if (!response.ok) throw new Error(String(response.status));
    const text = readingText(await response.json(), overlay.reading);
    if (readingCache.size > 300) readingCache.clear();
    readingCache.set(key, { text, at: Date.now() });
    return text;
  } catch (error) {
    // Quietly: the scale still says what the colors mean. A failed reading
    // is not cached, so the next stop of the map asks again.
    console.warn(`[reading ${overlay.id}] did not answer:`, error?.message || error);
    return null;
  }
}

function refreshReadings() {
  clearTimeout(readingTimer);
  readingTimer = setTimeout(async () => {
    const turn = ++readingTurn;
    const slots = readingOverlays();
    const centre = state.map?.getCenter?.();
    if (!slots.length || !centre) { placeCentreMark(false); return; }
    const answers = await Promise.all(slots.map(([, overlay]) => (
      insideBounds(overlay.reading.bounds, centre.lng, centre.lat)
        ? readingAt(overlay, centre.lng, centre.lat)
        : null
    )));
    // A newer stop of the map has asked since; its answers are the ones to show.
    if (turn !== readingTurn) return;
    slots.forEach(([slot], index) => {
      slot.dataset.reading = answers[index] || '';
      paintReading(slot);
    });
    placeCentreMark(answers.some(Boolean));
  }, 250);
}

/** Put a slot's reading into its heading, once the heading exists. */
function paintReading(slot) {
  const head = slot.querySelector('.scale-head');
  if (!head) return;
  const text = slot.dataset.reading || '';
  let reading = head.querySelector('.scale-reading');
  if (!text) { reading?.remove(); return; }
  if (!reading) {
    reading = el('span', { class: 'scale-reading' });
    const name = head.querySelector('.scale-name');
    if (name) name.after(reading); else head.prepend(reading);
  }
  reading.textContent = `${text} at map center`;
}

/*
 * A small cross where "map center" is.
 *
 * Not the middle of the screen: with the sheet up halfway the map is padded
 * and its center sits in the part still showing, so the cross is put where
 * the map itself says its center is.
 */
function placeCentreMark(show) {
  const map = state.map;
  const box = map?.getContainer?.();
  let mark = document.getElementById('centre-mark');
  if (!show || !box) { mark?.remove(); return; }
  if (!mark) {
    mark = el('div', { class: 'centre-mark', id: 'centre-mark', 'aria-hidden': 'true' });
    box.append(mark);
  }
  const point = map.project(map.getCenter());
  mark.style.left = `${Math.round(point.x)}px`;
  mark.style.top = `${Math.round(point.y)}px`;
}

function trackReadings() {
  state.map.on('moveend', refreshReadings);
  // Padding changes with the sheet and moves the center without a move.
  state.map.on('resize', refreshReadings);
  state.map.on('moveend', refreshForecastSlots);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshForecastSlots();
  });
}

/*
 * A forecast layer that names its hour moves on when the hour passes.
 *
 * The slot is filled in when the layer is switched on. A phone keeps the app
 * open for days, and a slot the service has dropped is answered with an error
 * rather than a picture, so the layer would go blank again with the map still
 * showing it as on. Checked when the map stops moving and when the app comes
 * back to the front; swapped only when it has changed.
 */
function refreshForecastSlots() {
  for (const overlay of activeOverlays()) {
    if (!overlay.timeStep || !overlay.tiles?.length) continue;
    const source = state.map?.getSource?.(overlayLayerIds(overlay)[0]);
    if (typeof source?.setTiles !== 'function' || !Array.isArray(source.tiles)) continue;
    const tiles = overlay.tiles.map((template) => withForecastTime(template, overlay));
    if (tiles.join('\n') !== source.tiles.join('\n')) source.setTiles(tiles);
  }
}

/**
 * Show which build is running, at the foot of the panel.
 *
 * "The changes did not appear" has been the single most expensive question in
 * this project, and every time it was ambiguous between three causes: the
 * deploy did not run, it ran somewhere the site is not served from, or the
 * browser is still holding old JavaScript. Printing the commit in the app makes
 * the third one answerable at a glance and the other two answerable by
 * comparison — no view-source, no deployed.txt, no guessing.
 *
 * Silently absent when there is no deployed.txt, which is the normal state for
 * a local checkout.
 */
async function takeNewerBuild() {
  // Hand over to the waiting service worker first. Reloading without this
  // comes back controlled by the old worker, still serving the old cache, and
  // the button appears to do nothing.
  await applyServiceWorkerUpdate();
  // `true` forces a fetch past the cache in the engines that still honour it,
  // and is harmless in the ones that do not.
  globalThis.location.reload(true);
}

function newerBuildButton() {
  return el('button', {
    class: 'build-newer', type: 'button',
    text: 'A newer build is available — reload',
    onclick: takeNewerBuild,
  });
}

/**
 * Offer the newer build, however it was noticed: a box at the foot of the
 * screen with a link to what changed (lib/update-notice.js), and the line at
 * the foot of the panel, which stays after the box is put away.
 */
function offerNewerBuild() {
  offerUpdate({ update: takeNewerBuild, parent: dom.toasts || undefined });
  if (!dom.buildStamp || document.querySelector('.build-newer')) return;
  dom.buildStamp.after(newerBuildButton());
  dom.buildStamp.hidden = false;
}

/**
 * Say so when the page is running code older than what is deployed.
 *
 * GitHub Pages serves HTML with a ten-minute cache and there is no way to set
 * headers on it, so for a window after every deploy a hard refresh still
 * returns the previous page — and because the asset URLs are content-hashed,
 * stale HTML pins the entire bundle. Twice in one afternoon that looked exactly
 * like a deploy that had not run, and both times it was answered by reading
 * deployed.txt by hand.
 *
 * `window.ABMAP_BUILD` comes from a cache-busted script, so a stale page holds
 * the old fingerprint; build.json is fetched with no store, so it holds the
 * current one. They disagree only when the page is behind. The service worker
 * reports the same thing by a different route, through `offerNewerBuild`.
 */
async function checkForNewerBuild() {
  const running = globalThis.ABMAP_BUILD;
  if (!running || !dom.buildStamp) return;

  try {
    const response = await fetch('build.json', { cache: 'no-store' });
    if (!response.ok) return;
    const { build } = await response.json();
    if (!build) return;
    // Current, and new to this device: it has just been updated, so say what
    // changed. Only when current, because a stale page is not an update.
    if (build === running) {
      if (arrivedOnNewBuild(running)) noteUpdated({ parent: dom.toasts || undefined });
      return;
    }

    offerNewerBuild();
  } catch {
    // Offline, or no build.json because this is a source checkout rather than
    // a built package. Neither is worth saying anything about.
  }
}

/*
 * Where the build line's clock is read.
 *
 * Fixed to Indiana rather than the reader's own zone, because the only
 * question this line answers is "is the thing I am looking at the thing that
 * was just published", and that is asked against the publisher's clock. A
 * phone in another timezone showing its own local time makes two numbers that
 * have to be reconciled before they mean anything.
 */
const BUILD_ZONE = 'America/Indiana/Indianapolis';

function buildTime(value) {
  // deployed.txt writes "2026-08-26 14:10:17Z"; build.json writes ISO. The
  // space form is not required to parse, and does not in every engine.
  const date = new Date(String(value || '').trim().replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: BUILD_ZONE,
      year: 'numeric', month: 'short', day: 'numeric',
      hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    }).format(date);
  } catch {
    // An engine without that zone in its database. Better the raw stamp than
    // an empty line.
    return date.toISOString().replace('T', ' ').slice(0, 16) + 'Z';
  }
}

async function renderBuildStamp() {
  if (!dom.buildStamp) return;

  const show = (id, when, version = '') => {
    const stamp = buildTime(when);
    // The app's version first, where there is one: it is what the store page
    // and Play Console call this build. The website has none.
    const text = [version && `version ${version}`, id && `build ${id}`, stamp].filter(Boolean).join(' · ');
    if (!text) return false;
    dom.buildStamp.textContent = text;
    dom.buildStamp.hidden = false;
    return true;
  };

  try {
    const response = await fetch('deployed.txt', { cache: 'no-cache' });
    if (response.ok) {
      const fields = Object.fromEntries(
        (await response.text()).split('\n')
          .map((line) => line.split(':').map((part) => part.trim()))
          .filter((pair) => pair.length >= 2)
          .map(([key, ...rest]) => [key, rest.join(':').trim()]),
      );

      const commit = (fields.commit || '').slice(0, 7);
      if (commit || fields.built) {
        // Also in the console, so it can be read from a screenshot of the
        // console or copied into a bug report without hunting for it.
        console.info(`[build] ${Object.entries(fields).map(([k, v]) => `${k}=${v}`).join(' ')}`);
        dom.buildStamp.title = Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n');
        if (show(commit, fields.built)) return;
      }
    }
  } catch {
    // Offline, or a build with no deployed.txt — which is every app build.
  }

  /*
   * The fallback the app always has. build.json is written by build-dist for
   * every build, so the line appears inside the Capacitor shell too, where
   * there is no deployed.txt and this used to render nothing at all.
   */
  try {
    const response = await fetch('build.json', { cache: 'no-store' });
    if (!response.ok) return;
    const { build, built, version } = await response.json();
    show(build, built, version);
  } catch {
    // A source checkout rather than a built package. Nothing to say.
  }
}

/**
 * Report what the road data actually contains, on demand.
 *
 * Exposed as `abmapRoadFields()` in the browser console. It exists because the
 * two worst mistakes in this project were both the same mistake: guessing what
 * a data source called something instead of looking. Agency field names were
 * guessed and matched nothing; USGS sub-layer indices were guessed and drew
 * fire stations.
 *
 * Route shields were the next thing that needed it, and the answer is in:
 * asking the Tilequery API what Mapbox puts on KY 677 returned
 * `shield=circle-white`, not the documented `us-state`. Mapbox names a shield
 * by the shape a state's marker resembles. Two rounds of guessing preceded
 * one round of asking.
 */
/**
 * Why the route markers look the way they do.
 *
 * `abmapShields()` in the browser console. "The shields are all generic" has
 * four distinct causes and they are invisible from each other: the state was
 * never resolved, the images for that state were never registered, the layer is
 * still asking for the previous state's image, or the design genuinely has no
 * blank and fell back to the drawing. This says which.
 */
function exposeShieldInspector() {
  globalThis.abmapShields = async () => {
    const centre = state.map?.getCenter?.();
    const place = centre
      ? await reverseGeocode([centre.lng, centre.lat], { provider: lookup() }).catch((error) => ({ error }))
      : null;

    const design = stateDesign(state.shieldState);
    const wanted = [2, 3, 4].map((length) => shieldImageId(design, length));
    const layer = state.map?.getLayer?.('road-shield');
    const asking = JSON.stringify(layer?.layout?.['icon-image'] || null);

    return {
      state: state.shieldState || '(never resolved)',
      /*
       * The state the layers are actually drawing, as opposed to the one above
       * that the geocoder reported. These differing is the whole of the bug
       * that made every marker generic, and it was invisible until this line
       * existed: the state was right, the images were right, and the layers
       * were still asking for the design from before anything was known.
       */
      drawnFor: state.shieldsDrawnFor || '(never applied)',
      // What the registrar last managed, and what it could not. An empty
      // `trouble` with the right state and a layer still drawing nothing is a
      // different fault from a registration that threw.
      registration: shieldRegistrationReport(),
      // How much patience the self-healer has left. Zero with images still
      // missing is the state that used to be permanent.
      healing: (() => {
        const missing = shieldImageIds({ state: state.shieldState })
          .filter((id) => !state.map?.hasImage?.(id));
        return { stillMissing: missing.length, examples: missing.slice(0, 3) };
      })(),
      /*
       * The markers on screen that belong to some other state.
       *
       * Everything above this line asks about one state - the one under the
       * map centre - because that is the only one the registrar was ever told
       * to prepare. Under the Protomaps schema that assumption is wrong: a
       * road names its own network, so the style can ask for any of the fifty
       * markers, and a view spanning a border asks for two.
       *
       * Which made this inspector blind to exactly the case it would be opened
       * for. Illinois and Indiana either side of the Wabash, the centre in
       * Illinois, Indiana's routes drawing a generic box: `stillMissing` above
       * counted only Illinois ids, found none missing, and reported health.
       *
       * This is the same blindness the enumeration had once before - it left
       * out the state marker entirely, so every check written against it
       * missed the shields the feature exists for. Twice is a pattern, so it
       * is called out by name here rather than fixed quietly.
       */
      elsewhere: (() => {
        const map = state.map;
        if (!map?.hasImage) return '(no map)';
        const mine = stateDesign(state.shieldState);
        const gaps = [];
        for (const code of statesWithShields()) {
          const design = `st-${code}`;
          if (design === mine) continue;
          const absent = [2, 3, 4]
            .map((length) => shieldImageId(design, length))
            .filter((id) => !map.hasImage(id));
          if (absent.length) gaps.push(`${design} (${absent.length}/3)`);
        }
        return {
          /*
           * Not a fault on its own. The healer makes a marker the moment the
           * style asks for one, so a state with no images is simply a state
           * nothing on screen has asked about yet. It matters when a shield is
           * visibly generic and its state is listed here.
           */
          note: 'absent is normal until something on screen asks; compare against what you can see',
          statesWithNoMarkerReady: gaps.length,
          examples: gaps.slice(0, 6),
        };
      })(),
      geocoder: place?.error ? `failed: ${place.error.message}` : place ? `ok, ${place.regionCode || 'no region'}` : 'no answer',
      design,
      hasBlank: hasShieldBlank(design, 2),
      imagesRegistered: wanted.filter((id) => state.map?.hasImage?.(id)),
      imagesMissing: wanted.filter((id) => !state.map?.hasImage?.(id)),
      // The design the layer is currently naming, which is the one thing that
      // decides what is drawn. If this says `state` while `design` says
      // `st-KY`, the update never reached the layer.
      layerAsksFor: asking.length > 240 ? `${asking.slice(0, 240)}…` : asking,
    };
  };
}

/**
 * Why an overlay is not on the screen.
 *
 * `abmapOverlays()` in the console. A switched-on overlay drawing nothing has
 * several causes that are indistinguishable from the outside: the layer was
 * never added, the source is empty because the view is below the layer's zoom
 * floor, the service answered with no features because there genuinely are
 * none there, or the request failed. This says which.
 */
function exposeOverlayInspector() {
  globalThis.abmapOverlays = () => {
    if (!styleReady()) return 'The map style is still loading — try again in a moment.';

    const zoom = Number((state.map.getZoom?.() ?? 0).toFixed(1));
    const rows = [];

    for (const overlay of OVERLAYS) {
      // `visible` is the field the rest of the app keys on; there is no `on`.
      const entry = state.overlays.get(overlay.id);
      if (!entry?.visible) continue;

      const ids = overlayLayerIds(overlay);
      const live = ids.filter((id) => state.map.getLayer(id));
      const source = state.map.getSource(ids[0]);
      const kind = overlay.query ? (overlay.query.points ? 'points' : 'shapes') : 'raster';

      rows.push({
        id: overlay.id,
        kind,
        layersOnMap: live.length ? live : 'none — the switch is on but nothing was added',
        minzoom: overlay.query?.minzoom ?? null,
        belowZoomFloor: overlay.query?.minzoom ? zoom < overlay.query.minzoom : false,
        features: source?._data?.features?.length
          ?? source?._d?.features?.length
          ?? (kind === 'raster' ? 'n/a — raster' : 'unknown'),
        lastFetch: lastPointFetch.get(overlay.id) || (kind === 'points' ? 'never ran' : 'n/a'),
      });
    }

    return {
      zoom,
      basemap: state.basemapId,
      switchedOn: rows.length ? rows : 'nothing is switched on',
    };
  };
}

/**
 * The map itself, on the console.
 *
 * The four inspectors below answer specific questions, and they were written
 * one at a time as those questions came up. The question that had no inspector
 * was the broadest one — "is anything drawing at all, and from where" — and it
 * is the one that matters when the map is empty, because at that point every
 * narrower inspector answers "no roads on screen" and none of them says why.
 *
 * Exposing the instance is also what lets tools/check-site.mjs read the live
 * site: the sources it declares, whether each one loaded, and what is actually
 * rendered. That check is the only thing in this repo that sees the whole
 * stack at the real origin, and it needs a handle on the map to do it.
 */
function exposeMap() {
  globalThis.abmapMap = state.map;
}

function exposeRoadInspector() {
  globalThis.abmapRoadFields = () => {
    if (!styleReady()) return 'The map style is still loading — try again in a moment.';

    const layers = state.map.getStyle().layers
      .filter((layer) => layer['source-layer'] === 'road')
      .map((layer) => layer.id)
      .filter((id) => state.map.getLayer(id));

    if (!layers.length) return 'No road layers in the current style — switch to Byways Topo.';

    const features = state.map.queryRenderedFeatures({ layers });
    const shields = new Map();
    for (const feature of features) {
      const props = feature.properties || {};
      if (!props.ref) continue;
      const key = props.shield || '(no shield field)';
      if (!shields.has(key)) shields.set(key, new Set());
      shields.get(key).add(`${props.ref} [${props.class}]`);
    }

    if (!shields.size) return 'No numbered roads on screen — pan to a highway and try again.';

    /*
     * Both halves of "why is there no shield here".
     *
     * A shield needs the data to carry `shield`/`ref`/`reflen` AND the image
     * the expression builds from them to be registered AND the symbol to
     * survive collision against every other label. Each half fails silently and
     * looks identical from the outside — a road with no marker on it — so
     * asking the map which one it is beats guessing, twice over now.
     */
    const shieldLayer = state.map.getLayer('road-shield');
    const wanted = new Map();
    for (const feature of features) {
      const props = feature.properties || {};
      if (!props.ref) continue;
      const id = shieldImageIdFor(props.shield, props.reflen, state.shieldState);
      wanted.set(id, (wanted.get(id) || 0) + 1);
    }

    const missing = [...wanted.keys()].filter((id) => !state.map.hasImage?.(id));
    const drawn = shieldLayer ? state.map.queryRenderedFeatures({ layers: ['road-shield'] }).length : 0;

    return {
      zoom: Number(state.map.getZoom().toFixed(1)),
      roadsOnScreen: features.length,
      shieldLayerPresent: !!shieldLayer,
      shieldsDrawn: drawn,
      imagesWanted: Object.fromEntries(wanted),
      imagesMissing: missing.length ? missing : 'none — every image the data asks for is registered',
      verdict: !shieldLayer ? 'No shield layer — switch to Byways Topo.'
        : missing.length ? 'Images are missing; the numbers will draw without markers.'
          : drawn ? 'Shields are being drawn.'
            : 'Images are fine and nothing is drawn — the symbols are losing collisions.',
      shieldValues: Object.fromEntries(
        [...shields].map(([shield, refs]) => [shield, [...refs].slice(0, 8)]),
      ),
      allFieldsOnOneRoad: features.find((f) => f.properties?.ref)?.properties || null,
    };
  };
}

/**
 * Keep the GL canvas the same size as its container.
 *
 * GL sizes its drawing buffer when the map is created and, depending on engine
 * version, may not notice the container changing afterwards. When it misses
 * one, the canvas keeps its old dimensions and the difference shows as a dead
 * band along an edge where the map simply stops — no error, and easy to read
 * as a CSS problem when it is not one.
 *
 * A ResizeObserver on the container catches every cause at once: the window,
 * the panel opening, browser chrome retracting on a phone, a font loading and
 * shifting the header.
 */
function keepMapSized() {
  const container = state.map.getContainer?.();
  const resize = () => { try { state.map.resize(); } catch { /* torn down */ } };

  if (container && typeof ResizeObserver === 'function') {
    new ResizeObserver(resize).observe(container);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  // One more after layout settles, for the case where the observer is not
  // available and the first frame was measured too early.
  setTimeout(resize, 250);
}

/**
 * Follow which state the map is over, and swap the route shields to match.
 *
 * State route markers differ per state — California's green spade, Utah's
 * beehive, Pennsylvania's keystone — but the road data does not reliably say
 * which state a road is in. Where the map is looking does, and a marker that
 * matches the state you are panning through is correct everywhere except within
 * a few miles of a border, which is a good trade for markers that are otherwise
 * all identical rectangles.
 *
 * Debounced, cached by the geocoder, and skipped entirely when the state has
 * not changed — so panning around one state costs nothing after the first
 * lookup.
 */
function trackShieldState() {
  let timer = null;

  state.map.on('moveend', () => {
    clearTimeout(timer);
    timer = setTimeout(refreshShieldState, 600);
  });

  /*
   * A style load rebuilds every layer from `bywaysStyle`, which is built with
   * no state in it — so the markers come back generic even though the state is
   * known and its images are registered. Forgetting what was drawn is what
   * makes the next pass re-apply it.
   */
  state.map.on('style.load', () => {
    state.shieldsDrawnFor = '';
    applyShieldState();
  });

  /*
   * The one that guarantees convergence.
   *
   * Everything above is an attempt that can arrive too early — the geocoder
   * before the style, a style load before its layers. `idle` fires after every
   * render settles, so whatever the order was, the last word is a comparison of
   * two strings and, if they differ, one more attempt. It costs a string
   * compare per idle and it is the difference between markers that are right
   * and markers that are right if the timing happened to work out.
   */
  state.map.on('idle', () => {
    if (state.shieldsDrawnFor !== state.shieldState) applyShieldState();
    healShieldImages();
  });

  refreshShieldState();
}

/**
 * Put back any shield image that is missing, whatever took it.
 *
 * A shield whose image is absent does not vanish — GL drops the icon and keeps
 * the number, so the road ends up labelled with a bare "70" floating on it.
 * That has now been reported three times, and each round chased a different
 * cause: registration running before the style was up, a style swap discarding
 * every registered image, a blank that failed to load. All three are real and
 * all three are fixed, and the symptom came back anyway.
 *
 * So this stops asking why. Every settled frame, compare the images the current
 * state could ask for against the ones the map has, and re-register if any are
 * gone. It is a set difference over about fifteen strings — cheap enough to run
 * on every idle, and it converges no matter which of the causes is responsible
 * or whether it is one nobody has thought of yet.
 *
 * The counter is not a retry limit, it is a loop guard: if an image cannot be
 * created at all, re-registering it every frame forever would be a busy loop
 * that never fixes anything.
 */
let shieldHealAt = 0;
function healShieldImages(now = Date.now()) {
  if (!styleReady() || !state.map.getLayer('road-shield')) return;

  const wanted = shieldImageIds({ state: state.shieldState });
  const missing = wanted.filter((id) => !state.map.hasImage?.(id));
  if (!missing.length) return;

  /*
   * Rate-limited, never abandoned — and the difference matters.
   *
   * The first version of this counted settled frames where anything was
   * missing and gave up after twelve. Two thirds of these images are PNG sign
   * blanks fetched over the network, so for the first second after
   * registration they are all legitimately absent, and `idle` fires several
   * times a second: the budget was gone before the first blank landed, and the
   * healer was dead for the rest of the page's life. Whatever had registered
   * by then kept working until something was lost, which is precisely "it was
   * working for a while".
   *
   * Counting successes instead of failures would fix that case and still leave
   * the shape wrong. Any cap means a page that has been open long enough, or
   * unlucky enough, stops repairing itself — and this is the one thing on the
   * map with no other line of defence, because a missing image fails silently.
   *
   * What the cap was really protecting against is re-registering on every
   * frame, so that is what this limits. Once a second at most, forever.
   */
  if (now - shieldHealAt < HEAL_INTERVAL) return;
  shieldHealAt = now;

  console.warn(`[shields] ${missing.length} image(s) missing (${missing.slice(0, 3).join(', ')}) — re-registering.`);
  registerShieldImages(state.map, { state: state.shieldState, base: assetBase() });
}

const HEAL_INTERVAL = 1000;

/**
 * Point the shield layers at a state's markers.
 *
 * Idempotent and safe to call at any time: it reports whether it managed it,
 * and records success so the caller above knows not to keep trying. Returning
 * false is normal — it means the style is not up yet — and the `idle` listener
 * will come back.
 */
function applyShieldState(code = state.shieldState) {
  if (!styleReady() || !state.map.getLayer('road-shield')) return false;

  /*
   * Registering the images belongs here, behind the same guard as the layout.
   *
   * It used to run in the geocoder callback with no guard at all, which is the
   * same too-early problem the layout had and was fixed for — except that
   * `addImage` on a style that is not up throws, and the registrar swallowed
   * it. So the state resolved, the layer was pointed at that state's markers,
   * and the markers themselves were never added: the national shields drew
   * because they come from PNGs that arrive later and land after the style is
   * ready, and every drawn state marker was silently absent. "The shields do
   * not show on the state level", exactly.
   *
   * Idempotent — it skips any image the map already has — so the `idle` loop
   * that retries the layout now retries the images with it, and the two can no
   * longer end up in different states.
   */
  registerShieldImages(state.map, { state: code, base: assetBase() });

  try {
    // Every shield layer, not just the plain one. The two halves of a
    // concurrency carry a sideways shift the plain shield does not, so what to
    // set on each is decided in byways-style.js beside the layers themselves —
    // updating only 'road-shield' left the halves showing the previous state's
    // marker after a border crossing.
    for (const update of shieldLayerUpdates(code, { schema: schemaFor(basemapById(state.basemapId)) })) {
      if (!state.map.getLayer(update.id)) continue;
      for (const [property, value] of Object.entries(update.layout)) {
        state.map.setLayoutProperty(update.id, property, value);
      }
      for (const [property, value] of Object.entries(update.paint)) {
        state.map.setPaintProperty(update.id, property, value);
      }
    }
  } catch (error) {
    console.warn('[shields] could not update:', error.message);
    return false;
  }

  state.shieldsDrawnFor = code;
  return true;
}

/** One pass: where are we, and do the markers match it? */
async function refreshShieldState() {
  const centre = state.map.getCenter();
  /*
   * Asked about the middle of a cell about five kilometres across, not about
   * the exact centre. The geocoder's cache is keyed to ten metres, so every pan
   * used to be a fresh request - billed, on Mapbox, and on Photon a service
   * that asks to be used fairly - for an answer ("which state") that changes
   * only at a border. A border is already where this is allowed to be wrong.
   */
  const cell = (degrees) => Math.round(degrees * 20) / 20;
  const place = await reverseGeocode([cell(centre.lng), cell(centre.lat)], { provider: lookup() })
    .catch(() => null);
  const code = place?.regionCode || '';
  if (!code) return;

  /*
   * Knowing the state is not the same as having drawn it. The early return used
   * to be `code === state.shieldState`, which meant the first lookup consumed
   * the only chance to apply it: the answer came back before the vector style
   * had built `road-shield`, the layout update was skipped, and every later
   * pass returned here — leaving correctly registered state images that nothing
   * on the map ever asked for. Panning inside one state could never recover.
   */
  if (code === state.shieldState && state.shieldsDrawnFor === code) return;

  state.shieldState = code;
  state.shieldStateName = place?.regionName || '';

  /*
   * The shields first, and everything else after.
   *
   * The panel work below used to run before this, which meant anything it threw
   * took the shields with it — the images would be registered and the layers
   * would still be asking for the previous state's, so every marker on the map
   * stayed generic with nothing in the console to say why. The two have nothing
   * to do with each other and no longer share a failure.
   */
  applyShieldState(code);

  // The layer list carries a group for whichever state the map is over, and the
  // state's own layers come off the map at the line and back on inside it.
  // Separately fenced: a panel that will not draw is not a reason for the
  // markers on the map to be wrong.
  try {
    syncStateOverlays();
    renderLayersTab();
  } catch (error) {
    console.warn('[layers] could not follow the state:', error.message);
  }
}

/**
 * Re-ask the queried overlays once the map has settled.
 *
 * Debounced rather than per-frame: these are bounding-box queries against
 * somebody else's server, and a pan across three states should be one request
 * at the end of it rather than forty on the way.
 */
/**
 * Redraw the sky when the view changes scale.
 *
 * The drawing is sized to what is on screen, so zooming out without redrawing
 * leaves a ring a centimetre across in the middle of a state, and zooming in
 * leaves it off the edge. Only when the size has actually moved by a fifth,
 * because a pan at one zoom draws the identical picture in the same place and
 * recomputing a hundred sun and moon positions for it is work for nothing.
 */
function trackSkyScale() {
  let drawnAt = 0;
  let timer = null;

  state.map.on('moveend', () => {
    if (!state.lightLines) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const reach = skyReach();
      if (drawnAt && Math.abs(reach - drawnAt) / drawnAt < 0.2) return;
      drawnAt = reach;
      refreshLightLines();
    }, 200);
  });
}

/**
 * "Nearest the middle of the map" means the middle now, not where it was
 * when the tab was drawn. Re-sorted when the map stops, and only while the
 * list is on screen in that order - a resort nobody can see is a redraw for
 * nothing on every pan.
 */
function trackNearestWaypoints() {
  state.map.on('moveend', () => {
    if (state.waypointSort !== 'nearest') return;
    if (dom.tabPanels?.waypoints?.hidden || dom.panel?.hidden) return;
    renderWaypointsTab();
  });
}

function trackQueryOverlays() {
  // Which floors the view was above last time, so the panel is only rebuilt
  // when one is actually crossed rather than on every pan.
  let floorsMet = '';
  state.map.on('moveend', () => {
    // One debounce, in scheduleQueryOverlay. A second one here would only
    // make the answer later.
    refreshQueryOverlays();

    const zoom = state.map.getZoom?.() ?? 0;
    const met = inScopeOverlays()
      .filter((entry) => entry.query?.minzoom)
      .map((entry) => `${entry.id}:${zoom >= entry.query.minzoom ? 1 : 0}`)
      .join(',');
    if (met !== floorsMet) {
      floorsMet = met;
      renderLayersTab();
    }
  });
}

/**
 * Report why saved waypoints are or are not on the map.
 *
 * `abmapWaypointStatus()` in the browser console. "Waypoints do not show" has
 * at least six distinct causes — nothing saved, the folder hidden, the data
 * never reaching the source, the layers missing after a style swap, the pin
 * images not registered, or the pins simply being off screen — and they look
 * identical from the outside. This separates them in one call rather than one
 * round trip each.
 */
function exposeWaypointInspector() {
  /*
   * What every trip folder thinks it is.
   *
   * "The trip did not stand down" has three distinct causes — the window is
   * not actually over, the app already stood it down once, or the folder was
   * switched back on by hand — and they look identical from the outside.
   */
  globalThis.abmapTrips = () => state.folders.list()
    .filter((folder) => folder.trip)
    .map((folder) => ({
      name: folder.name,
      from: folder.trip.from,
      to: folder.trip.to,
      retired: folder.trip.retired,
      visible: folder.visible,
      standing: tripStanding(folder.trip)?.state || null,
      items: folder.items.length,
    }));

  globalThis.abmapWaypointStatus = () => {
    const folders = state.folders.list();
    const saved = folders.reduce((sum, folder) => sum + folder.items.length, 0);
    const visible = folders.filter((folder) => folder.visible);

    const report = {
      foldersSaved: folders.length,
      waypointsSaved: saved,
      foldersVisible: visible.length,
      hiddenFolders: folders.filter((f) => !f.visible).map((f) => f.name),
      storageWorking: Boolean(state.folders.storage),
    };

    if (!styleReady()) return { ...report, map: 'the style is still loading' };

    const source = state.map.getSource(FOLDER_SOURCE);
    const data = state.folders.toGeoJSON({ visibleOnly: true });
    const layers = FOLDER_LAYERS.filter((id) => state.map.getLayer(id));
    const images = PIN_ICONS.filter((icon) => state.map.hasImage?.(pinImageId(icon.id))).length;

    // Off-screen is the most common answer and the least alarming one, so say
    // it plainly rather than leaving "everything looks fine" as the verdict.
    const bounds = state.map.getBounds();
    const inView = data.features.filter((feature) => {
      const [lon, lat] = feature.geometry?.coordinates || [];
      return Number.isFinite(lon) && lon >= bounds.getWest() && lon <= bounds.getEast()
        && lat >= bounds.getSouth() && lat <= bounds.getNorth();
    }).length;

    return {
      ...report,
      sourceExists: Boolean(source && state.map.getSource(FOLDER_PIN_SOURCE)),
      featuresForTheMap: data.features.length,
      featuresInView: inView,
      layersPresent: `${layers.length} of ${FOLDER_LAYERS.length}`,
      missingLayers: FOLDER_LAYERS.filter((id) => !state.map.getLayer(id)),
      pinImagesRegistered: images,
      basemap: state.basemapId,
      verdict: saved === 0 ? 'nothing is saved yet'
        : !visible.length ? 'every folder is switched off in the Folders tab'
          : !source ? 'the map has no folder source — a style swap did not finish'
            : layers.length < FOLDER_LAYERS.length ? 'some pin layers are missing'
              : !images ? 'pin images are not registered'
                : inView === 0 ? 'they are saved and drawn, but none are in the current view'
                  : 'everything checks out — pins should be visible',
    };
  };
}

/**
 * Generate any icon the style asks for and cannot find.
 *
 * A symbol layer whose `icon-image` names an image the map does not have draws
 * the label and silently omits the icon — which is exactly what happened to the
 * route shields after switching basemaps and back: numbers with no shield
 * behind them, and nothing in the console. Registering images on style load is
 * correct but racy, because the style can ask for one before, or after, or
 * during that registration.
 *
 * This closes the race from the other end. GL tells us the id it wanted; we
 * make it and hand it over. Nothing the style can name is now unavailable.
 */
function healMissingImages() {
  state.map.on('styleimagemissing', (event) => {
    const id = event?.id;
    if (!id || state.map.hasImage?.(id)) return;

    try {
      /*
       * Drawn now, photographed later.
       *
       * The drawing is synchronous and the sign blank is a PNG that has to be
       * fetched. It used to wait for the PNG and draw only if there was none,
       * which left GL with nothing at the moment it asked - so it logged
       * "could not be loaded" for every shield on screen, and a phone's
       * console filled with warnings about a thing that was about to work.
       * Answering in the same tick with the drawing keeps GL quiet and puts a
       * marker on the road a frame earlier; the blank replaces it on arrival.
       */
      if (id.startsWith('abmap-shield-')) {
        const drawn = rasterizeShieldById(id, { pixelRatio: 2 });
        if (drawn) state.map.addImage(id, drawn, { pixelRatio: 2 });
        loadShieldBlank(state.map, id, { base: assetBase(), replace: true }).catch(() => {});
        return;
      }

      let data = null;
      if (id.startsWith(CLUSTER_IMAGE_PREFIX)) {
        data = rasterizeClusterBadge(id.slice(CLUSTER_IMAGE_PREFIX.length), { pixelRatio: 2 });
      } else if (id.startsWith('pin-')) {
        data = rasterizePinIcon(id.slice('pin-'.length), { pixelRatio: 2 });
      } else if (id === STORM_ARROW_IMAGE) {
        data = rasterizeStormArrow({ pixelRatio: 2 });
      }

      if (data) {
        state.map.addImage(id, data, { pixelRatio: 2 });
        return;
      }
      // Worth one line: an id we cannot build means the style and this file
      // disagree about what exists, which is a bug rather than a hiccup.
      console.warn(`[map] the style asked for an image nothing can build: ${id}`);
    } catch (error) {
      console.warn(`[map] could not build image ${id}:`, error.message);
    }
  });
}

/**
 * Ask where freshly imported waypoints should go.
 *
 * The drop zone has always carried a destination picker, but it sits above the
 * button you just used and defaults to leaving everything loose on the map — so
 * the common path was importing a file, seeing the waypoints, and having
 * nothing saved. Pointing at the control in a toast does not help, because the
 * moment you care about the choice is after the import, not before it.
 *
 * Dismissing is a real answer: features stay loaded and visible either way, and
 * the file can be filed later from the drop zone.
 */
/**
 * What filing takes out of an open file: the waypoints, and the tracks and
 * routes with them.
 *
 * Tracks used to stay behind on the file's layer, which meant a GPX imported
 * on the phone reached the laptop as its pins only - the drive itself never
 * synced, and was gone from the phone too once the app closed, since open
 * files are not kept. Areas stay: a folder is a list of places and ways,
 * and a boundary polygon is neither.
 */
const FILED_KINDS = new Set(['waypoint', 'track', 'route']);

function filedFeaturesOf(entry) {
  return entry.doc.geojson.features
    .filter((feature) => FILED_KINDS.has(feature.properties.kind))
    .map((feature) => ({ ...feature, properties: { ...feature.properties, sourceName: entry.name } }));
}

/** "12 waypoints and 2 tracks", for the prompt and the toast. */
function describeFiling(entries) {
  let waypoints = 0;
  let lines = 0;
  for (const entry of entries) {
    for (const feature of entry.doc.geojson.features) {
      const kind = feature.properties.kind;
      if (kind === 'waypoint') waypoints += 1;
      else if (kind === 'track' || kind === 'route') lines += 1;
    }
  }
  const parts = [];
  if (waypoints) parts.push(`${waypoints} waypoint${waypoints === 1 ? '' : 's'}`);
  if (lines) parts.push(`${lines} track${lines === 1 ? '' : 's'}`);
  return parts.join(' and ') || 'nothing';
}

function askWhereToFile(entries) {
  if (!dom.importAsk || !entries.length) return;

  const close = () => { dom.importAsk.hidden = true; dom.importAsk.replaceChildren(); };

  const fileInto = (folderId) => {
    let added = 0;
    for (const entry of entries) {
      const result = state.folders.addFeatures(folderId, filedFeaturesOf(entry));
      added += result.added;
      markFiled(entry);
    }
    const folder = state.folders.get(folderId);
    toast(`Filed ${added} item${added === 1 ? '' : 's'} into “${folder.name}”.`, { tone: 'ok' });
    close();
    openTab('folders');
  };

  const folders = sortedFolders();
  const names = entries.map((entry) => entry.name).join(', ');

  const select = folders.length
    ? el('select', { class: 'import-ask-select', 'aria-label': 'Folder to file into' },
      folderOptions())
    : null;

  dom.importAsk.replaceChildren(el('div', { class: 'import-ask-card' }, [
    el('h2', { class: 'import-ask-title', text: `${describeFiling(entries)} from ${names}` }),
    el('p', { class: 'import-ask-text', text: 'Where should these go? A folder keeps them, and syncs them if you are signed in.' }),
    el('div', { class: 'import-ask-actions' }, [
      el('button', {
        class: 'button button-primary button-small', type: 'button',
        text: folders.length ? 'New folder' : 'Save to a new folder',
        onclick: () => {
          const name = window.prompt('Name the new folder', entries[0].name) ;
          if (name === null) return;
          fileInto(state.folders.create(name.trim() || entries[0].name).id);
        },
      }),
      select,
      select ? el('button', {
        class: 'button button-secondary button-small', type: 'button', text: 'Add to this folder',
        onclick: () => fileInto(select.value),
      }) : null,
      el('button', {
        class: 'button button-ghost button-small', type: 'button', text: 'Leave on the map',
        onclick: close,
      }),
    ]),
  ]));
  dom.importAsk.hidden = false;
}

/**
 * Put our layers back whenever the map has lost them.
 *
 * A backstop, not the mechanism. The mechanism is the build at startup and the
 * rebuild in setBasemap, and it has now been broken three times in ways that
 * were invisible from the outside — a deferral waiting on an event that had
 * already fired, a style diff that silently skips the event entirely, and a
 * first load that waited for every tile before adding anything (see
 * styleParsed). The first two left saved pins gone with the console clean;
 * the third was caught here, on every first load, which is the point of this.
 *
 * So this watches for the state that should be impossible — a loaded style with
 * no folder source — and repairs it. If the mechanism works, this never fires.
 * If it breaks again for a fourth reason, the user sees a redraw instead of an
 * empty map, and the console says it happened. tools/smoke.mjs fails if it
 * fires on a plain first load.
 */
function keepAppLayersAlive() {
  // One look queued at a time, and none while a repair is running: the
  // repair's own image registrations fire styledata, and each of those
  // queueing another repair would be a loop that never yields.
  let pending = false;

  const repair = () => {
    try {
      if (!styleReady()) return;
      if (state.map.getSource(FOLDER_SOURCE) && state.map.getSource(FOLDER_PIN_SOURCE)) return;

      console.warn('[map] the app layers went missing after a style change; rebuilding them.');
      try {
        addAppLayers();
        for (const entry of state.documents.values()) addDocumentLayers(entry);
        applyVisibility();
        addFolderLayers();
        refreshFolderData();
        refreshRegionData();
        refreshLightLines();
        registerShieldImages(state.map, { state: state.shieldState, base: assetBase() });
      } catch (error) {
        console.error('[map] rebuild failed:', error.message);
      }
    } finally {
      pending = false;
    }
  };

  /*
   * Looked at after the event, not inside it, for two reasons. Mapbox GL fires
   * styledata from the middle of a frame, where adding a layer breaks symbol
   * placement (see whenStyleParsed). And the styledata that comes with a newly
   * parsed style fires just before 'style.load', whose handler in setBasemap
   * is about to do the rebuild properly; by the time a microtask runs, it has.
   */
  const check = () => {
    if (pending) return;
    pending = true;
    queueMicrotask(repair);
  };

  state.map.on('styledata', check);
  state.map.on('idle', check);
}

/**
 * Units and display, behind one button.
 *
 * This was a single mi/ft toggle, which answered the one conversion question
 * somebody had thought of. Distance and temperature are different questions
 * with different answers — miles and Celsius is a perfectly ordinary pair — so
 * they are separate rows, and both are remembered.
 */
/*
 * Everything that is a preference rather than a place, in one menu.
 *
 * Each row reads and writes for itself. It used to be `state[setting.key]` on
 * the way out and a ternary picking a storage key on the way in, which worked
 * for exactly the two rows that lived in this app's own state object and had
 * nowhere to put a third that does not - the theme, which is stored by the
 * shared header code and read by two other pages.
 */
const SETTINGS = [
  /*
   * Short on the button, spelled out beside it.
   *
   * "Miles / feet" and "Kilometers / meters" filled a phone's width and said
   * nothing "mi / ft" does not. The full words go on the tooltip and the
   * accessible name, which is where a screen reader looks and a thumb does
   * not.
   */
  {
    label: 'Distance and elevation',
    options: [
      { value: 'imperial', label: 'mi / ft', title: 'Miles and feet' },
      { value: 'metric', label: 'km / m', title: 'Kilometers and meters' },
    ],
    read: () => state.units,
    write: (value) => { state.units = value; rememberSetting('units', value); applyUnits(); },
  },
  {
    label: 'Temperature',
    options: [
      { value: 'F', label: '°F', title: 'Fahrenheit' },
      { value: 'C', label: '°C', title: 'Celsius' },
    ],
    read: () => state.temperature,
    write: (value) => { state.temperature = value; rememberSetting('temp', value); applyUnits(); },
  },
  /*
   * Three choices, not a toggle.
   *
   * The header carried a sun-or-moon button that flipped between light and
   * dark and, once pressed, could never hand the decision back to the phone.
   * Most people set their phone to switch at dusk and want an app to follow,
   * which is the default here and was previously a state you could only return
   * to by clearing site data.
   *
   * Drawn as marks rather than words: a phone, a sun, a moon. The word is
   * still there, as the tooltip and the accessible name.
   */
  {
    label: 'Theme',
    options: [
      { value: 'system', icon: icons.device, title: 'System' },
      { value: 'light', icon: icons.sun, title: 'Light' },
      { value: 'dark', icon: icons.moon, title: 'Dark' },
    ],
    read: readTheme,
    write: setTheme,
  },
  // Home page or map, on this device - and the map where it was left.
  startRow({ camera: cameraNow }),
];

/*
 * The sign-in panel and the gear, both built by shared modules now.
 *
 * Held here because renderAccount() and the menu's paint both reach for them,
 * and because they are created at different moments: the panel when the
 * account exists, the menu when the header is wired.
 */
let accountPanel = null;
let settingsMenu = null;

function wireSettingsMenu() {
  /*
   * The rows are the map's own: units and a temperature scale mean nothing on
   * the help page, so they are passed from here rather than lived in the
   * shared module.
   *
   * The purchase panel used to be passed the same way and for the same stated
   * reason - that a checkout is begun and returned to here. It is not the
   * reason any more: lib/checkout-return.js finishes one on whichever page it
   * landed on, and the account page offers the same panel. This still passes
   * it because the map builds its own menu, not because it is the only page
   * that can.
   */
  settingsMenu = wireSharedSettingsMenu({
    rows: SETTINGS,
    accountPanel: () => accountPanel,
    account: () => state.account || null,
    planExtra: (plan) => upgradePlanBlock(plan, { account: state.account, toast }),
    // Which build this is, under Privacy, Terms and Help: where somebody
    // looks for the small print, and out of the panel, where it took a line
    // at the foot of every tab for something almost nobody needs.
    footer: () => dom.buildInfo || null,
  });
}



/**
 * Everything about taking the map away with you, behind one control.
 *
 * It used to be three separate things: a download button in the header, a
 * camera beside it, and an "Offline regions" section at the foot of the Layers
 * tab — below eleven basemaps and five overlay groups, which is the same as
 * not being there. They answer one question and now live in one place.
 */
function wireOfflineMenu() {
  const trigger = document.getElementById('offline-trigger');
  const drop = document.getElementById('offline-panel');
  const menu = document.getElementById('offline-menu');
  if (!trigger || !drop) return;

  const setOpen = (open) => {
    drop.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    // A region being set by hand is previewed on the map; shutting the panel
    // is leaving it, and the outline must not stay behind looking saved.
    if (!open && state.regionHand) {
      state.regionHand = false;
      state.regionDraft = null;
      refreshRegionData();
    }
    // Rendered on open rather than kept live: the region list is the only
    // thing in here that changes, and nobody is watching it while it is shut.
    if (open) renderOfflineTab();
  };
  // Drawing a region happens on the map, which is behind this panel: the draw
  // mode shuts it to get at the map and opens it again with the result.
  dom.openOffline = setOpen;

  trigger.addEventListener('click', (event) => {
    event.stopPropagation();
    setOpen(drop.hidden);
  });
  document.addEventListener('click', (event) => {
    if (drop.hidden) return;
    if (!menu?.contains(event.target)) setOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !drop.hidden) { setOpen(false); trigger.focus(); }
  });
  drop.addEventListener('click', (event) => event.stopPropagation());
}

/** Redraw everything that shows a number with a unit on it. */
function applyUnits() {
  // The scale bar is the map's own control and cannot be re-configured in
  // place, so it is replaced rather than told.
  if (state.scaleControl && state.map) {
    try {
      state.map.removeControl(state.scaleControl);
      state.scaleControl = new state.gl.ScaleControl({
        unit: state.units === 'metric' ? 'metric' : 'imperial',
      });
      state.map.addControl(state.scaleControl, 'bottom-left');
    } catch {
      // A control that will not come off is not worth failing a click over.
    }
  }
  renderMapsTab();
  renderDetailsTab();
  writeURL();
}

/* ---------------- collapsible detail sections ---------------- */

/**
 * Which detail sections the reader has opened.
 *
 * The Details panel grew from a few coordinate rows into eight sections — pin,
 * coordinates, elevation, sun and moon, land, weather, notes, photos — and a
 * panel you scroll past is a panel you stop reading. Which of those matters is
 * personal and stable: a photographer wants sun and moon open every time, and
 * someone planning a drive never wants it. So the choice is remembered rather
 * than reset with each pin.
 *
 * Stored as the OPEN set, and it used to be the closed one. Everything open
 * until folded away made the panel arrive as a page of headings and bodies
 * that had to be scrolled past to reach the next heading - which is the thing
 * the sections were added to prevent. Shut by default, the whole list of what
 * this app knows about a place is one screen, and opening one is a tap.
 *
 * The key changed with the meaning, on purpose: the stored value is a list of
 * section ids either way, so an old list of closed sections read as a list of
 * open ones would come back exactly inverted for anybody who had set a
 * preference, and nothing about the value's shape would say so.
 */
function readOpenSections() {
  try {
    const raw = globalThis.localStorage?.getItem(DETAIL_SECTIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    // A browser refusing storage, or a corrupt value, is expected and survivable.
    // Anything else is a bug being hidden — which is exactly what happened when
    // this catch was bare, so it says so now.
    if (!(error instanceof SyntaxError) && error.name !== 'SecurityError') {
      console.warn('[details] could not read the remembered sections:', error.message);
    }
    return [];
  }
}

function rememberOpenSections() {
  try {
    globalThis.localStorage?.setItem(
      DETAIL_SECTIONS_KEY,
      JSON.stringify([...state.openDetailSections]),
    );
  } catch {
    // Storage refused; the preference lasts for this session only.
  }
}

/**
 * Wrap a details-panel section so it can be folded away.
 *
 * `id` is what is remembered, so it has to be stable — not the pin's name.
 */
function collapsibleSection(id, title, buildBody, { count = '', icon = '' } = {}) {
  const open = state.openDetailSections.has(id);

  const section = el('details', {
    class: 'detail-block',
    open,
    // `<details open>` queues a toggle event when the attribute is set, and it
    // is dispatched after this listener is attached — so every open section
    // reports a "change" it never had, once per render. Those agree with what
    // we already believe, so ignoring them costs nothing and saves a storage
    // write per section per pin.
    ontoggle: (event) => {
      const nowOpen = Boolean(event.target.open);
      if (nowOpen === state.openDetailSections.has(id)) return;
      if (nowOpen) state.openDetailSections.add(id);
      else state.openDetailSections.delete(id);
      rememberOpenSections();
    },
  }, [
    el('summary', { class: 'detail-block-summary' }, [
      // A panel of eight stacked headings reads as one wall of small capitals.
      // A mark per section gives the eye somewhere to land, and turns "where is
      // the weather" into a glance rather than a read.
      icon ? el('span', { class: 'detail-block-mark', html: icon }) : null,
      el('span', { text: title }),
      count ? el('span', { class: 'count', text: count }) : null,
    ]),
  ]);

  const body = el('div', { class: 'detail-block-body' });
  section.append(body);
  buildBody(body);
  return section;
}

/* ---------------- sun and moon ---------------- */

const clockTime = (date) => (date
  ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  : '—');

/** "1h 47m", or "38m" when there is no hour to speak of. */
function formatSpan(minutes) {
  if (!Number.isFinite(minutes) || minutes <= 0) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}

/**
 * A moon drawn at the phase it is actually at.
 *
 * The terminator is an ellipse, not a straight edge — that is the whole
 * difference between a moon and a Pac-Man — so the lit part is a half disc
 * plus or minus an ellipse whose width tracks the illuminated fraction.
 */
function moonGlyph({ phase, fraction }) {
  const size = 34;
  const r = 15;
  const cx = 17;
  const cy = 17;

  // Which limb is lit: waxing moons are lit on the right in the northern sky.
  const waxing = phase < 0.5;
  const sweepOuter = waxing ? 1 : 0;
  // The terminator bows one way before quarter and the other way after.
  const bulge = Math.abs(2 * fraction - 1) * r;
  const sweepInner = (fraction > 0.5) === waxing ? 1 : 0;

  const lit = `M ${cx} ${cy - r} A ${r} ${r} 0 0 ${sweepOuter} ${cx} ${cy + r} `
    + `A ${bulge.toFixed(2)} ${r} 0 0 ${sweepInner} ${cx} ${cy - r} Z`;

  return `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--moon-dark)"/>
    <path d="${lit}" fill="var(--moon-lit)"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--moon-edge)" stroke-width="1"/>
  </svg>`;
}

/**
 * Sun, moon and the light between them.
 *
 * This replaces a two-row sunrise/sunset table. The rows were true and nearly
 * useless: the times that decide a photograph are the ones either side of them
 * — when blue hour starts, how long golden hour lasts, whether the moon will be
 * up and how much of it will be lit.
 *
 * All of it is arithmetic on the device. It works with no signal, which is the
 * condition under which someone is standing on a ridge deciding whether to wait.
 */
function skySection(position) {
  const [lon, lat] = position;
  const date = new Date();
  const sun = sunTimes(date, lat, lon);
  const phases = lightPhases(date, lat, lon);

  let section = null;
  // No date beside the heading. Everything under it is about tonight, the bar
  // says so in times, and a date in the header only invited the question of
  // whether it could be changed — which it cannot.
  const outer = collapsibleSection('sky', 'Photography', (body) => { section = body; }, {
    icon: icons.camera,
  });

  if (sun.polar) {
    section.append(el('p', {
      class: 'hint', style: 'margin:0 0 10px',
      text: sun.polar === 'day'
        ? 'The sun does not set here today — midnight sun.'
        : 'The sun does not rise here today — polar night.',
    }));
  }

  section.append(dayBar(phases, date));
  section.append(lightHero(sun, phases, lat, lon));
  section.append(...skyPanels(position, date, phases));

  return outer;
}

/**
 * The day as a bar: night, twilight, golden, daylight, and back.
 */
function dayBar(phases, date) {
  if (!phases.length) return el('div');

  const first = phases[0].from.valueOf();
  const last = phases[phases.length - 1].to.valueOf();
  const total = last - first || 1;

  const bar = el('div', { class: 'sky-bar' }, phases.map((phase) => el('span', {
    class: `sky-band is-${phase.id.replace('-pm', '')}`,
    style: `flex:${((phase.to - phase.from) / total) * 100}`,
    title: `${phase.name} · ${clockTime(phase.from)}–${clockTime(phase.to)} · ${formatSpan(phase.minutes)}`,
  })));

  // Where we are in the day, so the bar reads as "now" rather than a diagram:
  // an arrow above the bar, pointing down at the moment.
  const elapsed = (date.valueOf() - first) / total;
  if (elapsed >= 0 && elapsed <= 1) {
    bar.append(el('span', {
      class: 'sky-now', style: `left:${elapsed * 100}%`, title: `Now, ${clockTime(date)}`,
      html: '<svg viewBox="0 0 12 13" aria-hidden="true"><path d="M4.5 0h3v6.5H11L6 13 1 6.5h3.5z"/></svg>',
    }));
  }

  return el('div', {}, [
    bar,
    el('div', { class: 'sky-bar-ends' }, [
      el('span', { text: clockTime(phases[0].from) }),
      el('span', { text: clockTime(phases[phases.length - 1].to) }),
    ]),
  ]);
}

/**
 * The four times worth setting an alarm for, on two lines over a sky wash.
 *
 * The wash is the same device the weather card uses, and for the same reason:
 * the panel should read before the text does. Here it runs dawn-warm on the
 * left to dusk-blue on the right, so the two halves are the two ends of the
 * day without needing to be labelled as such.
 */
function lightHero(sun, phases, lat, lon) {
  const bearing = (when) => (when ? `${Math.round(sunPosition(when, lat, lon).azimuth)}°` : '');
  const golden = phases.filter((phase) => phase.id.startsWith('golden'));
  const blue = phases.filter((phase) => phase.id.startsWith('blue'));
  const evening = (list) => (list.length ? list[list.length - 1] : null);

  const goldenPM = evening(golden);
  const bluePM = evening(blue);

  const half = (kind, glyph, label, time, note) => el('div', { class: `light-half is-${kind}` }, [
    el('span', { class: 'light-glyph', html: glyph }),
    el('div', { class: 'light-text' }, [
      el('div', { class: 'light-label', text: label }),
      el('div', { class: 'light-time', text: time }),
      note ? el('div', { class: 'light-note', text: note }) : null,
    ]),
  ]);

  return el('div', { class: 'light-hero' }, [
    el('div', { class: 'light-row' }, [
      half('rise', sunGlyph('rise'), 'Sunrise', clockTime(sun.sunrise), bearing(sun.sunrise)),
      half('set', sunGlyph('set'), 'Sunset', clockTime(sun.sunset), bearing(sun.sunset)),
    ]),
    el('div', { class: 'light-row is-secondary' }, [
      half('golden', sunGlyph('golden'), 'Golden hour',
        goldenPM ? formatSpan(goldenPM.minutes) : '—',
        goldenPM ? `${clockTime(goldenPM.from)}–${clockTime(goldenPM.to)}` : ''),
      half('blue', sunGlyph('blue'), 'Blue hour',
        bluePM ? formatSpan(bluePM.minutes) : '—',
        bluePM ? `${clockTime(bluePM.from)}–${clockTime(bluePM.to)}` : ''),
    ]),
  ]);
}

/** Small sun/horizon marks for the hero. Drawn, not typed — no glyph coverage. */
function sunGlyph(kind) {
  const disc = kind === 'blue' ? '#5b82b5' : kind === 'golden' ? '#f0a500' : '#f5b942';
  const rays = kind === 'rise' || kind === 'set';
  const spokes = rays
    ? [0, 45, 90, 135, 180, 225, 270, 315]
      .map((angle) => {
        const rad = angle * Math.PI / 180;
        const x1 = 12 + Math.cos(rad) * 7.5;
        const y1 = 12 + Math.sin(rad) * 7.5;
        const x2 = 12 + Math.cos(rad) * 10.5;
        const y2 = 12 + Math.sin(rad) * 10.5;
        return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"
                 stroke="${disc}" stroke-width="1.6" stroke-linecap="round"/>`;
      }).join('')
    : '';

  const horizon = kind === 'rise' || kind === 'set'
    ? '<line x1="1" y1="17" x2="23" y2="17" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".55"/>'
    : '';
  const arrow = kind === 'rise'
    ? '<path d="M12 22.5 L12 19 M10 20.6 L12 18.6 L14 20.6" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    : kind === 'set'
      ? '<path d="M12 18.6 L12 22.2 M10 20.4 L12 22.4 L14 20.4" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
      : '';

  return `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
    ${spokes}
    <circle cx="12" cy="12" r="${rays ? 5.4 : 6.4}" fill="${disc}"/>
    ${horizon}${arrow}
  </svg>`;
}

/* ---------------- the four sky panels ---------------- */

/**
 * Twilight, moon, Milky Way and map lines, each behind its own button.
 *
 * These used to be a text dropdown, an always-open card and a lone button
 * respectively — three different affordances for four things that are all
 * "more detail about the sky here". One row of buttons, one box below, and
 * which box you had open is remembered, because a photographer who cares about
 * the moon cares about it at every pin.
 */
function skyPanels(position, date, phases) {
  const [lon, lat] = position;
  const open = state.skyPanel;

  /*
   * An icon on each, because the row is now six wide.
   *
   * Four text labels fitted a 320px panel; six wrap, and a wrapped tab strip
   * reads as two rows of unrelated buttons. The glyph carries the recognition
   * and lets the words shrink — and each is the shape that thing is drawn as
   * everywhere else: a sun for the light phases, a moon, the band for the
   * Milky Way, an arch for the aurora, a shadowed disc for an eclipse, a pin
   * for the one that puts all of them on the map at once.
   */
  const tabs = [
    { id: 'twilight', label: 'Light', icon: icons.sun },
    { id: 'moon', label: `Moon ${Math.round(moonIllumination(date).fraction * 100)}%`, icon: icons.moon },
    { id: 'milkyway', label: 'Milky Way', icon: icons.galaxy },
    { id: 'aurora', label: 'Aurora', icon: icons.aurora },
    { id: 'eclipse', label: 'Eclipse', icon: icons.eclipse },
    /*
     * Fog belongs beside the light, not in the weather card.
     *
     * It is the one weather that is a subject rather than an obstacle - a
     * valley filling at dawn is the reason to be standing there - and it is
     * decided by the same night that decides everything else on this row. It
     * is also the one that will spoil a drive, which is why the freezing case
     * is called out rather than left as a temperature.
     */
    { id: 'fog', label: 'Fog', icon: icons.cloud },
    /*
     * The one tab that is a switch rather than a page.
     *
     * It used to be "On the map", which stopped telling the tabs apart once
     * every one of them drew on the map. And it used to open a panel with a
     * button in it that did the obvious thing — two presses to reach the only
     * thing the tab is for. Opening it draws; closing it stops.
     */
    { id: 'lines', label: 'Draw', icon: icons.pin, draws: 'sky' },
  ];

  const row = el('div', { class: 'sky-tabs' }, tabs.map((tab) => el('button', {
    class: `sky-tab${open === tab.id ? ' is-open' : ''}`,
    type: 'button',
    'aria-expanded': open === tab.id ? 'true' : 'false',
    // The label stays in the markup rather than becoming a title, so the tabs
    // are still readable to a screen reader and still findable by their words.
    html: `<span class="sky-tab-icon">${tab.icon}</span><span class="sky-tab-text">${tab.label}</span>`,
    onclick: () => {
      const opening = open !== tab.id;
      state.skyPanel = opening ? tab.id : '';
      rememberSkyPanel();
      /*
       * A tab that draws does it on the way in and undoes it on the way out —
       * including when the way out is another tab, which owns the map next.
       *
       * `toggleLightLines` is a toggle, so it is only called when it would
       * change something: called on a re-render it would switch the drawing
       * back off under a panel still saying it is on.
       */
      if (tab.draws) setSkyDrawing(position, date, tab.draws, opening);
      else if (tabs.find((entry) => entry.id === open)?.draws) {
        setSkyDrawing(position, date, 'sky', false);
      }
      renderDetailsTab();
    },
  })));

  const body = el('div', { class: 'sky-panel' });
  if (open === 'twilight') twilightPanel(body, position, phases, date);
  else if (open === 'moon') moonPanel(body, position, date);
  else if (open === 'milkyway') milkyWayPanel(body, position, date);
  else if (open === 'aurora') auroraPanel(body, [lon, lat]);
  else if (open === 'eclipse') eclipsePanel(body, position, date);
  else if (open === 'fog') fogPanel(body, position, date);
  else if (open === 'lines') linesPanel(body, position, date);

  return open ? [row, body] : [row];
}

/**
 * The next few lunar eclipses, and whether this spot will see them.
 *
 * The times are the same everywhere — a lunar eclipse is the moon crossing one
 * shadow, so the whole planet watching it is watching the same instant. What
 * differs from place to place is only whether the moon is above the horizon,
 * which is the line that turns a date in a table into a reason to drive
 * somewhere.
 */
const longDate = (when) => when.toLocaleDateString(undefined, {
  weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
});

function eclipsePanel(body, position, date) {
  const [lon, lat] = position;
  const eclipses = lunarEclipses(date, { count: 4 });
  if (!eclipses.length) {
    body.append(el('p', { class: 'hint', text: 'No lunar eclipse in the next dozen years, which cannot be right — please report this.' }));
    return;
  }

  const [next, ...later] = eclipses;
  const visible = eclipseVisibility(next, lat, lon);
  const covered = Math.round(Math.max(0, next.umbralMagnitude) * 100);

  /*
   * The headline card, built like the weather's.
   *
   * Same shape for the same reason: a wash you read before any of the words,
   * one number at size, and the sentence under it. The wash here is the colour
   * the moon actually goes — copper for a total, barely touched for a
   * penumbral — so a glance at the tab says what kind of night it is.
   */
  body.append(el('div', { class: `eclipse-now is-${next.kind}` }, [
    eclipseDiagram(next, { size: 54 }),
    el('div', { class: 'eclipse-now-text' }, [
      el('div', { class: 'eclipse-when', text: longDate(next.greatest) }),
      el('div', { class: 'eclipse-headline', text: next.kind === 'total' ? 'Total' : `${covered}%` }),
      el('div', { class: 'eclipse-short', text: `${next.kind} lunar eclipse, greatest at ${clockTime(next.greatest)}` }),
    ]),
  ]));

  /*
   * The stages as a strip, the way four days of weather are a strip.
   *
   * Each chip draws the moon where it actually is at that moment — the offset
   * along the chord is sqrt(d^2 - gamma^2), so the bite grows and shrinks
   * across the row and the sequence reads without a word of it.
   */
  const stages = next.kind === 'penumbral'
    ? [['Enters', next.penumbral.from], ['Greatest', next.greatest], ['Leaves', next.penumbral.to]]
    : next.kind === 'total'
      ? [['First bite', next.partial.from], ['Total', next.total.from], ['Greatest', next.greatest],
        ['Total ends', next.total.to], ['Last bite', next.partial.to]]
      : [['Enters', next.penumbral.from], ['First bite', next.partial.from], ['Greatest', next.greatest],
        ['Last bite', next.partial.to], ['Leaves', next.penumbral.to]];

  body.append(el('div', { class: 'eclipse-strip' }, stages.map(([label, when]) => {
    const moon = moonPosition(when, lat, lon);
    return el('div', { class: `eclipse-chip${moon.altitude > 0 ? '' : ' is-down'}` }, [
      el('span', { class: 'eclipse-chip-when', text: label }),
      eclipseDiagram(next, { size: 28, at: when, plain: true }),
      el('span', { class: 'eclipse-chip-time', text: clockTime(when) }),
      el('span', {
        class: 'eclipse-chip-alt',
        // Per stage, not overall: an eclipse can begin below the horizon and
        // finish well up, and the half you can see is the half worth an alarm.
        text: moon.altitude > 0 ? `${Math.round(moon.altitude)}° up` : 'below',
      }),
    ]);
  })));

  body.append(el('p', { class: `eclipse-verdict is-${visible.state}`, text: visible.text }));
  body.append(eclipseMapToggle(position, next, visible));
  body.append(el('p', { class: 'source-note', text: describeEclipse(next) }));

  if (later.length) {
    body.append(el('p', { class: 'eclipse-later-title', text: 'After that' }));
    body.append(el('ul', { class: 'eclipse-later' }, later.map((entry) => el('li', {}, [
      el('span', { class: `eclipse-dot is-${entry.kind}` }),
      el('span', { class: 'eclipse-later-when', text: longDate(entry.greatest) }),
      el('span', { class: 'eclipse-later-kind', text: entry.kind }),
    ]))));
  }
}

/**
 * Put the eclipse on the map, and a slider across it.
 *
 * The strip above says when; this says where to stand and which way to face,
 * which is the half a table cannot answer — the moon will be 40° further west
 * by the time it leaves the shadow, and whether that is over the ridge behind
 * you is a question about this valley.
 *
 * It is the same control the other four sky tabs carry, given the eclipse's
 * own window instead of a night's, so switching it on replaces whatever was
 * drawn rather than layering another six spokes over it.
 */
function eclipseMapToggle(position, eclipse, visible) {
  if (visible.state === 'no') {
    return el('p', {
      class: 'hint', style: 'margin:0 0 10px',
      text: 'Nothing to draw here — the moon is below the horizon for the whole eclipse.',
    });
  }

  /*
   * Three marks, not five.
   *
   * The strip names every contact because it has a row per chip. The slider
   * has one track a few hundred pixels wide, and five labels along it overlap
   * into an unreadable smear — so it takes the outer bounds of the deepest
   * phase and the moment of greatest eclipse, in the strip's own words.
   */
  const deep = eclipse.total || eclipse.partial;
  const marks = [
    deep ? { at: deep.from.valueOf(), label: eclipse.total ? 'total' : 'first bite' } : null,
    { at: eclipse.greatest.valueOf(), label: 'greatest' },
    deep ? { at: deep.to.valueOf(), label: eclipse.total ? 'total ends' : 'last bite' } : null,
  ].filter(Boolean);

  return mapToggle(position, eclipse.greatest, 'eclipse', {
    on: 'Draw the eclipse on the map',
    off: 'Hide the eclipse',
    span: {
      label: 'Eclipse',
      // The whole event, outer shadow to outer shadow: the partial phase is
      // what you photograph, but the moon is already dimming before it and the
      // slider should not stop short of what the strip above lists.
      window: eclipse.penumbral || eclipse.partial || {
        from: new Date(eclipse.greatest.valueOf() - 3600e3),
        to: new Date(eclipse.greatest.valueOf() + 3600e3),
      },
      peak: eclipse.greatest,
      marks,
      empty: '',
    },
  });
}

/** Whether this place can see it, said as a sentence rather than a flag. */
function eclipseVisibility(eclipse, lat, lon) {
  const stages = [eclipse.penumbral?.from, eclipse.partial?.from, eclipse.greatest,
    eclipse.partial?.to, eclipse.penumbral?.to].filter(Boolean);
  const up = stages.filter((when) => moonPosition(when, lat, lon).altitude > 0);

  if (!up.length) {
    return { state: 'no', text: 'Not from here — the moon is below the horizon for all of it.' };
  }
  if (up.length === stages.length) {
    const peak = Math.round(moonPosition(eclipse.greatest, lat, lon).altitude);
    return { state: 'yes', text: `Visible from here, start to finish, with the moon ${peak}° up at greatest.` };
  }
  const peak = moonPosition(eclipse.greatest, lat, lon).altitude;
  return {
    state: 'part',
    text: peak > 0
      ? 'Partly visible from here — the moon rises or sets during the eclipse, but it is up for the deepest part.'
      : 'Only the edges of it from here — the moon is below the horizon at greatest eclipse.',
  };
}

/**
 * The moon against the shadow, drawn to scale.
 *
 * Distances are in earth radii, which is what gamma and the shadow radii are
 * already in, so the picture is the arithmetic rather than an impression of
 * it: a grazing eclipse looks grazing and a deep one looks deep.
 */
let eclipseClipId = 0;

/**
 * The moon's face, with the earth's shadow across it.
 *
 * The first version drew the two shadow circles with the moon as a dot inside
 * them — a diagram of the geometry rather than a picture of the event, and at
 * 28px an unreadable one. This draws what you would actually see: the lit disc,
 * the curved edge of the umbra crossing it, and the shadowed part gone copper.
 *
 * The curve falls out for free by clipping the shadow circle to the moon disc,
 * which is also why it is correct rather than stylised — the terminator during
 * an eclipse IS an arc of the umbra, and that is the detail that tells a lunar
 * eclipse apart from a crescent moon.
 *
 * Everything is scaled to moon radii, so the moon fills the frame at any size
 * and the shadow is as big relative to it as it really is: about 2.7 times the
 * moon's own radius, which is why totality lasts an hour.
 */
function eclipseDiagram(eclipse, { size = 78, at = null, plain = false } = {}) {
  const shape = shadowGeometry(eclipse);
  const moonRadius = size * 0.34;
  const perRadius = moonRadius / shape.moon;   // pixels per earth radius
  const cx = size / 2;
  const cy = size / 2;

  /*
   * How far the shadow's axis is from the moon's centre at this moment.
   *
   * At a contact that distance is the contact distance itself; between them
   * the closest approach is gamma. The along-track leg is the remaining side
   * of that right triangle, signed by whether the moment is before or after
   * greatest so a row of these reads left to right.
   */
  let along = 0;
  if (at) {
    const ms = Math.abs(at.getTime() - eclipse.greatest.getTime()) / 60000;
    const near = (phase, radius) => (phase && Math.abs(ms - phase.minutes / 2) < 0.5 ? radius : null);
    const contact = near(eclipse.total, shape.umbra - shape.moon)
      ?? near(eclipse.partial, shape.umbra + shape.moon)
      ?? near(eclipse.penumbral, shape.penumbra + shape.moon)
      ?? Math.abs(eclipse.gamma);
    const leg = Math.sqrt(Math.max(0, contact * contact - eclipse.gamma * eclipse.gamma));
    along = at < eclipse.greatest ? -leg : leg;
  }

  /*
   * The shadow moves and the moon stays put.
   *
   * The opposite of the physics — the moon is what travels — and the right way
   * round for a picture of the moon, which is the thing being looked at. Left
   * to right, because in the moon's own frame that is the way the shadow goes:
   * the moon runs east into it, so the eastern limb is bitten first and the
   * shadow finishes on the other side.
   */
  const shadowX = (cx + along * perRadius).toFixed(2);
  const shadowY = (cy + eclipse.gamma * perRadius).toFixed(2);
  const clip = `eclipse-clip-${eclipseClipId += 1}`;

  return el('div', {
    class: `eclipse-diagram${plain ? ' is-plain' : ''}`,
    html: `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="${eclipse.kind} lunar eclipse">
      <defs><clipPath id="${clip}"><circle cx="${cx}" cy="${cy}" r="${moonRadius.toFixed(2)}"/></clipPath></defs>
      <circle cx="${cx}" cy="${cy}" r="${moonRadius.toFixed(2)}" class="eclipse-face"/>
      <g clip-path="url(#${clip})">
        <circle cx="${shadowX}" cy="${shadowY}" r="${(shape.penumbra * perRadius).toFixed(2)}" class="eclipse-penumbra"/>
        <circle cx="${shadowX}" cy="${shadowY}" r="${(shape.umbra * perRadius).toFixed(2)}" class="eclipse-umbra"/>
      </g>
      <circle cx="${cx}" cy="${cy}" r="${moonRadius.toFixed(2)}" class="eclipse-rim"/>
    </svg>`,
  });
}

function twilightPanel(body, position, phases, date) {
  const [lon, lat] = position;
  const now = sunPosition(date, lat, lon);

  body.append(el('div', { class: 'sky-phases' }, phases.map((phase) => el('div', { class: 'sky-phase' }, [
    el('span', { class: `sky-swatch is-${phase.id.replace('-pm', '')}` }),
    el('span', { class: 'sky-phase-name', text: phase.name }),
    el('span', { class: 'sky-phase-time', text: `${clockTime(phase.from)}–${clockTime(phase.to)}` }),
    el('span', { class: 'sky-phase-span', text: formatSpan(phase.minutes) }),
  ]))));

  body.append(el('p', {
    class: 'source-note',
    text: `Sun now ${now.altitude > 0 ? `${Math.round(now.altitude)}° up` : `${Math.round(-now.altitude)}° below the horizon`}, `
      + `bearing ${Math.round(now.azimuth)}°.`,
  }));

  body.append(mapToggle(position, date, 'sun', {
    on: 'Draw the sun on the map',
    off: 'Hide the sun',
  }));
}

function moonPanel(body, position, date) {
  const [lon, lat] = position;
  const moon = moonTimes(date, lat, lon);
  const illumination = moonIllumination(date);
  const moonNow = moonPosition(date, lat, lon);
  const percent = Math.round(illumination.fraction * 100);

  body.append(el('div', { class: 'moon-card' }, [
    el('span', { class: 'moon-face', html: moonGlyph(illumination) }),
    el('div', { class: 'moon-text' }, [
      el('div', { class: 'moon-name', text: illumination.name }),
      el('div', { class: 'moon-meta', text: `${percent}% lit · ${illumination.waxing ? 'waxing' : 'waning'}` }),
      el('div', {
        class: 'moon-meta',
        text: moon.alwaysUp ? 'Up all day'
          : moon.alwaysDown ? 'Below the horizon all day'
            : `Rises ${clockTime(moon.rise)} · sets ${clockTime(moon.set)}`,
      }),
      el('div', {
        class: 'moon-meta',
        text: moonNow.altitude > 0
          ? `Up now, ${Math.round(moonNow.altitude)}° at ${Math.round(moonNow.azimuth)}°`
          : 'Below the horizon now',
      }),
    ]),
  ]));

  /*
   * Which way the phase is going is what decides whether to shoot this week or
   * next, and it is the one thing a percentage alone cannot tell you.
   *
   * `phase` runs 0 at new through 0.5 at full and back to 1, so the distance to
   * either is just the gap around that circle times a synodic month.
   */
  const SYNODIC_DAYS = 29.53;
  const ahead = (target) => Math.max(1, Math.round(((target - illumination.phase + 1) % 1) * SYNODIC_DAYS));
  body.append(el('p', {
    class: 'source-note',
    text: illumination.waxing
      ? `Brighter each night — full in about ${ahead(0.5)} days.`
      : `Darker each night — new moon in about ${ahead(0)} days.`,
  }));

  body.append(mapToggle(position, date, 'moon', {
    on: 'Draw the moon on the map',
    off: 'Hide the moon',
  }));
}

/**
 * The galactic core: whether it is up, when, how high, and which nights.
 *
 * The altitude ceiling is stated first and deliberately. From the continental
 * US the core never climbs more than about 25° above the southern horizon, and
 * a panel that quietly listed no times above that would read as broken rather
 * than as astronomy.
 */
function milkyWayPanel(body, position, date) {
  const [lon, lat] = position;
  const night = milkyWayNight(date, lat, lon);

  if (!night.possible) {
    body.append(el('p', { class: 'hint', style: 'margin:0', text: capitalise(night.reason) }));
    if (night.maxAltitude > 5) body.append(nextCoreNight(date, lat, lon));
    return;
  }

  /*
   * The headline is the chance of actually seeing it, which needs cloud cover,
   * which needs the network. So the card is built from the astronomy first —
   * moon and window, known instantly and offline — and refined when the
   * forecast lands. It never shows a percentage it cannot stand behind: with
   * no cloud data it reports the moon and says that is all it knows.
   */
  const hero = el('div', { class: 'core-hero' });
  body.append(hero);
  renderCoreHero(hero, night, null);

  const nights = el('div');
  const cloudReady = skyCover([lon, lat]).then(
    (result) => (result.ok ? result.hours : null),
    () => null,
  );

  cloudReady.then((cover) => {
    if (hero.isConnected) renderCoreHero(hero, night, cover);
    if (nights.isConnected) nights.replaceChildren(bestNightsList(date, lat, lon, cover));
  });

  body.append(shootingWindow(night));

  // High in the panel rather than under the month-ahead table: this is the
  // action, and everything below it is the reasoning. At the bottom of a panel
  // this long it would be found by accident or not at all.
  body.append(mapToggle(position, date, 'core', {
    on: 'Draw the Milky Way on the map',
    off: 'Hide the Milky Way',
  }));

  /*
   * What the verdict above was worked out from, in named rows.
   *
   * Filled twice, like the hero: the two astronomical ones are known instantly
   * and offline, and cloud arrives with the forecast or does not arrive.
   */
  const ingredients = el('div', { class: 'core-rows core-ingredients' });
  const fillIngredients = (cover) => {
    const scored = nightQuality(night, cover);
    const moonLine = night.moonless && night.moonless.minutes < night.window.minutes
      ? `up part of it · ${Math.round(night.moon.fraction * 100)}% lit`
      : `${Math.round(night.moon.fraction * 100)}% lit`;
    const shown = [
      ['Dark for', formatSpan(night.window.minutes)],
      ['Moon', moonLine],
      ['Cloud', scored.cloudCover === null ? 'not forecast yet' : `${scored.cloudCover}%`],
    ];
    ingredients.replaceChildren(...shown.map(([label, value]) => el('div', { class: 'core-row' }, [
      el('span', { class: 'core-row-label', text: label }),
      el('span', { class: 'core-row-value', text: value }),
    ])));
  };
  fillIngredients(null);
  cloudReady.then((cover) => {
    if (ingredients.isConnected) fillIngredients(cover);
  });
  body.append(ingredients);

  const moonPercent = Math.round(night.moon.fraction * 100);
  const transitDiffers = night.windowPeak
    && Math.abs(night.windowPeak.altitude - night.transitAltitude) > 0.6;
  const cap = night.marks.length ? night.marks[night.marks.length - 1].percent : 0;

  const rows = [
    night.arcPeak
      ? ['Most of the band up', `${Math.round(night.arcPeak.fraction * 100)}% at ${clockTime(night.arcPeak.when)}`]
      : null,
    night.windowPeak
      ? ['Core highest, in the dark', `${clockTime(night.windowPeak.when)} · ${Math.round(night.windowPeak.altitude)}° at ${Math.round(night.windowPeak.azimuth)}°`]
      : null,
    transitDiffers || !night.windowPeak
      ? ['Core transits', `${clockTime(night.transit)} · ${Math.round(night.transitAltitude)}° at ${Math.round(night.transitAzimuth)}° — before dark`]
      : null,
    ['Astronomical dark', night.dark ? `${clockTime(night.dark.from)} – ${clockTime(night.dark.to)}` : '—'],
    ['Moon', `${moonPercent}% · ${night.moon.name.toLowerCase()}`],
    cap && cap < 100
      ? ['Ceiling here', 'the southern end of the band never clears the horizon from this latitude']
      : null,
  ].filter(Boolean);

  body.append(el('div', { class: 'core-rows' }, rows.map(([label, value]) => el('div', { class: 'core-row' }, [
    el('span', { class: 'core-row-label', text: label }),
    el('span', { class: 'core-row-value', text: value }),
  ]))));

  if (night.marks.length) {
    body.append(el('div', { class: 'core-marks' }, [
      el('div', { class: 'core-marks-label', text: 'Band above the horizon' }),
      ...night.marks.map((mark) => el('span', {
        class: 'core-mark',
        text: `${mark.percent}% from ${clockTime(mark.rising)} to ${clockTime(mark.falling)}`,
      })),
    ]));
  }

  body.append(el('p', {
    class: 'source-note',
    text: 'Percentages are how much of the bright core region — Scorpius and Sagittarius through'
      + ' to Aquila — is above the horizon. That depends on the angle the band makes with the'
      + ' horizon, not just how high its center is.',
  }));

  nights.append(bestNightsList(date, lat, lon, null));
  body.append(nights);
}

/**
 * The headline card: how likely you are to see it, and when.
 *
 * Rebuilt in place rather than patched, because the moon-only version and the
 * moon-and-cloud version say different things in different words and stitching
 * one into the other would leave stale text behind.
 */
function renderCoreHero(hero, night, cover) {
  const quality = nightQuality(night, cover);
  const percent = quality.score === null ? null : Math.round(quality.score * 100);

  const band = percent === null ? 'unknown'
    : percent >= 75 ? 'good' : percent >= 30 ? 'fair' : 'poor';
  hero.className = `core-hero is-${band}`;

  const when = quality.best || night.moonless || night.window;

  /*
   * The verdict and the window, and nothing else.
   *
   * The three ingredients behind the verdict - how long it is dark, how much
   * moon is up, how much cloud - used to run under it as one dot-separated
   * line. Three numbers in a row read as a readout to be parsed rather than an
   * answer, on the one card whose whole job is to say whether tonight is worth
   * it. They are below now, as named rows, under the button that draws the
   * band.
   */
  hero.replaceChildren(
    el('div', { class: 'core-headline' }, [
      el('div', { class: 'core-verdict', text: quality.verdict }),
      el('div', { class: 'core-window', text: `${clockTime(when.from)} – ${clockTime(when.to)}` }),
    ]),
    percent === null
      ? el('div', { class: 'core-peak' }, [
        el('div', { class: 'core-peak-value', text: `${Math.round((night.arcPeak?.fraction || 0) * 100)}%` }),
        el('div', { class: 'core-peak-note', text: 'of the band up' }),
      ])
      : el('div', { class: 'core-peak' }, [
        el('div', { class: 'core-peak-value', text: `${percent}%` }),
        el('div', { class: 'core-peak-note', text: 'sky quality' }),
      ]),
  );
}

/**
 * When to actually press the shutter, and why each moment is worth it.
 *
 * Folded away by default: the headline answers "is tonight worth it", and this
 * answers "what time do I set the alarm for", which is a question you only ask
 * once the first one comes back yes.
 */
function shootingWindow(night) {
  const box = el('details', { class: 'core-guide' }, [
    el('summary', { class: 'core-guide-summary' }, [
      el('span', { class: 'core-guide-mark', html: icons.moon }),
      el('span', { text: 'Best times to shoot' }),
    ]),
  ]);

  const list = el('div', { class: 'core-guide-body' });
  for (const moment of night.moments) {
    list.append(el('div', { class: `core-moment${moment.primary ? ' is-primary' : ''}` }, [
      el('div', { class: 'core-moment-time', text: moment.until
        ? `${clockTime(moment.when)}–${clockTime(moment.until)}`
        : clockTime(moment.when) }),
      el('div', { class: 'core-moment-text' }, [
        el('div', { class: 'core-moment-name', text: moment.name }),
        el('div', { class: 'core-moment-why', text: moment.why }),
      ]),
    ]));
  }

  list.append(el('p', {
    class: 'source-note',
    text: 'Shoot the core between roughly 15 and 30 seconds at the widest aperture your lens has —'
      + ' longer and the stars trail. Everything above assumes you are away from town lights;'
      + ' the moon and the cloud are only two thirds of the problem.',
  }));

  box.append(list);
  return box;
}

/** When the core next becomes a night-time object, for the months it is not. */
function nextCoreNight(date, lat, lon) {
  const nights = bestMilkyWayNights(date, lat, lon, 200);
  const next = nights.find((entry) => entry.possible);
  return el('p', {
    class: 'source-note',
    text: next
      ? `Back in the night sky around ${next.date.toLocaleDateString([], { month: 'long', day: 'numeric' })}.`
      : 'Not a night-time object from here for the next six months.',
  });
}

/**
 * The next new-moon window, which is what "when should I drive out" means.
 *
 * Ranked by moonless dark hours, not by date: the moon is the only thing that
 * changes materially over a month and it is perfectly predictable, so this is
 * answerable weeks ahead in a way cloud never will be.
 */
function bestNightsList(date, lat, lon, cover) {
  const nights = bestMilkyWayNights(date, lat, lon, 45).filter((night) => night.minutes > 0);

  /*
   * Longest moonless window first, and a darker moon breaks the tie.
   *
   * The tie-break is not decoration. Late in the season the core sets before
   * the moon can matter, so a fortnight of nights all cap out at the same two
   * hours — ranked on length alone the list returns whichever five come first
   * in the calendar rather than the ones nearest new moon. Less illuminated
   * also means less residual sky glow in the hour either side of the window.
   */
  const best = [...nights]
    .sort((a, b) => b.minutes - a.minutes || a.moon.fraction - b.moon.fraction)
    .slice(0, 5)
    .sort((a, b) => a.date - b.date);

  const wrap = el('div', { class: 'core-nights' });
  if (!best.length) {
    wrap.append(el('p', { class: 'source-note', text: 'No moonless dark windows in the next six weeks.' }));
    return wrap;
  }

  wrap.append(el('div', { class: 'core-nights-label', text: 'Best nights ahead' }));
  for (const night of best) {
    /*
     * Cloud where the forecast reaches, moon everywhere. The forecast runs
     * about a week and the list runs six, so most rows will never have a cloud
     * figure — and a row showing one is saying something the rows below it
     * genuinely cannot.
     */
    const clouds = cover ? nightCloudCover(night.window, cover) : null;

    wrap.append(el('div', { class: 'core-night' }, [
      el('span', { class: 'core-night-date', text: night.date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) }),
      el('span', { class: 'core-night-span', text: formatSpan(night.minutes) }),
      el('span', { class: 'core-night-moon', text: `${Math.round(night.moon.fraction * 100)}% moon` }),
      el('span', {
        class: `core-night-cloud${clouds !== null && clouds <= 30 ? ' is-clear' : ''}`,
        text: clouds === null ? '' : `${clouds}% cloud`,
      }),
    ]));
  }
    return wrap;
}

/* ---------------- putting a sky on the map ---------------- */

/**
 * Each drawing knows its own span of time, and what to call it.
 *
 * A slider is only useful if its ends mean something. The Milky Way's are dusk
 * and dawn, the sun's are first and last light, the moon's are its own rise and
 * set, and an eclipse brings its own — so rather than one clock over all of
 * time with a date picker beside it, each drawing states the window it is about
 * and the moments along it worth a tick.
 *
 * @returns {{window: {from: Date, to: Date}|null, peak: Date|null,
 *            marks: {at: number, label: string}[], label: string, empty: string}}
 */
function skySpan(mode, position, date) {
  const [lon, lat] = position;
  const mark = (when, label) => (when ? { at: when.valueOf(), label } : null);

  if (mode === 'sun') {
    const sun = sunTimes(date, lat, lon);
    // First light to last, not sunrise to sunset: the two hours either side of
    // the sun being up are the ones the panel above is entirely about.
    const from = sun.civilDawn || sun.sunrise;
    const to = sun.civilDusk || sun.sunset;
    return {
      label: 'Today',
      window: from && to ? { from, to } : null,
      peak: sun.solarNoon,
      marks: [mark(sun.sunrise, 'sunrise'), mark(sun.solarNoon, 'noon'), mark(sun.sunset, 'sunset')].filter(Boolean),
      empty: sun.polar === 'day'
        ? 'The sun does not set here today, so there is no sunrise or sunset to point at.'
        : 'The sun does not rise here today.',
    };
  }

  if (mode === 'moon') {
    const span = moonUpWindow(date, lat, lon);
    return {
      label: 'Moon up',
      window: span,
      peak: span ? moonTransit(span, lat, lon) : null,
      marks: span ? [
        mark(span.from, 'moonrise'), mark(moonTransit(span, lat, lon), 'highest'), mark(span.to, 'moonset'),
      ].filter(Boolean) : [],
      empty: 'The moon does not come up here today, so there is nothing to point at.',
    };
  }

  /*
   * Everything at once covers the day and the night after it, and starts now.
   *
   * It used to share the core's window - astronomical dusk to dawn, opening
   * on the night's best hour - which made it a Milky Way drawing under a
   * general name: opened at noon it jumped to the middle of the night, could
   * not be dragged back to the sun, and from November to February drew
   * almost nothing, the core being down all night. Reported as "I want to
   * draw what the light is doing now, and I see no lines". So it runs from
   * first light to first light and opens on the present; the sun and moon are
   * drawn while they are up, and the band only in the dark.
   */
  if (mode === 'sky') {
    const DAY = 86400000;
    const firstLight = (day) => {
      const sun = sunTimes(day, lat, lon);
      if (sun.civilDawn || sun.sunrise) return sun.civilDawn || sun.sunrise;
      const midnight = new Date(day);
      midnight.setHours(0, 0, 0, 0);
      return midnight;
    };
    // Before today's first light it is still yesterday's night.
    let from = firstLight(date);
    if (from > date) from = firstLight(new Date(date.valueOf() - DAY));
    const sun = sunTimes(from, lat, lon);
    const night = milkyWayNight(from, lat, lon);
    return {
      label: 'Today and tonight',
      window: { from, to: new Date(from.valueOf() + DAY) },
      peak: date,
      night,
      marks: [
        mark(sun.sunrise, 'sunrise'), mark(sun.solarNoon, 'noon'), mark(sun.sunset, 'sunset'),
        night?.possible ? mark(night.windowPeak?.when, 'core high') : null,
      ].filter(Boolean),
      empty: 'There is no day or night here to draw.',
    };
  }

  // The core's drawing is the night's: the band is only worth pointing at
  // between astronomical dusk and dawn, and that window is what
  // `milkyWayNight` computes.
  const night = milkyWayNight(date, lat, lon);
  return {
    label: 'Tonight',
    window: night?.dark || null,
    peak: night?.windowPeak?.when || null,
    night,
    marks: [
      mark(night?.windowPeak?.when, 'peak'),
      mark(night?.moonless?.from, 'moon down'),
      mark(night?.moonless?.to, 'moon up'),
    ].filter(Boolean),
    empty: 'No astronomical darkness tonight, so there is no window to scrub through.',
  };
}

/**
 * The stretch the moon is above the horizon, which is rarely one calendar day.
 *
 * `moonTimes` answers within a single local day, and the moon keeps its own
 * timetable — it can rise at eleven at night and set at three the following
 * afternoon. Taking rise and set from one day's answer gives a window that runs
 * backwards about half the month, which as a slider means no window at all.
 */
function moonUpWindow(date, lat, lon) {
  const DAY = 86400000;
  const today = moonTimes(date, lat, lon);
  if (today.alwaysDown) return null;
  if (today.alwaysUp) {
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    return { from: start, to: new Date(start.valueOf() + DAY) };
  }

  if (today.rise && today.set && today.set > today.rise) return { from: today.rise, to: today.set };

  if (today.rise) {
    // Up across midnight: it sets tomorrow.
    const tomorrow = moonTimes(new Date(date.valueOf() + DAY), lat, lon);
    const to = tomorrow.set && tomorrow.set > today.rise ? tomorrow.set : new Date(today.rise.valueOf() + DAY / 2);
    return { from: today.rise, to };
  }

  if (today.set) {
    // Already up when the day began: it rose yesterday.
    const yesterday = moonTimes(new Date(date.valueOf() - DAY), lat, lon);
    const from = yesterday.rise && yesterday.rise < today.set
      ? yesterday.rise : new Date(today.set.valueOf() - DAY / 2);
    return { from, to: today.set };
  }

  return null;
}

/** When the moon is highest across a window it is up for, sampled every ten minutes. */
function moonTransit(window, lat, lon) {
  const step = 10 * 60000;
  let best = null;
  for (let at = window.from.valueOf(); at <= window.to.valueOf(); at += step) {
    const altitude = moonPosition(new Date(at), lat, lon).altitude;
    if (!best || altitude > best.altitude) best = { at, altitude };
  }
  return best ? new Date(best.at) : null;
}

/**
 * Which bearings a drawing is about.
 *
 * The point of splitting one drawing into five is that each answers one
 * question. A sun drawing that also carried moonrise, moonset and the band
 * would be the aggregate again, and the map would be as crowded as it was
 * before — so each mode takes only its own body's lines, and only the
 * everything drawing takes them all.
 */
function directionsForMode(mode, position, when) {
  const [lon, lat] = position;
  const all = [...lightDirections(when, lat, lon), ...currentDirections(when, lat, lon)];
  // The core is up half of every day; a bearing to it at noon points at blue sky.
  if (mode === 'sky') return all.filter((entry) => entry.body !== 'core' || darkAt(when, lat, lon));
  // An eclipse takes the moon's bearing and nothing else. Moonrise and moonset
  // are about the moon too, but the whole point of the eclipse drawing is that
  // it is one line: which way to face.
  if (mode === 'eclipse') return all.filter((entry) => entry.body === 'moon' && entry.now);
  return all.filter((entry) => entry.body === mode);
}

/**
 * Put one drawing on the map, or take it off, without toggling blindly.
 *
 * `toggleLightLines` flips, which is right under a button whose label says
 * which way it will flip. A tab that draws while it is open needs the other
 * verb — set it on, set it off — or a re-render of the open tab switches off
 * the drawing the tab is still claiming to show.
 */
function setSkyDrawing(position, date, mode, on) {
  const drawn = state.lightLines?.key === lineKey(position, mode);
  if (on === drawn) return;

  if (!on) { toggleLightLines(position, [], date, { mode }); return; }

  const shape = skySpan(mode, position, date);
  if (!shape.window) return;
  const at = shape.peak || date;
  toggleLightLines(position, directionsForMode(mode, position, at), at, {
    mode,
    body: modeBody(mode),
    window: shape.window,
    peak: shape.peak,
    marks: shape.marks,
    scrubLabel: shape.label,
    night: shape.night || null,
  });
}

/** The body each drawing is about, which is what the readout names. 'sky' is whichever is up. */
const modeBody = (mode) => (mode === 'eclipse' ? 'moon' : mode);

/** Astronomical darkness: the sun more than 18° down, when the band can be seen at all. */
const darkAt = (when, lat, lon) => sunPosition(when, lat, lon).altitude < -18;

/**
 * What the everything drawing's readout names at a moment: the sun while it is
 * up, then the core in the dark, then the moon - the one somebody standing
 * there would be looking at.
 */
function skyReadout(when, lat, lon) {
  const where = (name, at) => `${name} ${Math.round(at.altitude)}° at ${Math.round(at.azimuth)}°`;
  const sun = sunPosition(when, lat, lon);
  if (sun.altitude > 0) return where('sun', sun);
  const core = galacticCentre(when, lat, lon);
  if (sun.altitude < -18 && core.altitude > 0) return where('core', core);
  const moon = moonPosition(when, lat, lon);
  if (moon.altitude > 0) return where('moon', moon);
  return sun.altitude < -18 ? 'dark, nothing bright up' : 'sun below the horizon';
}

/**
 * The button that puts one sky on the map, and the slider that moves it.
 *
 * Shared by all five panels rather than written per panel, because they differ
 * only in which window they cover and which lines they draw — and because
 * switching one on has to switch the others off. One sky on the map at a time
 * is what keeps it readable: five of these drawn at once is the clutter the
 * separate buttons exist to avoid.
 */
function mapToggle(position, date, mode, { on, off, span = null }) {
  const wrap = el('div', { class: 'sky-map' });
  const active = state.lightLines?.key === lineKey(position, mode);
  // Computed only when it is needed: the night one samples seven hundred sun
  // and moon positions, and the drawing already carries its window once it is
  // on, so asking again on every re-render would pay that for nothing.
  const shapeOf = () => span || skySpan(mode, position, date);

  if (active) {
    wrap.append(nightScrubber(position));
  } else if (!shapeOf().window) {
    wrap.append(el('p', { class: 'hint', style: 'margin:0', text: shapeOf().empty }));
    return wrap;
  }

  const button = labelledButton(active ? icons.eyeOff : icons.pin, active ? off : on, {
    tone: active ? 'secondary' : 'primary',
    onclick: () => {
      if (active) { toggleLightLines(position, [], date, { mode }); return; }
      const shape = shapeOf();
      const at = shape.peak || date;
      toggleLightLines(position, directionsForMode(mode, position, at), at, {
        mode,
        body: modeBody(mode),
        window: shape.window,
        peak: shape.peak,
        marks: shape.marks,
        scrubLabel: shape.label,
        night: shape.night || null,
      });
    },
  });
  button.classList.add('sky-lines-toggle');
  button.dataset.toggle = `${mode}-lines`;
  wrap.append(button);

  /*
   * The numbers behind the lines, but only once they are drawn.
   *
   * Bearings listed beside a map that is not showing them are trivia; listed
   * beside a slider that moves them they are the readout for it, and they
   * change as it moves. `refreshLineRows` swaps them in place for that reason.
   */
  if (active) {
    const at = state.lightLines.date || date;
    wrap.append(directionRows(directionsForMode(mode, position, at), at));
    if (mode === 'sky' || mode === 'core') wrap.append(lineKeyBlock());
  }

  return wrap;
}

/**
 * A slider across whatever window the drawing is about.
 *
 * Deliberately not a clock. A clock is an open-ended control over all of time,
 * needs a date picker beside it, and answers a question nobody asked; what a
 * photographer wants is "where will this be at two in the morning", and the
 * range that matters is one night, one day, or one eclipse. `skySpan` computes
 * exactly that per drawing, so the control has real ends and a real default
 * rather than arbitrary ones.
 *
 * It starts at the peak — solar noon, the moon's highest, greatest eclipse,
 * the best hour of the night — because that is the answer if you only look
 * once.
 */
function nightScrubber(position) {
  const [lon, lat] = position;

  /*
   * The window the slider covers, and what it is a window on.
   *
   * Both are carried by the drawing rather than assumed here, because they are
   * different for each of the five: the night for the band, first to last light
   * for the sun, moonrise to moonset for the moon, and the eclipse itself for
   * an eclipse. Reporting the galactic core's altitude while somebody drags
   * across an eclipse would be a true number about the wrong object, and
   * scrubbing eight hours of night to find ninety minutes of shadow is not a
   * control anyone wants.
   */
  const lines = state.lightLines;
  const span = lines?.window || lines?.night?.dark;
  if (!span) {
    return el('p', {
      class: 'hint', style: 'margin:0 0 8px',
      text: 'There is no window to scrub through here today.',
    });
  }

  const body = lines?.body || 'core';
  const eclipsing = lines?.mode === 'eclipse';
  const positionOf = body === 'sun' ? sunPosition : body === 'moon' ? moonPosition : galacticCentre;

  const from = span.from.valueOf();
  const to = span.to.valueOf();
  const peak = lines?.peak?.valueOf() ?? lines?.night?.windowPeak?.when?.valueOf() ?? (from + to) / 2;

  /*
   * The moments worth knowing while dragging.
   *
   * A slider with two ends and nothing between them makes you scrub blind to
   * find the answer. Each drawing names its own — sunrise, noon and sunset for
   * the sun; when the core is highest and when the moon leaves or arrives to
   * ruin it for the band; the contacts for an eclipse. Anything outside the
   * window is dropped rather than clamped to an end, where it would claim
   * something happens at dusk that does not.
   */
  const inWindow = (value) => Number.isFinite(value) && value >= from && value <= to;
  const marks = (lines?.marks || [])
    .filter((mark) => mark && inWindow(mark.at)).sort((a, b) => a.at - b.at);

  const readout = el('span', { class: 'scrub-time' });
  const show = (at) => {
    const when = new Date(at);
    if (body === 'sky') {
      readout.textContent = `${clockTime(when)} · ${skyReadout(when, lat, lon)}`;
      return;
    }
    const where = positionOf(when, lat, lon);
    readout.textContent = where.altitude > 0
      ? `${clockTime(when)} · ${body} ${Math.round(where.altitude)}° at ${Math.round(where.azimuth)}°`
      : `${clockTime(when)} · ${body} below the horizon`;
  };

  const now = Date.now();
  const nowButton = el('button', {
    class: 'scrub-now', type: 'button',
    text: 'Now',
    title: now < from || now > to
      ? `Now is outside the window this slider covers \u2014 jumps to the nearest end`
      : 'Back to the present',
    onclick: () => {
      const at = Math.min(Math.max(Date.now(), from), to);
      slider.value = String(at);
      show(at);
      setSkyTime(new Date(at));
    },
  });

  const slider = el('input', {
    type: 'range', class: 'scrub-range',
    min: String(from), max: String(to), value: String(Math.min(Math.max(peak, from), to)),
    // A minute across an eclipse, five across a night. Five-minute steps snap
    // off the marks the slider carries: greatest eclipse at 4:14 landed on
    // 4:16, two minutes from the tick labelled "greatest" right beneath it.
    step: String((eclipsing ? 1 : 5) * 60 * 1000),
    'aria-label': `Time across ${lines?.scrubLabel || 'tonight'}`,
    oninput: (event) => {
      const at = Number(event.target.value);
      show(at);
      setSkyTime(new Date(at));
    },
  });

  show(Number(slider.value));
  setSkyTime(new Date(Number(slider.value)));

  return el('div', { class: 'scrubber' }, [
    el('div', { class: 'scrub-head' }, [
      el('span', { class: 'scrub-label', text: lines?.scrubLabel || 'Tonight' }),
      readout,
      nowButton,
    ]),
    slider,
    el('div', { class: 'scrub-ends' }, [
      el('span', { text: clockTime(span.from) }),
      el('span', { text: clockTime(span.to) }),
    ]),
    marks.length ? el('ul', { class: 'scrub-marks' }, marks.map((mark) => {
      const along = ((mark.at - from) / (to - from)) * 100;
      return el('li', {
        // Positioned along the track so the label sits under the moment it
        // names, and pulled inside the panel at either end — see the CSS.
        class: `scrub-mark${along < 8 ? ' at-start' : along > 92 ? ' at-end' : ''}`,
        style: `left:${along.toFixed(1)}%`,
        title: `${mark.label} · ${clockTime(new Date(mark.at))}`,
      }, [
        el('span', { class: 'scrub-mark-tick' }),
        el('span', { class: 'scrub-mark-label', text: mark.label }),
      ]);
    })) : null,
  ]);
}

/**
 * Tonight's space weather, in one line.
 *
 * Two numbers that answer different halves: the planetary K index is how
 * disturbed the field is right now, and OVATION's grid is the chance of aurora
 * over *this* point in the next half hour. Kp alone would say "storm" to
 * somebody in Texas for whom it still means nothing.
 */
/**
 * Fog: how likely, of which kind, and on what evidence.
 *
 * The whole card is written around one fact that has to stay visible — the
 * National Weather Service publishes no fog probability, so every number here
 * is this app's arithmetic on the ingredients NWS does publish. That is why the
 * reasoning sits under the headline rather than in a footnote, and why an hour
 * that came from a published visibility says so: those are the only hours where
 * a forecaster, rather than this code, said the word fog.
 *
 * Bands rather than a bare percentage in the headline, for the same reason.
 * "62%" reads as a measurement; "possible" reads as what it is. The percentage
 * is still there, one line down, for anyone who wants to compare two nights.
 */
function fogPanel(body, position, date) {
  const [lon, lat] = position;

  const hero = el('div', { class: 'fog-hero' }, [
    el('div', { class: 'fog-band', text: 'Looking…' }),
  ]);
  body.append(hero);

  const detail = el('div');
  body.append(detail);

  body.append(el('p', {
    class: 'hint', style: 'margin:10px 0 0',
    /*
     * Shorter, and the limitation said as a fact about fog rather than as an
     * apology for the model. Ground that fogs on its own - a hollow, a lake
     * shore, a snowfield - does so whatever a forecast grid says, and a reader
     * standing next to one needs that as information, not as a disclaimer.
     */
    text: 'Calculated from the weather forecast: temperature, dewpoint, wind and sky cover. '
      + 'Hollows, lake shores and snowfields, among others, can fog regardless.',
  }));

  fogIngredients(position).then(
    (result) => {
      if (!hero.isConnected) return;
      if (!result.ok) {
        hero.replaceChildren(el('div', { class: 'fog-band', text: 'Not available' }));
        detail.replaceChildren(el('p', {
          class: 'legend-note', style: 'margin:8px 0 0',
          text: capitalise(`${result.reason}.`),
        }));
        return;
      }

      /*
       * In the reader's units, not the feed's.
       *
       * fog.js works in Celsius, km/h and metres because that is what the grid
       * publishes; what it says out loud is this page's business. Without
       * this, the card printed a Celsius depression under a Fahrenheit
       * temperature and a wind in km/h under distances in miles.
       */
      const outlook = fogOutlook(nightHours(result.hours, lat, lon, sunTimes), {
        now: date,
        write: {
          depression: (c) => formatTemperatureDelta(c, 'C', state.temperature),
          // Metric is the named case everywhere else in this file, and anything
          // else falls to imperial; matching that keeps one convention.
          speed: (kmh) => (state.units === 'metric'
            ? `${Math.round(kmh)} km/h`
            : `${Math.round(kmh * 0.621371)} mph`),
          distance: (m) => formatDistance(m, state.units),
        },
      });
      renderFog(hero, detail, outlook);
    },
    () => {
      if (!hero.isConnected) return;
      hero.replaceChildren(el('div', { class: 'fog-band', text: 'Not available' }));
    },
  );
}

function renderFog(hero, detail, outlook) {
  if (!outlook.ok) {
    hero.replaceChildren(el('div', { class: 'fog-band', text: 'Not available' }));
    detail.replaceChildren(el('p', {
      class: 'legend-note', style: 'margin:8px 0 0', text: capitalise(`${outlook.reason}.`),
    }));
    return;
  }

  const { peak } = outlook;
  const band = fogBand(peak.chance);
  const name = fogName(peak);

  hero.replaceChildren(
    el('div', { class: `fog-band is-${band}`, text: band === 'no' ? 'No fog expected' : `Fog ${band}` }),
    el('div', { class: 'fog-headline', text: band === 'no' ? '' : name }),
    el('div', {
      class: 'fog-when',
      text: band === 'no'
        ? 'Nothing in the next day and a half looks like fog.'
        : `${peak.chance}% at ${clockTime(peak.at)}`,
    }),
  );

  const rows = [
    band === 'no' ? null : ['When', outlook.hours > 1
      ? `${clockTime(outlook.from)} – ${clockTime(outlook.to)} · ${outlook.hours} hours`
      : `around ${clockTime(peak.at)}`],
    ['Why', capitalise(peak.why)],
    /*
     * A difference, so it converts as a difference - 2 C of depression is 3.6 F,
     * not 35.6. It was printed as Celsius whatever the temperature setting said,
     * which is how somebody reading Fahrenheit everywhere else got one Celsius
     * number in the middle of it.
     */
    Number.isFinite(peak.depressionC)
      ? ['Dewpoint depression',
        `${formatTemperatureDelta(peak.depressionC, 'C', state.temperature)} at the peak`]
      : null,
  ].filter(Boolean);

  const note = fogNote(peak);

  /*
   * Filtered, because replaceChildren is the browser's and not el(): it
   * writes a null it is handed as the word "null". With no note to add - the
   * usual case on a clear day - the card said "null" under its readings.
   */
  detail.replaceChildren(...[
    el('div', { class: 'core-rows' }, rows.map(([label, value]) => el('div', { class: 'core-row' }, [
      el('span', { class: 'core-row-label', text: label }),
      el('span', { class: 'core-row-value', text: value }),
    ]))),
    note ? el('p', { class: 'legend-note', style: 'margin:9px 0 0', text: note }) : null,
    fogStrip(outlook.rows),
  ].filter(Boolean));
}

/**
 * The next day and a half as a strip, one block an hour.
 *
 * The peak answers "will it fog"; the strip answers "and then what", which is
 * the question anyone planning a dawn actually has. Hours with no answer are
 * drawn as a gap rather than as zero — an ingredient the grid did not publish
 * is not the same claim as an hour that will be clear.
 */
function fogStrip(rows) {
  if (!rows?.length) return null;

  const blocks = rows.map((row) => {
    const band = fogBand(row.chance);
    const when = clockTime(row.at);
    return el('span', {
      class: `fog-block is-${band}`,
      title: Number.isFinite(row.chance)
        ? `${when} · ${row.chance}% · ${capitalise(row.why)}`
        : `${when} · ${row.why}`,
    });
  });

  return el('div', { class: 'fog-strip-wrap' }, [
    el('div', { class: 'fog-strip' }, blocks),
    el('div', { class: 'sky-bar-ends' }, [
      el('span', { text: clockTime(rows[0].at) }),
      el('span', { text: clockTime(rows[rows.length - 1].at) }),
    ]),
  ]);
}

function auroraPanel(body, position) {
  /*
   * Built like the Milky Way card, because it answers the same question.
   *
   * Both are "is tonight worth going out for", and both have one number that
   * decides it. This used to be two label-and-value rows and a sentence, which
   * reads as a readout to be interpreted; the band card reads as an answer. So
   * the chance here is the headline, the verdict sits beside it, and the Kp
   * index - which is about the planet rather than about this spot - is a row
   * underneath.
   */
  const hero = el('div', { class: 'core-hero' });
  const kpValue = el('span', { class: 'core-row-value', text: '…' });
  body.append(hero);
  body.append(el('div', { class: 'core-rows' }, [
    el('div', { class: 'core-row' }, [
      el('span', { class: 'core-row-label', text: 'Planetary K index' }),
      kpValue,
    ]),
  ]));

  /*
   * The percentage first, and the Kp under it, because the numbers alone
   * mislead at this latitude: Kp 5 is a storm and reads as exciting, and from
   * Tennessee it still means nothing anybody can see. The chance for this point
   * is the one that answers the question actually asked.
   */
  const paint = ({ kp, here, reachable }) => {
    const percent = here ? Math.round(here.chance) : null;
    const band = !reachable ? 'unknown'
      : percent === null ? 'unknown'
        : percent >= 50 ? 'good' : percent >= 15 ? 'fair' : 'poor';
    hero.className = `core-hero is-${band}`;

    const verdict = !reachable
      ? 'No answer from the Space Weather Prediction Center just now.'
      : kp ? capitalise(describeKp(kp.kp)) : 'Nothing reported right now.';

    hero.replaceChildren(
      el('div', { class: 'core-headline' }, [
        el('div', { class: 'core-verdict', text: verdict }),
      ]),
      el('div', { class: 'core-peak' }, [
        el('div', { class: 'core-peak-value', text: percent === null ? '—' : `${percent}%` }),
        el('div', { class: 'core-peak-note', text: 'chance in the next 30 min' }),
      ]),
    );
    kpValue.textContent = kp ? String(kp.kp) : '—';
  };

  paint({ kp: null, here: null, reachable: true });

  Promise.all([kpNow(), auroraChance(position)]).then(([kp, here]) => {
    if (!body.isConnected) return;
    // Offline, or NOAA is having an afternoon. Saying "quiet" would be a claim;
    // saying nothing is the truth.
    paint({ kp, here, reachable: Boolean(kp || here) });
  });
}

/**
 * Everything at once: sun, moon and band on one map.
 *
 * The four tabs before it each draw their own subject, which is the readable
 * way to use this — one question, a handful of lines. This one is for the
 * comparison those cannot make: whether the sun sets into the same notch the
 * core rises out of, and where the moon will be when it does. It is crowded on
 * purpose, and it is one press away from not being.
 */
function linesPanel(body, position, date) {
  const [lon, lat] = position;
  const active = state.lightLines?.key === lineKey(position, 'sky');
  const when = active ? (state.lightLines.date || date) : date;
  const all = directionsForMode('sky', position, when);

  if (!all.length) {
    body.append(el('p', { class: 'hint', style: 'margin:0', text: 'Nothing is above the horizon to point at.' }));
    return;
  }

  /*
   * No button, because the tab is the button.
   *
   * Everything below is the readout for a drawing that is already on the map:
   * the slider that moves it, the bearings it drew, and the key to the two
   * curves that carry no label of their own.
   */
  if (active) body.append(nightScrubber(position));
  body.append(directionRows(all, when));
  // The key is to the violet lines, which are drawn only in the dark.
  const key = lineKeyBlock();
  key.hidden = !all.some((entry) => entry.body === 'core');
  body.append(key);
}

/**
 * The bearings as a list, named for the moment they are drawn for.
 *
 * "Moon now" is only true while the slider sits on the present. Dragged to two
 * in the morning it is the moon at two in the morning, and a row that still
 * says "now" is telling you something false about a line you are standing
 * under — so away from the present these are named by their time instead.
 */
function directionRows(entries, when) {
  return el('div', { class: 'core-rows sky-rows' }, entries.map((entry) => el('div', { class: 'core-row' }, [
    el('span', { class: 'core-row-label' }, [
      el('span', { class: `dir-dot is-${entry.body}${entry.now ? ' is-now' : ''}` }),
      el('span', { text: directionName(entry, when) }),
    ]),
    el('span', {
      class: 'core-row-value',
      text: entry.now
        ? `${Math.round(entry.azimuth)}° · ${Math.round(entry.altitude)}° up`
        : `${Math.round(entry.azimuth)}° · ${clockTime(entry.at)}`,
    }),
  ])));
}

/**
 * A drawn line's label: what it is, which way, and how high.
 *
 * Built here rather than at each call site because the "now" half of it is the
 * part that goes wrong — see `directionName`.
 */
const nowLabel = (name, where, when) => [
  directionName({ name, now: true }, when),
  `${Math.round(where.azimuth)}°`,
  `${Math.round(where.altitude)}° up`,
].join(' · ');

/** "Moon now" while the slider is on the present, "Moon 2:14 AM" once it is not. */
function directionName(entry, when) {
  if (!entry.now) return entry.name;
  const at = when || new Date();
  // A minute of slack: the slider steps by the minute, and a label flickering
  // between two spellings of the same instant is worse than either.
  if (Math.abs(at.valueOf() - Date.now()) < 60000) return entry.name;
  return `${entry.name.replace(/ now$/i, '')} ${clockTime(at)}`;
}

/**
 * What the unlabelled lines are.
 *
 * Every bearing carries its own label along it; the band and the night track
 * do not, because a label repeated along a sampled curve is a dotted mess. So
 * they are named here instead — the first thing anyone asks about that pale
 * violet line is what it is.
 */
function lineKeyBlock() {
  const rows = [
    ['band', 'The Milky Way band', 'The wide violet curve, labeled on the map — the band itself, not a bearing to it.'],
    ['track', 'The hour ring', 'Dashed, around the pin: every bearing the core passes through tonight, with the hours on it.'],
    ['spoke', 'Milky Way core', 'The solid violet line — which way to face right now, or at whatever time the slider is on.'],
  ];
  return el('div', { class: 'line-key' }, rows.map(([kind, name, note]) => el('div', { class: 'line-key-row' }, [
    el('span', { class: `line-key-swatch is-${kind}` }),
    el('span', { class: 'line-key-text' }, [
      el('span', { class: 'line-key-name', text: name }),
      el('span', { class: 'line-key-note', text: note }),
    ]),
  ])));
}

/**
 * Re-label the bearing rows without rebuilding the panel around them.
 *
 * The slider lives in the same panel, so re-rendering the whole details tab on
 * every drag would tear the handle out from under the finger holding it. Only
 * the rows change as the moment moves, so only the rows are replaced.
 */
function refreshLineRows() {
  const rows = document.querySelector('.sky-rows');
  if (!rows || !state.lightLines) return;
  const { position, date, mode } = state.lightLines;
  const directions = directionsForMode(mode || 'sky', position, date || new Date());
  rows.replaceWith(directionRows(directions, date));
  // The everything drawing's key follows the slider into and out of the dark.
  const key = document.querySelector('.sky-panel .line-key');
  if (key && (mode || 'sky') === 'sky') key.hidden = !directions.some((entry) => entry.body === 'core');
}

const capitalise = (text = '') => text.charAt(0).toUpperCase() + text.slice(1);

/** Mean cloud cover across a window, or null when the forecast does not reach it. */
function nightCloudCover(window, cover) {
  if (!window || !cover?.length) return null;

  const inside = cover.filter((hour) => hour.cover !== null
    && hour.at >= window.from && hour.at <= window.to);
  if (!inside.length) return null;

  return Math.round(inside.reduce((total, hour) => total + hour.cover, 0) / inside.length);
}

function skyCell(label, value, note) {
  return el('div', { class: 'sky-cell' }, [
    el('div', { class: 'sky-cell-label', text: label }),
    el('div', { class: 'sky-cell-value', text: value }),
    note ? el('div', { class: 'sky-cell-note', text: note }) : null,
  ]);
}

/**
 * Draw lines from a point along the sunrise, sunset, moonrise and moonset
 * bearings.
 *
 * The reason this belongs on a map rather than in the table above it: knowing
 * the sun sets at 291° is not the same as seeing that 291° runs straight down
 * the valley, or straight into the ridge behind you.
 */
function toggleLightLines(position, directions, date = new Date(), options = {}) {
  const { mode = 'sky' } = options;
  /*
   * Keyed by mode as well as place, so the two drawings replace each other.
   *
   * Keyed by position alone, switching the eclipse on at a pin that already had
   * the Milky Way lines would have read as "off" — one press to clear, another
   * to draw — and pressing the eclipse button would have hidden something else.
   * With the mode in the key, the same-mode press still toggles and a
   * different-mode press swaps, which is the point: one sky on the map at a
   * time is what stops it being cluttered.
   */
  if (state.lightLines?.key === lineKey(position, mode)) {
    state.lightLines = null;
    refreshLightLines();
    renderDetailsTab();
    return;
  }

  /*
   * The night is computed once here, not on every scrub.
   *
   * `milkyWayNight` samples the whole night two minutes at a time to find the
   * dark window; doing that again for each drag of the slider would be a
   * hundred of those a second. The window does not move within one night, so it
   * is worked out when the lines go on and carried with them.
   */
  const [lon, lat] = position;
  // Only the Milky Way needs the night sampled: an eclipse carries its own
  // window, and sampling a night to draw ninety minutes of shadow would be
  // seven hundred positions computed for nothing.
  const night = mode === 'sky' ? milkyWayNight(date, lat, lon) : null;
  state.lightLines = {
    key: lineKey(position, mode), mode, position, directions, date, night, ...options,
  };
  refreshLightLines();
  renderDetailsTab();
}

/** Which sky is drawn, and where — see the comment in `toggleLightLines`. */
const lineKey = (position, mode = 'sky') => `${position.join(',')}|${mode}`;

/**
 * Move the drawn sky to another moment of the same night.
 *
 * The scrubber's whole range is one night, which is why it needs no clock: the
 * core is only worth looking at between astronomical dusk and dawn, and
 * `milkyWayNight` already computes exactly that window. So the control is
 * bounded by something the app knows rather than by the calendar, and dragging
 * it re-asks the same maths for a different instant.
 */
function setSkyTime(when) {
  if (!state.lightLines) return;
  const [lon, lat] = state.lightLines.position;
  state.lightLines.date = when;
  /*
   * Both halves, which is the point.
   *
   * `lightDirections` is where things rise and set — fixed for the night — and
   * `currentDirections` is where they are at this instant, including the
   * bearing to the galactic core. Recomputing only the first left the "Milky
   * Way now" spoke frozen at the moment the lines were switched on while the
   * band above it moved, which is worse than not drawing it.
   */
  /*
   * An eclipse asks about one body, so it is given one.
   *
   * Rise and set bearings for the sun are not wrong during an eclipse, they
   * are simply not what is being watched, and drawing four more spokes across
   * the map is the clutter this mode exists to avoid.
   */
  state.lightLines.directions = directionsForMode(
    state.lightLines.mode || 'sky', state.lightLines.position, when,
  );
  refreshLightLines();
  refreshLineRows();
}

function refreshLightLines() {
  if (!styleParsed()) { whenStyleParsed(refreshLightLines); return; }

  const source = state.map.getSource(LIGHT_SOURCE);
  if (!source) return;

  const lines = state.lightLines;
  if (!lines) {
    source.setData({ type: 'FeatureCollection', features: [] });
    return;
  }

  const REACH = skyReach();

  /*
   * One body, or all of them.
   *
   * The sun, moon and eclipse drawings are the same picture of different
   * objects — rise and set bearings, a path across the window, where it is at
   * the scrubbed moment — so they share one builder. The band needs its own,
   * because it is the one thing here that is not a bearing from the observer.
   */
  if (lines.mode === 'sun' || lines.mode === 'moon' || lines.mode === 'eclipse') {
    source.setData({ type: 'FeatureCollection', features: bodyFeatures(lines, REACH) });
    return;
  }

  const at = lines.date || new Date();
  const sky = milkyWayGround(lines.position, at, { maxKm: REACH });
  /*
   * The Milky Way only in the dark. The core's own drawing never leaves the
   * night; the everything drawing does, and a violet band across the map at
   * noon is a thing nobody can photograph.
   */
  const night = lines.mode !== 'sky' || darkAt(at, lines.position[1], lines.position[0]);
  const core = night ? sky.core : null;

  /*
   * The core's own spoke replaces the generic "Milky Way now" bearing.
   *
   * Both are a line from where you are standing towards the core, so drawing
   * both puts two collinear lines on top of each other. This one ends on the
   * band rather than at a fixed 40km, so the spoke and the arc meet — which is
   * what makes the picture readable as "stand here, face this way, the band is
   * there" rather than as two unrelated marks.
   */
  const drawn = core
    ? lines.directions.filter((direction) => direction.id !== 'core-now')
    : lines.directions;

  const features = drawn.map((direction) => ({
    type: 'Feature',
    properties: {
      body: direction.body,
      now: !!direction.now,
      label: direction.now
        ? nowLabel(direction.name, direction, at)
        : `${direction.name} ${Math.round(direction.azimuth)}°`,
    },
    geometry: {
      type: 'LineString',
      coordinates: [lines.position, destinationPoint(lines.position, direction.azimuth, REACH)],
    },
  }));

  /*
   * The band itself, not just a bearing to its centre.
   *
   * A line pointing at the core says where to stand; the arc says what the
   * frame will contain — whether the band runs along the ridge or straight up
   * out of it. That is the question the whole Photography panel is for, and it
   * is the one thing a table of numbers cannot answer.
   */
  if (core) {
    features.push({
      type: 'Feature',
      properties: {
        body: 'core',
        now: true,
        label: nowLabel('Milky Way core now', core, at),
      },
      geometry: { type: 'LineString', coordinates: [lines.position, core.position] },
    });
  }

  /*
   * Where the core goes across the night, as a ring around the pin.
   *
   * The band is one instant; this is the shape of the whole night, which is
   * what you plan around — the core will have moved thirty degrees west by the
   * time you have walked in. Drawn at a fixed distance so it reads as a sweep
   * of bearings rather than as a squiggle, with the hours marked, because a
   * curve alone says where and not when.
   */
  // The night's, whichever drawing: the everything drawing's window is a day.
  const window = lines.night?.dark || lines.window;
  if (night && window) {
    features.push(...ringFeatures(
      milkyWayTrack(lines.position, window.from, window.to, {
        maxKm: REACH, fixedKm: ringRadius(REACH), stepMinutes: 10,
      }),
      'core',
      { highest: lines.peak || lines.night?.windowPeak?.when || null },
    ));
  }

  if (night && sky.line.length > 1) {
    features.push({
      type: 'Feature',
      properties: { body: 'core', kind: 'arc' },
      geometry: { type: 'LineString', coordinates: sky.line },
    });
  }

  source.setData({ type: 'FeatureCollection', features });
}

/**
 * How far the whole drawing reaches, sized to what is on screen.
 *
 * This was a fixed 40km, chosen for trip-planning zooms — and at any zoom
 * closer than that the ring was drawn twenty-five kilometres off the edge of
 * the screen while the spokes, which run the full reach, crossed it. So the
 * drawing looked like bearings and nothing else, and the ring looked broken
 * when it was merely somewhere else.
 *
 * Sized to the view instead: a little under half the shorter side, so the ring
 * always sits inside the frame with room for its labels, and the spokes always
 * run past it and off the edge. The clamp keeps it sane at both ends — a
 * continent-wide view does not need a five-hundred-kilometre spoke, and a view
 * of one field still gets a ring big enough to read.
 */
function skyReach() {
  const bounds = state.map?.getBounds?.();
  if (!bounds) return 40;

  const north = bounds.getNorth();
  const south = bounds.getSouth();
  const middle = (north + south) / 2;
  const tall = (north - south) * 111.32;
  const wide = (bounds.getEast() - bounds.getWest()) * 111.32 * Math.cos(middle * Math.PI / 180);
  const across = Math.min(Math.abs(tall), Math.abs(wide));

  return Math.min(60, Math.max(0.4, across * 0.42));
}

/**
 * How far out the hour ring is drawn.
 *
 * Inside the reach of the bearings, so the spokes cross it rather than
 * stopping at it, and far enough from the pin that a dozen hour labels around
 * it are not on top of each other.
 */
const ringRadius = (reach) => reach * 0.62;

/**
 * A body's sweep of bearings as a ring, with the hours named along it.
 *
 * The question this answers is "which way, and when" — where the core will be
 * at two in the morning, whether the sun will still be behind the ridge at
 * five. A ring answers both at once: the arc is every bearing it passes
 * through, and the labels put a clock on it.
 *
 * The pulled-in projection was tried first and is what prompted "what is the
 * light purple line" — at a distance that shrinks as the body climbs, the path
 * is a curve nobody can read a bearing off, and the hour labels crowd into the
 * middle exactly when the body is highest and most worth shooting.
 */
function ringFeatures(track, body, { highest = null } = {}) {
  if (track.length < 2) return [];

  const features = [{
    type: 'Feature',
    properties: { body, kind: 'track' },
    geometry: { type: 'LineString', coordinates: track.map((point) => point.position) },
  }];

  for (const point of track.filter((sample) => sample.when.getMinutes() === 0)) {
    features.push({
      type: 'Feature',
      properties: { body, kind: 'hour', label: clockTime(point.when) },
      geometry: { type: 'Point', coordinates: point.position },
    });
  }

  // The moment the whole panel is recommending, named on the ring rather than
  // left for the reader to find among the hours.
  if (highest) {
    const at = track.reduce((best, point) => (Math.abs(point.when - highest) < Math.abs(best.when - highest) ? point : best));
    features.push({
      type: 'Feature',
      properties: { body, kind: 'hour', label: `highest ${clockTime(highest)}` },
      geometry: { type: 'Point', coordinates: at.position },
    });
  }

  return features;
}

/**
 * One body on the ground: where to face, and where that heads.
 *
 * Deliberately a handful of lines and not eight. The everything drawing
 * answers "how does the whole sky sit over this valley", which takes an arc, a
 * track and six bearings; this answers "which way do I point the camera, and
 * where will it have moved by then", which takes rise and set, a path, and one
 * line for the moment on the slider.
 *
 * The path and the spoke use the same projection — along the bearing, pulled
 * in as the body climbs — so the spoke lands on the path rather than running
 * past it, and the two read as one picture.
 */
function bodyFeatures(lines, reach) {
  const [lon, lat] = lines.position;
  const body = lines.body === 'sun' ? 'sun' : 'moon';
  const eclipse = lines.mode === 'eclipse';
  const positionAt = body === 'sun' ? sunPosition : moonPosition;
  const trackOf = body === 'sun' ? sunTrack : moonTrack;
  const when = lines.date || new Date();
  const features = [];

  const project = (where) => destinationPoint(
    lines.position, where.azimuth, reach * (1 - Math.min(90, Math.max(0, where.altitude)) / 90),
  );

  // Rise and set: fixed for the day, and the reason to stand here rather than
  // fifty metres along the ridge. Drawn at full reach, as bearings not paths.
  for (const direction of lines.directions.filter((entry) => !entry.now)) {
    features.push({
      type: 'Feature',
      properties: {
        body: direction.body,
        now: false,
        label: `${direction.name} ${Math.round(direction.azimuth)}°`,
      },
      geometry: {
        type: 'LineString',
        coordinates: [lines.position, destinationPoint(lines.position, direction.azimuth, reach)],
      },
    });
  }

  const window = lines.window;
  const ring = ringRadius(reach);
  const track = window
    ? trackOf(lines.position, window.from, window.to, {
      maxKm: reach,
      fixedKm: ring,
      // Five-minute steps across an eclipse, starting on the instant it does:
      // a quarter-hour anchored to the clock would drop the first sample and
      // begin the drawing after the eclipse had begun.
      ...(eclipse ? { stepMinutes: 5, anchor: false } : { stepMinutes: 10 }),
    })
    : [];

  /*
   * What to name along the ring.
   *
   * Hours for a day or a night: an arc says where and not when, and the hour
   * is what you plan around. For an eclipse the moments worth naming are the
   * contacts the strip above already names, in the same words, so the map and
   * the panel agree — and the hours in between would be noise across ninety
   * minutes.
   */
  if (eclipse) {
    if (track.length > 1) {
      features.push({
        type: 'Feature',
        properties: { body, kind: 'track' },
        geometry: { type: 'LineString', coordinates: track.map((point) => point.position) },
      });
    }
    for (const mark of lines.marks || []) {
      const at = new Date(mark.at);
      if (!window || at < window.from || at > window.to) continue;
      const where = positionAt(at, lat, lon);
      if (where.altitude <= 0) continue;
      features.push({
        type: 'Feature',
        properties: { body, kind: 'hour', label: `${mark.label} ${clockTime(at)}` },
        geometry: { type: 'Point', coordinates: destinationPoint(lines.position, where.azimuth, ring) },
      });
    }
  } else {
    features.push(...ringFeatures(track, body, { highest: lines.peak || null }));
  }

  // Where it is at the scrubbed moment — the one line you can check by looking
  // up. Below the horizon it is left undrawn rather than drawn at zero, where
  // it would point along the ground at something you cannot see.
  const now = positionAt(when, lat, lon);
  if (now.altitude > 0) {
    features.push({
      type: 'Feature',
      properties: {
        body,
        now: true,
        label: nowLabel(`${capitalise(body)} now`, now, when),
      },
      geometry: { type: 'LineString', coordinates: [lines.position, project(now)] },
    });
  }

  return features;
}

/* ---------------- offline regions ---------------- */

/**
 * Whether the current basemap is vector, which changes the size estimate.
 *
 * A vector tile carries the geometry for every zoom above it and so runs
 * heavier than a raster tile of the same ground — enough that using one figure
 * for both would put the estimate out by half.
 */
function currentTileKind() {
  return basemapById(state.basemapId)?.style ? 'vector' : 'raster';
}


function regionBoundsLabel({ west, south, east, north }) {
  const ns = (value) => `${Math.abs(value).toFixed(2)}°${value >= 0 ? 'N' : 'S'}`;
  const ew = (value) => `${Math.abs(value).toFixed(2)}°${value >= 0 ? 'E' : 'W'}`;
  return `${ns(south)} ${ew(west)} → ${ns(north)} ${ew(east)}`;
}

/** Push region outlines to the map, marking the highlighted one. */
function refreshRegionData() {
  if (!styleParsed()) { whenStyleParsed(refreshRegionData); return; }
  try {
    const source = state.map.getSource(REGION_SOURCE);
    if (!source) return;
    const data = regionsToGeoJSON(state.offline.list());
    for (const feature of data.features) {
      feature.properties.highlight = feature.properties.id === state.highlightRegion;
    }
    // The rectangle being dragged out, drawn like a region because it is
    // about to be one.
    if (state.regionDraft) {
      const draft = regionsToGeoJSON([{ id: 'draft', name: '', bounds: state.regionDraft }]).features[0];
      if (draft) { draft.properties.highlight = true; data.features.push(draft); }
    }
    source.setData(data);
  } catch (error) {
    console.warn('[map] could not refresh region outlines:', error.message);
  }
}

/**
 * The offline panel.
 *
 * The framing matters as much as the controls: Mapbox GL JS has no offline
 * API, so this browser genuinely cannot download tiles and saying otherwise
 * would be a promise broken at the worst possible moment. What it can do is let
 * you choose the ground and see the cost honestly, and export that in the shape
 * the mobile SDKs take — so the planning done here is not repeated on a phone.
 */
/**
 * Make a region out of a box - the screen, or a drawn rectangle - and, when
 * asked, start fetching it.
 *
 * The cap is applied here and not in the store: a state's worth of tiles
 * would download, slowly, and fill the phone with ground nobody is going to.
 * The zooms are the full useful pyramid rather than "around the current
 * zoom", because a region exists to be looked at closely later, whatever the
 * map was showing when it was marked; the row lets them be trimmed.
 *
 * The download starts by itself only when it is small enough to be an
 * unsurprising thing to do on a phone's connection. Past that, the region is
 * saved and the row - which says what it weighs - waits for the press.
 */
const AUTO_DOWNLOAD_BYTES = 150 * 1024 * 1024;

function saveRegionFrom(bounds, { download = false, name = '' } = {}) {
  // Every region, however it was drawn, is made here. One check rather than
  // one per entry point, which is what stops the next entry point missing it.
  if (!allowed('offlineDownloads')) {
    toast(lockedBecause('offlineDownloads'), { tone: 'error', timeout: 9000 });
    return null;
  }
  const problem = regionSizeProblem(bounds);
  if (problem) { toast(problem, { tone: 'error', timeout: 9000 }); return null; }

  const basemap = basemapById(state.basemapId);
  const deepest = deepestUsefulZoom();
  const region = state.offline.add({
    name: name || `Region ${state.offline.list().length + 1}`,
    bounds,
    minZoom: Math.max(0, deepest - 6),
    maxZoom: deepest,
    basemapId: basemap?.id || '',
    basemapName: basemap?.name || '',
  });
  if (!region) { toast('That could not be read as a region.', { tone: 'error' }); return null; }
  if (state.offline.unsaved) {
    toast('This browser would not keep the list of regions - its storage for this site is full or '
      + 'switched off - so this one lasts until the page is closed.', { tone: 'error', timeout: 12000 });
  }

  state.highlightRegion = region.id;
  refreshRegionData();
  renderOfflineTab();

  if (download) {
    const button = dom.offline?.querySelector(`[data-region-download="${region.id}"]`);
    const weight = measureRegion(region, currentTileKind()).bytes;
    if (button && weight <= AUTO_DOWNLOAD_BYTES) {
      button.click();
    } else if (button) {
      toast(`Saved “${region.name}” - about ${formatTileBytes(weight)}. Press Download for offline on it when you are on wifi.`, { timeout: 8000 });
    } else {
      toast(`Saved “${region.name}”. This map cannot be stored offline; the region says why.`, { timeout: 8000 });
    }
  } else {
    toast(`Saved “${region.name}”.`);
  }
  return region;
}

/**
 * Drag a rectangle on the map to mark a region.
 *
 * A mode, and a short one: it ends on the first drag, or on Escape. Panning
 * is switched off while it runs so a finger on the map draws instead of
 * moving it, and the panel that started it is shut to get out of the way and
 * reopened with the result. Both mouse and touch, because the phone is the
 * point and the desktop is where it is checked.
 */
function startRegionDraw() {
  const map = state.map;
  if (!map) return;
  dom.openOffline?.(false);

  const canvas = map.getCanvas?.();
  map.dragPan?.disable?.();
  if (canvas) canvas.style.cursor = 'crosshair';
  toast('Drag across the map to mark the region. Escape stops.', { timeout: 6000 });

  let start = null;
  const box = (a, b) => ({
    west: Math.min(a.lng, b.lng), east: Math.max(a.lng, b.lng),
    south: Math.min(a.lat, b.lat), north: Math.max(a.lat, b.lat),
  });
  const single = (event) => !(event.originalEvent?.touches?.length > 1);

  const down = (event) => {
    if (!single(event)) return;
    event.preventDefault?.();
    start = event.lngLat;
  };
  const move = (event) => {
    if (!start) return;
    event.preventDefault?.();
    state.regionDraft = box(start, event.lngLat);
    refreshRegionData();
  };
  const up = (event) => {
    if (!start) return;
    const bounds = box(start, event.lngLat);
    start = null;
    finish(bounds);
  };
  const key = (event) => { if (event.key === 'Escape') finish(null); };

  const finish = (bounds) => {
    for (const [name, handler] of [['mousedown', down], ['mousemove', move], ['mouseup', up],
      ['touchstart', down], ['touchmove', move], ['touchend', up]]) map.off(name, handler);
    document.removeEventListener('keydown', key);
    map.dragPan?.enable?.();
    if (canvas) canvas.style.cursor = '';
    state.regionDraft = null;
    state.regionDrawnAt = Date.now();
    refreshRegionData();
    if (!bounds) return;

    // A tap is not a rectangle. Said rather than silently dropped, because a
    // tap is exactly what somebody does when they expect a corner-then-corner
    // gesture instead of a drag.
    if (regionSizeProblem(bounds) === 'That is not an area.') {
      toast('Drag, rather than tap, to mark the ground you want.', { tone: 'error' });
      return;
    }
    const region = saveRegionFrom(bounds, { name: `Drawn region ${state.offline.list().length + 1}` });
    if (region) dom.openOffline?.(true);
  };

  for (const [name, handler] of [['mousedown', down], ['mousemove', move], ['mouseup', up],
    ['touchstart', down], ['touchmove', move], ['touchend', up]]) map.on(name, handler);
  document.addEventListener('keydown', key);
}

/**
 * A region set by hand, rather than by what the screen shows or a drag.
 *
 * Round the middle of the map, round a typed coordinate - off a permit, a
 * guidebook or a text message - or round every place in a folder, reaching a
 * chosen distance past them. The last is the one a trip wants: the ground
 * under all its pins and the roads between, without dragging a box that
 * misses the one at the edge.
 *
 * Previewed on the map as it is set, drawn like the region it is about to
 * be, and saved through saveRegionFrom like every other region, so the size
 * cap and the plan check are the same ones.
 */
function regionByHandForm() {
  const form = state.regionHandForm || (state.regionHandForm = { around: 'centre', coordinate: '', reach: 0, name: '' });
  const units = state.units === 'metric' ? 'metric' : 'imperial';
  const unit = units === 'metric' ? 'km' : 'mi';
  const choices = REACH_CHOICES[units];
  if (!choices.includes(form.reach)) form.reach = choices[3];
  const folders = sortedFolders().filter((folder) => (folder.items || []).length);
  if (form.around.startsWith('folder:') && !folders.some((folder) => `folder:${folder.id}` === form.around)) {
    form.around = 'centre';
  }

  const around = el('select', { class: 'region-hand-around', 'aria-label': 'Round what' }, [
    el('option', { value: 'centre', text: 'The middle of the map' }),
    el('option', { value: 'coordinate', text: 'A coordinate' }),
    ...folders.map((folder) => el('option', {
      value: `folder:${folder.id}`, text: `The places in “${folder.name}”`,
    })),
  ]);
  around.value = form.around;
  const coordinate = el('input', {
    class: 'region-hand-coordinate', type: 'text', value: form.coordinate,
    placeholder: '38.3892, -109.8681', 'aria-label': 'Coordinate', autocomplete: 'off',
  });
  const reach = el('select', { class: 'region-hand-reach', 'aria-label': 'How far' },
    choices.map((value) => el('option', { value: String(value), text: `${value} ${unit}` })));
  reach.value = String(form.reach);
  const name = el('input', {
    class: 'region-name', type: 'text', value: form.name, placeholder: 'Name (optional)', 'aria-label': 'Region name',
  });
  const said = el('p', { class: 'source-note region-hand-said', text: '' });
  const save = el('button', { class: 'button button-primary button-small', type: 'button', text: 'Save region' });

  /* Where the settings say the region is, or why they say nothing yet. */
  const settle = () => {
    const km = reachKm(form.reach, units);
    const far = `${form.reach} ${unit}`;
    if (form.around === 'coordinate') {
      if (!form.coordinate.trim()) return { problem: 'Type a coordinate, in any of the forms the details panel shows.' };
      const point = parseCoordinate(form.coordinate);
      if (!point) return { problem: 'That could not be read as a coordinate.' };
      return {
        bounds: boundsAround([point.lon, point.lat], km),
        label: `${far} round ${formatDD([point.lon, point.lat])}`,
        named: `Round ${formatDD([point.lon, point.lat])}`,
      };
    }
    if (form.around.startsWith('folder:')) {
      const folder = state.folders.get(form.around.slice('folder:'.length));
      const box = folder ? geojsonBounds(state.folders.folderGeoJSON(folder.id)) : null;
      if (!folder || !boundsAreValid(box)) return { problem: 'That folder has nothing with a position in it.' };
      return {
        bounds: padBoundsKm({ west: box[0], south: box[1], east: box[2], north: box[3] }, km),
        label: `Every place in “${folder.name}” and ${far} beyond`,
        named: folder.name,
      };
    }
    const centre = state.map.getCenter();
    return {
      bounds: boundsAround([centre.lng, centre.lat], km),
      label: `${far} round the middle of the map`,
      named: `Round ${formatDD([centre.lng, centre.lat])}`,
    };
  };

  let current = null;
  const update = ({ fit = true } = {}) => {
    form.around = around.value;
    form.coordinate = coordinate.value;
    form.reach = Number(reach.value);
    form.name = name.value;
    coordinate.hidden = form.around !== 'coordinate';

    current = settle();
    const problem = current.problem || (current.bounds ? regionSizeProblem(current.bounds) : 'That is not an area.');
    state.regionDraft = problem ? null : current.bounds;
    refreshRegionData();
    said.classList.toggle('region-warning', Boolean(problem));
    save.disabled = Boolean(problem);
    if (problem) { said.textContent = problem; return; }

    const deepest = deepestUsefulZoom();
    const cost = measureRegion({ bounds: current.bounds, minZoom: Math.max(0, deepest - 6), maxZoom: deepest }, currentTileKind());
    said.textContent = `${current.label}. ${Math.round(cost.area).toLocaleString()} km², about ${formatTileBytes(cost.bytes)}.`;
    if (fit && state.map) {
      const { west, south, east, north } = current.bounds;
      state.map.fitBounds([[west, south], [east, north]], { padding: 40, duration: 500 });
    }
  };

  for (const control of [around, reach]) control.addEventListener('change', () => update());
  coordinate.addEventListener('change', () => update());
  name.addEventListener('input', () => { form.name = name.value; });

  save.addEventListener('click', () => {
    if (!current?.bounds) return;
    const region = saveRegionFrom(current.bounds, { name: form.name.trim() || current.named });
    if (!region) return;
    state.regionHand = false;
    state.regionDraft = null;
    state.regionHandForm = null;
    refreshRegionData();
    renderOfflineTab();
  });

  const box = el('div', { class: 'region-hand' }, [
    el('div', { class: 'region-hand-row' }, [
      el('label', { class: 'region-hand-label', text: 'Round' }), around,
    ]),
    coordinate,
    el('div', { class: 'region-hand-row' }, [
      el('label', { class: 'region-hand-label', text: 'Reaching' }), reach,
    ]),
    name,
    said,
    el('div', { class: 'folder-actions offline-actions' }, [
      save,
      el('button', {
        class: 'button button-ghost button-small', type: 'button', text: 'Cancel',
        onclick: () => {
          state.regionHand = false;
          state.regionDraft = null;
          refreshRegionData();
          renderOfflineTab();
        },
      }),
    ]),
  ]);
  // Previewed straight away, without moving the map: round the middle of the
  // map is round what is already on screen.
  update({ fit: false });
  return box;
}

function renderOfflineTab() {
  if (!dom.offline) return;
  const regions = state.offline.list();
  const kind = currentTileKind();
  dom.offline.replaceChildren();

  if (dom.offlineCount) {
    dom.offlineCount.textContent = regions.length ? `${regions.length} saved` : '';
  }

  /*
   * The picture on a line of its own, the two exports sharing the next.
   *
   * Three labelled buttons in a 330px menu wrapped one per line, which read
   * as three equal choices. They are not: the picture is the one that always
   * works, and the exports are a pair.
   */
  const picture = labelledButton(icons.camera, 'Save as a picture', {
    tone: 'secondary',
    title: 'Save this view as an image — uses no map data',
    onclick: saveMapImage,
  }, 'snapshot-button');
  picture.classList.add('button-full');

  dom.offline.append(
    el('h3', { class: 'offline-heading', text: 'On this screen' }),
    el('div', { class: 'folder-actions offline-actions' }, [
      /*
       * The picture first, because it is the one that always works.
       *
       * It costs no tiles, needs no account and no network, and on a phone in
       * a canyon it is often the whole answer. The tile regions below it are
       * the heavier, app-only option.
       */
      picture,
      /*
       * "GPX" and "GeoJSON", not "Export GPX" and "Export GeoJSON": paired
       * on one line of a 330px menu, the longer label clipped to "Export G..."
       * on every desktop. The mark says export; the word says which.
       */
      labelledButton(icons.download, 'GPX', {
        tone: 'ghost',
        title: 'Export GPX — everything on the map, in the format Garmin, Gaia and AllTrails import',
        onclick: () => downloadVisible(),
      }, 'download-button'),
      labelledButton(icons.download, 'GeoJSON', {
        tone: 'ghost',
        title: 'Export GeoJSON — the same features with their full properties, for another map to read',
        onclick: () => downloadVisible(true),
      }),
    ]),
    el('h3', { class: 'offline-heading', text: 'Map regions' }),
    /*
     * Written before the download existed, this said downloading "happens in
     * the app" - and went on saying it inside the app, above the button that
     * does it. What is true: the tiles are stored on this device, whichever
     * shell it is in, and which maps can be stored is a licensing fact the
     * row under each region spells out.
     */
    el('p', {
      class: 'hint',
      style: 'margin:-4px 0 10px',
      /*
       * The depth is read rather than written out. It differs by basemap -
       * Byways Topo goes as deep as the archive was cut, the raster maps stop
       * at the z14 judgement - and a hardcoded number here promised one of
       * them something the other could not do.
       */
      text: 'Mark the ground you are heading for, then download it. The tiles stay on this device '
        + `and the map draws with no signal, down to z${deepestUsefulZoom()}. Byways Topo, the USGS maps `
        + 'and the agency layers can be stored; Mapbox\u2019s own maps cannot.',
    }),
    el('div', { class: 'folder-actions offline-actions' }, [
      /*
       * Two ways to say where: the screen, or a rectangle dragged out on the
       * map. The first is the one-tap case and the download starts on its
       * own; the second is for when the screen is the wrong shape.
       */
      (() => {
        const button = labelledButton(icons.download, 'Offline download', {
          tone: 'secondary',
          title: 'Save what is on screen as a region and download it to this device',
          onclick: () => saveRegionFrom(state.map.getBounds(), { download: true }),
        }, 'region-save-button');
        button.classList.add('button-full');
        return button;
      })(),
      labelledButton(icons.pencil, 'Draw a region', {
        tone: 'ghost',
        title: 'Drag a rectangle on the map to mark the ground you want',
        onclick: startRegionDraw,
      }, 'region-draw-button'),
      labelledButton(icons.compass, 'Set by hand', {
        tone: 'ghost',
        title: 'A region round a place, a coordinate or a folder, reaching as far as you choose',
        onclick: () => {
          state.regionHand = !state.regionHand;
          if (!state.regionHand) { state.regionDraft = null; refreshRegionData(); }
          renderOfflineTab();
        },
      }, 'region-hand-button'),
      /*
       * "Export for the app" is gone, and it never worked.
       *
       * It wrote a JSON manifest shaped for the native Mapbox SDK's offline
       * API. This app is Mapbox GL JS in a webview, not that SDK - there was
       * no importer on the iOS side and no way to feed the file back in. It
       * was a button producing an artefact nothing consumed, which is worse
       * than a missing feature: it implied a workflow that did not exist.
       *
       * The region download below is the real thing now, and it works in the
       * app for the same reason it works here - the tiles go into a cache the
       * service worker reads.
       */
    ]),
  );

  if (state.regionHand) dom.offline.append(regionByHandForm());

  if (!regions.length) {
    dom.offline.append(el('p', {
      class: 'hint',
      text: 'No regions yet. Pan and zoom to the area you are heading for, then save it.',
    }));
    return;
  }

  const list = el('div', { class: 'region-list' });
  for (const region of regions) list.append(regionRow(region, kind));
  dom.offline.append(list);

  /*
   * Two different ceilings, and they were being conflated.
   *
   * TILE_BUDGET is Mapbox's per-account limit on regions downloaded through
   * their offline SDK, which is what the exported manifest feeds. It has
   * nothing to do with tiles this app fetches into its own cache, and quoting
   * it under a download that does not touch Mapbox told somebody their USGS
   * region was over a limit that does not apply to it.
   *
   * So the Mapbox number is stated where the manifest is, and what the app
   * itself is holding is read from the browser rather than estimated - the
   * quota is the real constraint on a phone, and it is knowable.
   */
  const totalTiles = state.offline.totalTiles(kind);
  if (kind === 'vector') {
    const overBudget = totalTiles > TILE_BUDGET;
    dom.offline.append(el('p', {
      class: overBudget ? 'region-warning' : 'source-note',
      text: overBudget
        ? `${totalTiles.toLocaleString()} tiles in total, over the ${TILE_BUDGET.toLocaleString()} `
          + 'Mapbox allows per account by default for a manifest export. Trim a region, lower a maximum zoom, or ask Mapbox to raise the limit.'
        : `${totalTiles.toLocaleString()} tiles in total of the ${TILE_BUDGET.toLocaleString()} Mapbox allows per account for a manifest export.`,
    }));
  }

  const storage = el('p', { class: 'source-note', text: '' });
  dom.offline.append(el('div', { class: 'offline-storage' }, [storage, el('button', {
    class: 'button button-ghost button-small', type: 'button',
    text: 'Delete downloaded tiles',
    onclick: async () => {
      /*
       * Both stores. The raster tiles live in the Cache API and the archive
       * tiles in IndexedDB, and a Delete button that empties one of them is
       * how a phone stays full after somebody has cleared it.
       */
      await clearTiles();
      await (await openTileStore()).clear();
      toast('Downloaded tiles removed.');
      renderOfflineTab();
    },
  })]));
  describeStorage(storage);
}

/**
 * How much room the downloads are actually taking, and how much there is.
 *
 * Read from the browser rather than estimated from a tile count. An estimate
 * built from an average tile size is wrong by a factor of three between an
 * aerial and a contour sheet, and the number that decides whether the next
 * download succeeds is the quota - which the browser will simply tell you.
 *
 * Both halves are best-effort: `estimate()` is absent in some browsers and
 * approximate in the rest, and it counts everything this origin stores rather
 * than the tile cache alone. Saying "about" is the honest way to show a number
 * that is genuinely about.
 */
async function describeStorage(node) {
  let figure = '';
  try {
    const { usage = 0, quota = 0 } = (await navigator.storage?.estimate?.()) || {};
    if (!quota) {
      figure = 'This browser does not report how much it can store.';
    } else {
      const share = Math.round((usage / quota) * 100);
      figure = `About ${formatTileBytes(usage)} stored of roughly `
        + `${formatTileBytes(quota)} available${share >= 1 ? ` (${share}%)` : ''}.`;
    }
  } catch {
    figure = '';
  }
  // Whether it will still be there on the trip, which matters more than
  // how much of it there is. Read, never asked: asking is for a download.
  const kept = keptNote(await storageStanding(), { native: appShell().native, installed: isInstalled() });
  node.textContent = [figure, kept].filter(Boolean).join(' ');
}

/** One saved region: what it covers, what it costs, and what you can do to it. */
/**
 * How deep a region can usefully be taken, for the basemap it was saved from.
 *
 * For the archive this is the archive's own depth, and not a level less.
 *
 * It used to be the lower of that and `OFFLINE_MAX_ZOOM` — a judgement that
 * each level past z14 quadruples the tiles to add detail nobody reads on a
 * phone in weather. That judgement is right about raster tiles and wrong here,
 * because this number has to agree with a second one it was never compared to:
 * the style declares the archive source's maxzoom as the archive's full depth,
 * and MapLibre stops stretching the deepest tile it has the moment it believes
 * a deeper one exists. So an archive cut to z15 with a region stored to z14
 * drew perfectly down to z14 and then went blank — reachable only with no
 * signal, which is exactly where nobody can work out why.
 *
 * Past the archive's real depth there are no tiles at all and MapLibre knows
 * it, which is why overzoom takes over there and the map keeps drawing.
 *
 * Raster basemaps keep the z14 ceiling. They are declared at their own depths,
 * they overzoom the same way, and nothing about them was ever out of step.
 */
function deepestUsefulZoom(region) {
  const basemap = basemapById(region?.basemapId || state.basemapId);
  const fromArchive = basemap?.custom === 'byways' && PROTOMAPS_ARCHIVE;
  return fromArchive ? PROTOMAPS_MAXZOOM : OFFLINE_MAX_ZOOM;
}

/**
 * A saved region's four edges, to type over - or the screen, to take instead.
 *
 * A region is usually nearly right: the drawn box stops short of the pin at
 * the edge, or the permit gives a boundary to the hundredth of a degree. So
 * the edges are there to correct rather than only to start again, each one
 * checked the way a drawn region is - north above south, inside the map,
 * under the size cap - before anything moves.
 *
 * Kept open across the re-render a change causes, since the row is rebuilt
 * whenever the store says a region changed.
 */
function regionEdges(region) {
  const moved = (bounds) => {
    state.regionEdgesOpen = region.id;
    state.highlightRegion = region.id;
    state.offline.update(region.id, { bounds });
    toast(`Moved the edges of “${region.name}”. Download it again to fetch the new ground.`, { timeout: 7000 });
  };

  const edge = (which, label) => el('label', { class: 'region-edge' }, [
    el('span', { class: 'region-edge-name', text: label }),
    el('input', {
      type: 'text', inputmode: 'decimal', value: region.bounds[which].toFixed(4),
      'aria-label': `${label} edge of ${region.name}`,
      onchange: (event) => {
        const { bounds, problem } = withEdge(region.bounds, which, event.target.value);
        if (problem) {
          toast(problem, { tone: 'error', timeout: 8000 });
          event.target.value = region.bounds[which].toFixed(4);
          return;
        }
        moved(bounds);
      },
    }),
  ]);

  const box = el('details', {
    class: 'region-edges',
    open: state.regionEdgesOpen === region.id,
    ontoggle: (event) => {
      if (event.target.open) state.regionEdgesOpen = region.id;
      else if (state.regionEdgesOpen === region.id) state.regionEdgesOpen = '';
    },
  }, [
    el('summary', { text: 'Adjust the edges' }),
    el('div', { class: 'region-edge-grid' }, [
      edge('north', 'North'), edge('south', 'South'), edge('west', 'West'), edge('east', 'East'),
    ]),
    el('div', { class: 'region-controls' }, [
      el('button', {
        class: 'button button-ghost button-small', type: 'button', text: 'Use what is on screen',
        title: 'Move this region’s edges to the edges of the map as it is now',
        onclick: () => {
          const bounds = normalizeBounds(state.map?.getBounds?.());
          const problem = bounds ? regionSizeProblem(bounds) : 'The map has no view to take.';
          if (problem) { toast(problem, { tone: 'error', timeout: 8000 }); return; }
          moved(bounds);
        },
      }),
    ]),
  ]);
  return box;
}

function regionRow(region, kind) {
  const measure = measureRegion(region, kind);
  const deepest = deepestUsefulZoom(region);

  const zoomSelect = (which, value) => el('select', {
    class: 'region-zoom',
    'aria-label': which === 'minZoom' ? 'Minimum zoom' : 'Maximum zoom',
    onchange: (event) => state.offline.update(region.id, { [which]: Number(event.target.value) }),
    /*
     * A value already saved past the ceiling is still offered, so the control
     * shows what the region actually says rather than silently disagreeing
     * with it. Regions saved before the archive's depth was known are exactly
     * that case.
     */
  }, Array.from({ length: Math.max(deepest, value) + 1 }, (_, zoom) => el('option', {
    value: String(zoom), selected: zoom === value, text: `z${zoom}`,
  })));

  return el('div', {
    class: `region${state.highlightRegion === region.id ? ' is-active' : ''}`,
    onmouseenter: () => { state.highlightRegion = region.id; refreshRegionData(); },
    onmouseleave: () => { state.highlightRegion = ''; refreshRegionData(); },
  }, [
    el('div', { class: 'region-head' }, [
      el('input', {
        class: 'region-name', value: region.name, 'aria-label': 'Region name',
        onchange: (event) => state.offline.update(region.id, { name: event.target.value }),
      }),
      el('button', {
        class: 'icon-button', type: 'button', title: 'Show this region',
        html: icons.crosshair,
        onclick: () => {
          const { west, south, east, north } = region.bounds;
          state.map.fitBounds([[west, south], [east, north]], { padding: 40, duration: 600 });
        },
      }),
      el('button', {
        class: 'icon-button', type: 'button', title: 'Delete this region',
        html: icons.trash,
        onclick: () => {
          state.offline.remove(region.id);
          toast(`Removed “${region.name}”.`);
        },
      }),
    ]),
    el('div', { class: 'region-meta', text: regionBoundsLabel(region.bounds) }),
    regionEdges(region),
    region.maxZoom > deepest
      ? el('p', {
        class: 'source-note',
        text: `This map stops at z${deepest}; the levels past it will come back empty.`,
      })
      : null,
    el('div', { class: 'region-controls' }, [
      zoomSelect('minZoom', region.minZoom),
      el('span', { class: 'region-to', text: 'to' }),
      zoomSelect('maxZoom', region.maxZoom),
      el('span', {
        class: `region-cost${measure.overBudget ? ' is-over' : ''}`,
        text: `${measure.tiles.toLocaleString()} tiles · ~${formatTileBytes(measure.bytes)}`,
      }),
    ]),
    el('div', {
      class: 'region-meta',
      text: `${Math.round(measure.area).toLocaleString()} km² · ${region.basemapName || 'no basemap recorded'}`,
    }),
    savedLine(region),
    downloadRow(region),
  ]);
}

/**
 * Whether a region is downloaded, said on its row and checked on the device.
 *
 * Drawn from what the download recorded on the region, so a reload still
 * knows - and then checked against the tiles themselves, because a browser
 * short of space may clear them without a word, and "downloaded" over ground
 * that is no longer there is the one thing worse than not saying.
 */
function savedLine(region) {
  const line = el('p', { class: 'source-note region-saved', text: describeSaved(region) });
  if (region.saved) {
    regionPresence(region).then((presence) => {
      line.textContent = describeSaved(region, presence);
      line.classList.toggle('is-gone', presence.checked > 0 && presence.present < presence.checked);
    });
  }
  return line;
}

async function regionPresence(region) {
  let store = null;
  if (region.saved?.keys?.length) {
    try { store = await openTileStore(); } catch { store = null; }
  }
  return savedPresence(region.saved, { store });
}

/**
 * Write what a download left onto its region.
 *
 * With a few of the tiles that did arrive, so savedLine() can look for them
 * later. Nothing is written for a download that kept nothing.
 */
async function recordDownload(region, { result, urls = [], keys = [], store = null }) {
  if (!result?.done) return;
  let cache = null;
  if (urls.length && globalThis.caches) {
    try { cache = await globalThis.caches.open(TILE_CACHE); } catch { cache = null; }
  }
  const [heldURLs, heldKeys] = await Promise.all([
    cache ? presentSample(urls, async (url) => Boolean(await cache.match(url, { ignoreVary: true }))) : [],
    store ? presentSample(keys, (key) => store.has(key)) : [],
  ]);
  state.offline.update(region.id, {
    saved: {
      at: Date.now(),
      tiles: result.done,
      failed: result.failed,
      absent: result.absent || 0,
      complete: !result.cancelled,
      urls: heldURLs,
      keys: heldKeys,
    },
  });
}

/**
 * Actually fetching a region, for the basemaps whose tiles we may keep.
 *
 * Not every basemap can do this, and the row says which and why rather than
 * offering a button that fails. Mapbox reserve offline storage of their tiles
 * to their own SDK's offline API, and this is Mapbox GL JS in a webview - so
 * on a Mapbox basemap the honest thing is to say so and name one that works.
 */
function downloadRow(region) {
  const basemap = basemapById(state.basemapId);
  /*
   * A basemap that renders from a vector style cannot be downloaded, and its
   * `tiles` are not a substitute for it.
   *
   * Byways Topo draws from Mapbox vector tiles when there is a token. Its
   * `tiles` array is CyclOSM - a no-token fallback, the same idea drawn by
   * somebody else - so downloading "Byways Topo" fetched a different map from
   * the one on screen and would have gone offline showing it. That is worse
   * than refusing: a download that quietly substitutes another cartographer's
   * rendering is a download you cannot trust in a canyon.
   *
   * Mapbox's own tiles are excluded on licensing grounds and CyclOSM's on
   * courtesy, so there is nothing left to fetch for this basemap either way.
   */
  const rendersVector = Boolean(basemap?.style || basemap?.custom === 'byways' || basemap?.custom === 'byways-mapbox');
  const templates = rendersVector ? [] : (basemap?.tiles || []).filter(mayCacheTiles);

  /*
   * Except when it draws from our own archive, which is the whole reason for
   * having one.
   *
   * An archive has no tile URLs to cache - it is one file read by byte range -
   * so this download goes through a different path entirely, reading the
   * region out of the archive and keeping the tile bodies. Same regions, same
   * counts, same progress line; a person watching should not be able to tell
   * which one is running.
   */
  const archiveURL = basemap?.custom === 'byways' && PROTOMAPS_ARCHIVE ? PROTOMAPS_ARCHIVE : '';

  // Whatever is switched on over it, so the download matches the map you are
  // actually looking at rather than the ground under it.
  const overlayTemplates = activeOverlays()
    .flatMap((overlay) => (overlay.tiles || []).map((template) => withForecastTime(template, overlay)))
    .filter(mayCacheTiles);

  const row = el('div', { class: 'region-download' });

  /*
   * Two different stores, so two different questions.
   *
   * Raster tiles go into the Cache API; archive tiles go into IndexedDB,
   * because the Cache API refuses to store a 206 at all. Asking only about
   * `caches` told somebody with IndexedDB and no Cache Storage that their
   * browser could not download a map it could in fact download perfectly well.
   */
  const canCacheTiles = Boolean(globalThis.caches);
  const canStoreArchive = Boolean(globalThis.indexedDB);
  if (!canCacheTiles && !(archiveURL && canStoreArchive)) {
    row.append(el('p', { class: 'source-note', text: 'This browser cannot store map tiles offline.' }));
    return row;
  }
  if (!templates.length && !overlayTemplates.length && !archiveURL) {
    row.append(el('p', {
      class: 'source-note',
      text: rendersVector
        ? `${basemap.name} draws from Mapbox vector tiles, which this app cannot store offline — `
          + 'Mapbox allow that only through their native mobile toolkit, not on the web. '
          + 'Switch to USGS Topo, an aerial or another raster map, and this region will download.'
        : 'This basemap cannot be stored offline by this app.',
    }));
    return row;
  }

  const status = el('p', { class: 'source-note', text: '' });
  let controller = null;

  // What is about to be fetched, named, because "download" over a map you did
  // not realise was switched on is a surprise on a metered connection.
  const covering = [
    templates.length || archiveURL ? basemap.name : null,
    overlayTemplates.length
      ? `${activeOverlays().filter((o) => (o.tiles || []).some(mayCacheTiles)).length} layer(s) on top`
      : null,
  ].filter(Boolean).join(' + ');
  row.append(el('p', { class: 'source-note', text: `Will store: ${covering}.` }));

  const idle = region.saved ? 'Download again' : 'Download for offline';
  const button = el('button', {
    class: 'button button-secondary button-small', type: 'button',
    text: idle,
    // Named so the one-tap "Offline download" above can press it for you.
    dataset: { regionDownload: region.id },
    onclick: async () => {
      if (controller) { controller.abort(); return; }
      controller = new AbortController();
      button.textContent = 'Stop';
      /*
       * Ask the browser to keep what is about to be stored. From here and
       * not on page load, because Firefox puts the question to the person,
       * and it should come with a reason they can see. Not awaited: the
       * download does not wait on an answer, and the storage line under the
       * regions reads the outcome next time it is drawn.
       */
      if (!appShell().native) keepStorage();

      const tiers = [{ zoom: region.minZoom, boxes: [region.bounds] }];
      for (let zoom = region.minZoom + 1; zoom <= region.maxZoom; zoom += 1) {
        tiers.push({ zoom, boxes: [region.bounds] });
      }
      const urls = tileURLsFor(tiers, [...templates, ...overlayTemplates], tileURL);
      const archiveTiles = archiveURL ? tileKeysFor(tiers) : [];
      const total = urls.length + archiveTiles.length;
      status.textContent = `0 of ${total.toLocaleString()}…`;

      const progress = (offset) => (done, failed) => {
        status.textContent = `${(offset + done).toLocaleString()} of ${total.toLocaleString()}`
          + `${failed ? ` · ${failed.toLocaleString()} unavailable` : ''}`;
      };

      try {
        const archiveName = archiveURL ? new URL(archiveURL, document.baseURI).href : '';
        const tileStore = archiveTiles.length ? await openTileStore() : null;
        const result = archiveTiles.length
          ? await downloadArchiveTiles(archiveTiles, {
            archive: new PMTilesArchive(archiveName),
            store: tileStore,
            name: archiveName,
            signal: controller.signal,
            onProgress: progress(0),
          })
          : { done: 0, failed: 0, cancelled: false };

        /*
         * The overlays on top, which are ordinary raster tiles whichever
         * basemap is underneath. Skipped when the archive run was stopped:
         * carrying on downloading after somebody pressed Stop is the one thing
         * a Stop button must not do.
         */
        const overlays = urls.length && !result.cancelled
          ? await downloadTiles(urls, {
            signal: controller.signal,
            onProgress: progress(result.done),
          })
          : { done: 0, failed: 0, cancelled: false };
        result.done += overlays.done;
        result.failed += overlays.failed;
        result.cancelled = result.cancelled || overlays.cancelled;
        /*
         * Said differently depending on what happened, because "done" over a
         * download that skipped a fifth of its tiles is the kind of reassurance
         * that gets found out on a mountain with no signal.
         */
        if (result.cancelled) {
          status.textContent = `Stopped. ${result.done.toLocaleString()} tiles kept.`;
        } else if (result.failed) {
          status.textContent = `${result.done.toLocaleString()} saved, `
            + `${result.failed.toLocaleString()} not available from the service.`;
        } else if (result.absent) {
          /*
           * Said separately from a failure, because it is not one. A region
           * drawn over the edge of an archive asks for tiles that do not
           * exist, and calling those unavailable reads as something broken
           * rather than as ground the map does not cover.
           */
          status.textContent = `${result.done.toLocaleString()} tiles saved. `
            + `${result.absent.toLocaleString()} of this region is outside the map's coverage.`;
        } else {
          status.textContent = `${result.done.toLocaleString()} tiles saved. This region works offline.`;
        }
        if (archiveTiles.length && !result.cancelled) stampArchive(region, archiveURL);
        // Last, because it redraws the row: the line it leaves says the same
        // as the one above, and is still there after a reload.
        await recordDownload(region, {
          result,
          urls,
          keys: archiveTiles.map(({ z, x, y }) => tileKey(archiveName, z, x, y)),
          store: tileStore,
        });
      } catch (error) {
        status.textContent = error.message || 'The download could not start.';
      } finally {
        controller = null;
        button.textContent = idle;
      }
    },
  });

  row.append(el('div', { class: 'region-controls' }, [button, status]));
  return row;
}

/*
 * Which archive a region's tiles came out of, recorded on the region.
 *
 * The store keys a tile by the archive's URL, and that URL is deliberately
 * stable across re-cuts so a download survives the switch to a bucket. The
 * cost of that stability is this: when the archive behind the URL is cut
 * deeper, every tile already on the device is from the old one, still matches
 * the key, and is served in preference to the network - silently, and exactly
 * as the reader is meant to behave.
 *
 * So the depth is stamped alongside the name. Nothing else in the pipeline
 * distinguishes one generation of an archive from the next, and the depth is
 * the one number that changes when it is re-cut for a reason anybody would
 * notice.
 */
function stampArchive(region, archiveURL) {
  const name = new URL(archiveURL, document.baseURI).href;
  state.offline.update(region.id, { archive: name, archiveDepth: PROTOMAPS_MAXZOOM });
}

/**
 * Whether a region's stored tiles predate the archive the map now reads.
 *
 * Returns the reason rather than a boolean, because the two reasons need
 * different words: an archive that moved leaves tiles that are unreachable and
 * merely wasting space, while an archive re-cut in place leaves tiles that are
 * reachable, wrong, and preferred over the network.
 *
 * A region with no stamp is not stale - it is one that was never downloaded,
 * or was downloaded before this was recorded, and calling either out of date
 * would send somebody re-downloading ground they already have.
 */
function archiveDrift(region, current) {
  if (!region?.archive || !current) return '';
  if (region.archive !== current) return 'moved';
  if (Number(region.archiveDepth) !== Number(PROTOMAPS_MAXZOOM)) return 'recut';
  return '';
}

/**
 * One layer row: control, name, and an info button that opens what the layer
 * is.
 *
 * The descriptions were previously always visible, which on a phone turned
 * every layer into a three-line paragraph and made the list unscannable. They
 * are worth keeping — they are how you tell USGS Topo from Esri Topo — so they
 * fold away behind (i) rather than being deleted.
 */
function layerRow({ entry, selected, control, preview = false, trailing = false }) {
  /*
   * A layer that is not on this plan is shown and not offered.
   *
   * Shown, because hiding it answers "where did the weather go" with silence,
   * and somebody deciding whether to pay has to be able to see what for.
   * Not offered, because a switch that does nothing is worse than one that
   * explains itself. The reason goes in the description, where the rest of
   * what this layer is already lives.
   *
   * None of this does anything while BILLING.live is false: can() is true for
   * everything, so every row is drawn exactly as it was.
   */
  const needs = featureForLayer(entry);
  const locked = Boolean(needs) && !allowed(needs);
  if (locked) control.disabled = true;

  /*
   * (i) opens a window rather than a paragraph under the row.
   *
   * Opened inline, the description pushed every layer below it down the list,
   * and on a phone a weather key three columns deep took the whole panel —
   * and stayed, because the way to close it was to find the same small button
   * again. A window over the panel closes with its cross, with Escape or with
   * a tap anywhere outside it, and leaves the list exactly where it was.
   */
  const info = hasLayerInfo(entry, locked)
    ? el('button', {
      class: 'layer-info', type: 'button', 'aria-haspopup': 'dialog',
      'aria-label': `About ${entry.name}`,
      html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
      onclick: () => openLayerInfo(entry, { locked, needs }),
    })
    : null;

  const name = el('span', { class: 'layer-option-name' }, [
    // The id on the label, so a test can ask which layers are on offer
    // rather than matching on names that are meant to change.
    el('span', { class: 'layer-option-label', dataset: { layer: entry.id }, text: layerName(entry) }),
    layerBadge(entry),
  ]);
  /*
   * A layer's switch sits at the end of its row, after the (i); a basemap's
   * radio stays in front of its picture. The switch is outside the label so
   * the (i) can sit between them, and the label names it by id instead, so a
   * tap on the name still flips it.
   */
  if (trailing) {
    control.id = `layer-switch-${entry.id}`;
    control.classList.add('layer-switch');
    control.setAttribute('role', 'switch');
  }
  const row = el('div', {
    class: `layer-row${selected ? ' is-selected' : ''}${locked ? ' is-locked' : ''}${trailing ? ' has-switch' : ''}`,
  }, trailing
    ? [el('label', { class: 'layer-option', for: control.id }, [name]), info, control]
    : [el('label', { class: 'layer-option' }, [control, preview ? basemapThumb(entry) : null, name]), info]);

  /*
   * One element per layer, always - not a bare row and sometimes a fragment.
   *
   * A row and its opacity slider are one thing on screen and have to be one
   * thing in the DOM before the list can be laid out in columns; as siblings
   * they would be placed in separate cells.
   */
  return el('div', { class: 'layer-item' }, [row]);
}

/** Byways Topo's line about whether it can be taken with you, for this reader. */
function layerSourceNote(entry) {
  /*
   * Its own description cannot say it: "OSM rendered for the outdoors" is
   * equally true of Mapbox Streets, of our own archive and of the CyclOSM
   * fallback, since all three are OpenStreetMap underneath. The difference
   * between them that a reader can act on is whether the map downloads, and
   * an editor also gets to see which source is live, because they are the one
   * comparing.
   */
  return sourceNoteFor(entry, { editor: mayEdit(state.account?.user) });
}

/** Whether a layer has anything to say behind its (i). */
function hasLayerInfo(entry, locked = false) {
  return Boolean(entry.description || layerSourceNote(entry) || entry.legendNote
    || (Array.isArray(entry.legend) && entry.legend.length) || entry.legendScale || entry.legendJSON
    || entry.legendRamp || entry.query?.points || entry.legendImage || locked);
}

/**
 * What a layer is, in a window: what it shows, how to read it, and — for a
 * layer read by colour — its scale along the bottom.
 */
function openLayerInfo(entry, { locked = false, needs = null } = {}) {
  const description = [entry.description || '', layerSourceNote(entry)].filter(Boolean).join(' ');
  const scale = scaleFor(entry);
  // A list of categories is the key for a layer that is not a scale. One that
  // is draws as the bar at the bottom instead, and saying it twice in one
  // window is how a reader learns to skip both.
  const key = !scale && Array.isArray(entry.legend) && entry.legend.length ? entry.legend : null;
  const note = entry.legendNote || '';

  /*
   * The keys the ArcGIS services publish for themselves — BLM routes, the
   * MVUM, the recreation sites. Snow depth publishes one too, and as a depth
   * it is a scale, so it is drawn as one below.
   */
  const serviceHost = entry.legendJSON && !scale ? el('div', { class: 'legend-slot' }) : null;
  if (serviceHost) fillArcGISLegend(serviceHost, entry.legendJSON);

  /*
   * A key made of the symbols themselves.
   *
   * For a layer drawn as icons, a list of coloured squares explains nothing —
   * the reader has to hold a colour in their head and go hunting. Showing the
   * glyph at the size it appears on the map is the whole answer to "I am not
   * sure what some of these are".
   *
   * Built from the same `points` list the layer draws from, so the key cannot
   * describe a symbol the map does not use.
   */
  const symbolKey = entry.query?.points
    ? el('ul', { class: 'legend is-symbols' }, dedupeByIcon(entry.query.points).map((kind) => el('li', {
      class: 'legend-item',
    }, [
      el('span', { class: 'legend-symbol', html: npsIconSVG(kind.icon) }),
      el('span', { text: kind.label }),
    ])))
    : null;

  const scaleHost = scale
    ? el('div', { class: 'layer-scale' }, [el('p', { class: 'legend-note', text: 'Loading the scale…' })])
    : null;
  if (scaleHost) fillScale(scaleHost, scale, { glossary: true });

  openDialog({
    title: layerName(entry),
    className: 'layer-dialog',
    body: [
      description ? el('p', { class: 'layer-desc-text', text: description }) : null,
      key ? legendList(key, note) : null,
      symbolKey,
      serviceHost,
      !key && note ? el('p', { class: 'legend-note', text: note }) : null,
      entry.legendImage && !scale
        ? el('div', { class: 'legend-image-wrap' }, [
          el('img', {
            class: 'legend-image', src: entry.legendImage, loading: 'lazy',
            alt: `Color key for ${entry.name}`,
            // A key that cannot be fetched leaves a broken-image box where an
            // explanation should be, which is worse than no key at all.
            onerror: (event) => event.currentTarget.closest('.legend-image-wrap')?.remove(),
          }),
        ])
        : null,
      locked ? el('p', { class: 'layer-locked-note', text: lockedBecause(needs) }) : null,
      scaleHost,
    ],
  });
}

/**
 * One tile of a basemap, beside its name.
 *
 * Nine names — USGS Topo, USGS Topo (classic), USGS Imagery + Topo, Esri
 * imagery — say almost nothing about which one you want. One tile says it
 * immediately, and taken from the current centre it says it about the place you
 * are actually looking at rather than a fixed corner of Tennessee.
 */
function basemapThumb(entry) {
  const centre = state.map?.getCenter?.();
  const source = previewFor(entry, {
    lon: centre?.lng ?? -84.28,
    lat: centre?.lat ?? 35.96,
    zoom: state.map?.getZoom?.() ?? 10,
    token: mapboxToken(),
  });
  if (!source) return null;

  if (source.kind === 'swatch') {
    return el('span', {
      class: 'layer-thumb is-drawn',
      html: swatchSVG({
        paper: PALETTE.land,
        contour: PALETTE.contourIndex,
        wood: PALETTE.forest,
        water: PALETTE.water,
        road: PALETTE.usRoute,
      }),
    });
  }

  return el('img', {
    class: 'layer-thumb', src: source.src, alt: '', loading: 'lazy',
    // A thumbnail that will not load leaves a broken-image box in the middle of
    // the list. The name below it is the real label; this is a bonus.
    onerror: (event) => event.currentTarget.remove(),
  });
}

/**
 * Small marker beside a layer name, when its tiles are not arriving.
 *
 * There used to be a second, static badge reading "unverified" — my note that
 * an endpoint had never been confirmed working. It was a guess sitting beside a
 * fact: this one is counted from real tile responses, so it knows. A layer that
 * works shows nothing, and a layer that does not says so in words the reader
 * can act on.
 */
/**
 * What a layer is called in the list, which for a state's own data says which
 * state — "Aerial (3 in) — Kentucky". Near a state line the map can flip
 * between two of these, and a row that did not name its state would look like
 * the same layer behaving differently.
 */
function layerName(entry) {
  if (!entry.states?.length) return entry.name;
  const named = entry.states.map((code) => STATE_NAMES[code] || code).join(', ');
  // Parenthesised rather than dashed: the state qualifies the name, it is not
  // a second half of it, and a column of em-dashes reads as a list of
  // compound titles rather than of layers that happen to be state-scoped.
  return `${entry.name} (${named})`;
}

function layerBadge(entry) {
  if (layerIsBroken(entry.id)) {
    return el('span', {
      class: 'layer-badge is-broken',
      title: 'This layer\u2019s tile server is not responding. The endpoint may have moved — see assets/js/config.js.',
      text: 'not responding',
    });
  }

  /*
   * A zoom floor that says so, instead of an empty map that does not.
   *
   * A queried layer below its floor draws nothing, and nothing looks exactly
   * like a layer that is broken or a place with no data in it. On the drone
   * grid that reading is worse than confusing: an absent cell means Class G,
   * airspace where no authorisation is needed, so a layer silently withholding
   * its cells is a layer quietly saying "you are clear". It has to say which
   * one it means.
   */
  const floor = entry.query?.minzoom;
  if (floor && state.overlays.get(entry.id)?.visible && (state.map?.getZoom?.() ?? 99) < floor) {
    return el('span', {
      class: 'layer-badge is-waiting',
      title: `This layer loads from zoom ${floor}. Below that it asks for more than the service will return in one answer, and a truncated reply would leave gaps that look like open ground.`,
      text: `zoom in to ${floor}`,
    });
  }
  return null;
}

function setBasemap(id) {
  const basemap = basemapById(id);

  /*
   * Switching between the two vector families means switching GL libraries,
   * and that cannot be done under a live map: the two define different `Map`
   * classes, and every source, layer, marker and handler on screen belongs to
   * the one that is loaded.
   *
   * So it reloads. That is cheap and lossless here — the camera lives in the
   * URL hash and the basemap in a query parameter, both already written by
   * this app — and it is honest, where tearing the map down and rebuilding it
   * under a second library would work until one of the several hundred things
   * attached to the old one did not.
   *
   * In practice almost nobody meets this: the Mapbox basemaps are editors-only.
   */
  const needed = engineFor(basemap);
  if (needed && state.engine && needed !== state.engine) {
    // Kept before leaving, since the reload starts from the address alone.
    keepMap({ ...mapOnScreen(), basemap: id });
    const url = new URL(window.location.href);
    url.searchParams.set('b', id);
    window.location.assign(url.toString());
    return;
  }

  state.basemapId = id;
  const next = styleFor(basemap, activeOverlays());
  state.basemapFallback = next.fallback || '';

  // A style swap wipes every source, so the data layers are rebuilt on the other
  // side of 'style.load'. The parsed documents live in memory, so this is cheap.
  //
  // diff:false is load-bearing. By default GL tries to *diff* the two styles and
  // apply the difference, and when that succeeds it never fires 'style.load' —
  // it just removes the layers that are not in the new style, which is all of
  // ours. The rebuild then waits forever on an event that is not coming, and
  // saved pins and imported tracks vanish with the map looking perfectly
  // healthy. Whether the diff succeeds depends on how alike the two styles are,
  // which is why this looked intermittent: raster to raster diffs cleanly,
  // raster to vector does not.
  state.map.setStyle(next.style, { diff: false });
  state.map.once('style.load', () => {
    for (const overlay of activeOverlays()) {
      // Same rule as at startup: baked in for raster, added here otherwise,
      // and a queried overlay is never baked in.
      if (next.vector || overlay.query) addOverlayLayer(overlay);
    }
    addAppLayers();
    for (const entry of state.documents.values()) addDocumentLayers(entry);
    applyVisibility();
    addFolderLayers();
    refreshFolderData();
    refreshRegionData();
    refreshLightLines();
    refreshStormData();
  });
  renderLayersTab();
  // The size estimate depends on whether the new basemap is vector or raster.
  renderOfflineTab();
  writeURL();
}

function firstDataLayerId() {
  if (!styleReady()) return undefined;
  let layers = [];
  try {
    layers = state.map.getStyle()?.layers || [];
  } catch {
    return undefined;
  }
  const found = layers.find((layer) => layer.id.startsWith('data-') || /-line-casing$|-fill$|^scratch-/.test(layer.id));
  return found?.id;
}

/**
 * An overlay whose data is fetched for the view rather than served as tiles.
 *
 * Some of the most useful data is published as an ArcGIS feature service and
 * nothing else — fire perimeters are the case that forced this. A feature
 * service will not draw an image at any price; asking one for `f=image`, which
 * is what this layer used to do, returns "Bad Request" and therefore a switch
 * that does nothing. It will hand over GeoJSON for a bounding box, which is a
 * better answer anyway: the shapes come with their names attached.
 *
 * Two consequences follow and both are handled here. The data depends on where
 * the map is looking, so it is re-fetched when the map stops moving; and a
 * national view of every fire in the country is both illegible and an unkind
 * thing to ask of somebody's server, so it has a minimum zoom.
 */
function queryURL(template, box, where = '') {
  const envelope = box.map((value) => value.toFixed(4)).join(',');
  return template
    .replace('{bbox}', encodeURIComponent(envelope))
    /*
     * `1=1` when nobody asked for anything narrower, which is what every URL
     * in the config said literally before one of them needed a filter. A
     * template without the placeholder is left alone, so this is invisible to
     * the thirty-odd layers that do not use it.
     */
    .replace('{where}', encodeURIComponent(where || '1=1'));
}

/**
 * What each queried overlay last asked for, so it need not ask again.
 *
 * Keyed by overlay id and cleared where it matters: a fresh source is an
 * empty source, so `addQueryOverlay` drops the entry when it creates one.
 * Tying invalidation to that rather than to a basemap change means a style
 * swap, a layer toggled off and on, and anything else that rebuilds a source
 * are all covered by the one rule, instead of three places that have to
 * remember.
 */
const fetchedFor = new Map();

/*
 * The record cap every one of these URLs carries. Named once here because the
 * "did this answer get cut off" test has to use the same number the request
 * asked for, and two copies of it drift.
 */
const CAP = 300;

/** The envelope one refresh asks about — padded, so a small pan stays inside. */
function fetchBox(map) {
  const bounds = map.getBounds();
  return padBounds([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()], 0.2);
}

async function refreshQueryOverlay(overlay) {
  const [fill] = overlayLayerIds(overlay);
  const source = state.map?.getSource?.(fill);
  if (!source) return;

  const { minzoom = 0, url, points } = overlay.query;
  const empty = { type: 'FeatureCollection', features: [] };
  if ((state.map.getZoom?.() ?? 0) < minzoom) { source.setData(empty); return; }

  /*
   * Ask only when the answer would differ.
   *
   * The view sits inside a box that was already fetched, recently, and
   * completely - so the features are already on the source and the request
   * would return them again. Skipping it is most of what keeps this layer
   * inside the FAA's shared quota, which is a real ceiling we have hit.
   */
  const bounds = state.map.getBounds();
  const view = { box: [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()] };
  if (!viewNeedsFetch(fetchedFor.get(overlay.id), view)) return;
  const box = fetchBox(state.map);
  const held = (truncated) => fetchedFor.set(overlay.id, { box, at: Date.now(), truncated });

  if (points) { await refreshPointOverlay(overlay, source, empty, box, held); return; }
  if (overlay.query.uses) { await refreshUseOverlay(overlay, source, empty, box, held); return; }

  try {
    const response = await fetch(queryURL(url, box));
    if (!response.ok) throw new Error(String(response.status));
    const data = await response.json();
    // An ArcGIS error is a 200 with an `error` object in it, which parses
    // cleanly and has no features — worth telling apart from an empty view.
    if (data.error) throw new Error(data.error.message || 'service error');
    /*
     * An answer in the wrong shape is a failure, not a view with nothing in
     * it. This wrote `empty` over whatever the layer was holding, so one odd
     * response - a quota notice, an HTML error page served as 200 - emptied a
     * layer that had been drawing a moment earlier, and said nothing.
     */
    if (data.type !== 'FeatureCollection') {
      throw new Error(`answered with ${data.type || typeof data}, not a FeatureCollection`);
    }
    // Names an agency publishes in capitals, put into ordinary case before
    // they are drawn - one rule for the label on the line and the card.
    for (const field of overlay.query.titleCase || []) {
      for (const feature of data.features || []) {
        const properties = feature?.properties;
        if (typeof properties?.[field] === 'string') properties[field] = titleCase(properties[field]);
      }
    }
    source.setData(data);
    // A full page is a partial picture: hold it, but ask again next time
    // rather than treating the gaps as ground with nothing on it.
    held((data.features?.length || 0) >= CAP || Boolean(data.exceededTransferLimit));
    // The same health counter the tile layers feed, so a queried layer that
    // stops answering gets the same "not responding" badge rather than
    // silently showing an empty map.
    noteLayerHealth(overlayLayerIds(overlay)[0], true);
  } catch (error) {
    // Out loud. A queried layer that stops answering used to be silent on the
    // map and silent in the console, which is indistinguishable from ground
    // that has nothing on it.
    console.warn(`[overlay ${overlay.id}] did not answer:`, error?.message || error);
    noteLayerHealth(overlayLayerIds(overlay)[0], false);
  }
}

/**
 * Several sublayers, one layer of lines, each carrying what it is for.
 *
 * Kentucky splits its trails by who may travel them - federal hiking, federal
 * ATV, KDFWR horse, state park - across twelve endpoints. The agency's own
 * raster drew each in its own colour and its own dash pattern, which is where
 * the mixture of dashed and solid lines came from; none of it was reachable
 * from outside the picture.
 *
 * Merging them and tagging each feature with its use puts the distinction in a
 * column, where a single match expression can colour by it and a key can name
 * six things instead of six hundred. The same shape as the points path above,
 * for the same reason: the sublayer that answered is the fact, decided before
 * the data arrives rather than read out of a code table.
 *
 * Twelve requests is not free, which is why these layers carry a higher zoom
 * floor than the rest.
 */
async function refreshUseOverlay(overlay, source, empty, box, held) {
  const { url, uses } = overlay.query;

  const answers = await Promise.all(uses.map(async (kind) => {
    try {
      /*
       * A sublayer may bring its own address and its own tags.
       *
       * Kentucky's twelve trail endpoints differ only by a number in one URL,
       * which is what `{layer}` is for. Flight restrictions are three agencies
       * on three hosts saying related things, so an entry can carry a whole
       * URL instead - and `tag` lets it carry more than its name, which is how
       * a park and a prohibited area end up in one layer while still being
       * told apart by how serious each is.
       */
      const target = kind.url || url.replace('{layer}', String(kind.layer));
      /*
       * And a sublayer may narrow what it asks for.
       *
       * Special-use airspace is one service holding prohibitions and
       * advisories together, and 46.6% of it is military operating areas that
       * restrict nothing. Filtering on the server rather than after the fetch
       * because the layer caps at 300 records: drop them here and the cap is
       * spent on polygons that get thrown away, so a busy view would lose real
       * restrictions to make room for warnings that do not apply.
       */
      const response = await fetch(queryURL(target, box, kind.where));
      if (!response.ok) return [];
      const data = await response.json();
      // Thrown rather than returned as "no features", so the catch below says
      // which sublayer and why. Both used to arrive here as an empty array.
      if (data.error) throw new Error(data.error.message || 'service error');
      if (!Array.isArray(data.features)) {
        throw new Error(`answered with ${data.type || typeof data}, not features`);
      }
      return data.features.map((feature) => ({
        ...feature,
        properties: { ...feature.properties, use: kind.use, ...(kind.tag || {}) },
      }));
    } catch (error) {
      /*
       * Said out loud, because this catch is why the layer was silent.
       *
       * A refused request and an empty answer both returned [] with nothing
       * written anywhere, so "no restrictions here" and "the service would not
       * talk to us" looked identical from the map and from the console. Half a
       * day went into telling those two apart by other means.
       */
      console.warn(`[overlay ${overlay.id}] ${kind.layer || kind.use} did not answer:`,
        error?.message || error);
      // null, not []. An empty array is a real answer from a sublayer with
      // nothing in this view, and the two must not merge into one number.
      return null;
    }
  }));

  /*
   * Nothing is written when every sublayer failed.
   *
   * `empty` here used to overwrite whatever the layer was holding, and the
   * health line then read `|| !features.length`, which reports a layer whose
   * every request was refused as healthy. So a total outage looked exactly
   * like flying over ground with no restrictions on it - the worst possible
   * confusion for this particular layer.
   */
  const answered = answers.filter(Array.isArray);
  if (!answered.length) {
    noteLayerHealth(overlayLayerIds(overlay)[0], false);
    return;
  }

  const features = answered.flat();
  source.setData(features.length ? { type: 'FeatureCollection', features } : empty);
  /*
   * Truncated if any one sublayer filled its page, and also if any of them
   * failed - both mean what is held is less than what is there, and this
   * layer must not treat a partial answer as a settled one.
   */
  held(answered.length !== answers.length || answered.some((one) => one.length >= CAP));
  // Some sublayers failing is a quiet view; all of them failing returned above.
  noteLayerHealth(overlayLayerIds(overlay)[0], true);
}

/**
 * Several sublayers, one layer of icons.
 *
 * USGS splits its structures service by kind of place, so a campground and a
 * picnic area are different endpoints rather than different rows. Asking each
 * and merging is what makes the icon knowable: the sublayer that answered is
 * the type, decided before the data arrives rather than looked up in a code
 * table that can be renumbered.
 *
 * One slow or missing sublayer must not empty the map, so each is settled
 * independently and whatever came back is drawn.
 */
async function refreshPointOverlay(overlay, source, empty, box, held) {
  const { url, points } = overlay.query;

  const answers = await Promise.all(points.map(async (kind) => {
    try {
      const target = queryURL(url.replace('{layer}', String(kind.layer)), box);
      const response = await fetch(target);
      if (!response.ok) return [];
      const data = await response.json();
      if (data.error || !Array.isArray(data.features)) return [];
      return data.features.map((feature) => ({
        ...feature,
        properties: {
          ...feature.properties,
          // What the popup and the icon both read. `name` lower-case: ArcGIS
          // GeoJSON output lower-cases field names, and asking for NAME does
          // not change what comes back.
          icon: kind.icon,
          kindLabel: kind.label,
          name: feature.properties?.name || kind.label,
        },
      }));
    } catch {
      return [];
    }
  }));

  const features = answers.flat();
  source.setData(features.length ? { type: 'FeatureCollection', features } : empty);
  held(answers.some((list) => list.length >= CAP));
  noteLayerHealth(overlayLayerIds(overlay)[0], answers.some((list) => list.length > 0));

  // Kept for abmapOverlays(). "No icons" has three causes that look identical
  // on screen — below the zoom floor, the service answered with nothing, or
  // the request failed — and this is what tells them apart.
  lastPointFetch.set(overlay.id, {
    zoom: Number((state.map.getZoom?.() ?? 0).toFixed(1)),
    perLayer: Object.fromEntries(points.map((kind, at) => [kind.label, answers[at].length])),
    total: features.length,
  });
}

/** What the last point query returned, per overlay, for the inspector. */
const lastPointFetch = new Map();

/**
 * A diagonal hatch in a given colour, registered once and reused.
 *
 * Solid fills stack badly. Three state layers over one another - a forest, a
 * hunting area and a park - come out as one muddy colour nobody can read, which
 * is what was reported over New York. Hatching is the cartographic answer and
 * has been since long before screens: the lines of each layer stay visible
 * through the lines of the next, and the boundary line still says where the
 * edge is.
 *
 * Returns null if there is no canvas to draw on, and the caller falls back to a
 * solid fill rather than drawing nothing.
 */
function hatchPattern(colour) {
  const id = `hatch-${String(colour).replace('#', '')}`;
  try {
    if (state.map.hasImage?.(id)) return id;
    const ratio = 2;
    const size = 8 * ratio;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.5 * ratio;
    // Three passes so the diagonal meets itself across the tile edge; two
    // leaves a visible seam every eight pixels.
    ctx.beginPath();
    for (const offset of [-size, 0, size]) {
      ctx.moveTo(offset, size);
      ctx.lineTo(offset + size, 0);
    }
    ctx.stroke();

    const { data } = ctx.getImageData(0, 0, size, size);
    state.map.addImage(id, { width: size, height: size, data: new Uint8Array(data) }, { pixelRatio: ratio });
    return id;
  } catch {
    return null;
  }
}

function addQueryOverlay(overlay, opacity) {
  const [fill, casing, line, dot, label] = overlayLayerIds(overlay);
  const colour = overlay.query.color || '#D84315';

  if (overlay.query.points) { addPointOverlay(overlay, fill); return; }

  /*
   * A layer that carries a designation is coloured by it.
   *
   * Ohio publishes every parcel it manages in one layer with a division on
   * each - forestry, parks, wildlife, natural areas - and drawing them all one
   * colour throws away the only thing that separates a state forest from a
   * nature preserve. Soft flat colours suit that better than a hatch, which is
   * what a land-status map does and why it was asked for.
   *
   * Declared out here because the fill, the outline and the label all read it.
   * It was declared inside the fill block first, which threw a ReferenceError
   * in the outline below and emptied the whole overlay - the second time an
   * exception in this function has done that.
   */
  /*
   * Each part added on its own, because a throw here used to cost all of them.
   *
   * Five layers go on one source in sequence. Three separate faults today - an
   * unfiltered circle, a casing width the spec rejects, a const declared below
   * its use - each threw part-way through and left the overlay half built or
   * empty, with nothing on screen and nothing in the log to say which. The
   * layer that fails is the layer that is missing now, and it says so.
   */
  const addPart = (what, spec, beforeId) => {
    if (state.map.getLayer(spec.id)) return;
    try {
      state.map.addLayer(spec, beforeId);
    } catch (error) {
      console.warn(`[overlay ${overlay.id}] the ${what} did not draw:`, error?.message || error);
    }
  };

  const by = overlay.query.fillBy;
  /*
   * The keys are strings because JavaScript object keys always are.
   *
   * A `match` compares like with like: a label of "400" never matches an input
   * of the number 400, so a fillBy over a numeric column - the FAA grid's
   * CEILING in feet - would paint every cell the fallback colour and look for
   * all the world like a colour scheme that had simply been chosen badly.
   * Coercing the input is what makes the two sides comparable.
   */
  const tint = by
    ? ['match', ['coalesce', ['to-string', ['get', by.field]], ''],
      ...Object.entries(by.colors).flatMap(([value, hex]) => [value, hex]), by.fallback || colour]
    : null;


  if (!state.map.getSource(fill)) {
    state.map.addSource(fill, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      attribution: overlay.attribution || '',
    });
    // A new source holds nothing, so nothing this overlay fetched before
    // describes it. One rule covers a style swap, a layer switched off and on
    // and anything else that rebuilds a source.
    fetchedFor.delete(overlay.id);
  }
  if (!state.map.getLayer(fill)) {
    const [, amount] = opacityPaint('fill', opacity);
    /*
     * Hatched per value, not just per layer.
     *
     * `fill-pattern` is data-driven the same way `fill-color` is, so a layer
     * that asks for it gets one diagonal per category rather than one flat
     * wash - which is what makes a red no-fly area and an amber "you would
     * need a permit" legible as different things at a glance rather than as
     * two shades of the same warning.
     *
     * Falls back to the flat tint if any of the patterns failed to register:
     * a `match` naming an image that does not exist draws nothing at all, and
     * an area that silently stops drawing is the worst outcome on this layer.
     */
    let patterned = null;
    if (by?.hatch) {
      const named = Object.entries(by.colors).map(([value, hex]) => [value, hatchPattern(hex)]);
      const fallbackImage = hatchPattern(by.fallback || colour);
      if (fallbackImage && named.every(([, image]) => image)) {
        patterned = ['match', ['coalesce', ['to-string', ['get', by.field]], ''],
          ...named.flat(), fallbackImage];
      }
    }
    const hatch = patterned || (tint ? null : hatchPattern(colour));
    addPart('fill', {
      id: fill,
      type: 'fill',
      source: fill,
      /*
       * Multi-part geometry counts.
       *
       * geometry-type answers MultiPolygon for a feature with more than one
       * ring group, not Polygon, so an equality test drops exactly the
       * features most likely to be a real park - Montana's Missouri Headwaters
       * came back from the service as a MultiPolygon and drew no fill at all.
       */
      filter: ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]],
      paint: hatch
        // Hatched, so layers stacked on one another stay separable. The
        // outline below is what states the boundary; this only states extent.
        ? { 'fill-pattern': hatch, 'fill-opacity': Math.min(1, amount * 2.2) }
        : { 'fill-color': tint || colour, 'fill-opacity': tint ? Math.min(1, amount * 1.4) : amount },
    }, firstDataLayerId());
  }
  /*
   * A route is drawn the way the basemap draws a road: a pale casing under a
   * coloured core, both widening with zoom.
   *
   * A single 1.4px hairline is close to invisible over wooded terrain, which
   * is where these roads are - reported from the map on Maryland's park and
   * forest roads. The casing is what does the work: it separates the line from
   * whatever green it crosses, which is why every road on every map has one.
   *
   * Areas keep the thin outline. A casing round a county-sized polygon is a
   * heavy border for no gain.
   */
  const road = Boolean(overlay.query.road);
  const trail = Boolean(overlay.query.trail);
  /*
   * The scale is baked into the stops, not applied to the result.
   *
   * The casing was ['*', <interpolate on zoom>, 1.9], which the spec forbids -
   * a zoom expression may only be the top-level input to step or interpolate.
   * addLayer threw, addQueryOverlay aborted before it reached the core line and
   * the dot, and every road layer drew nothing at all. Reported as Maryland
   * having no roads; it was all eight of them, broken by the commit that was
   * meant to make them legible.
   */
  const width = (scale) => ['interpolate', ['linear'], ['zoom'],
    8, 0.9 * scale, 11, 1.6 * scale, 13, 2.6 * scale, 15, 4.2 * scale, 17, 6.5 * scale];

  if ((road || trail) && !state.map.getLayer(casing)) {
    const [, amount] = opacityPaint('line', opacity);
    addPart('road casing', {
      id: casing,
      type: 'line',
      source: fill,
      filter: ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#FFFDF7',
        'line-width': width(trail ? 1.5 : 1.9),
        'line-opacity': amount * 0.9,
      },
    }, firstDataLayerId());
  }

  if (!state.map.getLayer(line)) {
    const [, amount] = opacityPaint('line', opacity);
    addPart('outline', {
      id: line,
      type: 'line',
      source: fill,
      // A line draws a road and the edge of an area; over a point it is noise.
      filter: ['!', ['in', ['geometry-type'], ['literal', ['Point', 'MultiPoint']]]],
      layout: (road || trail)
        ? { 'line-cap': trail ? 'butt' : 'round', 'line-join': 'round' }
        : {},
      paint: {
        'line-color': tint || colour,
        'line-width': road ? width(1) : trail ? width(0.62) : 1.4,
        'line-opacity': amount,
        // A path is dashed on every map that draws one, and a dash cannot be
        // driven by a column - so one pattern for all of them, and the colour
        // carries the use instead.
        ...(trail ? { 'line-dasharray': [2.2, 1.4] } : {}),
      },
    }, firstDataLayerId());
  }

  /*
   * Point geometry, and only point geometry.
   *
   * This layer was added without a filter, on the reasoning that a circle
   * never draws over lines and polygons. That reasoning was wrong: the circle
   * bucket walks every vertex of whatever it is given, so this put a dot on
   * every bend of every road in Maryland and every corner of every boundary -
   * reported from the map twice before the cause was found, because the three
   * layers share one source and nothing in the config says which of them a
   * given service will actually light up.
   *
   * All three are filtered now, so each draws only what it can draw.
   */
  if (!state.map.getLayer(dot)) {
    const [, amount] = opacityPaint('line', opacity);
    /*
     * A named site gets the same pin the recreation layer uses.
     *
     * A campground is a campground whoever published it, and the app already
     * has a pin vocabulary for exactly these things - so a state's campgrounds
     * should not arrive as anonymous dots in a second visual language. A layer
     * naming an icon gets the pin; anything else keeps the dot, which is still
     * the right mark for a facility with no obvious symbol.
     */
    const icon = overlay.query.icon;
    if (icon) {
      registerNPSImages(state.map);
      addPart('site pin', {
        id: dot,
        type: 'symbol',
        source: fill,
        filter: ['in', ['geometry-type'], ['literal', ['Point', 'MultiPoint']]],
        layout: {
          'icon-image': `nps-${icon}`,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 8, 0.55, 13, 0.85, 16, 1],
          'icon-allow-overlap': false,
          'icon-anchor': 'bottom',
        },
        paint: { 'icon-opacity': amount },
      }, firstDataLayerId());
    } else {
      addPart('dot', {
        id: dot,
        type: 'circle',
        source: fill,
        filter: ['in', ['geometry-type'], ['literal', ['Point', 'MultiPoint']]],
        paint: {
          'circle-color': colour,
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, 2.5, 12, 5, 16, 7],
          'circle-opacity': amount,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1,
          'circle-stroke-opacity': amount * 0.8,
        },
      }, firstDataLayerId());
    }
  }

  /*
   * The name, once per feature.
   *
   * The repetition reported over Hocking - one forest labelled six times -
   * comes from the agency's raster, whose label engine repeats a name across
   * every tile it touches. A symbol layer over the features draws one label
   * per feature and lets the collision detector drop the rest, which is the
   * whole reason to hold the geometry rather than a picture of it.
   *
   * Along the line for a route, so a byway reads like a road label rather than
   * a tag stuck on one end of it.
   */
  if (overlay.query.label && !state.map.getLayer(label)) {
    const [, amount] = opacityPaint('line', opacity);
    addPart('name', {
      id: label,
      type: 'symbol',
      source: fill,
      layout: {
        'text-field': labelExpression(overlay.query.label),
        'text-font': styleFont(state.map.getStyle()),
        'text-size': ['interpolate', ['linear'], ['zoom'], 8, 10, 13, 12, 16, 13],
        'symbol-placement': (road || trail) ? 'line' : 'point',
        'text-max-width': (road || trail) ? 20 : 8,
        'text-padding': 6,
        'text-optional': true,
      },
      paint: {
        'text-color': '#33291f',
        'text-halo-color': 'rgba(255,253,247,0.92)',
        'text-halo-width': 1.4,
        'text-opacity': amount,
      },
    });
  }

  scheduleQueryOverlay(overlay);
}

/**
 * A queried overlay drawn as icons rather than as shapes.
 *
 * The pin images are already registered for the waypoint editor — a tent, a
 * caravan, a picnic table — so this reuses them rather than inventing a second
 * icon set that would drift out of step with the first.
 */
function addPointOverlay(overlay, layerId) {
  if (!state.map.getSource(layerId)) {
    state.map.addSource(layerId, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      attribution: overlay.attribution || '',
    });
    fetchedFor.delete(overlay.id);
  }

  if (!state.map.getLayer(layerId)) {
    // The images the icon expression names have to exist before it is asked
    // for them; registering is idempotent, so doing it here costs nothing and
    // removes the ordering question entirely.
    //
    registerNPSImages(state.map);

    state.map.addLayer({
      id: layerId,
      type: 'symbol',
      source: layerId,
      layout: {
        'icon-image': ['concat', 'nps-', ['coalesce', ['get', 'icon'], 'information']],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 9, 0.7, 14, 1],
        'icon-allow-overlap': false,
        // The name only once there is room for it. At the zoom this layer
        // starts, a label on every site is the wall of text this replaced.
        'text-field': ['step', ['zoom'], '', 12, ['get', 'name']],
        'text-font': styleFont(state.map.getStyle()),
        'text-size': 11,
        'text-offset': [0, 1.1],
        'text-anchor': 'top',
        'text-optional': true,
      },
      paint: {
        'text-color': '#3a3026',
        'text-halo-color': 'rgba(255,255,255,0.9)',
        'text-halo-width': 1.2,
      },
    });
    // Cursor only. The identify card answers for every queried overlay at once,
    // and a second card from this one layer would be the same feature said
    // twice.
    bindFeatureInteractions(layerId, { popup: false });
  }

  scheduleQueryOverlay(overlay);
}

/*
 * One pending refresh per overlay, so the same layer asked twice in quick
 * succession asks its services once.
 *
 * A page opened at a URL with a view in it did exactly that: the layer is
 * added while the map still sits at the default view and fetches for it, then
 * the hash moves the map and `moveend` fetches again. Two requests per service
 * per load, and the box check cannot help - those two views genuinely differ,
 * and the first one was for the wrong place.
 *
 * Debouncing per overlay collapses them: the add schedules, the hash-driven
 * move reschedules, and one request goes out for the view that was actually
 * asked for. Switching a layer on while the map sits still is the same path,
 * a beat later.
 *
 * Per overlay rather than one timer for all of them, because a layer switched
 * on during a pan must not have its first fetch cancelled by another layer's.
 */
const SETTLE_MS = 700;
const refreshTimers = new Map();

function scheduleQueryOverlay(overlay) {
  clearTimeout(refreshTimers.get(overlay.id));
  refreshTimers.set(overlay.id, setTimeout(() => {
    refreshTimers.delete(overlay.id);
    refreshQueryOverlay(overlay);
  }, SETTLE_MS));
}

/** Re-ask every queried overlay that is switched on, once the map settles. */
function refreshQueryOverlays() {
  for (const overlay of activeOverlays()) {
    if (overlay.query) scheduleQueryOverlay(overlay);
  }
}

function addOverlayLayer(overlay) {
  /*
   * Gated on the style being *usable*, not on it being finished.
   *
   * Reported: the airspace layers work on every basemap except Byways Topo.
   * That is the whole diagnosis in one sentence. A raster basemap bakes its
   * overlays into the style it builds, so they are there before this function
   * is ever called; the vector basemap has to add them afterwards, through
   * here.
   *
   * And here waited for `isStyleLoaded()`, which is false while *any source*
   * is still loading — not merely while the style is being parsed. The
   * Protomaps basemap reads an 8.8 GB archive by range request and never
   * really stops, and `offline-regions` has been observed sitting at
   * loaded=false as well. One source like that and the deferred call never
   * fires: the layer is never added, draws nothing, and answers no tap,
   * silently, on one basemap only.
   *
   * A layer can be added as soon as the style has layers to insert beside,
   * which happens long before its sources settle. If the engine disagrees it
   * throws, and that is what the retry below is for — asking it and being
   * refused is better evidence than a predicate that means something else.
   */
  if (!styleUsable()) { whenStyleParsed(() => addOverlayLayer(overlay)); return; }
  const entry = state.overlays.get(overlay.id);
  const opacity = entry?.opacity ?? overlay.opacity ?? 1;

  if (overlay.query) {
    /*
     * `addQueryOverlay` ends by fetching, and so does `addPointOverlay`. A
     * second call here asked every service twice.
     *
     * I added it believing nothing fetched on switch-on, having read only
     * `refreshQueryOverlays` and its one `moveend` caller. The check now
     * records feature-service calls, and it shows each endpoint being asked
     * two and three times per page load. On the FAA's ArcGIS org, which
     * shares a per-minute quota across every service on it, doubling the
     * request rate is a way to turn a working layer into an empty one.
     */
    addQueryOverlay(overlay, opacity);
    return;
  }

  for (const part of overlayParts(overlay)) {
    if (state.map.getLayer(part.layerId)) continue;
    if (!state.map.getSource(part.layerId)) {
      state.map.addSource(part.layerId, {
        type: 'raster',
        tiles: part.tiles,
        tileSize: part.tileSize || 256,
        maxzoom: part.maxzoom || 19,
        attribution: part.attribution || '',
      });
    }
    state.map.addLayer({
      id: part.layerId, type: 'raster', source: part.layerId,
      paint: { 'raster-opacity': opacity, 'raster-fade-duration': 180 },
    }, firstDataLayerId());
  }
}

/** Every map layer one overlay owns — one for most, several for a combined one. */
function overlayLayerIds(overlay) {
  return overlayParts(overlay).map((part) => part.layerId);
}

function removeOverlayLayer(id) {
  const overlay = OVERLAYS.find((o) => o.id === id);
  for (const layerId of (overlay ? overlayLayerIds(overlay) : [`overlay-${id}`])) {
    if (state.map.getLayer(layerId)) state.map.removeLayer(layerId);
    if (state.map.getSource(layerId)) state.map.removeSource(layerId);
  }
}

/* ------------------------------------------------------------------ data layers */

/**
 * Sources and layers the app owns, as opposed to a loaded map file: the
 * selection highlight, the elevation-profile cursor, and the user's folders.
 * Re-run after every style change, which wipes all of them.
 */
function addAppLayers() {
  if (!styleParsed()) { whenStyleParsed(addAppLayers); return; }
  // Route shields are images the style refers to by name. A style swap discards
  // every registered image, and a layer naming an image that is not there draws
  // nothing and says nothing — so re-register on every style load.
  registerShieldImages(state.map, { state: state.shieldState, base: assetBase() });

  const empty = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
  for (const id of runtimeSources()) {
    if (!state.map.getSource(id)) state.map.addSource(id, { ...empty, ...runtimeSourceOptions(id) });
  }

  // The definitions live in lib/runtime-layers.js so the validator can read
  // them. Adding them is all that is left here — except for whether the style
  // can carry text at all, which decides if the label layers come with them.
  const labels = styleHasGlyphs(state.map.getStyle());
  for (const layer of runtimeLayers({ labels, font: styleFont(state.map.getStyle()) })) {
    if (!state.map.getLayer(layer.id)) state.map.addLayer(layer);
  }
}

/**
 * What an open file draws: everything, until it has been filed.
 *
 * Filing copies the waypoints, tracks and routes into a folder, and the
 * folder draws them. Left on the file's own layer as well, every pin was two
 * pins at one spot - two cards on a tap, and a folder that looked like it had
 * changed nothing. Areas stay, because filing does not take them.
 */
function documentData(entry) {
  const features = entry.filed
    ? entry.doc.geojson.features.filter((feature) => !FILED_KINDS.has(feature.properties?.kind))
    : entry.doc.geojson.features;
  /*
   * A file's own colors can be anything - a pale yellow from a KML, a pastel
   * from some other app - and a white symbol on those disappears. Each point
   * carries the palette color nearest its own for the map to draw; the file's
   * data is copied for this, not changed, so exporting it gives back what came in.
   */
  return {
    type: 'FeatureCollection',
    features: features.map((feature) => (feature.geometry?.type === 'Point' && feature.properties?.color
      ? { ...feature, properties: { ...feature.properties, pinColor: shownColor(feature.properties.color) } }
      : feature)),
  };
}

/** A file's drawing split the way its two sources hold it: waypoints apart, to be grouped. */
function documentParts(entry) {
  const { pins, rest } = splitPins(documentData(entry).features);
  return {
    shapes: { type: 'FeatureCollection', features: rest },
    pins: { type: 'FeatureCollection', features: pins },
  };
}

function markFiled(entry) {
  entry.filed = true;
  try {
    const parts = documentParts(entry);
    state.map?.getSource(sourceIdFor(entry.key))?.setData(parts.shapes);
    state.map?.getSource(pinSourceIdFor(entry.key))?.setData(parts.pins);
  } catch (error) {
    console.warn('[map] could not take filed waypoints off the file layer:', error.message);
  }
}

function addDocumentLayers(entry) {
  if (!styleParsed()) { whenStyleParsed(() => addDocumentLayers(entry)); return; }
  const sourceId = sourceIdFor(entry.key);
  const pinSourceId = pinSourceIdFor(entry.key);
  if (!state.map.getSource(sourceId) || !state.map.getSource(pinSourceId)) {
    const parts = documentParts(entry);
    if (!state.map.getSource(sourceId)) state.map.addSource(sourceId, { type: 'geojson', data: parts.shapes });
    if (!state.map.getSource(pinSourceId)) {
      state.map.addSource(pinSourceId, { type: 'geojson', data: parts.pins, ...PIN_CLUSTER_OPTIONS });
    }
  }

  const color = ['coalesce', ['get', 'color'], entry.color];
  const [fill, fillLine, casing, line, halo, point, pointIcon, group] = layerIdsFor(entry.key);

  if (!state.map.getLayer(fill)) {
    state.map.addLayer({
      id: fill, type: 'fill', source: sourceId, filter: IS_POLY,
      paint: { 'fill-color': ['coalesce', ['get', 'fill'], color], 'fill-opacity': 0.22 },
    });
  }
  if (!state.map.getLayer(fillLine)) {
    state.map.addLayer({
      id: fillLine, type: 'line', source: sourceId, filter: IS_POLY,
      paint: { 'line-color': color, 'line-width': 1.8 },
    });
  }
  if (!state.map.getLayer(casing)) {
    // A light casing keeps the track readable over both imagery and topo.
    state.map.addLayer({
      id: casing, type: 'line', source: sourceId, filter: IS_LINE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': 'rgba(255,255,255,0.85)',
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 4, 12, 7.5, 16, 10],
      },
    });
  }
  if (!state.map.getLayer(line)) {
    state.map.addLayer({
      id: line, type: 'line', source: sourceId, filter: IS_LINE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': color,
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 2, 12, 4, 16, 6],
      },
    });
  }
  /*
   * A waypoint in an open file is drawn exactly like a saved one.
   *
   * It was a small coloured dot with no symbol, so the same lookout tower
   * looked like one thing while its file was open and another once it was
   * filed - and after filing took waypoints off this layer, a half-imported
   * map showed both conventions at once. The only difference kept is the
   * colour: a pin with none of its own wears the file's colour here, which is
   * what tells two open files apart, where a saved pin wears ink.
   */
  registerPinImages(state.map);
  addPinLayers({
    source: pinSourceId, halo, point, icon: pointIcon, group,
    color: ['coalesce', ['get', 'pinColor'], shownColor(entry.color, PIN_INK)], iconProp: 'icon',
  });
  if (!entry.bound) {
    bindFeatureInteractions(line);
    bindFeatureInteractions(fillLine);
    entry.bound = true;
  }
  // The user's own saved points belong on top of whatever file was just loaded.
  raiseFolderLayers();
}

function removeDocumentLayers(key) {
  for (const id of layerIdsFor(key)) if (state.map.getLayer(id)) state.map.removeLayer(id);
  for (const sourceId of [sourceIdFor(key), pinSourceIdFor(key)]) {
    if (state.map.getSource(sourceId)) state.map.removeSource(sourceId);
  }
  state.clusterLayers.delete(`${key}-cluster`);
}

function applyVisibility() {
  if (!styleParsed()) { whenStyleParsed(applyVisibility); return; }
  for (const entry of state.documents.values()) {
    const visibility = entry.visible ? 'visible' : 'none';
    for (const id of layerIdsFor(entry.key)) {
      if (state.map.getLayer(id)) state.map.setLayoutProperty(id, 'visibility', visibility);
    }
  }
}

/**
 * Say something for a moment, using the status line already on the page.
 *
 * `setStatus` only renders its text while busy is true, so a failure passed to
 * it with false is silent — which is how a message that was written to be read
 * ends up never appearing.
 */
function briefly(text, ms = 4000) {
  setStatus(true, text);
  setTimeout(() => setStatus(false), ms);
}

/**
 * Save what is on screen as a picture.
 *
 * The cheapest offline there is: the tiles are already rendered and paid for,
 * so writing the canvas to a PNG costs nothing further — no further tile
 * requests, no token, and it works on a phone with the radio off. It is not a
 * map, it cannot be panned or zoomed, and that is the trade: for a trailhead
 * you will look at twice it is the right one.
 *
 * The name carries the place and the zoom, because a folder of screenshots
 * called map-1.png through map-9.png is not a record of anything.
 */
async function saveMapImage() {
  const canvas = state.map?.getCanvas?.();
  if (!canvas) return;

  const centre = state.map.getCenter();
  const stamp = [
    'byways',
    `${centre.lat.toFixed(4)}_${centre.lng.toFixed(4)}`,
    `z${state.map.getZoom().toFixed(1)}`,
  ].join('-');

  try {
    /*
     * Drawn once more before it is read.
     *
     * Even with preserveDrawingBuffer the buffer holds whatever was last
     * painted, and if the map settled a while ago that can be a frame from
     * before the last layer finished. Forcing a repaint first is the difference
     * between a picture of the map and a picture of the map as it was.
     */
    state.map.triggerRepaint?.();
    const blob = await new Promise((resolve) => {
      // toBlob rather than toDataURL: the same pixels without building a
      // base64 string of them first, which on a retina phone is several
      // megabytes of text held in memory for no reason.
      if (canvas.toBlob) canvas.toBlob(resolve, 'image/png');
      else resolve(null);
    });
    if (!blob || blob.size < 2000) {
      // A blank buffer comes back as a valid but tiny image rather than as an
      // error, so size is the only signal that the capture failed.
      briefly('The map could not be captured on this device.');
      return;
    }

    /*
     * Kept as well as handed over.
     *
     * Sharing puts it in the phone's photo library, which is where it belongs
     * and is also where it becomes indistinguishable from four hundred other
     * pictures. Keeping a copy here means the map can list it beside the
     * ground it is a picture of, and - the part that matters on a trip - it
     * survives having no signal, because it never needed one.
     *
     * Storing first, so a share the person cancels still leaves them the
     * picture. Never fatal: a full disk must not lose the share.
     */
    let kept = null;
    try {
      kept = await putPhoto(blob, {
        source: SNAPSHOT_SOURCE,
        name: `${stamp}.png`,
        caption: `${centre.lat.toFixed(4)}, ${centre.lng.toFixed(4)} · z${state.map.getZoom().toFixed(1)}`,
      });
      renderFoldersTab();
    } catch (error) {
      console.warn('[map] the picture could not be kept on this device:', error.message);
    }

    const how = await saveBlob(blob, `${stamp}.png`);
    if (how === 'shared') briefly('Picture ready to share.');
    else if (how === 'downloaded') briefly('Picture saved.');
    else if (how === 'cancelled' && kept) briefly('Kept in Folders.');
  } catch {
    // A cross-origin tile taints the canvas and makes toDataURL throw. Every
    // source in the catalogue is checked for CORS by tools/check-layers.mjs
    // precisely so this does not happen, but a user-added one might not be.
    briefly('A map source would not allow the image to be saved.');
  }
}

/* ------------------------------------------------------------------ interactions */

/**
 * Make a layer answer to the pointer.
 *
 * `popup` is a choice because two things want to answer the same tap. A layer
 * that carries the reader's own data - a pin they saved, a track they opened -
 * is the whole answer, and its card is the right one. A queried overlay is
 * not: it is one agency's opinion among several under the same finger, and the
 * identify card exists precisely to gather all of them.
 *
 * With both, a tap on a trailhead opened two cards over each other saying the
 * same thing in different words, one of which had the save button. Which is
 * what got reported, and it reads as the map arguing with itself.
 *
 * ONCE PER LAYER ID, FOR THE LIFE OF THE PAGE
 *
 * A handler given a layer id belongs to the map, not to the layer: it outlives
 * the layer and answers again the moment a layer with that id comes back. The
 * callers re-add their layers after every basemap switch and every overlay
 * change that rebuilds the style - and bound them again each time. So every
 * switch added another copy of each handler, and each copy of the hover ones
 * runs a feature query on every mouse move. Five switches in, moving the mouse
 * over the map ran six queries against every pin on it. Reported as the map
 * slowing down the longer it was used, and fine again in a new tab.
 */
function bindFeatureInteractions(layerId, { popup = true } = {}) {
  state.interactiveLayers.add(layerId);
  if (state.boundLayers.has(layerId)) return;
  state.boundLayers.add(layerId);
  state.map.on('mouseenter', layerId, () => { state.map.getCanvas().style.cursor = 'pointer'; });
  state.map.on('mouseleave', layerId, () => { state.map.getCanvas().style.cursor = ''; });
  if (!popup) return;
  state.map.on('click', layerId, (event) => {
    const feature = event.features?.[0];
    if (!feature) return;
    if (cardHeld()) return;
    if (clusterUnder(event.point)) return;
    /*
     * One card per tap, and the saved copy's card.
     *
     * GL delivers a click to every layer with a feature under the point, so
     * a waypoint that is both in an open file and filed in a folder - the
     * usual state right after an import - opened two cards on top of each
     * other: the file's, offering "Save to folder", over the folder's, which
     * has Edit and Remove. The first handler to run claims the tap; and if a
     * saved pin is among what was hit, its card is the one drawn, whichever
     * layer this handler belongs to.
     */
    const tap = event.originalEvent;
    if (tap && state.claimedTap === tap) return;
    const live = [...state.interactiveLayers].filter((id) => state.map.getLayer(id));
    const hits = live.length ? state.map.queryRenderedFeatures(event.point, { layers: live }) : [];
    const chosen = hits.find((hit) => hit.properties?.itemId) || hits[0] || feature;
    if (tap) state.claimedTap = tap;
    showFeaturePopup(chosen, event.lngLat);
  });
}

/** The numbered group under a point, if there is one. */
function clusterUnder(point) {
  const live = [...state.clusterLayers].filter((id) => state.map.getLayer(id));
  if (!live.length || !point) return null;
  return state.map.queryRenderedFeatures(point, { layers: live })
    .find((hit) => live.includes(hit.layer?.id)) || null;
}

/**
 * A tap on a numbered group zooms in until it comes apart.
 *
 * The engine says at which zoom the group first splits; the map eases there,
 * centered on the group. Bound once per layer id for the life of the page,
 * for the reason bindFeatureInteractions gives.
 */
function bindClusterInteractions(layerId, sourceId) {
  state.clusterLayers.add(layerId);
  if (state.boundLayers.has(layerId)) return;
  state.boundLayers.add(layerId);
  state.map.on('mouseenter', layerId, () => { state.map.getCanvas().style.cursor = 'pointer'; });
  state.map.on('mouseleave', layerId, () => { state.map.getCanvas().style.cursor = ''; });
  state.map.on('click', layerId, (event) => {
    const feature = event.features?.[0];
    if (!feature || cardHeld()) return;
    const tap = event.originalEvent;
    if (tap && state.claimedTap === tap) return;
    if (tap) state.claimedTap = tap;
    openCluster(feature, typeof sourceId === 'function' ? sourceId() : sourceId);
  });
}

async function openCluster(feature, sourceId) {
  const here = state.map.getZoom();
  const zoom = await expansionZoom(state.map.getSource(sourceId), feature.properties?.cluster_id, here + 2);
  const [lng, lat] = feature.geometry?.coordinates || [];
  state.map.easeTo({
    ...(Number.isFinite(lng) && Number.isFinite(lat) ? { center: [lng, lat] } : {}),
    // Always at least one step in, so a tap is never a no-op, and never past
    // where every pin stands alone.
    zoom: Math.min(Math.max(zoom, here + 1), PIN_CLUSTER_OPTIONS.clusterMaxZoom + 1),
  });
}

/**
 * Clicking bare map drops a pin there.
 *
 * The gap this fills: everything the app knew about a place, it knew because
 * that place was already a waypoint in a file you imported. But most of the
 * time you are looking at a spot on the map — a pullout, a bend in a creek, a
 * gap in the trees — and want to know where it is and keep it. This makes any
 * point on the map answerable and savable without importing anything.
 *
 * Bound to the map rather than to a layer, so it fires anywhere; a click that
 * landed on an existing feature is left to that feature's own handler.
 */
function wireMapClicks() {
  state.map.on('click', (event) => {
    // The mouseup that ends a drawn region arrives here too, a moment later.
    if (Date.now() - state.regionDrawnAt < 400) return;
    // A card open on a touch screen is closed by its own controls, not by
    // the next tap - which would otherwise replace it with another.
    if (cardHeld()) return;
    /*
     * Armed by the probe button, and disarmed by using it.
     *
     * One shot rather than a mode you can forget you are in: the next tap
     * answers a question, and the one after that drops a pin as always.
     */
    /*
     * A mode rather than a one-shot, now that it is the default: you look at
     * one road, then the one it joins, then the one after that. Switching it
     * off after every answer would mean re-arming between each.
     */
    /*
     * A pin under the finger owns the tap, whatever mode is on.
     *
     * This check sat after the identify branch, so with identify on - which
     * is the default - tapping a saved pin opened its card *and* asked the
     * basemap what was under it, and the answer about the road came up over
     * the pin's own card. The pin's handler is the one with Edit and Remove
     * on it; the identify card is for ground nobody has marked.
     */
    if (clusterUnder(event.point)) return;
    const live = [...state.interactiveLayers].filter((id) => state.map.getLayer(id));
    const hits = live.length ? state.map.queryRenderedFeatures(event.point, { layers: live }) : [];
    if (hits.some((hit) => live.includes(hit.layer?.id))) return;

    if (state.probing) {
      probePoint([event.lngLat.lng, event.lngLat.lat], tapTolerance(event));
      return;
    }
    showDropPin([event.lngLat.lng, event.lngLat.lat]);
  });
}

/**
 * The dropped-pin popup: where this is, how high, what the sky is doing.
 *
 * `name` is for a pin that arrived on a link, which opens on this card so it
 * can be saved - under the name it was sent with rather than "Dropped pin".
 */
function showDropPin(position, { name = '' } = {}) {
  state.dropPopup?.remove();

  const given = String(name || '').trim();
  const content = el('div', { class: 'drop-pin' });
  const feature = {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: position },
    properties: {
      kind: 'waypoint', name: given || 'Dropped pin', description: '', icon: DEFAULT_PIN_ICON,
    },
  };

  // Our own close control rather than the engine's corner glyph: 26px,
  // unlabelled, and sitting on top of the title of any pin whose name filled
  // the line.
  const popup = new state.gl.Popup(cardOptions({ closeButton: false, maxWidth: '320px', offset: 12 }))
    .setLngLat(position);
  state.dropPopup = popup;

  const nameInput = el('input', {
    class: 'drop-pin-name', value: given || 'Dropped pin', 'aria-label': 'Name for this pin',
    oninput: (event) => { feature.properties.name = event.target.value.trim() || 'Dropped pin'; },
  });

  const coords = formatDD(position);
  const weatherLine = el('dd', { text: '…' });

  /*
   * The symbol is picked from a grid of the symbols themselves.
   *
   * It was a <select> of names, which on iOS opens a full-height native wheel
   * listing forty words — and "Plain pin" tells you nothing about what will be
   * on the map. The button shows the current mark; pressing it opens the marks.
   */
  const symbolButton = el('button', {
    class: 'drop-pin-symbol', type: 'button',
    'aria-haspopup': 'true', 'aria-expanded': 'false',
    title: 'Choose a symbol for this pin',
  });
  const symbolGrid = el('div', { class: 'drop-pin-symbols', hidden: true, role: 'group', 'aria-label': 'Symbols' });

  const paintSymbol = () => {
    symbolButton.innerHTML = `${pinIconSVG(feature.properties.icon, { size: 20 })}<span>Symbol</span>`;
  };

  // The same search as the folder editor's picker: forty words in a wheel was
  // already awkward, and there are a hundred and seventy symbols now.
  const symbolSearch = el('input', {
    class: 'icon-search', type: 'search', 'aria-label': 'Search symbols',
    placeholder: 'Search symbols \u2014 building, water, rail\u2026',
    oninput: () => paintSymbolList(),
  });
  const symbolChoice = (choice) => el('button', {
    class: `drop-pin-symbol-choice${choice.id === resolvePinIconId(feature.properties.icon) ? ' is-on' : ''}`,
    type: 'button', title: choice.name, 'aria-label': choice.name, dataset: { icon: choice.id },
    html: pinIconSVG(choice.id, { size: 19 }),
    onclick: () => {
      feature.properties.icon = choice.id;
      // By symbol, not by button: a road is listed under two groups.
      for (const node of symbolGrid.querySelectorAll('.drop-pin-symbol-choice')) {
        node.classList.toggle('is-on', node.dataset.icon === choice.id);
      }
      paintSymbol();
      symbolGrid.hidden = true;
      symbolButton.setAttribute('aria-expanded', 'false');
    },
  });
  const paintSymbolList = () => {
    const query = symbolSearch.value.trim();
    symbolGrid.replaceChildren(symbolSearch);
    if (query) {
      const found = searchPinIcons(query);
      symbolGrid.append(el('p', {
        class: 'drop-pin-symbols-group',
        text: found.length ? `${found.length} match${found.length === 1 ? '' : 'es'}` : 'Nothing matches that',
      }));
      if (found.length) symbolGrid.append(el('div', { class: 'drop-pin-symbols-row' }, found.map(symbolChoice)));
      return;
    }
    for (const [group, choices] of pinIconGroups()) {
      symbolGrid.append(
        el('p', { class: 'drop-pin-symbols-group', text: group }),
        el('div', { class: 'drop-pin-symbols-row' }, choices.map(symbolChoice)),
      );
    }
  };
  paintSymbolList();
  paintSymbol();
  symbolButton.addEventListener('click', () => {
    symbolGrid.hidden = !symbolGrid.hidden;
    symbolButton.setAttribute('aria-expanded', String(!symbolGrid.hidden));
  });

  const noteInput = el('textarea', {
    class: 'drop-pin-note', rows: '2', 'aria-label': 'Field notes for this pin',
    placeholder: 'Field notes…',
    oninput: (event) => { feature.properties.description = event.target.value; },
  });

  content.append(
    nameInput,
    el('dl', { class: 'popup-stats' }, [
      el('dt', { text: 'Coordinates' }),
      el('dd', {}, [
        el('span', { class: 'drop-pin-coords', text: coords }),
        el('button', {
          class: 'icon-button detail-copy', type: 'button', title: 'Copy coordinates',
          html: icons.copy,
          onclick: async (event) => {
            const button = event.currentTarget;
            const ok = await copyText(coords);
            button.classList.toggle('is-done', ok);
            if (ok) setTimeout(() => button.classList.remove('is-done'), 1400);
          },
        }),
      ]),
      el('dt', { text: 'Weather' }), weatherLine,
    ]),
    el('div', { class: 'drop-pin-fields' }, [symbolButton, symbolGrid, noteInput]),
    saveToFolderActions(feature, popup),
    el('div', { class: 'popup-bar' }, [
      labelledButton(icons.info, 'Details', {
        tone: 'ghost', title: 'Everything known about this place',
        onclick: () => {
          popup.remove();
          // Under its own name, when it has one, not as "Dropped pin".
          const named = feature.properties.name;
          showPointDetails(position, named === 'Dropped pin' ? '' : named);
        },
      }),
      labelledButton(icons.close, 'Close', {
        tone: 'ghost', title: 'Close this pin',
        onclick: () => popup.remove(),
      }),
    ]),
  );

  /*
   * Elevation is not here. It is one more line on a card that has to fit over
   * a map on a phone, it is the slowest of the lookups, and the Details tab
   * one button away carries it along with everything else about the point.
   * The forecast stays: it is the reason to drop a pin on a place you have not
   * driven to yet.
   */
  forecast(position).then((result) => {
    if (!result.ok) { weatherLine.textContent = result.reason; return; }
    const now = result.periods[0];
    weatherLine.textContent = `${now.temperature}°${now.unit} · ${now.short}`;
  }).catch(() => { weatherLine.textContent = 'unavailable'; });

  popup.setDOMContent(content).addTo(state.map);
  settleCard(popup);
}



/* ------------------------------------------------------------------ identify */

/**
 * How far from the tap a feature still counts as tapped, in screen pixels.
 *
 * Taken from the pointer event rather than from the device, because the device
 * is the wrong question: an iPad with a trackpad, a phone with a mouse and a
 * stylus on a touchscreen all break "is this a touch device". The event knows
 * what made it — and `width`/`height` are the real contact patch, so a thumb
 * gets more room than a fingertip.
 *
 * A road line is drawn two or three pixels wide. Asking for it within five
 * pixels of a mouse pointer is generous; asking within five of a finger is
 * asking somebody to hit a hair.
 */
function tapTolerance(event) {
  const source = event?.originalEvent || event;
  const kind = source?.pointerType || '';
  const patch = Math.max(source?.width || 0, source?.height || 0);

  if (kind === 'mouse') return 5;
  if (kind === 'pen') return 8;
  if (kind === 'touch') {
    // Chrome reports 1x1 for a synthetic touch and Safari has reported the
    // full finger box; clamp so neither extreme decides the answer.
    return Math.round(Math.min(30, Math.max(18, patch / 2 || 22)));
  }
  // No pointer information at all — a keyboard activation, or an older engine.
  return 12;
}

/** The overlays that are switched on AND can answer a question about a point. */
function identifiableOverlays() {
  return OVERLAYS.filter((entry) => entry.identify && state.overlays.get(entry.id)?.visible);
}

/**
 * Ask one ArcGIS service what is under a point.
 *
 * `identify` rather than a spatial query, because it takes a tolerance in
 * screen pixels and the whole problem is that a road is thinner than a finger.
 * It wants the map's own extent and pixel size to convert that tolerance into
 * ground distance, which is why both are passed rather than assumed.
 */
async function identifyAt(entry, position, { tolerance, bounds, size }) {
  const url = `${entry.identify.url}?f=json`
    + `&geometry=${encodeURIComponent(JSON.stringify({ x: position[0], y: position[1] }))}`
    + '&geometryType=esriGeometryPoint&sr=4326'
    + `&layers=${encodeURIComponent(`all:${entry.identify.layers}`)}`
    + `&tolerance=${tolerance}`
    + `&mapExtent=${bounds.join(',')}`
    + `&imageDisplay=${size.join(',')}`
    + '&returnGeometry=false';

  const response = await fetch(url);
  if (!response.ok) throw new Error(`${entry.name}: ${response.status}`);
  const body = await response.json();
  return (body?.results || []).map((result) => ({
    source: entry.identify.source || entry.name,
    // For the BLM routes this IS the answer: the service publishes the
    // designation as the sublayer name rather than as a field, so "Roads
    // Managed for Limited Public Motorized Use" arrives here and nowhere else.
    designation: result.layerName || '',
    /*
     * And it is a layer's name, not the feature's, which matters the moment
     * anything wants to name a pin after what was tapped. "Motor Vehicle Use
     * Map: Roads" is a true and useful heading and a terrible name for a place
     * you are trying to find again.
     */
    named: false,
    attributes: result.attributes || {},
    fields: entry.identify.fields || null,
    vehicles: Boolean(entry.identify.vehicles),
  }));
}

/** A field name as a human reads it: SEASONAL_START -> Seasonal start. */
function prettyField(name) {
  const words = String(name).replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
  return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase();
}

/**
 * An agency's own vocabulary, said the way a person would say it.
 *
 * A named `decode` first, because only the catalogue knows that "yearlong"
 * means open all year rather than restricted all year. Then a generic
 * tidy-up for everything else, so an unlisted value is still readable rather
 * than hidden: strip the leading `NAT - ` style code, and take the shouting
 * out of a name without mangling a reference number.
 */
function humaniseValue(raw, field) {
  const text = String(raw ?? '').trim();
  if (!text) return text;

  const named = field?.decode?.[text.toLowerCase()];
  if (named) return named;

  // "NAT - NATIVE MATERIAL" is a code and its own expansion. Keep the words.
  const expanded = /^[A-Z0-9]{1,6}\s+-\s+(.+)$/.exec(text);
  const body = expanded ? expanded[1] : text;

  /*
   * Title case only for text that is plainly a shouted phrase — letters,
   * spaces and the punctuation names carry. A reference like
   * DOI-BLM-NV-L000-2008-0001-RMP-EIS is also all capitals and title-casing it
   * would be vandalism, so it is left exactly as published.
   */
  if (!/^[A-Z][A-Z\s.'’-]*$/.test(body) || !/[A-Z]{2}/.test(body)) return body;
  return body.toLowerCase().replace(/(^|[\s.'’-])([a-z])/g, (all, edge, letter) => edge + letter.toUpperCase());
}

/** Values ArcGIS uses for "nothing here", which are not worth a row. */
const EMPTY_VALUES = new Set(['', 'null', 'Null', 'NULL', '<Null>', 'N/A', 'na', ' ']);

/**
 * The MVUM's vehicle columns, folded into one readable block.
 *
 * The schema is a column per class — `motorcycle`, `otherwheeled_ohv`,
 * `tracked_ohv_lt50inches` — each with a `<class>_datesopen` beside it. Listed
 * raw that is a dozen rows of "Yes"; paired up it is the answer to the only
 * question anybody taps a forest road to ask.
 */
function vehicleClasses(attributes) {
  const open = [];
  let total = 0;
  for (const [name, value] of Object.entries(attributes)) {
    if (/_datesopen$/i.test(name)) continue;
    const dates = attributes[`${name}_datesopen`] ?? attributes[`${name}_DATESOPEN`];
    // No `_datesopen` sibling means this is not a vehicle column at all.
    if (dates === undefined) continue;
    total += 1;

    const allowed = String(value ?? '').trim();
    // The service writes the class name itself when open and leaves it empty
    // when not, so anything present and not a plain no counts.
    if (!allowed || /^(no|n|0|closed)$/i.test(allowed)) continue;

    const when = String(dates ?? '').trim();
    open.push(prettyField(name) + (when && !/^01\/01.*12\/31$/.test(when) ? ` (${when})` : ''));
  }
  return { open, total };
}

function attributeRows(result) {
  // The basemap's own features come with their rows already chosen: there is
  // no service schema to order them by, and a vector tile's columns are not
  // the agency columns the rest of this function is built around.
  if (result.rows) return result.rows;

  const entries = Object.entries(result.attributes)
    .filter(([name, value]) => {
      if (/^(objectid|shape|globalid|fid)/i.test(name)) return false;
      return !EMPTY_VALUES.has(String(value ?? '').trim());
    });

  // A curated order when the catalogue names one, so the two fields anybody
  // actually wants — when it is open, and to what — are not row nineteen.
  if (result.fields?.length) {
    const wanted = [];
    for (const field of result.fields) {
      const hit = entries.find(([name]) => name.toLowerCase() === field.name.toLowerCase());
      if (hit) wanted.push([field.label || prettyField(hit[0]), humaniseValue(hit[1], field)]);
    }
    if (result.vehicles) {
      const classes = vehicleClasses(result.attributes);
      /*
       * Only when the service actually published vehicle columns.
       *
       * A row with none of them is a feature this schema says nothing about —
       * a trail sublayer, say — and printing "Open to: …" against it would be
       * inventing a statement. Silence is the honest output.
       *
       * And when the columns ARE there and none is open, that is not "no
       * restrictions noted": on a Motor Vehicle Use Map the designation IS the
       * permission, so an undesignated route is a closed one. Saying anything
       * softer than that could put somebody down a road they may not drive.
       */
      if (classes.total) {
        wanted.push(['Open to', classes.open.length
          ? classes.open.join(', ')
          : 'no class designated — on an MVUM that means closed to motor vehicles']);
      }
    }
    if (wanted.length) return wanted;
  }
  // Otherwise everything readable, capped: a raw ArcGIS row can be forty
  // columns of internal bookkeeping and a card over a map cannot hold that.
  return entries.slice(0, 10).map(([name, value]) => [prettyField(name), humaniseValue(value)]);
}

/**
 * One card for everything under the tap, grouped by who published it.
 *
 * Both agencies answer in the same words and mean different things by them —
 * "open to all vehicles" is a different legal statement under a Forest Service
 * MVUM than under a BLM travel management plan — so the source is a heading
 * rather than a footnote.
 */
function showIdentifyResults(position, groups, { pending = false } = {}) {
  state.dropPopup?.remove();

  const content = el('div', { class: 'identify-card' });
  const popup = new state.gl.Popup(cardOptions({ closeButton: false, maxWidth: '340px', offset: 12 }))
    .setLngLat(position);
  state.dropPopup = popup;

  /*
   * The heading is the wait, and only the wait.
   *
   * "On this spot" restated the card the reader is already looking at, and it
   * cost a line of a popup capped at 340px sitting over the map - the groups
   * below name what was found far better than a heading can. "Looking…" is a
   * different thing: while the services answer it is the only content there
   * is, and without it a tap reads as a tap that did nothing.
   */
  if (pending) content.append(el('h3', { class: 'identify-title', text: 'Looking…' }));
  const body = el('div', { class: 'identify-body' });
  content.append(body);

  if (!pending) {
    if (!groups.length) {
      body.append(el('p', {
        class: 'hint',
        text: 'Nothing mapped within reach of that tap. Try a little closer to the line, '
          + 'or switch on a road layer first.',
      }));
    }
    for (const group of groups) {
      const rows = attributeRows(group);
      /*
       * One prominent line per group, always.
       *
       * The card has a small grey caps kicker for the source and a bold line
       * for the thing itself, which reads well when the feature has a name.
       * When it does not - a drone grid cell, a nameless road - the bold line
       * was simply absent and the caps kicker was left doing the naming, so
       * the card went straight from a shouted layer name into a table.
       *
       * So a group with no name of its own promotes its source into the bold
       * slot and drops the kicker: the layer's name is what this is, and it
       * only needs saying once.
       */
      const heading = group.designation || group.source;
      const kicker = group.designation ? group.source : '';
      body.append(el('div', { class: 'identify-group' }, [
        kicker ? el('p', { class: 'identify-source', text: kicker }) : null,
        heading ? el('p', { class: 'identify-designation', text: heading }) : null,
        rows.length
          ? el('dl', { class: 'popup-stats' }, rows.flatMap(([label, value]) => [
            el('dt', { text: label }),
            el('dd', { text: String(value) }),
          ]))
          : null,
        // Where a layer can point at the thing you would do next. The drone
        // grid tells you a flight needs authorising; these are where you go
        // and ask for it.
        group.links?.length
          ? el('div', { class: 'identify-links' }, group.links.map((link) => el('a', {
            class: 'button button-ghost button-small',
            href: link.href,
            target: '_blank',
            rel: 'noopener noreferrer',
            text: link.label,
          })))
          : null,
      ]));
    }
    // The standing caveat about published layers lagging the agency's own map
    // belongs in a README or an FAQ, not on every card. Noted in
    // docs/state-layers.md until there is somewhere better for it.
  }

  /*
   * Everything you can do about this place, under one line.
   *
   * It used to be three stacked blocks with a rule above the first: Details and
   * Close on a row, then the navigation links, then Add to Trip and Save to
   * folder on rows of their own. Four rules' worth of vertical space on a card
   * that has to sit over a map, and no sense of which things were alternatives.
   * They are all one thing - what next - so they are one block: what this app
   * can do with the place, then who else can take you to it, then out.
   *
   * Close is a button on the last row, the way it is on a dropped pin. It spent
   * a while as a mark in the corner on the reasoning that dismissing a card is
   * not a thing you do with the place - true of the card and false of the app,
   * where every other popup ends in a labelled Close and this one did not.
   * Consistency is worth more here than the distinction, and the corner mark
   * had to fight the text beside it for room in any case.
   */
  const closing = labelledButton(icons.close, 'Close', {
    tone: 'ghost',
    title: 'Close this card',
    // The mark on the map goes with the card. Left behind it is a dot with
    // nothing on screen saying what it is.
    onclick: () => { popup.remove(); setProbeMark(null); },
  }, '');
  closing.classList.add('identify-close');

  const doing = [
    labelledButton(icons.info, 'Details', {
      tone: 'ghost',
      onclick: () => { popup.remove(); showPointDetails(position); },
    }),
  ];
  let savePanel = null;

  /*
   * The save belongs where the naming is.
   *
   * A trailhead used to answer a tap with two cards on top of each other: this
   * one, naming it and listing its attributes, and a second from the overlay's
   * own layer that knew almost nothing about it but had the save button.
   *
   * Only once the answer has arrived - offering to save "Looking…" would be
   * its own small lie - and only when something was found, because a tap on
   * empty ground has nothing to name.
   */
  if (!pending && groups.length) {
    /*
     * One press to a waypoint, beside the one that asks where to put it.
     *
     * A tap on a river or a road named it, listed what it is, and offered to
     * file it - and had no way to just keep it, which is what a dropped pin
     * has offered from the start. The same two words on the same kind of
     * place should not do different things depending on whether the app
     * happened to recognise the ground, so this is the dropped pin's button,
     * saving the same feature the folder picker beside it would save.
     */
    const feature = identifiedFeature(position, groups);
    doing.push(labelledButton(icons.pin, 'Save as waypoint', {
      tone: 'ghost',
      title: `Keep this as a waypoint in ${UNFILED_NAME}`,
      onclick: () => {
        const target = state.folders.unfiled();
        saveFeatureToFolder(feature, target.id, null);
        popup.remove();
        setProbeMark(null);
        toast(`Saved to “${target.name}”.`);
        openTab('folders');
      },
    }));
    const parts = saveToFolderParts(feature, popup);
    doing.push(...parts.actions);
    savePanel = parts.panel;
  }

  const going = !pending && groups.length
    ? directionsFor([position.lng ?? position[0], position.lat ?? position[1]])
    : [];

  /*
   * Close is always the last thing on the card, and on a card that found
   * nothing it shares its line with Details.
   *
   * A tap on empty ground has only one other button, so the two sit side by
   * side at full width - the shape a dropped pin's bar has always had, which
   * is the point: the same pair of buttons should not look like two different
   * things in two different popups. When there is a place to act on, the rows
   * above are three across and Close takes the line below rather than a third
   * of one, so it stays the last thing rather than moving up beside a save.
   */
  const rows = [];
  const closingRow = [closing];
  if (going.length || doing.length >= 3) {
    rows.push({ items: doing, tight: true });
    if (going.length) {
      rows.push({
        tight: true,
        // Each app's own mark, as in the details panel. This card has room
        // for the full names.
        items: going.map((one) => el('a', {
          class: 'button button-ghost button-small button-with-icon directions-app',
          href: one.url,
          target: '_blank',
          rel: 'noopener noreferrer',
          html: `${directionsMark(one.id)}<span>${escapeHTML(one.label)}</span>`,
        })),
      });
    }
  } else {
    closingRow.unshift(...doing);
  }
  rows.push({ items: closingRow, tight: false });

  content.append(el('div', { class: 'popup-tail' }, [
    ...rows.map((row) => popupRow(row.items, row.tight)),
    savePanel,
  ]));

  popup.setDOMContent(content).addTo(state.map);
  settleCard(popup);
  return { popup, body };
}

/**
 * A saveable pin for whatever the identify card just named.
 *
 * The card can be showing several agencies' answers for one finger. The name
 * to save under is the first one that has a name of its own — the groups
 * arrive most-specific first, and "Rough Trail Parking Lot" is a better pin
 * than "Recreation". Falling back to the source keeps the pin from being
 * called "Dropped pin" when the card plainly knows better.
 */
function identifiedFeature(position, groups) {
  /*
   * A group that names a thing beats one that names a layer, whatever order
   * they arrived in.
   *
   * The first attempt took the first designation there was, which put
   * "Motor Vehicle Use Map: Roads" on a pin dropped beside a lake the same
   * card had just called Fish Lake. Both strings are correct headings; only
   * one of them is a place.
   */
  const named = groups.find((group) => group.named && group.designation)
    || groups.find((group) => group.designation)
    || groups[0];
  /*
   * The source of the name, not of whichever group came first.
   *
   * This took the first group that had a source at all, which is a different
   * group from the one that supplied the name whenever a tap lands on more
   * than one thing. Reported from a waterfall saved as "Rocky Fork Creek" and
   * described as "From Road." - the water layer named it and the road layer
   * underneath it got the credit.
   */
  const source = named?.source || '';
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [position.lng ?? position[0], position.lat ?? position[1]] },
    properties: {
      kind: 'waypoint',
      name: named?.designation || named?.source || 'Dropped pin',
      /*
       * Only when the source says something the name does not.
       *
       * Reported: a waterfall saved as "Rocky Fork Creek" with "From Road."
       * underneath it. Two faults in one line. The source was taken from the
       * first group that had one rather than from the group that named the
       * thing - fixed above - and even corrected it would have read "From
       * Water.", which is the basemap's own category for the layer that just
       * supplied the name. An agency is worth naming, because it says where a
       * claim about the ground came from. A basemap category is not.
       */
      description: source && !named?.basemap && source !== named?.designation
        ? `From ${source}.`
        : '',
      icon: DEFAULT_PIN_ICON,
    },
  };
}

/**
 * What the basemap itself knows about a point.
 *
 * The agency layers answer "is this road open"; this answers the question that
 * comes first and far more often — what is that lake called, what is this
 * road, whose park am I standing in. It is already drawn on the screen, so it
 * costs a query against tiles that are in memory and no network at all, which
 * also means it still answers with the radio off.
 *
 * Only what is actually rendered comes back, which is the right rule: if you
 * cannot see it you did not tap it.
 */
function basemapFeatures(position, tolerance) {
  if (typeof state.map?.queryRenderedFeatures !== 'function') return [];

  let found = [];
  try {
    const point = state.map.project(position);
    /*
     * Twice, tight then wide.
     *
     * A finger is worth eighteen to thirty pixels of tolerance, and a box that
     * size over a trailhead returns the bridge, both trails, the preserve, the
     * forest around it and the county - a card nobody reads, and the reason
     * this was reported. Asking at four pixels first answers what was actually
     * under the fingertip; the wide box is the fallback for a tap that lands
     * on nothing, where returning something nearby is better than nothing.
     */
    const box = (radius) => state.map.queryRenderedFeatures([
      [point.x - radius, point.y - radius],
      [point.x + radius, point.y + radius],
    ]) || [];
    const precise = box(Math.min(4, tolerance));
    found = precise.some((feature) => describeMapFeature(feature)) ? precise : box(tolerance);
  } catch {
    // Raster basemaps have nothing to query and some engines throw rather than
    // return nothing. Either way the answer is the same: no vector features.
    return [];
  }

  const seen = new Set();
  const groups = [];
  for (const feature of found) {
    const described = describeMapFeature(feature);
    if (!described) continue;
    const key = `${described.source}:${described.designation}`;
    if (seen.has(key)) continue;
    seen.add(key);
    groups.push(described);
    // Four is a card. Six was the previous answer and still filled a phone
    // screen with a bridge, two trails, a preserve and a forest.
    if (groups.length >= 4) break;
  }
  return groups;
}

/* What each of the basemap's own source layers is called in words, and which
   of its columns carries the specific kind. */
/**
 * What a Mapbox landuse class can honestly be called.
 *
 * Anything not listed falls through unchanged, because most classes - `wood`,
 * `wetland`, `airport` - already say what they mean.
 */
const LAND_CLASS_LABELS = {
  national_park: 'Park or protected area',
  park: 'Park',
  nature_reserve: 'Nature reserve',
  protected_area: 'Protected area',
  forest: 'Forest',
  wood: 'Woodland',
  grass: 'Grassland',
  scrub: 'Scrub',
  agriculture: 'Farmland',
  cemetery: 'Cemetery',
  glacier: 'Glacier',
  rock: 'Rock',
  sand: 'Sand',
  snow: 'Snow',
  pitch: 'Sports pitch',
  school: 'School grounds',
  hospital: 'Hospital grounds',
};

/**
 * The schema the basemap on screen is drawn from.
 *
 * Everything below that reads a rendered feature has to ask this first. What
 * a source layer is called, which column holds the kind of thing it is, which
 * layer the roads are in — all of it differs between the two foundations, and
 * the identify card used to have Mapbox's answers written into it. Under
 * Protomaps that meant a tap on a road, a trail, a town or a summit answered
 * nothing at all: the layer there is called `roads` and the table only knew
 * `road`. Reported as "I click a trail and there is no data", which is exactly
 * what it did.
 */
const mapSchema = () => schemaFor(basemapById(state.basemapId));

/**
 * A rendered feature from one of our own queried overlays.
 *
 * The identify card was built to read Mapbox's source layers - water, road,
 * landuse - and everything else fell out of it. So every layer converted from
 * a raster to features became clickable in principle and silent in practice:
 * Colorado's facilities, Wyoming's parks, North Carolina's trails, Kentucky's
 * byways. A tap on a byway reported the basemap road beneath it because the
 * byway itself was never a candidate.
 *
 * The name comes from whatever the layer draws its label from, so it is the
 * same string on the map and in the card, and the rows are the columns the
 * query already asks for - minus the plumbing no reader wants.
 */
const PLUMBING = /^(objectid|globalid|fid|shape|se_anno|created_|last_edited|\w*_index|\w*_pk|\w*_sidx)/i;

function describeOverlayFeature(feature) {
  const overlayId = overlayIdFromLayer(feature.layer?.id || '');
  if (!overlayId) return null;
  const overlay = OVERLAYS.find((entry) => entry.id === overlayId);
  if (!overlay) return null;

  const properties = feature.properties || {};
  const labelField = overlay.query?.label;
  const fieldSpecs = overlay.query?.fields;
  /*
   * The heading does not repeat what the rows already say.
   *
   * The drone grid labels its cells with the ceiling, so the card read
   * "DRONE CEILINGS / 150" above a row reading "Ceiling  150 ft AGL" - the
   * same number twice, the second time with its units and the first time
   * looking like the name of something. A label field that is also spelled
   * out below is not a heading.
   *
   * And no fallback to the layer's own name: `source` above it is already the
   * layer's name, so that path only ever produced the title twice.
   */
  const named = (labelField && !fieldSpecs?.[labelField]) ? properties[labelField] : '';
  const name = named || properties.NAME || properties.Name || properties.name || '';

  const rows = [];
  // A layer may name its own columns; see overlayRows.
  if (fieldSpecs) {
    rows.push(...overlayRows(fieldSpecs, properties, humaniseValue));
  } else {
    for (const [key, value] of Object.entries(properties)) {
      if (rows.length >= 5) break;
      if (key === labelField || PLUMBING.test(key)) continue;
      if (value === null || value === undefined || value === '') continue;
      const label = key.replace(/_/g, ' ').toLowerCase().replace(/^./, (first) => first.toUpperCase());
      rows.push([label, humaniseValue(value)]);
    }
  }

  return {
    source: overlay.name,
    designation: String(name),
    // This one is the feature's own name, out of the field the catalogue
    // nominates — "Rough Trail Parking Lot" rather than "Recreation".
    named: Boolean(name),
    attributes: null,
    rows,
    links: overlayLinks(overlay.query?.links, properties),
  };
}

/** One rendered basemap feature as an identify group, or null if it says nothing. */
function describeMapFeature(feature) {
  // Ours first: an overlay feature has no Mapbox source layer and would
  // otherwise be dropped by the table below.
  const own = describeOverlayFeature(feature);
  if (own) return own;

  const schema = mapSchema();
  const kind = schema.identify?.[feature.sourceLayer];
  if (!kind) return null;

  const properties = feature.properties || {};
  const name = properties[schema.fields.nameEn] || properties[schema.fields.name] || '';
  const specific = properties[kind.field] || '';
  // A nameless patch of "grass" is not an answer to "what is here". A nameless
  // road is, because its surface and class are the answer — and a trail is a
  // road here, which is the case that made this matter.
  if (!name && feature.sourceLayer !== schema.layers.road) return null;

  /* Vector-tile columns are lower_snake_case — `national_park`, `street_limited`
     — which `humaniseValue` leaves alone because an agency code in that shape
     usually means something. Here it is just a word with a join in it. */
  const words = (value) => String(value).replace(/_/g, ' ').replace(/^./, (first) => first.toUpperCase());
  const rows = [];
  const add = (label, value) => {
    if (value === undefined || value === null || value === '') return;
    rows.push([label, words(humaniseValue(value))]);
  };
  /*
   * Mapbox's class, translated - not passed through as a designation.
   *
   * `landuse.class` is a *rendering* category. Mapbox files national parks,
   * state parks, state forests, national forests and nature preserves all
   * under `national_park`, so printing it verbatim told a reader that Conkles
   * Hollow State Nature Preserve - an Ohio DNR preserve - is a national park
   * unit. It is not, and the basemap never claimed it was; we misread a
   * styling bucket as a fact about jurisdiction.
   *
   * The honest label names the bucket. Which agency actually holds it is a
   * question the state layers and the land lookup can answer and the basemap
   * cannot.
   */
  add('Kind', LAND_CLASS_LABELS[specific] ?? specific);
  if (feature.sourceLayer === schema.layers.road) {
    add('Route', properties[schema.fields.ref]);
    // Surface is a Mapbox column. Protomaps has none, so the row is absent
    // there rather than empty — a schema that cannot answer says nothing.
    if (schema.fields.surface) add('Surface', properties[schema.fields.surface]);
    if (properties.structure && properties.structure !== 'none') add('Structure', properties.structure);
    /*
     * Protomaps carries the same three facts as booleans instead of one word.
     * Worth reporting: whether the thing under your finger is a bridge is the
     * kind of question asked while looking at a river crossing on a paper map.
     */
    if (properties.is_bridge === true || properties.is_bridge === 'true') add('Structure', 'Bridge');
    else if (properties.is_tunnel === true || properties.is_tunnel === 'true') add('Structure', 'Tunnel');
  }
  const elevation = properties.elevation_ft
    ? `${properties.elevation_ft} ft`
    : properties[schema.fields.elevation || 'elevation'] || '';
  if (elevation) add('Elevation', typeof elevation === 'string' ? elevation : `${elevation} m`);

  return {
    source: kind.source,
    /*
     * From the basemap, not from an agency.
     *
     * The difference matters when a pin is saved: "From Forest Service MVUM"
     * tells you where a claim came from and is worth keeping, while
     * "From Road." is the basemap's own word for the layer that already
     * supplied the name, and says nothing at all.
     */
    basemap: true,
    designation: name || (specific ? words(humaniseValue(specific)) : '') || kind.source,
    // Only where the tile actually carried one. The fallbacks below it are a
    // class spelled as a word — "Track" — which names a kind of thing and not
    // a thing.
    named: Boolean(name),
    attributes: null,
    rows,
  };
}

/** Run every visible identifiable layer against one point, and show the answer. */
async function probePoint(position, tolerance) {
  const layers = identifiableOverlays();

  // The marker goes down first and stays until the card is dismissed. Without
  // it a tap that lands on nothing leaves no trace of where it landed, and a
  // card about "this spot" with nothing marking the spot is a riddle.
  setProbeMark(position);

  const onTheMap = basemapFeatures(position, tolerance);
  if (!layers.length) {
    showIdentifyResults(position, onTheMap);
    return;
  }

  showIdentifyResults(position, onTheMap, { pending: true });

  const bounds = state.map.getBounds();
  const extent = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
  const canvas = state.map.getCanvas();
  const size = [Math.round(canvas.clientWidth || 800), Math.round(canvas.clientHeight || 600), 96];

  // Every layer at once, and one slow service does not hold up the rest.
  const answers = await Promise.allSettled(layers.map((entry) => identifyAt(entry, position, {
    tolerance, bounds: extent, size,
  })));

  const groups = [];
  for (const [index, answer] of answers.entries()) {
    if (answer.status === 'rejected') {
      console.warn(`[identify] ${layers[index].name}:`, answer.reason?.message || answer.reason);
      continue;
    }
    groups.push(...answer.value);
  }

  showIdentifyResults(position, [...groups, ...onTheMap]);
}

/** Arm the next tap to ask what is under it, rather than drop a pin. */
function armProbe(button) {
  state.probing = !state.probing;
  button.classList.toggle('is-on', state.probing);
  button.setAttribute('aria-pressed', String(state.probing));
  dom.app?.classList.toggle('is-probing', state.probing);
  toast(state.probing
    ? 'Tap the map to see what is there.'
    : 'Tapping the map drops a pin again.', { tone: 'info' });
}

/**
 * Show the Details tab for a place that is not a saved pin.
 *
 * The name is for a point that arrived from somebody else's link. Without it
 * the receiving end titled every shared place "Dropped pin" and told the
 * reader it was "wherever you last clicked the map", which they had not done -
 * and re-sharing from that panel sent the name on as "Dropped pin", so it
 * degraded on every hop. Clicking the map passes none, which clears it.
 */
function showPointDetails(position, name = '', { open = true } = {}) {
  state.selectedPin = null;
  state.scratchName = String(name || '').trim();
  state.scratchPoint = position;
  setProbeMark(position);
  renderDetailsTab();
  if (open) openTab('details');
}

/** Remember which saved pin the Details tab should describe, and show it. */
function selectPin(folderId, itemId, { open = true } = {}) {
  state.selectedPin = folderId && itemId ? { folderId, itemId } : null;
  // A saved pin draws itself; the scratch mark beside it would be a second dot
  // on the same spot.
  if (state.selectedPin) { state.scratchPoint = null; setProbeMark(null); }
  renderDetailsTab();
  if (!open) return;
  // Picked from a list on a phone, the map is flying to it: the sheet comes
  // down to halfway so the flight ends somewhere that can be seen.
  if (sheetLayout()) setSheetFull(false);
  openTab('details');
}

function showFeaturePopup(feature, lngLat, { edit = false, identity = null } = {}) {
  /*
   * Identity is passed in, not read off the feature.
   *
   * `folderId` and `itemId` are stamped on in toGeoJSON, for the copy that goes
   * to the map source — the stored feature carries neither. So a popup opened
   * from the folder tree or the waypoint list looked at a pin that was plainly
   * already filed and offered to file it, because from here it was
   * indistinguishable from a dropped marker.
   */
  const props = { ...(feature.properties || {}), ...(identity || {}) };
  const rows = [];
  // Values arriving from a GL query are stringified; values from our own state
  // are not. Normalise before testing them.
  const number = (value) => (typeof value === 'string' ? Number(value) : value);

  const distance = number(props.distance_m);
  if (Number.isFinite(distance) && distance > 0) rows.push(['Distance', formatDistance(distance, state.units)]);
  const ascent = number(props.ascent_m);
  if (Number.isFinite(ascent) && ascent > 0) rows.push(['Ascent', formatElevation(ascent, state.units)]);
  const descent = number(props.descent_m);
  if (Number.isFinite(descent) && descent > 0) rows.push(['Descent', formatElevation(descent, state.units)]);
  const high = number(props.elevation_max_m);
  if (Number.isFinite(high)) rows.push(['High point', formatElevation(high, state.units)]);
  const duration = number(props.duration_s);
  if (Number.isFinite(duration) && duration > 0) rows.push(['Moving time', formatDuration(duration)]);
  if (props.folderName) rows.push(['Folder', props.folderName]);
  else if (props.folder) rows.push(['Folder', props.folder]);

  const description = props.description ? String(props.description).slice(0, 1200) : '';

  /*
   * The pin's own mark, beside its name.
   *
   * It used to be a row in the stats reading "Symbol: waterfall" — a word for a
   * picture the map is already drawing, halfway down the card. Next to the
   * title it identifies the pin at a glance and takes no line of its own.
   */
  const glyph = props.kind === 'waypoint' || props.icon
    ? el('span', {
      class: 'popup-mark',
      style: `--pin:${pinColorFor(props)}`,
      html: pinIconSVG(props.icon || DEFAULT_PIN_ICON, { size: 15, stroke: 2 }),
    })
    : null;

  // Named so that "how many cards did one tap open" is a question a test can
  // ask. It was an anonymous div, and the two-cards-at-once bug lived behind
  // exactly that.
  const content = el('div', { class: 'feature-popup' });
  content.append(el('div', { class: 'popup-head' }, [
    glyph,
    el('div', { class: 'popup-head-text' }, [
      el('div', { class: 'popup-title', text: props.name || 'Untitled' }),
      el('div', { class: 'popup-kind', text: props.kind || 'feature' }),
    ]),
  ]));

  if (description) {
    content.append(linkedText(description, 'popup-desc'));
  }

  // Where this place is written up. On the popup because that is where a
  // reader is when they want to know more, rather than two taps further in.
  const popupLink = pinLinkButton(props, { className: 'popup-link' });
  if (popupLink) content.append(el('div', { class: 'popup-link-row' }, [popupLink]));

  // The latest field note, trimmed. A popup is a glance, and "gate locked" is
  // exactly the kind of thing you want at a glance rather than two taps away.
  const latest = latestNote(props);
  if (latest?.text) {
    const trimmed = String(latest.text).length > NOTE_PREVIEW
      ? `${String(latest.text).slice(0, NOTE_PREVIEW).trimEnd()}…`
      : String(latest.text);
    content.append(el('div', { class: 'popup-note' }, [
      el('span', { class: 'popup-note-mark', html: icons.note }),
      el('div', {}, [
        el('div', { class: 'popup-note-text', text: trimmed }),
        el('div', { class: 'popup-note-date', text: formatDate(new Date(latest.at)) }),
      ]),
    ]));
  }

  if (rows.length) {
    content.append(el('dl', { class: 'popup-stats' }, rows.flatMap(([k, v]) => [
      el('dt', { text: k }),
      el('dd', { text: v }),
    ])));
  }

  const popup = new state.gl.Popup(cardOptions({ closeButton: true, maxWidth: '300px', offset: 12 }))
    .setLngLat(feature.geometry?.type === 'Point' ? feature.geometry.coordinates : lngLat);

  content.append(props.itemId
    ? savedItemActions(props, popup, content)
    : saveToFolderActions(feature, popup));

  popup.setDOMContent(content).addTo(state.map);
  settleCard(popup);

  // Opened from an edit button rather than from the map: skip the read-only
  // step nobody asked for.
  if (edit && props.itemId) openPopupEditor(content, props, popup);
}

/**
 * Rename a pin, rewrite its note, and restyle it, without leaving the map.
 *
 * Replaces the popup's own body rather than opening a second surface: there is
 * one thing being edited and it is the thing under the cursor.
 *
 * `host` is the node this file put inside the popup, never the popup's own
 * container — that also holds the close button, and under a stubbed engine it
 * can turn out to be document.body.
 */
function openPopupEditor(host, props, popup) {
  if (!host || host.querySelector('.popup-edit')) return;

  const folder = state.folders.get(props.folderId);
  const current = folder?.items.find((item) => item.id === props.itemId);
  if (!current) return;

  const live = current.feature.properties;
  const name = el('input', {
    type: 'text', class: 'popup-edit-name', value: live.name || '', 'aria-label': 'Name',
  });
  const description = el('textarea', {
    class: 'popup-edit-note', rows: '3', 'aria-label': 'Note',
    placeholder: 'What is here, where to park, what to watch for…',
  });
  description.value = live.description || '';

  let icon = resolvePinIconId(live.icon || DEFAULT_PIN_ICON);
  // The palette color the pin is drawn in, which saving writes back: how a
  // color from before the palette changed becomes one of its colors.
  // A pin with none of its own is drawn in Ink, so Ink is the one chosen.
  let colour = pinColorFor(live);

  // Matched as a color rather than as a string, so capitals count.
  const popupColors = [...FOLDER_COLORS];
  const swatches = el('div', { class: 'popup-edit-colours' }, popupColors.map((value) => {
    const button = el('button', {
      class: `popup-swatch${readColor(value) === readColor(colour) ? ' is-on' : ''}`,
      type: 'button', style: `background:${value}`,
      'aria-label': COLOR_NAMES[value] || `Color ${value}`, title: COLOR_NAMES[value] || value,
      'aria-pressed': String(readColor(value) === readColor(colour)),
      onclick: () => {
        colour = value;
        for (const node of swatches.children) {
          node.classList.toggle('is-on', node === button);
          node.setAttribute('aria-pressed', String(node === button));
        }
        symbol.repaint();
      },
    });
    return button;
  }));

  // While the list is open it is the card: the name, note and colors step
  // aside, or the card grows upward past the top of the screen.
  const symbol = symbolPicker(icon, {
    color: () => colour,
    onPick: (id) => { icon = id; },
    onToggle: (open) => form.classList.toggle('is-choosing-symbol', open),
  });

  const form = el('div', { class: 'popup-edit' }, [
    name,
    description,
    el('div', { class: 'popup-edit-row' }, [symbol.node]),
    swatches,
    el('div', { class: 'popup-actions' }, [
      el('button', {
        type: 'button', class: 'is-primary', text: 'Save',
        onclick: () => {
          state.folders.editItem(props.folderId, props.itemId, {
            name: name.value,
            description: description.value,
          });
          state.folders.styleItems(props.folderId, { color: storedPinColor(colour), icon }, [props.itemId]);
          popup.remove();
          toast('Pin updated.', { tone: 'ok' });
        },
      }),
      el('button', { type: 'button', text: 'Cancel', onclick: () => popup.remove() }),
    ]),
  ]);

  host.replaceChildren(form);
  keepCardInViewAsItGrows(host, popup);
  name.focus();
  name.select();
}

/** Actions for a feature that is not yet in a folder: pick one and save. */
/**
 * The same two actions, as pieces rather than a block.
 *
 * The identify card wants them on one row beside Details, and the other two
 * callers want them stacked as they were. Returning the parts lets each
 * compose, rather than every caller unpicking a div somebody else built.
 */
function saveToFolderActions(feature, popup) {
  const { actions, panel } = saveToFolderParts(feature, popup);
  return el('div', { class: 'popup-actions popup-save' }, [...actions, panel]);
}

function saveToFolderParts(feature, popup) {
  /*
   * One button, and the choice only after it is pressed.
   *
   * Before, a folder select and a name field sat on the card at all times,
   * neither labelled — so a card for a pin nobody had asked to save showed
   * "New folder" above a box reading "Saved places", and it was anyone's guess
   * what either did. Now the card asks nothing until you say you want to save,
   * and then it says what each field is for.
   */
  const folders = sortedFolders();

  const select = el('select', { class: 'popup-folder', 'aria-label': 'Folder to save into' }, [
    ...folderOptions(),
    el('option', { value: '__new__', text: folders.length ? 'New folder…' : 'New folder' }),
  ]);
  select.value = folders.length ? folders[folders.length - 1].id : '__new__';

  const newName = el('input', {
    type: 'text', class: 'popup-new-folder', value: 'Saved places',
    placeholder: 'Name the new folder', 'aria-label': 'Name for the new folder',
  });
  const newLabel = el('label', { class: 'popup-label popup-new-folder-label', text: 'New folder name' });

  const showName = () => {
    const isNew = select.value === '__new__';
    newName.hidden = !isNew;
    newLabel.hidden = !isNew;
  };
  select.addEventListener('change', showName);
  showName();

  const panel = el('div', { class: 'popup-save-panel', hidden: true }, [
    el('label', { class: 'popup-label', text: 'Save into' }),
    select,
    newLabel,
    newName,
    el('div', { class: 'popup-save-confirm' }, [
      el('button', {
        type: 'button', class: 'is-primary', text: 'Save',
        onclick: () => {
          saveFeatureToFolder(feature, select.value,
            select.value === '__new__' ? newName.value : null);
          popup.remove();
          openTab('folders');
        },
      }),
      el('button', {
        type: 'button', text: 'Cancel',
        onclick: () => { panel.hidden = true; opener.hidden = false; },
      }),
    ]),
  ]);

  /*
   * The same weight as Details and Close, and a mark instead of a slab.
   *
   * A full-width clay button for a thing nobody had asked for yet was the
   * loudest element on a card that has to fit over a map, and it cost a whole
   * row of height to say two words. The commit button inside the panel keeps
   * the colour — that one IS the decision.
   */
  const opener = labelledButton(icons.folder, 'Save to folder', {
    tone: 'ghost',
    title: 'Save this pin into a folder',
    onclick: () => { panel.hidden = false; opener.hidden = true; select.focus(); },
  });
  opener.classList.add('popup-save-open');

  /*
   * One press to the trip you are actually planning.
   *
   * The folder picker below can reach it in three, and three is enough to stop
   * bothering — which is how a queue ends up half-built. The trip on now wins,
   * then the next one coming up; if there is no trip there is no button.
   */
  const trip = plannableTrip();
  const children = [opener];
  if (trip) {
    const send = labelledButton(icons.route, `Add to ${trip.name}`, {
      tone: 'ghost',
      title: `Put this in the ${trip.name} queue`,
      onclick: () => {
        saveFeatureToFolder(feature, trip.id, null);
        popup.remove();
        openTab('folders');
      },
    });
    send.classList.add('popup-send-trip');
    children.unshift(send);
  }

  return { actions: children.filter((node) => node !== panel), panel };
}

/**
 * The trip a stop should go into if you press one button.
 *
 * On now beats coming up, and coming up beats finished — a trip you are
 * driving is the one you are adding to, and a trip that is over is not a queue
 * any more. Ties broken by which starts first, because the imminent one is the
 * one being packed for.
 */
function plannableTrip() {
  const ranked = state.folders.list()
    .filter((folder) => folder.trip)
    .map((folder) => ({ folder, standing: tripStanding(folder.trip) }))
    .filter((entry) => entry.standing && entry.standing.state !== 'over')
    .sort((a, b) => {
      if (a.standing.state !== b.standing.state) return a.standing.state === 'on' ? -1 : 1;
      return a.folder.trip.from.localeCompare(b.folder.trip.from);
    });

  return ranked.length ? ranked[0].folder : null;
}

/**
 * Actions for a feature already saved in a folder.
 *
 * Two rows: where it is filed, then what to do with it. They used to share
 * one wrapping row, so on a narrow card the folder menu and Details sat on one
 * line and Edit and Remove fell to the next - a layout decided by the width of
 * a folder's name rather than by what the buttons are.
 */
function savedItemActions(props, popup, content) {
  const others = state.folders.list().some((folder) => folder.id !== props.folderId);
  const rows = [];

  if (others) {
    // "Change folder", not "Move to": Move, beside it, moves the pin itself.
    const select = el('select', { class: 'popup-move', 'aria-label': 'Change folder' }, [
      el('option', { value: '', text: 'Change folder…' }),
      ...folderOptions({
        // Its own folder stays in the menu so its subfolders still sit under
        // it, and is greyed, because moving a pin to where it is does nothing.
        label: (folder) => (folder.id === props.folderId ? `${folder.name} (here)` : folder.name),
        unavailable: (folder) => folder.id === props.folderId,
      }),
    ]);
    select.addEventListener('change', () => {
      if (!select.value) return;
      state.folders.moveItem(props.itemId, props.folderId, select.value);
      popup.remove();
    });
    rows.push(el('div', { class: 'popup-move-row' }, [select]));
  }

  const buttons = [
    labelledButton(icons.info, 'Details', {
      tone: 'ghost',
      title: 'Everything known about this place',
      onclick: () => { popup.remove(); selectPin(props.folderId, props.itemId); },
    }),

    // A pin dropped a little wrong, or brought in from a GPS that was, had
    // no way to be put right short of deleting it and starting over.
    labelledButton(icons.move, 'Move', {
      tone: 'ghost',
      title: 'Drag this pin to a new spot',
      onclick: () => startPinMove(props, popup),
    }),

    /*
     * Edit here, on the pin, rather than by jumping to its row in the list.
     *
     * The old button opened the Folders tab, re-rendered it and anchored an
     * editor to the matching row — fine with a dozen pins and useless with a
     * thousand, which is what a GaiaGPS export actually contains. The pin is
     * already on screen and already the thing you are pointing at.
     */
    labelledButton(icons.pencil, 'Edit', {
      tone: 'ghost',
      title: 'Change the name, note, icon or color',
      onclick: () => openPopupEditor(content, props, popup),
    }),

    labelledButton(icons.trash, 'Remove', {
      tone: 'ghost',
      title: 'Delete this waypoint',
      onclick: () => {
        if (!confirmPinDelete(props.name)) return;
        const gone = pinsNamed([{ folderId: props.folderId, itemId: props.itemId }]);
        state.folders.removeItem(props.folderId, props.itemId);
        forgetUploadedPhotos(gone);
        popup.remove();
      },
    }),
  ];
  rows.push(el('div', { class: 'popup-button-row' }, buttons));

  return el('div', { class: 'popup-actions is-saved' }, rows);
}

/**
 * Drag a saved pin to a new spot.
 *
 * The card closes and a live copy of the pin sits on top of the saved one,
 * ringed in white so it reads as the one in hand. Drag it, or tap the map
 * where it should be - a small target under a thumb is hard to pick up, and
 * a tap is easier to aim. A bar under the search says so, with Cancel and
 * Save here. The saved pin stays where it was until Save, so you can see
 * where it came from; Escape, Cancel and Android's back button leave it
 * there.
 *
 * While it runs, a tap on the map only moves the pin: cardHeld() says a card
 * is up, which is what keeps the map's other taps from opening one.
 */
function startPinMove(props, popup) {
  const map = state.map;
  const gl = state.gl;
  const folder = state.folders.get(props.folderId);
  const item = folder?.items.find((entry) => entry.id === props.itemId);
  const geometry = item?.feature?.geometry;
  if (!map || !gl?.Marker || geometry?.type !== 'Point') return;
  popup?.remove();
  stopPinMove();

  const pin = item.feature.properties || {};
  const name = String(pin.name || '').trim() || 'this pin';
  const mark = el('div', {
    class: 'pin-mover', style: `--pin:${pinColorFor(pin)}`,
    title: `Drag ${name} to its new spot`,
    html: pinIconSVG(resolvePinIconId(pin.icon), { size: 18 }),
  });
  const marker = new gl.Marker({ element: mark, draggable: true })
    .setLngLat(geometry.coordinates.slice(0, 2))
    .addTo(map);

  const save = () => {
    const { lng, lat } = marker.getLngLat();
    const moved = state.folders.placeItem(props.folderId, props.itemId, [lng, lat]);
    stopPinMove();
    if (moved) toast(`Moved ${name}.`, { tone: 'ok', timeout: 2500 });
  };
  const bar = el('div', { class: 'pin-move-bar', role: 'group', 'aria-label': `Move ${name}` }, [
    el('p', { class: 'pin-move-text', text: 'Drag the pin, or tap the map where it goes.' }),
    el('div', { class: 'pin-move-buttons' }, [
      el('button', { class: 'button', type: 'button', text: 'Cancel', onclick: () => stopPinMove() }),
      el('button', { class: 'button button-primary', type: 'button', text: 'Save here', onclick: save }),
    ]),
  ]);
  document.querySelector('.map-surface')?.append(bar);

  const place = (event) => { if (event.lngLat) marker.setLngLat(event.lngLat); };
  const key = (event) => { if (event.key === 'Escape') stopPinMove(); };
  map.on('click', place);
  document.addEventListener('keydown', key);
  state.movingPin = {
    folderId: props.folderId,
    itemId: props.itemId,
    end: () => {
      map.off('click', place);
      document.removeEventListener('keydown', key);
      marker.remove();
      bar.remove();
    },
  };
  bar.querySelector('.button-primary')?.focus({ preventScroll: true });
}

/** Put the pin being moved down where it was, if one is. */
function stopPinMove() {
  const moving = state.movingPin;
  if (!moving) return false;
  state.movingPin = null;
  moving.end();
  return true;
}

/**
 * Ask before a pin goes, as a folder, a trip's pins and a table selection
 * already did.
 *
 * A pin was the one thing deleted on a single tap - the Remove on its card,
 * and the cross at the end of its row, which on a phone sits a thumb's width
 * from the colour button. There is no undo, and a pin can carry a note and
 * photographs that exist nowhere else.
 */
function confirmPinDelete(name, folderName = '') {
  const what = String(name || '').trim() ? `“${String(name).trim()}”` : 'this pin';
  const where = folderName ? ` from “${folderName}”` : '';
  // eslint-disable-next-line no-alert
  return window.confirm(`Delete ${what}${where}? This cannot be undone.`);
}

/* ------------------------------------------------------------------ documents */

async function addDocument({ name, doc, origin, slug = null, fit = true }) {
  const key = uniqueKey(slug || name || doc.name);
  const entry = {
    key, slug, origin,
    name: name || doc.name || 'Untitled map',
    doc, color: nextColor(), visible: true, bound: false,
  };
  state.documents.set(key, entry);
  addDocumentLayers(entry);
  state.activeKey = key;
  renderFoldersTab();   // the "file from an open file" button appears with the first file

  renderMapsTab();
  renderDetailsTab();
  writeURL();
  if (fit) fitTo(doc.bbox);
  return entry;
}

function removeDocument(key) {
  removeDocumentLayers(key);
  state.documents.delete(key);
  if (state.activeKey === key) state.activeKey = [...state.documents.keys()].pop() || null;
  setHighlight(null);
  renderMapsTab();
  renderDetailsTab();
  writeURL();
}

async function loadFromCatalog(slug, { fit = true } = {}) {
  const existing = [...state.documents.values()].find((d) => d.slug === slug);
  if (existing) {
    state.activeKey = existing.key;
    renderMapsTab();
    renderDetailsTab();
    if (fit) fitTo(existing.doc.bbox);
    return existing;
  }

  const record = findMap(state.catalog, slug);
  if (!record) {
    toast(`No map named “${slug}” in the catalog.`, { tone: 'error' });
    return null;
  }

  setStatus(true, `Loading ${record.title}…`);
  try {
    const url = record.path || `data/maps/${record.file}`;
    const response = await fetch(url, { cache: 'default' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const isBinary = /\.kmz$/i.test(url);
    const payload = isBinary ? await response.arrayBuffer() : await response.text();
    const doc = await parseMapFile(payload, url);
    return await addDocument({ name: record.title || doc.name, doc, origin: 'catalog', slug, fit });
  } catch (error) {
    toast(`Could not load “${record.title || slug}”: ${error.message}`, { tone: 'error', timeout: 9000 });
    return null;
  } finally {
    setStatus(false);
  }
}

/* ------------------------------------------------------------------ file input */

/**
 * Populate the "send waypoints to" picker beside the drop zone.
 *
 * Opening a file and then separately filing its waypoints was two steps for
 * what is nearly always one intent, so the destination is chosen up front.
 */
function renderDropTarget() {
  if (!dom.dropTarget) return;
  const previous = dom.dropTarget.value;
  dom.dropTarget.replaceChildren(
    el('option', { value: '', text: 'Show it on the map' }),
    ...folderOptions({ label: (folder) => `File waypoints into “${folder.name}”` }),
    el('option', { value: '__new__', text: 'File waypoints into a new folder' }),
  );
  if (previous && [...dom.dropTarget.options].some((o) => o.value === previous)) dom.dropTarget.value = previous;
}

/** Apply the drop-zone destination to a freshly opened document. */
function fileOpenedDocument(entry) {
  const choice = dom.dropTarget?.value;
  if (!choice) return null;

  const features = filedFeaturesOf(entry);
  if (!features.length) return null;

  const folder = choice === '__new__' ? state.folders.create(entry.name) : state.folders.get(choice);
  if (!folder) return null;

  const { added, skipped } = state.folders.addFeatures(folder.id, features);
  markFiled(entry);
  // A new folder becomes the standing destination, which is what you want when
  // opening several files that belong to the same trip.
  if (choice === '__new__') { renderDropTarget(); dom.dropTarget.value = folder.id; }
  return { folder, added, skipped };
}

function wireDropzone() {
  // Every file on a phone, the extension list on a computer: see pickerAccept.
  if (dom.fileInput) {
    const accept = pickerAccept(dom.fileInput.getAttribute('accept') || '', {
      native: appShell().native,
      userAgent: navigator.userAgent || '',
      // An iPad says it is a Mac, and gives itself away with a touch screen.
      touchMac: /Macintosh/.test(navigator.userAgent || '') && (navigator.maxTouchPoints || 0) > 1,
    });
    if (accept) dom.fileInput.setAttribute('accept', accept);
    else dom.fileInput.removeAttribute('accept');
  }
  dom.dropzone?.addEventListener('click', () => dom.fileInput.click());
  dom.fileInput?.addEventListener('change', (event) => {
    handleFiles([...event.target.files]);
    event.target.value = '';
  });

  let depth = 0;
  const onDragEnter = (event) => {
    if (![...(event.dataTransfer?.types || [])].includes('Files')) return;
    event.preventDefault();
    depth++;
    dom.app.classList.add('is-dragging');
  };
  const onDragLeave = () => {
    depth = Math.max(0, depth - 1);
    if (!depth) dom.app.classList.remove('is-dragging');
  };

  window.addEventListener('dragenter', onDragEnter);
  window.addEventListener('dragover', (event) => {
    if ([...(event.dataTransfer?.types || [])].includes('Files')) event.preventDefault();
  });
  window.addEventListener('dragleave', onDragLeave);
  window.addEventListener('drop', (event) => {
    if (!event.dataTransfer?.files?.length) return;
    event.preventDefault();
    depth = 0;
    dom.app.classList.remove('is-dragging');
    handleFiles([...event.dataTransfer.files]);
  });
}

/* ---------------- Google Maps saved lists ---------------- */

/** Each list in turn, so one review card is on screen at a time. */
async function reviewGoogleLists(files) {
  for (const file of files) {
    let text = '';
    try {
      text = await file.text();
    } catch (error) {
      toast(`${file.name}: ${error.message}`, { tone: 'error' });
      continue;
    }
    if (!looksLikeGoogleList(text)) {
      toast(`“${file.name}” is not a Google Maps saved list. A CSV is read only when it comes `
        + 'from the Saved folder of a Google Takeout export.', { tone: 'error', timeout: 9000 });
      continue;
    }
    await reviewGoogleList(file.name, text);
  }
}

/**
 * A Google Maps saved list, placed and checked before it becomes waypoints.
 *
 * Takeout leaves the positions out of a list, so each place is either read
 * from its link or looked up by name - OpenStreetMap on a free account,
 * Mapbox on Premium - and then shown, every one, with what it matched and a
 * choice where there was more than one. A place name is not a place, and a
 * list somebody built over years is not something to guess at quietly. What
 * is kept becomes a document like any opened file, and the usual question of
 * which folder it goes in follows.
 *
 * Resolves when the card is closed, whichever way.
 */
function reviewGoogleList(filename, text) {
  return new Promise((resolve) => {
    let list;
    try {
      list = readGoogleList(text, filename);
    } catch (error) {
      toast(`${filename}: ${error.message}`, { tone: 'error' });
      resolve();
      return;
    }
    const { places } = list;
    if (!places.length || !dom.importAsk) {
      toast(`“${filename}” has no places in it.`, { tone: 'error' });
      resolve();
      return;
    }

    const provider = lookup();
    const service = provider === 'mapbox' ? 'Mapbox' : 'OpenStreetMap';
    const fromLinks = places.filter((place) => place.position).length;
    const toFind = places.length - fromLinks;
    const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
    let stop = false;

    const heading = el('h2', { class: 'import-ask-title', text: `${plural(places.length, 'place')} from “${list.name}”` });
    const said = el('p', { class: 'import-ask-text' });
    const progress = el('progress', { class: 'import-review-progress', max: String(Math.max(toFind, 1)), value: '0' });
    const body = el('div', { class: 'import-review-body' });
    const actions = el('div', { class: 'import-ask-actions' });

    // Guarded: an import must not depend on the map having loaded - offline
    // on a first launch, the library may not have.
    const close = () => {
      stop = true;
      if (state.map) setProbeMark(null);
      dom.importAsk.hidden = true;
      dom.importAsk.classList.remove('is-review');
      dom.importAsk.replaceChildren();
      resolve();
    };

    const preview = (center) => {
      if (!center || !state.map) return;
      state.map.flyTo({ center, zoom: Math.max(state.map.getZoom() || 0, 13), duration: 700 });
      setProbeMark(center);
    };

    const keep = async () => {
      const doc = listDocument(list.name, places);
      const count = doc.geojson.features.length;
      close();
      if (!count) { toast('Nothing was kept from that list.', { tone: 'info' }); return; }
      const entry = await addDocument({ name: list.name, doc, origin: 'local', fit: false });
      if (doc.bbox) fitTo(doc.bbox);
      const filed = fileOpenedDocument(entry);
      if (filed) {
        toast(`Filed ${plural(filed.added, 'place')} into “${filed.folder.name}”.`, { tone: 'ok' });
      } else {
        askWhereToFile([entry]);
      }
    };

    /* The list, once every lookup has answered or been stopped. */
    const review = ({ mapboxRefused, stoppedEarly }) => {
      const matched = places.filter((place) => !place.position && place.candidates.length).length;
      const missing = places.filter((place) => !place.position && !place.candidates.length);
      const kept = () => places.filter((place) => place.include && placedAt(place)).length;

      const lines = [];
      if (fromLinks) lines.push(`${plural(fromLinks, 'place')} placed from ${fromLinks === 1 ? 'its' : 'their'} Google link.`);
      if (matched) lines.push(`${plural(matched, 'place')} matched by name — check ${matched === 1 ? 'it' : 'these'}; a name can match somewhere else.`);
      if (missing.length) lines.push(`${plural(missing.length, 'place')} not found, and left out unless you add ${missing.length === 1 ? 'it' : 'them'} by hand.`);
      if (stoppedEarly) lines.push('Looking up was stopped, so some places were not tried.');
      if (mapboxRefused) lines.push('Mapbox could not be asked, so these were looked up in OpenStreetMap instead.');
      said.textContent = lines.join(' ');
      progress.remove();

      const button = el('button', { class: 'button button-primary button-small', type: 'button', onclick: keep });
      const count = () => { button.textContent = `Add ${plural(kept(), 'place')}`; button.disabled = !kept(); };

      const rows = places.map((place) => {
        const tick = el('input', {
          type: 'checkbox', checked: place.include && Boolean(placedAt(place)),
          disabled: !placedAt(place),
          'aria-label': `Keep ${place.name}`,
          onchange: (event) => { place.include = event.target.checked; count(); },
        });
        let detail;
        if (place.position) {
          detail = el('span', { class: 'import-review-where', text: 'From the Google link' });
        } else if (place.candidates.length) {
          detail = el('select', {
            class: 'import-review-choice', 'aria-label': `Which ${place.name}`,
            onchange: (event) => {
              place.choice = Number(event.target.value);
              place.include = true;
              tick.checked = true;
              count();
              preview(placedAt(place)?.center);
            },
          }, place.candidates.map((candidate, index) => el('option', {
            value: String(index),
            text: [candidate.name, candidate.kind, candidate.context].filter(Boolean).join(' · '),
          })));
          detail.value = String(Math.max(place.choice, 0));
        } else {
          detail = el('span', { class: 'import-review-where is-missing', text: 'Not found' });
        }
        return el('li', { class: 'import-review-row' }, [
          tick,
          el('div', { class: 'import-review-place' }, [
            el('button', {
              class: 'import-review-name', type: 'button', text: place.name,
              title: placedAt(place) ? 'Show it on the map' : '',
              disabled: !placedAt(place),
              onclick: () => preview(placedAt(place)?.center),
            }),
            detail,
          ]),
        ]);
      });

      const credits = [...new Set(places.flatMap((place) => place.candidates.map((candidate) => candidate.provider)))];
      // Filtered, not passed as null: replaceChildren writes a null out as
      // the word "null".
      body.replaceChildren(...[
        el('ul', { class: 'import-review-list' }, rows),
        credits.includes('osm')
          ? el('p', { class: 'import-review-credit', text: 'Matches © OpenStreetMap contributors, found by Photon.' })
          : null,
        credits.includes('mapbox')
          ? el('p', { class: 'import-review-credit', text: 'Matches found by Mapbox.' })
          : null,
      ].filter(Boolean));
      actions.replaceChildren(
        button,
        el('button', { class: 'button button-ghost button-small', type: 'button', text: 'Cancel', onclick: close }),
      );
      count();
    };

    dom.importAsk.classList.add('is-review');
    dom.importAsk.replaceChildren(el('div', { class: 'import-ask-card import-review-card' }, [heading, said, progress, body, actions]));
    dom.importAsk.hidden = false;

    if (!toFind) {
      review({ mapboxRefused: false, stoppedEarly: false });
      return;
    }

    said.textContent = `${fromLinks ? `${plural(fromLinks, 'place')} ${fromLinks === 1 ? 'has' : 'have'} a position in ${fromLinks === 1 ? 'its' : 'their'} Google link. ` : ''}`
      + `Google left the rest out, so ${toFind === 1 ? 'it is' : `these ${toFind} are`} being looked up by name in ${service}`
      + `${provider === 'osm' ? ', two a second to be fair to a free service' : ''}.`;
    actions.replaceChildren(
      el('button', {
        class: 'button button-secondary button-small', type: 'button', text: 'Stop and review',
        onclick: () => { stop = true; },
      }),
      el('button', { class: 'button button-ghost button-small', type: 'button', text: 'Cancel', onclick: close }),
    );

    lookupPlaces(places, {
      search: searchPlaces,
      provider,
      stopped: () => stop,
      onProgress: (done, total) => {
        progress.value = String(done);
        progress.max = String(Math.max(total, 1));
        progress.textContent = `${done} of ${total}`;
        heading.textContent = `Looking up ${done} of ${plural(total, 'place')} from “${list.name}”`;
      },
    }).then((outcome) => {
      if (dom.importAsk.hidden) return;   // cancelled while it ran
      heading.textContent = `${plural(places.length, 'place')} from “${list.name}”`;
      review(outcome);
    }).catch((error) => {
      toast(`Looking up “${list.name}” failed: ${error.message}`, { tone: 'error' });
      close();
    });
  });
}

async function handleFiles(files, { arrived = '' } = {}) {
  // A map file that lost its ending on the way - a GPX saved from Gmail as
  // "1234" - is read and named for what it is, so the checks below see it.
  files = await Promise.all(files.map((file) => asMapFile(file)));

  /*
   * A Google Maps saved list comes as a CSV and needs its places found and
   * checked before it is anything, so it goes its own way: one review at a
   * time, after the ordinary files are open.
   */
  const lists = files.filter((file) => /\.csv$/i.test(file.name));
  files = files.filter((file) => !/\.csv$/i.test(file.name));
  if (lists.length) {
    // Not awaited: the review waits on somebody reading it, and the files
    // opened alongside should not wait with it.
    reviewGoogleLists(lists);
    if (!files.length) return;
  }

  const accepted = files.filter((file) => /\.(gpx|kml|kmz|geojson|json)$/i.test(file.name));
  const rejected = files.length - accepted.length;
  if (rejected) toast(`Skipped ${rejected} unsupported file${rejected > 1 ? 's' : ''}.`, { tone: 'error' });
  if (!accepted.length) return;

  setStatus(true, `Reading ${accepted.length} file${accepted.length > 1 ? 's' : ''}…`);
  let bounds = null;
  const filedInto = [];
  const opened = [];   // loaded but not filed anywhere yet
  for (const file of accepted) {
    try {
      const isBinary = /\.kmz$/i.test(file.name);
      const payload = isBinary ? await file.arrayBuffer() : await file.text();
      const doc = await parseMapFile(payload, file.name);
      /*
       * Google Takeout exports some saved places with no position. They are
       * left out rather than drawn off the coast of Africa, and said by name,
       * because a place that silently fails to arrive is a place somebody
       * only misses on the road.
       */
      const unplaced = doc.unplaced || [];
      if (unplaced.length) {
        const named = unplaced.slice(0, 3).map((place) => `“${place.name}”`).join(', ');
        const more = unplaced.length > 3 ? ` and ${unplaced.length - 3} more` : '';
        toast(`${unplaced.length} place${unplaced.length === 1 ? '' : 's'} in “${file.name}” came from Google `
          + `with no location and ${unplaced.length === 1 ? 'was' : 'were'} left out: ${named}${more}.`,
        { tone: 'info', timeout: 12000 });
      }
      if (!doc.geojson.features.length) {
        toast(`“${file.name}” contained no mappable features.`, { tone: 'error' });
        continue;
      }
      const entry = await addDocument({ name: doc.name || file.name, doc, origin: 'local', fit: false });
      const filed = fileOpenedDocument(entry);
      if (filed) filedInto.push(filed); else opened.push(entry);
      bounds = bounds ? mergeBounds(bounds, doc.bbox) : doc.bbox;
    } catch (error) {
      toast(`${file.name}: ${error.message}`, { tone: 'error', timeout: 9000 });
    }
  }
  setStatus(false);
  if (bounds) {
    fitTo(bounds);
    // What arrived, in the words somebody would use: a link is not a file.
    const loaded = arrived || `Loaded ${accepted.length} file${accepted.length > 1 ? 's' : ''}.`;
    if (filedInto.length) {
      const added = filedInto.reduce((sum, r) => sum + r.added, 0);
      const names = [...new Set(filedInto.map((r) => r.folder.name))];
      const where = names.length === 1 ? `“${names[0]}”` : `${names.length} folders`;
      toast(`${loaded} Filed ${added} item${added === 1 ? '' : 's'} into ${where}.`, { tone: 'ok', timeout: 9000 });
    } else {
      const fileable = opened.some((entry) => filedFeaturesOf(entry).length);
      if (fileable) {
        // Asking beats a toast pointing at a control you have not found yet.
        askWhereToFile(opened);
        toast(loaded, { tone: 'ok', timeout: 5000 });
      } else {
        toast(`${loaded} These stay in your browser — nothing is uploaded.`, { tone: 'ok', timeout: 9000 });
      }
    }
  }
  selectTab('details');
}

/* ------------------------------------------------------------------ camera */

function fitTo(bbox) {
  if (!boundsAreValid(bbox)) return;
  const padded = padBounds(bbox);
  state.map.fitBounds([[padded[0], padded[1]], [padded[2], padded[3]]], {
    padding: { top: 48, bottom: 48, left: 48, right: 48 },
    maxZoom: 15,
    duration: 700,
  });
}

function fitAll() {
  const visible = [...state.documents.values()].filter((d) => d.visible);
  if (!visible.length) return;
  fitTo(visible.map((d) => d.doc.bbox).reduce((a, b) => mergeBounds(a, b)));
}

function setHighlight(geojson) {
  const source = state.map.getSource('scratch-highlight');
  source?.setData(geojson || { type: 'FeatureCollection', features: [] });
}

/**
 * Mark where the last tap landed, and keep it there.
 *
 * The identify card says "on this spot" and the map said nothing about which
 * spot — so a tap that found nothing looked like a tap that had not happened,
 * and a card left open while the map was panned pointed at a place that had
 * moved off screen. It also matters to the sky drawings: a bearing to the moon
 * is only a bearing from somewhere.
 */
function setProbeMark(position) {
  state.probeMark = position || null;
  setCursor(state.probeMark);
}

function setCursor(position) {
  const source = state.map.getSource('scratch-cursor');
  source?.setData(position
    ? { type: 'Feature', geometry: { type: 'Point', coordinates: position }, properties: {} }
    : { type: 'FeatureCollection', features: [] });
}

/* ------------------------------------------------------------------ maps tab */

function renderMapsTab() {
  // Catalogue
  dom.catalogList.replaceChildren();
  if (!state.catalog.maps.length) {
    dom.catalogList.append(el('p', {
      class: 'hint',
      text: 'No published maps here yet. Your own files are the usual way in — '
        + 'open a GPX, KML, KMZ or GeoJSON below.',
    }));
  } else {
    for (const record of state.catalog.maps) {
      const loaded = [...state.documents.values()].find((d) => d.slug === record.slug);
      dom.catalogList.append(el('div', { class: `map-entry${loaded ? ' is-active' : ''}` }, [
        el('input', {
          type: 'checkbox', checked: Boolean(loaded), 'aria-label': `Show ${record.title}`,
          onchange: (event) => {
            if (event.target.checked) loadFromCatalog(record.slug);
            else if (loaded) removeDocument(loaded.key);
          },
        }),
        el('div', {
          class: 'map-entry-text', role: 'button', tabindex: '0',
          onclick: () => loadFromCatalog(record.slug),
          onkeydown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); loadFromCatalog(record.slug); } },
        }, [
          el('div', { class: 'map-entry-name', text: record.title }),
          el('div', { class: 'map-entry-meta', text: catalogSummary(record) }),
        ]),
      ]));
    }
  }

  // Loaded documents: listed on the Import page, and named under the folders.
  dom.loadedList.replaceChildren();
  const entries = [...state.documents.values()];
  dom.loadedCount.textContent = entries.length ? String(entries.length) : '';
  if (dom.loadedBlock) dom.loadedBlock.hidden = !entries.length;
  if (dom.openFilesLink) {
    dom.openFilesLink.hidden = !entries.length;
    dom.openFilesLink.innerHTML = `${icons.upload}<span>${entries.length} file${entries.length === 1 ? '' : 's'} open on the map</span>${icons.chevronRight}`;
  }
  if (!entries.length) return;

  for (const entry of entries) {
    dom.loadedList.append(el('div', { class: `map-entry${entry.key === state.activeKey ? ' is-active' : ''}` }, [
      el('span', { class: 'map-entry-swatch', style: `background:${entry.color}` }),
      el('input', {
        type: 'checkbox', checked: entry.visible, 'aria-label': `Toggle ${entry.name}`,
        onchange: (event) => { entry.visible = event.target.checked; applyVisibility(); },
      }),
      el('div', {
        class: 'map-entry-text', role: 'button', tabindex: '0',
        onclick: () => { state.activeKey = entry.key; renderMapsTab(); renderDetailsTab(); selectTab('details'); },
        onkeydown: (event) => { if (event.key === 'Enter') { state.activeKey = entry.key; renderDetailsTab(); selectTab('details'); } },
      }, [
        el('div', { class: 'map-entry-name', text: entry.name }),
        el('div', { class: 'map-entry-meta', text: documentSummary(entry.doc) }),
      ]),
      el('div', { class: 'map-entry-actions' }, [
        /*
         * Filing this file into a folder, on this file's own row.
         *
         * This was a button at the top of the tab called "Add from an open
         * file…", whose first question was which open file you meant - a
         * question the row you are looking at has already answered. It is also
         * the only way to take a file's tracks and routes rather than its
         * waypoints, which the ask-on-open prompt does not offer.
         */
        el('button', {
          class: 'icon-button', title: 'File this into a folder',
          'aria-label': `File ${entry.name} into a folder`,
          // The picker opens over the folder list, so the folders come back first.
          html: icons.folder, onclick: () => { showImportPage(false); toggleImportPicker(entry.key); },
        }),
        el('button', {
          class: 'icon-button', title: 'Zoom to this map', 'aria-label': `Zoom to ${entry.name}`,
          html: icons.crosshair, onclick: () => fitTo(entry.doc.bbox),
        }),
        el('button', {
          class: 'icon-button', title: 'Remove', 'aria-label': `Remove ${entry.name}`,
          html: icons.trash, onclick: () => removeDocument(entry.key),
        }),
      ]),
    ]));
  }
}

function catalogSummary(record) {
  const parts = [];
  if (record.region) parts.push(record.region);
  const distance = record.stats?.distance_m;
  if (distance) parts.push(formatDistance(distance, state.units));
  if (record.stats?.waypointCount) parts.push(`${record.stats.waypointCount} waypoints`);
  return parts.join(' · ');
}

function documentSummary(doc) {
  const parts = [];
  if (doc.stats.distance_m) parts.push(formatDistance(doc.stats.distance_m, state.units));
  const features = doc.stats.trackCount + doc.stats.routeCount;
  if (features) parts.push(`${features} track${features > 1 ? 's' : ''}`);
  if (doc.stats.waypointCount) parts.push(`${doc.stats.waypointCount} waypoints`);
  return parts.join(' · ') || doc.format.toUpperCase();
}

/* ------------------------------------------------------------------ details tab */

function renderDetailsTab() {
  drawDetailsTab();
  renderRailActions();
}

function drawDetailsTab() {
  dom.details.replaceChildren();
  state.detailsDrawnFor = shownPinSignature();

  const pin = selectedPinRecord();
  if (pin) { state.scratchPoint = null; renderPinDetails(pin.folder, pin.item); return; }

  // A dropped pin gets the same treatment as a saved one, minus the parts that
  // only a saved waypoint has: no notes to keep, no folder to sit in.
  if (state.scratchPoint) { renderPointDetails(state.scratchPoint); return; }

  const entry = state.documents.get(state.activeKey);
  if (!entry) {
    dom.details.append(el('div', { class: 'panel-section' }, [
      el('p', {
        class: 'hint',
        html: 'Click anywhere on the map, or pick a waypoint from <b>Waypoints</b>, and this '
          + 'becomes the panel for that spot: coordinates and elevation, and what the light, '
          + 'the moon and the sky will be doing there.',
      }),
    ]));
    return;
  }

  renderDocumentDetails(entry);
}

/** Mark a Details button as one the rail mirrors. */
function railMarked(name, button) {
  button.dataset.rail = name;
  return button;
}

/*
 * What the Details panel last drew a saved pin from.
 *
 * Details is drawn once and left alone, so a pin changed from anywhere else -
 * renamed or recolored in the map's editor, restyled from the table - kept its
 * old name and color here, and the change looked as though it had not saved
 * until something happened to redraw the panel. Folder changes compare this
 * and redraw when the pin on show is different now.
 */
function shownPinSignature() {
  const pin = selectedPinRecord();
  if (!pin) return '';
  const props = pin.item.feature.properties || {};
  return JSON.stringify([
    pin.folder.id, pin.folder.name, pin.item.id, props.name, props.description, props.color, props.icon,
    props.link, props.linkLabel, (props.photos || []).length, (props.log || []).length,
    pin.item.feature.geometry?.coordinates,
  ]);
}

/** Redraw Details if the pin it shows has changed, keeping its scroll and never mid-typing. */
function refreshShownPin() {
  if (!state.selectedPin) return;
  if (shownPinSignature() === state.detailsDrawnFor) return;
  // Somebody writing in the panel is not interrupted; the next change redraws it.
  if (dom.details.contains(document.activeElement) && document.activeElement !== document.body
    && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
  let scroller = dom.details.parentElement;
  while (scroller && scroller.scrollHeight <= scroller.clientHeight) scroller = scroller.parentElement;
  const top = scroller?.scrollTop || 0;
  renderDetailsTab();
  if (scroller) scroller.scrollTop = top;
}

function selectedPinRecord() {
  const selected = state.selectedPin;
  if (!selected) return null;
  const folder = state.folders.get(selected.folderId);
  const item = folder?.items.find((entry) => entry.id === selected.itemId);
  if (!folder || !item) { state.selectedPin = null; return null; }
  return { folder, item };
}

/**
 * The most recent field note on a pin, whatever shape it arrives in.
 *
 * A feature read back off the map is not the object that was put on it: GL
 * serialises anything that is not a string or a number, so `log` comes back as
 * JSON text rather than an array. The stored item is the authority where there
 * is one — this only parses when there is not.
 */
function latestNote(props) {
  const stored = state.folders.get(props.folderId)?.items
    .find((item) => item.id === props.itemId)?.feature.properties.log;

  let log = stored ?? props.log;
  if (typeof log === 'string') {
    try { log = JSON.parse(log); } catch { log = []; }
  }
  if (!Array.isArray(log) || !log.length) return null;

  return [...log].sort((a, b) => (b.at || 0) - (a.at || 0))[0];
}

/**
 * A button with a mark and a word.
 *
 * Three text-only buttons in a row is most of the panel's width, and on a phone
 * it is more than all of it. A mark each lets the word be short enough to fit,
 * and gives a target big enough to hit without reading first.
 */
function labelledButton(icon, label, { onclick, title = '', tone = 'secondary' } = {}, id = '') {
  const button = el('button', {
    class: `button button-${tone} button-small button-with-icon`,
    type: 'button',
    title: title || label,
    html: `${icon}<span>${escapeHTML(label)}</span>`,
    onclick,
  });
  // Some of these are the only way to reach an action that used to have its
  // own place in the header, so they keep the id that named it.
  if (id) button.id = id;
  return button;
}

/*
 * One row of a popup's tail.
 *
 * Tight rows are three columns whatever they hold, so the rows of a card line
 * up with each other; the label wraps inside its cell and the icon sits above
 * it, because three cells over a 340px card is not enough width for
 * icon-beside-label. A wide row is sized to its own contents and laid out the
 * way the rest of the app lays out a pair of buttons - side by side, icon
 * beside label, at the size a button normally is.
 */
function popupRow(items, tight) {
  return el('div', {
    class: `popup-row ${tight ? 'popup-row-tight' : 'popup-row-wide'}`,
    style: tight ? '' : `--popup-cols:${items.length}`,
  }, items);
}

/** A plain section heading, with the same mark the collapsible ones carry. */
function sectionTitle(text, icon = '') {
  return el('h2', { class: 'panel-title' }, [
    icon ? el('span', { class: 'detail-block-mark', html: icon }) : null,
    el('span', { text }),
  ]);
}

/** One labelled row in the details list, with an optional copy button. */
function detailRow(label, value, { copy = null } = {}) {
  return el('div', { class: 'detail-line' }, [
    el('span', { class: 'detail-line-label', text: label }),
    el('span', { class: 'detail-line-value', text: value }),
    copy
      ? el('button', {
        class: 'icon-button detail-copy', type: 'button',
        title: `Copy ${label}`, 'aria-label': `Copy ${label}`,
        html: icons.copy,
        onclick: async (event) => {
          const ok = await copyText(copy);
          const button = event.currentTarget;
          button.classList.toggle('is-done', ok);
          if (ok) setTimeout(() => button.classList.remove('is-done'), 1400);
        },
      })
      : null,
  ]);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied.', { tone: 'ok', timeout: 2000 });
    return true;
  } catch {
    toast(`Could not copy automatically. The value is: ${text}`, { tone: 'error', timeout: 12000 });
    return false;
  }
}

/**
 * Where the point is: coordinates and height together.
 *
 * Decimal degrees is what almost everyone pastes into something else, so it is
 * the only format on screen by default and it carries its own copy button. The
 * rest — DMS, degrees-and-minutes, UTM — sit behind a disclosure that remembers
 * whether it was left open, so the people who work in UTM see it every time
 * without it crowding the panel for everyone else.
 *
 * Elevation belongs here rather than in a section of its own: it is the third
 * number of a position, and on a dropped pin it is a lookup rather than a
 * recorded field, which is why the row can arrive late.
 */
function locationSection(position, { recorded = null, place = false } = {}) {
  const dd = formatDD(position);
  const dms = formatDMS(position);
  const ddm = formatDDM(position);
  const utm = toUTM(position);

  const heightRow = el('div', {});
  if (Number.isFinite(recorded)) {
    heightRow.append(detailRow('Elevation', formatElevation(recorded, state.units)));
  } else {
    heightRow.append(detailRow('Elevation', 'Looking up…'));
    elevation(position).then((result) => {
      heightRow.replaceChildren(result.ok
        ? detailRow('Elevation', formatElevation(result.metres, state.units))
        : detailRow('Elevation', 'Not available'));
    });
  }

  const more = el('details', {
    class: 'coord-more',
    open: readCoordFormats(),
    ontoggle: (event) => rememberCoordFormats(event.target.open),
  }, [
    el('summary', { class: 'coord-more-summary', text: 'Other formats' }),
    el('div', { class: 'coord-more-body' }, [
      detailRow('DMS', dms, { copy: dms }),
      detailRow('Deg / min', ddm, { copy: ddm }),
      utm ? detailRow('UTM', utm.toString(), { copy: utm.toString() }) : null,
    ]),
  ]);

  /*
   * The nearest address, folded under the other formats.
   *
   * It was a section of its own at the foot of the panel. It is another way
   * of saying where the pin is, so it sits with the coordinates, shut until
   * asked for and remembered open like the sections are. Looked up over the
   * network, and taken away again when the answer has nothing in it.
   */
  let placeFold = null;
  if (place) {
    const placeBody = el('div', { class: 'coord-more-body' }, [
      el('p', { class: 'hint', style: 'margin:8px 0 0', text: 'Looking up…' }),
    ]);
    placeFold = el('details', {
      class: 'coord-more place-more',
      open: state.openDetailSections.has('place'),
      ontoggle: (event) => {
        const nowOpen = Boolean(event.target.open);
        if (nowOpen === state.openDetailSections.has('place')) return;
        if (nowOpen) state.openDetailSections.add('place');
        else state.openDetailSections.delete('place');
        rememberOpenSections();
      },
    }, [
      el('summary', { class: 'coord-more-summary', text: 'Nearest place' }),
      placeBody,
    ]);
    reverseGeocode(position, { provider: lookup() }).then((found) => {
      const rows = [];
      if (found?.address) rows.push(detailRow('Address', found.address, { copy: found.address }));
      if (found?.context) rows.push(detailRow('Town', found.context, { copy: found.context }));
      if (rows.length) placeBody.replaceChildren(...rows);
      else placeFold.remove();
    }).catch(() => placeFold.remove());
  }

  // Who manages the land is part of where the place is, not a subject of its
  // own — "public or private" is the second thing anyone asks after "where",
  // and it was three sections away from the coordinates that answer the first.
  const manager = el('div', { class: 'land-slot' });
  landManagerRows(position).then((rows) => {
    if (rows) manager.replaceChildren(...rows);
  });

  // Foldable like the rest of the panel, and open unless this reader closed it
  // — the coordinates are the one thing you want without asking, so the
  // default is not "tidy", it is "there".
  return collapsibleSection('location', 'Location', (body) => {
    body.append(detailRow('Decimal', dd, { copy: dd }));
    if (heightRow) body.append(heightRow);
    if (more) body.append(more);
    if (placeFold) body.append(placeFold);
    body.append(manager);
  }, { icon: icons.crosshair });
}

/**
 * Details for a place you tapped rather than saved.
 *
 * The same coordinates, daylight, land manager and weather a saved waypoint
 * gets — the point of the panel is the place, not the bookkeeping — minus
 * notes and photos, which need somewhere to be kept. The save button turns it
 * into a real waypoint and hands off to the full view.
 */
function renderPointDetails(position) {
  const shared = state.scratchName || '';
  dom.details.append(el('div', { class: 'panel-section' }, [
    el('h2', { class: 'panel-title', style: 'margin:0', text: shared || 'Dropped pin' }),
    /*
     * Nothing under the heading unless there is something to say.
     *
     * It used to read "Not saved yet - this is wherever you last clicked the
     * map", which is a sentence explaining the button directly beneath it,
     * which says "Save as waypoint". A pin you just dropped being unsaved is
     * not news. What a link brings with it is, so that line stays, minus the
     * same redundant half.
     */
    shared ? el('p', { class: 'hint', style: 'margin:6px 0 0', text: 'Sent to you as a link.' }) : null,
    /*
     * Save, Share and Clear on one row, as the saved waypoint's Zoom to, Edit
     * and Share are.
     *
     * Three equal cells cut "Save as waypoint" to "Save as way..." on a phone,
     * which is why they once had two rows. Here Share and Clear take what
     * their words need and Save takes the rest, which is enough at 390px.
     */
    el('div', { class: 'picker-row pin-actions is-one-row', style: 'margin-top:11px' }, [
      labelledButton(icons.pin, 'Save as waypoint', {
        tone: 'secondary',
        onclick: () => {
          /*
           * Unfiled, rather than the end of the folder array.
           *
           * This used to take `folders[folders.length - 1]`, which is the most
           * recently created folder and nothing anybody chose - so a saved pin
           * landed in whichever collection happened to be newest, silently.
           */
          const target = state.folders.unfiled();
          const feature = {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: position },
            properties: { kind: 'waypoint', name: shared || 'Dropped pin', description: '' },
          };
          saveFeatureToFolder(feature, target.id, null);
          state.scratchPoint = null;
          setProbeMark(null);
          toast(`Saved to “${target.name}”.`);
          openTab('folders');
        },
      }),
      labelledButton(icons.share, 'Share', {
        tone: 'secondary',
        title: 'Send somebody a link that opens the map here',
        onclick: () => sharePin({ name: shared }, position),
      }),
      labelledButton(icons.close, 'Clear', {
        tone: 'secondary',
        title: 'Forget this dropped pin',
        onclick: () => {
          state.scratchPoint = null;
          state.scratchName = '';
          setProbeMark(null);
          state.dropPopup?.remove();
          renderDetailsTab();
        },
      }),
    ]),
  ]));

  // A dropped pin has no recorded height, so `locationSection` looks the ground
  // up rather than reading a field.
  dom.details.append(locationSection(position));

  dom.details.append(skySection(position));

  dom.details.append(weatherSection(position));
}

/**
 * Everything known about one saved pin.
 *
 * Deliberately arithmetic-first: coordinates, elevation, UTM, sun times and
 * bearing all work with no signal, which is exactly when this panel matters.
 * The geocoded place name is the only part that needs the network, and it is
 * appended when it arrives rather than blocking the rest.
 */
function renderPinDetails(folder, item) {
  const props = item.feature.properties;
  const position = item.feature.geometry?.coordinates || [];
  // Named `recordedHeight` rather than `elevation` so it does not shadow the
  // elevation lookup that `locationSection` calls.
  const [lon, lat, recordedHeight] = position;

  /* header */
  dom.details.append(el('div', { class: 'panel-section' }, [
    el('div', { class: 'pin-head' }, [
      el('span', {
        class: 'pin-head-icon', style: `--pin:${pinColorFor(props)}`,
        html: pinIconSVG(props.icon || DEFAULT_PIN_ICON, { size: 18, stroke: 1.9 }),
      }),
      el('div', { style: 'min-width:0;flex:1' }, [
        el('h2', { class: 'panel-title is-name', style: 'margin:0', text: props.name }),
        el('div', { class: 'account-meta', text: folder.name }),
      ]),
    ]),
    props.description ? linkedText(props.description, 'pin-description') : null,
    el('div', { class: 'picker-row rail-mirrored', style: 'margin-top:11px' }, [
      railMarked('zoom', labelledButton(icons.crosshair, 'Zoom to', {
        title: 'Center the map on this waypoint',
        onclick: () => focusFolderItem(item, folder.id),
      })),
      railMarked('edit', 
      labelledButton(icons.pencil, 'Edit', {
        title: 'Change the name, note, icon or color',
        onclick: () => {
          /*
           * Open the folder before looking for the row in it.
           *
           * The editor hangs off the pin's row, and a shut folder still has
           * its rows in the document - it is the body around them that is
           * hidden. So the query found the row, the editor was inserted where
           * nobody could see it, and pressing Edit looked like being dumped on
           * the folder list for no reason. Reported exactly that way.
           *
           * The whole chain is opened, not just this folder: a pin two levels
           * down is hidden by the outer one whatever the inner one says.
           */
          state.folders.reveal(folder.id);
          showFolderItemRow(folder.id, item.id);
          openTab('folders');
          renderFoldersTab();

          const row = dom.folderList.querySelector(`[data-item="${item.id}"]`);
          /*
           * And say so when there is nothing to open, rather than leaving
           * somebody on a folder list wondering what the button did. The same
           * silence is what made a dead Delete in the support queue read as a
           * broken feature rather than a stale build.
           */
          if (!row) {
            toast('That waypoint is no longer in the folder list.', { tone: 'error' });
            return;
          }
          openStyleEditor(folder, [item.id], row);
        },
      })),
      /*
       * The link carries the place, not the pin.
       *
       * Whoever opens it gets the map over this coordinate with the name on
       * screen; they do not get a copy in their folders, because a link that
       * silently wrote to somebody's saved pins would be a surprise. Saving it
       * is their decision, and the Save button is already there when they make
       * it.
       */
      railMarked('share', labelledButton(icons.share, 'Share', {
        title: 'Send somebody a link that opens the map on this waypoint',
        onclick: () => sharePin(props, item.feature.geometry.coordinates),
      })),
    ]),
  ]));

  /*
   * Photos, offered here rather than only in the style editor.
   *
   * This section used to draw only when the pin already had photographs on it,
   * which made attaching one findable only by opening the pin's editor and
   * scrolling past the colour swatches. So the feature the website sells as
   * "photographs attached to a waypoint" looked, from the waypoint, as though
   * it did not exist. It is offered where somebody standing at the place
   * actually is: on the card for the pin, with the camera one tap away.
   */
  {
    const photos = shownPhotos(props.photos);
    // With no photos the section is only its buttons, and the rail has those.
    const section = el('div', { class: `panel-section${photos.length ? '' : ' rail-mirrored'}` });
    section.append(sectionTitle(photos.length ? `Photos (${photos.length})` : 'Photos', icons.image));

    const strip = el('div', { class: 'photo-strip' });
    section.append(strip);

    const paint = () => {
      const current = shownPhotos(item.feature.properties.photos);
      strip.replaceChildren();
      // No photos says nothing: the buttons below are the whole invitation.
      strip.hidden = !current.length;
      if (!current.length) return;
      (async () => {
        // Every photo the heading counts gets a tile. A photo that could not
        // be found used to be skipped, so "Photos (1)" sat over nothing.
        for (const photo of current) strip.append(await photoTile(photo));
      })();
    };
    paint();

    /*
     * Adding is gated; looking is not. Photographs already on a pin stay
     * readable whatever the plan says - they are held in this browser and were
     * never uploaded anywhere, so locking somebody out of their own pictures
     * because a subscription lapsed would be taking something that was never
     * ours to hold.
     */
    const mayAdd = allowed('pinPhotos');
    const redraw = () => renderDetailsTab();

    const addButton = labelledButton(icons.image, 'Add photos', {
      title: mayAdd ? 'Add photos from this device' : lockedBecause('pinPhotos'),
    });
    const cameraButton = labelledButton(icons.camera, 'Take one', {
      title: mayAdd ? 'Take a photo here' : lockedBecause('pinPhotos'),
    });
    addButton.disabled = !mayAdd;
    cameraButton.disabled = !mayAdd;
    railMarked('photos', addButton);
    railMarked('camera', cameraButton);
    const onBusy = (working) => {
      addButton.disabled = working || !mayAdd;
      cameraButton.disabled = working || !mayAdd;
      addButton.querySelector('span').textContent = working ? 'Shrinking…' : 'Add photos';
    };

    const fromFiles = photoPicker(folder, item, { onDone: redraw, onBusy });
    const fromCamera = photoPicker(folder, item, { camera: true, onDone: redraw, onBusy });
    addButton.addEventListener('click', () => fromFiles.click());
    cameraButton.addEventListener('click', () => fromCamera.click());

    section.append(fromFiles, fromCamera,
      el('div', { class: 'picker-row rail-mirrored', style: 'margin-top:8px' }, [addButton, cameraButton]));

    // How a picture is resized is in the FAQ, not under the buttons.

    dom.details.append(section);
  }

  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return;

  /* where it is */
  dom.details.append(locationSection([lon, lat], { recorded: recordedHeight, place: true }));

  /* how far it is from you, and how to drive to it */
  const relative = el('div', { class: 'panel-section' }, [
    sectionTitle('Directions', icons.route),
  ]);
  const relativeBody = el('div', {}, [
    el('p', { class: 'hint', style: 'margin:0', text: 'Waiting for your location…' }),
  ]);
  relative.append(relativeBody);
  /*
   * One heading, Directions, over the distance, the bearing and the apps.
   *
   * It was "From here" with a second "Directions" label inside it above the
   * three buttons: two headings for one idea, how to get there.
   */
  const heading = directionsRow([lon, lat]);
  if (heading) relative.append(heading);
  dom.details.append(relative);

  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      (fix) => {
        const from = [fix.coords.longitude, fix.coords.latitude];
        const { distance, bearing } = distanceBearing(from, [lon, lat]);
        relativeBody.replaceChildren(
          detailRow('Distance', formatDistance(distance, state.units)),
          detailRow('Bearing', `${Math.round(bearing)}° ${compassPoint(bearing)}`),
        );
      },
      () => {
        relativeBody.replaceChildren(el('p', {
          class: 'hint', style: 'margin:0',
          text: 'Location is unavailable. You must allow location access.',
        }));
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
    );
  } else {
    relativeBody.replaceChildren(el('p', { class: 'hint', style: 'margin:0', text: 'This browser cannot report your location.' }));
  }

  /* daylight */
  dom.details.append(skySection([lon, lat]));

  dom.details.append(weatherSection([lon, lat]));
  dom.details.append(notesSection(folder, item));
}

/* ---------------- details: land, weather, notes ---------------- */

/** Small helper for a section that fills in once a network call returns. */
function pendingSection(title, run, { id = '', icon = '' } = {}) {
  const key = id || `pending:${title}`;
  let body = null;

  const section = collapsibleSection(key, title, (target) => {
    body = target;
    body.append(el('p', { class: 'hint', style: 'margin:0', text: 'Looking up…' }));
  }, { icon });

  run(body, section);
  return section;
}

/**
 * Who manages the land under the pin, as rows rather than a section.
 *
 * This used to be a section of its own, three below the coordinates. It reads
 * better inside Location: "public or private" is the second thing anyone asks
 * after "where am I", and the answer is about the place, not a separate
 * subject. Returns null when there is nothing worth saying, so the caller can
 * leave the space empty rather than print a heading over an apology.
 */
async function landManagerRows(position) {
  const result = await landManager(position).catch(() => ({ ok: false }));

  if (!result.ok) {
    // "Nothing here" and "nothing could be asked" mean opposite things: the
    // first is a working answer about private land, the second a broken
    // configuration. Only the second is the reader's problem, and even then the
    // service names belong in a tooltip rather than across the panel.
    if (result.empty !== true && !result.unreachable?.length) return null;
    const note = el('p', {
      class: 'hint', style: 'margin:9px 0 0',
      text: result.empty === true
        ? 'No public land mapped here — most likely private.'
        : 'Could not check who manages this — the land-ownership services did not answer.',
    });
    if (result.unreachable?.length) note.title = `Not answering:\n${result.unreachable.join('\n')}`;
    return [note];
  }

  const rows = [];

  // The banner first, because "can I camp here" is the question underneath
  // "who manages this", and an agency name alone does not answer it for anyone
  // who does not already know which acronyms are federal.
  const status = publicLand(result.agency, result.access);
  if (status.level) {
    rows.push(el('div', {
      class: `land-badge ${status.public ? 'is-public' : 'is-private'}`,
    }, [
      el('span', { class: 'land-badge-mark', html: status.public ? icons.eye : icons.info }),
      el('span', {
        text: status.public
          ? `Public land · ${status.level}${status.short && status.short !== status.level ? ` (${status.short})` : ''}`
          : status.closed
            ? `${status.level} land, access restricted`
            : `${status.level} land — not open by default`,
      }),
    ]));
  }

  /*
   * Who exactly, folded away behind the badge that answers the question.
   *
   * The badge above says the thing somebody came for - public or private, and
   * whose. The acronym, the unit name and which service answered are the
   * follow-up, and as four open rows they were longer than everything above
   * them put together. Same disclosure the coordinate formats use, for the
   * same reason: a detail worth keeping and not worth reading every time.
   */
  const detail = [];
  if (result.agency) detail.push(detailRow('Agency', result.agency, { copy: result.agency }));
  if (result.unit) detail.push(detailRow('Unit', result.unit, { copy: result.unit }));
  if (result.access) detail.push(detailRow('Access', result.access));
  if (!rows.length && !detail.length) return null;

  if (detail.length) {
    rows.push(el('details', {
      class: 'coord-more land-more',
      open: readLandDetail(),
      ontoggle: (event) => rememberLandDetail(event.target.open),
    }, [
      el('summary', { class: 'coord-more-summary', text: 'Who manages it' }),
      el('div', { class: 'coord-more-body' }, [
        ...detail,
        el('p', { class: 'source-note', text: `Source: ${result.source}` }),
      ]),
    ]));
  } else {
    rows.push(el('p', { class: 'source-note', text: `Source: ${result.source}` }));
  }
  return rows;
}

/**
 * Compact forecast strip.
 *
 * The first period gets a headline card; the next few are chips. The NWS splits
 * its periods into day and night, so "3 days" is really six entries — showing
 * them as a row keeps the panel short without dropping the overnight lows,
 * which are the ones that decide whether you are warm enough.
 */
function weatherSection(position) {
  return pendingSection('Weather', async (body, section) => {
    // Severe weather is weather. It was a section of its own, which put "no
    // active warnings" under its own heading on every pin — and a heading that
    // says nothing every time is one you stop reading, which is a bad property
    // for the one section that matters when it does have something to say.
    const storms = el('div', { class: 'storm-slot' });
    fillStormRows(storms, position);

    const result = await forecast(position);

    if (!result.ok) {
      body.replaceChildren(
        el('p', { class: 'hint', style: 'margin:0', text: `No forecast — ${result.reason}.` }),
        storms,
      );
      return;
    }

    const [now, ...rest] = result.periods;
    // `isDaytime` comes straight from the NWS period and has been in the data
    // all along.
    const card = el('div', {
      class: `weather-now is-${weatherClass(now.short)}${now.isDaytime ? '' : ' is-night'}`,
    }, [
      el('div', { class: 'weather-glyph', html: weatherGlyph(weatherClass(now.short), { night: !now.isDaytime }) }),
      el('div', { class: 'weather-now-text' }, [
        el('div', { class: 'weather-when', text: now.name }),
        el('div', {
          class: 'weather-temp',
          text: formatTemperature(now.temperature, now.unit, state.temperature),
        }),
        el('div', { class: 'weather-short', text: now.short }),
      ]),
    ]);

    const strip = el('div', { class: 'weather-strip' }, rest.slice(0, 4).map((period) => el('div', {
      class: `weather-chip is-${weatherClass(period.short)}${period.isDaytime ? '' : ' is-night'}`,
      title: period.detailed,
    }, [
      el('span', { class: 'weather-chip-when', text: period.name }),
      el('span', {
        class: 'weather-chip-glyph',
        html: weatherGlyph(weatherClass(period.short), { night: !period.isDaytime }),
      }),
      el('span', {
        class: 'weather-chip-temp',
        text: formatTemperature(period.temperature, period.unit, state.temperature, { withScale: false }),
      }),
    ])));

    const facts = [];
    if (now.wind) facts.push(detailRow('Wind', now.wind));
    if (Number.isFinite(now.precipitation)) facts.push(detailRow('Rain', `${now.precipitation}%`));

    body.replaceChildren(
      card,
      strip,
      ...facts,
      el('p', { class: 'source-note', text: result.place ? `NWS · ${result.place}` : 'National Weather Service' }),
      storms,
    );
  }, { icon: icons.cloud });
}

/** Weather glyphs, drawn inline so the forecast works with no images to load. */
function weatherGlyph(kind, { night = false } = {}) {
  const wrap = (paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const cloud = '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.4 1.6A3.5 3.5 0 0 0 7 18Z"/>';
  // A crescent, for the periods the NWS marks as night. A sun over the words
  // "Overnight — Mostly Clear" is the kind of wrong that undermines everything
  // next to it.
  const moon = '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>';
  const moonSmall = '<path d="M12.6 8.4A5 5 0 0 1 6.4 2.2a5 5 0 1 0 6.2 6.2Z"/>';

  switch (kind) {
    case 'clear': return night
      ? wrap(moon)
      : wrap('<circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2M12 19.5v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2.5 12h2M19.5 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/>');
    case 'partly': return night
      ? wrap(moonSmall + cloud)
      : wrap('<circle cx="8.5" cy="8" r="3.2"/><path d="M8.5 2.6v1.6M3.6 8H2M4.8 4.3 3.7 3.2M13.4 8H15"/>' + cloud);
    case 'rain': return wrap(cloud + '<path d="M9 21v-1.5M13 21.5v-2M17 21v-1.5"/>');
    case 'thunder': return wrap(cloud + '<path d="M13 19.5h-2.5l3-4.5H10"/>');
    case 'snow': return wrap(cloud + '<path d="M9 20.5h.01M13 21h.01M17 20.5h.01"/>');
    case 'fog': return wrap(cloud + '<path d="M5 21h6M14 21h5"/>');
    case 'wind': return wrap('<path d="M3 8h11a3 3 0 1 0-3-3"/><path d="M3 13h15a3 3 0 1 1-3 3"/><path d="M3 18h8"/>');
    default: return wrap(cloud);
  }
}

/**
 * Dated field notes, newest first.
 *
 * Append-only: "gate locked 3/24" and "gate open 9/25" are both true, and
 * letting the second overwrite the first would lose the fact that it changed —
 * which is exactly the thing worth knowing next time.
 */
/**
 * Active severe weather here, and which way the storm is going.
 *
 * The radar overlay draws where rain is now. This is the other half — the
 * National Weather Service publishes a storm motion vector with every severe
 * thunderstorm and tornado warning, computed from consecutive radar scans, and
 * it is the only free source that answers "where will this be in half an hour"
 * without differencing radar frames in a browser.
 *
 * Filled into the Weather section rather than standing on its own: severe
 * weather is weather, and a heading that says "no active warnings" on every pin
 * is one people stop reading — which is a bad property for the one part of the
 * panel that matters most when it does have something to say.
 */
async function fillStormRows(host, position) {
  const result = await activeAlerts(position);

  if (!result.ok) {
    host.replaceChildren(el('p', { class: 'hint storm-quiet', text: `Warnings could not be checked — ${result.reason}.` }));
    return;
  }

  if (!result.alerts.length) {
    // One quiet line rather than nothing, because "no warnings" and "nobody
    // asked" are different answers and only one of them is reassuring.
    host.replaceChildren(el('p', { class: 'hint storm-quiet', text: 'No active warnings here.' }));
    state.storms = null;
    refreshStormData();
    return;
  }

  host.replaceChildren();
  for (const alert of result.alerts) {
    const motion = alert.motion ? describeMotion(alert.motion) : '';
    host.append(el('div', { class: `storm-card is-${alert.severity.toLowerCase()}` }, [
      el('div', { class: 'storm-event', text: alert.event }),
      // Nothing at all when there is no vector. "No storm motion published for
      // this one" is a sentence about an absence, on a card whose job is to
      // say what is happening - and most alerts are advisories that never
      // carry one, so it was the usual case explaining itself.
      motion
        ? el('div', { class: 'storm-motion' }, [
          el('span', { class: 'storm-arrow', html: arrowGlyph(alert.motion.headingDegrees) }),
          el('span', { text: `Moving ${motion}` }),
        ])
        : null,
      el('div', { class: 'storm-area', text: alert.areaDescription }),
      alert.expires
        ? el('div', { class: 'storm-expires', text: `Until ${clockTime(new Date(alert.expires))}` })
        : null,
    ]));
  }

  const tracked = result.alerts.filter((alert) => alert.geometry);
  if (tracked.length) {
    const showing = state.storms?.key === position.join(',');
    const stormButton = labelledButton(
      showing ? icons.eyeOff : icons.alert,
      showing ? 'Hide the warning areas' : 'Show the warning areas on the map',
      {
        tone: showing ? 'secondary' : 'primary',
        onclick: () => {
          state.storms = showing ? null : { key: position.join(','), alerts: tracked };
          refreshStormData();
          renderDetailsTab();
        },
      },
    );
    stormButton.classList.add('sky-lines-toggle');
    stormButton.dataset.toggle = 'storm-areas';
    host.append(stormButton);
  }

  // And the note explaining storm motion only when one is actually shown.
  // Explaining something that is not on the card is how a heat advisory came
  // to carry two sentences about radar vectors.
  if (result.alerts.some((alert) => alert.motion)) {
    host.append(el('p', {
      class: 'source-note',
      text: 'Storm motion is the National Weather Service\u2019s own vector, from consecutive radar'
        + ' scans. Only warned storms carry one — ordinary rain on the radar has no published track.',
    }));
  }
}

/**
 * The arrowhead at the end of a storm track, drawn on canvas.
 *
 * A line layer cannot put a mark only at its end — GL will repeat a symbol
 * along a line or centre one on it, neither of which is an arrow — so the tip
 * is its own point feature with its own image, rotated to the bearing.
 */
function rasterizeStormArrow({ pixelRatio = 2 } = {}) {
  const size = 22;
  const canvas = document.createElement('canvas');
  canvas.width = size * pixelRatio;
  canvas.height = size * pixelRatio;

  const context = canvas.getContext('2d');
  context.scale(pixelRatio, pixelRatio);
  context.beginPath();
  context.moveTo(11, 2);
  context.lineTo(19, 19);
  context.lineTo(11, 15);
  context.lineTo(3, 19);
  context.closePath();

  context.fillStyle = '#b3261e';
  context.strokeStyle = 'rgba(255,255,255,0.9)';
  context.lineWidth = 1.6;
  context.stroke();
  context.fill();

  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** A triangle pointing along a bearing, for the direction of travel. */
function arrowGlyph(bearing) {
  return `<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"
    style="transform:rotate(${Math.round(bearing)}deg)">
    <path d="M8 1.5 L13 14 L8 11 L3 14 Z" fill="currentColor"/>
  </svg>`;
}

/** Push warning polygons and motion arrows to the map. */
function refreshStormData() {
  if (!styleParsed()) { whenStyleParsed(refreshStormData); return; }

  const source = state.map.getSource(STORM_SOURCE);
  if (!source) return;

  source.setData(state.storms
    ? alertsToGeoJSON(state.storms.alerts, destinationPoint, { minutes: 30 })
    : { type: 'FeatureCollection', features: [] });
}

function notesSection(folder, item) {
  const notes = item.feature.properties.log || [];
  let section = null;
  const outer = collapsibleSection('notes', 'Field notes', (body) => { section = body; }, {
    icon: icons.note,
    count: notes.length ? String(notes.length) : '',
  });

  const list = el('div', { class: 'note-list' });

  const paint = () => {
    const current = [...(item.feature.properties.log || [])].sort((a, b) => b.at - a.at);
    list.replaceChildren();
    if (!current.length) {
      list.append(el('p', {
        // No bottom margin of its own: .note-list already leaves a gap under
        // itself, and the two together put 19px between this line and the box.
        class: 'hint', style: 'margin:0',
        text: 'Notes are dated and synced.',
      }));
      return;
    }
    for (const note of current) {
      list.append(el('div', { class: 'note' }, [
        el('div', { class: 'note-head' }, [
          el('span', { class: 'note-date', text: new Date(note.at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) }),
          el('button', {
            class: 'icon-button', type: 'button', title: 'Delete this note',
            'aria-label': 'Delete this note', html: icons.close,
            onclick: () => { state.folders.removeNote(folder.id, item.id, note.id); paint(); },
          }),
        ]),
        el('p', { class: 'note-text', text: note.text }),
      ]));
    }
  };

  const field = el('textarea', {
    class: 'style-desc', rows: '2', 'aria-label': 'New field note',
    placeholder: '',
  });
  const add = () => {
    const text = field.value.trim();
    if (!text) return;
    state.folders.addNote(folder.id, item.id, text);
    field.value = '';
    paint();
  };

  section.append(list, field, el('div', { class: 'picker-row', style: 'margin-top:7px' }, [
    labelledButton(icons.note, 'Add note', { title: 'Add this note to the pin', onclick: add }),
  ]));

  // Ctrl/Cmd+Enter to file a note without reaching for the button.
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); add(); }
  });

  paint();
  return outer;
}

/** Stats for a loaded file: distance, elevation profile, feature lists. */
function renderDocumentDetails(entry) {
  const { doc } = entry;
  const stats = doc.stats;

  const statBlocks = [
    ['Distance', formatDistance(stats.distance_m, state.units)],
    ['Ascent', formatElevation(stats.ascent_m, state.units)],
    ['Descent', formatElevation(stats.descent_m, state.units)],
    ['High point', stats.elevation_max_m === null ? '—' : formatElevation(stats.elevation_max_m, state.units)],
  ];
  if (stats.duration_s) statBlocks.push(['Moving time', formatDuration(stats.duration_s)]);
  if (stats.startTime) statBlocks.push(['Recorded', formatDate(stats.startTime)]);

  // Say plainly that these are one opened file's totals. Read without that,
  // a folder name above a distance and an ascent looks like the folder has a
  // length and a climb — which it does not; the track inside it does. When the
  // file holds several tracks the numbers are a sum, which is worth admitting.
  const trackCount = stats.trackCount ?? 0;
  const scope = trackCount > 1
    ? `Totals across ${trackCount} tracks in this file`
    : 'From this opened file';

  dom.details.append(el('div', { class: 'panel-section' }, [
    el('div', { class: 'detail-scope' }, [
      el('span', { class: 'detail-scope-mark', html: icons.file }),
      el('span', { text: scope }),
    ]),
    el('h2', { class: 'panel-title is-name', text: entry.name }),
    doc.description ? el('p', { class: 'hint', style: 'margin-bottom:14px', text: doc.description.slice(0, 320) }) : null,
    el('div', { class: 'detail-stats' }, statBlocks.map(([label, value]) => el('div', {}, [
      el('div', { class: 'detail-stat-value', text: value }),
      el('div', { class: 'detail-stat-label', text: label }),
    ]))),
  ]));

  const profile = buildProfile(doc);
  if (profile) {
    const section = el('div', { class: 'panel-section' }, [
      sectionTitle('Elevation profile', icons.mountain),
    ]);
    section.append(renderProfile(profile));
    dom.details.append(section);
  }

  const features = doc.geojson.features;
  const waypoints = features.filter((f) => f.properties.kind === 'waypoint');
  const lines = features.filter((f) => f.properties.kind !== 'waypoint' && f.properties.kind !== 'area');

  if (lines.length) dom.details.append(featureSection('Tracks & routes', lines, entry));
  if (waypoints.length) dom.details.append(featureSection('Waypoints', waypoints, entry));

  dom.details.append(el('div', { class: 'panel-section' }, [
    el('div', { style: 'display:flex; gap:8px; flex-wrap:wrap' }, [
      el('button', {
        class: 'button button-secondary button-small', html: `${icons.download}<span>GeoJSON</span>`,
        onclick: () => downloadText(`${entry.key}.geojson`, JSON.stringify(entry.doc.geojson, null, 2), 'application/geo+json'),
      }),
      entry.slug
        ? el('a', {
          class: 'button button-secondary button-small', href: sourceURLFor(entry), download: '',
          html: `${icons.file}<span>Original file</span>`,
        })
        : null,
    ]),
  ]));
}


function sourceURLFor(entry) {
  const record = findMap(state.catalog, entry.slug);
  return record ? (record.path || `data/maps/${record.file}`) : '#';
}

function featureSection(title, features, entry) {
  const list = el('ul', { class: 'feature-list' });
  for (const feature of features.slice(0, 400)) {
    const color = feature.properties.color || entry.color;
    list.append(el('li', {
      role: 'button', tabindex: '0',
      onclick: () => focusFeature(feature),
      onkeydown: (event) => { if (event.key === 'Enter') focusFeature(feature); },
      onmouseenter: () => setHighlight(feature),
      onmouseleave: () => setHighlight(null),
    }, [
      el('span', { class: 'feature-dot', style: `background:${color}` }),
      el('span', { class: 'feature-name', text: feature.properties.name || 'Untitled' }),
      el('span', {
        class: 'feature-meta',
        text: feature.properties.distance_m ? formatDistance(feature.properties.distance_m, state.units) : '',
      }),
    ]));
  }
  const section = el('div', { class: 'panel-section' }, [
    el('h2', { class: 'panel-title' }, [
      el('span', { text: title }),
      el('span', { class: 'count', text: String(features.length) }),
    ]),
  ]);
  section.append(list);
  if (features.length > 400) section.append(el('p', { class: 'hint', text: `Showing the first 400 of ${features.length}.` }));
  return section;
}

function focusFeature(feature) {
  if (feature.geometry?.type === 'Point') {
    // Past the last zoom that groups pins, so the one asked for is drawn on its own.
    state.map.easeTo({
      center: feature.geometry.coordinates,
      zoom: Math.max(state.map.getZoom(), PIN_CLUSTER_OPTIONS.clusterMaxZoom + 1),
      duration: 600,
    });
    showFeaturePopup(feature, feature.geometry.coordinates);
  } else {
    fitTo(geojsonBounds({ type: 'FeatureCollection', features: [feature] }));
    setHighlight(feature);
  }
}

/* ------------------------------------------------------------------ folders */

/**
 * Folder features render from one source, coloured per folder. Keeping them in a
 * single source (rather than one per folder) means toggling a folder's
 * visibility is a data refresh, not a layer rebuild.
 */
function addFolderLayers() {
  if (!styleParsed()) { whenStyleParsed(addFolderLayers); return; }
  if (!state.map.getSource(FOLDER_SOURCE) || !state.map.getSource(FOLDER_PIN_SOURCE)) return;
  // A style swap discards every registered image, so re-add them each time.
  registerPinImages(state.map);
  const color = ['coalesce', ['get', 'folderColor'], PIN_INK];
  const [casing, line, halo, point, iconLayer, group] = FOLDER_LAYERS;

  if (!state.map.getLayer(casing)) {
    state.map.addLayer({
      id: casing, type: 'line', source: FOLDER_SOURCE, filter: IS_LINE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': 'rgba(255,255,255,0.85)',
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 4, 12, 7.5, 16, 10],
      },
    });
  }
  if (!state.map.getLayer(line)) {
    state.map.addLayer({
      id: line, type: 'line', source: FOLDER_SOURCE, filter: IS_LINE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': color,
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, 2, 12, 4, 16, 6],
        'line-dasharray': [2.5, 1.4],
      },
    });
  }
  bindFeatureInteractions(line);
  /*
   * A pin is three layers: a white halo that edges it against any map, a disc
   * of the pin's color, and the symbol in white on top. Every palette color
   * is dark enough to carry white at 4.5:1 or better, and a stored color off
   * the palette is drawn as its nearest palette color, so the symbol always
   * reads. Splitting color from glyph means N icons cost N map images rather
   * than one per icon-and-color pair. Where pins crowd, a fourth layer draws
   * them as one numbered group instead.
   */
  addPinLayers({
    source: FOLDER_PIN_SOURCE, halo, point, icon: iconLayer, group,
    color: ['coalesce', ['get', 'pinColor'], PIN_INK], iconProp: 'pinIcon',
  });
}

/**
 * The layers that draw pins from a grouped source: the white edge, the disc,
 * the symbol, and the numbered group where pins crowd. Shared by saved pins
 * and an open file's waypoints, so the two are drawn exactly alike.
 */
function addPinLayers({ source, halo, point, icon, group, color, iconProp }) {
  const single = ['all', IS_POINT, NOT_CLUSTER];
  if (!state.map.getLayer(halo)) {
    state.map.addLayer({
      id: halo, type: 'circle', source, filter: single,
      paint: {
        'circle-radius': PIN_HALO_RADIUS,
        'circle-color': 'rgba(255,255,255,0.95)',
        'circle-stroke-width': 1,
        'circle-stroke-color': 'rgba(0,0,0,0.14)',
      },
    });
  }
  if (!state.map.getLayer(point)) {
    state.map.addLayer({
      id: point, type: 'circle', source, filter: single,
      paint: {
        'circle-radius': PIN_DISC_RADIUS,
        'circle-color': color,
        'circle-stroke-width': 0,
      },
    });
  }
  bindFeatureInteractions(point);
  if (!state.map.getLayer(icon)) {
    state.map.addLayer({
      id: icon, type: 'symbol', source, filter: single,
      layout: {
        'icon-image': ['concat', 'pin-', ['coalesce', ['get', iconProp], DEFAULT_PIN_ICON]],
        'icon-size': PIN_ICON_SIZE,
        // Pins must never be dropped for collision — a hidden saved waypoint is
        // worse than an overlapping one.
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    });
  }
  bindFeatureInteractions(icon);
  if (!state.map.getLayer(group)) {
    state.map.addLayer({
      id: group, type: 'symbol', source, filter: IS_CLUSTER,
      layout: {
        'icon-image': CLUSTER_IMAGE,
        // Never hidden behind another group or a pin: a count you cannot see
        // is pins you do not know are there.
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    });
  }
  bindClusterInteractions(group, source);
}

/** Move folder layers (and the profile cursor) back to the top of the stack. */
function raiseFolderLayers() {
  if (!styleReady()) return;
  for (const id of FOLDER_LAYERS) {
    if (state.map.getLayer(id)) state.map.moveLayer(id);
  }
  if (state.map.getLayer('scratch-cursor-point')) state.map.moveLayer('scratch-cursor-point');
}

function refreshFolderData() {
  if (!styleParsed()) { whenStyleParsed(refreshFolderData); return; }
  try {
    const { pins, rest } = splitPins(state.folders.toGeoJSON({ visibleOnly: true }).features);
    state.map.getSource(FOLDER_SOURCE)?.setData({ type: 'FeatureCollection', features: rest });
    state.map.getSource(FOLDER_PIN_SOURCE)?.setData({ type: 'FeatureCollection', features: pins });
  } catch (error) {
    console.warn('[map] could not refresh folder data:', error.message);
  }
}

function wireFolders() {
  dom.newFolder?.addEventListener('click', () => {
    const folder = state.folders.create(`Folder ${state.folders.list().length + 1}`);
    openTab('folders');
    // Drop straight into renaming — a folder called "Folder 3" is never the goal.
    requestAnimationFrame(() => {
      const field = dom.folderList.querySelector(`[data-folder="${folder.id}"] .folder-name`);
      field?.focus();
      field?.select?.();
    });
  });
  /*
   * A trip is a folder with dates on it.
   *
   * Not a separate kind of thing, because everything a trip needs — a name, a
   * colour, pins, visibility, export, sync — a folder already does, and a
   * second implementation of all of it for the sake of two dates would be two
   * of everything to keep in step.
   *
   * Defaulted to a long weekend from today rather than left blank: a trip with
   * no dates is a folder, and the point of the button is the dates.
   */
  dom.newTrip?.addEventListener('click', () => {
    const from = localDay();
    const to = localDay(new Date(Date.now() + 2 * 86400000));
    const folder = state.folders.create('Trip', { trip: { from, to } });
    openTab('folders');
    requestAnimationFrame(() => {
      const field = dom.folderList.querySelector(`[data-folder="${folder.id}"] .folder-name`);
      field?.focus();
      field?.select?.();
    });
  });
  /*
   * Import means open a file. Nothing else.
   *
   * It used to be "Add from an open file…", which filed things out of a
   * document already loaded - and was hidden until one was, so the only button
   * in this tab about bringing data in was invisible to anyone who had not
   * already brought some in by another route. The after-the-fact case has not
   * gone anywhere; it moved onto the rows of the files it acts on, under Files
   * on the map, where the file you mean is the one you are pointing at.
   *
   * What happens next is already handled: opening a file with no standing
   * destination asks where its waypoints should go.
   */
  dom.importIntoFolder?.addEventListener('click', () => showImportPage(true));
  dom.importBack?.addEventListener('click', () => showImportPage(false));
  dom.openFilesLink?.addEventListener('click', () => showImportPage(true));
  withIcon(dom.importBack, icons.chevronLeft);
  if (dom.importTitle) dom.importTitle.innerHTML = `${icons.upload}<span>Import</span>`;

  // A mark apiece, so three buttons in a row are told apart before they are read.
  withIcon(dom.newFolder, icons.folder);
  withIcon(dom.newTrip, icons.route);
  withIcon(dom.importIntoFolder, icons.upload);
}

/**
 * The Import page, in place of the folders, or the folders again.
 *
 * Import used to open the file picker straight away, and opening a file just
 * to look at it was a second place further down the tab, Files on the map,
 * with its own drop zone. They were the same act with the destination chosen
 * in two places. Now Import is one page: where a file's waypoints go, the
 * drop zone, and the files open on the map.
 */
function showImportPage(open) {
  if (!dom.importPage || !dom.foldersHome) return;
  if (open === !dom.importPage.hidden) return;
  dom.importPage.hidden = !open;
  dom.foldersHome.hidden = open;
  if (open) {
    renderDropTarget();
    dom.importBack?.scrollIntoView({ block: 'nearest' });
    dom.importBack?.focus({ preventScroll: true });
  } else {
    (dom.foldersHome.querySelector('#import-into-folder:not([hidden])') || null)?.focus?.({ preventScroll: true });
  }
}

/*
 * A trip whose last day has passed stands itself down, once.
 *
 * "Temporary pins for a duration" cannot mean deleting them: the trip is over
 * exactly when you get home with photographs to match to the places, and an
 * app that had tidied them away by then would have destroyed the record. So
 * the pins come off the map and stay in the folder, and the bar on the folder
 * offers to clear them when you have finished with them.
 *
 * Once, because a trip you deliberately switch back on must not be switched
 * off again by the next render.
 */
function retireFinishedTrips() {
  for (const folder of state.folders.list()) {
    if (!folder.trip || folder.trip.retired) continue;
    if (tripStanding(folder.trip)?.state !== 'over') continue;
    state.folders.setTrip(folder.id, { ...folder.trip, retired: true });
    if (folder.visible) state.folders.update(folder.id, { visible: false });
  }
}

/*
 * What the planner assumes, and where those assumptions are kept.
 *
 * On the device rather than on the folder: how fast you drive and how long you
 * stop is a fact about you, not about this trip, and re-entering it for every
 * trip would guarantee it is wrong on most of them.
 */
const TRIP_SETTINGS_KEY = 'ab-maps-trip-settings';

function tripSettings() {
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(TRIP_SETTINGS_KEY) || '{}');
    return { ...TRIP_DEFAULTS, ...(saved && typeof saved === 'object' ? saved : {}) };
  } catch {
    return { ...TRIP_DEFAULTS };
  }
}

function saveTripSettings(patch) {
  const next = { ...tripSettings(), ...patch };
  try {
    globalThis.localStorage?.setItem(TRIP_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Full or blocked storage: the change still applies for this session.
  }
  return next;
}

/** The stops a trip is planned around: its waypoints, in the order they sit in. */
function tripStops(folder) {
  return folder.items
    .filter((item) => item.feature.geometry?.type === 'Point')
    .map((item) => ({
      id: item.id,
      name: item.feature.properties?.name || 'Unnamed',
      position: item.feature.geometry.coordinates,
    }));
}

/** How many days a trip's dates cover, counting both ends. */
function tripDayCount(trip) {
  if (!trip) return null;
  const from = Date.parse(`${trip.from}T00:00:00Z`);
  const to = Date.parse(`${trip.to}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return Math.round((to - from) / 86400000) + 1;
}

/**
 * What the queue actually costs: miles, days, and the things people forget.
 *
 * The problem in the words it was reported in — "I put too much in my queue
 * and forget how far everything is between each other. And then I don't add
 * time in to eat, refuel, and sleep." A list of pins says nothing about any of
 * that, and the gap between the list and the week is where trips go wrong.
 *
 * It is an estimate and says so. There is no route here — straight lines bent
 * by a winding factor — because a real route needs a network the app cannot
 * reach from a trailhead, and because the answer that matters is "three days,
 * not a weekend", which a rough number gets right.
 */
/*
 * The drive the router worked out, for one folder at a time.
 *
 * One at a time because the map has one route layer and two trips drawn over
 * each other is not a thing anybody asked for. Held here rather than in the
 * folder because it is not the reader's data - it is an answer from a service,
 * which may be stale, and which the next reload should ask for again rather
 * than trust.
 */
let tripRoute = null;

/** Put a route on the map, or take it off. */
/**
 * Hand one place to whichever navigation app somebody already trusts.
 *
 * All three are offered rather than sniffed for. There is no reliable way to
 * ask a browser whether an app is installed, and a link to one somebody does
 * not have opens that service's website - a better outcome than a button this
 * guessed wrong about and hid.
 *
 * Plain links, not buttons: a link can be long-pressed, copied, and opened in
 * whatever the reader's phone considers the right place, and none of that
 * works through a click handler.
 */

function directionsRow(position) {
  const options = directionsFor(position);
  if (!options.length) return null;
  // No label of its own: the section it sits in is headed Directions.
  return el('div', { class: 'directions-block' }, [
    /*
     * Each app's mark in black, then its name.
     *
     * Marks alone were three silhouettes somebody had to learn, so the name
     * stays; the mark is what the eye finds first, as it does on a phone's
     * home screen. Short names so the three fit on one line at phone width:
     * the section is headed Directions, so "Maps" on the end of two of them
     * was saying it twice.
     */
    el('div', { class: 'directions-apps' }, options.map((one) => el('a', {
      class: 'button button-ghost button-small button-with-icon directions-app',
      href: one.url,
      target: '_blank',
      rel: 'noopener noreferrer',
      title: `Directions in ${one.label}`,
      html: `${directionsMark(one.id)}<span>${escapeHTML(one.short || one.label)}</span>`,
    }))),
  ]);
}

/**
 * A symbol chooser that shows the symbols.
 *
 * It was a select, and a select can only list words: "Fire lookout tower" and
 * "Ranger / info" had to be read and imagined. This draws each one the way the
 * map will - white on a disc of the pin's color - beside its name, grouped as
 * the select was, with a search for the word a person would type.
 *
 * In the page's flow rather than floating, so it scrolls inside the card it
 * belongs to on a phone instead of escaping it.
 *
 * @param {string} value          the symbol chosen to begin with
 * @param {object} options
 * @param {() => string} options.color  the color to draw the discs in, now
 * @param {(id: string) => void} options.onPick
 * @param {(open: boolean) => void} [options.onToggle]  told when the list opens and closes
 */
function symbolPicker(value, { color, onPick, onToggle = () => {} }) {
  let chosen = resolvePinIconId(value || DEFAULT_PIN_ICON);
  const disc = (id) => el('span', {
    class: 'symbol-disc', style: `--pin:${color()}`, html: pinIconSVG(id, { size: 15 }), 'aria-hidden': 'true',
  });
  const name = el('span', { class: 'symbol-pick-name' });
  const face = el('span', { class: 'symbol-pick-face' });
  const listId = `symbols-${Math.random().toString(36).slice(2, 8)}`;
  const toggle = el('button', {
    class: 'symbol-pick', type: 'button', 'aria-expanded': 'false', 'aria-controls': listId,
    'aria-label': 'Symbol',
    onclick: () => (list.hidden ? open() : close()),
  }, [face, name, el('span', { class: 'symbol-pick-chevron', html: icons.chevronDown })]);

  const search = el('input', {
    class: 'symbol-search', type: 'search', 'aria-label': 'Search symbols',
    placeholder: 'Search: water, camp, rail…',
    oninput: () => { paintList(); rows.scrollTop = 0; },
  });
  const rows = el('div', { class: 'symbol-rows' });
  const list = el('div', {
    class: 'symbol-list', id: listId, hidden: true,
    onkeydown: (event) => {
      if (event.key !== 'Escape') return;
      // Closes this list, not the card it is in.
      event.stopPropagation();
      close();
      toggle.focus();
    },
  }, [search, rows]);

  const option = (icon) => el('button', {
    class: `symbol-option${icon.id === chosen ? ' is-chosen' : ''}`, type: 'button',
    'aria-pressed': String(icon.id === chosen), dataset: { icon: icon.id },
    onclick: () => {
      chosen = icon.id;
      onPick(icon.id);
      paintFace();
      close();
      toggle.focus();
    },
  }, [disc(icon.id), el('span', { text: icon.name })]);

  function paintList() {
    const query = search.value.trim();
    rows.replaceChildren();
    if (query) {
      const found = searchPinIcons(query);
      if (!found.length) rows.append(el('p', { class: 'symbol-none', text: 'Nothing matches that.' }));
      rows.append(...found.map(option));
      return;
    }
    for (const [group, choices] of pinIconGroups()) {
      rows.append(el('div', { class: 'symbol-group', text: group }), ...choices.map(option));
    }
  }
  function paintFace() {
    face.replaceChildren(disc(chosen));
    name.textContent = getPinIcon(chosen).name;
  }
  function open() {
    paintList();
    list.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    onToggle(true);
    // The chosen one in view, so a list of ninety opens where you already are.
    rows.querySelector('.is-chosen')?.scrollIntoView({ block: 'center' });
    search.focus({ preventScroll: true });
  }
  function close() {
    list.hidden = true;
    search.value = '';
    toggle.setAttribute('aria-expanded', 'false');
    onToggle(false);
  }

  paintFace();
  return {
    node: el('div', { class: 'symbol-picker' }, [toggle, list]),
    /** Redraw in the current color, after a swatch is picked. */
    repaint() {
      paintFace();
      if (!list.hidden) paintList();
    },
  };
}

/**
 * What a chosen swatch saves on a pin: its color, or nothing for Ink.
 *
 * Ink is what a pin with no color of its own is drawn in, so choosing it
 * clears the pin's color rather than writing Ink down - the same pin either
 * way, and one fewer color for a sync to carry.
 */
function storedPinColor(color) {
  if (color == null) return null;
  return readColor(color) === readColor(PIN_INK) ? null : color;
}

/** The mark on a directions button: the app's own, or the route for one without. */
function directionsMark(id) {
  return { apple: icons.appleMaps, google: icons.googleMaps, waze: icons.waze }[id] || icons.route;
}

function showTripRoute(route, stops) {
  const source = state.map?.getSource?.(TRIP_SOURCE);
  if (!source) return;
  source.setData(route ? routeGeoJSON(route, stops) : { type: 'FeatureCollection', features: [] });
}

/** Whether anything is drawn for this folder right now. */
const tripRouteFor = (folderId) => (tripRoute?.folderId === folderId ? tripRoute.route : null);

/**
 * Ask the router for this folder's drive and draw it.
 *
 * Errors are shown rather than swallowed. A route that quietly does not appear
 * is indistinguishable from a route the service could not find, and the second
 * is worth knowing about - it usually means a stop is somewhere no road goes.
 */
async function drawTripRoute(folder, stops, button) {
  /*
   * Asked before the request, not after it.
   *
   * This is the one gate that guards a bill: the road route is a call to a
   * routing service, and an RV route is the same call with more work behind it.
   * Both are open today - `can` returns true for everything while BILLING.live
   * is false - and the point of asking anyway is that the question has one
   * spelling and one home. It is not a check: nothing here stops anyone, and
   * the server in front of the router is what would.
   */
  if (!allowed('roadRoute')) {
    toast(lockedBecause('roadRoute'), { tone: 'error' });
    return;
  }

  button.disabled = true;
  const said = button.textContent;
  button.textContent = 'Asking…';
  try {
    /*
     * The vehicle decides the costing, and a car still asks exactly what it
     * always asked. Read at press time rather than captured when the panel was
     * built, so changing the profile and pressing Draw does the new thing.
     */
    const vehicle = vehicleProfile();
    const routing = routingFor(vehicle);
    const route = await fetchRoute(stops, {
      costing: routing.costing,
      costingOptions: routing.costing_options || null,
    });
    if (!route.ok) {
      toast(explainFailure(route.message, vehicle), { tone: 'error', timeout: 12000 });
      return;
    }
    tripRoute = { folderId: folder.id, route, stops };
    const drawn = routeGeoJSON(route, stops);
    showTripRoute(route, stops);
    /*
     * Measured off the geometry that was just drawn, rather than folded by hand
     * over every leg's coordinates.
     *
     * The hand-folded version referenced emptyBounds and extendBounds, neither
     * of which this file imports - so pressing the button threw
     * "emptyBounds is not defined", the route never appeared, and the only sign
     * was a toast. Every part of it had been exercised in a browser except the
     * button itself. geojsonBounds is already imported and takes exactly the
     * collection that was handed to the map.
     */
    const box = geojsonBounds(drawn);
    if (boundsAreValid(box)) fitTo(box);
    renderFoldersTab();
  } catch (error) {
    toast(error?.message || 'The routing service could not be reached.', { tone: 'error' });
  } finally {
    button.disabled = false;
    button.textContent = said;
  }
}

/* ---------------- the vehicle, and what it costs to route one ---------------- */

/** Attributes for a <details> that should come back the way it was left. */
function rememberOpen(name, attrs) {
  return {
    ...attrs,
    open: state.openBlocks.has(name),
    ontoggle: (event) => {
      if (event.target.open) state.openBlocks.add(name);
      else state.openBlocks.delete(name);
    },
  };
}

const VEHICLE_KEY = 'ab-maps-vehicle';

/**
 * The vehicle, on the device rather than on the folder.
 *
 * How tall your RV is is a fact about you, not about this trip, and re-entering
 * it per folder would guarantee it is wrong on most of them — the same reason
 * the speed and stop-length knobs live here.
 */
function vehicleProfile() {
  try {
    return normaliseProfile(JSON.parse(globalThis.localStorage?.getItem(VEHICLE_KEY) || '{}'));
  } catch {
    return normaliseProfile(null);
  }
}

function saveVehicleProfile(patch) {
  const next = normaliseProfile({ ...vehicleProfile(), ...patch });
  try {
    globalThis.localStorage?.setItem(VEHICLE_KEY, JSON.stringify(next));
  } catch {
    // Storage refused; the profile lasts for this session only.
  }
  return next;
}

/**
 * What the router was told, and what it could not have known.
 *
 * The caveat is shown in full every time rather than once on first use or
 * behind a help link, because the thing it is warning about does not get less
 * true on the second trip. The dimensions are spelled back out beside it for a
 * reason of the same kind: a panel saying "routed for your RV" cannot be
 * checked by the person reading it, and one saying 13' 6" can be checked
 * against the door sticker in four seconds.
 */
function rvAdvisory(profile) {
  const vehicle = normaliseProfile(profile);
  if (!isRV(vehicle)) return null;
  if (!allowed('rvRouting')) return null;
  const metric = state.units === 'metric';

  return el('div', { class: 'rv-advisory' }, [
    el('div', { class: 'rv-advisory-head' }, [
      el('span', { class: 'rv-advisory-mark', html: icons.alert }),
      el('span', { text: 'Routed for your vehicle — advisory only' }),
    ]),
    el('div', { class: 'rv-dims' }, profileRows(vehicle, { metric }).map(([label, value]) => el('span', {
      class: 'rv-dim', text: `${label} ${value}`,
    }))),
    el('p', { class: 'rv-caveat', text: RV_CAVEAT }),
  ]);
}

/**
 * The vehicle picker: two buttons and, for one of them, four measurements.
 *
 * Feet and inches by default, because that is what is printed on the sticker
 * inside an American RV's door and converting it by hand is exactly where the
 * mistake gets made. `12'6"`, `12 ft 6 in`, `12-6` and a bare `12` are all
 * read; an impossible inch count is refused rather than guessed at.
 */
function vehicleKnobs() {
  const vehicle = vehicleProfile();
  const metric = state.units === 'metric';

  const choice = (kind, label, note) => el('button', {
    class: `settings-choice${vehicle.kind === kind ? ' is-on' : ''}`,
    type: 'button', title: note,
    // Open today. The gate is asked rather than assumed so that closing it is
    // one edit in tiers.js and not a search through this file.
    disabled: kind === 'rv' && !allowed('rvRouting'),
    text: label,
    onclick: () => {
      if (vehicle.kind === kind) return;
      saveVehicleProfile({ kind });
      renderFoldersTab();
    },
  });

  const field = (key, label, note) => {
    const isWeight = key === 'weightT';
    const shown = isWeight
      ? showWeight(vehicle[key], { metric })
      : showDimension(vehicle[key], { metric });
    return el('label', { class: 'trip-knob' }, [
      el('span', { class: 'trip-knob-label', text: label }),
      el('input', {
        type: 'text', class: 'trip-knob-input', value: shown,
        inputmode: metric ? 'decimal' : 'text',
        onchange: (event) => {
          const raw = event.target.value;
          const value = isWeight
            ? readWeight(raw, metric)
            : readDimension(raw, { metric });
          const [low, high] = RV_RANGES[key];
          if (!Number.isFinite(value) || value < low || value > high) {
            // Put the old value back rather than storing a number that would be
            // silently replaced by a default at routing time.
            event.target.value = shown;
            toast(`That is not a ${label.toLowerCase()} this can route on — left it as ${shown}.`,
              { tone: 'error' });
            return;
          }
          saveVehicleProfile({ [key]: value });
          renderFoldersTab();
        },
      }),
      el('span', { class: 'trip-knob-note', text: note }),
    ]);
  };

  return el('details', rememberOpen('vehicle', { class: 'trip-knobs' }), [
    el('summary', { class: 'trip-knobs-summary', text: 'What you are driving' }),
    el('div', { class: 'settings-choices', style: '--choices:2; margin-bottom:10px' }, [
      choice('car', 'Car or truck', 'Routes the way it always has'),
      choice('rv', 'RV or towing', 'Routes around limits that are recorded, and says what is not'),
    ]),
    vehicle.kind === 'rv'
      ? el('div', { class: 'trip-knob-grid' }, [
        field('heightM', 'Height', metric ? 'metres' : "feet and inches, as on the door sticker"),
        field('widthM', 'Width', metric ? 'metres' : 'feet and inches, mirrors included'),
        field('lengthM', 'Length', metric ? 'metres' : 'feet and inches, including what you tow'),
        field('weightT', 'Weight', metric ? 'tonnes, loaded' : 'tons, loaded'),
      ])
      : el('p', {
        class: 'hint', style: 'margin:0',
        text: 'Switch this to RV or towing and the router will avoid the height, width and '
          + 'weight limits that are recorded — and the panel will tell you how much is not.',
      }),
  ]);
}

/** A weight in whichever unit the reader is working in, as tonnes. */
function readWeight(input, metric) {
  const value = Number(String(input ?? '').replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(value)) return null;
  return metric ? value : shortTonsToTonnes(value);
}

function tripPlanBlock(folder) {
  const stops = tripStops(folder);
  const settings = tripSettings();
  const days = tripDayCount(folder.trip);
  const plan = planTrip(stops, { ...settings, days });

  const block = el('details', {
    class: 'trip-plan',
    open: state.openTripPlans.has(folder.id),
    ontoggle: (event) => {
      if (event.target.open) state.openTripPlans.add(folder.id);
      else state.openTripPlans.delete(folder.id);
    },
  });

  block.append(el('summary', { class: 'trip-plan-summary' }, [
    el('span', { class: 'trip-plan-title', text: 'The drive' }),
    el('span', {
      class: 'trip-plan-headline',
      text: stops.length < 2
        ? 'add stops'
        : `${Math.round(plan.totals.miles)} mi · ${spellHours(plan.totals.driveMinutes)} driving`,
    }),
  ]));

  if (stops.length < 2) {
    block.append(el('p', {
      class: 'hint', style: 'margin:8px 0 0',
      text: 'Save two or more waypoints into this folder and it will work out how far apart '
        + 'they are, how many days that is, and where the days break.',
    }));
    return block;
  }

  block.append(el('p', { class: `trip-verdict is-${plan.verdict.state}`, text: plan.verdict.text }));
  block.append(tripDayList(plan, stops));
  block.append(tripQueue(folder, plan, stops));
  block.append(tripKnobs(folder, settings));
  block.append(vehicleKnobs());

  const drawn = tripRoute?.folderId === folder.id ? tripRoute.route : null;
  /*
   * Above the buttons rather than under the drawn route, so it is read before
   * the route is asked for rather than after it is on the screen looking
   * authoritative.
   */
  const advisory = rvAdvisory(vehicleProfile());
  if (advisory) block.append(advisory);

  /*
   * The whole trip, to Google Maps, and only to Google Maps.
   *
   * Not a preference. Apple Maps has no multi-stop form in its URL scheme at
   * all, and Waze answers a link carrying several destinations with an error
   * rather than ignoring the extras. Google is the only one of the three whose
   * links carry intermediate stops - so the per-stop rows offer all three and
   * this offers one, and the help page says why rather than leaving it to look
   * like favouritism.
   */
  const trip = googleTripURL(stops);

  block.append(el('div', { class: 'trip-route-actions' }, [
    labelledButton(icons.route, drawn ? 'Redraw the road route' : 'Draw the road route', {
      tone: 'secondary',
      onclick: (event) => drawTripRoute(folder, stops, event.currentTarget),
    }),
    drawn ? labelledButton(icons.close, 'Clear', {
      tone: 'ghost',
      onclick: () => { tripRoute = null; showTripRoute(null); renderFoldersTab(); },
    }) : null,
    trip ? el('a', {
      class: 'button button-ghost button-small button-with-icon',
      href: trip.url,
      target: '_blank',
      rel: 'noopener noreferrer',
      html: `${icons.route}<span>Send to Google Maps</span>`,
    }) : null,
  ]));

  /*
   * Said out loud, because the alternative is finding out in a car park.
   *
   * A Google Maps link carries nine intermediate stops. A longer trip goes over
   * as much as fits, and a trip quietly missing its last four stops is a worse
   * outcome than one that says it was too long to send whole.
   */
  if (trip?.dropped) {
    block.append(el('p', {
      class: 'trip-walk-note',
      text: `A Google Maps link holds ${GOOGLE_WAYPOINT_LIMIT} stops between the start and the `
        + `end, so it will open with the first ${trip.sent} of these ${stops.length}. `
        + `The last ${trip.dropped} are not in it.`,
    }));
  }

  if (drawn) {
    /*
     * The measured numbers, beside the estimate rather than instead of it.
     *
     * The estimate is what works with no signal and it is what the day-splitting
     * above is built from; the route is a better number for the same thing. Both
     * on screen, so the difference is visible - if the winding factor is badly
     * wrong for this country, this is where somebody would notice.
     */
    block.append(el('p', {
      class: 'trip-measured',
      text: `By road: ${Math.round(drawn.totals.miles)} mi · ${spellHours(drawn.totals.minutes)} driving `
        + `(estimated ${Math.round(plan.totals.miles)} mi).`,
    }));

    const walks = drawn.stops
      .map((entry, index) => ({ ...entry, name: stops[index]?.name }))
      .filter((entry) => entry.walkIn);
    for (const walk of walks) {
      block.append(el('p', {
        class: 'trip-walk-note',
        text: `${walk.name}: no road goes there. About `
          + `${formatDistance(walk.offRoadMetres)} on foot from where the driving ends, `
          + `which is not counted in the drive.`,
      }));
    }
  }

  block.append(el('p', {
    class: 'source-note',
    html: drawn
      ? ROUTING.attribution
      : 'Distances are straight lines with a winding factor, not routes — near enough to '
        + 'tell a weekend from a week, not near enough to navigate by.',
  }));

  return block;
}

/** Day by day: what you drive, what it costs, and where you sleep. */
function tripDayList(plan, stops) {
  return el('ol', { class: 'trip-days' }, plan.days.map((day) => el('li', {
    class: `trip-day${day.long ? ' is-long' : ''}`,
  }, [
    el('div', { class: 'trip-day-head' }, [
      el('span', { class: 'trip-day-name', text: `Day ${day.index}` }),
      el('span', {
        class: 'trip-day-cost',
        text: `${Math.round(day.miles)} mi · ${spellHours(day.driveMinutes)} driving`,
      }),
    ]),
    el('div', {
      class: 'trip-day-route',
      text: day.stops.map((index) => stops[index].name).join(' → '),
    }),
    /*
     * The line that answers the complaint.
     *
     * Driving hours are the number people quote themselves and the reason the
     * day overruns; this is the whole day, with the eating and the fuel and
     * the time actually spent at the places that are the point of going.
     */
    el('div', {
      class: 'trip-day-total',
      text: `${spellHours(day.totalMinutes)} out, all in — ${spellHours(day.stopMinutes)} at stops, `
        + `${spellHours(day.mealMinutes)} eating${day.fuelMinutes ? `, ${spellHours(day.fuelMinutes)} fuel` : ''}`,
    }),
    day.long
      ? el('div', { class: 'trip-day-warn', text: 'One leg here is longer than a whole day of driving.' })
      : null,
    el('div', { class: 'trip-day-night', text: `Overnight near ${stops[day.to].name}` }),
  ])));
}

/**
 * The queue itself, in driving order, with the gap to the next stop on each.
 *
 * Ordered by hand because the order is a judgement — light at one place, a
 * booking at another — and offered a reorder because a queue built by dropping
 * pins as you find them is never in a sensible driving order.
 */
function tripQueue(folder, plan, stops) {
  const rows = stops.map((stop, index) => {
    const leg = plan.legs[index];
    return el('li', { class: 'trip-stop' }, [
      el('span', { class: 'trip-stop-number', text: String(index + 1) }),
      el('span', { class: 'trip-stop-name', text: stop.name }),
      leg
        ? el('span', {
          class: 'trip-stop-gap',
          text: `${Math.round(leg.miles)} mi · ${spellHours(leg.minutes)}`,
        })
        : el('span', { class: 'trip-stop-gap is-last', text: 'last' }),
      el('span', { class: 'trip-stop-moves' }, [
        el('button', {
          class: 'icon-button trip-move', type: 'button',
          title: 'Earlier in the trip', 'aria-label': `Move ${stop.name} earlier`,
          disabled: index === 0,
          html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>',
          onclick: () => moveTripStop(folder, index, index - 1),
        }),
        el('button', {
          class: 'icon-button trip-move', type: 'button',
          title: 'Later in the trip', 'aria-label': `Move ${stop.name} later`,
          disabled: index === stops.length - 1,
          html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
          onclick: () => moveTripStop(folder, index, index + 1),
        }),
      ]),
    ]);
  });

  const optimise = labelledButton(icons.route, 'Put them in a sensible order', {
    tone: 'secondary',
    title: 'Reorder the stops after the first into a shorter drive',
    onclick: () => {
      const current = tripStops(folder);
      const result = optimiseOrder(current, { winding: tripSettings().winding });
      const saved = Math.round(result.milesBefore - result.milesAfter);
      if (saved <= 0) {
        toast('Already about as short as it gets.', { tone: 'info' });
        return;
      }
      state.folders.reorder(folder.id, result.order.map((index) => current[index].id));
      toast(`Reordered — about ${saved} miles shorter.`);
    },
  });
  optimise.classList.add('trip-optimise');

  return el('div', { class: 'trip-queue' }, [
    el('p', { class: 'trip-queue-title', text: 'In this order' }),
    el('ol', { class: 'trip-stops' }, rows),
    optimise,
  ]);
}

/** Move one stop in the queue, keeping everything else where it was. */
function moveTripStop(folder, from, to) {
  const stops = tripStops(folder);
  if (to < 0 || to >= stops.length) return;
  const ids = stops.map((stop) => stop.id);
  const [moved] = ids.splice(from, 1);
  ids.splice(to, 0, moved);
  state.folders.reorder(folder.id, ids);
}

/**
 * The assumptions, editable, because they are guesses about you.
 *
 * Shown rather than buried: a plan you cannot argue with is a plan you cannot
 * trust, and the first thing anybody wants to say to an estimate like this is
 * "I drive faster than that".
 */
function tripKnobs(folder, settings) {
  const knob = (key, label, note, { min, max, step = 1 }) => el('label', { class: 'trip-knob' }, [
    el('span', { class: 'trip-knob-label', text: label }),
    el('input', {
      type: 'number', class: 'trip-knob-input',
      value: String(settings[key]), min: String(min), max: String(max), step: String(step),
      onchange: (event) => {
        const value = Number(event.target.value);
        if (!Number.isFinite(value) || value < min || value > max) {
          event.target.value = String(settings[key]);
          return;
        }
        saveTripSettings({ [key]: value });
        renderFoldersTab();
      },
    }),
    el('span', { class: 'trip-knob-note', text: note }),
  ]);

  return el('details', rememberOpen('assumes', { class: 'trip-knobs' }), [
    el('summary', { class: 'trip-knobs-summary', text: 'What this assumes' }),
    el('div', { class: 'trip-knob-grid' }, [
      knob('speedMph', 'Average speed', 'mph, door to door — gravel and gates included', { min: 5, max: 80 }),
      knob('drivingHoursPerDay', 'Driving a day', 'hours before it stops being fun', { min: 1, max: 14 }),
      knob('stopMinutes', 'Per stop', 'minutes on the ground at each one', { min: 0, max: 480, step: 5 }),
      knob('winding', 'Winding factor', 'road miles per straight-line mile', { min: 1, max: 2.5, step: 0.05 }),
    ]),
  ]);
}

/**
 * The date strip on a trip folder: when it is, and where that stands today.
 *
 * The standing is the part worth a line of its own. "12–16 Sep" is a fact you
 * have to do arithmetic on; "on now, home Sunday" is the answer, and it is
 * what decides whether this folder is the one you are working in.
 */
function tripBar(folder) {
  const trip = folder.trip;
  const standing = tripStanding(trip);
  if (!standing) return null;

  const day = (value) => new Date(`${value}T12:00:00`).toLocaleDateString(undefined, {
    month: 'short', day: 'numeric',
  });

  const words = standing.state === 'ahead'
    ? (standing.days === 1 ? 'tomorrow' : `in ${standing.days} days`)
    : standing.state === 'on'
      ? (standing.days === 0 ? 'last day' : `on now · ${standing.days} day${standing.days === 1 ? '' : 's'} left`)
      : (standing.days === 1 ? 'ended yesterday' : `ended ${standing.days} days ago`);

  const dates = el('div', { class: 'trip-dates' }, [
    el('input', {
      type: 'date', class: 'trip-date', value: trip.from, 'aria-label': `${folder.name} starts`,
      onchange: (event) => state.folders.setTrip(folder.id, { ...trip, from: event.target.value, retired: false }),
    }),
    el('span', { class: 'trip-dash', text: '–' }),
    el('input', {
      type: 'date', class: 'trip-date', value: trip.to, 'aria-label': `${folder.name} ends`,
      // Editing the end date un-retires it: moving a trip forward is exactly
      // how somebody says "it is not over".
      onchange: (event) => state.folders.setTrip(folder.id, { ...trip, to: event.target.value, retired: false }),
    }),
  ]);

  const actions = el('div', { class: 'trip-actions' });
  if (standing.state === 'over') {
    actions.append(labelledButton(icons.trash, 'Clear the pins', {
      tone: 'ghost',
      title: `Remove every pin in ${folder.name}, keeping the folder`,
      onclick: () => {
        const count = folder.items.length;
        if (!count) return;
        // eslint-disable-next-line no-alert
        if (!window.confirm(`Remove ${count} pin${count === 1 ? '' : 's'} from “${folder.name}”? This cannot be undone.`)) return;
        const gone = [...folder.items];
        for (const item of gone) state.folders.removeItem(folder.id, item.id);
        forgetUploadedPhotos(gone);
        toast(`Cleared ${count} pin${count === 1 ? '' : 's'} from “${folder.name}”.`);
      },
    }));
    actions.append(labelledButton(icons.folder, 'Keep them', {
      tone: 'ghost',
      title: 'Make this an ordinary folder and stop calling it a trip',
      onclick: () => {
        state.folders.setTrip(folder.id, null);
        toast(`“${folder.name}” is an ordinary folder now.`);
      },
    }));
  }

  return el('div', { class: `trip-bar is-${standing.state}` }, [
    el('div', { class: 'trip-line' }, [
      el('span', { class: 'trip-mark', html: icons.calendar }),
      el('span', { class: 'trip-when', text: `${day(trip.from)} – ${day(trip.to)}` }),
      el('span', { class: 'trip-standing', text: words }),
    ]),
    dates,
    tripPlanBlock(folder),
    actions.childNodes.length ? actions : null,
  ]);
}

/**
 * Folders in name order, however they were made.
 *
 * They were listed in creation order, which is the order of a person's
 * afternoon rather than anything they can predict. Numeric-aware, so "Day 2"
 * comes before "Day 10", and case-blind.
 */
const byName = (a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: 'base' });

/**
 * Every folder in reading order, each carrying how deep it sits.
 *
 * Depth-first: a folder, then what is filed under it, then the next folder.
 * Alphabetical within each level, which is the order asked for and the one
 * nesting does not argue with - the tree says where a folder belongs, the
 * alphabet says where to look for it among its siblings.
 */
function sortedFolders() {
  // The rule itself - depth-first, alphabetical among siblings, the reserved
  // folder first, and anything whose parent is missing still listed - lives
  // in folders.js, where it is tested without a browser.
  return folderTree(state.folders.list()).map((entry) => entry.folder);
}

/**
 * Folders as menu options, in the order and nesting of the Folders list.
 *
 * Every menu that asks "which folder" used to list them its own way: one
 * alphabetically with the subfolders mixed in, one in the order they happened
 * to be stored, one as "Parent > Child" paths. Now each is the list itself,
 * read top to bottom, with a subfolder indented under its parent.
 *
 * A folder that cannot be chosen here - the one a pin is already in, or one a
 * folder cannot be filed under - stays in the menu, greyed, rather than being
 * left out: dropping it would leave its subfolders indented under nothing.
 */
function folderOptions({ label = (folder) => folder.name, selected = null, unavailable = () => false } = {}) {
  return folderTree(state.folders.list()).map(({ folder, depth }) => el('option', {
    value: folder.id,
    text: treeLabel(label(folder), depth),
    selected: folder.id === selected,
    disabled: unavailable(folder),
  }));
}

function renderFoldersTab() {
  if (!dom.folderList) return;
  // Before the wait below: standing a finished trip down is a change to the
  // data, which has to happen whether or not the list is on screen.
  retireFinishedTrips();
  if (drawnWhenSeen('folders')) return;
  const folders = sortedFolders();
  const totals = state.folders.totals();
  dom.folderTotals.textContent = totals.folders
    ? `${totals.waypoints} waypoint${totals.waypoints === 1 ? '' : 's'}${totals.tracks ? `, ${totals.tracks} track${totals.tracks === 1 ? '' : 's'}` : ''}`
    : '';

  const existingPicker = dom.folderList.querySelector('.picker');
  dom.folderList.replaceChildren();
  if (existingPicker) dom.folderList.append(existingPicker);

  renderSavedOffline();

  if (!folders.length) {
    dom.folderList.append(el('p', {
      class: 'hint',
      // "Open a file above" pointed at a block that has always been below this
      // one. Import is above it, and is now the button that opens a file.
      html: 'No folders yet. Press Import and you will be asked where to put what is '
        + 'in the file, or click any point on the map and save it into one.',
    }));
    return;
  }

  /*
   * Only the top of the tree is appended here. Each folder draws the folders
   * filed under it at the top of its own body, so a branch arrives as one
   * block and folding a parent takes its children with it for free.
   *
   * `folders` is the flat walk, used above for the counts and below to find
   * anything the walk could not reach - a folder whose parent was deleted on
   * another device points at nothing and would otherwise never be drawn.
   */
  const drawn = new Set();
  for (const folder of unfiledFirst(state.folders.childrenOf(null).sort(byName))) {
    // Empty and reserved means there is nothing to say: an account that files
    // every pin as it saves it should never learn this folder exists.
    if (isUnfiled(folder) && !folder.items.length && !state.folders.childrenOf(folder.id).length) continue;
    dom.folderList.append(renderFolder(folder, drawn));
  }
  for (const folder of folders) {
    if (drawn.has(folder.id)) continue;
    dom.folderList.append(renderFolder(folder, drawn));
  }

  restoreOpenEditor();
}

/**
 * What is on the device: the ground taken offline, and the pictures kept.
 *
 * These live under Folders rather than in the offline menu they are managed
 * from, and the reason is what a person is doing when they look. The menu is
 * where you plan a download — you are online, at a table, deciding. This is
 * where you check what you actually have, which is a question asked in a car
 * park with one bar of signal, in the same panel as everything else you saved.
 *
 * Async because both answers live in IndexedDB, and rendered into a section
 * that is already on screen rather than awaited before the panel opens: the
 * rest of Folders must not wait on a disk read to draw.
 */
async function renderSavedOffline() {
  const node = dom.offlineSaved;
  if (!node) return;

  const regions = state.offline.list();
  let snapshots = [];
  let stored = new Map();
  try {
    [snapshots, stored] = await Promise.all([
      listSnapshots(),
      openTileStore().then((store) => store.archives?.() ?? new Map()),
    ]);
  } catch {
    // A blocked or private-mode IndexedDB answers nothing rather than throwing
    // the panel away. The counts simply read as none.
  }

  // The node can have been replaced while the disk was read.
  if (node !== dom.offlineSaved) return;
  node.replaceChildren();

  const totalTiles = [...stored.values()].reduce((sum, one) => sum + one.tiles, 0);
  const totalBytes = [...stored.values()].reduce((sum, one) => sum + one.bytes, 0)
    + snapshots.reduce((sum, one) => sum + (one.bytes || 0), 0);
  if (dom.offlineSavedCount) {
    dom.offlineSavedCount.textContent = totalBytes ? formatBytes(totalBytes) : '';
  }

  /*
   * Tiles belonging to an archive this map no longer reads.
   *
   * The store keys every tile by the archive it came out of, so the day that
   * URL changes — a copy beside the site becoming a bucket, one bucket
   * becoming another — every tile already here stops being reachable. Nothing
   * about that is an error: the reader looks under the new name, finds
   * nothing, and asks the network, which is exactly what it should do. It just
   * means the map quietly stopped working offline while still holding the
   * space, and the only moment that gets noticed is the moment there is no
   * signal.
   */
  const current = archiveURLNow();
  const orphans = [...stored].filter(([name]) => name !== current);
  if (orphans.length) {
    const bytes = orphans.reduce((sum, [, one]) => sum + one.bytes, 0);
    const tiles = orphans.reduce((sum, [, one]) => sum + one.tiles, 0);
    node.append(el('div', { class: 'region' }, [
      el('div', { class: 'region-meta' }, [
        el('b', { text: 'From a map that has moved' }),
      ]),
      el('p', {
        class: 'source-note',
        text: `${tiles.toLocaleString()} tiles (${formatBytes(bytes)}) were downloaded from a `
          + 'different copy of the map and cannot be read any more. Downloading these '
          + 'regions again will replace them.',
      }),
      el('button', {
        class: 'button button-secondary button-small', type: 'button',
        text: `Remove ${formatBytes(bytes)}`,
        onclick: async () => {
          const store = await openTileStore();
          let removed = 0;
          for (const [name] of orphans) removed += await store.removeArchive?.(name) ?? 0;
          toast(`Removed ${removed.toLocaleString()} tiles from a map that has moved.`);
          renderSavedOffline();
        },
      }),
    ]));
  }

  if (!regions.length && !snapshots.length && !totalTiles) {
    node.append(el('p', {
      class: 'hint',
      text: 'Nothing saved yet. Use the download button above the map to mark ground to take '
        + 'with you, or the camera to keep a picture of the view.',
    }));
    return;
  }

  if (regions.length) {
    node.append(el('h3', { class: 'offline-heading', text: 'Map regions' }));
    for (const region of regions) {
      const row = el('div', { class: 'region' }, [
        el('div', { class: 'region-head' }, [
          el('b', { class: 'region-name-static', text: region.name }),
          el('button', {
            class: 'icon-button', type: 'button', title: `Show ${region.name}`,
            html: icons.crosshair,
            onclick: () => {
              const { west, south, east, north } = region.bounds;
              state.map.fitBounds([[west, south], [east, north]], { padding: 40, duration: 600 });
            },
          }),
        ]),
        el('div', {
          class: 'region-meta',
          text: `z${region.minZoom}–${region.maxZoom} · ${region.basemapName || 'no basemap recorded'}`,
        }),
        /*
         * Per region, from what its own download recorded. This used to be
         * the archive's total tile count, the same on every row, and "not
         * downloaded" for every region taken on a raster map - USGS Topo, the
         * aerials - whose tiles go to a cache this never looked in.
         */
        savedLine(region),
      ]);
      const drift = archiveDrift(region, current);
      if (drift) row.append(staleRegionNotice(region, drift));
      node.append(row);
    }
  }

  if (snapshots.length) {
    node.append(el('h3', { class: 'offline-heading', text: 'Pictures' }));
    for (const shot of snapshots) node.append(snapshotRow(shot));
  }
}

/**
 * The out-of-date banner on a downloaded region, with both ways out.
 *
 * Flagged rather than cleared automatically, which was a deliberate choice:
 * the whole point of a download is having it where there is no signal, and
 * deleting it on the user's behalf is the one action that cannot be undone in
 * a car park with one bar. The stale tiles keep working until somebody says
 * otherwise - they are a slightly older map, not a broken one.
 */
function staleRegionNotice(region, drift) {
  const note = el('div', { class: 'region-stale' });
  const status = el('span', { class: 'region-stale-status' });

  note.append(el('p', {
    class: 'region-stale-why',
    text: drift === 'moved'
      ? 'Downloaded from a map file this app no longer reads, so these tiles are '
        + 'taking up space without being used.'
      : 'The map has been re-cut since this was downloaded. These tiles still work '
        + 'and are used before the network, so this ground stays as it was.',
  }));


  const again = el('button', {
    class: 'button button-secondary button-small', type: 'button', text: 'Re-download',
    onclick: async () => {
      const archiveURL = PROTOMAPS_ARCHIVE;
      if (!archiveURL) { status.textContent = 'No map archive is configured.'; return; }
      again.disabled = true;
      drop.disabled = true;
      status.textContent = 'Downloading…';
      if (!appShell().native) keepStorage();
      try {
        /*
         * The old tiles go first, and that ordering is the point.
         *
         * A download only writes what it fetches, so a re-download over the
         * same keys would leave anything the new archive does not answer for
         * sitting there from the old one - a region half of one generation and
         * half of another, which is worse than either.
         */
        const store = await openTileStore();
        await store.remove?.(regionTileKeys(region));
        const tiers = [];
        for (let zoom = region.minZoom; zoom <= region.maxZoom; zoom += 1) {
          tiers.push({ zoom, boxes: [region.bounds] });
        }
        const name = new URL(archiveURL, document.baseURI).href;
        const tiles = tileKeysFor(tiers);
        const result = await downloadArchiveTiles(tiles, {
          archive: new PMTilesArchive(name),
          store,
          name,
          onProgress: (done, failed) => {
            status.textContent = `${done.toLocaleString()} saved${failed ? ` · ${failed} unavailable` : ''}`;
          },
        });
        stampArchive(region, archiveURL);
        await recordDownload(region, {
          result, keys: tiles.map(({ z, x, y }) => tileKey(name, z, x, y)), store,
        });
        status.textContent = `${result.done.toLocaleString()} tiles saved.`;
        renderSavedOffline();
      } catch (error) {
        status.textContent = error.message || 'The download could not start.';
        again.disabled = false;
        drop.disabled = false;
      }
    },
  });

  const drop = el('button', {
    class: 'button button-secondary button-small', type: 'button', text: 'Discard tiles',
    onclick: async () => {
      again.disabled = true;
      drop.disabled = true;
      status.textContent = 'Removing…';
      try {
        const store = await openTileStore();
        const removed = await store.remove?.(regionTileKeys(region)) ?? 0;
        /*
         * The region itself stays, with its stamp cleared. It is a rectangle
         * somebody drew and named; the tiles are what was thrown away, and
         * taking the rectangle too would mean drawing it again to get it back.
         */
        state.offline.update(region.id, { archive: '', archiveDepth: 0, saved: null });
        toast(`Removed ${removed.toLocaleString()} out-of-date tiles.`);
        renderSavedOffline();
      } catch (error) {
        status.textContent = error.message || 'Those tiles could not be removed.';
        again.disabled = false;
        drop.disabled = false;
      }
    },
  });

  note.append(el('div', { class: 'region-controls' }, [again, drop, status]));
  return note;
}

/** One saved picture: a thumbnail, where it was taken, and a way to be rid of it. */
function snapshotRow(shot) {
  const thumb = el('img', {
    class: 'snapshot-thumb', alt: `Saved view at ${shot.caption || 'an unrecorded place'}`, loading: 'lazy',
  });
  /*
   * The object URL is revoked when the row leaves the document rather than on
   * a timer. A list of these rebuilt on every folder change would otherwise
   * leak one blob URL per render, and the blobs are megabytes.
   */
  photoURL(shot.id).then((url) => {
    if (!url) return;
    thumb.src = url;
    thumb.addEventListener('load', () => {
      if (!thumb.isConnected) URL.revokeObjectURL(url);
    });
  }).catch(() => {});

  return el('div', { class: 'region snapshot' }, [
    thumb,
    el('div', { class: 'snapshot-body' }, [
      el('div', { class: 'region-meta', text: shot.caption || shot.name || 'Saved view' }),
      el('div', { class: 'region-meta', text: `${formatDate(shot.added) || ''} · ${formatBytes(shot.bytes || 0)}` }),
    ]),
    el('button', {
      class: 'icon-button', type: 'button', title: 'Delete this picture',
      html: icons.trash,
      onclick: async () => {
        await deletePhoto(shot.id);
        toast('Picture removed.');
        renderSavedOffline();
      },
    }),
  ]);
}

/** The archive the map is reading right now, absolute, or '' when there is none. */
function archiveURLNow() {
  if (!PROTOMAPS_ARCHIVE) return '';
  try {
    return new URL(PROTOMAPS_ARCHIVE, document.baseURI).href;
  } catch {
    return PROTOMAPS_ARCHIVE;
  }
}

/**
 * Make sure a pin's row is among the rows its folder draws.
 *
 * A long folder draws its first FOLDER_REVEAL_STEP rows and a "Show more"
 * button, so a pin further down had no row at all - and Edit from the Details
 * tab, which opens the editor on that row, reported the pin as gone from the
 * folder list when it was only past the fold. Grown in whole steps, as the
 * button grows it, so the list looks the same as if it had been pressed.
 */
function showFolderItemRow(folderId, itemId) {
  const folder = state.folders.get(folderId);
  const index = folder ? folder.items.findIndex((entry) => entry.id === itemId) : -1;
  if (index < 0) return;
  const shown = state.folderReveal.get(folderId) || FOLDER_REVEAL_STEP;
  if (index < shown) return;
  state.folderReveal.set(folderId, Math.ceil((index + 1) / FOLDER_REVEAL_STEP) * FOLDER_REVEAL_STEP);
}

/** Re-open the pin editor after a re-render, anchored to its row again. */
function restoreOpenEditor() {
  const open = state.openEditor;
  if (!open) return;
  const folder = state.folders.get(open.folderId);
  if (!folder) { state.openEditor = null; return; }

  const anchor = open.itemIds?.length === 1
    ? dom.folderList.querySelector(`[data-item="${open.itemIds[0]}"]`)
    : dom.folderList.querySelector(`[data-folder="${folder.id}"] .folder-head`);
  if (!anchor) { state.openEditor = null; return; }

  /*
   * An editor anchored to a pin cannot be restored into a folded folder.
   *
   * The row it hangs off is still in the document, just hidden with the rest
   * of the body, so the editor would be built into something nobody can see -
   * and state.openEditor would stay set for ever, with no editor on screen and
   * no way to shut the one that is not there.
   *
   * `foldedAway` as well as the folder's own switch: a folder inside a folded
   * one is drawn in that folder's hidden body while saying, truthfully, that
   * it is not folded itself.
   */
  const hidden = folder.collapsed || state.folders.foldedAway(folder.id);
  if (hidden && anchor.closest('.folder-body')) { state.openEditor = null; return; }

  openStyleEditor(folder, open.itemIds, anchor);
}

/**
 * Fold a folder away, and take whatever is open on it with it.
 *
 * The editor is a sibling of the folder's body rather than part of it - it has
 * to be, since it can also be opened on a folder that is already folded - so
 * hiding the body left it standing. On a phone that editor is the whole
 * screen: the pins went away below the fold, nothing visible changed, and the
 * folder read as refusing to close.
 *
 * Folding is the transition, not the state, which is why this is here and not
 * a rule about collapsed folders: opening the editor on a folded folder to
 * rename it is a perfectly good thing to do.
 */
function toggleFolder(folder) {
  const folding = !folder.collapsed;
  // Anywhere in the branch, not just on this folder: folding "Historic" takes
  // away the row the editor for "Fire Lookout Towers" was hanging off.
  const open = state.openEditor?.folderId;
  const inBranch = open === folder.id
    || state.folders.descendantsOf(folder.id).some((entry) => entry.id === open);
  if (folding && inBranch) state.openEditor = null;
  state.folders.update(folder.id, { collapsed: folding });
}

/**
 * One folder, with the folders filed under it drawn inside it.
 *
 * `drawn` is carried through the recursion rather than kept here: it marks
 * what has been built so the caller can spot a folder the walk never reached,
 * and it is what stops a parentId cycle written by a buggy sync from
 * recursing until the stack gives out.
 */
function renderFolder(folder, drawn = new Set()) {
  if (drawn.has(folder.id)) return null;
  drawn.add(folder.id);
  const counts = state.folders.counts(folder);
  const branch = state.folders.branchCounts(folder.id);
  const chosen = selectedIn(folder.id);

  /*
   * Asked for rather than carried on the folder.
   *
   * The walk that orders these used to stamp a depth onto each one, which put
   * a detail of this render into the object that gets written to disk and
   * pushed to sync. Three ancestors is a cheap thing to count.
   */
  const depth = state.folders.depthOf(folder.id);
  const node = el('section', {
    class: `folder${folder.collapsed ? ' is-collapsed' : ''}${depth ? ' is-nested' : ''}`,
    dataset: { folder: folder.id, depth: String(depth) },
    style: depth ? `--depth:${depth}` : '',
  });

  /*
   * Name, count, eye, edit. In that order and nothing else.
   *
   * The name used to be a one-line input beside a colour swatch, and in a
   * 300px panel "Historic - Fire Lookout Towers" was "Historic - ...". It is
   * a label now, and it wraps; tapping it folds the folder. Renaming moved
   * into the editor, where there is room for a field. The swatch is gone -
   * the colour is on every pin already, and a square beside the name said
   * nothing a person needed - and "Edit" is a mark rather than a word, which
   * gives the name most of the row.
   */
  const head = el('div', { class: `folder-head${folder.visible ? '' : ' is-hidden'}` }, [
    el('button', {
      class: 'folder-disclosure', type: 'button',
      'aria-label': folder.collapsed ? `Expand ${folder.name}` : `Collapse ${folder.name}`,
      'aria-expanded': String(!folder.collapsed),
      html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
      onclick: () => toggleFolder(folder),
    }),
    el('button', {
      class: 'folder-name', type: 'button', text: folder.name,
      title: folder.collapsed ? `Expand ${folder.name}` : `Collapse ${folder.name}`,
      onclick: () => toggleFolder(folder),
    }),
    /*
     * What is in the drawer, including the drawers inside it.
     *
     * A folder holding nothing of its own and a child holding a hundred and
     * thirty is not empty, and "0" beside it - while it is folded shut over
     * them - is a number the reader has no way to check.
     */
    branch.total ? el('span', {
      class: 'folder-count',
      text: String(branch.total),
      title: branch.total === counts.total
        ? `${branch.total} in ${folder.name}`
        : `${branch.total} in ${folder.name} and the folders inside it`,
    }) : null,
    /*
     * An eye, not a checkbox. A checkbox beside a name in a list of names reads
     * as "selected", which is what the checkbox on each pin below it actually
     * means - so the same control did two different jobs one level apart. An
     * eye only ever means one thing.
     */
    /*
     * Its own switch, and a note when something above it has the last word.
     *
     * A folder can be set to show and still draw nothing because a parent is
     * hidden. The eye goes on reporting the folder's own setting - that is
     * what pressing it changes - and the title says why nothing is on the map.
     */
    el('button', {
      class: `icon-button folder-eye${folder.visible ? '' : ' is-hidden'}${state.folders.showing(folder) ? '' : ' is-dimmed'}`,
      type: 'button',
      title: folder.visible
        ? (state.folders.showing(folder) ? `Hide ${folder.name} on the map` : `${folder.name} is set to show, but a folder above it is hidden`)
        : `Show ${folder.name} on the map`,
      'aria-label': folder.visible ? `Hide ${folder.name} on the map` : `Show ${folder.name} on the map`,
      'aria-pressed': String(folder.visible),
      html: folder.visible ? icons.eye : icons.eyeOff,
      onclick: () => state.folders.update(folder.id, { visible: !folder.visible }),
    }),
    /*
     * One control, not four. This row carried style, zoom, export and delete
     * as sixteen-pixel icons side by side; the actions are labelled buttons
     * in the panel this opens, where there is room for words and for spacing
     * between something reversible and something that is not.
     */
    /*
     * Nothing to edit on a folder that is only yours to look at.
     *
     * The controls behind this button rename, restyle, export and delete, and
     * on a read-only folder three of the four are writes the row-level policy
     * would refuse. Offering them and letting the database say no is a worse
     * answer than not offering them: the byline below says whose folder it is
     * instead. A folder shared for editing has the menu, because the point of
     * accepting that invitation was to use it.
     */
    canEdit(folder) ? el('button', {
      class: `icon-button folder-menu-button${chosen.length ? ' is-armed' : ''}`,
      type: 'button',
      title: chosen.length
        ? `Actions for the ${chosen.length} selected pin${chosen.length === 1 ? '' : 's'}`
        : `Rename, export or delete ${folder.name}`,
      'aria-label': chosen.length ? `Actions for the selected pins in ${folder.name}` : `Edit ${folder.name}`,
      html: icons.pencil,
      onclick: (event) => openStyleEditor(
        folder,
        chosen.length ? chosen : null,
        event.currentTarget.closest('.folder-head'),
      ),
    }) : null,
  ]);

  const trip = tripBar(folder);

  const body = el('div', { class: 'folder-body' });
  /*
   * The folders inside this one go at the top of its body, above its own pins.
   *
   * Above, because a folder is a heading for what is filed under it: a drawer
   * of a hundred and thirty pins holding one sub-folder used to list that
   * sub-folder after all hundred and thirty, which put it off the bottom of
   * the screen and made the nesting look like it had not taken.
   */
  const children = state.folders.childrenOf(folder.id).sort(byName);
  for (const child of children) {
    const nested = renderFolder(child, drawn);
    if (nested) body.append(nested);
  }

  /*
   * A folder used as a drawer for other folders says nothing at all.
   *
   * "Empty" would be false - there are folders in it, listed right there -
   * and a line explaining that it holds no pins of its own is a sentence about
   * the absence of something nobody was looking for. The folders in it are
   * the answer to what is in it.
   */
  const holdsFolders = !folder.items.length && children.length > 0;
  if (!folder.items.length && !holdsFolders) {
    body.append(el('p', {
      class: 'folder-empty',
      text: folder.trip
        ? 'Nothing planned yet — drop pins for the places you mean to stop.'
        : 'Empty — drag items here, or import from a loaded map.',
    }));
  } else if (folder.items.length) {
    /*
     * Reveal a folder's contents in chunks rather than all at once.
     *
     * A GaiaGPS export runs to four figures — one folder here holds 1,320 —
     * and building that many rows makes the panel slow to open and slow on
     * every re-render after, of which there is one per checkbox tick. Paging is
     * wrong for a tree you are dragging things around inside, so this grows
     * instead: the rest is one click away and the count says what is waiting.
     */
    const shown = state.folderReveal.get(folder.id) || FOLDER_REVEAL_STEP;
    for (const item of folder.items.slice(0, shown)) body.append(renderFolderItem(folder, item));

    const hidden = folder.items.length - shown;
    if (hidden > 0) {
      body.append(el('button', {
        class: 'folder-more', type: 'button',
        text: `Show ${Math.min(hidden, FOLDER_REVEAL_STEP)} more — ${hidden} not shown`,
        onclick: () => {
          state.folderReveal.set(folder.id, shown + FOLDER_REVEAL_STEP);
          renderFoldersTab();
        },
      }));
    }
  }

  /*
   * Folders are drop targets so items can be dragged between them.
   *
   * Propagation stops at the first folder under the pointer, now that a
   * folder can sit inside another one's body: without it, dragging over a
   * nested folder lit up every folder above it as well, and released the pin
   * into whichever of them handled the drop.
   */
  node.addEventListener('dragover', (event) => {
    event.stopPropagation();
    if (!state.dragItem || state.dragItem.folderId === folder.id) return;
    event.preventDefault();
    node.classList.add('is-drop-target');
  });
  node.addEventListener('dragleave', (event) => {
    event.stopPropagation();
    node.classList.remove('is-drop-target');
  });
  node.addEventListener('drop', (event) => {
    event.stopPropagation();
    node.classList.remove('is-drop-target');
    if (!state.dragItem || state.dragItem.folderId === folder.id) return;
    event.preventDefault();
    const { itemId, folderId } = state.dragItem;
    state.dragItem = null;
    state.folders.moveItem(itemId, folderId, folder.id);
  });

  node.append(head);
  /*
   * Whose folder this is, said once, under the name.
   *
   * Without it a folder somebody shared is indistinguishable from one you made
   * yourself until you press something and find the controls missing - and it
   * would be filed among your own with no way to tell why it cannot be
   * renamed.
   */
  if (isShared(folder)) {
    node.append(el('p', {
      class: 'hint folder-shared-by', style: 'margin:0 0 6px 30px; font-size:.8rem',
      text: canEdit(folder)
      ? `Shared with you by ${folder.sharedFrom.ownerName}. You can work on this together.`
      : `Shared with you by ${folder.sharedFrom.ownerName}. You can look, not change.`,
    }));
  }
  if (trip) node.append(trip);
  // A drawer of folders needs no rule of its own above them, but it does need
  // the body: that is where they are.
  if (holdsFolders) body.classList.add('is-drawer');
  node.append(body);
  return node;
}

function renderFolderItem(folder, item) {
  const props = item.feature.properties;
  const isWaypoint = props.kind === 'waypoint';
  /*
   * The name gets the room. This row used to print the source file's name
   * beside every waypoint - "historic-fire-lookout-towers", twenty-eight
   * characters, on each of a hundred and thirty rows - and the name beside it
   * was cut to its first letter. The symbol's word is shown only when no mark
   * could be drawn for it, since then the word is the only clue.
   */
  const meta = isWaypoint
    ? (props.icon ? '' : props.symbol || '')
    : (props.distance_m ? formatDistance(props.distance_m, state.units) : '');
  // The description is on the pin's card and in its tooltip here, not under
  // every row: a folder of a hundred notes was a wall of grey text.
  const blurb = String(props.description || '').trim();

  const key = selectionKey(folder.id, item.id);
  // The pin's disc is the pin's own color or ink; a track keeps the folder's.
  const color = isWaypoint ? pinColorFor(props) : shownColor(props.color || folder.color, PIN_INK);

  const node = el('div', {
    class: `folder-item${state.selection.has(key) ? ' is-selected' : ''}`, draggable: 'true',
    dataset: { item: item.id },
    ondragstart: (event) => {
      state.dragItem = { itemId: item.id, folderId: folder.id };
      node.classList.add('is-dragging');
      event.dataTransfer.effectAllowed = 'move';
      // Firefox will not start a drag without payload on the transfer.
      event.dataTransfer.setData('text/plain', props.name || 'item');
    },
    ondragend: () => { node.classList.remove('is-dragging'); state.dragItem = null; },
  }, [
    el('input', {
      type: 'checkbox', class: 'folder-item-pick', checked: state.selection.has(key),
      'aria-label': `Select ${props.name} for bulk styling`,
      onchange: (event) => {
        if (event.target.checked) state.selection.add(key); else state.selection.delete(key);
        renderFoldersTab();
      },
    }),
    isWaypoint
      ? el('span', {
        class: 'folder-item-icon', style: `--pin:${color}`,
        html: pinIconSVG(props.icon || DEFAULT_PIN_ICON, { size: 12, stroke: 2 }),
      })
      : el('span', { class: 'folder-item-kind is-track', style: `background:${color}` }),
    el('span', {
      class: 'folder-item-name', text: props.name, title: blurb ? `${props.name} — ${blurb}` : props.name,
      role: 'button', tabindex: '0',
      onclick: () => focusFolderItem(item, folder.id),
      onkeydown: (event) => { if (event.key === 'Enter') focusFolderItem(item, folder.id); },
    }),
    meta ? el('span', { class: 'folder-item-meta', text: meta }) : null,
    isWaypoint
      ? el('button', {
        class: 'icon-button', type: 'button', title: 'Edit color and icon',
        'aria-label': `Edit ${props.name}`, html: icons.pencil,
        onclick: (event) => openStyleEditor(folder, [item.id], event.currentTarget.closest('.folder-item')),
      })
      : null,
    el('button', {
      class: 'icon-button', type: 'button', title: 'Remove from this folder',
      'aria-label': `Remove ${props.name} from ${folder.name}`, html: icons.close,
      onclick: () => {
        if (!confirmPinDelete(props.name, folder.name)) return;
        state.selection.delete(key);
        state.folders.removeItem(folder.id, item.id);
        forgetUploadedPhotos([item]);
      },
    }),
  ]);

  return node;
}

/* ------------------------------------------------------------ photo sync */

/*
 * The photos on pins, uploaded so the account's other devices can see them.
 *
 * Premium, and the server is what decides that (supabase/schema.sql, "pin
 * photos"); the plan is asked here only so a free account does not try, be
 * refused and try again on every sync. Which photos, and where each lives,
 * is lib/photo-sync.js.
 */
let photoSyncRunning = null;
let photoSyncAgain = false;
let photoSyncTimer = null;

function photoSyncAllowed() {
  return state.account?.plan?.tier === 'premium' && Boolean(state.account?.canReachStorage?.());
}

/** Soon, rather than now: a sign-in sets off several changes in a row. */
function scheduleSyncPhotos(wait = 1500) {
  clearTimeout(photoSyncTimer);
  photoSyncTimer = setTimeout(() => { syncPhotos().catch(() => {}); }, wait);
}

/**
 * Upload the photos on this account's pins that only this device has.
 *
 * One at a time, and recorded on the pins once each set is done, which is
 * what sends `by` to the other devices with the folder. A run already going
 * is joined rather than doubled, and goes round once more if asked while it
 * worked - a photo added mid-run is not left for the next sign-in.
 */
function syncPhotos() {
  if (!photoSyncAllowed()) return Promise.resolve(0);
  if (photoSyncRunning) {
    photoSyncAgain = true;
    return photoSyncRunning;
  }
  photoSyncRunning = (async () => {
    let marked = 0;
    do {
      photoSyncAgain = false;
      const done = [];
      for (const entry of photosToUpload(state.folders.list())) {
        if (!photoSyncAllowed()) break;
        const record = await getPhoto(entry.photoId).catch(() => null);
        // Not on this device - another one took it and will upload it - or
        // too large for the bucket, which only an unshrinkable one is.
        if (!record?.blob || record.blob.size > PHOTO_SYNC_LIMIT) continue;
        const result = await state.account.uploadPhoto(entry.photoId, record.blob);
        if (result.ok) done.push(entry);
        else if (result.reason !== 'offline') console.warn('[photos] not uploaded:', result.reason);
      }
      if (done.length) marked += state.folders.markPhotosUploaded(done, state.account.user.id);
    } while (photoSyncAgain && photoSyncAllowed());
    return marked;
  })().finally(() => { photoSyncRunning = null; });
  return photoSyncRunning;
}

/*
 * A photo another device uploaded, fetched the first time it is looked at
 * and kept on this device after that - so a pin seen once at home still has
 * its pictures with no signal.
 */
const photoFetches = new Map();

/**
 * An object URL for one of a pin's photos, from this device or the account.
 *
 * @returns {Promise<string|null>} null when it is on another device and cannot
 *   be fetched now - no signal, not signed in, or not uploaded yet.
 */
/**
 * One photo as a tile in Details: the picture, opening full size on a tap, or
 * a word saying where it is when it cannot be shown here.
 *
 * A picture comes from this device, from Halfstop's storage, or - for a pin
 * imported from GaiaGPS - from the link Gaia exported with it.
 */
async function photoTile(photo) {
  const alt = photo.caption || photo.title || photo.name || 'Pin photo';
  const own = await pinPhotoURL(photo).catch(() => null);
  const linked = own ? null : linkedPhoto(photo);
  const src = own || linked?.src;
  if (!src) return el('div', { class: 'photo-tile' }, [el('span', { class: 'photo-missing', text: 'not here yet' })]);
  const tile = el('a', {
    class: 'photo-tile', href: own || linked.href, target: '_blank', rel: 'noopener noreferrer',
    title: linked ? 'Open on GaiaGPS' : alt,
  });
  tile.append(el('img', {
    src, alt, loading: 'lazy', referrerpolicy: 'no-referrer',
    // A link Gaia no longer answers still says where the picture is.
    onerror: () => tile.replaceChildren(el('span', { class: 'photo-missing', text: linked ? 'on GaiaGPS' : 'not here yet' })),
  }));
  return tile;
}

async function pinPhotoURL(photo) {
  if (!photo?.id) return null;
  const local = await photoURL(photo.id).catch(() => null);
  if (local) return local;
  if (!isUploaded(photo) || !state.account?.user) return null;
  if (!photoFetches.has(photo.id)) {
    photoFetches.set(photo.id, (async () => {
      const blob = await state.account.downloadPhoto(photo.by, photo.id);
      if (blob) await keepFetchedPhoto(photo.id, blob, photo).catch(() => {});
      return blob;
    })().finally(() => photoFetches.delete(photo.id)));
  }
  const blob = await photoFetches.get(photo.id);
  return blob ? URL.createObjectURL(blob) : null;
}

/**
 * After pins are deleted here: take their uploaded photos down too.
 *
 * Only this account's own, and only those no remaining pin still shows.
 * Called with what the pins carried, read before they went.
 */
function forgetUploadedPhotos(items = []) {
  const me = state.account?.user?.id;
  if (!me || !items.length) return;
  const paths = ownUploads(items, me, { stillUsed: state.folders.referencedPhotoIds() });
  if (paths.length) state.account.removePhotos(paths);
}

/** The pins named by folder and item id, as they are now. */
function pinsNamed(entries = []) {
  return entries
    .map(({ folderId, itemId }) => state.folders.get(folderId)?.items.find((entry) => entry.id === itemId))
    .filter(Boolean);
}

/**
 * Take files from a picker and put them on a pin.
 *
 * Shared by the two places that offer it - the waypoint card and the style
 * editor - because they were about to be the same twenty lines twice, and the
 * half that matters is the reporting: a photograph goes in at four megabytes
 * and lands at ninety kilobytes, and somebody who just watched a spinner
 * deserves to be told that is what happened rather than left wondering what
 * was done to their picture.
 *
 * Failures are per file. One unreadable image out of five should cost that
 * one, not the other four.
 */
async function attachPhotos(folder, item, files) {
  const stored = [];
  let before = 0;
  let after = 0;

  for (const file of files) {
    try {
      const photo = await putPhoto(file, { name: file.name });
      stored.push(photo);
      before += photo.original || photo.bytes || 0;
      after += photo.bytes || 0;
    } catch (error) {
      toast(error.message, { tone: 'error', timeout: 9000 });
    }
  }

  if (!stored.length) return stored;
  state.folders.addPhotos(folder.id, item.id, stored);
  scheduleSyncPhotos();

  const count = `${stored.length} photo${stored.length === 1 ? '' : 's'}`;
  // Only worth saying when the shrink actually did something. A picture that
  // arrived under the budget was kept as it was, and announcing a saving of
  // nothing reads as a bug.
  const saved = before > after + 1024
    ? ` ${formatBytes(before)} down to ${formatBytes(after)}.`
    : '';
  toast(`Added ${count}.${saved}`, { tone: 'ok', timeout: saved ? 7000 : 4000 });
  return stored;
}

/**
 * A hidden file input, wired to put what it is given on this pin.
 *
 * `capture` is set only on the camera one: on a phone it opens the camera
 * straight away, and on a desktop it is ignored, so the same control does the
 * right thing in both places without asking which one this is.
 */
function photoPicker(folder, item, { camera = false, onDone = () => {}, onBusy = () => {} } = {}) {
  return el('input', {
    type: 'file',
    // What to ask the system for differs on an iPhone: see photoAccept.
    accept: photoAccept({
      userAgent: navigator.userAgent || '',
      touchMac: /Macintosh/.test(navigator.userAgent || '') && (navigator.maxTouchPoints || 0) > 1,
    }),
    multiple: !camera,
    ...(camera ? { capture: 'environment' } : {}),
    hidden: true,
    onchange: async (event) => {
      const files = [...event.target.files];
      event.target.value = '';
      if (!files.length) return;
      /*
       * Said out loud, because this is not instant.
       *
       * Decoding and re-encoding a twelve-megapixel frame is about seven
       * hundred milliseconds on a laptop and two to four seconds on a phone,
       * and several at once is that again each. A button that looks idle for
       * four seconds is a button somebody presses a second time, which is how
       * one photograph becomes two.
       */
      onBusy(true);
      try {
        await attachPhotos(folder, item, files);
      } finally {
        onBusy(false);
      }
      onDone();
    },
  });
}

/**
 * Photo strip for one pin: thumbnails of what is stored, plus an add button.
 *
 * Thumbnails come from object URLs, which are revoked when the strip is
 * rebuilt — without that, every re-render would leak the whole image.
 */
function photoSection(folder, item) {
  const section = el('div', {});
  section.append(el('div', { class: 'style-label', text: 'Photos' }));

  const strip = el('div', { class: 'photo-strip' });
  const urls = [];

  const paint = async () => {
    for (const url of urls.splice(0)) URL.revokeObjectURL(url);
    strip.replaceChildren();
    const photos = shownPhotos(item.feature.properties.photos);

    for (const photo of photos) {
      const tile = el('div', { class: 'photo-tile' });
      const url = await pinPhotoURL(photo).catch(() => null);
      const linked = url ? null : linkedPhoto(photo);
      if (url) {
        urls.push(url);
        tile.append(el('img', { src: url, alt: photo.caption || photo.title || photo.name || 'Pin photo', loading: 'lazy' }));
      } else if (linked) {
        // Imported from GaiaGPS: the picture is Gaia's, at the link it exported.
        tile.append(el('img', {
          src: linked.src, alt: photo.caption || photo.title || 'Pin photo', loading: 'lazy', referrerpolicy: 'no-referrer',
          onerror: (event) => event.target.replaceWith(el('span', { class: 'photo-missing', text: 'on GaiaGPS' })),
        }));
      } else {
        // Not on this device: on another one and not uploaded yet, or
        // uploaded and out of reach with no signal.
        tile.append(el('span', { class: 'photo-missing', text: 'not here yet' }));
      }
      tile.append(el('button', {
        class: 'photo-remove', type: 'button', title: 'Remove this photo',
        'aria-label': `Remove ${photo.name || 'photo'}`, text: '×',
        onclick: async () => {
          state.folders.removePhoto(folder.id, item.id, photo.id);
          forgetUploadedPhotos([{ feature: { properties: { photos: [photo] } } }]);
          await deletePhoto(photo.id).catch(() => {});
          paint();
        },
      }));
      strip.append(tile);
    }

    // No photos says nothing: Add photos below is the whole invitation.
    strip.hidden = !photos.length;
  };

  const picker = photoPicker(folder, item, { onDone: paint });

  /*
   * Photographs already on a pin stay readable whatever the plan says.
   *
   * Only adding is gated. Ones on this device are held in this browser, and
   * ones uploaded stay readable after a subscription lapses, so locking
   * somebody out of their own pictures would be taking something that was
   * never ours to hold.
   */
  const canAddPhotos = allowed('pinPhotos');
  const addPhotos = labelledButton(icons.image, 'Add photos', {
    title: canAddPhotos ? 'Add photos from this device' : lockedBecause('pinPhotos'),
    onclick: () => {
      if (!canAddPhotos) { toast(lockedBecause('pinPhotos'), { tone: 'error' }); return; }
      picker.click();
    },
  });
  addPhotos.disabled = !canAddPhotos;
  const actions = el('div', { class: 'picker-row', style: 'margin-top:8px' }, [addPhotos]);

  // Whatever this pin points at - a GaiaGPS photo page, an NPS page, a trip
  // report somebody typed into the note. Called what the pin calls it.
  const linkButton = pinLinkButton(item.feature.properties);
  if (linkButton) actions.append(linkButton);

  section.append(strip, picker, actions);
  paint();
  return section;
}

function focusFolderItem(item, folderId = null, { edit = false } = {}) {
  if (folderId) selectPin(folderId, item.id, { open: false });
  const feature = item.feature;
  if (feature.geometry?.type === 'Point') {
    state.map.easeTo({ center: feature.geometry.coordinates, zoom: Math.max(state.map.getZoom(), 14), duration: 600 });
    showFeaturePopup(feature, feature.geometry.coordinates, {
      edit,
      identity: folderId ? { folderId, itemId: item.id } : null,
    });
  } else {
    const bounds = geojsonBounds({ type: 'FeatureCollection', features: [feature] });
    if (boundsAreValid(bounds)) fitTo(bounds);
    setHighlight(feature);
  }
}

/**
 * The folder's "Send a copy" choices, opened under its actions by Share.
 *
 * A link first, because it is the one that works for anybody: it opens in any
 * browser with nothing to install, which a file does not - a phone opens a
 * GPX only with an app that reads one, and the person a folder was sent to
 * tapped one and got nothing. Then the two files, for Gaia GPS, Garmin and
 * every other map app (GPX), or anything that wants every property (GeoJSON).
 */
function toggleSendPanel(folder, actions) {
  const open = actions?.nextElementSibling;
  if (open?.classList.contains('editor-send')) { open.remove(); return; }
  actions?.after(sendPanel(folder));
}

function sendPanel(folder) {
  const status = el('p', { class: 'hint editor-send-status', text: '' });
  // Where a made link is shown, with its own Share and Copy: see sendFolderLink.
  const made = el('div', { class: 'editor-send-made', hidden: true });
  const signedIn = Boolean(state.account?.user);

  const link = el('button', {
    class: 'button button-primary button-small', type: 'button',
    html: `${icons.share}<span>Send a link</span>`,
    onclick: () => sendFolderLink(folder, { status, button: link, made }),
  });
  const gpx = el('button', {
    class: 'button button-secondary button-small', type: 'button',
    title: 'For Gaia GPS, Garmin, OsmAnd and most other map apps',
    html: `${icons.download}<span>GPX file</span>`,
    onclick: () => shareFolderFile(folder, 'gpx'),
  });
  const geojson = el('button', {
    class: 'button button-secondary button-small', type: 'button',
    title: 'Every property on every pin, for another map or a script to read',
    html: `${icons.download}<span>GeoJSON file</span>`,
    onclick: () => shareFolderFile(folder, 'geojson'),
  });

  return el('div', { class: 'editor-send' }, [
    el('div', { class: 'settings-label', text: 'Send a copy' }),
    el('p', {
      class: 'hint', style: 'margin:0 0 8px',
      text: signedIn
        ? `A link opens these places on a map in any browser, for ${LINK_DAYS} days, and they can save them to their own folders. `
          + 'A file is for other map apps.'
        : 'Sign in to send a link, which opens on any phone or computer. Without an account you can send a file, '
          + 'for Halfstop or any other map app.',
    }),
    el('div', { class: 'editor-send-choices' }, [signedIn ? link : null, gpx, geojson]),
    status,
    made,
  ]);
}

/** Make a link to a copy of the folder and hand it over. */
async function sendFolderLink(folder, { status, button, made }) {
  const collection = linkCollection(state.folders.folderGeoJSON(folder.id));
  const count = collection.features.length;
  if (!count) { status.textContent = 'That folder is empty, so there is nothing to send.'; return; }
  if (count > LINK_MAX_PLACES) {
    status.textContent = `A link carries up to ${LINK_MAX_PLACES.toLocaleString()} places, and this folder has `
      + `${count.toLocaleString()}. Send it as a file instead.`;
    return;
  }

  button.disabled = true;
  made.hidden = true;
  made.replaceChildren();
  status.textContent = 'Making the link\u2026 With a weak signal this can take a minute.';
  const text = `${folder.name}: ${count} place${count === 1 ? '' : 's'} sent from Halfstop.`;
  const linkFor = (id) => shareableURL({
    href: location.href, protocol: location.protocol, site: SITE.url, ...folderLinkParts(id),
  });

  /*
   * The copy starts now, inside the tap, before anything is awaited.
   *
   * Making the link is a round trip carrying the whole folder, and on a weak
   * signal that is a minute. The share sheet and the clipboard used to be
   * asked once it came back - by which time the tap's permission had run
   * out, both refused, and the link could only be copied by hand out of a
   * notice. See copyWhenReady.
   */
  const making = state.account.createFolderLink(folder.name, collection);
  const copied = copyWhenReady(making.then((result) => (result.ok
    ? `${text} ${linkFor(result.id)}`
    : Promise.reject(new Error(result.reason)))));

  const result = await making;
  button.disabled = false;
  if (!result.ok) { status.textContent = result.reason; return; }

  const url = linkFor(result.id);
  const lasts = `It opens ${linkLastsUntil(result.expiresAt)}, and changing the folder afterward does not change what it shows.`;
  status.textContent = `Link made. ${lasts}`;
  showMadeLink(made, { url, text, title: folder.name });
  if (await copied) status.textContent = `Link made and copied - paste it into a message. ${lasts}`;
}

/**
 * A made link, where it can be had however long it took to make.
 *
 * Shown in the panel with its own Share and Copy buttons, because those are
 * a new tap - which the share sheet and the clipboard both want, and which
 * the tap that started a slow link no longer is. The address is in a box too,
 * selected when tapped, for copying by hand.
 */
function showMadeLink(made, { url, text, title }) {
  const field = el('input', {
    class: 'editor-send-url', type: 'text', readonly: true, value: url, 'aria-label': 'The link',
    onfocus: (event) => event.currentTarget.select(),
  });
  const copy = el('button', {
    class: 'button button-secondary button-small', type: 'button',
    html: `${icons.copy}<span>Copy link</span>`,
    onclick: async (event) => {
      const button = event.currentTarget;
      try {
        await navigator.clipboard.writeText(`${text} ${url}`);
        button.querySelector('span').textContent = 'Copied';
        setTimeout(() => { button.querySelector('span').textContent = 'Copy link'; }, 1600);
      } catch {
        // Refused: the link is selected in the box above, for copying by hand.
        field.focus();
        field.select();
      }
    },
  });
  const share = navigator.share ? el('button', {
    class: 'button button-primary button-small', type: 'button',
    html: `${icons.share}<span>Share\u2026</span>`,
    onclick: () => navigator.share({ title, text, url }).catch(() => {}),
  }) : null;
  made.replaceChildren(field, el('div', { class: 'editor-send-choices' }, [share, copy]));
  made.hidden = false;
}

/**
 * A folder, handed to somebody as a file: GPX or GeoJSON.
 *
 * To the share sheet where a device has one that takes files, which is most
 * phones; downloaded otherwise, which is most computers. Same file either way.
 */
async function shareFolderFile(folder, format = 'gpx') {
  const geojson = state.folders.folderGeoJSON(folder.id);
  if (!geojson.features.length) {
    toast('That folder is empty, so there is nothing to share.', { tone: 'error' });
    return;
  }
  const asGeoJSON = format === 'geojson';
  const filename = asGeoJSON ? gpxNameFor(folder.name).replace(/\.gpx$/, '.geojson') : gpxNameFor(folder.name);
  const type = asGeoJSON ? 'application/geo+json' : 'application/gpx+xml';
  const body = asGeoJSON
    ? JSON.stringify(linkCollection(geojson), null, 1)
    : toGPX(geojson, { name: folder.name });

  if (navigator.canShare && navigator.share) {
    const file = new File([body], filename, { type });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: folder.name });
        return;
      } catch (error) {
        // Cancelled is a decision, not a failure, and needs no second attempt.
        if (error?.name === 'AbortError') return;
      }
    }
  }
  downloadText(filename, body, type);
  toast(`Saved ${geojson.features.length} item${geojson.features.length === 1 ? '' : 's'} as ${filename}.`, { tone: 'ok' });
}

/** A folder's name as a filename, which two callers need to agree on. */
function gpxNameFor(name) {
  return `${String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'folder'}.gpx`;
}

function exportFolder(folder) {
  const geojson = state.folders.folderGeoJSON(folder.id);
  if (!geojson.features.length) {
    toast('That folder is empty, so there is nothing to export.', { tone: 'error' });
    return;
  }
  const filename = gpxNameFor(folder.name);
  downloadText(filename, toGPX(geojson, { name: folder.name }), 'application/gpx+xml');
  toast(`Exported ${geojson.features.length} item${geojson.features.length === 1 ? '' : 's'} as ${filename}.`, { tone: 'ok' });
}

/* ---------------- waypoints ---------------- */

/**
 * Every saved waypoint in one list, searchable and filterable by folder.
 *
 * The folder tree answers "what is in this trip"; this answers "where did I
 * save that spring" — which is the question you actually have in the field, and
 * which a tree makes you hunt for.
 */
function renderWaypointsTab() {
  if (!dom.waypointList) return;
  if (drawnWhenSeen('waypoints')) return;

  const folders = state.folders.list();
  const needle = state.waypointQuery.trim().toLowerCase();

  const rows = [];
  for (const folder of folders) {
    if (state.waypointFolderFilter && folder.id !== state.waypointFolderFilter) continue;
    for (const item of folder.items) {
      if (item.feature.properties.kind !== 'waypoint') continue;
      if (needle) {
        const haystack = `${item.feature.properties.name} ${item.feature.properties.description || ''}`.toLowerCase();
        if (!haystack.includes(needle)) continue;
      }
      rows.push({ folder, item });
    }
  }

  const centre = state.map?.getCenter?.();
  const sorted = sortWaypoints(rows, state.waypointSort, {
    centre: centre ? [centre.lng, centre.lat] : null,
    folderOrder: sortedFolders().map((folder) => folder.id),
  });
  rows.splice(0, rows.length, ...sorted);

  // Keep the folder filter in step without clobbering the current choice.
  const previous = dom.waypointFolder.value;
  dom.waypointFolder.replaceChildren(
    el('option', { value: '', text: 'Every folder' }),
    ...folderOptions(),
  );
  if (previous && folders.some((folder) => folder.id === previous)) dom.waypointFolder.value = previous;
  dom.waypointFolder.hidden = folders.length < 2;

  const total = folders.reduce((sum, folder) => sum + state.folders.counts(folder).waypoints, 0);
  dom.waypointCount.textContent = needle || state.waypointFolderFilter
    ? `${rows.length} of ${total}` : String(total);

  dom.waypointList.replaceChildren();

  if (!total) {
    dom.waypointList.append(el('p', {
      class: 'hint',
      html: 'No saved waypoints yet. Open a GPX or KML file under <b>Folders</b>, or click a point on the map and save it.',
    }));
    return;
  }
  if (!rows.length) {
    dom.waypointList.append(el('p', { class: 'hint', text: 'Nothing matches that search.' }));
    return;
  }

  /*
   * Paged, because a real GaiaGPS export is not a short list.
   *
   * One folder here holds 1,320 waypoints. Rendering that as 1,320 cards makes
   * the panel slow to open, slow to scroll and impossible to find anything in —
   * and every re-render, of which there is one per selection change, pays for
   * all of it again. Thirty at a time keeps the DOM small, and the search above
   * is the tool for reaching across pages.
   */
  const pages = Math.max(1, Math.ceil(rows.length / WAYPOINT_PAGE_SIZE));
  const page = Math.min(Math.max(0, state.waypointPage), pages - 1);
  if (page !== state.waypointPage) state.waypointPage = page;

  const from = page * WAYPOINT_PAGE_SIZE;
  const visible = rows.slice(from, from + WAYPOINT_PAGE_SIZE);

  for (const { folder, item } of visible) {
    dom.waypointList.append(waypointCard(folder, item));
  }

  if (pages > 1) dom.waypointList.append(waypointPager(page, pages, rows.length, from, visible.length));
}

/** How many waypoint cards render at once. */

/* ==========================================================================
   The table editor
   ========================================================================== */

const TABLE_PAGE_SIZE = 50;

/** The word a pin's symbol goes by, so a search and a sort can use it. */
const symbolName = (props) => getPinIcon(props.icon || DEFAULT_PIN_ICON).name;

/**
 * The word a pin's colour goes by.
 *
 * "No color" for a pin that has none, which is the answer to "show me the
 * plain ones" - and a hex for anything off the palette, so a colour with no
 * name is still searchable by what it is.
 */
const colorName = (props) => (props.color
  ? (COLOR_NAMES[shownColor(props.color)] || props.color)
  : 'No color');

/** Where a color sits in the palette; -1 for none, so the plain ones group. */
const colorOrder = (props) => (props.color
  ? FOLDER_COLORS.indexOf(shownColor(props.color))
  : -1);

/** Every saved waypoint matching the table's search and its filters, sorted. */
function waypointRows({ query = '', folder = '', symbol = '', color = '', sort = 'name', dir = 1 } = {}) {
  const needle = query.trim().toLowerCase();
  const rows = [];
  for (const held of state.folders.list()) {
    if (folder && held.id !== folder) continue;
    for (const item of held.items) {
      const props = item.feature.properties;
      if (props.kind !== 'waypoint') continue;
      if (symbol && resolvePinIconId(props.icon || DEFAULT_PIN_ICON) !== symbol) continue;
      // '__none__' is "no color at all", which is a real thing to look for
      // and cannot be spelled as a hex. A color is matched as it is drawn.
      if (color === '__none__' && props.color) continue;
      if (color && color !== '__none__' && shownColor(props.color) !== shownColor(color)) continue;
      /*
       * The search reads what the pin wears, not just what it is called.
       *
       * So "yellow" finds the yellow ones and "plain" finds the ones still on
       * the plain pin with no colour. The folder's name is deliberately not in
       * here: there is a menu for that, and folding it in made "bridge" match
       * every pin in a folder called "Covered bridges".
       */
      if (needle) {
        const hay = `${props.name} ${props.description || ''} ${symbolName(props)} ${colorName(props)}`;
        if (!hay.toLowerCase().includes(needle)) continue;
      }
      rows.push({ folder: held, item });
    }
  }

  const text = (row, pick) => String(pick(row.item.feature.properties, row.folder) || '');
  const by = {
    name: (row) => text(row, (props) => props.name),
    symbol: (row) => text(row, symbolName),
    folder: (row) => row.folder.name,
  }[sort];

  return rows.sort((a, b) => {
    // Colour sorts around the wheel rather than by the alphabet: red beside
    // orange is what somebody scanning for "the warm ones" expects, and
    // "Amber, Blue, Brown" is not an order anybody means.
    const gap = sort === 'color'
      ? colorOrder(a.item.feature.properties) - colorOrder(b.item.feature.properties)
      : by(a).localeCompare(by(b), undefined, { numeric: true, sensitivity: 'base' });
    // Name is the tiebreak everywhere, so the order is stable and readable.
    return (gap || a.item.feature.properties.name.localeCompare(
      b.item.feature.properties.name, undefined, { numeric: true })) * dir;
  });
}

/**
 * What is actually in use, counted, for the filter menus.
 *
 * Built from the collection rather than from the whole symbol set: a menu of
 * a hundred and twenty symbols, of which four are used, is a worse way to
 * find the four. The counts say how much work each choice is.
 */
function tableFacets(folder = '') {
  const symbols = new Map();
  const colors = new Map();
  for (const held of state.folders.list()) {
    if (folder && held.id !== folder) continue;
    for (const item of held.items) {
      const props = item.feature.properties;
      if (props.kind !== 'waypoint') continue;
      const icon = resolvePinIconId(props.icon || DEFAULT_PIN_ICON);
      symbols.set(icon, (symbols.get(icon) || 0) + 1);
      const key = props.color ? shownColor(props.color) : '__none__';
      colors.set(key, (colors.get(key) || 0) + 1);
    }
  }
  return { symbols, colors };
}

const rowKey = (row) => `${row.folder.id}:${row.item.id}`;
const pickedEntries = () => [...state.table.picked].map((key) => {
  const [folderId, itemId] = key.split(':');
  return { folderId, itemId };
});

function openTableEditor() {
  state.table.open = true;
  state.table.picked.clear();
  dom.tableEditor.hidden = false;
  document.body.classList.add('has-table');
  renderTableEditor();
  dom.tableEditor.querySelector('.table-search')?.focus();
}

function closeTableEditor() {
  state.table.open = false;
  state.table.picked.clear();
  dom.tableEditor.hidden = true;
  document.body.classList.remove('has-table');
  dom.openTable?.focus();
}

/**
 * A select of every symbol, grouped, with an optional leading choice.
 *
 * The same control in a row and in the bulk bar, because they do the same
 * thing to one pin and to ninety.
 */
function symbolSelect(value, { lead = '', className = 'table-symbol' } = {}) {
  return el('select', { class: className, 'aria-label': 'Symbol' }, [
    lead ? el('option', { value: '', text: lead }) : null,
    ...[...pinIconGroups()].map(([group, choices]) => el('optgroup', { label: group },
      choices.map((choice) => el('option', {
        value: choice.id, text: choice.name, selected: choice.id === value,
      })))),
  ].filter(Boolean));
}

/**
 * A select of the palette by name.
 *
 * No "No color" of its own: a pin without one is drawn in Ink, so Ink is what
 * it shows, and choosing Ink clears the color, as it does in the pin editors.
 */
function colorSelect(value, { lead = '', className = 'table-color' } = {}) {
  // A color off the palette shows as the palette color it is drawn in.
  const shown = lead ? null : pinColorFor({ color: value });
  return el('select', { class: className, 'aria-label': 'Color' }, [
    lead ? el('option', { value: '__none__', text: lead }) : null,
    ...FOLDER_COLORS.map((hex) => el('option', {
      value: hex,
      text: COLOR_NAMES[hex] || hex,
      selected: Boolean(shown) && readColor(hex) === readColor(shown),
    })),
  ].filter(Boolean));
}

/** A select of every folder, plus an optional leading choice. */
function folderSelect(value, { lead = '', className = 'table-folder' } = {}) {
  // Named by its path, because "Schools" on its own does not say which
  // "Schools" once folders can be filed inside one another.
  return el('select', { class: className, 'aria-label': 'Folder' }, [
    lead ? el('option', { value: '', text: lead }) : null,
    ...folderOptions({ selected: value }),
  ].filter(Boolean));
}

/*
 * A different page is different rows, so it starts at the top.
 *
 * The one redraw where keeping the reader's place would be wrong: page two
 * opening half way down is not where anybody meant to be.
 */
function toTableTop() {
  const scroller = dom.tableEditor?.querySelector('.table-scroll');
  if (scroller) scroller.scrollTop = 0;
}

function renderTableEditor() {
  if (!dom.tableEditor || !state.table.open) return;

  const rows = waypointRows(state.table);
  const pages = Math.max(1, Math.ceil(rows.length / TABLE_PAGE_SIZE));
  const page = Math.min(Math.max(0, state.table.page), pages - 1);
  state.table.page = page;
  const shown = rows.slice(page * TABLE_PAGE_SIZE, (page + 1) * TABLE_PAGE_SIZE);

  /*
   * Ticks are dropped when the pin behind them goes.
   *
   * Otherwise deleting forty pins leaves forty keys in the set, the bulk bar
   * goes on claiming they are selected, and the next action addresses items
   * that are not there.
   */
  const live = new Set(rows.map(rowKey));
  for (const key of state.table.picked) if (!live.has(key)) state.table.picked.delete(key);

  const picked = state.table.picked;
  const allShown = shown.length > 0 && shown.every((row) => picked.has(rowKey(row)));

  const search = el('input', {
    type: 'search', class: 'table-search', value: state.table.query,
    // It matches the symbol and the colour too, and the placeholder says so
    // rather than leaving somebody to discover that "yellow" works.
    placeholder: 'Search name, note, symbol or color…', 'aria-label': 'Search waypoints',
    oninput: (event) => {
      state.table.query = event.target.value;
      state.table.page = 0;
      renderTableEditor();
    },
  });

  /*
   * The filters, built from what the collection actually holds.
   *
   * "Plain pin (12)" and "No color (43)" appear because twelve and forty-three
   * of them exist, and answer the question this was asked for: find the ones
   * that were never given a symbol or a colour.
   */
  const facets = tableFacets(state.table.folder);
  const byCount = (a, b) => b[1] - a[1];

  const symbolFilter = el('select', { class: 'table-filter-symbol', 'aria-label': 'Filter by symbol' }, [
    el('option', { value: '', text: `Every symbol (${facets.symbols.size})` }),
    ...[...facets.symbols].sort(byCount).map(([id, count]) => el('option', {
      value: id, text: `${getPinIcon(id).name} (${count})`, selected: id === state.table.symbol,
    })),
  ]);
  symbolFilter.addEventListener('change', (event) => {
    state.table.symbol = event.target.value;
    state.table.page = 0;
    renderTableEditor();
  });

  const colorFilter = el('select', { class: 'table-filter-color', 'aria-label': 'Filter by color' }, [
    el('option', { value: '', text: `Every color (${facets.colors.size})` }),
    ...[...facets.colors].sort(byCount).map(([key, count]) => el('option', {
      value: key,
      text: `${key === '__none__' ? 'No color' : (COLOR_NAMES[key] || key)} (${count})`,
      selected: key === '__none__'
        ? state.table.color === '__none__'
        : Boolean(state.table.color) && state.table.color !== '__none__'
          && key === shownColor(state.table.color),
    })),
  ]);
  colorFilter.addEventListener('change', (event) => {
    state.table.color = event.target.value;
    state.table.page = 0;
    renderTableEditor();
  });

  const folderFilter = folderSelect(state.table.folder, { lead: 'Every folder', className: 'table-filter' });
  folderFilter.addEventListener('change', (event) => {
    state.table.folder = event.target.value;
    // The symbol and colour menus are built from one folder's contents, so a
    // choice made against another folder's list may name nothing here.
    state.table.symbol = '';
    state.table.color = '';
    state.table.page = 0;
    renderTableEditor();
  });

  const filtered = state.table.query || state.table.folder || state.table.symbol || state.table.color;
  const head = el('div', { class: 'table-head' }, [
    el('div', { class: 'table-title' }, [
      el('h2', { text: 'Edit waypoints' }),
      el('span', { class: 'count', text: `${rows.length} of ${state.folders.totals().waypoints}` }),
      filtered ? el('button', {
        class: 'button button-ghost button-small', type: 'button', text: 'Clear filters',
        onclick: () => {
          Object.assign(state.table, { query: '', folder: '', symbol: '', color: '', page: 0 });
          renderTableEditor();
        },
      }) : null,
    ].filter(Boolean)),
    el('div', { class: 'table-tools' }, [
      search,
      folderFilter,
      symbolFilter,
      colorFilter,
      el('button', {
        class: 'button button-secondary button-small', type: 'button', text: 'Done',
        onclick: closeTableEditor,
      }),
    ]),
  ]);

  /*
   * The bulk bar, only once something is ticked.
   *
   * Every control here is "set this on all of them", so each is a select that
   * starts on a label rather than on a value: a menu already showing "Red"
   * would be claiming ninety pins are red.
   */
  const bulk = el('div', { class: 'table-bulk' });

  /*
   * The bulk bar's contents, as a function it can be given again.
   *
   * Ticking a row changes three things: that row's highlight, what this bar
   * says, and whether the header's tick is full. It used to redraw the entire
   * table for it - 50 rows, each carrying a symbol menu holding all 116 pin
   * icons, which measured 6,812 <option> elements and 8,372 nodes rebuilt for
   * one checkbox, and threw the scroll position back to the top on the way.
   */
  const fillBulk = () => {
    bulk.replaceChildren();
    bulk.classList.toggle('is-idle', !picked.size);
    if (!picked.size) {
      bulk.append(el('span', { class: 'table-bulk-count', text: 'Check rows to edit them together' }));
      return;
    }
    const entries = () => pickedEntries();
    const symbol = symbolSelect('', { lead: `Set symbol…`, className: 'table-bulk-symbol' });
    symbol.addEventListener('change', () => {
      if (!symbol.value) return;
      const n = state.folders.styleMany(entries(), { icon: symbol.value });
      symbol.value = '';
      toast(`${n} pin${n === 1 ? '' : 's'} took that symbol.`, { tone: n ? 'ok' : 'info' });
    });

    const colour = colorSelect('', { lead: 'Set color…', className: 'table-bulk-color' });
    colour.addEventListener('change', () => {
      if (colour.value === '__none__') return;
      const n = state.folders.styleMany(entries(), { color: storedPinColor(colour.value || null) });
      colour.value = '__none__';
      toast(`${n} pin${n === 1 ? '' : 's'} took that color.`, { tone: n ? 'ok' : 'info' });
    });

    const move = folderSelect('', { lead: 'Move to…', className: 'table-bulk-folder' });
    move.addEventListener('change', () => {
      if (!move.value) return;
      const target = state.folders.get(move.value);
      const n = state.folders.moveItems(entries(), move.value);
      move.value = '';
      state.table.picked.clear();
      toast(`${n} pin${n === 1 ? '' : 's'} moved to ${target?.name || 'the folder'}.`, { tone: n ? 'ok' : 'info' });
    });

    bulk.append(
      el('span', { class: 'table-bulk-count', text: `${picked.size} selected` }),
      symbol, colour, move,
      el('button', {
        class: 'button button-ghost button-small is-danger', type: 'button', text: 'Delete',
        onclick: () => {
          const count = picked.size;
          if (!window.confirm(`Delete ${count} waypoint${count === 1 ? '' : 's'}? This cannot be undone.`)) return;
          const removed = pinsNamed(entries());
          const gone = state.folders.removeItems(entries());
          forgetUploadedPhotos(removed);
          state.table.picked.clear();
          toast(`${gone} waypoint${gone === 1 ? '' : 's'} deleted.`, { tone: 'ok' });
        },
      }),
      el('button', {
        class: 'button button-ghost button-small', type: 'button', text: 'Clear',
        onclick: () => { state.table.picked.clear(); syncPicked(); },
      }),
    );
  };
  fillBulk();

  const body = el('tbody');
  for (const row of shown) {
    const props = row.item.feature.properties;
    const key = rowKey(row);

    const tick = el('input', {
      type: 'checkbox', checked: picked.has(key),
      'aria-label': `Select ${props.name}`,
      onchange: (event) => {
        if (event.target.checked) picked.add(key); else picked.delete(key);
        syncPicked();
      },
    });

    const symbol = symbolSelect(resolvePinIconId(props.icon || DEFAULT_PIN_ICON));
    symbol.addEventListener('change', () => {
      state.folders.styleItems(row.folder.id, { icon: symbol.value }, [row.item.id]);
    });

    const colour = colorSelect(props.color || '');
    colour.addEventListener('change', () => {
      state.folders.styleItems(row.folder.id, { color: storedPinColor(colour.value || null) }, [row.item.id]);
    });

    const where = folderSelect(row.folder.id);
    where.addEventListener('change', () => {
      state.folders.moveItem(row.item.id, row.folder.id, where.value);
    });

    body.append(el('tr', { class: picked.has(key) ? 'is-picked' : '', dataset: { key } }, [
      el('td', { class: 'table-tick' }, [tick]),
      // The pin as it is actually drawn: white disc, coloured ring, symbol
      // inside. A word in the colour column says which colour; this says what
      // the thing looks like on the map, which is the question being answered.
      el('td', { class: 'table-mark' }, [el('span', {
        class: 'table-pin', style: `--pin:${pinColorFor(props)}`,
        html: pinIconSVG(props.icon || DEFAULT_PIN_ICON, { size: 15, stroke: 1.9 }),
      })]),
      el('td', {}, [el('input', {
        type: 'text', class: 'table-name', value: props.name || '',
        'aria-label': 'Name', dataset: { field: 'name' },
        onchange: (event) => state.folders.renameItem(row.folder.id, row.item.id, event.target.value),
      })]),
      el('td', {}, [symbol]),
      el('td', {}, [colour]),
      el('td', {}, [where]),
      el('td', {}, [el('input', {
        type: 'text', class: 'table-note', value: props.description || '',
        placeholder: 'Note', 'aria-label': 'Note', dataset: { field: 'note' },
        onchange: (event) => state.folders.describeItem(row.folder.id, row.item.id, event.target.value),
      })]),
      el('td', {}, [el('input', {
        type: 'url', class: 'table-link', value: props.link || '',
        placeholder: 'https://…', 'aria-label': 'Link', dataset: { field: 'link' },
        inputmode: 'url', autocapitalize: 'off', spellcheck: 'false',
        onchange: (event) => state.folders.linkItem(row.folder.id, row.item.id, {
          url: event.target.value, label: props.linkLabel || '',
        }),
      })]),
    ]));
  }

  const all = el('input', {
    type: 'checkbox', checked: allShown, 'aria-label': 'Select every row on this page',
    onchange: (event) => {
      for (const row of shown) {
        if (event.target.checked) picked.add(rowKey(row)); else picked.delete(rowKey(row));
      }
      syncPicked();
    },
  });

  /**
   * Everything a change of selection touches, and nothing it does not.
   *
   * The rows already exist and their menus are already built; what a tick
   * changes is a class on one row, the bar at the top, and whether the
   * header's tick is full. Doing that in place is the difference between
   * reading a checkbox and rebuilding eight thousand nodes, and it is why
   * ticking no longer throws the reader back to the top of the list.
   */
  function syncPicked() {
    fillBulk();
    for (const tr of body.querySelectorAll('tr')) {
      tr.classList.toggle('is-picked', picked.has(tr.dataset.key));
      const tick = tr.querySelector('.table-tick input');
      if (tick) tick.checked = picked.has(tr.dataset.key);
    }
    all.checked = shown.length > 0 && shown.every((row) => picked.has(rowKey(row)));
  }

  /*
   * A sortable heading, which is a button rather than a clickable cell so it
   * can be reached and pressed from a keyboard.
   */
  const sortable = (key, label) => {
    const on = state.table.sort === key;
    return el('th', { 'aria-sort': on ? (state.table.dir > 0 ? 'ascending' : 'descending') : 'none' }, [
      el('button', {
        class: `table-sort${on ? ' is-on' : ''}`, type: 'button',
        title: `Sort by ${label.toLowerCase()}`,
        html: `${label}<span aria-hidden="true">${on ? (state.table.dir > 0 ? ' \u2191' : ' \u2193') : ''}</span>`,
        onclick: () => {
          // The same heading again reverses it; a different one starts over
          // ascending, because that is what somebody means by "sort by folder".
          if (state.table.sort === key) state.table.dir = -state.table.dir;
          else { state.table.sort = key; state.table.dir = 1; }
          state.table.page = 0;
          renderTableEditor();
        },
      }),
    ]);
  };

  const table = el('table', { class: 'table-grid' }, [
    el('thead', {}, [el('tr', {}, [
      el('th', { class: 'table-tick' }, [all]),
      el('th', { class: 'table-mark' }, [el('span', { class: 'visually-hidden', text: 'Pin' })]),
      sortable('name', 'Name'),
      sortable('symbol', 'Symbol'),
      sortable('color', 'Color'),
      sortable('folder', 'Folder'),
      el('th', { text: 'Note' }),
      el('th', { text: 'Link' }),
    ])]),
    body,
  ]);

  const scroller = el('div', { class: 'table-scroll' }, [
    rows.length ? table : el('p', { class: 'hint', text: 'Nothing matches that search.' }),
  ]);

  const foot = el('div', { class: 'table-foot' }, [
    el('button', {
      class: 'button button-ghost button-small', type: 'button', text: 'Previous',
      disabled: page === 0,
      onclick: () => { state.table.page -= 1; renderTableEditor(); toTableTop(); },
    }),
    el('span', { class: 'count', text: `Page ${page + 1} of ${pages}` }),
    el('button', {
      class: 'button button-ghost button-small', type: 'button', text: 'Next',
      disabled: page >= pages - 1,
      onclick: () => { state.table.page += 1; renderTableEditor(); toTableTop(); },
    }),
  ]);

  /*
   * What was focused before the redraw is focused after it, caret and all.
   *
   * Every edit and every keystroke in the search redraws the whole table, and
   * a redraw that drops the caret makes the search unusable - one letter, then
   * focus gone. The control is found again by where it is rather than by node,
   * since the node it was has been replaced.
   */
  const active = document.activeElement;
  const restore = (() => {
    if (!active || !dom.tableEditor.contains(active)) return null;
    const key = active.closest('tr')?.dataset.key;
    const where = key && active.dataset.field
      ? `tr[data-key="${key}"] [data-field="${active.dataset.field}"]`
      : (active.classList.contains('table-search') ? '.table-search' : null);
    if (!where) return null;
    // Only text inputs have a caret to keep; asking a select for one throws.
    const caret = active.type === 'text' || active.type === 'search' || active.type === 'url';
    return { where, start: caret ? active.selectionStart : null, end: caret ? active.selectionEnd : null };
  })();

  /*
   * And where the list had been scrolled to.
   *
   * The scroller is a new element every time, so it starts at the top - which
   * is why renaming a pin, or editing its note, sent somebody who was forty
   * rows down back to row one. Read before the swap, written after it, for the
   * same reason the caret is.
   */
  const wasAt = dom.tableEditor.querySelector('.table-scroll')?.scrollTop || 0;

  dom.tableEditor.replaceChildren(head, bulk, scroller, foot);
  if (wasAt) scroller.scrollTop = wasAt;

  if (restore) {
    const back = dom.tableEditor.querySelector(restore.where);
    if (back) {
      back.focus();
      if (restore.start !== null) {
        try { back.setSelectionRange(restore.start, restore.end); } catch { /* not a text field */ }
      }
    }
  }
}

const WAYPOINT_PAGE_SIZE = 30;

/*
 * The order the Waypoints tab was last left in, on this device.
 *
 * A convenience and nothing more, so it lives in this browser and a private
 * window or cleared storage simply starts at A to Z.
 */
const WAYPOINT_SORT_KEY = 'halfstop-waypoint-sort';

function readWaypointSort() {
  try {
    return readSort(localStorage.getItem(WAYPOINT_SORT_KEY));
  } catch {
    return 'name';
  }
}

function keepWaypointSort(value) {
  try {
    localStorage.setItem(WAYPOINT_SORT_KEY, value);
  } catch {
    // Not kept: the list is still sorted, just not remembered.
  }
}
/** How much of a field note fits on a card before it stops being a glance. */
const NOTE_PREVIEW = 200;

/** How many folder rows appear before "show more", and how many each click adds. */
const FOLDER_REVEAL_STEP = 40;

/**
 * One waypoint, as a card.
 *
 * The symbol goes beside the name as a mark rather than being spelled out in a
 * column of text — "Waterfall" written next to a waterfall icon is the icon
 * said twice — and the description gets its own line, since on an imported pin
 * that note is usually the only thing distinguishing it from the forty others
 * on the same creek.
 */
function waypointCard(folder, item) {
  const props = item.feature.properties;
  const selected = state.selectedPin?.itemId === item.id;
  const blurb = String(props.description || '').trim();

  const open = () => { focusFolderItem(item, folder.id); selectPin(folder.id, item.id); };

  return el('div', {
    class: `waypoint-card${selected ? ' is-selected' : ''}`,
    role: 'button', tabindex: '0',
    onclick: open,
    onkeydown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } },
  }, [
    el('span', {
      class: 'waypoint-mark', style: `--pin:${pinColorFor(props)}`,
      title: props.symbol || '',
      html: pinIconSVG(props.icon || DEFAULT_PIN_ICON, { size: 14, stroke: 2 }),
    }),
    el('div', { class: 'waypoint-body' }, [
      el('div', { class: 'waypoint-head' }, [
        el('span', { class: 'waypoint-name', text: props.name, title: props.name }),
      ]),
      blurb ? el('p', { class: 'waypoint-blurb', text: blurb }) : null,
      // The newest field note, trimmed. "Gate locked" is the thing you want off
      // the card rather than two taps into the panel, and it is what makes the
      // list worth scanning rather than only worth searching.
      noteLine(props),
      el('div', { class: 'waypoint-foot' }, [
        el('span', { class: 'waypoint-folder', text: folder.name }),
        props.symbol ? el('span', { class: 'waypoint-symbol', text: props.symbol }) : null,
      ]),
    ]),
    el('button', {
      class: 'icon-button waypoint-edit', type: 'button',
      title: `Edit ${props.name}`, 'aria-label': `Edit ${props.name}`,
      html: icons.pencil,
      onclick: (event) => {
        // The card behind this button opens the pin; the button opens it ready
        // to edit, on the map, where the pin you are changing is visible.
        event.stopPropagation();
        focusFolderItem(item, folder.id, { edit: true });
      },
    }),
  ]);
}

/** The newest field note as one trimmed line, or nothing if there is none. */
function noteLine(props) {
  const latest = latestNote(props);
  if (!latest?.text) return null;

  const text = String(latest.text);
  return el('p', { class: 'waypoint-note' }, [
    el('span', { class: 'waypoint-note-mark', html: icons.note }),
    el('span', {
      text: text.length > NOTE_PREVIEW ? `${text.slice(0, NOTE_PREVIEW).trimEnd()}…` : text,
    }),
  ]);
}

/** Page controls, stating what you are looking at rather than only its number. */
function waypointPager(page, pages, total, from, shown) {
  const go = (next) => {
    state.waypointPage = Math.min(Math.max(0, next), pages - 1);
    renderWaypointsTab();
    dom.waypointList.scrollTop = 0;
  };

  return el('div', { class: 'waypoint-pager' }, [
    el('button', {
      class: 'button button-ghost button-small', type: 'button', text: 'Previous',
      disabled: page === 0 || undefined,
      onclick: () => go(page - 1),
    }),
    el('span', {
      class: 'waypoint-pager-note',
      text: `${from + 1}–${from + shown} of ${total}`,
    }),
    el('button', {
      class: 'button button-ghost button-small', type: 'button', text: 'Next',
      disabled: page >= pages - 1 || undefined,
      onclick: () => go(page + 1),
    }),
  ]);
}

/* ---------------- account ---------------- */

/**
 * The two things about an account a person can change for themselves.
 *
 * The draft lives in state rather than in the inputs, because the account
 * emits 'change' whenever a background sync lands and renderAccount rebuilds
 * everything - which would otherwise wipe a half-typed address mid-word.
 */
/**
 * The sign-in panel, drawn by the shared module and re-rendered on demand.
 *
 * Kept as a function of this name because eight call sites already say it, and
 * because "re-draw the account" is the thing those call sites mean - not "call
 * into a panel object", which is an implementation detail of where the code
 * now lives.
 */
function renderAccount() {
  accountPanel?.render();
  renderStorageNote();
}

/**
 * Where folders are kept, said only when it is news.
 *
 * It said "saved in this browser only" to everybody, including someone signed
 * in whose folders were syncing to their phone as they read it. Signed in,
 * the map syncs on its own and the account menu reports how that is going, so
 * there is nothing to add here. Signed out, the folders really are on this
 * device alone, and that is worth knowing before clearing a browser.
 */
function renderStorageNote() {
  const note = document.getElementById('folder-storage-note');
  if (!note) return;
  if (!state.folders?.storage) {
    note.hidden = false;
    note.textContent = 'This browser is not allowing site storage, so folders will be lost when you '
      + 'close the tab. Export anything you want to keep as GPX.';
    return;
  }
  note.hidden = Boolean(state.account?.user);
  note.textContent = 'Folders are kept on this device until you sign in. Signed in, they sync to your '
    + 'other devices. To keep a copy anywhere else, export a folder as GPX.';
}

/* ---------------- pin styling ---------------- */

const selectionKey = (folderId, itemId) => `${folderId}:${itemId}`;

function selectedIn(folderId) {
  const prefix = `${folderId}:`;
  return [...state.selection].filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length));
}

function clearSelection(folderId = null) {
  if (!folderId) { state.selection.clear(); return; }
  for (const id of selectedIn(folderId)) state.selection.delete(selectionKey(folderId, id));
}

/**
 * Inline editor for a pin's colour and icon.
 *
 * One component serves both the single-pin and bulk cases: `itemIds` of null
 * means the whole folder, an array means just those pins. Bulk edits are the
 * common case after an import, where fifty points arrive looking identical.
 */
function openStyleEditor(folder, itemIds, anchor) {
  dom.folderList.querySelectorAll('.style-editor').forEach((node) => node.remove());
  // Saving anything calls emit(), which rebuilds the whole folder list and
  // would take this editor with it. Remember what is open so the rebuild can
  // put it back — otherwise adding a photo or renaming a pin closes the editor
  // out from under you.
  state.openEditor = { folderId: folder.id, itemIds };

  const single = Array.isArray(itemIds) && itemIds.length === 1;
  const target = single ? folder.items.find((item) => item.id === itemIds[0]) : null;
  const count = itemIds === null ? folder.items.length : itemIds.length;
  if (!count && itemIds === null) {
    /*
     * An empty folder still has a name to change and a right to be deleted.
     *
     * The editor refused to open for a folder with nothing in it - which was
     * right for the styling half, and left a folder made by mistake with no
     * way out but filling it first.
     */
    const editor = el('div', { class: 'style-editor' }, [
      folderNameRow(folder), folderActionsRow(folder),
      state.account?.user && !isShared(folder) ? folderShareRow(folder) : null,
    ]);
    anchor.after(editor);
    editor.querySelector('input')?.focus();
    return;
  }
  if (!count) {
    toast('Nothing to style — that folder is empty.', { tone: 'error' });
    return;
  }

  // As drawn: a color from before the palette changed is chosen as its palette
  // color, and a pin with none of its own as Ink, which is what it is drawn in.
  // Styling several, the color they all share is the one chosen, and none is
  // when they differ.
  const styled = itemIds === null ? folder.items : folder.items.filter((item) => itemIds.includes(item.id));
  const drawnIn = new Set(styled.map((item) => readColor(pinColorFor(item.feature?.properties))));
  let chosenColor = single
    ? pinColorFor(target?.feature.properties)
    : (drawnIn.size === 1 ? pinColorFor(styled[0].feature?.properties) : null);
  let chosenIcon = single && target?.feature.properties.icon ? resolvePinIconId(target.feature.properties.icon) : null;
  // Only fields the user actually touches are applied. Without this, opening
  // the bulk editor to change an icon would also wipe every pin's colour back
  // to the folder default, which is not what "change the icon" means.
  let colorTouched = false;
  let iconTouched = false;

  const editor = el('div', { class: 'style-editor' });

  const heading = single
    ? `Style “${target.feature.properties.name}”`
    : `Style ${count} pin${count === 1 ? '' : 's'} in “${folder.name}”`;
  editor.append(el('h3', { class: 'style-editor-title', text: heading }));

  if (single) {
    editor.append(el('input', {
      type: 'text', class: 'style-name', value: target.feature.properties.name,
      'aria-label': 'Pin name', placeholder: 'Pin name',
      onchange: (event) => state.folders.renameItem(folder.id, target.id, event.target.value),
    }));
    editor.append(el('textarea', {
      class: 'style-desc', rows: '3', 'aria-label': 'Pin description',
      placeholder: 'Notes — road surface, access, what you found here…',
      text: target.feature.properties.description || '',
      onchange: (event) => state.folders.describeItem(folder.id, target.id, event.target.value),
    }));

    /*
     * Where this place is written up.
     *
     * Two fields, because a bare URL on a card is a poor thing to read and an
     * awful thing to tap: the address, and what to call it. The wording is
     * left blank by default rather than pre-filled, so a pin that never had
     * one follows the app's word - which is what most pins want, and what a
     * batch adopted out of old notes gets.
     */
    const linkUrl = el('input', {
      type: 'url', class: 'style-name', value: target.feature.properties.link || '',
      'aria-label': 'Link', placeholder: 'https://… a page about this place',
      inputmode: 'url', autocapitalize: 'off', spellcheck: 'false',
    });
    const linkLabel = el('input', {
      type: 'text', class: 'style-name', value: target.feature.properties.linkLabel || '',
      'aria-label': 'Link wording', placeholder: `Link wording (${DEFAULT_LINK_LABEL})`,
    });
    const saveLink = () => state.folders.linkItem(folder.id, target.id, {
      url: linkUrl.value, label: linkLabel.value,
    });
    linkUrl.addEventListener('change', saveLink);
    linkLabel.addEventListener('change', saveLink);
    editor.append(linkUrl, linkLabel);
  }

  if (single) editor.append(photoSection(folder, target));

  /* colour */
  editor.append(el('div', { class: 'style-label', text: 'Color' }));
  const colorRow = el('div', { class: 'swatch-row' });
  /*
   * Compared as colours, not as strings.
   *
   * GaiaGPS writes its hex in capitals and the palette is written in lower
   * case, so "#784D3E" and "#784d3e" are the same brown and used not to look
   * it: an imported pin opened with nothing selected, as though it had no
   * colour at all.
   */
  const paintSwatches = () => {
    const chosen = readColor(chosenColor);
    colorRow.querySelectorAll('.swatch').forEach((node) => {
      const value = node.dataset.color;
      node.classList.toggle('is-chosen', value ? readColor(value) === chosen : chosen === null);
    });
  };
  /*
   * The palette alone, in the same order as the map's pin editor.
   *
   * There used to be a "no color" swatch in front, painted in the folder's
   * color - but a pin with no color of its own is drawn in Ink, not in its
   * folder's color, so it showed a color the pin did not have and pushed every
   * other swatch one along. Ink is that swatch now: choosing it clears the
   * pin's own color. A pin wearing a color from outside the palette - one
   * saved before it changed, or brought in from another app - is drawn in the
   * palette color nearest its own, so that is the swatch already chosen.
   */
  for (const color of FOLDER_COLORS) {
    colorRow.append(el('button', {
      class: 'swatch', type: 'button', dataset: { color },
      title: COLOR_NAMES[color] || color, 'aria-label': COLOR_NAMES[color] || `Color ${color}`, style: `--swatch:${color}`,
      onclick: () => { chosenColor = color; colorTouched = true; paintSwatches(); },
    }));
  }
  editor.append(colorRow);
  paintSwatches();

  /* icon */
  editor.append(el('div', { class: 'style-label', text: 'Icon' }));
  /*
   * A search, because there are now more symbols than a grid can be scanned
   * for. It matches the word a person would type rather than the name we gave
   * the picture: "building" brings back the house, the church and the mill,
   * and "rail" does not bring back every ski trail.
   */
  const iconSearch = el('input', {
    class: 'icon-search', type: 'search', 'aria-label': 'Search symbols',
    placeholder: 'Search symbols \u2014 building, water, rail\u2026',
    oninput: () => paintList(),
  });
  const iconWrap = el('div', { class: 'icon-picker' });
  const paintIcons = () => {
    iconWrap.querySelectorAll('.icon-choice').forEach((node) => {
      node.classList.toggle('is-chosen', node.dataset.icon === (chosenIcon || ''));
    });
  };
  const inherit = el('button', {
    class: 'icon-choice is-inherit', type: 'button', dataset: { icon: '' },
    title: 'Clear the override and use the plain pin',
    'aria-label': 'Use the default pin icon',
    html: pinIconSVG(DEFAULT_PIN_ICON, { size: 17 }),
    onclick: () => { chosenIcon = null; iconTouched = true; paintIcons(); },
  });
  const iconChoice = (icon) => el('button', {
    class: 'icon-choice', type: 'button', dataset: { icon: icon.id },
    title: icon.name, 'aria-label': icon.name,
    html: pinIconSVG(icon.id, { size: 17 }),
    onclick: () => { chosenIcon = icon.id; iconTouched = true; paintIcons(); },
  });
  const paintList = () => {
    const query = iconSearch.value.trim();
    iconWrap.replaceChildren(inherit);

    if (query) {
      const found = searchPinIcons(query);
      iconWrap.append(el('div', {
        class: 'icon-group-label',
        text: found.length ? `${found.length} match${found.length === 1 ? '' : 'es'}` : 'Nothing matches that',
      }));
      if (found.length) iconWrap.append(el('div', { class: 'icon-grid' }, found.map(iconChoice)));
    } else {
      for (const [group, icons] of pinIconGroups()) {
        iconWrap.append(
          el('div', { class: 'icon-group-label', text: group }),
          el('div', { class: 'icon-grid' }, icons.map(iconChoice)),
        );
      }
    }
    paintIcons();
  };
  editor.append(iconSearch, iconWrap);
  paintList();

  const actions = el('div', { class: 'picker-row' }, [
    el('button', {
      class: 'button button-primary button-small button-with-icon', type: 'button',
      html: `${icons.check}<span>Apply</span>`,
      onclick: () => {
        const patch = {};
        if (colorTouched || single) patch.color = storedPinColor(chosenColor);
        if (iconTouched || single) patch.icon = chosenIcon;
        if (!Object.keys(patch).length) {
          state.openEditor = null;
          editor.remove();
          toast('Pick a color or an icon first.', { tone: 'info' });
          return;
        }
        const changed = state.folders.styleItems(folder.id, patch, itemIds);
        state.openEditor = null;
        editor.remove();
        clearSelection(folder.id);
        renderFoldersTab();
        toast(changed
          ? `Styled ${changed} pin${changed === 1 ? '' : 's'}.`
          : 'Those pins already had that style.', { tone: changed ? 'ok' : 'info' });
      },
    }),
    el('button', {
      class: 'button button-ghost button-small button-with-icon', type: 'button',
      html: `${icons.close}<span>Cancel</span>`,
      onclick: () => { state.openEditor = null; editor.remove(); },
    }),
  ]);
  editor.append(actions);

  /*
   * The folder's own actions, as words.
   *
   * Only when the editor is for the whole folder — styling one pin is not the
   * place to offer to delete the folder it is in. Delete sits apart from the
   * others and asks first, because it is the one that cannot be undone.
   */
  if (itemIds === null) {
    editor.append(folderNameRow(folder), folderActionsRow(folder));
    const sharing = state.account?.user && !isShared(folder) ? folderShareRow(folder) : null;
    if (sharing) editor.append(sharing);
  }

  anchor.after(editor);
  editor.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/**
 * The folder's name, as a field. It was an input in the folder's own row,
 * where it could show one line and clipped most names; here it has the width.
 */
function folderNameRow(folder) {
  /*
   * Where the folder sits, as a menu of the places it could go.
   *
   * Only the folders it may legally go under are offered: not itself, not
   * anything filed under it - which would cut the branch loose - and nothing
   * that would push it past the depth limit. Refusing at the menu rather than
   * at the click means there is never a choice that does nothing.
   */
  const nest = el('select', { class: 'folder-parent', 'aria-label': 'File this folder under' }, [
    el('option', { value: '', text: 'Top level', selected: !folder.parentId }),
    ...folderOptions({
      selected: folder.parentId,
      unavailable: (entry) => !state.folders.canNestUnder(folder.id, entry.id),
    }),
  ]);
  nest.addEventListener('change', () => {
    if (!state.folders.setParent(folder.id, nest.value || null)) renderFoldersTab();
  });

  return el('div', { class: 'editor-folder-name' }, [
    el('div', { class: 'picker-row' }, [
      el('span', { class: 'style-label', text: 'Name' }),
      /*
       * Readable, and not editable, for the reserved folder.
       *
       * The store refuses the rename either way; a live field that silently
       * puts the old name back would be the worse way to say so.
       */
      el('input', {
        class: 'folder-rename', type: 'text', value: folder.name, 'aria-label': 'Folder name', maxlength: 80,
        readonly: isUnfiled(folder) || undefined,
        title: isUnfiled(folder) ? `${UNFILED_NAME} is where saved pins land, so it keeps its name.` : '',
        onchange: (event) => state.folders.rename(folder.id, event.target.value),
        onkeydown: (event) => { if (event.key === 'Enter') event.target.blur(); },
      }),
    ]),
    el('div', { class: 'picker-row' }, [
      el('span', { class: 'style-label', text: 'Inside' }),
      nest,
    ]),
  ]);
}

/**
 * The folder's own actions, as words.
 *
 * Only when the editor is for the whole folder - styling one pin is not the
 * place to offer to delete the folder it is in. Delete sits apart from the
 * others and asks first, because it is the one that cannot be undone.
 */
/**
 * Invite somebody to look at this folder.
 *
 * An address rather than a link, because a link is forwardable and this is
 * somebody's collection of places. What goes out names the folder, says what
 * Halfstop is and says a free account is needed - the person receiving it has
 * had no relationship with any of this until now.
 *
 * `emailed` is reported apart from `ok`: until a mail provider is configured
 * the invitation is recorded and nothing is delivered, and telling somebody
 * their friend has been emailed when nothing was sent is the one outcome worth
 * writing extra code to avoid.
 */
function folderShareRow(folder) {
  /*
   * Inviting somebody is Premium - invite-to-folder refuses without it, and
   * the co-editing policy asks for the owner's plan. Said here instead of
   * offering a field that can only be refused.
   */
  if (!allowed('folderSharing')) {
    return el('div', { class: 'editor-share' }, [
      el('p', {
        class: 'hint', style: 'margin:6px 0 0',
        text: 'Inviting somebody to a folder is part of Premium. The person you invite only needs a free account.',
      }),
    ]);
  }

  const row = el('div', { class: 'editor-share' });
  const status = el('p', { class: 'hint', style: 'margin:6px 0 0', text: '' });

  const field = el('input', {
    class: 'share-email', type: 'email', placeholder: 'their@email.address', autocomplete: 'off',
    'aria-label': `Invite somebody to ${folder.name}`,
  });

  /*
   * Two words, because there are two things people mean.
   *
   * Defaulted to viewing: handing somebody the ability to change a collection
   * of places should be a thing you chose, not a thing you failed to notice.
   */
  const role = el('select', {
    class: 'share-role', 'aria-label': `What ${folder.name} is shared for`,
  }, [
    el('option', { value: 'viewer', text: 'to view' }),
    el('option', { value: 'editor', text: 'to edit together' }),
  ]);
  const send = el('button', {
    class: 'button button-secondary button-small button-with-icon share-send', type: 'button',
    html: `${icons.userPlus}<span>Invite</span>`,
    onclick: async () => {
      const email = field.value.trim();
      if (!looksLikeEmail(email)) { status.textContent = 'That does not look like an email address.'; return; }
      send.disabled = true;
      status.textContent = 'Sending…';
      const result = await state.account.invite(folder.id, email, folder.name, role.value);
      send.disabled = false;
      if (!result.ok) { status.textContent = result.reason; return; }
      field.value = '';
      status.textContent = result.emailed
        ? `Invited ${email}. They will need a free account on this address to ${
          role.value === 'editor' ? 'work on it' : 'see it'}.`
        : `Recorded for ${email}, but no email was sent — ${result.reason} Tell them yourself and `
          + 'it will be waiting when they sign in.';
      paint();
    },
  });

  const paint = async () => {
    const shares = await state.account.sharesFor(folder.id);
    const live = shares.filter((share) => !share.revoked);
    list.replaceChildren(
      el('p', { class: 'hint', style: 'margin:8px 0 4px', text: describeShares(shares) }),
      ...live.map((share) => el('div', { class: 'share-row' }, [
        el('span', { text: share.invited_email }),
        el('span', { class: 'share-role-tag', text: describeRole(share.role) }),
        el('button', {
          class: 'button button-ghost button-small', type: 'button', text: 'Withdraw',
          onclick: async () => {
            const result = await state.account.revokeShare(folder.id, share.invited_email);
            if (!result.ok) { status.textContent = result.reason; return; }
            status.textContent = `${share.invited_email} can no longer see it.`;
            paint();
          },
        }),
      ])),
    );
  };
  const list = el('div', { class: 'share-list' });

  row.append(
    el('div', { class: 'settings-label', text: 'Share with someone' }),
    /*
     * One thing to a line: the address, what it is for, then the button.
     *
     * Side by side, three controls in a 320px panel left the address about
     * twelve characters wide - you could not see what you had typed - and
     * put Invite at the end of a line it did not fit on.
     */
    el('div', { class: 'share-form' }, [field, role, send]),
    list,
    status,
  );
  paint();
  return row;
}

function folderActionsRow(folder) {
  return el('div', { class: 'picker-row editor-folder-actions' }, [
      // Icon plus label. Three text-only buttons could not fit the panel and
      // ran off its right edge; a mark each lets the words be short enough to
      // sit inside it.
      el('button', {
        class: 'button button-ghost button-small', type: 'button',
        title: `Zoom the map to ${folder.name}`,
        html: `${icons.crosshair}<span>Zoom</span>`,
        onclick: () => {
          const bounds = geojsonBounds(state.folders.folderGeoJSON(folder.id));
          if (boundsAreValid(bounds)) fitTo(bounds);
          else toast('That folder has nothing in it yet.', { tone: 'error' });
        },
      }),
      el('button', {
        class: 'button button-ghost button-small', type: 'button',
        title: `Export ${folder.name} as a GPX file`,
        html: `${icons.download}<span>Export</span>`,
        onclick: () => exportFolder(folder),
      }),
      el('button', {
        class: 'button button-ghost button-small', type: 'button',
        title: `Send somebody a copy of ${folder.name}, as a link or a file`,
        html: `${icons.share}<span>Share</span>`,
        onclick: (event) => toggleSendPanel(folder, event.currentTarget.closest('.editor-folder-actions')),
      }),
      // No delete for the reserved folder: the store refuses it, and the next
      // saved pin would make it again anyway. Emptying it means moving the
      // pins somewhere, which is what somebody wanting this actually wants.
      isUnfiled(folder) ? null : el('button', {
        class: 'button button-ghost button-small is-danger', type: 'button',
        title: `Delete ${folder.name}`,
        html: `${icons.trash}<span>Delete</span>`,
        onclick: () => {
          const total = state.folders.counts(folder).total;
          const inside = state.folders.childrenOf(folder.id).length;
          // Its own pins go; folders filed under it do not, they move up. Said
          // here because a parent looks like it holds everything beneath it.
          const kept = inside
            ? ` The ${inside} folder${inside === 1 ? '' : 's'} inside will move up, not be deleted.`
            : '';
          const message = total
            ? `Delete “${folder.name}” and its ${total} item${total === 1 ? '' : 's'}? This cannot be undone.${kept}`
            : `Delete “${folder.name}”?${kept}`;
          if (!window.confirm(message)) return;

          const removed = [...folder.items];
          const tombstone = state.folders.remove(folder.id);
          forgetUploadedPhotos(removed);
          // Push the tombstone so other devices learn of the deletion; without
          // it the folder would simply reappear on the next sync.
          if (tombstone && state.account?.user) state.account.pushFolder(tombstone);
          state.openEditor = null;
        },
      }),
    ]);
}

/* ---------------- importing into folders ---------------- */

/**
 * Inline picker: choose a loaded map, choose what to take from it, choose the
 * destination folder. Kept in the panel rather than a modal so the map stays
 * visible while you file things.
 */
function toggleImportPicker(sourceKey = '') {
  const existing = dom.folderList.querySelector('.picker');
  if (existing) { existing.remove(); return; }

  const documents = [...state.documents.values()];
  if (!documents.length) {
    toast('Open a file first — then you can file what is in it into a folder.', { tone: 'error' });
    return;
  }

  const sourceSelect = el('select', { 'aria-label': 'Map to import from' },
    documents.map((entry) => el('option', { value: entry.key, text: entry.name })));
  // Opened from a file's own row, so it starts on that file. Still a select,
  // because changing your mind should not mean closing this and finding
  // another row.
  if (sourceKey && documents.some((entry) => entry.key === sourceKey)) sourceSelect.value = sourceKey;

  const whatSelect = el('select', { 'aria-label': 'What to import' }, [
    el('option', { value: 'waypoints', text: 'Waypoints only' }),
    el('option', { value: 'tracks', text: 'Tracks and routes only' }),
    el('option', { value: 'all', text: 'Everything' }),
  ]);

  const folders = state.folders.list();
  const targetSelect = el('select', { 'aria-label': 'Destination folder' }, [
    ...folders.map((folder) => el('option', { value: folder.id, text: folder.name })),
    el('option', { value: '__new__', text: folders.length ? '— New folder —' : 'New folder' }),
  ]);
  targetSelect.value = folders.length ? folders[folders.length - 1].id : '__new__';

  const nameField = el('input', {
    type: 'text', placeholder: 'New folder name', 'aria-label': 'New folder name',
    hidden: targetSelect.value !== '__new__',
  });
  targetSelect.addEventListener('change', () => { nameField.hidden = targetSelect.value !== '__new__'; });

  // KML files carry their own folder structure; offer to preserve it.
  const byFolderToggle = el('label', { class: 'picker-note', style: 'display:flex;gap:7px;align-items:center' }, [
    el('input', { type: 'checkbox', id: 'import-by-folder' }),
    el('span', { text: "Split into folders using the file's own folder names" }),
  ]);

  const photoToggle = el('label', { class: 'picker-note', style: 'display:flex;gap:7px;align-items:center' }, [
    el('input', { type: 'checkbox', id: 'import-photos' }),
    el('span', { text: 'Also download photos the file links to' }),
  ]);

  const picker = el('div', { class: 'picker' }, [
    el('h3', { text: 'Import into a folder' }),
    sourceSelect,
    whatSelect,
    targetSelect,
    nameField,
    byFolderToggle,
    photoToggle,
    el('div', { class: 'picker-row' }, [
      el('button', {
        class: 'button button-primary button-small', type: 'button', text: 'Import',
        onclick: () => {
          runImport({
            entry: state.documents.get(sourceSelect.value),
            what: whatSelect.value,
            target: targetSelect.value,
            newName: nameField.value,
            splitByFolder: byFolderToggle.querySelector('input').checked,
            withPhotos: photoToggle.querySelector('input').checked,
          });
          picker.remove();
        },
      }),
      el('button', {
        class: 'button button-ghost button-small', type: 'button', text: 'Cancel',
        onclick: () => picker.remove(),
      }),
    ]),
  ]);

  dom.folderList.prepend(picker);
  // The row that opens this is further down the tab than the picker itself, so
  // without this the press looks like it did nothing.
  picker.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  sourceSelect.focus();
}

function selectFeatures(entry, what) {
  return entry.doc.geojson.features.filter((feature) => {
    const kind = feature.properties.kind;
    if (what === 'waypoints') return kind === 'waypoint';
    if (what === 'tracks') return kind === 'track' || kind === 'route';
    return true;
  }).map((feature) => ({
    ...feature,
    properties: { ...feature.properties, sourceName: entry.name },
  }));
}

/**
 * Download the photos an imported file links to.
 *
 * Most GaiaGPS links will fail: a browser may not read another site's images
 * unless that site sends CORS headers, and Gaia does not. Rather than fail
 * silently, this counts the outcomes and says exactly why.
 */
async function importLinkedPhotos(folderId) {
  const folder = state.folders.get(folderId);
  if (!folder) return;

  const targets = folder.items.filter((item) => item.feature.properties.link);
  if (!targets.length) {
    toast('None of those waypoints linked to a photo.', { tone: 'info' });
    return;
  }

  setStatus(true, `Fetching ${targets.length} linked photo${targets.length === 1 ? '' : 's'}…`);
  let saved = 0;
  const reasons = new Map();

  for (const item of targets) {
    const result = await fetchLinkedPhoto(item.feature.properties.link, {
      name: item.feature.properties.name,
    });
    if (result.ok) {
      state.folders.addPhotos(folder.id, item.id, [result.photo]);
      saved++;
    } else {
      reasons.set(result.reason, (reasons.get(result.reason) || 0) + 1);
    }
  }
  setStatus(false);

  if (saved) toast(`Saved ${saved} photo${saved === 1 ? '' : 's'} into “${folder.name}”.`, { tone: 'ok' });
  if (reasons.size) {
    const [reason, count] = [...reasons.entries()].sort((a, b) => b[1] - a[1])[0];
    toast(`${count} photo${count === 1 ? '' : 's'} could not be fetched — ${reason}. `
      + 'Sites like GaiaGPS do not permit other sites to read their images; add those photos from your device instead.',
    { tone: 'error', timeout: 15000 });
  }
}

function runImport({ entry, what, target, newName, splitByFolder, withPhotos = false }) {
  if (!entry) return;
  const features = selectFeatures(entry, what);
  if (!features.length) {
    toast(`“${entry.name}” has no ${what === 'all' ? 'features' : what} to import.`, { tone: 'error' });
    return;
  }

  let added = 0;
  let skipped = 0;
  const touched = new Set();

  if (splitByFolder) {
    // Group by the source file's own folder path, falling back to the map name.
    const groups = new Map();
    for (const feature of features) {
      const label = (feature.properties.folder || '').split(' / ').pop() || entry.name;
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(feature);
    }
    for (const [label, group] of groups) {
      const folder = state.folders.ensure(label);
      const result = state.folders.addFeatures(folder.id, group, { keepTimes: what !== 'waypoints' });
      added += result.added;
      skipped += result.skipped;
      touched.add(folder.name);
    }
  } else {
    const folder = target === '__new__'
      ? state.folders.create(newName?.trim() || entry.name)
      : state.folders.get(target);
    if (!folder) return;
    const result = state.folders.addFeatures(folder.id, features, { keepTimes: what !== 'waypoints' });
    added = result.added;
    skipped = result.skipped;
    touched.add(folder.name);
  }

  if (withPhotos) {
    for (const folder of state.folders.list()) {
      if (touched.has(folder.name)) importLinkedPhotos(folder.id);
    }
  }

  const where = touched.size === 1 ? `“${[...touched][0]}”` : `${touched.size} folders`;
  const duplicates = skipped ? ` ${skipped} already there.` : '';
  toast(added
    ? `Filed ${added} item${added === 1 ? '' : 's'} into ${where}.${duplicates}`
    : `Nothing new to add — everything was already in ${where}.`,
  { tone: added ? 'ok' : 'info' });
}

/** Save a single feature (typically from a map popup) into a folder. */
function saveFeatureToFolder(feature, folderId, newName) {
  const folder = folderId === '__new__'
    ? state.folders.create(newName?.trim() || 'Saved places')
    : state.folders.get(folderId);
  if (!folder) return;
  const { added } = state.folders.addFeatures(folder.id, [feature], { keepTimes: false });
  toast(added
    ? `Saved “${feature.properties?.name || 'item'}” to “${folder.name}”.`
    : `“${feature.properties?.name || 'That item'}” is already in “${folder.name}”.`,
  { tone: added ? 'ok' : 'info' });
}

/* ------------------------------------------------------------------ elevation profile */

const PROFILE_SAMPLES = 320;

/**
 * Reduce a document's line geometry to a fixed-width elevation series.
 * Returns null when nothing in the file carries elevation.
 */
function buildProfile(doc) {
  const positions = [];
  for (const feature of doc.geojson.features) {
    if (feature.properties.kind === 'waypoint' || feature.properties.kind === 'area') continue;
    positions.push(...linePositions(feature.geometry));
  }
  const withElevation = positions.filter((p) => Number.isFinite(p[2]));
  if (withElevation.length < 4) return null;

  const distances = cumulativeDistances(positions);
  const total = distances[distances.length - 1];
  if (!total) return null;

  const step = Math.max(1, Math.floor(positions.length / PROFILE_SAMPLES));
  const samples = [];
  for (let i = 0; i < positions.length; i += step) {
    const ele = positions[i][2];
    if (!Number.isFinite(ele)) continue;
    samples.push({ distance: distances[i], elevation: ele, position: positions[i] });
  }
  const last = positions[positions.length - 1];
  if (Number.isFinite(last[2]) && samples[samples.length - 1]?.distance !== total) {
    samples.push({ distance: total, elevation: last[2], position: last });
  }
  if (samples.length < 4) return null;

  const elevations = samples.map((s) => s.elevation);
  return {
    samples,
    total,
    min: Math.min(...elevations),
    max: Math.max(...elevations),
  };
}

function renderProfile(profile) {
  const width = 304;
  const height = 116;
  const padTop = 8;
  const padBottom = 18;
  const span = Math.max(profile.max - profile.min, 1);

  const x = (distance) => (distance / profile.total) * width;
  const y = (elevation) => padTop + (1 - (elevation - profile.min) / span) * (height - padTop - padBottom);

  const points = profile.samples.map((s) => `${x(s.distance).toFixed(1)},${y(s.elevation).toFixed(1)}`);
  const linePath = `M${points.join('L')}`;
  const areaPath = `${linePath}L${width},${height - padBottom}L0,${height - padBottom}Z`;

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'profile');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label',
    `Elevation profile: ${formatElevation(profile.min, state.units)} to ${formatElevation(profile.max, state.units)} over ${formatDistance(profile.total, state.units)}`);

  svg.innerHTML = `
    <defs>
      <linearGradient id="profile-fill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--clay)" stop-opacity="0.30"/>
        <stop offset="100%" stop-color="var(--clay)" stop-opacity="0.02"/>
      </linearGradient>
    </defs>
    <line x1="0" y1="${height - padBottom}" x2="${width}" y2="${height - padBottom}" stroke="var(--line)" stroke-width="1"/>
    <path d="${areaPath}" fill="url(#profile-fill)"/>
    <path d="${linePath}" fill="none" stroke="var(--clay)" stroke-width="1.6" stroke-linejoin="round"/>
    <line class="profile-cursor" x1="0" y1="${padTop}" x2="0" y2="${height - padBottom}" stroke="var(--ink-3)" stroke-width="1" stroke-dasharray="3 2" opacity="0"/>
    <text x="2" y="${height - 5}" font-size="9" fill="var(--ink-3)">0</text>
    <text x="${width - 2}" y="${height - 5}" font-size="9" fill="var(--ink-3)" text-anchor="end">${escapeHTML(formatDistance(profile.total, state.units))}</text>
    <text x="2" y="${padTop + 8}" font-size="9" fill="var(--ink-3)">${escapeHTML(formatElevation(profile.max, state.units))}</text>
  `;

  const readout = el('div', { class: 'profile-readout' });
  const cursor = svg.querySelector('.profile-cursor');

  const onMove = (event) => {
    const rect = svg.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const targetDistance = ratio * profile.total;
    let nearest = profile.samples[0];
    for (const sample of profile.samples) {
      if (Math.abs(sample.distance - targetDistance) < Math.abs(nearest.distance - targetDistance)) nearest = sample;
    }
    cursor.setAttribute('x1', x(nearest.distance));
    cursor.setAttribute('x2', x(nearest.distance));
    cursor.setAttribute('opacity', '1');
    readout.replaceChildren(
      el('span', {}, [document.createTextNode('at '), el('b', { text: formatDistance(nearest.distance, state.units) })]),
      el('span', {}, [el('b', { text: formatElevation(nearest.elevation, state.units) })]),
    );
    setCursor(nearest.position);
  };
  const onLeave = () => {
    cursor.setAttribute('opacity', '0');
    readout.replaceChildren();
    // Back to the tapped point rather than to nothing: the profile borrows the
    // same cursor, and clearing it here would rub out a mark it did not put
    // down.
    setCursor(state.probeMark);
  };

  svg.addEventListener('pointermove', onMove);
  svg.addEventListener('pointerdown', onMove);
  svg.addEventListener('pointerleave', onLeave);

  const wrapper = document.createDocumentFragment();
  wrapper.append(svg, readout);
  return wrapper;
}

/* ------------------------------------------------------------------ actions */

/**
 * This view, as an address that works on somebody else's device.
 *
 * `shareableURL` decides the hard part - a link built inside the Capacitor
 * shell would otherwise point at capacitor://localhost, which opens nothing on
 * the phone it is sent to and reports no error while doing it.
 *
 * The query and hash default to the ones on screen, and a caller that has a
 * particular place in mind passes its own.
 */
function here({ search, hash } = {}) {
  return shareableURL({
    href: location.href,
    protocol: location.protocol,
    site: SITE.url,
    search: search ?? location.search,
    hash: hash ?? location.hash,
  });
}

/**
 * Hand a link over by whatever route this device actually has.
 *
 * The share sheet first, where there is one: on a phone that is the difference
 * between a link and something you can send. Dismissing the sheet is a
 * decision rather than a failure, so it ends there rather than falling through
 * to copying something nobody asked for.
 *
 * Then the clipboard. Then, last, the link on screen to be copied by hand -
 * which is the case worth writing out, because the alternative is a button
 * that appears to do nothing at all.
 */
async function offerLink(url, { title = SITE.name, text = '', ok = 'Link copied.' } = {}) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (error) {
      // A closed sheet is not an error to recover from.
      if (error?.name === 'AbortError') return;
    }
  }

  /*
   * The sentence travels with the link, not just the link.
   *
   * A share sheet composes the two itself, which is why they go separately
   * above. A clipboard does not: paste it into a message and the other person
   * gets a bare address with no idea what it opens, so the text is joined on
   * here rather than dropped.
   */
  try {
    await navigator.clipboard.writeText(text ? `${text} ${url}` : url);
    toast(ok, { tone: 'ok' });
    return;
  } catch {
    // Refused, or no clipboard at all: fall through and show the link.
  }

  toast(`Copy this link: ${text ? `${text} ${url}` : url}`, { timeout: 15000 });
}

async function shareView() {
  writeURL();
  await offerLink(here(), {
    title: SITE.name,
    // A full stop, not a colon: a share sheet may put the sentence after the
    // link rather than before it, and a colon then points at nothing.
    text: 'This is a broad view sent from Halfstop.',
    ok: 'Link copied \u2014 it restores these maps, this basemap and this view.',
  });
}

/**
 * One pin, as a link that opens the map on it.
 *
 * The coordinate travels in the query and the view in the hash, so the map
 * opens at a sensible zoom over the point rather than at whatever the sender
 * happened to be looking at. The name travels too: a pin with no name on
 * somebody else's screen is a dot.
 */
async function sharePin(props, [lon, lat]) {
  const name = String(props?.name || '').trim();
  await offerLink(here(pinLinkParts({ lon, lat, name })), {
    title: name || SITE.name,
    // A pin with no name of its own still needs a sentence that reads.
    text: name
      ? `This is a view of ${name} sent from Halfstop.`
      : 'This is a view of a place sent from Halfstop.',
    ok: 'Link copied \u2014 it opens the map on this pin.',
  });
}

/**
 * Everything on the map right now, as one GeoJSON file.
 *
 * Both halves of what is on screen: the map files that are open, and the saved
 * folders that are switched on. It used to be only the former, from a time when
 * loading a file was the only way to get anything onto the map — so somebody
 * with a hundred saved waypoints and no file open pressed it and got told
 * there was nothing to export.
 *
 * Every feature is stamped with where it came from, because a merged file with
 * no provenance is hard to take apart again.
 */
async function downloadVisible(asGeoJSON = false) {
  const features = [];

  for (const entry of state.documents.values()) {
    if (!entry.visible) continue;
    for (const feature of entry.doc.geojson.features) {
      features.push({ ...feature, properties: { ...feature.properties, source: entry.name } });
    }
  }

  for (const feature of state.folders.toGeoJSON({ visibleOnly: true }).features) {
    features.push({
      ...feature,
      properties: { ...feature.properties, source: feature.properties.folderName || 'Saved' },
    });
  }

  if (!features.length) {
    toast('Nothing on the map to export yet.', { tone: 'error' });
    return;
  }
  const geojson = { type: 'FeatureCollection', features };
  const count = `${features.length} feature${features.length === 1 ? '' : 's'}`;

  /*
   * GPX by default, GeoJSON when asked for.
   *
   * A .geojson file is the right format for another map to read and the wrong
   * one to hand a person: nothing on a phone opens it, and the honest reaction
   * to downloading one is to wonder what it was for. GPX is the format Garmin,
   * Gaia, AllTrails and every handheld already import, which makes the export
   * the start of something rather than a file in a downloads folder.
   *
   * GeoJSON stays, because it carries properties GPX has nowhere to put and
   * because anything already built on it should keep working.
   */
  if (asGeoJSON) {
    await downloadText('halfstop-maps.geojson', JSON.stringify(geojson, null, 2), 'application/geo+json');
    toast(`Exported ${count} as GeoJSON.`, { tone: 'ok' });
    return;
  }
  const how = await downloadText('halfstop-maps.gpx',
    toGPX(geojson, { name: SITE.name }), 'application/gpx+xml');
  if (how !== 'cancelled') toast(`Exported ${count} as GPX.`, { tone: 'ok' });
}

/* ------------------------------------------------------------------ */

main().catch((error) => {
  console.error(error);
  const container = document.getElementById('map');
  if (container) {
    container.innerHTML = `<div style="padding:40px;text-align:center;color:var(--ink-2)">
      <h2>The map could not start</h2><p>${escapeHTML(error.message)}</p></div>`;
  }
});

export { state };
