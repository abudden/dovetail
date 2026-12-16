// dt_joint.js
//
// The joint styles (docs/plan.md, section 3.4; docs/design.md, "Joint
// styles"): which board owns which part of the corner.  Used by the 2D
// drawing (dt_drawing.js) and the solids (dt_solids.js).  No browser
// dependencies.
//
// In the coordinates of dt_solids.js, the corner (the "joint block") is x
// from 0 to the tail board's thickness and y from 0 to the pin board's
// thickness, x = 0 being the tail board's outside face and y = 0 the pin
// board's.  In it:
//
//   through       the tails run right through the pin board (y from 0)
//                 and the pins right through the tail board (x from 0).
//   lapped        (half-blind) the pin board keeps a lap on its outside
//                 face (y < lap) that hides the tails: the tail board stops
//                 at y = lap and the tails run from there.  The pins still
//                 show on the tail board's outside face.
//   secretLap     (blind lap) as lapped, and the tail board keeps a lap on
//                 its outside face too (x < lap, behind the pin board's
//                 lap) that hides the pins.  Only the end grain of the pin
//                 board's lap shows, as a thin line on the tail board's face.
//   secretMitre   (full-blind) both boards keep laps, which meet in a mitre
//                 (from the outside corner to the inside corner), as do the
//                 edge pins (or tails): the joint looks like a plain mitre
//                 from outside and from the edges.
//
// The end line (where the layout is measured) is where the tail board's
// end meets the pin board: y = 0 for through dovetails, y = lap otherwise.
//
// Each edge (top and bottom) of the joint can also be:
//   mitre         the corner is mitred right through over mitreWidth from
//                 the edge (e.g. to hide a groove for a bottom panel): it
//                 looks like a mitre from the edge and like dovetails from
//                 the faces.  The pins and tails are laid out between the
//                 mitres (dt_layout.js layoutSpan()).
//   offset        one board (offsetBoard) is wider than the other by
//                 offset, so the end pin or tail projects into free space
//                 (as on some tea caddies); beyond the other board's edge
//                 the wider board runs right to the corner.

// The joint's dimensions for a design:
//   endLine    y of the end line
//   tailLap    the tail board's lap (x < tailLap is solid tail board)
//   mitre      true if the laps and edges are mitred
import { cornerGeometry } from './dt_corner.js';

export function jointShape(design) {
    const style = design.joint.style;
    const lap = (style === 'through') ? 0 : design.joint.lap;
    return {
        style,
        endLine: lap,
        tailLap: ((style === 'secretLap') || (style === 'secretMitre')) ? lap : 0,
        mitre: (style === 'secretMitre'),
    };
}

// Which board's end grain shows on each outside face:
//   tailsOnPinFace     the tails' end grain shows on the pin board's face
//   pinsOnTailFace     the pins' end grain shows on the tail board's face
//   lapOnTailFace      the pin board's lap shows (end grain) along the
//                      tail board's face, as a strip lap wide
export function visibleEndGrain(design) {
    const style = design.joint.style;
    return {
        tailsOnPinFace: (style === 'through'),
        pinsOnTailFace: ((style === 'through') || (style === 'lapped')),
        lapOnTailFace: ((style === 'lapped') || (style === 'secretLap')),
    };
}

// The positions (along the end line, from the top edge) that are mitred
// right through: [[start, end], ...]: mitred edges, and a secret mitre's
// edge elements.  layout: from layoutFor().
export function mitredStrips(design, layout) {
    const strips = [];
    const width = jointWidth(design);
    if (design.edges.top.treatment === 'mitre') {
        strips.push([0, layout.span.start]);
    }
    if (design.edges.bottom.treatment === 'mitre') {
        strips.push([layout.span.end, width]);
    }
    if (design.joint.style === 'secretMitre') {
        const n = layout.elements.length;
        strips.push([layout.elements[0].start, layout.elements[0].end]);
        if (n > 1) {
            strips.push([layout.elements[n - 1].start, layout.elements[n - 1].end]);
        }
    }
    return strips;
}

