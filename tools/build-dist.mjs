#!/usr/bin/env node
/**
 * Stage a ready-to-upload copy of the site in dist/.
 *
 * The repository root contains things a web server has no business serving —
 * the test suite, these build tools, package.json, the git metadata. This
 * copies out only what the site actually needs, adds an .htaccess tuned for
 * shared Apache hosting, and writes plain-text upload instructions alongside.
 *
 * Usage:  node tools/build-dist.mjs [--zip] [--app]
 *         --zip  also write dist/halfstop-maps.zip for hosts whose file
 *                manager can upload-and-extract an archive
 *         --app  build for the Capacitor shell: use the app's Mapbox token
 *                rather than the website's. See docs/mobile-app.md.
 */

import { readFile, writeFile, mkdir, rm, readdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createZip } from './zip.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const ZIP_NAME = 'halfstop-maps.zip';

/** Everything the deployed site needs, and nothing else. */
const INCLUDE_FILES = ['index.html', 'about.html', 'map.html', 'account.html', 'faq.html', 'terms.html', 'privacy.html', 'admin.html', 'schedule.html'];

/**
 * Root files copied through verbatim, without cache-busting.
 *
 * sw.js in particular must keep its filename: a service worker is registered by
 * path, and a browser checks for a new one by re-fetching that exact URL. Give
 * it a `?v=` and every build would register a second, separate worker while the
 * old one kept serving the old cache forever.
 */
const ROOT_FILES = ['manifest.webmanifest', 'sw.js'];

const textEncoder = new TextEncoder();
const encoderFor = (text) => textEncoder.encode(text);
const INCLUDE_DIRS = ['assets', 'data'];

/** Never ship these, even from inside an included directory. */
const EXCLUDE = new Set(['.DS_Store', 'Thumbs.db', '.gitkeep']);

/*
 * Build inputs that live in assets/ but are not part of the site.
 *
 * The icon master and the artwork it was cut from are here so one file changes
 * the whole set and a test can prove the set matches it. Nothing on the web
 * asks for either: the master is what tools/build-app-icons.mjs reads, and the
 * 1024 is what the App Store and @capacitor/assets take. Between them they are
 * three megabytes of pixels that would otherwise be uploaded on every deploy
 * and downloaded by nobody.
 */
const NOT_THE_SITE = /^assets\/img\/(mark-master\.png|icon-1024\.png|Halfstop logo.*\.jpg)$/;

const wantsZip = process.argv.includes('--zip');
const wantsApp = process.argv.includes('--app');

/**
 * Which Mapbox token this build should carry.
 *
 * There are two, and they are not interchangeable. The website's is URL-
 * restricted to its origin; a Capacitor webview loads from `capacitor://
 * localhost` or `https://localhost` and sends no `Referer` at all, so that
 * token is rejected on every request from inside the app — a blank map, a 401
 * in a console nobody is watching, and nothing else to go on.
 *
 * So `--app` refuses to fall back. Silently shipping the website's token into
 * an app bundle produces exactly that failure, and shipping the app's
 * unrestricted token to the website would throw away the one protection the
 * web deployment has. Neither is a thing to guess at, so an unset app token is
 * an error rather than a default.
 *
 * Exported for the tests: the whole point is the refusal, and a refusal that
 * is never exercised is a comment.
 */
