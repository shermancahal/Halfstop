import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PIN_ICONS, PIN_INK, iconForSymbol, pinColorFor, getPinIcon, DEFAULT_PIN_ICON,
  searchPinIcons, pinIconGroups, GLYPH, pinIconSVG, resolvePinIconId, isKnockout,
} from '../assets/js/lib/pin-icons.js';

/*
 * The pin set is data other data depends on: ids are stored in saved folders
 * and aliases are how a GaiaGPS or Garmin symbol name lands on a picture.
 * A duplicate id would draw the wrong glyph for somebody's saved pins; an
 * alias shared by two icons would send the same word two places depending on
 * table order.
 */
test('pins: every id is unique and every icon can be drawn', () => {
  const ids = PIN_ICONS.map((icon) => icon.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate icon id');
  for (const icon of PIN_ICONS) {
    assert.ok(icon.name && icon.group, `${icon.id} needs a name and a group`);
    assert.ok((icon.d?.length || 0) + (icon.f?.length || 0) > 0, `${icon.id} has no paths`);
  }
});

test('pins: no two icons claim the same symbol name', () => {
  const owner = new Map();
  for (const icon of PIN_ICONS) {
    for (const alias of icon.sym || []) {
      const key = alias.toLowerCase();
      assert.ok(!owner.has(key) || owner.get(key) === icon.id,
        `"${alias}" is claimed by both ${owner.get(key)} and ${icon.id}`);
      owner.set(key, icon.id);
    }
  }
});

/*
 * The names GaiaGPS actually writes, from five real exports, and the ones a
 * person would type. Each has to land on the picture it means.
 */
test('pins: the names Gaia and people use land on the right picture', () => {
  const expect = {
    'fire-lookout': 'tower', 'Fire Tower': 'tower', 'lookout tower': 'tower',
    bridge: 'bridge', 'covered bridge': 'covered-bridge', 'covered-bridge': 'covered-bridge',
    'ghost-town': 'ruins', 'Ghost Town': 'ruins', abandoned: 'ruins',
    hospital: 'firstaid', house: 'house', factory: 'industry', industry: 'industry', mine: 'industry',
    military: 'military', cannon: 'military', school: 'pin', church: 'church', farm: 'barn', silo: 'barn', cemetery: 'cemetery',
    lighthouse: 'lighthouse', canal: 'dam', lock: 'dam', dam: 'dam',
    railroad: 'railroad', train: 'railroad', road: 'road', tunnel: 'tunnel', junction: 'road',
    waterfall: 'waterfall', falls: 'waterfall', scenic: 'viewpoint', hiking: 'hiking', trailhead: 'pin', 'star gazing': 'pin',
    water: 'water', campground: 'tent', 'hot spring': 'spring', geyser: 'geyser',
    telephone: 'signal', 'wi-fi': 'signal', 'cell tower': 'signal', motorcycle: 'nps-motor-bike-trail',
  };
  for (const [name, id] of Object.entries(expect)) {
    assert.equal(iconForSymbol(name), id, `"${name}" should be ${id}`);
  }
});

/*
 * On a pin the symbol is white on the pin's color, so the interface draws it
 * in one color - currentColor, which the pin mark's CSS makes white - and the
 * light detail that would vanish white-on-white is cut out instead.
 */
test('pins: the interface draws a symbol in one color, with light detail cut out', () => {
  for (const icon of PIN_ICONS) {
    const markup = pinIconSVG(icon.id);
    const named = [...markup.matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]{3,6})"/g)].map((m) => m[1].toLowerCase());
    // Only the mask's own black and white may be named; everything drawn is currentColor.
    for (const colour of named) assert.ok(colour === '#000' || colour === '#fff', `${icon.id} names ${colour}`);
  }
  const bed = pinIconSVG('lodging');
  assert.match(bed, /<mask id="pin-cut-\d+"/, 'the sheet on the bed is cut out');
  assert.match(bed, /mask="url\(#pin-cut-\d+\)"/);
  const charger = pinIconSVG('ev');
  assert.match(charger, /<mask/, 'the bolt on the charger is cut out');
  assert.notEqual(pinIconSVG('ev').match(/pin-cut-\d+/)[0], charger.match(/pin-cut-\d+/)[0], 'two copies never share a mask');
  assert.ok(!pinIconSVG('church').includes('<mask'), 'a symbol with nothing to cut out has no mask');
  assert.ok(isKnockout(GLYPH.shell) && isKnockout(GLYPH.spark) && isKnockout(GLYPH.white));
  assert.ok(!isKnockout(GLYPH.ember) && !isKnockout(GLYPH.wood) && !isKnockout(null));
});

