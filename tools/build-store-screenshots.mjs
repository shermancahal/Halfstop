#!/usr/bin/env node
/**
 * Screenshots for the store listings: Google Play's phone, 7" and 10" tablet,
 * and the App Store's 6.3" and 6.9" iPhone and 13" iPad.
 *
 * Usage:  node tools/build-store-screenshots.mjs [site] [--only=play|apple|phone,ipad-13,...]
 *
 *   site   where to photograph, default https://app.halfstop.app/ - the
 *          website is the app, so the live site is what the app shows
 *   --only the devices to take, default all six; `play` and `apple` name
 *          each store's set
 *
 * CHROMIUM_PATH picks the browser, for a machine where Playwright's own
 * Chromium is not installed: any Chromium will do - Chrome, Brave, Edge.
 * HEADED=1 shows its windows while it works, which uses the machine's own
 * graphics rather than the hidden browser's, for when screenshots time out.
 *
 * Play asks for 16:9 or 9:16 exactly. Phone and 7" tablet screenshots are
 * 320 to 3840 pixels a side, 10" tablet ones 1080 to 7680. A device's own
 * screenshots are rarely either ratio and would need cropping by hand, so
 * these are taken in a browser the size of each device instead - see DEVICES.
 *
 * The App Store asks for exact sizes instead, from a short list per display:
 * these are the 6.9" iPhone (the 16 Pro Max's screen) and the 13" iPad, the
 * two App Store Connect requires - it scales them down for every smaller
 * device. The iPad is needed because the app runs on one, as Capacitor's
 * project is set up to.
 * The tablets are landscape and wider than the 820 px the map switches to its
 * phone layout at, so they show the panel beside the map rather than over it,
 * which is what somebody on a tablet actually gets.
 *
 * Run it on a machine that can reach the map tiles - the Mac, not a sandbox
 * that cannot - because a screenshot of a map whose tiles failed is an empty
 * beige rectangle with buttons on it, and nothing here can tell the
 * difference. Look at every one before uploading.
 *
 * Each scene is a link, not a sequence of taps, so one that comes out wrong
 * can be changed on its own: the view is the `#view=zoom/lat/lon` the map
 * writes into the address bar, and the rest is what writeURL() in viewer.js
 * writes - `b` the basemap, `o` the visible overlays, `p` and `pn` a shared
 * pin. A scene that fails is reported and skipped, and the rest are taken.
 */