export function chooseToken({ source = '', wantApp = false, env = {} } = {}) {
  const read = (name) => {
    const match = new RegExp(`${name}\\s*=\\s*['"]([^'"]*)['"]`).exec(source);
    return (match ? match[1] : '').trim();
  };
  const web = env.MAPBOX_TOKEN?.trim() || read('ABMAP_MAPBOX_TOKEN');
  const app = env.MAPBOX_TOKEN_APP?.trim() || read('ABMAP_MAPBOX_TOKEN_APP');

  if (!wantApp) {
    return { token: web, kind: 'web', where: env.MAPBOX_TOKEN?.trim() ? 'MAPBOX_TOKEN' : 'assets/js/token.js' };
  }
  if (!app) {
    throw new Error(
      'No app token.\n\n'
      + 'assets/js/token.js is gitignored, so a fresh clone does not have one:\n'
      + '    cp assets/js/token.example.js assets/js/token.js\n\n'
      + 'Then set ABMAP_MAPBOX_TOKEN_APP in it (or MAPBOX_TOKEN_APP in the environment)\n'
      + 'to a second pk. token with NO URL restriction — a Capacitor webview sends no\n'
      + 'Referer, so a restricted token 401s on every tile. See docs/mobile-app.md.',
    );
  }
  if (app === web) {
    throw new Error(
      'The app token and the website token are the same. Keeping them separate is '
      + 'the point: an APK or IPA is a zip, so a token pulled out of one should cost '
      + 'a single revocation, not take the website down with it.',
    );
  }
  return { token: app, kind: 'app', where: env.MAPBOX_TOKEN_APP?.trim() ? 'MAPBOX_TOKEN_APP' : 'assets/js/token.js' };
}

/**
 * What an app bundle will and will not have, read off token.js before it ships.
 *
 * `--app` reads token.js from disk, not from the repository variables the
 * website deploy uses, and preserves whatever is in it. So a file holding only
 * the two Mapbox lines builds cleanly and ships an app with accounts silently
 * off, the house basemap billing Mapbox for every tile instead of reading the
 * R2 archive, and a zoom ceiling one past what the archive holds. None of that
 * errors. All of it is what a local build looked like the first time it was
 * tried here.
 *
 * Pure, so it is testable: the caller prints. Warnings rather than refusals,
 * because a device test with no Supabase is a legitimate thing to build - the
 * point is that nobody builds it by accident.
 */
export function appPreflight(source = '') {
  const read = (name) => {
    const match = new RegExp(`${name}\\s*=\\s*['"]([^'"]*)['"]`).exec(source);
    return (match ? match[1] : '').trim();
  };
  const has = {
    supabaseUrl: Boolean(read('ABMAP_SUPABASE_URL')),
    supabaseKey: Boolean(read('ABMAP_SUPABASE_KEY')),
    archive: Boolean(read('ABMAP_PROTOMAPS_ARCHIVE')),
    maxzoom: Boolean(read('ABMAP_PROTOMAPS_MAXZOOM')),
    routing: Boolean(read('ABMAP_ROUTING_URL')),
  };
  const billing = { store: read('ABMAP_BILLING_STORE'), live: read('ABMAP_BILLING_LIVE') === 'true' };

  const warnings = [];
  if (!has.supabaseUrl || !has.supabaseKey) {
    warnings.push('No Supabase config - accounts and folder sync will be OFF in this build. '
      + 'Set ABMAP_SUPABASE_URL and ABMAP_SUPABASE_KEY (the publishable key) in assets/js/token.js.');
  }
  if (!has.archive) {
    warnings.push('No ABMAP_PROTOMAPS_ARCHIVE - Byways Topo will draw from Mapbox tiles, billed per '
      + 'tile, instead of the R2 archive. Set it to the archive URL from the PROTOMAPS_ARCHIVE '
      + 'repository variable.');
  } else if (!has.maxzoom) {
    warnings.push('ABMAP_PROTOMAPS_ARCHIVE is set but ABMAP_PROTOMAPS_MAXZOOM is not - the app will '
      + 'assume 15, and an archive cut to 14 draws blank ground past it. Set it to what '
      + '"Check a map archive" reports.');
  }

  /*
   * Where the app sells, said once.
   *
   * This used to warn when ABMAP_BILLING_STORE was 'stripe': `--app` keeps
   * token.js as it is, so the local setup for testing the website's checkout
   * was, unchanged, an app bundle with a card form in it - a store rejection
   * rather than a bad build. The app no longer reads that setting. Which store
   * a page sells through is decided by where it is running (purchaseRoute in
   * assets/js/lib/tiers.js): Google Play on Android, nothing yet on an iPhone.
   * So the setting is harmless here, and what is worth saying is what the app
   * will actually do.
   */
  /*
   * Billing off in an app build is a warning, not a note, because of what it
   * looks like from the inside. With it off every paid feature is open to
   * everybody and the purchase panel is drawn for nobody - except the
   * editors and named testers, who get it as a preview. So the person who
   * built the app signs in, sees Premium and a way to buy it, and ships it;
   * and everybody else who installs it from Play finds no way to subscribe.
   * That is how the first open-testing build went out.
   */
  if (!billing.live) {
    warnings.push('Billing is OFF in this build: every paid feature is open to everybody, and nobody '
      + 'but editors and named testers is shown a way to subscribe - so it looks right signed in as '
      + 'yourself, and wrong to everybody else. A build for Google Play wants '
      + "window.ABMAP_BILLING_LIVE = 'true' in assets/js/token.js, as the website has.");
  }

  const notes = [];
  if (billing.live) {
    notes.push('Billing is live, so the paid features are gated. The Android app sells through Google '
      + 'Play, which needs the product, the service account and the notifications set up first - see '
      + '"Google Play" in docs/payments.md. The iPhone app has no way to buy yet.');
  }
  if (!has.routing) {
    notes.push('Road routing will use the FOSSGIS default. Fine for a test; see docs/routing.md '
      + 'before a store release.');
  }

  return { has, warnings, notes };
}

