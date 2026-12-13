// dt_colours.js
//
// The colours of the woods, for the 2D and 3D views and the exported
// drawings.  No browser dependencies.

// The woods: pale for the tail board, dark for the pin board, each with a
// darker shade for its end grain, so the two boards are never confused
export const WOOD_COLOURS = {
    tail: { face: '#e6c99a', end: '#d2ae74' },
    pin: { face: '#8b5a3c', end: '#6f4329' },
    // A double dovetail's inlay: a very dark wood (ebony, say), so that it
    // stands out against both boards
    inlay: { face: '#2a1d33', end: '#3a2a46' },
};
// Double dovetails are usually made with the two boards in similar woods,
// so that the inlay is what shows: the pin board is then a paler wood,
// close to the tail board's
const DOUBLE_PIN = { face: '#c79a62', end: '#b3854f' };

// The colours for a design: double (true for double dovetails) changes the
// pin board's
export function woodColours(double) {
    return double ? { ...WOOD_COLOURS, pin: DOUBLE_PIN } : WOOD_COLOURS;
}