test('pins: an emoji Gaia wrote resolves, and an unknown one resolves to nothing', () => {
  assert.equal(iconForSymbol('emoji-\u{1F3ED}'), 'industry');
  assert.equal(iconForSymbol('emoji-\u{1F3ED}\u{FE0F}'), 'industry', 'a variation selector rides along');
  assert.equal(iconForSymbol('emoji-\u{1F984}'), null, 'a unicorn is not a place');
});

/*
 * The ring is the pin's own colour or ink. Never the symbol's, never the
 * folder's: people colour pins to mean things - visited, not yet - and a
 * colour the app chose would overwrite what they meant.
 */
test('pins: the ring is the pin\'s own colour, else ink', () => {
  assert.equal(pinColorFor({ icon: 'tower' }), PIN_INK);
  assert.equal(pinColorFor({ icon: 'tower', color: '#1a7fe0' }), '#1a7fe0', 'a palette color stands');
  assert.equal(pinColorFor({ icon: 'tower', color: '#2D3FC7' }), '#1a7fe0', 'an older blue is drawn as the palette blue');
  assert.equal(pinColorFor({ icon: 'tower', color: '#3d5afe' }), '#1a7fe0', 'and so is the indigo the palette dropped');
  assert.equal(pinColorFor({}), PIN_INK);
  assert.equal(pinColorFor(null), PIN_INK);
  assert.equal(getPinIcon('no-such-icon').id, DEFAULT_PIN_ICON);
});

/*
 * The park signs: since 1.1 every one the picker offered is folded into a
 * drawn symbol but Motor bike trail, which nothing drawn covers. It keeps its
 * prefix, so it cannot shadow a drawn icon, and the 22-unit grid it was drawn
 * on, so it is centred rather than cornered - and sits under the heading its
 * library group became.
 */
test('pins: the one park sign left is prefixed, on its grid, and filed under Activities', () => {
  const signs = PIN_ICONS.filter((icon) => icon.sign);
  assert.deepEqual(signs.map((icon) => icon.id), ['nps-motor-bike-trail']);
  const [bike] = signs;
  assert.equal(bike.grid, 22);
  assert.ok(bike.f.length > 0);
  assert.equal(bike.group, 'Activities');
  for (const id of ['nps-post-office', 'nps-golfing', 'nps-library', 'nps-tidepooling', 'nps-snowmobile-trail', 'nps-amphitheater']) {
    assert.ok(!PIN_ICONS.some((icon) => icon.id === id), `${id} is still in the picker`);
    assert.ok(PIN_ICONS.some((icon) => icon.id === resolvePinIconId(id)), `${id} leads nowhere`);
  }
});

/*
 * The picker is read top to bottom, so its order is the one a person finds
 * their way by: Basic first, where most pins start, then every group A to Z,
 * and the symbols in each A to Z. A symbol that belongs in two groups is in
 * both, not left for the reader to guess which.
 */
test('pins: Basic first, then groups and symbols A to Z, with shared symbols in each group', () => {
  const groups = pinIconGroups();
  assert.deepEqual([...groups.keys()], ['Basic', 'Activities', 'Camp & stay', 'Getting there',
    'History & buildings', 'Scenery & nature', 'Services', 'Transportation', 'Water']);
  for (const [name, icons] of groups) {
    const names = icons.map((icon) => icon.name);
    assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), `${name} is out of order`);
    assert.ok(icons.length >= 3, `${name} holds only ${icons.length}`);
  }
  const ids = (group) => groups.get(group).map((icon) => icon.id);
  for (const shared of ['road', 'bridge', 'railroad']) {
    assert.ok(ids('Transportation').includes(shared) && ids('Getting there').includes(shared), `${shared} is in both`);
  }
  assert.ok(ids('Activities').includes('hiking') && ids('Activities').includes('nps-motor-bike-trail'));
  assert.equal(PIN_ICONS.length, 71, 'the 1.1 set');
  // Searching lists a shared symbol once.
  assert.equal(searchPinIcons('road').filter((icon) => icon.id === 'road').length, 1);
});

