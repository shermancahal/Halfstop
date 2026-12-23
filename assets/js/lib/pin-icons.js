/**
 * The Halfstop pin set: symbols for the places a back-roads atlas is about.
 *
 * Icons are stored as SVG path data on a 24x24 grid and rasterised at runtime
 * into map images, drawn in ink on a white disc whose ring carries the pin's
 * colour - so N icons and M colours cost N images rather than N x M, and the
 * symbol keeps the contrast while the colour keeps the edge.
 *
 * A pin's colour is the pin's own - set in the editor, or carried in from the
 * file it was imported from, where people use it to mean things ("been there"
 * is one). A symbol never chooses it, and the default is ink.
 *
 * Adding an icon: append an entry with a unique id and 24x24 path data. It
 * appears in the pin editor automatically. Ids are stored in saved folders, so
 * renaming one orphans existing pins - add a new id instead.
 */

/** A pin's color when it has none of its own: Ink, the palette's first. */
export const PIN_INK = '#24242E';

/** The symbol's color on every pin: white, on a disc of the pin's color. */
export const PIN_GLYPH = '#FFFFFF';

import { NPS_ICONS } from './nps-icons.js';
import { shownColor } from './palette.js';

/**
 * @typedef {object} PinIcon
 * @property {string} id     stable key, stored on saved pins
 * @property {string} name   label in the picker
 * @property {string} group  picker section
 * @property {string[]} [also] other picker sections that list it too, for a
 *           symbol that belongs in more than one (a road is transportation and
 *           a way of getting there)
 * @property {(string|[string, string])[]} d    stroked SVG paths on a 24x24 viewBox,
 *           each either the path or the path and the colour to draw it in
 * @property {(string|[string, string])[]} [f]  filled paths, drawn after the stroked ones
 * @property {string[]} [sym] GPX <sym> / KML icon names that map to this icon
 * @property {string[]} [tags] extra words the picker's search should find it by
 * @property {number} [grid] the grid the paths are drawn on, when it is not 24
 */

/**
 * Every National Park Service symbol the library has for a place worth a
 * pin and the drawn set does not already cover, as a picker group of its own.
 *
 * These are the pictograms on trailhead and campground signs across the
 * country, so a reader has already learned them somewhere other than this
 * app. They are filled shapes on a 22-unit grid where the drawn set is
 * strokes on 24, so each carries `grid: 22` and is nudged into the middle
 * when drawn. Ids are prefixed, since "cabin" and "trailhead" already name
 * drawn icons and a saved pin has to keep meaning what it meant.
 *
 * Their groups come from the library build, so a search that turns up both
 * kinds lists them under headings that mean the same thing.
 *
 * Since 1.1 every sign but one has been folded into a drawn symbol (see the
 * table below): Motor bike trail, which no drawn symbol covers. A sign added
 * to the library later is offered without code changes - which is a
 * decision to make, since the picker is meant to stay short.
 */
/**
 * Icons that were retired, and what they became.
 *
 * The library has a campground, a campsite and an RV campground; the drawn set
 * has a tent and a camper that mean exactly those things and look like this
 * app. Two pictures for one meaning is a worse picker, not a richer one, so the
 * sign is dropped and the drawn icon is the answer.
 *
 * The mapping is kept rather than the ids simply deleted, because a pin saved
 * last month may still name one: `getPinIcon` follows it so the pin keeps its
 * meaning, and the editor selects the drawn icon it now wears.
 */
const RETIRED_ICONS = {
  // Two abandoned pins became one; see the note on the icon itself.
  'abandoned-building': 'abandoned',
  'nps-campground': 'tent',
  'nps-campsite': 'tent',
  'nps-rv-campground': 'camper',
  'nps-campfire': 'campfire',
  'nps-cabin': 'cabin',
  'nps-shelter': 'cabin',
  'nps-lodging': 'lodging',
  'nps-picnic-area': 'picnic',
  'nps-drinking-water': 'water',
  'nps-spring': 'spring',
  'nps-waterfall': 'waterfall',
  'nps-fishing': 'fishing',
  'nps-dam': 'dam',
  'nps-lighthouse': 'lighthouse',
  'nps-caving': 'cave',
  'nps-deer-viewing': 'wildlife',
  'nps-scenic-viewpoint': 'viewpoint',
  'nps-photography': 'photo',
  'nps-trailhead': 'trailhead',
  'nps-parking': 'parking',
  'nps-four-wheel-drive-road': 'fourwd',
  'nps-bridge': 'bridge',
  'nps-tunnel': 'tunnel',
  'nps-gas-station': 'fuel',
  'nps-mechanic': 'mechanic',
  'nps-store': 'store',
  'nps-restrooms': 'restroom',
  'nps-showers': 'shower',
  'nps-sanitary-disposal-station': 'dump',
  'nps-cellular-signal': 'signal',
  'nps-ranger-station': 'ranger',
  'nps-historic-feature': 'historic',
  'nps-lookout-tower': 'tower',
  'nps-chapel': 'church',
  'nps-hospital': 'hospital',
  'nps-first-aid': 'firstaid',
  'nps-boat-launch': 'marina',
  'nps-boating': 'marina',
  'nps-canoe-access': 'paddle',
  'nps-kayaking': 'paddle',
  'nps-river-rafting': 'paddle',
  'nps-swimming': 'swimming',
  'nps-wading': 'swimming',
  'nps-geyser': 'geyser',
  'nps-bicycle-trail': 'bicycle',
  'nps-horseback-riding': 'horse',
  'nps-climbing': 'climbing',
  'nps-star-gazing': 'stars',
  'nps-museum': 'museum',
  'nps-monument': 'monument',
  'nps-falling-rocks': 'hazard',
  'nps-marina': 'marina',
  'nps-vehicle-ferry': 'ferry',
  'nps-bear-viewing': 'wildlife',
  'nps-birding-wildlife-viewing': 'bird',
  'nps-waterfowl': 'bird',
  'nps-flower-viewing': 'flower',
  'nps-food-service': 'food',
  'nps-telephone': 'phone',
  'nps-wi-fi': 'wifi',
  'nps-airport': 'airport',
  'nps-airfield': 'airport',
  'nps-sea-plane': 'airport',
  'nps-rail-station': 'railroad',
  'nps-metro-station': 'railroad',
  'nps-construction': 'hazard',
  'nps-information': 'ranger',
  'nps-interpretive-exhibit': 'museum',
  'nps-statue': 'monument',
  'nps-self-guiding-trail': 'trailhead',
  'nps-viewing-area': 'viewpoint',
  'nps-wilderness': 'forest',
  'nps-emergencies': 'firstaid',
  'nps-beach-access': 'beach',
  'nps-shipwreck': 'shipwreck',
  'nps-downhill-skiing': 'ski',
  'nps-cross-country-ski-trail': 'ski',
  'nps-playground': 'playground',
  'nps-stable': 'barn',
  'nps-cannon': 'cannon',
  'nps-bus-stop': 'bus',
  'nps-electric-car-charging': 'ev',
  'nps-rr-xing': 'railroad',
  'nps-flagpole': 'flag',
  'nps-point-of-interest': 'star',

  /*
   * Merged in December 2026, to make the picker shorter and the map plainer.
   * Each went to the icon that already meant it, or near enough that one
   * picture serves both: a boat launch is a marina's ramp, a bear is wildlife,
   * and roadworks, rockfall, a rough or steep stretch and rattlesnakes are all
   * "careful here".
   */
  marker: 'pin',
  scenic: 'viewpoint',
  boat: 'marina',
  train: 'railroad',
  'rr-crossing': 'railroad',
  bear: 'wildlife',
  construction: 'hazard',
  rockfall: 'hazard',
  obstacle: 'hazard',
  steep: 'hazard',
  'nps-rattlesnakes': 'hazard',
  'nps-visitor-center': 'ranger',
  'nps-entrance-station': 'ranger',
  'nps-fishing-pier': 'fishing',
  'nps-fish-hatchery': 'fishing',
  'nps-fish-ladder': 'fishing',
  'nps-sledding': 'ski',
  'nps-ice-skating': 'ski',
  'nps-towing': 'mechanic',

  /*
   * Merged for 1.1, when the picker was cut from ninety-seven symbols to
   * seventy-one. Each went to the symbol a person would reach for instead: a
   * mine is industrial heritage, a cannon military heritage, a hospital
   * first aid, a junction a road, and Wi-Fi and a telephone both answer
   * "can I get a signal here". Schools, bus stops, trailheads, passes, star
   * gazing and the park signs for buildings and pastimes no symbol covers
   * became plain pins: their names already say what they are.
   */
  mine: 'industry',
  cannon: 'military',
  canal: 'dam',
  abandoned: 'ruins',
  school: 'pin',
  playground: 'picnic',
  junction: 'road',
  bus: 'pin',
  air: 'mechanic',
  phone: 'signal',
  wifi: 'signal',
  hospital: 'firstaid',
  'nps-whale-viewing': 'wildlife',
  'nps-tidepooling': 'beach',
  'nps-stagecoach-rides': 'historic',
  'nps-amphitheater': 'pin',
  'nps-library': 'pin',
  'nps-post-office': 'pin',
  'nps-theater': 'pin',
  'nps-golfing': 'pin',
  'nps-hunting': 'wildlife',
  'nps-rock-collecting': 'pin',
  'nps-snowmobile-trail': 'ski',
  'nps-sign': 'ranger',
  stars: 'pin',
  pass: 'pin',
  trailhead: 'pin',
};

