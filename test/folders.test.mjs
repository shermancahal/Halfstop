/**
 * Tests for the folder store and the GPX writer — the pieces behind organising
 * waypoints into folders and getting them back out again.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FolderStore, fingerprint, packFeature, readTrip, tripStanding, localDay, thinLine, roundGeometry,
  TRACK_POINT_CAP, UNFILED_ID, UNFILED_NAME, isUnfiled, unfiledFirst,
} from '../assets/js/lib/folders.js';
import { toGPX } from '../assets/js/lib/gpx-write.js';
import { parseGPX } from '../assets/js/lib/gpx.js';
import { parseMapFile } from '../assets/js/lib/parse.js';
import { iconForPin, PIN_INK } from '../assets/js/lib/pin-icons.js';
import { findLink } from '../assets/js/lib/parse.js';
import { FOLDER_COLORS, COLOR_NAMES, readColor, nearestColor, inPalette, shownColor } from '../assets/js/lib/folders.js';
import { contrastWithWhite } from '../assets/js/lib/palette.js';

/** In-memory stand-in for localStorage, so tests never touch a real browser API. */
function memoryStorage(initial = null) {
  const map = new Map(initial ? [['ab-maps-folders-v1', initial]] : []);
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, value); },
    removeItem: (key) => { map.delete(key); },
    get size() { return map.size; },
    dump: (key = 'ab-maps-folders-v1') => map.get(key),
  };
}

/**
 * In-memory stand-in for the IndexedDB vault: the same three promise-returning
 * methods, plus a switch that makes writes fail the way a browser refusing
 * storage does.
 */
function memoryVault({ seed = null, failWrites = false } = {}) {
  const map = new Map(seed ? [['ab-maps-folders-v1', seed]] : []);
  return {
    writes: 0,
    get: async (key) => map.get(key),
    set: async function set(key, value) {
      this.writes += 1;
      if (failWrites) throw new Error('the browser refused to store them');
      // Stored structurally, so a later mutation of the live object cannot
      // change what was written - which is what IndexedDB does.
      map.set(key, JSON.parse(JSON.stringify(value)));
    },
    remove: async (key) => { map.delete(key); },
    dump: (key = 'ab-maps-folders-v1') => map.get(key),
  };
}

const waypoint = (name, lon = -84, lat = 36) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [lon, lat, 300] },
  properties: { kind: 'waypoint', name, symbol: 'Campground', description: 'note' },
});

const track = (name) => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates: [[-84, 36, 300], [-84.1, 36.1, 400]] },
  properties: { kind: 'track', name, coordTimes: [1714557600000, 1714561200000] },
});

/* ------------------------------------------------------------------ folders */

test('folders: create, rename and remove', () => {
  const store = new FolderStore({ storage: memoryStorage() });
  const folder = store.create('Trip planning');
  assert.equal(store.list().length, 1);
  assert.equal(folder.name, 'Trip planning');

  store.rename(folder.id, '  Fall  colour  run ');
  assert.equal(store.get(folder.id).name, 'Fall colour run');

  store.remove(folder.id);
  assert.equal(store.list().length, 0);
});

test('folders: ensure() reuses a folder by name, case-insensitively', () => {
  const store = new FolderStore({ storage: memoryStorage() });
  const a = store.ensure('Day 1');
  const b = store.ensure('day 1');
  assert.equal(a.id, b.id);
  assert.equal(store.list().length, 1);
});

test('folders: adding features reports added and skipped counts', () => {
  const store = new FolderStore({ storage: memoryStorage() });
  const folder = store.create('Camps');
  const first = store.addFeatures(folder.id, [waypoint('Camp A'), waypoint('Camp B', -84.5)]);
  assert.deepEqual(first, { added: 2, skipped: 0 });

  const second = store.addFeatures(folder.id, [waypoint('Camp A'), waypoint('Camp C', -85)]);
  assert.deepEqual(second, { added: 1, skipped: 1 }, 'the duplicate should be skipped, not re-added');
  assert.equal(store.counts(folder).total, 3);
});

test('folders: de-duplication is by name and position, not object identity', () => {
  assert.equal(fingerprint(waypoint('Camp A')), fingerprint(waypoint('camp a')));
  assert.notEqual(fingerprint(waypoint('Camp A')), fingerprint(waypoint('Camp A', -85)));
});

test('folders: a folder owns copies, so it survives its source going away', () => {
  const store = new FolderStore({ storage: memoryStorage() });
  const folder = store.create('Saved');
  const source = waypoint('Overlook');
  store.addFeatures(folder.id, [source]);

  source.properties.name = 'Renamed after the fact';
  assert.equal(store.get(folder.id).items[0].feature.properties.name, 'Overlook');
});

test('folders: track timestamps are dropped unless explicitly kept', () => {
  assert.equal(packFeature(track('Road')).properties.coordTimes, undefined);
  assert.equal(packFeature(track('Road'), { keepTimes: true }).properties.coordTimes.length, 2);
});

test('folders: moving an item transfers it exactly once', () => {
  const store = new FolderStore({ storage: memoryStorage() });
  const from = store.create('Inbox');
  const to = store.create('Day 2');
  store.addFeatures(from.id, [waypoint('Spring')]);
  const itemId = store.get(from.id).items[0].id;

  assert.equal(store.moveItem(itemId, from.id, to.id), true);
  assert.equal(store.counts(store.get(from.id)).total, 0);
  assert.equal(store.counts(store.get(to.id)).total, 1);
});

test('folders: moving onto a folder that already holds the point does not duplicate it', () => {
  const store = new FolderStore({ storage: memoryStorage() });
  const from = store.create('A');
  const to = store.create('B');
  store.addFeatures(from.id, [waypoint('Spring')]);
  store.addFeatures(to.id, [waypoint('Spring')]);

  store.moveItem(store.get(from.id).items[0].id, from.id, to.id);
  assert.equal(store.counts(store.get(from.id)).total, 0);
  assert.equal(store.counts(store.get(to.id)).total, 1);
});

test('folders: toGeoJSON tags features with their folder and honours visibility', () => {
  const store = new FolderStore({ storage: memoryStorage() });
  const shown = store.create('Shown');
  const hidden = store.create('Hidden');
  store.addFeatures(shown.id, [waypoint('A')]);
  store.addFeatures(hidden.id, [waypoint('B', -85)]);
  store.update(hidden.id, { visible: false });

  const visible = store.toGeoJSON();
  assert.equal(visible.features.length, 1);
  assert.equal(visible.features[0].properties.folderName, 'Shown');
  assert.equal(visible.features[0].properties.folderColor, shown.color);
  assert.ok(visible.features[0].properties.itemId);

  assert.equal(store.toGeoJSON({ visibleOnly: false }).features.length, 2);
});

test('folders: state round-trips through storage', () => {
  const storage = memoryStorage();
  const store = new FolderStore({ storage });
  const folder = store.create('Persisted');
  store.addFeatures(folder.id, [waypoint('Camp'), track('Road')]);
  store.update(folder.id, { visible: false, collapsed: true });

  const reloaded = new FolderStore({ storage });
  assert.equal(reloaded.list().length, 1);
  const restored = reloaded.list()[0];
  assert.equal(restored.name, 'Persisted');
  assert.equal(restored.visible, false);
  assert.equal(restored.collapsed, true);
  assert.deepEqual(reloaded.counts(restored), { waypoints: 1, tracks: 1, total: 2 });
});