/*
 * The search has to answer the word somebody types, not the name we happened
 * to give a picture. "building" is the case that matters: nobody scrolls a
 * grid of a hundred and seventy looking for a courthouse.
 */
test('pins: searching finds symbols by the word a person would type', () => {
  const ids = (query) => searchPinIcons(query).map((icon) => icon.id);

  const buildings = ids('building');
  for (const wanted of ['church', 'industry', 'military', 'barn', 'ruins', 'lighthouse']) {
    assert.ok(buildings.includes(wanted), `"building" should find ${wanted}`);
  }
  assert.ok(ids('abandoned').includes('ruins'), 'a ghost town is abandoned');
  assert.deepEqual(ids('covered bridge'), ['covered-bridge'], 'both words have to match');
  assert.ok(ids('fire lookout').includes('tower'));
  assert.ok(ids('motorcycle').includes('nps-motor-bike-trail'));
  assert.ok(ids('heritage').includes('military') && ids('heritage').includes('industry'));
  assert.ok(ids('telephone').includes('signal') && ids('wifi').includes('signal'), 'one symbol for a signal of any kind');
  assert.ok(ids('hot spring').includes('spring'));
  assert.ok(!ids('school').includes('pin'), 'a name that became a plain pin does not make the plain pin a school');
  assert.deepEqual(ids('xyzzy'), []);
  assert.deepEqual(searchPinIcons(''), [], 'an empty query is not a match-everything');
});

/*
 * Substring matching made "rail" find every ski *trail*, which is how a
 * reader learns the search does not work. A term matches a word it starts.
 */
test('pins: a search term matches a word it starts, not any substring', () => {
  const rail = searchPinIcons('rail').map((icon) => icon.id);
  assert.ok(rail.includes('railroad'));
  assert.ok(!rail.includes('nps-cross-country-ski-trail'), 'rail is not trail');
  assert.ok(searchPinIcons('trail').map((icon) => icon.id).includes('hiking'));
});

/*
 * There were two abandoned pins, then one, and since 1.1 it is the ghost
 * town / ruins: nobody standing in front of a shut place decides which it is.
 * The pins and files that named either still find it.
 */
test('pins: an abandoned place is a ghost town / ruins', () => {
  assert.equal(PIN_ICONS.filter((icon) => /^abandoned/.test(icon.id)).length, 0);
  assert.equal(iconForSymbol('Abandoned Building'), 'ruins');
  assert.equal(iconForSymbol('Abandoned Business'), 'ruins');
  assert.equal(iconForSymbol('abandoned'), 'ruins');
  assert.equal(iconForSymbol('emoji-\u{1F3DA}'), 'ruins', 'the derelict-house emoji too');
  // Pins saved when there were two, and when there was one, keep their meaning.
  assert.equal(getPinIcon('abandoned-building').id, 'ruins');
  assert.equal(getPinIcon('abandoned').id, 'ruins');
  assert.ok(searchPinIcons('building').map((icon) => icon.id).includes('ruins'));
});

/*
 * A school, a bus stop, a trailhead, a pass: names that had a symbol and are
 * plain pins since 1.1. They have to land on the plain pin on purpose - the
 * loose match would otherwise send a "Trailhead" to whichever symbol has the
 * longest name containing "trail".
 */
test('pins: a name whose symbol became a plain pin lands on the plain pin', () => {
  for (const name of ['School', 'Bus Stop', 'Trailhead', 'Trail', 'Star Gazing', 'Pass', 'Saddle']) {
    assert.equal(iconForSymbol(name), DEFAULT_PIN_ICON, `"${name}"`);
  }
  // The names around them keep their own symbols.
  assert.equal(iconForSymbol('Star'), 'star');
  assert.equal(iconForSymbol('Summit'), 'peak');
  assert.equal(iconForSymbol('Hiking'), 'hiking');
  assert.equal(iconForSymbol('House'), 'house');
  assert.equal(iconForSymbol('Lighthouse'), 'lighthouse');
});

/*
 * Colour, where colour is the thing being identified.
 *
 * A path may carry its own; most do not, and the ones that do must draw with
 * it in both places a glyph is drawn - the inline SVG in the panel and the
 * canvas that becomes a map image. A colour off the short list is a slip.
 */