/*
 * The library files its signs under the headings the drawn set had before
 * 1.1; these are the headings they became, so a sign sits with the drawn
 * symbols it belongs beside.
 */
const SIGN_GROUPS = {
  Camp: 'Camp & stay', Terrain: 'Scenery & nature', Recreation: 'Activities', Access: 'Getting there',
  Interest: 'History & buildings', Hazard: 'Getting there', Places: 'History & buildings', Ways: 'Transportation',
};

/*
 * Import names and search words for the signs that stay, which the library
 * does not carry. Without them "Motorcycle" in a GPX file finds the bicycle
 * by its "bike".
 */
const SIGN_WORDS = {
  'motor-bike-trail': {
    tags: ['motorcycle', 'motorbike', 'dirt bike', 'ohv', 'off road', 'trail'],
    sym: ['Motor Bike Trail', 'Motor Bike', 'Motorbike', 'Motorcycle', 'Motorcycle Trail', 'Dirt Bike'],
  },
};

const PARK_SIGNS = NPS_ICONS.filter((icon) => !RETIRED_ICONS[`nps-${icon.symbol}`]).map((icon) => ({
  id: `nps-${icon.symbol}`,
  name: icon.name,
  // Filed under the same headings as the drawn set rather than in one flat
  // list of a hundred and seven, so somebody looking for golf does not scan
  // past a fish ladder to reach it.
  group: SIGN_GROUPS[icon.group] || icon.group,
  ...SIGN_WORDS[icon.symbol],
  sign: true,
  grid: 22,
  f: icon.f,
}));

/**
 * The few colours a glyph may be drawn in.
 *
 * Muted on purpose: these are read at twenty pixels over contours and
 * woodland, where a saturated palette turns to mud. Each material has a base
 * and a darker tone for its shaded side, which is what makes a drawn shape
 * read as an object rather than a silhouette - and keeping them named means a
 * new glyph joins the same world rather than inventing a shade.
 */
export const GLYPH = {
  ink: '#2A2118',
  white: '#FFFFFF',

  wood: '#8A5A2B',
  woodLight: '#A87142',
  woodDark: '#6E4620',

  flame: '#D9500F',
  ember: '#F3A012',
  spark: '#FBD54A',

  water: '#4A7FA8',
  waterDeep: '#35648A',
  foam: '#CFE2EF',

  leaf: '#2E7D4F',
  leafDark: '#23623D',

  stone: '#9A958C',
  stoneDark: '#6E6A63',

  brick: '#A8442B',
  brickDark: '#8A3520',

  shell: '#E8E2D4',

  warn: '#D98A0B',
  aid: '#C0392B',
};

