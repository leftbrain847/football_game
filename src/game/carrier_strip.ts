/** Held sideways, the Carrier row sits between the thumbs (game.css `.carrier-only`), so nothing has to move out of its way. Pure. */
export const CARRIER_STRIP = {
  /** The share of the field's width each thumb keeps: a card inside both covers no control. */
  thumbShare: 0.18,
};

/** Whether a card over the field leaves both bottom corners (the stick's and the d-pad's) free. Screen px. */
export const betweenThumbs = (card: { left: number; right: number }, field: { left: number; right: number }, c = CARRIER_STRIP): boolean => {
  const thumb = (field.right - field.left) * c.thumbShare;
  return card.left >= field.left + thumb && card.right <= field.right - thumb;
};