test('folders: corrupt stored state starts clean instead of throwing', () => {
  const store = new FolderStore({ storage: memoryStorage('{not json at all') });
  assert.deepEqual(store.list(), []);
});

test('folders: a null storage (private mode) still works in memory', () => {
  const store = new FolderStore({ storage: null });
  const folder = store.create('Ephemeral');
  assert.equal(store.addFeatures(folder.id, [waypoint('A')]).added, 1);
  assert.equal(store.counts(folder).total, 1);
});

test('folders: a failing save reports rather than throwing', () => {
  const storage = {
    getItem: () => null,
    setItem: () => { const error = new Error('full'); error.name = 'QuotaExceededError'; throw error; },
    removeItem: () => {},
  };
  const store = new FolderStore({ storage });
  const folder = store.create('Big');
  assert.equal(store.addFeatures(folder.id, [waypoint('A')]).added, 1, 'in-memory state stays correct');
  assert.match(store.lastError, /Local storage is full/);
});

test('folders: change listeners fire on mutation', () => {
  const store = new FolderStore({ storage: memoryStorage() });
  let calls = 0;
  const off = store.onChange(() => { calls++; });
  const folder = store.create('Watched');
  store.addFeatures(folder.id, [waypoint('A')]);
  assert.equal(calls, 2);
  off();
  store.create('Unwatched');
  assert.equal(calls, 2);
});

test('folders: totals aggregate across folders', () => {
  const store = new FolderStore({ storage: memoryStorage() });
  const a = store.create('A');
  const b = store.create('B');
  store.addFeatures(a.id, [waypoint('1'), waypoint('2', -85)]);
  store.addFeatures(b.id, [track('T')]);
  assert.deepEqual(store.totals(), { folders: 2, waypoints: 2, tracks: 1 });
});

/* ------------------------------------------------------------------ GPX out */

test('gpx-write: a folder export round-trips back through the reader', async () => {
  const store = new FolderStore({ storage: memoryStorage() });
  const folder = store.create('Day 2');
  store.addFeatures(folder.id, [waypoint('Spring at the gap')], { keepTimes: false });
  store.addFeatures(folder.id, [track('Ridge road')], { keepTimes: true });

  const gpx = toGPX(store.folderGeoJSON(folder.id), { name: folder.name });
  const parsed = await parseMapFile(gpx, 'day-2.gpx');

  assert.equal(parsed.name, 'Day 2');
  assert.equal(parsed.stats.waypointCount, 1);
  assert.equal(parsed.stats.trackCount, 1);

  const point = parsed.geojson.features.find((f) => f.properties.kind === 'waypoint');
  assert.equal(point.properties.name, 'Spring at the gap');
  assert.equal(point.properties.symbol, 'Campground');
  assert.equal(point.geometry.coordinates[2], 300);

  const line = parsed.geojson.features.find((f) => f.properties.kind === 'track');
  assert.equal(line.properties.coordTimes.length, 2);
});

test('gpx-write: escapes XML metacharacters in names and descriptions', () => {
  const gpx = toGPX({
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [-84, 36] },
      properties: { kind: 'waypoint', name: 'Rock & Roll <trailhead>', description: 'say "hi"' },
    }],
  });
  assert.match(gpx, /<name>Rock &amp; Roll &lt;trailhead&gt;<\/name>/);
  assert.match(gpx, /<desc>say &quot;hi&quot;<\/desc>/);
  const reparsed = parseGPX(gpx);
  assert.equal(reparsed.geojson.features[0].properties.name, 'Rock & Roll <trailhead>');
});

test('gpx-write: emits waypoints before tracks regardless of input order', () => {
  const gpx = toGPX({ type: 'FeatureCollection', features: [track('T'), waypoint('W')] });
  assert.ok(gpx.indexOf('<wpt') < gpx.indexOf('<trk'), 'GPX requires wpt before trk');
});

test('gpx-write: multi-segment tracks keep their segment boundaries', async () => {
  const gpx = toGPX({
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      geometry: {
        type: 'MultiLineString',
        coordinates: [[[-84, 36], [-84.1, 36.1]], [[-84.2, 36.2], [-84.3, 36.3]]],
      },
      properties: { kind: 'track', name: 'Split' },
    }],
  });
  assert.equal((gpx.match(/<trkseg>/g) || []).length, 2);
  const parsed = await parseMapFile(gpx, 'split.gpx');
  assert.equal(parsed.geojson.features[0].geometry.type, 'MultiLineString');
});

test('gpx-write: an empty collection is still a valid document', () => {
  const gpx = toGPX({ type: 'FeatureCollection', features: [] }, { name: 'Empty' });
  assert.match(gpx, /<gpx version="1.1"/);
  assert.match(gpx, /<\/gpx>/);
  assert.equal(parseGPX(gpx).geojson.features.length, 0);
});

test('editItem changes the text you write, not the styling', () => {
  const store = new FolderStore({ storage: memoryStorage() });
  const folder = store.create('Trip');
  store.addFeatures(folder.id, [{
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [-84, 35] },
    // A palette color, since an import snaps to the nearest one on the way in.
    properties: { name: 'Waypoint 214', kind: 'waypoint', color: '#1a7fe0', icon: 'water' },
  }]);

  const [item] = store.get(folder.id).items;
  assert.equal(store.editItem(folder.id, item.id, {
    name: 'Spring below the ford',
    description: 'Runs clear all summer.',
  }), true);

  const props = store.get(folder.id).items[0].feature.properties;
  assert.equal(props.name, 'Spring below the ford');
  assert.equal(props.description, 'Runs clear all summer.');
  // Styling is styleItems' job and must survive a text edit untouched.
  assert.equal(props.color, '#1a7fe0');
  assert.equal(props.icon, 'water');
});

test('placeItem moves a pin, and only a pin, to a real place', () => {
  const store = new FolderStore({ storage: memoryStorage() });
  const folder = store.create('Trip');
  store.addFeatures(folder.id, [
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-84, 35, 412] }, properties: { name: 'Pin', kind: 'waypoint' } },
    { type: 'Feature', geometry: { type: 'LineString', coordinates: [[-84, 35], [-84.1, 35.1]] }, properties: { name: 'Track', kind: 'track' } },
  ]);
  const [pin, track] = store.get(folder.id).items;
  let changes = 0;
  store.onChange(() => { changes += 1; });

  assert.equal(store.placeItem(folder.id, pin.id, [-84.123456789, 35.987654321]), true);
  const moved = store.get(folder.id).items.find((item) => item.id === pin.id);
  // Rounded to six places, and the old spot's height is not carried over.
  assert.deepEqual(moved.feature.geometry, { type: 'Point', coordinates: [-84.123457, 35.987654] });
  assert.equal(changes, 1, 'a move is saved like any other edit');

  // A track keeps its shape; nonsense and unknown pins change nothing.
  assert.equal(store.placeItem(folder.id, track.id, [-80, 30]), false);
  assert.equal(store.placeItem(folder.id, pin.id, [-200, 35]), false);
  assert.equal(store.placeItem(folder.id, pin.id, [-84, 95]), false);
  assert.equal(store.placeItem(folder.id, pin.id, ['east', null]), false);
  assert.equal(store.placeItem(folder.id, 'nope', [-84, 35]), false);
  assert.deepEqual(store.get(folder.id).items.find((item) => item.id === pin.id).feature.geometry.coordinates, [-84.123457, 35.987654]);
});