/**
 * The token.js an `--app` build ships.
 *
 * The page only ever reads `ABMAP_MAPBOX_TOKEN`, so the app's value is written
 * under that name and the `_APP` line is emptied — the bundle carries one
 * token, not both, which is the entire point of having two.
 *
 * Everything else in the file is preserved, Supabase config included: the app
 * signs in the same way the website does, and an earlier version of this that
 * fell back to a one-line file quietly switched accounts off in the app for
 * anyone whose token.js did not happen to contain both Mapbox lines.
 */
const WEB_LINE = /window\.ABMAP_MAPBOX_TOKEN\s*=\s*['"][^'"]*['"]/;
const APP_LINE = /window\.ABMAP_MAPBOX_TOKEN_APP\s*=\s*['"][^'"]*['"]/;
const EMPTY_APP = "window.ABMAP_MAPBOX_TOKEN_APP = ''";

export function appTokenFile(source, token) {
  const blanked = source.replace(APP_LINE, EMPTY_APP);
  const line = `window.ABMAP_MAPBOX_TOKEN = '${token}'`;
  // Appended only when there is nothing to replace — a file written by hand
  // with just the app line in it.
  return WEB_LINE.test(blanked) ? blanked.replace(WEB_LINE, line) : `${blanked.trimEnd()}\n${line};\n`.trimStart();
}

/**
 * The token.js a normal web build ships.
 *
 * Identical to the source file except that the app's token is stripped out.
 * The app token is deliberately NOT URL-restricted — it has to be, because a
 * Capacitor webview sends no Referer — so shipping it in the website's page
 * source would publish an unrestricted key to anyone who views source, which
 * is precisely the exposure that having two tokens is meant to prevent.
 *
 * CI never hits this, because the workflow writes a fresh three-line token.js
 * from repository secrets. A local `npm run dist`, or the FTP deploy, reads
 * whatever is on disk — which is where the app token lives.
 */
export function webTokenFile(source) {
  return source.replace(APP_LINE, EMPTY_APP);
}

async function collect(dir, base = dir, out = []) {
  for (const name of (await readdir(dir)).sort()) {
    if (EXCLUDE.has(name)) continue;
    const full = path.join(dir, name);
    const info = await stat(full);
    if (info.isDirectory()) await collect(full, base, out);
    else out.push(full);
  }
  return out;
}