/** @type {PinIcon[]} */
export const PIN_ICONS = [
  /* ----------------------------------------------------------------- basic */
  {
    id: 'flag', name: 'Flag', group: 'Basic',
    d: ['M5 21V4', 'M5 5h12l-2.5 4L17 13H5'],
    tags: ['marker', 'generic', 'other', 'misc'],
    sym: ['Flag', 'Flag, Blue', 'Flag, Green', 'Flag, Red'],
  },
  {
    id: 'pin', name: 'Plain pin', group: 'Basic',
    d: ['M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z', 'M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'],
    tags: ['marker', 'generic', 'other', 'misc', 'default', 'crosshair'],
    sym: ['Waypoint', 'Pin', 'Dot', 'Circle', 'Crosshair', 'Target'],
  },
  {
    id: 'star', name: 'Star', group: 'Basic',
    d: ['M12 3.5l2.6 5.6 6 .8-4.4 4.3 1.1 6.1-5.3-2.9-5.3 2.9 1.1-6.1L3.4 9.9l6-.8L12 3.5Z'],
    tags: ['marker', 'favourite', 'favorite', 'generic', 'other', 'misc'],
    sym: ['Star', 'Favorite', 'Anchor'],
  },
  /* ------------------------------------------------------------ activities */
  {
    id: 'climbing', name: 'Climbing', group: 'Activities',
    f: [['M2.4 2.4h4.8v19.2H2.4Z', GLYPH.stoneDark], ['M14.6 2.4a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8ZM12.6 8.2h3.2l1.6 4.6 2.8 2.6-1.6 1.8-2.6-2.4-.6 2.4 2.4 4.8-2.2 1.1-2.6-5.2-3.2 4.2-1.9-1.4 3.4-4.6-1.2-3.6-2.4 1.9-1.6-2Z', GLYPH.ink], ['M12.4 9.4 7 6.2l1.2-2 5.4 3.2Z', GLYPH.ink]],
    tags: ['climb', 'climbing', 'rock', 'bouldering', 'recreation'],
    sym: ['Climbing', 'Rock Climbing', 'Bouldering'],
  },
  {
    id: 'bicycle', name: 'Bicycling', group: 'Activities',
    f: [['M5.8 12.4a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 0 0 0-9.6Zm0 2.2a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2Zm12.4-2.2a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 0 0 0-9.6Zm0 2.2a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2Z', GLYPH.ink], ['M13.6 4.2h4.2v2h-2.1l.9 2.8h-6.9l-1.4 2 3.2 4.2-1.6 1.2-4.2-5.6 3-4.2h6l-.7-2.4ZM9.4 8.8h6.8l1.8 5.6-1.9.6-1.4-4.2H9.4Z', GLYPH.ink]],
    tags: ['bike', 'bicycle', 'bicycling', 'cycling', 'mountain bike', 'recreation'],
    sym: ['Bicycle Trail', 'Biking', 'Bike', 'Cycling', 'Mountain Biking'],
  },
  {
    id: 'hiking', name: 'Hiking', group: 'Activities',
    f: [['M13.4 1.2a2.1 2.1 0 1 0 0 4.2 2.1 2.1 0 0 0 0-4.2ZM7.1 7.8a1.3 1.3 0 0 1 1.3-1.3h1.9v6.9H8.4a1.3 1.3 0 0 1-1.3-1.3ZM11 6.5h3.2l-.2 6.7H11ZM11 13.2h1.6l-2.2 8.4H8.4ZM12.6 13.2h1.6l2.6 8.4h-2ZM14.2 7.1l3 3.7-1.1 1-1.9-2.2ZM17.5 9.8h1.1l.9 11.8h-1.1Z', GLYPH.ink]],
    tags: ['hike', 'hiking', 'hiker', 'walk', 'walking', 'backpacking', 'trail', 'recreation'],
    sym: ['Hiking', 'Hiker', 'Backpacking'],
  },
  {
    id: 'horse', name: 'Horseback riding', group: 'Activities',
    f: [['M12.4 2 13.8 5.6 15.6 2.6 16.9 6.5c1.8 1.2 2.8 3 2.9 5.3L21 21.6H12.6c0-2.6-.6-4.8-1.8-6.6l-4.6.6c-1.4.2-2.4-.4-2.7-1.6-.3-1.3.3-2.2 1.6-2.7L11.6 4.4ZM13.6 7.6a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z', GLYPH.wood]],
    tags: ['horse', 'equestrian', 'riding', 'stable', 'recreation'],
    sym: ['Horseback Riding', 'Horse Trail', 'Equestrian', 'Horse'],
  },
  {
    id: 'ski', name: 'Winter sports', group: 'Activities',
    f: [['M15.6 1.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8ZM12.6 7.2h3l2.5 3.8 3.5 1.4-.9 2.3-4.3-1.7-1.4-2-1.3 3.5 2.8 3-.6 2.7-4.4-4.6.6-4.9-2.6 1.8-1.3-2ZM2.4 18.6l17.9-3 .4 2.3-17.9 3Z', GLYPH.ink]],
    tags: ['ski', 'skiing', 'snow', 'winter', 'nordic', 'sled', 'sledding', 'skating', 'ice', 'recreation'],
    sym: ['Downhill Skiing', 'Cross Country Ski Trail', 'Skiing', 'Ski'],
  },
  /* ----------------------------------------------------------- camp & stay */
  {
    id: 'cabin', name: 'Cabin / shelter', group: 'Camp & stay',
    f: [['M16.2 2.6h2.6v3l-2.6-1.9ZM12 3.4 23 11.5l-1.3 1.8L12 6.1 2.3 13.3 1 11.5ZM4.4 12.6h15.2v9.8H4.4Zm2 1.9v2.4h4.2v-2.4Zm7 0v2.4h4.2v-2.4Zm-3.1 4.3v3.6h3.4v-3.6Z', GLYPH.wood]],
    tags: ['building', 'lodge', 'shelter', 'hut', 'camp'],
    sym: ['Lodge', 'Cabin', 'Shelter', 'Hut'],
  },
  {
    id: 'camper', name: 'Camper / RV', group: 'Camp & stay',
    f: [['M1.6 6.4h13.2l5 4.8v5.2h-1.5a3.4 3.4 0 0 0-6.8 0H9.9a3.4 3.4 0 0 0-6.8 0H1.6ZM3.6 8.4h5.2v3.6H3.6ZM15 9.2h2.4l1.8 2h-4.2Z', GLYPH.wood], ['M6.5 14a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Zm0 2.3a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2ZM16.5 14a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Zm0 2.3a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2Z', GLYPH.ink]],
    tags: ['rv', 'trailer', 'motorhome', 'camp', 'recreation'],
    sym: ['RV', 'Trailer Head', 'RV Park'],
  },
  {
    id: 'campfire', name: 'Campfire', group: 'Camp & stay',
    f: [['M3.4 17.4 19.4 13.7l.8 3.2L4.2 20.6Z', GLYPH.wood], ['M4.2 14 20.2 17.7l-.8 3.2L3.4 17.2Z', GLYPH.wood], ['M12 1.8c3.7 4.1 5.7 6.8 5.7 9.6a5.7 5.7 0 0 1-11.4 0c0-2.8 2-5.5 5.7-9.6ZM12 6.6c1.9 2.2 2.9 3.7 2.9 5.2a2.9 2.9 0 0 1-5.8 0c0-1.5 1-3 2.9-5.2Z', GLYPH.flame]],
    tags: ['fire', 'camp', 'ring', 'recreation'],
    sym: ['Fire', 'Campfire'],
  },
  {
    id: 'lodging', name: 'Lodging', group: 'Camp & stay',
    f: [['M1.6 6h2.8v15.4H1.6ZM4.4 11.6h17v6.2h-17ZM19.4 17.8h2v3.6h-2Z', GLYPH.wood], ['M5.8 12.9h4.8v3.4H5.8Z', GLYPH.shell]],
    sym: ['Hotel', 'Lodging'],
  },
  {
    id: 'picnic', name: 'Picnic area', group: 'Camp & stay',
    f: [['M1.8 7.2h20.4v2.8H1.8ZM5.4 10.4h2.8L5.4 21.6H2.4ZM15.8 10.4h2.8l3 11.2h-3Z', GLYPH.woodLight], ['M3.8 13.8h16.4v2.6H3.8Z', GLYPH.wood]],
    tags: ['playground', 'swings', 'play', 'children', 'recreation'],
    sym: ['Picnic Area', 'Picnic', 'Playground', 'Play Area'],
  },
  {
    id: 'tent', name: 'Tent site', group: 'Camp & stay',
    f: [['M12 2.4 2 20.6h20ZM12 10.2c-1.1 0-3.7 6.6-3.7 8.2h7.4c0-1.6-2.6-8.2-3.7-8.2ZM1 21.2h22v1.6H1Z', GLYPH.leaf]],
    tags: ['camp', 'campground', 'campsite', 'recreation'],
    sym: ['Campground', 'Camp', 'Tent', 'Campsite'],
  },
  /* --------------------------------------------------------- getting there */
  {
    id: 'fourwd', name: '4WD', group: 'Getting there',
    d: ['M5.8 17.5v-11L1.6 13.8h5.8', 'M8.4 6.5l1.7 11 1.9-7.4 1.9 7.4 1.7-11', 'M17.2 6.5v11h1.4c2.5 0 3.9-2.2 3.9-5.5s-1.4-5.5-3.9-5.5Z'],
    tags: ['4wd', 'four wheel drive', 'high clearance', 'offroad'],
    sym: ['Four Wheel Drive', '4WD', 'Off Road'],
  },
  {
    id: 'gate', name: 'Gate', group: 'Getting there',
    d: ['M3 6v14', 'M21 6v14', 'M3 9h18', 'M3 16h18', 'M3 12.5h18'],
    tags: ['access', 'barrier'],
    sym: ['Gate'],
  },
  {
    id: 'hazard', name: 'Hazard', group: 'Getting there',
    d: [['M12 3.5 22 20.5H2L12 3.5Z', GLYPH.warn], 'M12 10v4.5'],
    f: ['M12 18.3a1.05 1.05 0 1 0 0-2.1 1.05 1.05 0 0 0 0 2.1Z'],
    tags: ['danger', 'warning', 'construction', 'roadworks', 'road work', 'closed', 'rockfall',
      'falling rocks', 'slide', 'rough', 'obstacle', 'steep', 'grade', 'rattlesnake', 'snake'],
    sym: ['Danger', 'Hazard', 'Warning', 'Construction', 'Road Work', 'Roadworks', 'Falling Rocks',
      'Rockfall', 'Rock Slide', 'Rock', 'Obstacle', 'Steep', 'Grade'],
  },
  {
    id: 'gate-locked', name: 'Locked gate', group: 'Getting there',
    d: ['M4 6v14', 'M20 6v14', 'M4 9h16', 'M4 16h16', 'M9.5 14.5h5v4h-5z', 'M10.5 14.5v-1.5a1.5 1.5 0 0 1 3 0v1.5'],
    tags: ['access', 'barrier', 'closed', 'private'],
    sym: ['Locked Gate', 'Closed'],
  },
  {
    id: 'parking', name: 'Parking', group: 'Getting there',
    d: ['M8 20V5h5a4.5 4.5 0 0 1 0 9H8'],
    sym: ['Parking Area', 'Parking'],
  },
  {
    id: 'private', name: 'Private / no entry', group: 'Getting there',
    d: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M5.6 5.6l12.8 12.8'],
    sym: ['Private', 'No Entry', 'Restricted', 'Prohibited'],
  },
  /* --------------------------------------------------- history & buildings */
  {
    id: 'barn', name: 'Farm', group: 'History & buildings',
    f: [['M1.8 21.6v-9.8l5.4-4.6 5.4 4.6v9.8Zm3.9 0v-4.8h3v4.8ZM14.6 21.6V7.8a3 3 0 0 1 6 0v13.8Z', GLYPH.brick]],
    tags: ['barn', 'stable', 'farm', 'silo', 'ranch', 'agriculture', 'horse', 'building'],
    sym: ['Stable', 'Barn', 'Farm', 'Silo'],
  },
  {
    id: 'cemetery', name: 'Cemetery', group: 'History & buildings',
    d: ['M6 21V9a6 6 0 0 1 12 0v12', 'M3 21h18', 'M12 8v7', 'M9 11h6'],
    tags: ['grave', 'graveyard', 'burial', 'headstone', 'historic'],
    sym: ['Cemetery', 'Grave', 'Graveyard', 'Burial', 'Tomb'],
  },
  {
    id: 'church', name: 'Church', group: 'History & buildings',
    d: ['M12 2v5', 'M9.5 4.5h5', 'M6 21V12l6-5 6 5v9', 'M2 21h20', 'M10 21v-4h4v4'],
    tags: ['building', 'chapel', 'religious', 'worship', 'meetinghouse'],
    sym: ['Church', 'Chapel', 'Religious', 'Place of Worship', 'Mission', 'Temple'],
  },
  {
    id: 'dam', name: 'Dam', group: 'History & buildings',
    d: ['M3 21V5h5l4 16H3Z', 'M14 21h7', 'M13 10c2.5 1.5 5.5 1.5 8 0', 'M13 15c2.5 1.5 5.5 1.5 8 0'],
    tags: ['water', 'reservoir', 'spillway', 'impoundment', 'lock', 'towpath', 'aqueduct', 'navigation',
      'canal'],
    sym: ['Dam', 'Reservoir', 'Spillway', 'Canal', 'Lock', 'Canal Lock', 'Aqueduct'],
  },
  {
    id: 'tower', name: 'Fire lookout tower', group: 'History & buildings',
    f: [['M5.2 3.1h13.6l-1.5 2.2h-1v2.2h1.1v2.1H6.6V7.5h1.1V5.3h-1ZM9.5 5.3v2.2h5V5.3ZM6.6 10.4h10.8v1.5H6.6ZM8.9 12.4h1.7l-1.2 4.1h4.2l-1.2-4.1h1.7l2.6 9h-1.8l-.6-2.1H8.7l-.6 2.1H6.3ZM9.2 17.9h5.6l.4 1.4H8.8ZM4.4 21.4h15.2v1.5H4.4Z', GLYPH.wood]],
    tags: ['building', 'fire lookout', 'watchtower', 'historic'],
    sym: ['Tower', 'Lookout', 'Fire Tower', 'Fire Lookout', 'Lookout Tower', 'Observation Tower'],
  },
  {
    id: 'ruins', name: 'Ghost town / ruins', group: 'History & buildings',
    d: ['M3 21V11l4-3v4l4-3v5l4-4v4l3-2v9', 'M2 21h20'],
    tags: ['building', 'ghost town', 'abandoned', 'derelict', 'historic', 'store', 'shop', 'business',
      'boarded', 'condemned', 'vacant', 'closed', 'empty', 'ruin', 'house', 'decay'],
    sym: ['Ghost Town', 'Ruins', 'Ruin', 'Abandoned Town', 'Abandoned', 'Abandoned Building',
      'Abandoned Business', 'Derelict', 'Derelict Building', 'Boarded Up', 'Condemned', 'Vacant',
      'Out of Business'],
  },
  {
    id: 'historic', name: 'Historic site', group: 'History & buildings',
    d: ['M3 20h18', 'M5 20V9l7-5 7 5v11', 'M9 20v-6h6v6'],
    tags: ['building', 'landmark', 'heritage', 'monument', 'museum'],
    sym: ['Building', 'Historic', 'Historic Site', 'Landmark', 'Courthouse'],
  },
  {
    id: 'house', name: 'House', group: 'History & buildings',
    d: ['M3 12 12 4l9 8', 'M5 10.5V21h14V10.5', 'M10 21v-5h4v5', 'M17 5v3.5'],
    tags: ['building', 'home', 'residence', 'farmhouse', 'dwelling'],
    sym: ['House', 'Home', 'Residence', 'Farmhouse'],
  },
  {
    id: 'industry', name: 'Industrial heritage', group: 'History & buildings',
    d: ['M3 21V10l5 3v-3l5 3v-3l5 3v8', 'M2 21h20', 'M4 10V4h3v7'],
    tags: ['building', 'factory', 'mill', 'plant', 'works', 'furnace', 'mining', 'quarry', 'shaft', 'adit',
      'industry', 'mine', 'heritage'],
    sym: ['Industry', 'Factory', 'Mill', 'Plant', 'Industrial', 'Furnace', 'Works', 'Mine', 'Mining'],
  },
  {
    id: 'lighthouse', name: 'Lighthouse', group: 'History & buildings',
    d: ['M9 21l1.5-11h3L15 21', 'M8 10h8', 'M10 10V6h4v4', 'M6 21h12', 'M2.5 8h3.5', 'M18 8h3.5', 'M9.8 15.5h4.4'],
    tags: ['building', 'beacon', 'light', 'water', 'coast'],
    sym: ['Lighthouse', 'Light', 'Beacon'],
  },
  {
    id: 'military', name: 'Military heritage', group: 'History & buildings',
    d: ['M12 3 4 6v6c0 4.5 3.5 7.6 8 9 4.5-1.4 8-4.5 8-9V6l-8-3Z'],
    f: ['M12 8l1.2 2.4 2.6.4-1.9 1.8.5 2.6L12 14l-2.4 1.2.5-2.6-1.9-1.8 2.6-.4L12 8Z'],
    tags: ['building', 'fort', 'base', 'armory', 'battlefield', 'cannon', 'artillery', 'civil war',
      'historic', 'heritage'],
    sym: ['Military', 'Fort', 'Base', 'Armory', 'Battlefield', 'Bunker', 'Cannon', 'Artillery',
      'Gun Emplacement'],
  },
  {
    id: 'monument', name: 'Monument', group: 'History & buildings',
    f: [['M12 1.4 14.9 6.6V17H9.1V6.6Z', GLYPH.stone], ['M6.8 17.8h10.4v1.8H6.8ZM4.4 20.2h15.2v2.2H4.4Z', GLYPH.ink]],
    tags: ['monument', 'obelisk', 'memorial', 'statue', 'historic'],
    sym: ['Monument', 'Memorial', 'Statue'],
  },
  {
    id: 'museum', name: 'Museum', group: 'History & buildings',
    f: [['M12 1.8 23 8.2H1ZM3.4 9.8h2.8v9.2H3.4Zm4.8 0H11v9.2H8.2Zm4.8 0h2.8v9.2H13Zm4.8 0h2.8v9.2h-2.8Z', GLYPH.stone], ['M1.6 19.6h20.8v2.6H1.6Z', GLYPH.ink]],
    tags: ['museum', 'gallery', 'exhibit', 'visitor center', 'historic'],
    sym: ['Museum', 'Interpretive Exhibit', 'Gallery', 'Exhibit'],
  },
  {
    id: 'shipwreck', name: 'Shipwreck', group: 'History & buildings',
    f: [['M1.6 17.4c3.2-1.4 5.9-1.4 9.1 0 3.2 1.4 6.7 1.4 10.9 0v3.4c-4.2 1.4-7.7 1.4-10.9 0-3.2-1.4-5.9-1.4-9.1 0Z', GLYPH.water], ['M11.6 1.6 14 2.4l-2.2 6.4 6.4-1.8 2 5.6c-4 3.4-8.6 4.6-13.8 3.4L3.8 6.2l5.6-1.6Z', GLYPH.wood]],
    tags: ['shipwreck', 'wreck', 'boat', 'water'],
    sym: ['Shipwreck', 'Wreck'],
  },
  /* ------------------------------------------------------ scenery & nature */
  {
    id: 'beach', name: 'Beach', group: 'Scenery & nature',
    f: [['M12 2.6c-5.2 0-9.4 3.4-9.4 7.6.9-1 1.9-1.5 3.1-1.5s2.2.5 3.1 1.5c.9-1 1.9-1.5 3.2-1.5s2.3.5 3.2 1.5c.9-1 1.9-1.5 3.1-1.5s2.2.5 3.1 1.5c0-4.2-4.2-7.6-9.4-7.6Z', GLYPH.flame], ['M11.1 9.6h1.8v10.2a2.4 2.4 0 0 0 4.8 0h1.8a4.2 4.2 0 0 1-8.4 0Z', GLYPH.ink]],
    tags: ['beach', 'shore', 'sand', 'swimming', 'water'],
    sym: ['Beach Access', 'Beach', 'Shore'],
  },
  {
    id: 'bird', name: 'Birding', group: 'Scenery & nature',
    f: [['M1.8 16c2.6-4.8 5.6-6.2 9-4.4l1.2.7 1.2-.7c3.4-1.8 6.4-.4 9 4.4-2.4-2.5-5-2.9-7.8-1.3L12 16.2l-2.4-1.5c-2.8-1.6-5.4-1.2-7.8 1.3Zm10.4-9c1.5-2.7 3.3-3.5 5.3-2.5l.7.4.7-.4c2-1 3.8-.2 5.3 2.5-1.4-1.4-2.9-1.6-4.6-.7l-1.4.8-1.4-.8c-1.7-.9-3.2-.7-4.6.7Z', GLYPH.ink]],
    tags: ['bird', 'birding', 'birdwatching', 'wildlife', 'recreation'],
    sym: ['Birding Wildlife Viewing', 'Birding', 'Birdwatching', 'Waterfowl'],
  },
  {
    id: 'cave', name: 'Cave', group: 'Scenery & nature',
    d: ['M3 20V13a9 9 0 0 1 18 0v7', 'M9 20v-4a3 3 0 0 1 6 0v4'],
    tags: ['cavern', 'karst', 'grotto', 'recreation'],
    sym: ['Cave'],
  },
  {
    id: 'forest', name: 'Forest', group: 'Scenery & nature',
    f: [['M12 1.6 8.1 7.4h1.6L6.5 12h1.9l-4 5.8h6.5v4.6h2.2v-4.6h6.5l-4-5.8h1.9l-3.2-4.6h1.6Z', GLYPH.leaf]],
    sym: ['Forest', 'Park', 'Tree'],
  },
  {
    id: 'viewpoint', name: 'Overlook', group: 'Scenery & nature',
    d: ['M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'],
    tags: ['view', 'vista', 'scenic', 'overlook', 'landscape', 'recreation'],
    sym: ['Scenic Area', 'Overlook', 'Viewpoint', 'Vista', 'Scenic', 'Scenic View', 'Scenery', 'Landscape', 'View'],
  },
  {
    id: 'photo', name: 'Photo spot', group: 'Scenery & nature',
    d: ['M3 8h4l2-3h6l2 3h4v12H3V8Z', 'M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z'],
    tags: ['camera', 'picture', 'photography'],
    sym: ['Photo', 'Camera'],
  },
  {
    id: 'peak', name: 'Summit', group: 'Scenery & nature',
    f: [['M12 2.4 22.6 21.6H1.4ZM12 7.4 8.2 13.6c2.5 1.3 5.1 1.3 7.6 0Z', GLYPH.stone]],
    tags: ['summit', 'mountain', 'high point', 'recreation'],
    sym: ['Summit', 'Peak', 'Mountain'],
  },
  {
    id: 'waterfall', name: 'Waterfall', group: 'Scenery & nature',
    f: [['M2.4 2.6h19.2v2.6c-2.4.9-4.6.7-7-.3-2.8-1.2-5.4-1.2-8.1-.1-1.3.5-2.6.7-4.1.5ZM6.2 6.6h2.1l-.4 9.6H5.8Zm4.7-.2h2.2l.1 9.8h-2.3Zm4.7.4h2.1l.5 9.4h-2.3ZM2 17.8c3.2-1.5 5.9-1.5 9.1 0 3.2 1.5 6.7 1.5 10.9 0v3.6c-4.2 1.5-7.7 1.5-10.9 0-3.2-1.5-5.9-1.5-9.1 0Z', GLYPH.water]],
    tags: ['water', 'falls', 'cascade', 'cataract'],
    sym: ['Waterfall', 'Falls', 'Cascade'],
  },
  {
    id: 'flower', name: 'Wildflowers', group: 'Scenery & nature',
    f: [['M12 1.8c1.9 0 3.1 1.4 2.9 3.2 1.6-1 3.4-.6 4.3 1s.3 3.4-1.3 4.3c1.6.9 2.2 2.7 1.3 4.3s-2.7 2-4.3 1c.2 1.8-1 3.2-2.9 3.2s-3.1-1.4-2.9-3.2c-1.6 1-3.4.6-4.3-1s-.3-3.4 1.3-4.3c-1.6-.9-2.2-2.7-1.3-4.3s2.7-2 4.3-1C8.9 3.2 10.1 1.8 12 1.8Zm0 6.2a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2Z', GLYPH.ember], ['M11.2 17.8h1.6v4.6h-1.6Zm-.6 1.4c-1.6-1.6-3.3-2.1-5.1-1.4.7 2 2.4 2.8 5.1 2.6Z', GLYPH.leaf]],
    tags: ['flower', 'wildflower', 'bloom', 'meadow', 'recreation'],
    sym: ['Flower Viewing', 'Wildflowers', 'Flowers'],
  },
  {
    id: 'wildlife', name: 'Wildlife', group: 'Scenery & nature',
    f: [['M18.6 3.2c.1-.6 1-.5 1 .1l-.1 2.4 1.5-1.6c.4-.5 1.1.2.8.7l-1.9 2.4c-.3.4-.8.6-1.3.5l-1.1-.2-1 2.5c1.6 1 2.6 2.7 2.6 4.7 0 1.2-.4 2.4-1 3.3v3.6c0 .6-.4 1-1 1s-1-.4-1-1v-2.2c-.8.4-1.7.6-2.6.6h-2.7l-.6 2.4c-.1.5-.7.9-1.2.7-.5-.1-.9-.7-.7-1.2l.5-2h-1.6l-.6 2.4c-.1.5-.7.9-1.2.7-.5-.1-.9-.7-.7-1.2l.7-2.7c-1.6-1-2.6-2.7-2.6-4.6 0-3.2 2.9-5.6 6.4-5.6h4l1.1-2.8-1.3-1.9c-.4-.5.4-1.1.8-.6l1.4 1.7Z', GLYPH.wood]],
    tags: ['animal', 'bear', 'viewing'],
    sym: ['Animal', 'Wildlife', 'Hunting Area', 'Bear Viewing', 'Bear'],
  },
  /* -------------------------------------------------------------- services */
  {
    id: 'dump', name: 'Dump station', group: 'Services',
    f: [['M6.4 15.2h11.2a2.7 2.7 0 0 1 0 5.4H6.4a2.7 2.7 0 0 1 0-5.4ZM8.2 10.4h7.6a2 2 0 0 1 0 4H8.2a2 2 0 0 1 0-4ZM10.3 6.2h3.4a1.7 1.7 0 0 1 0 3.4h-3.4a1.7 1.7 0 0 1 0-3.4ZM12.6 2.4c.6 1.2 1.6 1.8 1.6 2.9h-4.3c.2-1.3 1.5-1.6 2.7-2.9Z', GLYPH.wood]],
    sym: ['Dump Station'],
  },
  {
    id: 'ev', name: 'EV charging', group: 'Services',
    f: [['M5.6 3.6a3 3 0 0 1 3-3h6.8a3 3 0 0 1 3 3v18.8H5.6Z', GLYPH.ink], ['M13.4 5.4H9.8l-2.6 6.6h2.8l-.9 4.8 5-7.2h-3Z', GLYPH.spark]],
    tags: ['ev', 'electric', 'charging', 'charger', 'car'],
    sym: ['Electric Car Charging', 'EV Charging', 'Charging Station'],
  },
  {
    id: 'firstaid', name: 'First aid', group: 'Services',
    f: [['M9.3 2.8h5.4v6.5h6.5v5.4h-6.5v6.5H9.3v-6.5H2.8V9.3h6.5Z', GLYPH.aid]],
    tags: ['medical', 'asylum', 'sanatorium', 'clinic', 'hospital'],
    sym: ['Medical Facility', 'First Aid', 'Hospital', 'Medical', 'Clinic', 'Asylum', 'Sanatorium'],
  },
  {
    id: 'food', name: 'Food', group: 'Services',
    f: [['M5.4 2.2h1.8v5.4h1.2V2.2h1.8v5.4h1.2V2.2h1.8v6.4c0 1.4-.9 2.4-2.2 2.7v10.5H7.6V11.3c-1.3-.3-2.2-1.3-2.2-2.7ZM16.6 2c1.9 1.5 2.8 3.8 2.8 6.9 0 1.9-.7 3.2-1.9 3.8v9.1h-2.2V12.7c-1.1-.6-1.7-1.8-1.7-3.6C13.6 5.9 14.7 3.4 16.6 2Z', GLYPH.ink]],
    tags: ['food', 'restaurant', 'cafe', 'diner', 'eat', 'services'],
    sym: ['Food Service', 'Restaurant', 'Cafe', 'Food'],
  },
  {
    id: 'fuel', name: 'Fuel', group: 'Services',
    d: ['M4 21V5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v16', 'M3 21h11', 'M4 10h9', 'M13 8h3l2 2v7a2 2 0 0 0 2-2v-6l-2-3'],
    sym: ['Gas Station', 'Fuel'],
  },
  {
    id: 'mechanic', name: 'Mechanic', group: 'Services',
    d: ['M15.5 3.5a5 5 0 0 0-6.2 6.7L3 16.5 7.5 21l6.3-6.3a5 5 0 0 0 6.7-6.2l-3.2 3.2-2.8-.7-.7-2.8 3.2-3.2Z'],
    tags: ['towing', 'tow', 'wrecker', 'repair', 'air', 'tires'],
    sym: ['Car Repair', 'Mechanic', 'Towing', 'Air', 'Tire'],
  },
  {
    id: 'signal', name: 'Phone / cell signal', group: 'Services',
    d: ['M14.8 11.4V9.2', 'M17.9 11.4V6.2', 'M21 11.4V3'],
    f: [['M3.08 10.46c1.18-.5 2.23-.12 2.85 1.05l.87 1.61c.56 1.05.31 1.98-.68 2.6l-.19.12c.56 1.18 1.43 2.05 2.6 2.6l.12-.19c.62-.99 1.55-1.24 2.6-.68l1.61.87c1.18.62 1.55 1.67 1.05 2.85-.43.93-1.24 1.43-2.42 1.43-4.03 0-9.36-5.33-9.36-9.36 0-1.18.5-1.98 1.43-2.42Z', GLYPH.ink]],
    tags: ['cell', 'phone', 'reception', 'tower', 'telephone', 'call', 'emergency', 'services', 'wifi',
      'wi-fi', 'internet', 'wireless'],
    sym: ['Cell Tower', 'Signal', 'Cell Signal', 'Telephone', 'Phone', 'Emergency Telephone', 'Wi-Fi', 'WiFi',
      'Wireless Internet', 'Internet'],
  },
  {
    id: 'ranger', name: 'Ranger / info', group: 'Services',
    d: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 11v6'],
    f: ['M12 8.4a1.15 1.15 0 1 0 0-2.3 1.15 1.15 0 0 0 0 2.3Z'],
    tags: ['visitor', 'center', 'entrance', 'information'],
    sym: ['Information', 'Ranger Station', 'Info', 'Visitor Center', 'Entrance Station'],
  },
  {
    id: 'restroom', name: 'Restroom', group: 'Services',
    d: ['M8 21v-6H6l2-6h3l1.5 4', 'M16.5 21v-5h2l-2-6h-2', 'M12 3v18'],
    f: ['M8.5 7.2a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2Z', 'M16 7.2a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2Z'],
    sym: ['Restroom', 'Toilet', 'Restrooms'],
  },
  {
    id: 'shower', name: 'Shower', group: 'Services',
    d: ['M3 3.2h5.2a3.8 3.8 0 0 1 3.8 3.8v1.8', ['M8.2 15.6l-1 3', GLYPH.water], ['M12 15.6v3.6', GLYPH.water], ['M15.8 15.6l1 3', GLYPH.water], ['M10 20.6l-.3 1', GLYPH.water], ['M14 20.6l.3 1', GLYPH.water]],
    f: [['M9.6 8.6h4.8l2.8 4.2H6.8Z', GLYPH.ink]],
    sym: ['Shower'],
  },
  {
    id: 'store', name: 'Store / supplies', group: 'Services',
    d: ['M3 7h18l-1.5 4H4.5L3 7Z', 'M5 11v9h14v-9', 'M9 20v-5h6v5'],
    sym: ['Shopping Center', 'Store', 'Convenience Store', 'Grocery'],
  },
  /* -------------------------------------------------------- transportation */
  {
    id: 'airport', name: 'Airfield', group: 'Transportation',
    f: [['M12 1.4c1.1 0 2 1.3 2 3v4.9l8.4 5v2.7L14 14.4v4.8l2.6 2v1.9L12 21.7l-4.6 1.4v-1.9l2.6-2v-4.8l-8.4 2.6v-2.7l8.4-5V4.4c0-1.7.9-3 2-3Z', GLYPH.stoneDark]],
    tags: ['airport', 'airfield', 'airstrip', 'plane', 'landing'],
    sym: ['Airport', 'Airfield', 'Airstrip', 'Sea Plane'],
  },
  {
    id: 'bridge', name: 'Bridge', group: 'Transportation', also: ['Getting there'],
    d: ['M2 9h20', 'M3 9v10', 'M21 9v10', 'M3 15c4.5-5 13.5-5 18 0'],
    tags: ['crossing', 'span', 'trestle', 'viaduct'],
    sym: ['Bridge', 'Trestle Bridge', 'Truss'],
  },
  {
    id: 'covered-bridge', name: 'Covered bridge', group: 'Transportation',
    d: ['M2 11h20', 'M3 11v9', 'M21 11v9', 'M3 17c4.5-4.6 13.5-4.6 18 0', 'M1.8 11 12 3.6 22.2 11'],
    tags: ['bridge', 'crossing', 'historic', 'timber', 'kissing bridge'],
    sym: ['Covered Bridge'],
  },
  {
    id: 'ferry', name: 'Ferry', group: 'Transportation',
    f: [['M1.6 18.8c3.2-1.4 5.9-1.4 9.1 0 3.2 1.4 6.7 1.4 10.9 0v3.2c-4.2 1.4-7.7 1.4-10.9 0-3.2-1.4-5.9-1.4-9.1 0Z', GLYPH.water], ['M2.4 12.6h19.2l-2.4 5.4H4.8Zm4.4-8.4h8.4v2.8h2.4v4.2H6.8V7h2.2V4.2Zm2.2 2.8h4V6.4h-4Z', GLYPH.wood]],
    tags: ['ferry', 'crossing', 'boat', 'water'],
    sym: ['Vehicle Ferry', 'Ferry', 'Passenger Ferry'],
  },
  {
    id: 'ford', name: 'Ford', group: 'Transportation',
    d: ['M8 2.5v5', 'M16 2.5v5', 'M8 16.5v5', 'M16 16.5v5', ['M2.5 10.6c1.6-1.2 3.1-1.2 4.6 0s3.1 1.2 4.6 0 3.1-1.2 4.6 0 3.1 1.2 4.6 0', GLYPH.water], ['M2.5 14.4c1.6-1.2 3.1-1.2 4.6 0s3.1 1.2 4.6 0 3.1-1.2 4.6 0 3.1 1.2 4.6 0', GLYPH.water]],
    tags: ['water', 'crossing', 'creek', 'stream', 'river'],
    sym: ['Ford', 'Crossing'],
  },
  {
    id: 'railroad', name: 'Railroad', group: 'Transportation', also: ['Getting there'],
    d: ['M7 3v18', 'M17 3v18', 'M5 7h14', 'M5 12h14', 'M5 17h14'],
    tags: ['rail', 'railway', 'train', 'trestle', 'depot', 'grade', 'station', 'crossing', 'crossbuck'],
    sym: ['Railroad', 'Railway', 'Rail', 'Trestle', 'Track', 'Rail Station', 'Train Station', 'Depot',
      'Metro Station', 'Train', 'Station', 'Railroad Crossing', 'RR Xing', 'Grade Crossing', 'Crossbuck'],
  },
  {
    id: 'road', name: 'Road', group: 'Transportation', also: ['Getting there'],
    d: ['M4 21 9 3h6l5 18', 'M12 6v3', 'M12 12v3', 'M12 18v3'],
    tags: ['highway', 'byway', 'alignment', 'turnpike', 'route', 'junction'],
    sym: ['Road', 'Highway', 'Old Road', 'Alignment', 'Byway', 'Junction',
      'Intersection'],
  },
  {
    id: 'tunnel', name: 'Tunnel', group: 'Transportation',
    d: ['M3 21V12a9 9 0 0 1 18 0v9', 'M2 21h20', 'M7 21v-8a5 5 0 0 1 10 0v8'],
    tags: ['portal', 'bore', 'underpass', 'railroad'],
    sym: ['Tunnel', 'Portal', 'Underpass'],
  },
  /* ----------------------------------------------------------------- water */
  {
    id: 'paddle', name: 'Canoe / kayak', group: 'Water',
    f: [['M1.4 10.6c1.2 5.8 5.2 8.8 10.6 8.8s9.4-3 10.6-8.8c-2.6 2.9-6.4 4.3-10.6 4.3S4 13.5 1.4 10.6Z', GLYPH.wood], ['M8.6 12.6 7.4 11.4 14.4 4.9 15.6 6.1ZM16 6.6 14 4.4 17.5 1.1 19.5 3.3Z', GLYPH.ink]],
    tags: ['canoe', 'kayak', 'paddle', 'water', 'recreation'],
    sym: ['Canoe Access', 'Kayaking', 'Canoe', 'Kayak', 'Paddling'],
  },
  {
    id: 'fishing', name: 'Fishing', group: 'Water',
    f: [['M2.4 12c4.1-5.8 10.5-5.8 14.6 0-4.1 5.8-10.5 5.8-14.6 0ZM7.4 10.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8ZM17.6 12 21.9 8.3c.4-.3 1.1 0 1.1.5v6.4c0 .5-.7.8-1.1.5Z', GLYPH.water]],
    tags: ['fish', 'angling', 'pier', 'hatchery', 'ladder', 'water', 'recreation'],
    sym: ['Fishing Area', 'Fishing', 'Fishing Pier', 'Fish Hatchery', 'Fish Ladder'],
  },
  {
    id: 'geyser', name: 'Geyser', group: 'Water',
    f: [['M12 1.8c1.7 0 3.1 1.1 3.5 2.6a3 3 0 0 1 2.2 5.4H6.3a3 3 0 0 1 2.2-5.4C8.9 2.9 10.3 1.8 12 1.8ZM10.5 11h3l.9 7.2H9.6Z', GLYPH.water], ['M2.4 22c.9-2.6 4.7-4.2 9.6-4.2s8.7 1.6 9.6 4.2Z', GLYPH.stone]],
    tags: ['geyser', 'thermal', 'water'],
    sym: ['Geyser', 'Thermal'],
  },
  {
    id: 'marina', name: 'Marina / boat launch', group: 'Water',
    f: [['M1.6 18.8c3.2-1.4 5.9-1.4 9.1 0 3.2 1.4 6.7 1.4 10.9 0v3.2c-4.2 1.4-7.7 1.4-10.9 0-3.2-1.4-5.9-1.4-9.1 0Z', GLYPH.water], ['M12.8 1.6 19.4 13h-6.6Zm-1.6 3.6V13H5.6ZM3 14.6h18l-2.4 4.2H5.4Z', GLYPH.ink]],
    tags: ['marina', 'harbor', 'dock', 'sail', 'boat', 'ramp', 'launch', 'water', 'recreation'],
    sym: ['Marina', 'Harbor', 'Harbour', 'Dock', 'Sailing', 'Boat Launch', 'Boat Ramp', 'Boating', 'Boat'],
  },
  {
    id: 'spring', name: 'Spring / hot spring', group: 'Water',
    d: ['M7.5 13c-1.5-1.5-1.5-3 0-4.5s1.5-3 0-4.5', 'M12 13c-1.5-1.5-1.5-3 0-4.5s1.5-3 0-4.5', 'M16.5 13c-1.5-1.5-1.5-3 0-4.5s1.5-3 0-4.5'],
    f: [['M2.4 15.4h19.2c0 3.4-4.3 6.2-9.6 6.2s-9.6-2.8-9.6-6.2Z', GLYPH.water]],
    tags: ['water', 'seep', 'source', 'hot spring', 'thermal'],
    sym: ['Spring', 'Hot Spring'],
  },
  {
    id: 'swimming', name: 'Swimming', group: 'Water',
    f: [['M1.6 16.4c3.2-1.5 5.9-1.5 9.1 0 3.2 1.5 6.7 1.5 10.9 0v3.4c-4.2 1.5-7.7 1.5-10.9 0-3.2-1.5-5.9-1.5-9.1 0Z', GLYPH.water], ['M7.4 4.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8ZM3.6 12.2h9.6l6.6-5.4 1.6 1.9-7.6 6.2H3.6Z', GLYPH.ink]],
    tags: ['swim', 'beach', 'water', 'recreation'],
    sym: ['Swimming', 'Swim Area', 'Wading', 'Swim'],
  },
  {
    id: 'water', name: 'Water source', group: 'Water',
    f: [['M12 2.4c4.5 6 7 9.1 7 12a7 7 0 0 1-14 0c0-2.9 2.5-6 7-12ZM9.5 11.8a3.1 3.1 0 0 0 2.7 4.8 3.7 3.7 0 0 1-2.7-4.8Z', GLYPH.water]],
    sym: ['Drinking Water', 'Water Source', 'Water'],
  },
  ...PARK_SIGNS,
];