test('an emptied description is a deletion, an absent one is not an edit', () => {
  const store = new FolderStore({ storage: memoryStorage() });
  const folder = store.create('Trip');
  store.addFeatures(folder.id, [{
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [-84, 35] },
    properties: { name: 'Pin', kind: 'waypoint', description: 'Something here.' },
  }]);
  const [item] = store.get(folder.id).items;

  // Renaming without touching the note must not silently discard it.
  store.editItem(folder.id, item.id, { name: 'Renamed' });
  assert.equal(store.get(folder.id).items[0].feature.properties.description, 'Something here.');

  // Clearing the box is a deletion, and leaves no empty string behind.
  store.editItem(folder.id, item.id, { description: '   ' });
  assert.ok(!('description' in store.get(folder.id).items[0].feature.properties));
});

test('editItem reports a miss rather than throwing', () => {
  const store = new FolderStore({ storage: memoryStorage() });
  const folder = store.create('Trip');
  assert.equal(store.editItem(folder.id, 'nope', { name: 'x' }), false);
  assert.equal(store.editItem('nope', 'nope', { name: 'x' }), false);
});

/* ------------------------------------------------------------------ trips */

test('trips: a window is two days, in order, or nothing at all', () => {
  assert.deepEqual(readTrip({ from: '2026-09-12', to: '2026-09-16' }),
    { from: '2026-09-12', to: '2026-09-16', retired: false });

  // Backwards is a typo, not an intention.
  assert.deepEqual(readTrip({ from: '2026-09-16', to: '2026-09-12' }),
    { from: '2026-09-12', to: '2026-09-16', retired: false });

  // A day trip: one date, and the end defaults to it rather than to nothing.
  assert.deepEqual(readTrip({ from: '2026-09-12' }),
    { from: '2026-09-12', to: '2026-09-12', retired: false });

  /*
   * Rubbish becomes null, not a broken window.
   *
   * A folder carrying { from: 'soon' } would render as "Invalid Date" and
   * there is no control in the app that could repair it — the date fields
   * cannot hold it to show it back to you.
   */
  for (const bad of [null, undefined, {}, { from: '' }, { from: 'soon' }, { from: '2026-13-45' }, 'nope']) {
    assert.equal(readTrip(bad), null, `${JSON.stringify(bad)} should not become a trip`);
  }
});

test('trips: where a trip stands is measured in days, not instants', () => {
  const trip = readTrip({ from: '2026-09-12', to: '2026-09-16' });

  assert.deepEqual(tripStanding(trip, '2026-09-09'), { state: 'ahead', days: 3 });
  assert.deepEqual(tripStanding(trip, '2026-09-12'), { state: 'on', days: 4 });
  assert.deepEqual(tripStanding(trip, '2026-09-14'), { state: 'on', days: 2 });

  /*
   * The last day is still "on".
   *
   * A trip that reads as finished while you are driving it is worse than
   * useless: the folder it names is the one holding the pins you are heading
   * for, and the app stands a finished trip down.
   */
  assert.deepEqual(tripStanding(trip, '2026-09-16'), { state: 'on', days: 0 });
  assert.deepEqual(tripStanding(trip, '2026-09-17'), { state: 'over', days: 1 });
  assert.equal(tripStanding(null, '2026-09-17'), null);
});

test('trips: today is the local day, not the UTC one', () => {
  // Half the planet is on a different date from UTC at any given moment, and a
  // trip that starts "tomorrow" for someone in Sydney is a trip the app would
  // call "on" if it read the UTC day.
  const nearMidnight = new Date(2026, 8, 12, 23, 30);
  assert.equal(localDay(nearMidnight), '2026-09-12');
  const earlyMorning = new Date(2026, 8, 12, 0, 30);
  assert.equal(localDay(earlyMorning), '2026-09-12');
});

test('trips: a folder keeps its window across a save and load', () => {
  const storage = memoryStorage();
  const first = new FolderStore({ storage });
  const trip = first.create('Smokies', { trip: { from: '2026-09-12', to: '2026-09-16' } });
  assert.equal(trip.trip.from, '2026-09-12');

  const second = new FolderStore({ storage });
  assert.deepEqual(second.get(trip.id).trip, { from: '2026-09-12', to: '2026-09-16', retired: false });

  // And a folder that is not a trip stays not a trip.
  const plain = first.create('Saved places');
  assert.equal(new FolderStore({ storage }).get(plain.id).trip, null);
});

test('trips: the window survives the sync merge', () => {
  // `replaceAll` rebuilds every folder from a plain object, so a field it does
  // not copy is a field that vanishes the first time two devices meet.
  const store = new FolderStore({ storage: memoryStorage() });
  store.replaceAll([{
    id: 'f1', name: 'Smokies', items: [],
    trip: { from: '2026-09-12', to: '2026-09-16' },
  }]);
  assert.deepEqual(store.get('f1').trip, { from: '2026-09-12', to: '2026-09-16', retired: false });
});

test('trips: the queue can be reordered, and nothing falls out of it', () => {
  /*
   * A trip is driven in an order, so the order is data. The dangerous case is
   * a stale list — one built before a pin was added on another device — which
   * must reorder what it knows about and lose nothing it does not.
   */
  const store = new FolderStore({ storage: memoryStorage() });
  const folder = store.create('Trip');
  const ids = ['a', 'b', 'c'].map((name) => {
    store.addFeatures(folder.id, [{
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [-84, 36] },
      properties: { kind: 'waypoint', name },
    }]);
    return store.get(folder.id).items.at(-1).id;
  });

  store.reorder(folder.id, [ids[2], ids[0], ids[1]]);
  assert.deepEqual(store.get(folder.id).items.map((item) => item.id), [ids[2], ids[0], ids[1]]);

  // A partial list keeps the rest, in place, at the end.
  store.reorder(folder.id, [ids[1]]);
  assert.deepEqual(store.get(folder.id).items.map((item) => item.id), [ids[1], ids[2], ids[0]]);

  // Ids from somewhere else are ignored rather than inserted as holes.
  store.reorder(folder.id, ['nonsense', ids[0]]);
  assert.deepEqual(store.get(folder.id).items.map((item) => item.id).sort(), [...ids].sort());
  assert.equal(store.get(folder.id).items.length, 3);
});

/*
 * A day's GPS log is twenty thousand points and a folder is one localStorage
 * row, so a stored track is thinned to a budget - keeping its ends, keeping
 * the elevation on every point it keeps, and leaving a short track's points
 * where they were. Timestamps cannot survive thinning, since they are one per
 * point. Positions are rounded on the way in, so the ends match to the
 * precision anybody stores rather than bit for bit.
 */