import {
  mkdir, readdir, readFile, unlink, writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { OVERLAYS } from '../assets/js/config.js';
import { STORAGE_KEY as FOLDERS_KEY } from '../assets/js/lib/folders.js';
import { decodePNG, encodePNG } from './raster.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Under docs/, like the feature graphic: for Play Console, not for visitors.
// One folder per device, since Play asks for each set separately. The
// pictures with a caption over them go in the device's folder, and the plain
// screen they were made from in raw/ inside it, so either can be uploaded.
const OUT = path.join(ROOT, 'docs', 'store', 'screenshots');

/**
 * The devices, as a viewport in CSS pixels and a device pixel ratio. Each
 * multiplies out to a size its store accepts:
 *
 *   phone      360 x 640   at 3  = 1080 x 1920   Play, 9:16
 *   tablet-7   1024 x 576  at 2  = 2048 x 1152   Play, 16:9
 *   tablet-10  1280 x 720  at 2  = 2560 x 1440   Play, 16:9
 *   iphone-6.3 402 x 874   at 3  = 1206 x 2622   App Store, 6.3" display
 *   iphone-6.9 440 x 956   at 3  = 1320 x 2868   App Store, 6.9" display
 *   ipad-13    1024 x 1366 at 2  = 2048 x 2732   App Store, 13" display
 *
 * The 6.3" set is the one App Store Connect requires ("iPhone with Dynamic
 * Island, medium display": the iPhone 15, 16 and 17 and their Pro models),
 * and the only iPhone slot it offers until one is filled. It refuses the
 * 6.9" size there; that set is optional, for the large iPhones.
 *
 * The iPad is portrait and 1024 wide, past the 820 px the map switches to
 * its phone layout at, so it shows the panel beside the map as an iPad does.
 */
export const DEVICES = {
  phone: { store: 'play', viewport: { width: 360, height: 640 }, scale: 3, min: 320, max: 3840 },
  'tablet-7': { store: 'play', viewport: { width: 1024, height: 576 }, scale: 2, min: 320, max: 3840 },
  'tablet-10': { store: 'play', viewport: { width: 1280, height: 720 }, scale: 2, min: 1080, max: 7680 },
  'iphone-6.3': { store: 'apple', viewport: { width: 402, height: 874 }, scale: 3 },
  'iphone-6.9': { store: 'apple', viewport: { width: 440, height: 956 }, scale: 3 },
  'ipad-13': { store: 'apple', viewport: { width: 1024, height: 1366 }, scale: 2 },
};

/**
 * The portrait sizes App Store Connect takes for each display, from Apple's
 * screenshot specifications. Anything else is refused at upload, so the
 * devices above are checked against these in the tests.
 */
export const APPLE_SIZES = {
  'iphone-6.3': [[1179, 2556], [1206, 2622]],
  'iphone-6.9': [[1260, 2736], [1290, 2796], [1320, 2868]],
  'ipad-13': [[2064, 2752], [2048, 2732]],
};

/**
 * The devices `--only` names: a device, or a store's whole set. A name that
 * is neither comes back as it is, for the caller to report.
 */
export function devicesFor(only = '') {
  const names = String(only).split(',').map((name) => name.trim()).filter(Boolean);
  if (!names.length) return Object.keys(DEVICES);
  const out = [];
  for (const name of names) {
    const set = Object.keys(DEVICES).filter((device) => DEVICES[device].store === name);
    if (DEVICES[name]) out.push(name);
    else if (set.length) out.push(...set);
    else out.push(name);
  }
  return [...new Set(out)];
}

/** The pixel size a device's screenshots come out at. */
export function pixels({ viewport, scale }) {
  return { width: viewport.width * scale, height: viewport.height * scale };
}
// Play's limit is 8 MB; a satellite scene as PNG can come close.
const MAX_BYTES = 7.5 * 1024 * 1024;
// A screenshot waits for the page to draw a frame, which a map still
// decoding tiles can take a while to give up.
const SHOT_TIMEOUT = 60000;
// Tries per scene, each in a browser of its own.
const ATTEMPTS = 2;
// Where "From here" measures from on the pin: Jackson, Wyoming, down the
// valley from the pin, so the distance and bearing read as a real drive.
const STANDING = { latitude: 43.4799, longitude: -110.7624 };

/** The overlays that are on by default, plus `extra`, as the `o` parameter. */
function overlaysWith(extra = []) {
  const on = OVERLAYS.filter((overlay) => overlay.enabled).map((overlay) => overlay.id);
  return [...new Set([...on, ...extra])].join(',');
}

/** A saved pin, in the shape the folder store keeps one. */
const samplePin = (id, name, [lat, lon], icon, description = '') => ({
  id,
  feature: {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [lon, lat] },
    properties: { kind: 'waypoint', name, icon, ...(description ? { description } : {}) },
  },
});

/**
 * A photographer's folders for a week in the Tetons, for the folders scene.
 *
 * Put in the browser's storage before the page loads, the way the app keeps
 * them, so the picture is the real Folders tab drawing real folders rather
 * than a mock-up. Nested, because folders inside folders is the thing a list
 * of pins cannot show; the places are real and roughly where they are.
 */