export const DEFAULT_PIN_ICON = 'pin';

const BY_ID = new Map(PIN_ICONS.map((icon) => [icon.id, icon]));

export function getPinIcon(id) {
  return BY_ID.get(resolvePinIconId(id)) || BY_ID.get(DEFAULT_PIN_ICON);
}

/**
 * The drawn icon a retired park sign became, if it was one.
 *
 * Used when a saved pin is opened so the editor selects the icon actually on
 * the map rather than showing nothing selected, and when a pin is written back
 * so the retired id is not carried forward for ever.
 */
export function resolvePinIconId(id) {
  // Followed to the end, since an icon a park sign was retired into can be
  // retired in its turn. Bounded, so a mistake in the table cannot hang a page.
  let current = id;
  for (let hop = 0; hop < 5 && RETIRED_ICONS[current]; hop += 1) current = RETIRED_ICONS[current];
  return current;
}

/**
 * The colour a pin wears: its own, else ink.
 *
 * Its own means the colour on the pin - chosen in the editor, or carried in
 * from GaiaGPS, where a person may have coloured every visited tower blue.
 * Nothing else decides it: not the symbol, not the folder. One function so
 * the five places that draw a pin agree.
 */
export function pinColorFor(props = null, fallback = PIN_INK) {
  // Snapped to the palette, so an old or imported color is drawn as the
  // palette color nearest it - always one dark enough to carry white.
  return shownColor(props?.color) || fallback;
}

