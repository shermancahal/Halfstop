import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PIN_CLUSTER_OPTIONS, IS_CLUSTER, NOT_CLUSTER, CLUSTER_IMAGE, CLUSTER_IMAGE_PREFIX,
  splitPins, countFromLabel, clusterDiameter, expansionZoom,
} from '../assets/js/lib/pin-clusters.js';
import { runtimeSources, runtimeSourceOptions, FOLDER_PIN_SOURCE, FOLDER_SOURCE } from '../assets/js/lib/runtime-layers.js';

const point = (name) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [-84, 36] }, properties: { name } });
const line = { type: 'Feature', geometry: { type: 'LineString', coordinates: [[-84, 36], [-83, 37]] }, properties: {} };
const area = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[-84, 36], [-83, 36], [-83, 37], [-84, 36]]] }, properties: {} };

test('pin clusters: points go to the grouped source and nothing else does', () => {
  const { pins, rest } = splitPins([point('a'), line, point('b'), area]);
  assert.deepEqual(pins.map((f) => f.properties.name), ['a', 'b']);
  assert.deepEqual(rest, [line, area]);
  assert.deepEqual(splitPins(), { pins: [], rest: [] });
});

test('pin clusters: the saved pins have a source of their own, and it groups', () => {
  assert.ok(runtimeSources().includes(FOLDER_PIN_SOURCE));
  assert.notEqual(FOLDER_PIN_SOURCE, FOLDER_SOURCE);
  assert.equal(runtimeSourceOptions(FOLDER_PIN_SOURCE).cluster, true);
  // Tracks must not be handed to the clusterer, which reads every feature as a point.
  assert.deepEqual(runtimeSourceOptions(FOLDER_SOURCE), {});
});

test('pin clusters: every pin stands alone from street zoom in', () => {
  assert.equal(PIN_CLUSTER_OPTIONS.cluster, true);
  assert.ok(PIN_CLUSTER_OPTIONS.clusterMaxZoom <= 13);
  assert.ok(PIN_CLUSTER_OPTIONS.clusterRadius >= 30 && PIN_CLUSTER_OPTIONS.clusterRadius <= 60);
});

test('pin clusters: a pair or a few pins near each other are drawn as pins, not a group', () => {
  // A "2" outside Cambridge, Ohio was two pins with room around them. Only a crowd groups.
  assert.ok(PIN_CLUSTER_OPTIONS.clusterMinPoints >= 4);
});

test('pin clusters: the filters split groups from single pins', () => {
  assert.deepEqual(IS_CLUSTER, ['has', 'point_count']);
  assert.deepEqual(NOT_CLUSTER, ['!', IS_CLUSTER]);
  assert.deepEqual(CLUSTER_IMAGE.slice(0, 2), ['concat', CLUSTER_IMAGE_PREFIX]);
  // "pin-" is read as a symbol id when the map asks for an image.
  assert.ok(!CLUSTER_IMAGE_PREFIX.startsWith('pin-'));
});

test('pin clusters: the abbreviated count reads back as a number', () => {
  assert.equal(countFromLabel('7'), 7);
  assert.equal(countFromLabel(42), 42);
  assert.equal(countFromLabel('1.2k'), 1200);
  assert.equal(countFromLabel('15k'), 15000);
  assert.equal(countFromLabel(''), 0);
  assert.equal(countFromLabel('x'), 0);
});

test('pin clusters: bigger groups are bigger discs, in steps', () => {
  const sizes = [2, 9, 10, 99, 100, 999, 1000, 20000].map(clusterDiameter);
  assert.deepEqual(sizes, [30, 30, 36, 36, 42, 42, 48, 48]);
});

test('pin clusters: the zoom that opens a group, by promise, by callback, or failing', async () => {
  assert.equal(await expansionZoom({ getClusterExpansionZoom: async (id) => (id === 3 ? 11 : 0) }, 3, 9), 11);
  assert.equal(await expansionZoom({ getClusterExpansionZoom: (id, done) => { done(null, 12); } }, 3, 9), 12);
  assert.equal(await expansionZoom({ getClusterExpansionZoom: (id, done) => { done(new Error('no')); } }, 3, 9), 9);
  assert.equal(await expansionZoom({ getClusterExpansionZoom: () => Promise.reject(new Error('gone')) }, 3, 9), 9);
  assert.equal(await expansionZoom({ getClusterExpansionZoom: () => { throw new Error('bad'); } }, 3, 9), 9);
  assert.equal(await expansionZoom(null, 3, 9), 9);
  assert.equal(await expansionZoom({}, 3, 9), 9);
});