// ---------------------------------------------------------------------------
// The boards' width (issue 69).  design.boards.width is the width of the
// stock the boards are made from, measured across the board (square to its
// length, parallel to its faces).  The joint itself runs along the corner
// (the end line), from the top edge to the bottom edge of the joint:
// jointWidth(), which everything that works out positions along the end
// line uses.  The two differ when:
//   * an edge is offset: one board reaches beyond the joint there, so the
//     joint is narrower than that board by the offset (the narrower board
//     is the stock less the offset);
//   * the boards are splayed: each board's edges are bevelled level (the
//     box's top and bottom stay level), so its faces are narrower than the
//     stock by the bevel (thickness x tan splay: the long point of one face
//     to the long point of the other is the stock's width), and the
//     corner runs further than the box is high (it leans with both boards).
// The box's height, square to its top and bottom, is boxHeight().
//
// Each board along the corner (length L, from its top edge to its bottom
// edge) needs stock L x Z.z / cos(splay) + thickness x tan(splay): Z.z
// (the corner's rise per unit of its length) x L is the box's height, and
// / cos(splay) the board's face from edge to edge, square to its edges.
// The joint is made as wide as fits on stock of the width given for every
// board (the one that needs most uses the whole of it; with different
// thicknesses or splays the other needs a little less: stockWidths()).
// ---------------------------------------------------------------------------

// The board's splay (degrees) and thickness, and the corner's rise per
// unit length (Z.z)
function boardFactors(design, board) {
    const geometry = cornerGeometry(design);
    const splay = (board === 'tail') ? geometry.splay.tail : geometry.splay.pin;
    const radians = (splay * Math.PI) / 180;
    const thickness = (board === 'tail') ? design.boards.tailThickness : design.boards.pinThickness;
    return { rise: geometry.Z[2], cos: Math.cos(radians), bevel: thickness * Math.tan(radians) };
}

// The stock width a board needs (mm) for a length along the corner
// (its own, overhangs included)
export function stockForLength(design, board, length) {
    const f = boardFactors(design, board);
    return ((length * f.rise) / f.cos) + f.bevel;
}

// The length along the corner (mm) a board of stock width stock covers
export function lengthForStock(design, board, stock) {
    const f = boardFactors(design, board);
    return ((stock - f.bevel) * f.cos) / f.rise;
}

// The joint's width along the corner (mm): from its top edge to its
// bottom edge, the length the layout fills
export function jointWidth(design) {
    const over = boardOverhangs(design);
    const fits = ['tail', 'pin'].map((board) => (
        lengthForStock(design, board, design.boards.width) - (over[board].top + over[board].bottom)
    ));
    return Math.min(...fits);
}

// The stock width each board needs (mm): { tail, pin }; the larger is
// design.boards.width
export function stockWidths(design) {
    const over = boardOverhangs(design);
    const joint = jointWidth(design);
    return {
        tail: stockForLength(design, 'tail', joint + over.tail.top + over.tail.bottom),
        pin: stockForLength(design, 'pin', joint + over.pin.top + over.pin.bottom),
    };
}

// The stock width (mm) that gives a joint of width joint along the corner
// (the larger of the two boards' needs): the inverse of jointWidth()
export function stockForJoint(design, joint) {
    const over = boardOverhangs(design);
    return Math.max(
        stockForLength(design, 'tail', joint + over.tail.top + over.tail.bottom),
        stockForLength(design, 'pin', joint + over.pin.top + over.pin.bottom),
    );
}

// How far the box reaches beyond the joint at its top and bottom edges
// together, along the corner: at each edge, the board that reaches
// furthest (an offset edge's wider board)
function boxOverhang(design) {
    const over = boardOverhangs(design);
    return Math.max(over.tail.top, over.pin.top) + Math.max(over.tail.bottom, over.pin.bottom);
}