/**
 * Words that stand for a family of symbols.
 *
 * Typing "building" should not have to match the word "building": it should
 * bring back the house, the church, the mill and the courthouse. So the query
 * is expanded rather than the icons being tagged with every word somebody
 * might reach for - one table here beats forty lists spread through the set.
 */
export const ICON_SYNONYMS = {
  building: ['building', 'house', 'home', 'church', 'chapel', 'school', 'hospital', 'industry',
    'factory', 'mill', 'historic', 'ruin', 'cabin', 'lodging', 'tower', 'lighthouse', 'museum',
    'library', 'store', 'shelter', 'station', 'office', 'theater', 'stable', 'cemetery',
    'abandoned', 'visitor', 'ranger', 'amphitheater'],
  abandoned: ['abandoned', 'ruin', 'ghost', 'derelict', 'vacant', 'decay', 'shipwreck'],
  historic: ['historic', 'monument', 'museum', 'statue', 'cannon', 'ruin', 'cemetery', 'covered',
    'stagecoach', 'shipwreck', 'tower', 'mine', 'mill'],
  water: ['water', 'lake', 'river', 'falls', 'waterfall', 'spring', 'ford', 'fishing', 'boat',
    'marina', 'canal', 'dam', 'swim', 'kayak', 'canoe', 'raft', 'pier', 'lighthouse', 'ferry',
    'tidepool', 'wading', 'whale', 'waterfowl', 'fish'],
  recreation: ['trail', 'hike', 'camp', 'ski', 'golf', 'climb', 'fish', 'swim', 'bicycle', 'bike',
    'horse', 'playground', 'sled', 'skating', 'boat', 'kayak', 'raft', 'picnic', 'viewing',
    'hunting', 'caving', 'star', 'scenic', 'snowmobile'],
  rail: ['rail', 'train', 'railroad', 'tunnel', 'trestle', 'depot', 'station', 'crossing'],
  road: ['road', 'highway', 'byway', 'bridge', 'tunnel', 'ford', 'gate', 'parking', 'four'],
  danger: ['hazard', 'falling', 'rattlesnake', 'construction', 'emergencies', 'private', 'steep',
    'obstacle', 'locked'],
  food: ['food', 'store', 'picnic', 'coffee', 'restaurant', 'supplies', 'snack'],
  sleep: ['lodging', 'cabin', 'camp', 'tent', 'shelter', 'trailer', 'campsite'],
  car: ['fuel', 'gas', 'mechanic', 'air', 'parking', 'towing', 'charging', 'dump', 'rv'],
};

