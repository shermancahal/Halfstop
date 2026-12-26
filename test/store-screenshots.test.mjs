/**
 * The store screenshot script, checked without taking a picture.
 *
 * Both stores refuse a screenshot of the wrong size at upload, after the whole
 * set has been taken on the Mac, so the sizes are worth knowing are right
 * before anybody runs it. The sample folders are checked against the folder
 * store, because a scene of folders that the app quietly drops is a picture
 * of an empty tab.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEVICES, APPLE_SIZES, SCENES, SAMPLE_FOLDERS, devicesFor, pixels, sceneURL, captionLayout, captionedHtml,
} from '../tools/build-store-screenshots.mjs';
import { ASSETS, SCALE, BASEMAPS, SPOTS, safeOffset, viewportFor, cropTo, PLAY_MAP } from '../tools/build-store-header.mjs';
import { SIZE as FEATURE_SIZE, featureGraphicOptions, featureGraphicHtml } from '../tools/build-feature-graphic.mjs';
import { OVERLAYS, BASEMAPS as APP_BASEMAPS } from '../assets/js/config.js';

const BASEMAP_IDS = APP_BASEMAPS.map((basemap) => basemap.id);
import { FolderStore, folderTree } from '../assets/js/lib/folders.js';
import { getPinIcon, DEFAULT_PIN_ICON } from '../assets/js/lib/pin-icons.js';

test('store screenshots: every Play device is exactly 9:16 or 16:9, inside its limits', () => {
  for (const [name, device] of Object.entries(DEVICES)) {
    if (device.store !== 'play') continue;
    const { width, height } = pixels(device);
    const [long, short] = [Math.max(width, height), Math.min(width, height)];
    assert.equal(long * 9, short * 16, `${name} is ${width} x ${height}`);
    assert.ok(short >= device.min && long <= device.max, `${name} is outside Play's limits`);
  }
});

test('store screenshots: every App Store device is a size App Store Connect takes', () => {
  for (const [name, device] of Object.entries(DEVICES)) {
    if (device.store !== 'apple') continue;
    const { width, height } = pixels(device);
    assert.ok(APPLE_SIZES[name], `${name} has no list of accepted sizes`);
    assert.ok(APPLE_SIZES[name].some(([w, h]) => w === width && h === height),
      `${name} comes out ${width} x ${height}, which App Store Connect refuses`);
  }
  // The two displays App Store Connect insists on are there: the 6.3"
  // iPhone (it refuses the 6.9" size in that slot) and the 13" iPad.
  assert.deepEqual(devicesFor('apple'), ['iphone-6.3', 'iphone-6.9', 'ipad-13']);
  assert.deepEqual([pixels(DEVICES['iphone-6.3']).width, pixels(DEVICES['iphone-6.3']).height], [1206, 2622]);
});

test('store screenshots: --only takes a device, a store, or both, and passes nonsense back', () => {
  assert.deepEqual(devicesFor(''), Object.keys(DEVICES));
  assert.deepEqual(devicesFor('play'), ['phone', 'tablet-7', 'tablet-10']);
  assert.deepEqual(devicesFor('ipad-13,apple'), ['ipad-13', 'iphone-6.3', 'iphone-6.9']);
  assert.deepEqual(devicesFor('bogus'), ['bogus']);
});

test('store screenshots: within both stores\' limits on how many', () => {
  // Play takes up to eight per device and the App Store up to ten.
  assert.ok(SCENES.length >= 2 && SCENES.length <= 8, `${SCENES.length} scenes`);
  assert.equal(new Set(SCENES.map((scene) => scene.file)).size, SCENES.length, 'two scenes share a file');
  for (const scene of SCENES) assert.match(sceneURL('https://app.halfstop.app/', scene), /\/map\.html/);
});

test('store screenshots: the sample folders are folders the app keeps, nested as meant', () => {
  const memory = new Map();
  const storage = {
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => memory.set(key, String(value)),
    removeItem: (key) => memory.delete(key),
  };
  storage.setItem('ab-maps-folders-v1', JSON.stringify(SAMPLE_FOLDERS));
  const store = new FolderStore({ storage, vault: null });
  store.load();

  const tree = folderTree(store.list()).map(({ folder, depth }) => `${depth}:${folder.name}`);
  assert.deepEqual(tree, ['0:Grand Teton, October', '1:Sunrise', '1:Sunset', '0:Scouting list']);
  assert.equal(store.totals().waypoints, 8);

  // Every symbol is one the app draws, not the plain pin it falls back to.
  for (const folder of SAMPLE_FOLDERS.folders) {
    for (const item of folder.items) {
      const icon = item.feature.properties.icon;
      assert.ok(icon && icon !== DEFAULT_PIN_ICON && getPinIcon(icon)?.id === icon, `${item.feature.properties.name}: ${icon}`);
    }
  }
});

test('store screenshots: every scene has a short caption, and the first is the light with its lines drawn', () => {
  for (const scene of SCENES) {
    assert.ok(scene.caption && scene.caption.length <= 48, `${scene.file}: "${scene.caption}"`);
    assert.doesNotMatch(scene.caption, /[\u2013\u2014]|best|#1|download/i, `${scene.file} caption`);
  }
  assert.equal(SCENES[0].file, '1-light.png');
  assert.equal(SCENES[0].draw, true);
});

test('store screenshots: the getting-there scene asks for layers the app has', () => {
  const scene = SCENES.find((entry) => entry.file === '2-roads-trails.png');
  const asked = new URL(sceneURL('https://app.halfstop.app/', scene)).searchParams.get('o').split(',');
  for (const id of ['usfs-mvum', 'usfs-trails']) {
    assert.ok(asked.includes(id), `${id} not asked for`);
    assert.ok(OVERLAYS.some((overlay) => overlay.id === id), `${id} is not an overlay`);
  }
});

test('store screenshots: the caption takes under a fifth of each picture and the screen fits beside it', () => {
  for (const [name, device] of Object.entries(DEVICES)) {
    const size = pixels(device);
    const layout = captionLayout(size);
    assert.ok(layout.band / size.height <= 0.2, `${name}: caption band ${layout.band}`);
    assert.ok(layout.shotWidth <= size.width && layout.band + layout.shotHeight <= size.height, name);
    // The screen keeps the device's shape, so nothing in it is squashed.
    assert.ok(Math.abs(layout.shotWidth / layout.shotHeight - size.width / size.height) < 0.002, name);
  }
  const html = captionedHtml({ width: 1080, height: 1920, caption: 'Rocks & <trails>', shot: 'data:,' });
  assert.match(html, /Rocks &amp; &lt;trails&gt;/);
});

test('store header: Apple\'s sizes, the safe area inside the picture, and whole CSS pixels', () => {
  assert.deepEqual([ASSETS.header.width, ASSETS.header.height], [3840, 1646]);
  const { width, height } = ASSETS.search;
  assert.equal(width * 2, height * 3, 'search artwork is 3:2');
  assert.ok(width >= 1920 && width <= 3840, 'search artwork is inside Apple\'s range');
  for (const [name, asset] of Object.entries(ASSETS)) {
    const { safe } = asset;
    assert.ok(safe.x >= 0 && safe.y >= 0 && safe.x + safe.width <= asset.width && safe.y + safe.height <= asset.height, name);
    // The page drawn at SCALE covers the asset, with less than a CSS pixel over.
    const page = viewportFor(asset);
    assert.ok(page.width * SCALE >= asset.width && page.width * SCALE - asset.width < SCALE, name);
    assert.ok(page.height * SCALE >= asset.height && page.height * SCALE - asset.height < SCALE, name);
    // Under the map engine's 4096-pixel canvas cap, so it is not stretched.
    assert.ok(page.width * SCALE <= 4096 && page.height * SCALE <= 4096, name);
    const [dx, dy] = safeOffset(asset);
    assert.ok(Math.abs(dx) < 2 && Math.abs(dy) < 2, `${name}: the safe area is centred, off by ${dx}, ${dy}`);
  }
  assert.deepEqual(Object.keys(BASEMAPS), ['house', 'usgs-topo', 'byways-mapbox']);
  // Each names a basemap the app has, so ?b= does not fall back to the default.
  for (const { b } of Object.values(BASEMAPS)) if (b) assert.ok(BASEMAP_IDS.includes(b), b);
  for (const [name, spot] of Object.entries(SPOTS)) {
    assert.ok(spot.name && Math.abs(spot.lat) <= 90 && Math.abs(spot.lon) <= 180, name);
    assert.ok(spot.zoom > 0 && spot.zoom < 20, name);
    assert.doesNotThrow(() => new Intl.DateTimeFormat('en-US', { timeZone: spot.tz }), name);
  }
});

test('store header: a screenshot is cut to the asset evenly from both edges', () => {
  // Four rows of one pixel each, numbered by their red channel.
  const png = { width: 1, height: 4, rgba: new Uint8Array([0, 0, 0, 255, 1, 0, 0, 255, 2, 0, 0, 255, 3, 0, 0, 255]) };
  const cut = cropTo(png, 1, 2);
  assert.deepEqual([cut.width, cut.height], [1, 2]);
  assert.deepEqual([cut.rgba[0], cut.rgba[4]], [1, 2]);
  assert.equal(cropTo(png, 1, 4), png);
});

test('feature graphic: the map behind it is twice Play\'s size, with the pin right of the name', () => {
  assert.deepEqual([FEATURE_SIZE.width, FEATURE_SIZE.height], [1024, 500]);
  assert.deepEqual([PLAY_MAP.width, PLAY_MAP.height], [FEATURE_SIZE.width * 2, FEATURE_SIZE.height * 2]);
  const page = viewportFor(PLAY_MAP);
  assert.deepEqual([page.width * SCALE, page.height * SCALE], [PLAY_MAP.width, PLAY_MAP.height]);
  const { safe } = PLAY_MAP;
  assert.ok(safe.x >= 0 && safe.y >= 0 && safe.x + safe.width <= PLAY_MAP.width && safe.y + safe.height <= PLAY_MAP.height);
  // The pin sits in the right third, where the navy has faded out.
  assert.ok((safe.x + safe.width / 2) / PLAY_MAP.width > 0.72);
});

test('feature graphic: the map by default, the photograph on request, nonsense refused', () => {
  assert.deepEqual(featureGraphicOptions([]), { photo: false, spot: 'new-river-gorge', basemap: 'byways-mapbox' });
  assert.equal(featureGraphicOptions(['--photo']).photo, true);
  assert.equal(featureGraphicOptions(['--spot=dolly-sods', '--basemap=usgs-topo']).spot, 'dolly-sods');
  assert.throws(() => featureGraphicOptions(['--spot=nowhere']), /No such spot/);
  assert.throws(() => featureGraphicOptions(['--basemap=nope']), /No such basemap/);
  const html = featureGraphicHtml({ background: 'data:,', mark: 'data:,', name: 'Halfstop', tagline: 'Find the spot.', map: true });
  assert.match(html, /rgba\(31,40,70,0\) 72%/, 'the navy fades out so the map shows');
});
