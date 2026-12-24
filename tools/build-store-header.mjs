#!/usr/bin/env node
/**
 * The App Store's product page header and search results artwork, which
 * iOS 27 and iPadOS 27 show above an app's name and in search.
 *
 * Usage:  node tools/build-store-header.mjs [site] [--basemap=house|usgs-topo]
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
 * lines toward the sun and moon inside the safe area: Oxbow Bend in the
 * Tetons, the same pin as the first screenshot.
 *
 * It is photographed from the live site, like the screenshots, with the
 * app's buttons and panels hidden so only the map is left. Run it on the Mac,
 * where the tiles load. The map's attribution stays in its corner, as the
 * map's licence asks wherever it is shown.
 *
 * Writes docs/store/app-store-header-<basemap>.png and
 * docs/store/app-store-search-<basemap>.png, both RGB with no alpha channel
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

/** Drawn at twice the CSS size, as a Retina screen would. */
export const SCALE = 2;

/** The basemaps it can be drawn on: the app's own topo, and the USGS one. */
export const BASEMAPS = { house: {}, 'usgs-topo': { b: 'usgs-topo' } };

const PIN = { name: 'Oxbow Bend', lat: 43.8547, lon: -110.5883 };
const ZOOM = 11.4;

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

async function render(browser, site, basemap, name) {
  const asset = ASSETS[name];
  const viewport = { width: asset.width / SCALE, height: asset.height / SCALE };
  const context = await browser.newContext({
    viewport, deviceScaleFactor: SCALE, colorScheme: 'light', locale: 'en-US', timezoneId: 'America/Denver',
  });
  try {
    const page = await context.newPage();
    const scene = {
      params: { p: `${PIN.lat.toFixed(6)},${PIN.lon.toFixed(6)}`, pn: PIN.name, ...BASEMAPS[basemap] },
      hash: `#view=${ZOOM}/${PIN.lat}/${PIN.lon}`,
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
    }), [[PIN.lon, PIN.lat], ZOOM, [dx, dy]]);
    // The lines are redrawn to the new view's size a moment after it moves.
    await page.waitForTimeout(800);
    await settle(page);
    await page.evaluate(() => document.activeElement?.blur?.());

    const file = path.join(OUT, `app-store-${name}-${basemap}.png`);
    const shot = decodePNG(await page.screenshot({ type: 'png', timeout: 120000 }));
    await writeFile(file, encodePNG(shot.width, shot.height, shot.rgba));

    // The same with the safe area outlined, for looking at, not uploading.
    const { safe } = asset;
    await page.evaluate(([x, y, w, h]) => {
      const box = document.createElement('div');
      box.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:${w}px;height:${h}px;`
        + 'box-sizing:border-box;border:3px dashed #e8590c;z-index:2147483647;pointer-events:none';
      document.body.append(box);
    }, [safe.x / SCALE, safe.y / SCALE, safe.width / SCALE, safe.height / SCALE]);
    const guides = decodePNG(await page.screenshot({ type: 'png', timeout: 120000 }));
    await writeFile(file.replace(/\.png$/, '-guides.png'), encodePNG(guides.width, guides.height, guides.rgba));
    return { file, width: shot.width, height: shot.height };
  } finally {
    await context.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const site = args.find((arg) => !arg.startsWith('--')) || 'https://app.halfstop.app/';
  const only = (args.find((arg) => arg.startsWith('--basemap=')) || '').slice('--basemap='.length);
  const basemaps = only ? only.split(',') : Object.keys(BASEMAPS);
  const unknown = basemaps.filter((name) => !BASEMAPS[name]);
  if (unknown.length) {
    console.error(`No such basemap: ${unknown.join(', ')}. They are ${Object.keys(BASEMAPS).join(', ')}.`);
    process.exitCode = 1;
    return;
  }

  // As in the screenshots: WebGL drawn in software unless the window shows.
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    headless: !process.env.HEADED,
    args: process.env.HEADED ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  await mkdir(OUT, { recursive: true });
  try {
    for (const basemap of basemaps) {
      for (const name of Object.keys(ASSETS)) {
        process.stdout.write(`${name} on ${basemap} ... `);
        const { file, width, height } = await render(browser, site, basemap, name);
        console.log(`${path.relative(ROOT, file)} (${width} x ${height})`);
      }
    }
  } finally {
    await browser.close();
  }
  console.log('\nLook at the -guides copies: the pin and the start of its lines belong inside the dashed box.');
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