/**
 * Every word a search should be able to find one icon by.
 *
 * Words, not one long string: matching a raw substring made "rail" find every
 * ski *trail*, which is the kind of result that teaches somebody the search
 * does not work. A term matches a word it starts - so "build" finds
 * "building" and "rail" finds "railroad", and neither finds "trail".
 */
const haystack = (icon) => [icon.id, icon.name, icon.group, ...(icon.also || []), ...(icon.tags || []), ...(icon.sym || [])]
  .join(' ').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/**
 * The icons a typed query should offer, in the order the picker shows them.
 *
 * Every typed word has to match (so "covered bridge" is narrower than either
 * word alone), and a word matches if it or any of its synonyms appears. A
 * name that starts with the query sorts first, because somebody typing "camp"
 * means the campsite before the campfire ring.
 */
export function searchPinIcons(query, icons = PIN_ICONS) {
  const words = String(query || '').toLowerCase().replace(/[-_]+/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length) return [];

  const matches = icons.filter((icon) => {
    const text = haystack(icon);
    return words.every((word) => [word, ...(ICON_SYNONYMS[word] || [])]
      .some((term) => text.some((held) => held.startsWith(term))));
  });

  const first = words[0];
  const rank = (icon) => {
    const name = icon.name.toLowerCase();
    if (name === first) return 0;
    if (name.startsWith(first)) return 1;
    if (name.includes(first)) return 2;
    return 3;
  };
  return matches.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

export function pinIconGroups() {
  const groups = new Map();
  for (const icon of PIN_ICONS) {
    for (const group of [icon.group, ...(icon.also || [])]) {
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(icon);
    }
  }
  // Basic first, since the plain pin is where most people start; everything
  // else A to Z, groups and the symbols in them, so a list of seventy is
  // somewhere you can find your way by the alphabet.
  const byName = (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true });
  const names = [...groups.keys()].sort((a, b) => (a === 'Basic' ? -1 : b === 'Basic' ? 1 : a.localeCompare(b, 'en')));
  return new Map(names.map((name) => [name, groups.get(name).sort(byName)]));
}

