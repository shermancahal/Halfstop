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
    'ghost-town': 'ruins', 'Ghost Town': 'ruins', abandoned: 'abandoned',
    hospital: 'hospital', house: 'house', factory: 'industry', industry: 'industry',
    military: 'military', school: 'school', church: 'church', cemetery: 'cemetery',
    lighthouse: 'lighthouse', canal: 'canal', lock: 'canal', dam: 'dam',
    railroad: 'railroad', train: 'railroad', road: 'road', tunnel: 'tunnel',
    waterfall: 'waterfall', falls: 'waterfall', scenic: 'viewpoint', hiking: 'trailhead',
    water: 'water', campground: 'tent',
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
  assert.ok(!pinIconSVG('house').includes('<mask'), 'a symbol with nothing to cut out has no mask');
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
 * The park signs: every NPS symbol arrives as a pin of its own, prefixed so
 * it cannot shadow a drawn icon a saved pin already names, and marked with
 * the 22-unit grid it was drawn on so it is centred rather than cornered.
 */
test('pins: the park signs are in the picker, prefixed and on their grid', () => {
  const signs = PIN_ICONS.filter((icon) => icon.sign);
  assert.ok(signs.length >= 10, `${signs.length} park signs`);
  for (const icon of signs) {
    assert.match(icon.id, /^nps-[a-z0-9-]+$/);
    assert.equal(icon.grid, 22);
    assert.ok(icon.f.length > 0, `${icon.id} has no fills`);
  }
  for (const wanted of ['nps-post-office', 'nps-golfing', 'nps-library', 'nps-tidepooling', 'nps-snowmobile-trail', 'nps-amphitheater']) {
    assert.ok(signs.some((icon) => icon.id === wanted), `${wanted} missing`);
  }
});

/*
 * A hundred and seventy symbols in one flat list is a wall. Every sign lands
 * in one of the headings the drawn set already uses, and the ones that are
 * plainly a pastime are under Recreation rather than filed with the buildings.
 */
test('pins: park signs are filed under the same headings as the drawn set', () => {
  const groups = pinIconGroups();
  assert.ok(!groups.has('Park signs'), 'the flat list is gone');
  assert.ok(groups.has('Recreation'), 'there is somewhere for golf and skiing to live');

  const groupOf = (id) => PIN_ICONS.find((icon) => icon.id === id)?.group;
  assert.equal(groupOf('nps-golfing'), 'Recreation');
  assert.equal(groupOf('nps-snowmobile-trail'), 'Recreation');
  assert.equal(groupOf('nps-tidepooling'), 'Water', 'tidepools are water, wherever the picture came from');
  assert.equal(groupOf('waterfall'), 'Water');

  // And nothing is left in a heading of its own by accident.
  for (const [name, icons] of groups) assert.ok(icons.length >= 3, `${name} holds only ${icons.length}`);
});

/*
 * The search has to answer the word somebody types, not the name we happened
 * to give a picture. "building" is the case that matters: nobody scrolls a
 * grid of a hundred and seventy looking for a courthouse.
 */
test('pins: searching finds symbols by the word a person would type', () => {
  const ids = (query) => searchPinIcons(query).map((icon) => icon.id);

  const buildings = ids('building');
  for (const wanted of ['house', 'church', 'school', 'hospital', 'industry', 'abandoned']) {
    assert.ok(buildings.includes(wanted), `"building" should find ${wanted}`);
  }
  assert.ok(ids('abandoned').includes('ruins'), 'a ghost town is abandoned');
  assert.deepEqual(ids('covered bridge'), ['covered-bridge'], 'both words have to match');
  assert.ok(ids('fire lookout').includes('tower'));
  assert.ok(ids('golf').includes('nps-golfing'));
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
  assert.ok(searchPinIcons('trail').map((icon) => icon.id).includes('trailhead'));
});

/*
 * There were two: a storefront for "abandoned business" and a crossed-out
 * building. Nobody standing in front of a shut place decides which it is, so
 * there is one - and the pins that already named the other still find it.
 */
test('pins: the abandoned business and the abandoned building are one pin', () => {
  assert.equal(PIN_ICONS.filter((icon) => /^abandoned/.test(icon.id)).length, 1);
  assert.equal(iconForSymbol('Abandoned Building'), 'abandoned');
  assert.equal(iconForSymbol('Abandoned Business'), 'abandoned');
  assert.equal(iconForSymbol('abandoned'), 'abandoned');
  // A pin saved when there were two keeps its meaning.
  assert.equal(getPinIcon('abandoned-building').id, 'abandoned');
  assert.ok(searchPinIcons('building').map((icon) => icon.id).includes('abandoned'));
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
  const house = pinIconSVG('house', { colors: true });
  assert.ok(!house.includes('stroke="#') && !house.includes('fill="#'), 'an ink glyph names no colour');
});

/*
 * The illustrated symbols are built from filled shapes, not outlines: a
 * silhouette cannot show a log behind a flame. Each is drawn on the same grid
 * as the rest, so it sits in the same disc at the same size.
 */
test('pins: an illustrated symbol is filled shapes, all in the palette', () => {
  const palette = new Set(Object.values(GLYPH));
  for (const id of ['campfire', 'tent', 'camper', 'cabin', 'picnic', 'lodging',
    'water', 'spring', 'waterfall', 'ford', 'fishing', 'tower', 'covered-bridge']) {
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
  'picnic', 'lodging', 'water', 'spring', 'ford', 'fishing', 'covered-bridge', 'peak', 'wildlife',
  'paddle', 'swimming', 'geyser', 'bicycle', 'horse', 'climbing', 'stars', 'museum',
  'monument', 'marina', 'ferry', 'bird', 'flower', 'food', 'phone',
  'wifi', 'airport', 'beach', 'shipwreck', 'ski', 'playground',
  'barn', 'cannon', 'bus', 'ev'];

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
    'nps-falling-rocks', 'nps-rail-station'];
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
    'Bear', 'Crosshair', 'Scenic View', 'Fishing Pier', 'Towing']) {
    const id = iconForSymbol(name);
    assert.ok(id && live.has(id), `"${name}" lands on ${id}`);
  }
  assert.ok(live.has(iconForSymbol('emoji-\u{1F304}')), 'the sunrise emoji lands on a live icon');
});
