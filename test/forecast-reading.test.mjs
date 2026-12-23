import test from 'node:test';
import assert from 'node:assert/strict';
import { insideBounds, readingText, readingURL, titleCase } from '../assets/js/lib/forecast-reading.js';
import { OVERLAYS } from '../assets/js/config.js';

/*
 * Answers copied from the National Weather Service's GeoServer, asked at
 * Seneca Rocks, West Virginia, on 23 December 2026.
 */
const SKY = { type: 'FeatureCollection', features: [{ type: 'Feature', id: '', geometry: null, properties: { sky_cover: 94 } }] };
const TEMP = { type: 'FeatureCollection', features: [{ properties: { temperature: 53.95680236816406 } }] };
const WIND = { type: 'FeatureCollection', features: [{ properties: { wind_speed: 7.192208290100098 } }] };
// Where no snow is forecast the snowfall grid answers with nothing at all.
const NO_SNOW = { type: 'FeatureCollection', features: [] };

test('asks about a tiny box round the point, latitude first', () => {
  const url = readingURL('https://example.test/wms?bbox={bbox}&i=1', -79.37, 38.835);
  assert.equal(url, 'https://example.test/wms?bbox=38.8300,-79.3750,38.8400,-79.3650&i=1');
});

test('says each forecast in the unit of its scale', () => {
  assert.equal(readingText(SKY, { suffix: '%' }), '94%');
  assert.equal(readingText(TEMP, { suffix: '°F' }), '54°F');
  assert.equal(readingText(WIND, { suffix: ' knots' }), '7 knots');
});

test('no snow forecast is an answer, not a failure', () => {
  assert.equal(readingText(NO_SNOW, { suffix: ' in', decimals: 1, none: 'None' }), 'None');
  const light = { features: [{ properties: { snow_amount: 0.04 } }] };
  assert.equal(readingText(light, { suffix: ' in', decimals: 1, none: 'None' }), 'None');
  const some = { features: [{ properties: { snow_amount: 2.36 } }] };
  assert.equal(readingText(some, { suffix: ' in', decimals: 1, none: 'None' }), '2.4 in');
});

test('an empty answer from a grid with no "none" says nothing', () => {
  assert.equal(readingText(NO_SNOW, { suffix: '%' }), null);
});

test('a malformed answer says nothing rather than a wrong number', () => {
  assert.equal(readingText(null, { suffix: '%' }), null);
  assert.equal(readingText({ error: 'quota' }, { suffix: '%' }), null);
  assert.equal(readingText({ features: [{ properties: { note: 'n/a' } }] }, { suffix: '%' }), null);
});

test('a small cold reading is 0, not -0', () => {
  assert.equal(readingText({ features: [{ properties: { temperature: -0.3 } }] }, { suffix: '°F' }), '0°F');
});

test('bounds keep the readout off where the grid has no data', () => {
  const lower48 = [-125.5, 24, -66.5, 49.6];
  assert.equal(insideBounds(lower48, -79.37, 38.835), true);
  // The Atlantic, where the service answers 0°F.
  assert.equal(insideBounds(lower48, -40, 30), false);
  assert.equal(insideBounds(undefined, -40, 30), true);
});

test('every forecast layer can be read at a point, inside the lower 48', () => {
  const forecast = OVERLAYS.filter((overlay) => /ndfd/.test(overlay.tiles?.[0] || ''));
  assert.ok(forecast.length >= 5);
  for (const overlay of forecast) {
    assert.match(overlay.reading?.url || '', /request=GetFeatureInfo.*\{bbox\}.*info_format=application\/json/, overlay.id);
    assert.equal(overlay.reading.bounds.length, 4, overlay.id);
    assert.ok(overlay.reading.suffix, overlay.id);
  }
});

test('agency names in capitals become ordinary names', () => {
  assert.equal(titleCase('SENECA ROCKS TRAIL'), 'Seneca Rocks Trail');
  assert.equal(titleCase("BOAR'S NEST TRAIL"), "Boar's Nest Trail");
  assert.equal(titleCase('NORTH FORK MTN (FR79-JUDY)'), 'North Fork Mtn (FR79-Judy)');
  assert.equal(titleCase('SPRUCE KNOB LAKE LOOP TRAIL'), 'Spruce Knob Lake Loop Trail');
  assert.equal(titleCase('TOP OF THE WORLD TRAIL'), 'Top of the World Trail');
  assert.equal(titleCase('THE NARROWS'), 'The Narrows');
});

test('names already in mixed case are left as typed', () => {
  assert.equal(titleCase('McAfee Knob'), 'McAfee Knob');
  assert.equal(titleCase(null), null);
});

test('the Forest Service trails layer draws names along its lines', () => {
  const overlay = OVERLAYS.find((entry) => entry.id === 'usfs-trails');
  assert.ok(overlay);
  assert.equal(overlay.group, 'Routes');
  assert.equal(overlay.query.trail, true);
  assert.equal(overlay.query.label, 'trail_name');
  assert.deepEqual(overlay.query.titleCase, ['trail_name']);
  assert.match(overlay.query.url, /EDW_TrailNFSPublish_01\/MapServer\/0\/query/);
  assert.match(overlay.query.url, /outFields=[^&]*trail_name/);
  assert.match(overlay.query.url, /f=geojson/);
});
