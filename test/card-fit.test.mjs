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
