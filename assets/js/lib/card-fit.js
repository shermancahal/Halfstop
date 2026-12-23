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