test('pins: a coloured path draws in its colour, and the rest stay ink', () => {
  const palette = new Set(Object.values(GLYPH));
  let coloured = 0;
  for (const icon of PIN_ICONS) {
    for (const entry of [...(icon.d || []), ...(icon.f || [])]) {
      if (!Array.isArray(entry)) continue;
      coloured += 1;
      assert.equal(entry.length, 2, `${icon.id}: a coloured path is [path, colour]`);
      assert.ok(palette.has(entry[1]), `${icon.id}: ${entry[1]} is not one of the glyph colours`);
    }
  }
  assert.ok(coloured >= 20, `only ${coloured} coloured paths`);

  // The illustrated glyphs are filled shapes; the coloured line ones are
  // strokes. Either way the colour has to reach the markup.
  const fire = pinIconSVG('campfire', { colors: true });
  assert.ok(fire.includes(GLYPH.flame), 'the flame is drawn in flame');
  assert.ok(fire.includes(GLYPH.wood), 'the logs are drawn in wood');
  assert.ok(pinIconSVG('hazard', { colors: true }).includes(GLYPH.warn), 'a coloured stroke keeps its colour too');
  // An uncoloured glyph is untouched: no colour named at all, so it inherits
  // whatever the surrounding text colour is.
  const church = pinIconSVG('church', { colors: true });
  assert.ok(!church.includes('stroke="#') && !church.includes('fill="#'), 'an ink glyph names no colour');
});

/*
 * The illustrated symbols are built from filled shapes, not outlines: a
 * silhouette cannot show a log behind a flame. Each is drawn on the same grid
 * as the rest, so it sits in the same disc at the same size.
 *
 * Spring, ford and covered bridge left this list in 1.1, when the drawings
 * picked for them were line drawings: steam over a pool, a road through
 * water, a bridge under a roof. Line drawings are checked below.
 */
test('pins: an illustrated symbol is filled shapes, all in the palette', () => {
  const palette = new Set(Object.values(GLYPH));
  for (const id of ['campfire', 'tent', 'camper', 'cabin', 'picnic', 'lodging',
    'water', 'waterfall', 'fishing', 'tower', 'barn', 'dump', 'firstaid', 'geyser', 'hiking']) {
    const icon = getPinIcon(id);
    assert.equal(icon.id, id, `${id} is missing`);
    assert.equal(icon.d, undefined, `${id} should be drawn, not outlined`);
    // One is allowed: a silhouette is a single shape with its detail cut out.
    assert.ok(icon.f.length >= 1, `${id} has no shapes`);
    assert.equal(icon.grid, undefined, `${id} stays on the 24 grid`);
    for (const entry of icon.f) {
      assert.ok(Array.isArray(entry) && palette.has(entry[1]), `${id}: ${entry[1]} is off the palette`);
    }
  }
});

/*
 * The drawn register, over every symbol this app draws itself.
 *
 * At most two colours, and never a material beside its own darker tone: the
 * detail is cut out of the shape with a fill rule, not modelled with shading.
 * The whole set is converted now, so this covers all of it - a new symbol
 * that arrives shaded fails here.
 */
const DRAWN = ['tower', 'waterfall', 'forest', 'cabin', 'tent', 'campfire', 'camper',
  'picnic', 'lodging', 'water', 'spring', 'fishing', 'peak', 'wildlife',
  'paddle', 'swimming', 'geyser', 'bicycle', 'horse', 'climbing', 'museum',
  'monument', 'marina', 'ferry', 'bird', 'flower', 'food', 'hiking',
  'airport', 'beach', 'shipwreck', 'ski', 'barn', 'ev', 'dump', 'firstaid', 'signal', 'shower'];

test('pins: a drawn symbol is one colour with its detail cut out', () => {
  const SHADED = [['wood', 'woodDark'], ['leaf', 'leafDark'], ['water', 'waterDeep'],
    ['stone', 'stoneDark'], ['brick', 'brickDark']];
  for (const id of DRAWN) {
    const icon = getPinIcon(id);
    const used = new Set(icon.f.map((entry) => entry[1]));
    /*
     * One colour, or two where the second is doing real work: the flame on
     * the campfire, the rubber on the camper's wheels, the water a ford
     * crosses. Three is where a drawing starts to be modelled again.
     */
    assert.ok(used.size <= 2, `${id} is drawn in ${used.size} colours`);
    for (const [base, dark] of SHADED) {
      assert.ok(!(used.has(GLYPH[base]) && used.has(GLYPH[dark])), `${id} is shaded`);
    }
    // A cut-out needs the rule that makes holes holes.
    assert.ok(icon.f[0][0].includes('M'), `${id} has no path`);
  }
});

