#!/usr/bin/env node
/**
 * The App Store's product page header and search results artwork, which
 * iOS 27 and iPadOS 27 show above an app's name and in search.
 *
 * Usage:  node tools/build-store-header.mjs [site] [--spot=new-river-gorge]
 *                                              [--basemap=house|usgs-topo]
 *
 * Both are optional in App Store Connect and reviewed on their own, so they
 * can be changed without a new version of the app. Apple's sizes, from its
 * creative assets specifications:
 *
 *   header          21:9  3840 x 1646  PNG only
 *   search results   3:2  3840 x 2560  (anything from 1920 x 1280 up)
 *
 * Each has an "art safe area" in the middle that every device shows; the rest
 * is cropped differently on each screen. So the picture is the map itself,
 * which still reads when cropped anywhere, with the pin and the start of its
 * lines toward the sun and moon inside the safe area. The spots (SPOTS) are
 * places with steep ground and water, where the topo has something to show.
 *
 * It is photographed from the live site, like the screenshots, with the
 * app's buttons and panels hidden so only the map is left. Run it on the Mac,
 * where the tiles load. The map's attribution stays in its corner, as the
 * map's licence asks wherever it is shown.
 *
 * Writes docs/store/app-store-header-<spot>-<basemap>.png and
 * docs/store/app-store-search-<spot>-<basemap>.png, both RGB with no alpha channel
 * (Apple refuses one), and a -guides copy of each with the safe area drawn on
 * it, for checking by eye. Not the -guides ones for upload.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { decodePNG, encodePNG } from './raster.mjs';
import { sceneURL, settle } from './build-store-screenshots.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs', 'store');

/** Apple's two placements, with each one's art safe area in pixels. */
export const ASSETS = {
  header: { width: 3840, height: 1646, safe: { x: 1097, y: 493, width: 1646, height: 661 } },
  search: { width: 3840, height: 2560, safe: { x: 836, y: 765, width: 2168, height: 1030 } },
};

/**
 * Pixels per CSS pixel. The App Store shows these pictures small: on a phone
 * the header is about 400 points across. Drawn at the usual 2x, the app's
 * lines and labels shrink to hairlines there. At 4x the map is drawn at a
 * quarter of the size and enlarged, so they come out twice as thick.
 */
export const SCALE = 4;

/** The page size for an asset; 1646 / 4 is not whole, so one row over. */
export function viewportFor({ width, height }) {
  return { width: Math.ceil(width / SCALE), height: Math.ceil(height / SCALE) };
}

/** A screenshot cut to the asset's exact size, evenly from both edges. */
export function cropTo(png, width, height) {
  if (png.width === width && png.height === height) return png;
  const left = Math.floor((png.width - width) / 2);
  const top = Math.floor((png.height - height) / 2);
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const from = ((y + top) * png.width + left) * 4;
    rgba.set(png.rgba.subarray(from, from + width * 4), y * width * 4);
  }
  return { width, height, rgba };
}

/**
 * The basemaps it can be drawn on: the app's own topo, the USGS one, and the
 * house map drawn from Mapbox's geometry, which has hill shading. That one is
 * an editors' basemap in the list, but a link with ?b= opens it for anybody.
 */
export const BASEMAPS = { house: {}, 'usgs-topo': { b: 'usgs-topo' }, 'byways-mapbox': { b: 'byways-topo-mapbox' } };

/**
 * Where the map is drawn: a pin, the zoom for a 960-pixel-wide page, and the
 * time zone the times on its lines are written in. The first is the default.
 */
export const SPOTS = {
  'new-river-gorge': { name: 'Long Point', lat: 38.0628, lon: -81.0772, zoom: 13.0, tz: 'America/New_York' },
  'dolly-sods': { name: 'Bear Rocks', lat: 39.0736, lon: -79.2962, zoom: 12.6, tz: 'America/New_York' },
  'oxbow-bend': { name: 'Oxbow Bend', lat: 43.8547, lon: -110.5883, zoom: 10.6, tz: 'America/Denver' },
};