/**
 * GPX <sym> and KML icon names, lowercased, mapped to our icon ids.
 *
 * GaiaGPS and Garmin both write a free-text symbol name on every waypoint. It
 * is the only styling hint most GPX files carry, so honouring it means an
 * import arrives already looking right instead of as a field of identical dots.
 */
/**
 * "Fire-Lookout", "fire_lookout" and "Fire Lookout" are one name. Gaia writes
 * the hyphenated form; a person types the spaced one; the table holds it once.
 */
const plainName = (name) => String(name || '').trim().toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');

/*
 * Names that used to have a symbol of their own and are plain pins since 1.1.
 *
 * Held here rather than on the pin's own list so searching the picker for
 * "school" does not offer the plain pin as if it were a school - but held,
 * because without them the loose match below sends "House" to the
 * lighthouse.
 */
const PLAIN_PIN_NAMES = [
  'School', 'Schoolhouse', 'College', 'University', 'Academy', 'Bus Stop', 'Bus', 'Shuttle',
  'Transit', 'Star Gazing', 'Dark Sky', 'Astronomy', 'Pass', 'Gap', 'Saddle', 'Trailhead',
  'Trail Head', 'Trail', 'Recreation', 'Recreation Area',
];

const SYMBOL_LOOKUP = (() => {
  const lookup = new Map();
  for (const icon of PIN_ICONS) {
    for (const name of icon.sym || []) lookup.set(plainName(name), icon.id);
  }
  for (const name of PLAIN_PIN_NAMES) lookup.set(plainName(name), DEFAULT_PIN_ICON);
  return lookup;
})();

/**
 * Best icon for a source symbol name. Falls back to a loose word match before
 * giving up, since exporters vary ("Campground" / "Camp Area" / "campsite").
 */
/**
 * Gaia lets a pin be an emoji, and writes it as "emoji-" plus the character.
 * The handful that mean a place here are named; the rest resolve to nothing
 * and keep their emoji as the symbol text beside the plain pin.
 */
const EMOJI_ICONS = new Map([
  ['\u{1F3ED}', 'industry'],   // factory
  ['\u{1F3E5}', 'firstaid'],
  ['\u{1F3E0}', 'house'],
  ['\u{26EA}', 'church'],
  ['\u{1F3EB}', 'pin'],
  ['\u{1F309}', 'bridge'],
  ['\u{1F682}', 'railroad'],   // locomotive
  ['\u{1F6E4}', 'railroad'],   // railway track
  ['\u{1F6E3}', 'road'],
  ['\u{1F30A}', 'waterfall'],
  ['\u{2693}', 'lighthouse'],
  ['\u{1FAA6}', 'cemetery'],   // headstone
  ['\u{26FA}', 'tent'],
  ['\u{1F525}', 'campfire'],
  ['\u{1F3F0}', 'historic'],   // castle
  ['\u{1F3DA}', 'ruins'],      // derelict house
  ['\u{1F396}', 'military'],   // medal
  ['\u{1F6A7}', 'hazard'],
  ['\u{26F0}', 'peak'],
  ['\u{1F304}', 'viewpoint'],  // sunrise over mountains
]);

/*
 * What a pin is called, and what folder it is in, are evidence too.
 *
 * A GaiaGPS export gives every pin the same generic symbol, so the only thing
 * that tells one from another is what the person typed. These rules read that,
 * and they are deliberately a short explicit list rather than a general
 * word-match: a title is free text, and guessing at it wrongly across a whole
 * folder is worse than leaving the pins alone.
 *
 * Order matters. "Covered bridge" is a bridge, so it has to be asked first, or
 * every covered bridge becomes a plain one.
 */
const TITLE_RULES = [
  // "CB" on its own, or with a number after it - CB 12, CB-4 - is how covered
  // bridges get written down in the field. Guarded by word boundaries so it
  // does not fire on "CBS Tower" or a word that happens to contain the letters.
  { icon: 'covered-bridge', test: /\bcovered[\s-]*bridge\b|\bcb\b(?!\s*radio)/i },
  { icon: 'bridge', test: /\bbridges?\b/i },
];