/*
 * The line drawings picked in 1.1: the strokes are the ink, a coloured stroke
 * is a colour from the palette (the water a ford crosses, the stream from a
 * shower head), and they keep to the 24 grid like everything drawn here.
 */
test('pins: a line drawing strokes in ink or in the palette', () => {
  const palette = new Set(Object.values(GLYPH));
  for (const id of ['spring', 'ford', 'covered-bridge', 'fourwd', 'shower', 'signal']) {
    const icon = getPinIcon(id);
    assert.equal(icon.id, id, `${id} is missing`);
    assert.ok(icon.d.length >= 1, `${id} has no strokes`);
    assert.equal(icon.grid, undefined, `${id} stays on the 24 grid`);
    for (const entry of icon.d) {
      assert.ok(typeof entry === 'string' || (Array.isArray(entry) && palette.has(entry[1])), `${id}: ${entry} is off the palette`);
    }
    const svg = pinIconSVG(id, { colors: true });
    assert.ok(svg.includes('stroke-linecap="round"') || svg.includes('stroke-linecap'), `${id} is drawn with round ends`);
  }
});

/*
 * Merging an icon must never strand a saved pin.
 *
 * Pins are stored with the id of their icon, so every id that has ever been
 * retired - straight away or through an icon that was itself retired later -
 * has to end on an icon that is still in the picker. And the names an import
 * carries have to land on one too, or a file from Gaia arrives as plain dots.
 */
test('pins: every retired icon leads to one still in the picker', () => {
  const live = new Set(PIN_ICONS.map((icon) => icon.id));
  const retired = ['marker', 'scenic', 'boat', 'train', 'rr-crossing', 'bear', 'construction',
    'rockfall', 'obstacle', 'steep', 'nps-rattlesnakes', 'nps-visitor-center', 'nps-entrance-station',
    'nps-fishing-pier', 'nps-fish-hatchery', 'nps-fish-ladder', 'nps-sledding', 'nps-ice-skating',
    'nps-towing', 'nps-boat-launch', 'nps-rr-xing', 'nps-bear-viewing', 'nps-construction',
    'nps-falling-rocks', 'nps-rail-station',
    // 1.1
    'mine', 'cannon', 'canal', 'abandoned', 'school', 'playground', 'junction', 'bus', 'stars', 'pass', 'trailhead',
    'air', 'phone', 'wifi', 'hospital', 'nps-whale-viewing', 'nps-tidepooling', 'nps-stagecoach-rides',
    'nps-amphitheater', 'nps-library', 'nps-post-office', 'nps-theater', 'nps-golfing', 'nps-hunting',
    'nps-rock-collecting', 'nps-snowmobile-trail', 'nps-sign'];
  for (const id of retired) {
    assert.ok(!live.has(id), `${id} is still in the picker`);
    assert.ok(live.has(resolvePinIconId(id)), `${id} resolves to ${resolvePinIconId(id)}, which is not in the picker`);
    assert.equal(getPinIcon(id).id, resolvePinIconId(id));
  }
  assert.equal(resolvePinIconId('boat'), 'marina');
  assert.equal(resolvePinIconId('nps-boat-launch'), 'marina', 'a sign retired into a retired icon follows it');
  assert.equal(resolvePinIconId('bear'), 'wildlife');
  assert.equal(resolvePinIconId('steep'), 'hazard');
  for (const name of ['Boat Ramp', 'Train Station', 'Railroad Crossing', 'Falling Rocks', 'Road Work',
    'Bear', 'Crosshair', 'Scenic View', 'Fishing Pier', 'Towing',
    'Hospital', 'Mine', 'Telephone', 'Wi-Fi', 'Tunnel', 'Junction', 'Cannon', 'Canal', 'Playground', 'Air', 'House', 'Farm']) {
    const id = iconForSymbol(name);
    assert.ok(id && live.has(id), `"${name}" lands on ${id}`);
  }
  assert.ok(live.has(iconForSymbol('emoji-\u{1F304}')), 'the sunrise emoji lands on a live icon');
});