/**
 * The map behind Google Play's feature graphic (tools/build-feature-graphic.mjs),
 * drawn at twice the graphic's 1024 x 500 and halved there. Play shows the
 * whole picture, so the box is not a safe area but where the pin goes: right
 * of center, clear of the medallion and the name on the left.
 */
export const PLAY_MAP = { width: 2048, height: 1000, safe: { x: 1440, y: 340, width: 320, height: 320 } };

/** How far the safe area's middle is from the picture's, in CSS pixels. */
export function safeOffset({ width, height, safe }) {
  return [
    (safe.x + safe.width / 2 - width / 2) / SCALE,
    (safe.y + safe.height / 2 - height / 2) / SCALE,
  ];
}

// The app's own panels and buttons, and the map's controls but for its
// attribution. Class names, not ids, for the map's controls: they are the
// engine's, the same whichever engine draws.
const MAP_ONLY_CSS = `
  #map { position: fixed !important; inset: 0 !important; width: 100vw !important;
         height: 100vh !important; z-index: 2147483000 !important; }
  .maplibregl-ctrl-top-left, .maplibregl-ctrl-top-right, .maplibregl-ctrl-bottom-left,
  .mapboxgl-ctrl-top-left, .mapboxgl-ctrl-top-right, .mapboxgl-ctrl-bottom-left,
  .maplibregl-ctrl-bottom-right > :not(.maplibregl-ctrl-attrib),
  .mapboxgl-ctrl-bottom-right > :not(.mapboxgl-ctrl-attrib),
  .maplibregl-popup, .mapboxgl-popup { display: none !important; }
`;

/**
 * The map at a spot on a basemap, with the pin's lines drawn and the pin in
 * the middle of the asset's safe box, written to `file` as RGB. With
 * `withGuides`, a copy with the box outlined goes next to it.
 */