/*
 * And what the folder says, for the pins whose own names say nothing.
 *
 * Weaker than a title on purpose: somebody who filed a covered bridge in
 * "Abandoned" meant it to be a covered bridge in the abandoned folder.
 */
const FOLDER_RULES = [
  { icon: 'ruins', test: /\babandoned\b/i },
];

const firstRule = (rules, text) => (text
  ? (rules.find((rule) => rule.test.test(text))?.icon || null)
  : null);

/** The icon a pin's own name calls for, or null if it says nothing useful. */
export function iconForTitle(title) {
  return firstRule(TITLE_RULES, String(title || '').trim());
}

/** The icon a folder's name calls for, for pins that have no better claim. */
export function iconForFolderName(name) {
  return firstRule(FOLDER_RULES, String(name || '').trim());
}

/**
 * Everything known about one pin, resolved to a single icon.
 *
 * The pin's own name first, then the symbol its source file carried, then the
 * folder it was filed in. Returns null when nothing has an opinion, which the
 * caller reads as "leave this pin as it is" rather than as "use the plain pin"
 * - a symbol somebody chose by hand must survive a re-match.
 */
export function iconForPin({ name, symbol, folderName } = {}) {
  return iconForTitle(name) || iconForSymbol(symbol) || iconForFolderName(folderName);
}

export function iconForSymbol(symbol) {
  const typed = String(symbol || '').trim().toLowerCase();
  if (!typed) return null;

  if (typed.startsWith('emoji-')) {
    // Variation selectors ride along with some emoji; the table has the bare character.
    const character = typed.slice('emoji-'.length).replace(/[\ufe0e\ufe0f]/g, '');
    return EMOJI_ICONS.get(character) || null;
  }
  const raw = plainName(typed);

  const exact = SYMBOL_LOOKUP.get(raw);
  if (exact) return exact;

  // Garmin writes things like "Flag, Blue"; take the part before the comma.
  const head = raw.split(',')[0].trim();
  if (head !== raw && SYMBOL_LOOKUP.has(head)) return SYMBOL_LOOKUP.get(head);

  /*
   * The longest alias that overlaps wins, not the first.
   *
   * Taking the first hit in table order sent "fire lookout" to the campfire,
   * because "fire" is listed before "lookout". The more of the reader's word
   * an alias accounts for, the more likely it is the one they meant.
   */
  let best = null;
  for (const [name, id] of SYMBOL_LOOKUP) {
    if (!(raw.includes(name) || name.includes(raw))) continue;
    if (!best || name.length > best.name.length) best = { name, id };
  }
  return best ? best.id : null;
}

/**
 * A path entry, which is either the path or the path and the colour to draw it.
 *
 * Written this way so an icon that wants no colour stays a list of strings -
 * most of them do, and a uniform `{d, colour}` shape would have added a
 * wrapper to a hundred and sixty glyphs to serve ten.
 */
const pathAndColour = (entry) => (Array.isArray(entry) ? entry : [entry, null]);

/*
 * A pin is a white symbol on a disc of its color, so a symbol is drawn in one
 * color. Detail that was drawn light on top of a shape - the sheet on the
 * lodging's bed, the bolt on the charger - would vanish as white on white, so
 * it is cut out instead and the disc shows through it. Anything darker than
 * this is part of the shape and is drawn white with the rest.
 */
const KNOCKOUT_LUMINANCE = 0.6;

const channel = (value) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** Whether a path's color marks it as detail to cut out of a one-color symbol. */
export function isKnockout(colour) {
  if (!colour) return false;
  const n = parseInt(String(colour).replace('#', ''), 16);
  if (!Number.isFinite(n)) return false;
  const luminance = 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
  return luminance > KNOCKOUT_LUMINANCE;
}

// Each one-color SVG with a cut-out gets its own mask, so two on a page never share one.
let maskCount = 0;

/**
 * Inline SVG markup for a UI button, sized to the caller's CSS.
 *
 * One color by default - currentColor, so the caller's CSS decides: white on
 * a pin mark, ink in a picker - with light detail cut out through a mask, as
 * on the map. `colors: true` draws the symbol in its own colors instead.
 */
export function pinIconSVG(id, { size = 20, stroke = 1.7, colors = false } = {}) {
  const icon = getPinIcon(id);
  if (!colors) return monoIconSVG(icon, { size, stroke });
  const strokes = (icon.d || []).map((entry) => {
    const [d, colour] = pathAndColour(entry);
    return `<path d="${d}"${colour ? ` stroke="${colour}"` : ''}/>`;
  }).join('');
  /*
   * even-odd, because the detail in a drawn symbol is a hole.
   *
   * A cabin's windows and a lookout's cab are subpaths inside the outline,
   * and under the default non-zero rule whether they punch through depends
   * on which way each was wound - which is invisible in the data and was
   * true by luck for the two that already had holes. Stating the rule makes
   * a hole a hole.
   */
  const fills = (icon.f || []).map((entry) => {
    const [d, colour] = pathAndColour(entry);
    return `<path d="${d}" fill="${colour || 'currentColor'}" fill-rule="evenodd" stroke="none"/>`;
  }).join('');
  // A 22-grid glyph sits one unit in from each edge of the 24 box.
  const shift = icon.grid && icon.grid !== 24 ? (24 - icon.grid) / 2 : 0;
  const body = shift ? `<g transform="translate(${shift} ${shift})">${strokes}${fills}</g>` : `${strokes}${fills}`;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor"`
    + ` stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

function monoIconSVG(icon, { size, stroke }) {
  const drawn = [];
  const cut = [];
  for (const entry of icon.d || []) {
    const [d, colour] = pathAndColour(entry);
    (isKnockout(colour) ? cut : drawn).push(isKnockout(colour) ? `<path d="${d}" stroke="#000"/>` : `<path d="${d}"/>`);
  }
  for (const entry of icon.f || []) {
    const [d, colour] = pathAndColour(entry);
    const knocked = isKnockout(colour);
    (knocked ? cut : drawn).push(`<path d="${d}" fill="${knocked ? '#000' : 'currentColor'}" fill-rule="evenodd" stroke="none"/>`);
  }
  let body = drawn.join('');
  if (cut.length) {
    maskCount += 1;
    const maskId = `pin-cut-${maskCount}`;
    body = `<mask id="${maskId}" maskUnits="userSpaceOnUse" x="-2" y="-2" width="28" height="28">`
      + `<rect x="-2" y="-2" width="28" height="28" fill="#fff" stroke="none"/>${cut.join('')}</mask>`
      + `<g mask="url(#${maskId})">${body}</g>`;
  }
  const shift = icon.grid && icon.grid !== 24 ? (24 - icon.grid) / 2 : 0;
  if (shift) body = `<g transform="translate(${shift} ${shift})">${body}</g>`;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor"`
    + ` stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/**
 * Rasterize one icon to an ImageData for map.addImage().
 *
 * Drawn in white, at `pixelRatio` scale, with light detail cut through to
 * transparent. It sits on a disc of the pin's color - every palette color is
 * dark enough to carry white - so one image serves a pin of any color.
 */

export function rasterizePinIcon(id, { size = 22, pixelRatio = 2 } = {}) {
  const icon = getPinIcon(id);
  const px = Math.round(size * pixelRatio);
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const scale = px / 24;
  ctx.scale(scale, scale);
  if (icon.grid && icon.grid !== 24) {
    const shift = (24 - icon.grid) / 2;
    ctx.translate(shift, shift);
  }
  ctx.strokeStyle = PIN_GLYPH;
  ctx.fillStyle = PIN_GLYPH;
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Drawn in order, so a cut-out removes only what was drawn before it.
  const draw = (colour, paint) => {
    ctx.globalCompositeOperation = isKnockout(colour) ? 'destination-out' : 'source-over';
    paint();
  };
  for (const entry of icon.d || []) {
    const [d, colour] = pathAndColour(entry);
    draw(colour, () => ctx.stroke(new Path2D(d)));
  }
  for (const entry of icon.f || []) {
    const [d, colour] = pathAndColour(entry);
    // Same rule as the SVG above, or the map image and the panel disagree.
    draw(colour, () => ctx.fill(new Path2D(d), 'evenodd'));
  }
  ctx.globalCompositeOperation = 'source-over';

  return ctx.getImageData(0, 0, px, px);
}

/** Map image id for an icon; kept in one place so layer specs and adds agree. */
export const pinImageId = (id) => `pin-${id}`;

/**
 * Register every icon as a map image. Safe to call again after a style change,
 * which discards all images.
 */
export function registerPinImages(map, { pixelRatio = 2 } = {}) {
  let added = 0;
  for (const icon of PIN_ICONS) {
    const imageId = pinImageId(icon.id);
    if (map.hasImage && map.hasImage(imageId)) continue;
    const data = rasterizePinIcon(icon.id, { pixelRatio });
    if (!data) continue;
    try {
      map.addImage(imageId, data, { pixelRatio });
      added++;
    } catch {
      // Already present, or the style was swapped mid-loop; neither is fatal.
    }
  }
  return added;
}
