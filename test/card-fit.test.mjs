// A pin's card that grows past the map: how short its symbol list gets, and
// how far the map slides to show the rest of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardShift, listHeightToFit, CARD_LIST_LEAST } from '../assets/js/lib/card-fit.js';

test('card fit: a card that fits stays where it is', () => {
  assert.equal(cardShift({ top: 200, bottom: 500 }, 127, 750), 0);
  assert.equal(listHeightToFit(380, 236, 620), null);
});

/*
 * The case from the phone: a pin halfway down an iPhone, its card grown up
 * past the header when the symbol list opened. The map slides down by what
 * ran over, so the card's top lands at the top of the map.
 */
test('card fit: a card that ran up past the top slides down to it', () => {
  assert.equal(cardShift({ top: 40, bottom: 410 }, 127, 750), 87);
});

test('card fit: a card that ran off the bottom slides up, over the sheet', () => {
  assert.equal(cardShift({ top: 500, bottom: 880 }, 127, 750), -130);
});

/*
 * Taller than the map can show. The top wins: it holds the button that says
 * what is chosen and the search box, and the list below can scroll.
 */
test('card fit: when it cannot all fit, the top is what shows', () => {
  assert.equal(cardShift({ top: 300, bottom: 900 }, 127, 600), -173, 'up, but only until its top is at the top');
  assert.equal(cardShift({ top: 50, bottom: 650 }, 127, 600), 77);
});

test('card fit: the list gets shorter by what will not fit, down to about three rows', () => {
  assert.equal(listHeightToFit(380, 236, 300), 156);
  assert.equal(listHeightToFit(380, 236, 160), CARD_LIST_LEAST, 'never less than a few rows');
  assert.equal(listHeightToFit(380, 236, 380), null, 'exactly enough room is room');
});

test('a docked card leaves a spot it does not cover where it is', async () => {
  const { shiftAboveCard } = await import('../assets/js/lib/card-fit.js');
  // A 700px map, card from 420 down, nothing allowed above 64.
  assert.equal(shiftAboveCard(250, 420, 64), 0);
  assert.equal(shiftAboveCard(88, 420, 64), 0);
});

test('a docked card brings a spot it covers up into the middle of the map above it', async () => {
  const { shiftAboveCard } = await import('../assets/js/lib/card-fit.js');
  // Under the card: the spot goes to (64 + 420) / 2 = 242.
  assert.equal(shiftAboveCard(600, 420, 64), 358);
  // Just above the card's edge counts as covered: too close to read.
  assert.equal(shiftAboveCard(410, 420, 64), 168);
  // Under the search bar: brought down, a negative pan.
  assert.equal(shiftAboveCard(30, 420, 64), -212);
});

test('a docked card with no room above it asks for no pan', async () => {
  const { shiftAboveCard } = await import('../assets/js/lib/card-fit.js');
  assert.equal(shiftAboveCard(600, 40, 64), 0);
});

/** A map with a flight that ends when the test says so. */
function flyingMap() {
  const handlers = [];
  return {
    easing: true,
    isEasing() { return this.easing; },
    once(type, run) { if (type === 'moveend') handlers.push(run); return this; },
    land() { this.easing = false; handlers.splice(0).forEach((run) => run()); },
  };
}
const frame = () => new Promise((resolve) => setTimeout(resolve, 5));

test('a move asked for in flight waits for the landing', async () => {
  const { afterFlight } = await import('../assets/js/lib/card-fit.js');
  const map = flyingMap();
  const card = {};
  let moved = 0;
  assert.equal(afterFlight(map, card, () => { moved += 1; }), true);
  // Asked again before landing, as a growing card does: still one move.
  assert.equal(afterFlight(map, card, () => { moved += 1; }), true);
  await frame();
  assert.equal(moved, 0, 'nothing moves while the flight is going');
  map.land();
  await frame();
  assert.equal(moved, 1, 'one move, after it lands');
});

test('a move asked for on a still map goes ahead at once', async () => {
  const { afterFlight } = await import('../assets/js/lib/card-fit.js');
  const map = flyingMap();
  map.easing = false;
  assert.equal(afterFlight(map, {}, () => assert.fail('nothing to wait for')), false);
  // A map without the question, like the smoke test's stand-in, is still.
  assert.equal(afterFlight({}, {}, () => assert.fail('nothing to wait for')), false);
});