// The box's height (mm), square to its top and bottom: from the highest
// board's top edge to the lowest board's bottom edge
export function boxHeight(design) {
    const rise = cornerGeometry(design).Z[2];
    return rise * (jointWidth(design) + boxOverhang(design));
}

// The stock width (mm) that gives a box of height height: the inverse of
// boxHeight()
export function stockForHeight(design, height) {
    const rise = cornerGeometry(design).Z[2];
    const joint = (height / rise) - boxOverhang(design);
    return stockForJoint(design, joint);
}

// How far each board reaches beyond the joint's top and bottom edges (the
// offset edges): { tail: { top, bottom }, pin: { top, bottom } }
export function boardOverhangs(design) {
    const result = { tail: { top: 0, bottom: 0 }, pin: { top: 0, bottom: 0 } };
    for (const side of ['top', 'bottom']) {
        const edge = design.edges[side];
        if (edge.treatment === 'offset') {
            result[edge.offsetBoard][side] = edge.offset;
        }
    }
    return result;
}

// Measuring from the reference edge (issue 58).  Positions along the joint
// are worked out from the joint's top edge, but the marking out is
// measured from the edge chosen (design.export.from: the top or the
// bottom), and from each board's own edge there: where that edge is offset
// (one board wider than the other), the wider board's edge is beyond the
// joint's by the offset, so its positions are larger by that much.
//
// Whether the reference edge is offset (so the boards' positions differ)
export function referenceOffset(design) {
    const edge = design.edges[design.export.from];
    return ((edge.treatment === 'offset') && (edge.offset > 0));
}

// Where a board's own reference edge is, as a position from the joint's
// top edge (negative above it): board 'tail' or 'pin'
export function referenceEdge(design, board) {
    const over = boardOverhangs(design)[board];
    return (design.export.from === 'top') ? (0 - over.top) : (jointWidth(design) + over.bottom);
}

// A position p (from the joint's top edge) measured on a board from its own
// reference edge
export function measureFrom(design, p, board) {
    const edge = referenceEdge(design, board);
    // (0 - ... so that the edge's own position is 0, not -0)
    return (design.export.from === 'top') ? (p - edge) : (0 - (p - edge));
}

// The opposite: the position (from the joint's top edge) of a distance
// measured on a board from its own reference edge
export function positionFrom(design, distance, board) {
    const edge = referenceEdge(design, board);
    return (design.export.from === 'top') ? (edge + distance) : (edge - distance);
}

// The joint block's cross-section on the top (or bottom, side) edge, where
// the element at the edge (a pin or a tail) is cut: { pin: [polygons],
// tail: [polygons] }, each polygon a list of [x, y] points.
export function edgeSection(design, edgeKind, side = 'top') {
    const { tailThickness: tt, pinThickness: tp } = design.boards;
    const { style, endLine, tailLap } = jointShape(design);
    const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const result = { pin: [], tail: [] };
    const edge = design.edges[side];
    if (edge.treatment === 'offset') {
        // Seen from the edge, the wider board covers the corner
        result[edge.offsetBoard].push(rect(0, 0, tt, tp));
        return result;
    }
    if ((style === 'secretMitre') || (edge.treatment === 'mitre')) {
        // A mitre from the outside corner to the inside corner
        result.pin.push([[0, 0], [tt, 0], [tt, tp]]);
        result.tail.push([[0, 0], [tt, tp], [0, tp]]);
        return result;
    }
    // The pin board's lap
    if (endLine > 0) {
        result.pin.push(rect(0, 0, tt, endLine));
    }
    // The tail board's lap
    if (tailLap > 0) {
        result.tail.push(rect(0, endLine, tailLap, tp));
    }
    // The rest belongs to whichever is at the edge
    result[edgeKind].push(rect(tailLap, endLine, tt, tp));
    return result;
}