const HTACCESS = `# Halfstop — Apache configuration
#
# Generated by tools/build-dist.mjs. Safe to upload as-is; safe to delete if
# your host is nginx or does not allow .htaccess overrides. The site works
# without it — this just fixes file types, adds compression, and sets sensible
# caching.

# ---------------------------------------------------------------------------
# File types
#
# Shared hosts often serve .gpx and .kml as text/plain or refuse them outright,
# which breaks the download links on the library page.
# ---------------------------------------------------------------------------
<IfModule mod_mime.c>
  AddType application/gpx+xml                   .gpx
  AddType application/vnd.google-earth.kml+xml  .kml
  AddType application/vnd.google-earth.kmz      .kmz
  AddType application/geo+json                  .geojson
  AddType application/json                      .json
  AddType image/svg+xml                         .svg
  AddType text/javascript                       .js
  AddType application/manifest+json             .webmanifest
</IfModule>

# ---------------------------------------------------------------------------
# HTTPS
#
# The "find my location" button does NOT work over plain http:// — browsers
# only expose the Geolocation API on secure origins. Uncomment the three lines
# below once your certificate is active.
#
# If uncommenting causes a redirect loop, your host terminates TLS at a proxy;
# use their control-panel "Force HTTPS" setting instead of these lines.
# ---------------------------------------------------------------------------
# <IfModule mod_rewrite.c>
#   RewriteEngine On
#   RewriteCond %{HTTPS} off
#   RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
# </IfModule>

# ---------------------------------------------------------------------------
# Compression — the map data and scripts are text and compress very well
# ---------------------------------------------------------------------------
<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/css text/javascript
  AddOutputFilterByType DEFLATE application/json application/geo+json
  AddOutputFilterByType DEFLATE application/gpx+xml image/svg+xml
  AddOutputFilterByType DEFLATE application/vnd.google-earth.kml+xml
</IfModule>

# ---------------------------------------------------------------------------
# Caching
#
# Filenames are not content-hashed, so caches are kept short deliberately:
# a stale script or catalogue is far more confusing than a re-download.
# ---------------------------------------------------------------------------
<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresByType text/html                 "access plus 0 seconds"
  ExpiresByType application/json          "access plus 5 minutes"
  ExpiresByType application/geo+json      "access plus 5 minutes"
  ExpiresByType text/css                  "access plus 1 hour"
  ExpiresByType text/javascript           "access plus 1 hour"
  ExpiresByType image/svg+xml             "access plus 1 day"
  ExpiresByType application/gpx+xml       "access plus 1 day"
</IfModule>

# ---------------------------------------------------------------------------
# The service worker
#
# It must never be served from cache. A browser re-fetches sw.js by that exact
# URL to find out whether there is a new version, so a cached copy pins not
# just the worker but every asset the worker is holding — indefinitely, because
# the check that would notice is the thing being cached.
# ---------------------------------------------------------------------------
<IfModule mod_headers.c>
  <Files "sw.js">
    Header set Cache-Control "no-cache, max-age=0, must-revalidate"
  </Files>
</IfModule>

# ---------------------------------------------------------------------------
# Do not list directory contents
# ---------------------------------------------------------------------------
<IfModule mod_autoindex.c>
  Options -Indexes
</IfModule>
`;

