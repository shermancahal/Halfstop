/**
 * Keeping a card on the map whole, as numbers.
 *
 * The map engine places a card above (or below) its pin when it opens and
 * leaves it there. A pin's card grows when it is edited, and again when its
 * symbol list opens, so on a phone its top ran up under the header. The
 * viewer measures the card and the map and asks these two what to do: how
 * short the list has to get, and how far to slide the map.
 */

/** Room kept between a card and the edge of the map, in CSS pixels. */
export const CARD_MARGIN = 8;

/** The fewest pixels of symbol list worth showing: about three rows. */
export const CARD_LIST_LEAST = 120;

/**
 * How tall the symbol list may be so the card fits the room there is.
 *
 * @param {number} cardHeight  the card's height with the list at its own height
 * @param {number} listHeight  the list's own height
 * @param {number} room        the height the card has to fit in
 * @returns {number|null}      a height for the list, or null to leave it be
 */
export function listHeightToFit(cardHeight, listHeight, room) {
  const over = cardHeight - room;
  if (!(over > 0)) return null;
  return Math.max(CARD_LIST_LEAST, Math.floor(listHeight - over));
}

/**
 * How far to slide a card, down (positive) or up (negative), so it sits
 * between `top` and `bottom`. When it is taller than that, its top wins:
 * that is where the card says what it is and what is chosen.
 *
 * @param {{ top: number, bottom: number }} card
 * @param {number} top
 * @param {number} bottom
 * @returns {number}
 */
export function cardShift(card, top, bottom) {
  if (card.top < top) return top - card.top;
  if (card.bottom > bottom) return Math.max(bottom - card.bottom, top - card.top);
  return 0;
}

/**
 * How far to slide the map so the place a docked card is about stays in sight.
 *
 * On a phone the card sits at the foot of the map, still while the map moves,
 * so it can always be read and closed. What it can do instead is cover the
 * spot that was tapped. A spot clear of the card (and of the top edge) is left
 * alone; one under it is brought to the middle of the map above the card.
 *
 * @param {number} pointY   the spot's height on the map, from the map's top
 * @param {number} cardTop  the card's top, from the map's top
 * @param {number} top      the highest the spot may sit, from the map's top
 * @returns {number}        pixels to pan down (the map's content moves up)
 */
export function shiftAboveCard(pointY, cardTop, top = 0) {
  const clear = 24;
  if (!(cardTop > top)) return 0;
  if (pointY >= top + clear && pointY <= cardTop - clear) return 0;
  return Math.round(pointY - (top + (cardTop - top) / 2));
}

/**
 * Hold a move of the map until a flight under way has landed.
 *
 * Any pan or jump stops a camera move already going. Tapping a search result
 * starts a flight and opens a card at once, and on a phone the card's nudge a
 * frame later, or the sheet's padding, stopped the flight just after it left:
 * the map stayed at the old place's longitude and the new place's latitude.
 * Looking for Saint Paul from Michigan left it in northern Michigan.
 *
 * Returns true when the map is in flight. `then` runs once the flight has
 * ended, a frame later so it is not inside whatever ended it, and only once
 * per `key` however often it is asked while waiting.
 *
 * @param {object} map   the GL map
 * @param {object} key   what is waiting: a card, or the function itself
 * @param {Function} then
 * @returns {boolean}
 */
const waitingToLand = new WeakSet();
export function afterFlight(map, key, then) {
  if (!map?.isEasing?.()) return false;
  if (waitingToLand.has(key)) return true;
  waitingToLand.add(key);
  const later = globalThis.requestAnimationFrame || ((run) => setTimeout(run, 0));
  map.once('moveend', () => later(() => {
    waitingToLand.delete(key);
    then();
  }));
  return true;
}