export const SAMPLE_FOLDERS = {
  version: 1,
  folders: [
    {
      id: 'f_tetons', name: 'Grand Teton, October', color: '#e8590c', items: [],
    },
    {
      id: 'f_sunrise', name: 'Sunrise', color: '#f59f00', parentId: 'f_tetons',
      items: [
        samplePin('i_mg0a0001_1', 'Oxbow Bend', [43.8547, -110.5883], 'photo',
          'Fog off the river until about 7:30. Moran in the water when it is still.'),
        samplePin('i_mg0a0002_2', 'Mormon Row barns', [43.6656, -110.6635], 'barn',
          'The Moulton barn faces the Tetons. First light hits the peaks before the barn.'),
        samplePin('i_mg0a0003_3', 'Schwabacher Landing', [43.7154, -110.6730], 'water',
          'Beaver ponds. Reflections best before the wind gets up.'),
      ],
    },
    {
      id: 'f_sunset', name: 'Sunset', color: '#7e22ce', parentId: 'f_tetons',
      items: [
        samplePin('i_mg0a0004_4', 'Snake River Overlook', [43.7546, -110.6228], 'viewpoint',
          'Where Ansel Adams stood. The trees have grown since.'),
        samplePin('i_mg0a0005_5', 'Signal Mountain summit', [43.8437, -110.6165], 'peak'),
        samplePin('i_mg0a0006_6', 'String Lake', [43.7862, -110.7290], 'water'),
      ],
    },
    {
      id: 'f_scouting', name: 'Scouting list', color: '#0f766e',
      items: [
        samplePin('i_mg0a0007_7', 'Jenny Lake trailhead', [43.7526, -110.7210], 'hiking'),
        samplePin('i_mg0a0008_8', 'Taggart Lake trailhead', [43.6930, -110.7329], 'hiking'),
      ],
    },
  ],
};

/*
 * The scenes, in the order the store description runs: the light first, then
 * getting there, then the map and the pins. The first three are what both
 * stores show before anybody scrolls, and in search results.
 *
 * `caption` is the line over the picture. Short enough for two lines on a
 * phone and one on a tablet, and a plain statement of what the screen shows,
 * since Apple and Google both refuse captions that claim more than the app
 * does.
 */
export const SCENES = [
  {
    file: '1-light.png',
    what: 'A pin: sunrise, sunset, golden and blue hour, with its lines toward the sun and moon',
    caption: 'Sunrise, sunset and golden hour at every pin',
    params: { p: '43.854700,-110.588300', pn: 'Oxbow Bend' },
    hash: '#view=13/43.85470/-110.58830',
    // A shared pin opens its card, which fills a phone's screen: closed, so
    // the details are what is photographed. They open with the sections
    // folded - over the map on a phone, beside it on a tablet - so unfold the
    // one with the sun and moon in it, and press Draw for the lines.
    dismiss: true,
    open: 'details',
    expand: ['Photography'],
    ready: 'text=Sunrise',
    draw: true,
  },
  {
    file: '2-roads-trails.png',
    what: 'Getting there: forest roads and every Forest Service trail by name, Dolly Sods, West Virginia',
    caption: 'Forest roads and trails, named on the map',
    // The middle of the wilderness, where the named trails are thickest
    // (a dozen and more in a few kilometers, counted against the Forest
    // Service's own service), with Forest Road 75 along the east edge. On the
    // USGS topo: on the green house topo the green trails all but vanish.
    params: { b: 'usgs-topo', o: overlaysWith(['usfs-mvum', 'usfs-trails']) },
    hash: '#view=13.1/39.0300/-79.3300',
  },
  {
    file: '3-public-land.png',
    what: 'Public land: BLM, national park and state trust land around Moab',
    caption: 'Public land, so you know where you can stop',
    params: { b: 'usgs-topo', o: overlaysWith(['public-lands']) },
    hash: '#view=10/38.6200/-109.6000',
  },
  {
    file: '4-night-sky.png',
    what: 'Sky brightness: where the dark skies are, with its scale along the bottom',
    caption: 'Find dark skies for the Milky Way',
    params: { o: overlaysWith(['sky-brightness']) },
    hash: '#view=5.6/39.2000/-111.2000',
  },
  {
    file: '5-folders.png',
    what: 'Folders: a trip\'s places, sunrise and sunset, on the map beside them',
    caption: 'Your spots in folders, by trip',
    params: {},
    hash: '#view=10.4/43.7750/-110.6650',
    folders: SAMPLE_FOLDERS,
    open: 'folders',
  },
  {
    file: '6-satellite.png',
    what: 'Satellite imagery: Horseshoe Bend',
    caption: 'Satellite imagery for scouting',
    params: { b: 'esri-imagery' },
    hash: '#view=15.2/36.8790/-111.5105',
  },
  {
    file: '7-layers.png',
    what: 'The layers: basemaps and overlays',
    caption: 'Topo, public land, weather and sky layers',
    params: {},
    hash: '#view=9/38.5700/-109.5500',
    open: 'layers',
  },
];