function deployNotes(fileCount, bytes) {
  return `Halfstop — upload instructions
=========================================

This folder is the complete website. There is nothing to build, install or
configure on the server: it is plain HTML, CSS and JavaScript.

  ${fileCount} files, ${(bytes / 1024).toFixed(0)} KB total


WHAT TO UPLOAD
--------------
Everything in this folder, keeping the folder structure exactly as it is:

  index.html        the homepage and the catalogue of published maps
  map.html          the map viewer
  account.html      signing in, the profile, the password and the plan
  faq.html          help, and the FAQ
  terms.html        terms of service
  privacy.html      privacy policy
  .htaccess         Apache settings (see notes inside; safe to delete)
  assets/           styles, scripts, icon
  data/             the published map files and catalog.json

Do NOT rename index.html — web servers look for that name automatically.


WHERE TO PUT IT
---------------
Either location works; the site uses no absolute paths.

  Whole domain      upload into  public_html/
                    reachable at https://yourdomain.com/

  Subfolder         upload into  public_html/maps/
                    reachable at https://yourdomain.com/maps/

  Subdomain         point maps.yourdomain.com at its own folder and
                    upload there


AFTER UPLOADING
---------------
1. Open the address in a browser. You should land on the map.
2. Click "Library" in the top navigation — you should see two sample maps.
3. Click a sample map, then "Layers", and switch the basemap.

If the page loads but stays blank, or the layer list is empty, open the
browser's developer console (F12) and look at the Network tab: it is almost
always a file that did not finish uploading.


THREE THINGS WORTH KNOWING
--------------------------
Mapbox token
  It lives in assets/js/token.js, on its own so it never ends up in version
  control. Edit that one line to change or remove it, and re-upload just that
  file. Leave it empty and the site runs on the open USGS / Esri /
  OpenStreetMap basemaps with no account.

HTTPS
  The "find my location" button only works over https://. Browsers block
  location access on plain http://. See the notes inside .htaccess.

Sample data
  The two files in data/maps/ named "sample-*" are demonstration data with
  invented coordinates. They do not describe real roads. Delete them once you
  have published real maps of your own, and regenerate data/catalog.json.


PUBLISHING YOUR OWN MAPS
------------------------
1. Export a track from GaiaGPS as GPX, KML or KMZ.
2. Put the file in data/maps/.
3. Regenerate the catalogue so the library page lists it:
       npm run build
4. Re-upload data/ .

Full documentation is in README.md in the project repository.
`;
}

