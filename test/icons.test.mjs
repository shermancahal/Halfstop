/**
 * One drawing per idea in the interface.
 *
 * The same close cross was drawn four ways, the same sun twice, an "i" in two
 * sizes - each pasted where it was needed and then edited where it stood. The
 * set in lib/icons.js is the one place a drawing lives; the static pages and
 * the few modules that cannot import it paste from it, and this holds every
 * pasted copy to the set.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { icons } from '../assets/js/lib/icons.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const inner = (svg) => svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
// Whitespace, self-closing style, and a JS string split across lines don't change a drawing.
const norm = (body) => body.replace(/'\s*\+\s*'/g, '').replace(/\s+/g, ' ').replace(/\s*\/>/g, '/>').trim();

/*
 * Drawings that are not interface icons, and say so: a brand's own logo,
 * which has to be drawn the brand's way, and two arrows that are drawn at an
 * angle the code works out.
 */
const NOT_ICONS = [
  { file: 'assets/js/lib/provider-buttons.js', why: 'the Google logo, drawn as Google requires' },
  { file: 'assets/js/viewer.js', contains: 'M4.5 0h3v6.5H11L6 13 1 6.5h3.5z', why: 'the sky-now arrow' },
  { file: 'assets/js/viewer.js', contains: 'M8 1.5 L13 14 L8 11 L3 14 Z', why: 'the bearing arrow, rotated in code' },
];

async function sources() {
  const files = [];
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (!/vendor/.test(full)) await walk(full); } else if (/\.m?js$/.test(entry.name)) files.push(full);
    }
  }
  await walk(path.join(ROOT, 'assets', 'js'));
  for (const name of await readdir(ROOT)) if (name.endsWith('.html')) files.push(path.join(ROOT, name));
  return files.filter((file) => !file.endsWith(path.join('lib', 'icons.js')));
}

test('icons: every drawing in a page or a module is one from the set', async () => {
  const set = new Map(Object.entries(icons).map(([name, svg]) => [norm(inner(svg)), name]));
  const strays = [];
  let checked = 0;
  for (const file of await sources()) {
    const relative = path.relative(ROOT, file).split(path.sep).join('/');
    const text = await readFile(file, 'utf8');
    for (const match of text.matchAll(/<svg\b[^>]*>([\s\S]*?)<\/svg>/g)) {
      const body = norm(match[1]);
      // Built in code from values (a chart, a pin, a shield): not a drawing to compare.
      if (!body || body.includes('${')) continue;
      if (NOT_ICONS.some((entry) => entry.file === relative && (!entry.contains || body.includes(entry.contains)))) continue;
      checked += 1;
      if (!set.has(body)) {
        const line = text.slice(0, match.index).split('\n').length;
        strays.push(`${relative}:${line} ${body.slice(0, 80)}`);
      }
    }
  }
  assert.ok(checked > 30, `only ${checked} drawings found - is the scan looking in the right place?`);
  assert.deepEqual(strays, [], 'a drawing that is not in lib/icons.js - add it there, or use the one that is');
});

test('icons: no two names in the set are drawn the same', () => {
  const RETIRED = new Set(['export', 'target', 'brush']);
  const seen = new Map();
  for (const [name, svg] of Object.entries(icons)) {
    if (RETIRED.has(name)) continue;
    const body = norm(inner(svg));
    assert.ok(!seen.has(body), `${name} is drawn the same as ${seen.get(body)}`);
    seen.set(body, name);
  }
});

test('icons: a retired name still draws, as the icon that replaced it', () => {
  assert.equal(icons.export, icons.download, 'saving a file is the download tray');
  assert.equal(icons.target, icons.crosshair, 'a place on the map is the crosshair');
  assert.equal(icons.brush, icons.pencil, 'editing is the pencil');
});