/**
 * Where the caption and the screen go in a picture `width` x `height`.
 *
 * The caption takes the top sixth, under the fifth of the picture that
 * Play's guidance allows for text, and the screen sits below it at the same
 * shape as the device, scaled to fit with a margin under it.
 */
export function captionLayout({ width, height }) {
  const portrait = height > width;
  const band = Math.round(height * 0.17);
  const margin = Math.round(height * 0.035);
  const shotHeight = height - band - margin;
  const shotWidth = Math.round((width * shotHeight) / height);
  return {
    band,
    shotWidth,
    shotHeight,
    font: Math.round(portrait ? width * 0.062 : height * 0.065),
    radius: Math.round(Math.min(width, height) * 0.03),
    frame: Math.max(2, Math.round(Math.min(width, height) * 0.0025)),
  };
}

const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
}[c]));

/**
 * The page a captioned picture is photographed from: the caption in the
 * site's serif over the screen, on the navy of the Play feature graphic so
 * the listing reads as one set.
 */
export function captionedHtml({ width, height, caption, shot }) {
  const { band, shotWidth, shotHeight, font, radius, frame } = captionLayout({ width, height });
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; }
  body {
    background: #1f2846; color: #f2ece3;
    display: flex; flex-direction: column; align-items: center;
    font-family: "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Charter, "Bitstream Charter", Georgia, serif;
  }
  .caption {
    height: ${band}px; box-sizing: border-box; padding: 0 ${Math.round(width * 0.07)}px;
    display: flex; align-items: center; justify-content: center; text-align: center;
    font-size: ${font}px; font-weight: 600; line-height: 1.15; letter-spacing: -0.005em;
    text-wrap: balance;
  }
  img {
    width: ${shotWidth}px; height: ${shotHeight}px; display: block; box-sizing: border-box;
    border-radius: ${radius}px; border: ${frame}px solid rgba(242, 236, 227, 0.28);
    box-shadow: 0 ${Math.round(radius * 0.6)}px ${radius * 2}px rgba(0, 0, 0, 0.4);
  }