async function main() {
  console.log('Building the upload package…\n');

  /*
   * Settle the token before anything is written. `--app` with no app token is
   * a hard error, and discovering that after dist/ has been wiped and restaged
   * leaves a half-built directory that looks like a finished one.
   */
  const tokenPath = path.join(ROOT, 'assets', 'js', 'token.js');
  const tokenSource = existsSync(tokenPath) ? await readFile(tokenPath, 'utf8') : '';
  const chosen = chooseToken({ source: tokenSource, wantApp: wantsApp, env: process.env });

  // Always rebuild the catalogue first: shipping a stale catalog.json means the
  // library page silently disagrees with the files next to it.
  const { execPath } = process;
  const { spawnSync } = await import('node:child_process');
  const build = spawnSync(execPath, [path.join(ROOT, 'tools', 'build-catalog.mjs')], { encoding: 'utf8' });
  if (build.status !== 0) {
    console.error(build.stdout || '');
    console.error(build.stderr || '');
    console.error('Catalogue build failed — not packaging a site whose catalogue is wrong.');
    process.exit(1);
  }
  console.log(build.stdout.trim().split('\n').map((line) => `  ${line}`).join('\n'));
  console.log('');

  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });

  const staged = [];

  const html = [];
  for (const name of INCLUDE_FILES) {
    const source = path.join(ROOT, name);
    if (!existsSync(source)) {
      console.error(`Missing required file: ${name}`);
      process.exit(1);
    }
    html.push({ name, text: await readFile(source, 'utf8') });
  }

  /*
   * Pictures that sell the site rather than run it. Fetched when the homepage
   * is looked at, never as part of the offline shell.
   */
  const NEVER_PRECACHE = /^assets\/img\/(hero-topo|app-screenshot|icon-|apple-touch-icon)/;

  const assets = [];
  for (const dir of INCLUDE_DIRS) {
    const source = path.join(ROOT, dir);
    if (!existsSync(source)) continue;
    for (const file of await collect(source)) {
      const relative = path.relative(ROOT, file).split(path.sep).join('/');
      if (NOT_THE_SITE.test(relative)) continue;
      assets.push({ name: relative, data: new Uint8Array(await readFile(file)) });
    }
  }

  // Cache-bust the scripts and stylesheets the pages load.
  //
  // Filenames here are stable — assets/js/viewer.js is always that — so a
  // browser that has one cached will keep serving it, and the deploy that
  // changed it appears to have done nothing. That failure is indistinguishable
  // from a broken deploy, and this project has spent real time on the
  // difference. Appending a hash of the file's own contents means the URL
  // changes exactly when the file does: a changed file is always fetched, an
  // unchanged one is still served from cache.
  //
  // A query string rather than a renamed file, so the paths on disk stay
  // readable and a human can still find assets/js/viewer.js on the server.
  const digest = (data) => createHash('sha256').update(data).digest('hex').slice(0, 8);
  const versions = new Map(assets.map((asset) => [asset.name, digest(asset.data)]));

  /*
   * A fingerprint of the whole bundle, written twice.
   *
   * Once into assets/js/build.js, which is cache-busted like everything else,
   * so a page served from a stale cache carries the *old* fingerprint. Once
   * into build.json at the root, which is fetched fresh at runtime and carries
   * the current one. When they disagree, the page is running code older than
   * what is deployed — which is exactly the state that has cost this project
   * several rounds of "the changes did not appear", each time indistinguishable
   * from a broken deploy until somebody compared commits by hand.
   *
   * Built from the other assets' digests rather than from a commit, so it works
   * the same for a local `npm run dist` as it does in CI, where no commit is in
   * scope at this point anyway.
   */
  const buildId = digest([...versions.entries()].sort()
    .map(([name, hash]) => `${name}:${hash}`).join('\n'));
  const buildScript = `window.ABMAP_BUILD = '${buildId}';\n`;
  assets.push({ name: 'assets/js/build.js', data: encoderFor(buildScript) });
  versions.set('assets/js/build.js', digest(buildScript));
  /*
   * The build time goes in beside the fingerprint.
   *
   * deployed.txt is written by the Pages workflow, so it exists on the website
   * and nowhere else — the Capacitor bundle has no such file and the panel's
   * build line was simply blank in the app. build.json ships with every build,
   * web or app, so it is the one place both can read.
   */
  staged.push({
    name: 'build.json',
    data: encoderFor(`{"build":"${buildId}","built":"${new Date().toISOString()}"}\n`),
  });

  /*
   * Which hrefs were actually rewritten, not merely how many.
   *
   * Only the handful of files a page names directly get a `?v=` — the CSS and
   * the entry scripts. Everything else is requested by the URL on disk: the
   * ES modules viewer.js imports, the shield PNGs, data/catalog.json. The
   * service worker has to precache each file under the URL that will really be
   * asked for, and precaching all of them versioned meant every one of those
   * was a miss offline. The module graph then failed to load and the app never
   * started, which is exactly what CI caught and a local run did not.
   */
  const stampedHrefs = new Set();
  const stamp = (text) => text.replace(/(src|href)="(assets\/[^"?#]+\.(?:js|css))"/g, (match, attr, href) => {
    const version = versions.get(href);
    if (!version) return match;
    stampedHrefs.add(href);
    return `${attr}="${href}?v=${version}"`;
  });
  for (const page of html) {
    /*
     * A modulepreload keeps the URL the `import` will actually ask for.
     *
     * Tag by tag rather than href by href, because a preload is only a preload
     * if the two URLs match exactly. Module specifiers inside the JavaScript
     * are never rewritten - viewer.js still imports './lib/geo.js' - so
     * stamping the preload would point it at a URL nothing else requests, and
     * every one of those files would be fetched twice: once warming a cache
     * entry nobody reads, once for real. The preload would be a straight cost.
     */
    page.text = page.text.replace(/<(?:script|link)\b[^>]*>/g, (tag) => (
      /\brel="modulepreload"/.test(tag) ? tag : stamp(tag)));
  }
  const stamped = stampedHrefs.size;

  /*
   * Checked here because here is the only place it can go wrong.
   *
   * The preload lists live in the source HTML and a test keeps them matching
   * the import graph, but that test reads the source - the double-fetch this
   * prevents is created by this function and exists only in the built output.
   * A stamped preload warms a cache entry nothing reads while the real request
   * goes out unstamped, so every module is fetched twice and the page looks
   * exactly right while doing it. Refusing to write the build is the only
   * honest failure available.
   */
  for (const page of html) {
    const stampedPreloads = [...page.text.matchAll(/<link rel="modulepreload" href="([^"]*)">/g)]
      .map(([, href]) => href).filter((href) => href.includes('?'));
    if (stampedPreloads.length) {
      throw new Error(`${page.name}: ${stampedPreloads.length} modulepreload href(s) were `
        + `cache-busted, so every one would be fetched twice: ${stampedPreloads[0]}`);
    }
  }

  for (const page of html) staged.push({ name: page.name, data: encoderFor(page.text) });
  staged.push(...assets);

  /*
   * The service worker, with its two placeholders filled in.
   *
   * The precache list is the cache-busted URL of every asset plus the pages
   * themselves, which is very nearly the whole site: at a few hundred KB,
   * picking a subset would only mean guessing wrong about which page someone
   * opens first while offline. Built from `versions`, so an asset's precached
   * URL is always the same URL the pages ask for — a mismatch would precache a
   * file nobody ever requests and quietly leave the real one uncached.
   *
   * The exception is the homepage's own pictures, which are the only files
   * here big enough to change that arithmetic - half a megabyte of decoration
   * against a shell of a few hundred KB. They are still served, still cached
   * once seen, and simply not downloaded up front by somebody who opened the
   * map. Nothing offline needs a photograph of the map to work.
   */
  const precache = [
    './',
    ...html.map((page) => `./${page.name}`),
    ...ROOT_FILES.filter((name) => name !== 'sw.js').map((name) => `./${name}`),
    ...assets.filter((asset) => !NEVER_PRECACHE.test(asset.name)).map((asset) => (
      stampedHrefs.has(asset.name)
        ? `./${asset.name}?v=${versions.get(asset.name)}`
        : `./${asset.name}`)),
  ];

  for (const name of ROOT_FILES) {
    const source = path.join(ROOT, name);
    if (!existsSync(source)) {
      console.error(`Missing required file: ${name}`);
      process.exit(1);
    }
    let text = await readFile(source, 'utf8');
    if (name === 'sw.js') {
      text = text
        .replace("'__BUILD__'", JSON.stringify(buildId))
        .replace('/*__PRECACHE__*/', `\n  ${precache.map((url) => JSON.stringify(url)).join(',\n  ')},\n`);
      if (text.includes('__BUILD__') || text.includes('__PRECACHE__')) {
        console.error('sw.js placeholders did not substitute — the deployed worker would cache nothing.');
        process.exit(1);
      }
    }
    staged.push({ name, data: encoderFor(text) });
  }
  console.log(`  Service worker: build ${buildId}, ${precache.length} files precached.`);

  const bytes = staged.reduce((sum, entry) => sum + entry.data.length, 0);
  const encoder = new TextEncoder();
  console.log(`  Cache-busted ${stamped} asset reference(s) across ${html.length} page(s).`);

  /*
   * token.js is gitignored, so it may not exist. Always emit one: the pages
   * load it with a plain <script> tag, and a missing file would 404 on every
   * visit.
   *
   * For a web build the file is passed through as it is. For `--app` it is
   * rewritten so `ABMAP_MAPBOX_TOKEN` holds the *app* token — the page only
   * ever reads that one name, and the alternative (teaching the client which
   * shell it is in) puts a decision in the browser that the build already
   * knows the answer to.
   */
  if (wantsApp) {
    const data = encoder.encode(appTokenFile(tokenSource, chosen.token));
    const index = staged.findIndex((entry) => entry.name === 'assets/js/token.js');
    if (index >= 0) staged[index] = { name: 'assets/js/token.js', data };
    else staged.push({ name: 'assets/js/token.js', data });
    console.log(`  Mapbox token: the APP token, from ${chosen.where} — for the Capacitor shell, not the website`);
  } else if (!existsSync(tokenPath)) {
    staged.push({ name: 'assets/js/token.js', data: encoder.encode("window.ABMAP_MAPBOX_TOKEN = '';\n") });
    console.log('  Mapbox token: none configured — shipping an empty assets/js/token.js');
  } else {
    const stripped = webTokenFile(tokenSource);
    const index = staged.findIndex((entry) => entry.name === 'assets/js/token.js');
    const data = encoder.encode(stripped);
    if (index >= 0) staged[index] = { name: 'assets/js/token.js', data };
    else staged.push({ name: 'assets/js/token.js', data });
    console.log(chosen.token
      ? '  Mapbox token: found in assets/js/token.js — included in the package'
      : '  Mapbox token: assets/js/token.js is empty — the open basemaps will be used');
    if (stripped !== tokenSource) console.log('  The app token was stripped — it does not belong in the website.');
  }

  /*
   * /.well-known/, verbatim: assetlinks.json, which is how Android knows the
   * app is ours and may open the site's map links (see withAppLinks in
   * tools/app.mjs). The website only - an app has no address to vouch for -
   * and never precached: it is read by Google's verifier, not by a page.
   */
  const wellKnown = path.join(ROOT, '.well-known');
  if (!wantsApp && existsSync(wellKnown)) {
    for (const name of (await readdir(wellKnown)).sort()) {
      if (EXCLUDE.has(name)) continue;
      staged.push({ name: `.well-known/${name}`, data: await readFile(path.join(wellKnown, name)) });
    }
  }

  staged.push({ name: '.htaccess', data: encoder.encode(HTACCESS) });
  staged.push({ name: 'UPLOAD-INSTRUCTIONS.txt', data: encoder.encode(deployNotes(staged.length + 1, bytes)) });

  for (const entry of staged) {
    const target = path.join(DIST, entry.name);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, entry.data);
  }

  const total = staged.reduce((sum, entry) => sum + entry.data.length, 0);
  console.log(`  dist/  ${staged.length} files, ${(total / 1024).toFixed(0)} KB`);
  for (const entry of staged) {
    console.log(`    ${entry.name.padEnd(38)} ${String(entry.data.length).padStart(7)} bytes`);
  }

  if (wantsZip) {
    const archive = await createZip(staged);
    await writeFile(path.join(DIST, ZIP_NAME), archive);
    console.log(`\n  dist/${ZIP_NAME}  ${(archive.length / 1024).toFixed(0)} KB compressed`);
  }

  if (wantsApp) {
    /*
     * Last, after the file list, so it is the thing left on screen. A warning
     * printed before three hundred lines of filenames is a warning nobody
     * read.
     */
    const flight = appPreflight(tokenSource);
    console.log('\nThis app bundle:');
    console.log(`  accounts & sync   ${flight.has.supabaseUrl && flight.has.supabaseKey ? 'on' : 'OFF'}`);
    console.log(`  house basemap     ${flight.has.archive ? 'R2 archive' : 'MAPBOX TILES (billed)'}`);
    console.log(`  archive maxzoom   ${flight.has.maxzoom ? 'set' : (flight.has.archive ? 'NOT SET (assumes 15)' : 'n/a')}`);
    console.log(`  road routing      ${flight.has.routing ? 'your own server' : 'FOSSGIS default'}`);
    for (const line of flight.warnings) console.log(`\n  WARNING: ${line}`);
    for (const line of flight.notes) console.log(`\n  note: ${line}`);
    // Both platforms: the build does not know which one it is for, and a hint
    // naming only iOS reads as "this is not the Android command" to somebody
    // building Android.
    console.log('\nNext: npm run app:android   or   npm run app:ios');
    return;
  }

  console.log('\nUpload the contents of dist/ to your web host.');
  console.log('Instructions are repeated in dist/UPLOAD-INSTRUCTIONS.txt.');
}

// Guarded so `chooseToken` can be imported by the tests without staging a build.
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}
