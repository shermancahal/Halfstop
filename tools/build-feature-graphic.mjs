#!/usr/bin/env node
/**
 * The feature graphic Google Play puts at the top of the store listing.
 *
 * Usage:  node tools/build-feature-graphic.mjs [--spot=new-river-gorge]
 *                                              [--basemap=byways-mapbox] [--photo]
 *
 * Play asks for exactly 1024 x 500, JPEG or 24-bit PNG with no alpha. The
 * medallion, the name and the line under it sit on the left on the site's
 * navy, over the same map as the App Store header: the pin at a spot, with
 * its lines toward the sun and moon, showing through on the right. The map is
 * photographed from the live site by tools/build-store-header.mjs's renderer
 * at twice the size and drawn here at half, so its lines and labels are as
 * thick as they are in the App Store artwork. --photo puts the website's
 * topographic hero photograph there instead, as the first version had.
 *
 * Laid out as HTML and photographed by Chromium, because typesetting is what a
 * browser is for and what this repository's own rasteriser is not. The fonts
 * are whatever this machine has for the site's font stacks. On a Mac that is
 * Iowan Old Style, as on the site; elsewhere it falls back to a similar serif.
 * Run it on the Mac, where the map tiles load and the serif is installed.
 *
 * Writes docs/store/play-feature-graphic.png, and the map behind it as
 * docs/store/play-feature-map-<spot>-<basemap>.png.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readMaster, renderIcon } from './build-app-icons.mjs';
import { BASEMAPS, PLAY_MAP, SPOTS, launchBrowser, renderMap } from './build-store-header.mjs';
import { encodePNG, decodePNG } from './raster.mjs';
import { SITE } from '../assets/js/config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Under docs/, not assets/: everything in assets/ is published with the
// website, and this is for Play Console, not for visitors.
const STORE = path.join(ROOT, 'docs', 'store');
const OUT = path.join(STORE, 'play-feature-graphic.png');
export const SIZE = { width: 1024, height: 500 };

/**
 * The page that gets photographed. `background` is a data URL; with `map`
 * the navy is solid behind the medallion, so no road or label shows through
 * it, and fades out by 72% of the way across so the map shows; the medallion
 * and type are a size smaller to leave it room.
 */
export function featureGraphicHtml({ background, mark, name, tagline, map = false }) {
  const wash = map
    ? 'rgba(31,40,70,1) 0%, rgba(31,40,70,1) 36%, rgba(31,40,70,.6) 54%, rgba(31,40,70,0) 72%'
    : 'rgba(31,40,70,.96) 0%, rgba(31,40,70,.9) 48%, rgba(31,40,70,.45) 100%';
  const [medallion, title, line, gap, pad, measure] = map ? [190, 84, 27, 36, 60, 430] : [240, 96, 30, 44, 72, 560];
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: ${SIZE.width}px; height: ${SIZE.height}px; overflow: hidden; }
  body {
    background: #1f2846 url(${background}) center / cover no-repeat;
    font-family: "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Charter, "Bitstream Charter", Georgia, serif;
    color: #f2ece3;
  }
  .wash { position: absolute; inset: 0; background: linear-gradient(90deg, ${wash}); }
  .row { position: absolute; inset: 0; display: flex; align-items: center; gap: ${gap}px; padding: 0 ${pad}px; }
  img { width: ${medallion}px; height: ${medallion}px; flex: none; filter: drop-shadow(0 10px 24px rgba(0,0,0,.45)); }
  h1 { margin: 0; font-size: ${title}px; font-weight: 600; letter-spacing: -.01em; line-height: 1; }
  p { margin: 18px 0 0; font: 500 ${line}px/1.3 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; color: #e8dfd2; max-width: ${measure}px; }
</style></head><body><div class="wash"></div><div class="row">
  <img src="${mark}" alt=""><div><h1>${name}</h1><p>${tagline}</p></div>
</div></body></html>`;
}

/** The command line: which spot and basemap, or the photograph instead. */
export function featureGraphicOptions(args) {
  const value = (flag) => (args.find((arg) => arg.startsWith(`--${flag}=`)) || '').slice(flag.length + 3);
  const options = {
    photo: args.includes('--photo'),
    spot: value('spot') || 'new-river-gorge',
    basemap: value('basemap') || 'byways-mapbox',
  };
  if (!SPOTS[options.spot]) throw new Error(`No such spot: ${options.spot}. They are ${Object.keys(SPOTS).join(', ')}.`);
  if (!BASEMAPS[options.basemap]) throw new Error(`No such basemap: ${options.basemap}. They are ${Object.keys(BASEMAPS).join(', ')}.`);
  return options;
}

async function main() {
  const args = process.argv.slice(2);
  const site = args.find((arg) => !arg.startsWith('--')) || 'https://app.halfstop.app/';
  const options = featureGraphicOptions(args);
  const master = await readMaster();
  const medallion = renderIcon(master, { size: 480, shape: 'tight' });
  const mark = `data:image/png;base64,${Buffer.from(encodePNG(medallion.width, medallion.height, medallion.rgba)).toString('base64')}`;

  const browser = await launchBrowser();
  try {
    let background;
    if (options.photo) {
      background = `data:image/jpeg;base64,${(await readFile(path.join(ROOT, 'assets', 'img', 'hero-topo.jpg'))).toString('base64')}`;
    } else {
      await mkdir(STORE, { recursive: true });
      const file = path.join(STORE, `play-feature-map-${options.spot}-${options.basemap}.png`);
      process.stdout.write(`map at ${options.spot} on ${options.basemap} ... `);
      await renderMap(browser, site, { spot: options.spot, basemap: options.basemap, asset: PLAY_MAP, file });
      console.log(path.relative(ROOT, file));
      background = `data:image/png;base64,${(await readFile(file)).toString('base64')}`;
    }

    const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 1 });
    await page.setContent(featureGraphicHtml({
      background, mark, name: SITE.name, tagline: 'Find the spot. Time the light.', map: !options.photo,
    }), { waitUntil: 'load' });
    // True, not the font set: Playwright copies back what the page returns.
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const shot = await page.screenshot({ type: 'png', omitBackground: false });
    // Re-encoded through the repository's own encoder, which writes an opaque
    // image as RGB - Play refuses a feature graphic with an alpha channel.
    const decoded = decodePNG(shot);
    await writeFile(OUT, encodePNG(decoded.width, decoded.height, decoded.rgba));
    console.log(`Wrote ${path.relative(ROOT, OUT)} (${decoded.width} x ${decoded.height})`);
  } finally {
    await browser.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