</style></head><body><div class="caption">${escapeHtml(caption)}</div><img src="${shot}" alt=""></body></html>`;
}

/** The address of one scene on `site`. */
export function sceneURL(site, scene) {
  const url = new URL('map.html', site);
  url.search = new URLSearchParams(scene.params).toString();
  url.hash = scene.hash;
  return url.href;
}

export async function settle(page) {
  // Tiles stream in for a while after load; wait for the network to go
  // quiet, but not forever - a server that keeps a request open would hold
  // this to its timeout on every scene.
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
  // And until the map has drawn what arrived: drawn in software, the tiles
  // land well after the network goes quiet, and a picture taken then has
  // blank squares in it.
  await page.waitForFunction(() => {
    const map = globalThis.abmapMap;
    return !map?.loaded || (map.loaded() && map.areTilesLoaded());
  }, null, { timeout: 30000, polling: 250 }).catch(() => {});
  // Fades, label placement, the last raster tiles decoding.
  await page.waitForTimeout(2500);
}

/** One scene on one page; throws if something on the way fails. */
async function take(page, site, scene, folder) {
  if (scene.folders) {
    await page.addInitScript(([key, payload]) => {
      try { localStorage.setItem(key, payload); } catch { /* the scene shows no folders */ }
    }, [FOLDERS_KEY, JSON.stringify(scene.folders)]);
  }
  await page.goto(sceneURL(site, scene), { waitUntil: 'load', timeout: 60000 });
  await settle(page);

  if (scene.dismiss) {
    // A card's own Close, so the app closes it the way a tap would.
    const close = page.locator('.maplibregl-popup button, .mapboxgl-popup button', { hasText: /^Close$/ }).first();
    if (await close.count()) await close.click();
    await page.waitForTimeout(400);
  }
  if (scene.open) {
    // The four tab buttons: down the left on a tablet, along the bottom on a
    // phone. Pressing a lit one closes the panel, so only an unlit one is
    // pressed. A page without them (an older site, a phone held sideways)
    // has the menu button and the tabs inside the panel instead.
    const tab = page.locator(`.rail-button[data-tab="${scene.open}"]`);
    if (await tab.isVisible()) {
      if (await tab.getAttribute('aria-pressed') !== 'true') await tab.click();
    } else {
      if (await page.locator('#panel').isHidden()) await page.locator('#panel-toggle').click();
      await page.locator(`.panel-tab[data-tab="${scene.open}"]`).click();
    }
    await page.waitForTimeout(800);
  }
  for (const title of scene.expand || []) {
    const summary = page.locator('summary.detail-block-summary', { hasText: title }).first();
    await summary.click();
    if (scene.ready) await page.locator(scene.ready).first().waitFor({ timeout: 15000 }).catch(() => {});
    if (scene.draw) {
      // Draw is the one tab on the sky row that is a switch: pressed, it
      // puts the lines toward the sun, the moon and the Milky Way on the map.
      await page.locator('button.sky-tab', { hasText: 'Draw' }).first().click();
      await page.waitForTimeout(1500);
    }
    // Up to the top of the panel, so the times fill the picture rather
    // than starting at the bottom edge of it. Found again, because pressing
    // Draw draws the panel afresh.
    await page.locator('summary.detail-block-summary', { hasText: title }).first()
      .evaluate((node) => node.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(800);
  }
  // Whatever was last clicked or opened keeps a focus ring, which in a
  // still picture reads as something highlighted on purpose.
  await page.evaluate(() => document.activeElement?.blur?.());

  const raw = path.join(folder, 'raw', scene.file);
  return writeOpaque(await page.screenshot({ type: 'png', timeout: SHOT_TIMEOUT }), raw,
    () => page.screenshot({ type: 'jpeg', quality: 90, timeout: SHOT_TIMEOUT }));
}

/**
 * Writes a screenshot as RGB, with no alpha channel: Chromium's PNGs carry
 * one even when every pixel is opaque, and App Store Connect refuses an
 * image that has one. Over Play's size limit as a PNG, it is written as a
 * JPEG instead, taken by `asJpeg`. Returns the file name written and its size.
 */
async function writeOpaque(png, target, asJpeg) {
  const decoded = decodePNG(png);
  const bytes = encodePNG(decoded.width, decoded.height, decoded.rgba);
  if (bytes.length <= MAX_BYTES) {
    await writeFile(target, bytes);
    return { written: path.basename(target), size: bytes.length, file: target };
  }
  const jpeg = target.replace(/\.png$/, '.jpg');
  const shot = await asJpeg();
  await writeFile(jpeg, shot);
  return { written: path.basename(jpeg), size: shot.length, file: jpeg };
}

/** The captioned picture for one scene, made from its raw screen. */
async function compose(browser, scene, size, rawFile, folder) {
  const type = rawFile.endsWith('.jpg') ? 'jpeg' : 'png';
  const shot = `data:image/${type};base64,${(await readFile(rawFile)).toString('base64')}`;
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1 });
  try {
    await page.setContent(captionedHtml({ ...size, caption: scene.caption, shot }), { waitUntil: 'load' });
    // The caption's font, the system serif, ready before the picture is taken.
    await page.evaluate(() => document.fonts.ready);
    return await writeOpaque(await page.screenshot({ type: 'png' }), path.join(folder, scene.file),
      () => page.screenshot({ type: 'jpeg', quality: 90 }));
  } finally {
    await page.close();
  }
}

/** Last run's pictures for one device, so a scene renamed or dropped does not linger. */
async function clearOld(folder) {
  for (const dir of [folder, path.join(folder, 'raw')]) {
    const names = await readdir(dir).catch(() => []);
    for (const name of names.filter((entry) => /^\d-[a-z0-9-]+\.(png|jpg)$/.test(entry))) {
      await unlink(path.join(dir, name));
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const site = args.find((arg) => !arg.startsWith('--')) || 'https://app.halfstop.app/';
  const only = (args.find((arg) => arg.startsWith('--only=')) || '').slice('--only='.length);
  const names = devicesFor(only);
  const unknown = names.filter((name) => !DEVICES[name]);
  if (unknown.length) {
    console.error(`No such device: ${unknown.join(', ')}. The devices are ${Object.keys(DEVICES).join(', ')},`
      + ' or play or apple for a store\'s set.');
    process.exitCode = 1;
    return;
  }

  /*
   * Loaded here rather than at the top, so the sizes and scenes can be
   * imported - by the tests, in CI - on a machine with no browser installed.
   * The unit tests run before any dependency is, and a top-level import of
   * Playwright failed the whole file there.
   */
  const { chromium } = await import('playwright');
  /*
   * WebGL drawn in software unless the windows are shown. A hidden browser
   * started from a sandboxed shell on a Mac gets no graphics card at all and
   * every scene came out as "The map could not start"; software drawing is
   * slower but the same everywhere. HEADED=1 keeps the Mac's own graphics.
   */
  const launch = () => chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    headless: !process.env.HEADED,
    args: process.env.HEADED ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const failed = [];
  for (const name of names) {
    const device = DEVICES[name];
    const size = pixels(device);
    const folder = path.join(OUT, name);
    await mkdir(path.join(folder, 'raw'), { recursive: true });
    await clearOld(folder);
    console.log(`\n${name} (${device.store === 'apple' ? 'App Store' : 'Google Play'}): `
      + `${size.width} x ${size.height}, into ${path.relative(ROOT, folder)}/`);

    for (const scene of SCENES) {
      // Said before, not only after: a scene can take half a minute while
      // the tiles settle, and silence reads as stuck.
      process.stdout.write(`  ${scene.file} ... `);
      let outcome = null;
      let problem = '';
      /*
       * A browser of its own for every scene, and for every try. A map is a
       * WebGL canvas, and a browser that has drawn a couple of them - Brave,
       * hidden, on a Mac in particular - can stop producing frames, after
       * which every screenshot in it waits out its timeout. Starting clean
       * costs a second or two a scene and takes that off the table.
       */
      for (let attempt = 1; attempt <= ATTEMPTS && !outcome; attempt += 1) {
        const browser = await launch();
        try {
          const context = await browser.newContext({
            viewport: device.viewport,
            deviceScaleFactor: device.scale,
            isMobile: true,
            hasTouch: true,
            colorScheme: 'light',
            locale: 'en-US',
            timezoneId: 'America/Denver',
            geolocation: STANDING,
            permissions: ['geolocation'],
          });
          const raw = await take(await context.newPage(), site, scene, folder);
          await context.close();
          outcome = await compose(browser, scene, size, raw.file, folder);
        } catch (error) {
          problem = String(error?.message || error).split('\n')[0];
          if (attempt < ATTEMPTS) process.stdout.write('retrying ... ');
        } finally {
          await browser.close().catch(() => {});
        }
      }
      if (outcome) {
        const { written, size: bytes } = outcome;
        console.log(`${written === scene.file ? '' : `${written}, `}${(bytes / 1048576).toFixed(1)} MB  ${scene.what}`);
      } else {
        failed.push(`${name}/${scene.file}`);
        console.log(`FAILED: ${problem}`);
      }
    }
  }

  if (failed.length) {
    console.log(`\n${failed.length} did not come out: ${failed.join(', ')}. Run again, or with --only= for one `
      + 'device; if screenshots keep timing out, add HEADED=1 in front of the command.');
    process.exitCode = 1;
  }
  console.log('\nLook at each one before uploading: a map whose tiles did not load photographs as empty.');
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