export async function renderMap(browser, site, { spot: spotName, basemap, asset, file, withGuides = false }) {
  const spot = SPOTS[spotName];
  const viewport = viewportFor(asset);
  // The panel is worked on a page the size of a laptop's: under 500 pixels
  // high the app lays itself out for a phone on its side, and under 820 wide
  // for a phone, neither of which has the rail. The page is cut to the
  // picture's size once the panel is closed.
  const context = await browser.newContext({
    viewport: { width: Math.max(viewport.width, 1024), height: Math.max(viewport.height, 720) }, deviceScaleFactor: SCALE, colorScheme: 'light', locale: 'en-US', timezoneId: spot.tz,
  });
  try {
    const page = await context.newPage();
    const scene = {
      params: { p: `${spot.lat.toFixed(6)},${spot.lon.toFixed(6)}`, pn: spot.name, ...BASEMAPS[basemap] },
      hash: `#view=${spot.zoom}/${spot.lat}/${spot.lon}`,
    };
    await page.goto(sceneURL(site, scene), { waitUntil: 'load', timeout: 60000 });
    await settle(page);

    // The pin's card closed, its Photography section open, and Draw pressed
    // for the lines; then the panel closed again, leaving the lines drawn.
    const close = page.locator('.maplibregl-popup button, .mapboxgl-popup button', { hasText: /^Close$/ }).first();
    if (await close.count()) await close.click();
    const details = page.locator('.rail-button[data-tab="details"]');
    if (await details.getAttribute('aria-pressed') !== 'true') await details.click();
    await page.locator('summary.detail-block-summary', { hasText: 'Photography' }).first().click();
    await page.locator('text=Sunrise').first().waitFor({ timeout: 15000 });
    await page.locator('button.sky-tab', { hasText: 'Draw' }).first().click();
    await page.waitForTimeout(1000);
    if (await details.getAttribute('aria-pressed') === 'true') await details.click();
    await page.setViewportSize(viewport);

    // Only the map, filling the picture, with the pin in the safe area. The
    // engine caps its canvas at 4096 pixels a side by default; this one is
    // 3840 wide, under it, so nothing is drawn small and stretched.
    await page.addStyleTag({ content: MAP_ONLY_CSS });
    const [dx, dy] = safeOffset(asset);
    await page.evaluate(([center, zoom, offset]) => new Promise((resolve) => {
      const map = globalThis.abmapMap;
      map.resize();
      // Resolved with nothing: the event carries the whole map, which
      // Playwright would try to copy back and lose the page doing it.
      map.once('moveend', () => resolve());
      map.easeTo({ center, zoom, offset, duration: 0 });
    }), [[spot.lon, spot.lat], spot.zoom, [dx, dy]]);
    // The lines are redrawn to the new view's size a moment after it moves.
    await page.waitForTimeout(800);
    await settle(page);
    await page.evaluate(() => document.activeElement?.blur?.());

    const shot = cropTo(decodePNG(await page.screenshot({ type: 'png', timeout: 120000 })), asset.width, asset.height);
    await writeFile(file, encodePNG(shot.width, shot.height, shot.rgba));

    if (!withGuides) return { file, width: shot.width, height: shot.height };

    // The same with the safe area outlined, for looking at, not uploading.
    const { safe } = asset;
    await page.evaluate(([x, y, w, h]) => {
      const box = document.createElement('div');
      box.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:${w}px;height:${h}px;`
        + 'box-sizing:border-box;border:3px dashed #e8590c;z-index:2147483647;pointer-events:none';
      document.body.append(box);
    }, [safe.x / SCALE, safe.y / SCALE, safe.width / SCALE, safe.height / SCALE]);
    const guides = cropTo(decodePNG(await page.screenshot({ type: 'png', timeout: 120000 })), asset.width, asset.height);
    await writeFile(file.replace(/\.png$/, '-guides.png'), encodePNG(guides.width, guides.height, guides.rgba));
    return { file, width: shot.width, height: shot.height };
  } finally {
    await context.close();
  }
}

/** Chromium as the screenshots use it: WebGL drawn in software unless the window shows. */
export async function launchBrowser() {
  const { chromium } = await import('playwright');
  return chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    headless: !process.env.HEADED,
    args: process.env.HEADED ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
}

async function main() {
  const args = process.argv.slice(2);
  const site = args.find((arg) => !arg.startsWith('--')) || 'https://app.halfstop.app/';
  const spotName = (args.find((arg) => arg.startsWith('--spot=')) || '').slice('--spot='.length) || Object.keys(SPOTS)[0];
  if (!SPOTS[spotName]) {
    console.error(`No such spot: ${spotName}. They are ${Object.keys(SPOTS).join(', ')}.`);
    process.exitCode = 1;
    return;
  }
  const only = (args.find((arg) => arg.startsWith('--basemap=')) || '').slice('--basemap='.length);
  const basemaps = only ? only.split(',') : Object.keys(BASEMAPS);
  const unknown = basemaps.filter((name) => !BASEMAPS[name]);
  if (unknown.length) {
    console.error(`No such basemap: ${unknown.join(', ')}. They are ${Object.keys(BASEMAPS).join(', ')}.`);
    process.exitCode = 1;
    return;
  }

  const browser = await launchBrowser();
  await mkdir(OUT, { recursive: true });
  try {
    for (const basemap of basemaps) {
      for (const name of Object.keys(ASSETS)) {
        process.stdout.write(`${name} at ${spotName} on ${basemap} ... `);
        const { file, width, height } = await renderMap(browser, site, {
          spot: spotName, basemap, asset: ASSETS[name], withGuides: true,
          file: path.join(OUT, `app-store-${name}-${spotName}-${basemap}.png`),
        });
        console.log(`${path.relative(ROOT, file)} (${width} x ${height})`);
      }
    }
  } finally {
    await browser.close();
  }
  console.log('\nLook at the -guides copies: the pin and the start of its lines belong inside the dashed box.');
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