test('folders: a long track is thinned to the budget and a short one is left alone', () => {
  const long = [];
  for (let i = 0; i < 12000; i += 1) {
    // A wandering line, so simplification has real work to do.
    long.push([-84 + i * 0.00005, 36 + Math.sin(i / 7) * 0.0004, 300 + i]);
  }
  const packed = packFeature({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: long },
    properties: { kind: 'track', name: 'All day', coordTimes: long.map((_, i) => i) },
  }, { keepTimes: true });
  const kept = packed.geometry.coordinates;
  assert.ok(kept.length <= TRACK_POINT_CAP, `${kept.length} points is over the cap`);
  assert.ok(kept.length > 100, 'thinned, not gutted');
  assert.deepEqual(kept[0], roundGeometry({ type: 'Point', coordinates: long[0] }).coordinates);
  assert.deepEqual(kept.at(-1), roundGeometry({ type: 'Point', coordinates: long.at(-1) }).coordinates);
  assert.ok(kept.every((position) => position.length === 3), 'elevation rides along');
  assert.equal(packed.properties.coordTimes, undefined, 'timestamps do not survive thinning');

  const short = track('Short');
  assert.equal(thinLine(short.geometry), short.geometry, 'under the cap, the same object comes back');
  assert.equal(packFeature(short, { keepTimes: true }).properties.coordTimes.length, 2);
});

test('folders: the collection moves from localStorage into the vault on first run', async () => {
  const storage = memoryStorage();
  const first = new FolderStore({ storage, vault: null });
  const folder = first.create('Kentucky');
  first.addFeatures(folder.id, [waypoint('Tower')]);
  assert.ok(storage.dump(), 'the old install wrote to localStorage');

  const vault = memoryVault();
  const second = new FolderStore({ storage, vault });
  assert.equal(await second.hydrate(), false, 'the vault had nothing to give yet');
  assert.equal(second.folders.length, 1, 'and nothing was lost getting there');
  assert.equal(vault.dump().folders[0].name, 'Kentucky', 'the collection is in the vault');
  assert.equal(storage.dump(), undefined, 'and the row it was competing for is released');
});

test('folders: once the vault holds the collection, it is what loads', async () => {
  const vault = memoryVault();
  const first = new FolderStore({ storage: memoryStorage(), vault });
  first.addFeatures(first.create('Ohio').id, [waypoint('Ford')]);
  await first.flush();

  const storage = memoryStorage();
  const second = new FolderStore({ storage, vault });
  assert.equal(second.folders.length, 0, 'localStorage had nothing');
  assert.equal(await second.hydrate(), true);
  assert.equal(second.folders[0].name, 'Ohio');
  assert.equal(second.folders[0].items.length, 1);
});

test('folders: a burst of changes becomes one write, not one write each', async () => {
  const vault = memoryVault();
  const store = new FolderStore({ storage: memoryStorage(), vault });
  const folder = store.create('Imported');
  for (let i = 0; i < 20; i += 1) store.addFeatures(folder.id, [waypoint(`Pin ${i}`, -84 - i)]);
  await store.writing;
  await store.writing;
  // The first write goes out immediately; everything that arrives while it is
  // in flight collapses into one more carrying the final state.
  assert.equal(vault.writes, 2, `${vault.writes} writes for 21 changes`);
  assert.equal(vault.dump().folders[0].items.length, 20, 'and the last state is the one stored');
});

test('folders: a migration into a vault that refuses it does not lose the folders', async () => {
  const storage = memoryStorage();
  const first = new FolderStore({ storage, vault: null });
  first.addFeatures(first.create('Only copy').id, [waypoint('Tower')]);

  const second = new FolderStore({ storage, vault: memoryVault({ failWrites: true }) });
  assert.equal(await second.hydrate(), false);
  assert.ok(storage.dump(), 'the row it was about to release still holds the collection');
  assert.equal(second.folders[0].name, 'Only copy');

  const third = new FolderStore({ storage, vault: null });
  assert.equal(third.folders[0].items.length, 1, 'and it is still there on the next start');
});

test('folders: a vault that refuses the write falls back and says so', async () => {
  const storage = memoryStorage();
  const store = new FolderStore({ storage, vault: memoryVault({ failWrites: true }) });
  const said = [];
  store.onError((message) => said.push(message));
  store.create('Nowhere');
  await store.writing;
  assert.equal(store.vault, null, 'the vault is not tried again this session');
  assert.ok(storage.dump(), 'the collection landed in localStorage instead');
  assert.equal(said.length, 0, 'and with somewhere to put it there is nothing to report');
});

test('folders: with nowhere left to write, the failure is announced', async () => {
  const store = new FolderStore({ storage: null, vault: memoryVault({ failWrites: true }) });
  const said = [];
  store.onError((message) => said.push(message));
  store.create('Nowhere');
  await store.writing;
  assert.equal(said.length, 1);
  assert.match(said[0], /Could not save folders/);
});

/*
 * Whether a folder is open in the list is about this screen, not the
 * collection. Stamping it as modified would push the whole folder to every
 * other device every time somebody looked inside one.
 */
test('folders: opening a folder does not stamp it as modified', () => {
  const store = new FolderStore({ storage: memoryStorage(), vault: null });
  const folder = store.create('Trip');
  // A known-old stamp, so "did not move" and "moved" are both readable; two
  // Date.now() calls in the same millisecond are equal.
  const stamped = 1_700_000_000_000;
  folder.updatedAt = stamped;
  const seen = [];
  store.onChange((_store, id) => seen.push(id));

  store.update(folder.id, { collapsed: true });
  assert.equal(store.get(folder.id).collapsed, true, 'the folder still shuts');
  assert.equal(store.get(folder.id).updatedAt, stamped, 'but the clock did not move');
  assert.deepEqual(seen, [null], 'and sync was not asked to push it');

  store.update(folder.id, { visible: false });
  assert.ok(store.get(folder.id).updatedAt > stamped, 'hiding it is a real change');
  assert.deepEqual(seen, [null, folder.id]);
});

/*
 * A GPS fix is good to a few metres and serialises as seventeen digits.
 * Rounding to eleven centimetres halves what a track costs and changes
 * nothing anybody can see.
 */
test('folders: stored positions are rounded to what a GPS actually knows', () => {
  const packed = packFeature({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [[-84.512345678901234, 38.123456789012345, 321.456789]] },
    properties: { kind: 'track', name: 'Ridge' },
  });
  assert.deepEqual(packed.geometry.coordinates[0], [-84.512346, 38.123457, 321.5]);

  const point = packFeature(waypoint('Gap', -84.987654321, 36.123456789));
  assert.deepEqual(point.geometry.coordinates.slice(0, 2), [-84.987654, 36.123457]);
});

test('folders: a link can be named, and clearing the address clears the name', () => {
  const store = new FolderStore({ storage: memoryStorage(), vault: null });
  const folder = store.create('Reading');
  store.addFeatures(folder.id, [waypoint('Tower')]);
  const itemId = store.get(folder.id).items[0].id;

  assert.equal(store.linkItem(folder.id, itemId, { url: 'https://nps.gov/x', label: 'NPS page' }), true);
  let props = store.get(folder.id).items[0].feature.properties;
  assert.equal(props.link, 'https://nps.gov/x');
  assert.equal(props.linkLabel, 'NPS page');

  assert.equal(store.linkItem(folder.id, itemId, { url: 'https://nps.gov/x', label: 'NPS page' }), false, 'no change is no write');

  store.linkItem(folder.id, itemId, { url: '', label: 'NPS page' });
  props = store.get(folder.id).items[0].feature.properties;
  assert.equal(props.link, null);
  assert.equal(props.linkLabel, '', 'wording for a link that is gone is wording for nothing');
});

/*
 * Eight bright colors, picked to be found on any basemap, and every one dark
 * enough to carry the white symbol a pin is drawn with, to the 3:1 asked of
 * icons and other graphics. A pale color added later fails here rather than
 * on the map.
 */
test('colors: eight bright ones, each carrying white at 3:1 or better', () => {
  assert.equal(FOLDER_COLORS.length, 8);
  assert.equal(new Set(FOLDER_COLORS).size, 8, 'and no color is listed twice');
  for (const hex of FOLDER_COLORS) {
    assert.match(hex, /^#[0-9a-f]{6}$/, `${hex} is not a plain hex`);
    assert.ok(contrastWithWhite(hex) >= 3, `${COLOR_NAMES[hex]} is ${contrastWithWhite(hex).toFixed(2)}:1 against white`);
  }
  assert.equal(FOLDER_COLORS[0], PIN_INK.toLowerCase(), 'Ink, the pin ink, comes first');

  // Far apart: two swatches a person cannot tell apart are one swatch and a
  // trap. Measured in Lab, where a distance is about what an eye sees.
  const lab = (hex) => {
    const n = readColor(hex);
    const c = (v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
    const [r, g, b] = [c(n >> 16), c((n >> 8) & 255), c(n & 255)];
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  for (let i = 0; i < FOLDER_COLORS.length; i += 1) {
    for (let j = i + 1; j < FOLDER_COLORS.length; j += 1) {
      const apart = Math.hypot(...lab(FOLDER_COLORS[i]).map((v, k) => v - lab(FOLDER_COLORS[j])[k]));
      assert.ok(apart > 18, `${COLOR_NAMES[FOLDER_COLORS[i]]} and ${COLOR_NAMES[FOLDER_COLORS[j]]} are ${Math.round(apart)} apart`);
    }
  }
});

/*
 * GaiaGPS writes its hex in capitals and the palette is written in lower case.
 * Compared as strings those are different colors, which is why an imported
 * pin used to open with nothing selected.
 */
test('colors: a color is read as a color, not as a string', () => {
  assert.equal(readColor('#784D3E'), readColor('#784d3e'));
  assert.equal(readColor('#FFF'), readColor('#ffffff'), 'three digits is six');
  assert.equal(readColor('784d3e'), readColor('#784d3e'), 'the hash is optional');
  assert.equal(readColor('rebeccapurple'), null);
  assert.equal(readColor(''), null);
  assert.equal(readColor(null), null);

  assert.ok(inPalette('#E0301E'), 'capitals are the same red');
  assert.ok(!inPalette('#123456'));
});

/*
 * Every color a pin could have been saved with lands on the palette color a
 * person would have picked for it: the palette before this one, GaiaGPS's
 * own, and the bright colors of other apps, which are matched by hue rather
 * than by how bright they are.
 */
test('colors: anything else lands on the palette color of its hue', () => {
  const expect = {
    // GaiaGPS's red, yellow, green, sky, blue and brown.
    '#f42410': 'Red', '#ffef00': 'Gold', '#4abd32': 'Green', '#0479ff': 'Blue', '#2d3fc7': 'Blue', '#784D3E': 'Orange',
    // The natural palette before the bright one, so a pin saved in it keeps its hue.
    '#2a2118': 'Ink', '#a8321e': 'Red', '#a3541e': 'Orange', '#8f6a0c': 'Gold', '#4f7a24': 'Green',
    '#21573a': 'Green', '#16706f': 'Blue', '#2b52a3': 'Blue', '#713f80': 'Purple', '#922a52': 'Pink',
    '#6e4a2c': 'Orange', '#5c625a': 'Ink',
    // The bright palette before that.
    '#b4441f': 'Red', '#e8590c': 'Orange', '#f59f00': 'Gold', '#94c11f': 'Green', '#15803d': 'Green',
    '#0f766e': 'Blue', '#0369a1': 'Blue', '#06b6d4': 'Blue', '#7e22ce': 'Purple', '#a21caf': 'Purple',
    '#9f1239': 'Pink', '#ec4899': 'Pink',
    // Every grey is Ink, white included, and the old open-file colors.
    '#000000': 'Ink', '#808080': 'Ink', '#ffffff': 'Ink', '#1d4ed8': 'Blue', '#3f6212': 'Green', '#b45309': 'Orange',
    // The four cut from twelve, each drawn as the color that replaced it.
    '#4a9a00': 'Green', '#008f8c': 'Blue', '#3d5afe': 'Blue', '#9a5b2e': 'Orange',
  };
  for (const [hex, name] of Object.entries(expect)) {
    assert.equal(COLOR_NAMES[nearestColor(hex)], name, `${hex} should be ${name}`);
  }
  assert.equal(nearestColor('#E0301E'), '#e0301e', 'an exact match is its own nearest');
  assert.equal(nearestColor('not a color'), null);
  assert.equal(shownColor('#f42410'), '#e0301e', 'a stored color is drawn as its palette color');
  assert.equal(shownColor(null, '#24242e'), '#24242e', 'and no color is drawn as the fallback');
});

/*
 * A bulk edit is one change, not one per row.
 *
 * Every edit method announces itself, which redraws the panel, writes the
 * collection out and pushes the folder to sync. Right for one pin; for four
 * hundred it redraws the map four hundred times.
 */
test('folders: a batch announces itself once, naming every folder it touched', () => {
  const store = new FolderStore({ storage: memoryStorage(), vault: null });
  const a = store.create('A');
  const b = store.create('B');
  store.addFeatures(a.id, [waypoint('One'), waypoint('Two', -85)]);
  store.addFeatures(b.id, [waypoint('Three', -86)]);

  const seen = [];
  store.onChange((_store, changed) => seen.push(changed));

  const ids = (folder) => store.get(folder.id).items.map((item) => item.id);
  const entries = [
    ...ids(a).map((itemId) => ({ folderId: a.id, itemId })),
    ...ids(b).map((itemId) => ({ folderId: b.id, itemId })),
  ];
  assert.equal(store.styleMany(entries, { color: '#ffef00' }), 3);
  assert.equal(seen.length, 1, 'one announcement for three pins in two folders');
  assert.deepEqual([...seen[0]].sort(), [a.id, b.id].sort(), 'and it names both folders');

  for (const folder of [a, b]) {
    for (const item of store.get(folder.id).items) {
      assert.equal(item.feature.properties.color, '#ffef00');
    }
  }
});

test('folders: a batch that changes nothing says nothing', () => {
  const store = new FolderStore({ storage: memoryStorage(), vault: null });
  const folder = store.create('A');
  store.addFeatures(folder.id, [waypoint('One')]);
  const seen = [];
  store.onChange(() => seen.push(1));
  assert.equal(store.styleMany([], { color: '#ffef00' }), 0);
  assert.equal(seen.length, 0);
});

test('folders: moving and deleting in bulk are each one change', () => {
  const store = new FolderStore({ storage: memoryStorage(), vault: null });
  const from = store.create('From');
  const to = store.create('To');
  store.addFeatures(from.id, [waypoint('One'), waypoint('Two', -85), waypoint('Three', -86)]);
  const entries = store.get(from.id).items.map((item) => ({ folderId: from.id, itemId: item.id }));

  const seen = [];
  store.onChange((_store, changed) => seen.push(changed));

  assert.equal(store.moveItems(entries.slice(0, 2), to.id), 2);
  assert.equal(seen.length, 1, 'one announcement for the move');
  assert.deepEqual([...seen[0]].sort(), [from.id, to.id].sort(), 'both ends of a move travel');
  assert.equal(store.get(to.id).items.length, 2);
  assert.equal(store.get(from.id).items.length, 1);

  const left = store.get(to.id).items.map((item) => ({ folderId: to.id, itemId: item.id }));
  assert.equal(store.removeItems(left), 2);
  assert.equal(seen.length, 2, 'and one for the delete');
  assert.equal(store.get(to.id).items.length, 0);
});

/*
 * A batch inside a batch is the outer one's business. A bulk action is free to
 * call a method that batches on its own account without splitting the change
 * in two.
 */
test('folders: a nested batch does not announce itself separately', () => {
  const store = new FolderStore({ storage: memoryStorage(), vault: null });
  const folder = store.create('A');
  store.addFeatures(folder.id, [waypoint('One'), waypoint('Two', -85)]);
  const entries = store.get(folder.id).items.map((item) => ({ folderId: folder.id, itemId: item.id }));

  const seen = [];
  store.onChange(() => seen.push(1));
  store.batch(() => {
    store.styleMany(entries, { icon: 'tower' });
    store.styleMany(entries, { color: '#f42410' });
  });
  assert.equal(seen.length, 1);
  const props = store.get(folder.id).items[0].feature.properties;
  assert.equal(props.icon, 'tower');
  assert.equal(props.color, '#f42410');
});

test('colors: every swatch has a name, and no name is left over', () => {
  assert.deepEqual(Object.keys(COLOR_NAMES).sort(), [...FOLDER_COLORS].sort());
  assert.equal(new Set(Object.values(COLOR_NAMES)).size, FOLDER_COLORS.length, 'and no two share one');
});

/*
 * What an import does on its own, now that the two sweep buttons are gone.
 *
 * They existed because the work had to be asked for; it is done at the moment
 * a pin is filed instead, when everything needed to do it is in hand - the
 * pin, the file it came from, and the folder it is going into.
 */
test('import: a colour lands on the nearest swatch', () => {
  const store = new FolderStore({ storage: memoryStorage(), vault: null });
  const folder = store.create('Imported');
  store.addFeatures(folder.id, [
    // A palette color, written in capitals the way GaiaGPS writes its hex.
    { ...waypoint('Exact'), properties: { kind: 'waypoint', name: 'Exact', color: '#E05A00' } },
    // And something off it, which lands on the one a person would have picked.
    { ...waypoint('Near', -85), properties: { kind: 'waypoint', name: 'Near', color: '#1d4ed8' } },
    { ...waypoint('None', -86), properties: { kind: 'waypoint', name: 'None' } },
  ]);
  const colors = store.get(folder.id).items.map((item) => item.feature.properties.color);
  assert.deepEqual(colors, ['#e05a00', '#1a7fe0', null]);
});

test('import: the folder has a say in the symbol, but only over silence', () => {
  const store = new FolderStore({ storage: memoryStorage(), vault: null });
  const folder = store.create('Abandoned Kentucky');
  store.addFeatures(folder.id, [
    { ...waypoint('Miller house'), properties: { kind: 'waypoint', name: 'Miller house' } },
    // A symbol the file carried is better evidence than the folder's name.
    { ...waypoint('Elk ford', -85), properties: { kind: 'waypoint', name: 'Elk ford', icon: 'ford' } },
    // And so is the pin's own name.
    { ...waypoint('Bennett Mill CB', -86), properties: { kind: 'waypoint', name: 'Bennett Mill CB', icon: 'covered-bridge' } },
  ]);
  assert.deepEqual(store.get(folder.id).items.map((item) => item.feature.properties.icon),
    ['abandoned', 'ford', 'covered-bridge']);
});

test('import: a folder that says nothing leaves a pin with no symbol', () => {
  const store = new FolderStore({ storage: memoryStorage(), vault: null });
  const folder = store.create('Kentucky');
  store.addFeatures(folder.id, [
    { ...waypoint('Somewhere'), properties: { kind: 'waypoint', name: 'Somewhere' } },
  ]);
  assert.equal(store.get(folder.id).items[0].feature.properties.icon, null);
});

/* ------------------------------------------------------------- nesting */

const tree = () => {
  const store = new FolderStore({ storage: memoryStorage(), vault: null });
  const top = store.create('Abandoned');
  const mid = store.create('Churches', { parentId: top.id });
  const deep = store.create('Stone', { parentId: mid.id });
  const other = store.create('Covered bridges');
  return { store, top, mid, deep, other };
};

test('folders: a folder can be filed inside another, and knows where it sits', () => {
  const { store, top, mid, deep, other } = tree();
  assert.equal(store.depthOf(top.id), 0);
  assert.equal(store.depthOf(mid.id), 1);
  assert.equal(store.depthOf(deep.id), 2);
  assert.equal(store.pathOf(deep.id), 'Abandoned \u203a Churches \u203a Stone');
  assert.deepEqual(store.childrenOf(top.id).map((f) => f.name), ['Churches']);
  assert.deepEqual(store.descendantsOf(top.id).map((f) => f.name), ['Churches', 'Stone']);
  assert.deepEqual(store.childrenOf(null).map((f) => f.name), ['Abandoned', 'Covered bridges']);
  assert.deepEqual(store.ancestorsOf(deep.id).map((f) => f.name), ['Abandoned', 'Churches']);
  assert.equal(store.depthOf(other.id), 0);
});

/*
 * The two ways a tree stops being a tree: a loop, which cuts a branch loose
 * from the root and loses it, and a branch deeper than the panel can show.
 */
/*
 * Opening a folder so something inside it can be reached.
 *
 * The bug: Edit on a waypoint's details card jumped to the folder list and
 * hung the editor off the pin's row without checking whether that row was
 * inside a folded body. A shut folder keeps its rows in the document - it is
 * the body around them that is hidden - so the row was found, the editor was
 * built where nobody could see it, and Edit read as being dumped on a folder
 * listing for no reason. That is how it was reported.
 */
test('folders: revealing a pin opens the folder it is filed in', () => {
  const { store, top } = tree();
  store.update(top.id, { collapsed: true });
  assert.equal(store.get(top.id).collapsed, true);

  assert.equal(store.reveal(top.id), 1, 'one folder had to be opened');
  assert.equal(store.get(top.id).collapsed, false);
});

test('folders: it opens the whole branch, not just the folder named', () => {
  /*
   * The half-fix that looks right. Opening "Stone" while "Abandoned" above it
   * is still shut leaves the row exactly as invisible as it was, because the
   * outer body is what is hidden.
   */
  const { store, top, mid, deep } = tree();
  for (const id of [top.id, mid.id, deep.id]) store.update(id, { collapsed: true });

  assert.equal(store.reveal(deep.id), 3);
  assert.equal(store.foldedAway(deep.id), false, 'something above it is still shut');
  for (const id of [top.id, mid.id, deep.id]) {
    assert.equal(store.get(id).collapsed, false, id);
  }
});

test('folders: a folder already open is left alone', () => {
  // Nothing to change means nothing to save and nothing to redraw. A reveal
  // that emitted anyway would rebuild the list under an editor that is being
  // opened onto it.
  const { store, deep } = tree();
  let announced = 0;
  store.onChange(() => { announced += 1; });

  assert.equal(store.reveal(deep.id), 0);
  assert.equal(announced, 0, 'it announced a change it did not make');
});

test('folders: opening three levels is one announcement, not three', () => {
  const { store, top, mid, deep } = tree();
  for (const id of [top.id, mid.id, deep.id]) store.update(id, { collapsed: true });

  let announced = 0;
  store.onChange(() => { announced += 1; });
  store.reveal(deep.id);
  assert.equal(announced, 1, 'each folder announced separately');
});

test('folders: revealing something that is not there changes nothing', () => {
  const { store } = tree();
  assert.equal(store.reveal('no-such-folder'), 0);
  assert.equal(store.reveal(undefined), 0);
  assert.equal(store.reveal(null), 0);
});

test('folders: an opened folder stays open across a reload', () => {
  // Folding is remembered, so un-folding has to be too - otherwise the next
  // load shuts it again and the editor that was opened into it is orphaned.
  const storage = memoryStorage();
  const store = new FolderStore({ storage, vault: null });
  const folder = store.create('Abandoned');
  store.update(folder.id, { collapsed: true });
  store.reveal(folder.id);

  const reloaded = new FolderStore({ storage, vault: null });
  assert.equal(reloaded.get(folder.id).collapsed, false);
});

test('folders: a folder cannot be filed inside itself or its own branch', () => {
  const { store, top, mid, deep } = tree();
  assert.equal(store.canNestUnder(top.id, top.id), false, 'not itself');
  assert.equal(store.canNestUnder(top.id, mid.id), false, 'not its own child');
  assert.equal(store.canNestUnder(top.id, deep.id), false, 'nor further down its own branch');
  assert.equal(store.setParent(top.id, mid.id), false);
  assert.equal(store.get(top.id).parentId, null, 'and it did not move');
});

test('folders: nesting stops at the depth the panel can show', () => {
  const { store, top, mid, deep, other } = tree();
  // Three levels means depths 0, 1 and 2. Stone is at the bottom of that, so
  // nothing may go under it.
  assert.equal(store.canNestUnder(other.id, deep.id), false);

  // A leaf has room anywhere there is a level left.
  const leaf = store.create('Fire towers');
  assert.equal(store.canNestUnder(leaf.id, mid.id), true);
  assert.equal(store.setParent(leaf.id, mid.id), true);
  assert.equal(store.depthOf(leaf.id), 2);

  // A branch is measured by its deepest folder, not by its own depth: moving
  // Churches carries Stone with it, so it may sit at the top or one below,
  // and nowhere that would put Stone at three.
  assert.equal(store.canNestUnder(mid.id, other.id), true, 'one below the top still fits');
  const under = store.create('Kentucky', { parentId: other.id });
  assert.equal(store.canNestUnder(mid.id, under.id), false, 'two below does not');
  assert.equal(store.setParent(mid.id, under.id), false);
  assert.equal(store.get(mid.id).parentId, top.id, 'and it did not move');
});

test('folders: moving a folder tells both ends, so a sync carries the whole tree', () => {
  const { store, top, mid, other } = tree();
  const seen = [];
  store.onChange((_store, changed) => seen.push([].concat(changed || [])));
  const leaf = store.create('Mills');
  seen.length = 0;

  assert.equal(store.setParent(leaf.id, top.id), true);
  assert.deepEqual(seen[0].sort(), [leaf.id, top.id].sort(), 'the folder and its new parent');

  seen.length = 0;
  assert.equal(store.setParent(leaf.id, other.id), true);
  assert.deepEqual(seen[0].sort(), [leaf.id, top.id, other.id].sort(), 'and the one it left');
  assert.equal(store.setParent(leaf.id, other.id), false, 'moving it where it already is changes nothing');
  assert.equal(mid.parentId, top.id, 'nothing else moved');
});

/*
 * Hiding a drawer hides what is in it. The stored setting is left alone, so
 * opening the drawer again brings back exactly what was showing before.
 */
test('folders: hiding a folder hides everything filed under it', () => {
  const { store, top, mid, deep, other } = tree();
  store.addFeatures(deep.id, [waypoint('Under three')]);
  store.addFeatures(other.id, [waypoint('Elsewhere', -85)]);

  assert.equal(store.showing(store.get(deep.id)), true);
  assert.equal(store.toGeoJSON().features.length, 2);

  store.update(top.id, { visible: false });
  assert.equal(store.showing(store.get(deep.id)), false, 'three levels down still goes dark');
  assert.equal(store.get(deep.id).visible, true, 'but its own switch is untouched');
  assert.equal(store.toGeoJSON().features.length, 1, 'and the map drops the branch');
  assert.equal(store.showing(store.get(other.id)), true, 'a different branch is unaffected');

  store.update(top.id, { visible: false });
  store.update(mid.id, { visible: false });
  store.update(top.id, { visible: true });
  assert.equal(store.showing(store.get(deep.id)), false, 'the middle folder is still shut');
});

/*
 * Deleting a drawer must not delete what somebody filed inside it. A folder
 * holding four hundred pins is not something to lose to a mis-tap on a parent.
 */
test('folders: deleting a folder moves its children up, it does not take them', () => {
  const { store, top, mid, deep } = tree();
  store.addFeatures(deep.id, [waypoint('Kept')]);

  store.remove(mid.id);
  assert.equal(store.get(mid.id), null);
  assert.equal(store.get(deep.id).parentId, top.id, 'Stone takes the place its parent had');
  assert.equal(store.get(deep.id).items.length, 1, 'and keeps its pins');

  store.remove(top.id);
  assert.equal(store.get(deep.id).parentId, null, 'and moves to the top when that goes too');
});

test('folders: nesting survives being written out and read back', async () => {
  const vault = memoryVault();
  const first = new FolderStore({ storage: memoryStorage(), vault });
  const top = first.create('Abandoned');
  first.create('Churches', { parentId: top.id });
  await first.flush();

  const second = new FolderStore({ storage: memoryStorage(), vault });
  await second.hydrate();
  assert.equal(second.pathOf(second.childrenOf(second.list()[0].id)[0].id),
    'Abandoned \u203a Churches');
});

test('folders: a folder created under one that is not there lands at the top', () => {
  const store = new FolderStore({ storage: memoryStorage(), vault: null });
  const folder = store.create('Orphan', { parentId: 'f_gone' });
  assert.equal(folder.parentId, null);
});

/*
 * Nesting is a flat list with an indent, not a folder inside a folder's own
 * body, so "folded" has to be asked about the whole line of parents. Without
 * that, shutting a folder hid its own empty body and left everything filed
 * under it exactly where it was.
 */
test('folders: a folder inside a folded one counts as folded away', () => {
  const { store, top, mid, deep, other } = tree();
  assert.equal(store.foldedAway(mid.id), false);

  store.update(top.id, { collapsed: true });
  assert.equal(store.foldedAway(mid.id), true, 'the child goes away with it');
  assert.equal(store.foldedAway(deep.id), true, 'and so does the one under that');
  assert.equal(store.foldedAway(top.id), false, 'the folded folder is still itself shown');
  assert.equal(store.foldedAway(other.id), false, 'another branch is unaffected');

  assert.equal(store.get(mid.id).collapsed, false, 'nobody else was folded to do it');
});

/*
 * A folder holding no pins of its own and a child holding a hundred and thirty
 * is not empty, and "0" beside it - while it is folded shut over them - is a
 * number the reader has no way to check.
 */
test('folders: a folder counts what is in the folders inside it', () => {
  const { store, top, mid, deep } = tree();
  store.addFeatures(deep.id, [waypoint('Deep one'), waypoint('Deep two', -85)]);
  store.addFeatures(mid.id, [waypoint('Middle', -86)]);

  assert.equal(store.counts(store.get(top.id)).total, 0, 'it holds no pins of its own');
  assert.equal(store.branchCounts(top.id).total, 3, 'but three are filed under it');
  assert.equal(store.branchCounts(mid.id).total, 3, 'itself and what is below');
  assert.equal(store.branchCounts(deep.id).total, 2);
  assert.equal(store.branchCounts('nope').total, 0);
});

/*
 * replaceAll rebuilds every folder field by field, which is how a sync applies
 * a merge. Anything not named there is not defaulted, it is deleted - on every
 * sync, silently. Nesting was lost that way: the move saved to disk, and the
 * next sync put it back at the top.
 *
 * So this compares the whole shape rather than one field, and will fail the
 * next time a field is added and forgotten here.
 */
test('folders: a sync round trip keeps every field a folder has', () => {
  const store = new FolderStore({ storage: memoryStorage(), vault: null });
  const top = store.create('Transport', { trip: { from: '2026-05-01', to: '2026-05-03' } });
  const child = store.create('Railroads', { parentId: top.id });
  store.addFeatures(child.id, [waypoint('Trestle')]);
  store.update(child.id, { visible: false, collapsed: true });

  const before = store.snapshot();
  store.replaceAll(before);
  const after = store.list();

  assert.deepEqual(after.map((folder) => Object.keys(folder).sort()),
    before.map((folder) => Object.keys(folder).sort()), 'no field disappears');
  for (const [index, folder] of after.entries()) {
    assert.deepEqual(folder, before[index], `${folder.name} came back different`);
  }
  assert.equal(store.get(child.id).parentId, top.id, 'and it is still filed inside');
  assert.equal(store.pathOf(child.id), 'Transport \u203a Railroads');
});

/* --------------------------------------------- the folder nobody chose */

test('folders: a saved pin has somewhere to go that nobody has to pick', () => {
  /*
   * Saving used to drop a pin into `folders[folders.length - 1]` - the end of
   * the array, which is whichever folder was created most recently. Nothing
   * chose it and nothing said so, so pins accumulated in a real collection
   * somebody was keeping for something else. Reported as "it defaults to a
   * folder; in my account that's Transport".
   */
  const store = new FolderStore({ storage: memoryStorage() });
  store.create('Waterfalls');
  store.create('Transport');

  const target = store.unfiled();
  assert.equal(target.id, UNFILED_ID);
  assert.equal(target.name, UNFILED_NAME);
  assert.notEqual(target.id, store.list()[store.list().length - 2].id,
    'the pin still lands in whatever folder happens to be newest');

  // Made once, then found. Two calls must not make two of it.
  assert.equal(store.unfiled().id, target.id);
  assert.equal(store.list().filter(isUnfiled).length, 1);
});

test('folders: nothing has to exist before the first save', () => {
  // The empty account is the case the old code special-cased with a folder
  // called "Saved places"; there is one answer now, not two.
  const store = new FolderStore({ storage: memoryStorage() });
  assert.equal(store.list().length, 0);
  assert.equal(store.unfiled().id, UNFILED_ID);
  assert.equal(store.list().length, 1);
});

test('folders: the reserved folder keeps its name and cannot be deleted', () => {
  /*
   * Both refusals are about the same thing. Renaming leaves an account with
   * somewhere pins arrive that is no longer called anything meaningful and no
   * way to get the name back; deleting either takes the pins inside with it or
   * does nothing at all, because the next save makes it again.
   */
  const store = new FolderStore({ storage: memoryStorage() });
  const unfiled = store.unfiled();

  assert.equal(store.rename(UNFILED_ID, 'Everything'), null);
  assert.equal(store.get(UNFILED_ID).name, UNFILED_NAME);

  assert.equal(store.remove(UNFILED_ID), null);
  assert.equal(store.get(UNFILED_ID)?.id, UNFILED_ID);

  // And an ordinary folder is untouched by any of it.
  const ordinary = store.create('Waterfalls');
  assert.equal(store.rename(ordinary.id, 'Falls').name, 'Falls');
  assert.equal(store.remove(ordinary.id).deleted, true);
  assert.equal(store.get(ordinary.id), null);
  assert.equal(unfiled.id, UNFILED_ID);
});

test('folders: importing into "Unfiled" finds the reserved one', () => {
  // `ensure` is what an import calls for each named folder in the file, and
  // its own fallback name is Unfiled - so without this a KML with an unnamed
  // folder produced a second folder called Unfiled that was not the special
  // one, and only one of the two would behave.
  const store = new FolderStore({ storage: memoryStorage() });
  assert.equal(store.ensure('Unfiled').id, UNFILED_ID);
  assert.equal(store.ensure('unfiled').id, UNFILED_ID);
  assert.equal(store.ensure('').id, UNFILED_ID);
  assert.equal(store.list().filter(isUnfiled).length, 1);
  assert.equal(store.list().length, 1);

  // A folder that merely starts with the word is somebody's own.
  assert.notEqual(store.ensure('Unfiled trips').id, UNFILED_ID);
});

test('folders: a reader cannot be handed the reserved id by accident', () => {
  // `create` takes an id only so `unfiled()` can ask for that one. Everything
  // a reader makes gets a fresh id, or two accounts would collide on sync.
  const store = new FolderStore({ storage: memoryStorage() });
  const made = store.create('Unfiled');
  assert.notEqual(made.id, UNFILED_ID, 'a folder somebody names Unfiled is still their own');
  assert.equal(isUnfiled(made), false);
});

test('folders: the reserved folder sorts above the ones somebody made', () => {
  /*
   * The panel draws top-level folders alphabetically, which would bury this
   * one in the middle of a long list - and what arrives in it is whatever was
   * saved most recently, which is the thing most worth seeing on opening the
   * tab. Ordering rather than naming, so a folder called "Aardvark" cannot
   * take the place.
   */
  const store = new FolderStore({ storage: memoryStorage() });
  const aardvark = store.create('Aardvark');
  const unfiled = store.unfiled();
  const waterfalls = store.create('Waterfalls');

  const alphabetical = [aardvark, unfiled, waterfalls];
  assert.deepEqual(unfiledFirst(alphabetical).map((f) => f.name),
    [UNFILED_NAME, 'Aardvark', 'Waterfalls']);

  // The rest keep the order they arrived in, so the alphabetical sort the
  // panel did before this runs is not undone by it.
  assert.deepEqual(unfiledFirst([waterfalls, aardvark]).map((f) => f.name),
    ['Waterfalls', 'Aardvark']);
  assert.deepEqual(unfiledFirst([]), []);
});
