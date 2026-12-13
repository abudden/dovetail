// dt_drawing.js
//
// The 2D drawing of a design, as geometry (millimetres): what the 2D view
// shows and (later) what the SVG and DXF exports draw.  It has no browser
// dependencies, so it is unit-tested, and the view only has to scale it to
// the screen.
//
// The drawing is the "unfolded corner" (docs/plan.md, section 3.1): the
// outside faces of both boards, as if the corner were opened like a book
// along the joint line (the "fold"):
//
//     x   across the joint: 0 at the top edge, the board's width at the
//         bottom edge (so the top edge is on the left)
//     y   along the boards, downwards (as SVG): 0 at the fold; the pin
//         board's face above it (y < 0), the tail board's face below (y > 0)
//
// To the right of the faces is the edge view: the top edge of the corner,
// seen end on, with the tail board running down the page (as in the face
// view) and the pin board running to the right, their outside faces
// meeting at the outer corner.
//
// Each shape is a closed polygon with:
//   board     'tail' or 'pin'
//   surface   'face' (long grain), or 'end' (end grain)
//   view      'faces' or 'edge'
//   element   the index of the layout element it belongs to, or null
//
// Only through dovetails are drawn so far; other styles are added in later
// milestones.

import { layoutFor } from './dt_layout.js';

// How much of each board is shown beyond the joint: enough to see the
// boards, but not so much that the joint is small
export function visibleLength(design, actual) {
    const { width, tailThickness, pinThickness } = design.boards;
    const length = Math.max(3.5 * Math.max(tailThickness, pinThickness), 0.3 * width);
    // A board shorter than that is shown whole
    return ((actual !== null) && (actual < length)) ? actual : length;
}

function rect(x0, y0, x1, y1) {
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

// The drawing of a design: { shapes, lines, labels, dimensions, bounds, layout }
//   lines       [{ points, style }]: 'fold' is the joint line
//   labels      [{ key, x, y, anchor }]: text (keys of the string tables)
//               at a point, anchored 'start' (text to the right of it),
//               'middle' or 'end'
//   dimensions  positions along the end line, for marking out:
//               { y, x0, x1, ticks: [x] } (ticks between the edges)
//   bounds      { minX, minY, maxX, maxY } of everything drawn
//   layout      the worked-out layout (dt_layout.js)
export function drawingFor(design) {
    const layout = layoutFor(design);
    const { width, tailThickness, pinThickness } = design.boards;
    const { taper, depth } = layout;
    const tailShown = visibleLength(design, design.boards.tailLength);
    const pinShown = visibleLength(design, design.boards.pinLength);
    const shapes = [];

    // ---- The faces ----
    // Pin board's outside face, above the fold
    shapes.push({ board: 'pin', surface: 'face', view: 'faces', element: null, points: rect(0, -pinShown, width, 0) });
    // Through dovetails: the tails' end grain shows on it, as wide as the
    // tails on the end line and as deep as the tail board is thick
    layout.elements.forEach((e, i) => {
        if (e.kind === 'tail') {
            shapes.push({ board: 'tail', surface: 'end', view: 'faces', element: i, points: rect(e.start, -tailThickness, e.end, 0) });
        }
    });
    // Tail board's outside face, below the fold
    shapes.push({ board: 'tail', surface: 'face', view: 'faces', element: null, points: rect(0, 0, width, tailShown) });
    // The pins' end grain shows on it: narrowest on the end line (the
    // fold), widening by the taper on each sloping side down to the bottom
    // of the joint.  The outer side of an edge pin is the board's edge.
    layout.elements.forEach((e, i) => {
        if (e.kind === 'pin') {
            const left = (e.edge === 'top') ? e.start : (e.start - taper);
            const right = (e.edge === 'bottom') ? e.end : (e.end + taper);
            shapes.push({
                board: 'pin', surface: 'end', view: 'faces', element: i,
                points: [[e.start, 0], [e.end, 0], [right, depth], [left, depth]],
            });
        }
    });

    // ---- The edge view (the top edge of the corner) ----
    const gap = Math.max(12, 0.12 * width);
    const ex = width + gap;              // the outer corner
    const edgeShown = 3 * Math.max(tailThickness, pinThickness);
    // Tail board running down, its outside face on the left; pin board
    // running right, its outside face at the top
    shapes.push({ board: 'tail', surface: 'face', view: 'edge', element: null, points: rect(ex, pinThickness, ex + tailThickness, edgeShown) });
    shapes.push({ board: 'pin', surface: 'face', view: 'edge', element: null, points: rect(ex + tailThickness, 0, ex + edgeShown, pinThickness) });
    // The corner itself belongs to whichever board's element is at the top
    // edge: a half pin (the pin board runs to the tail board's outside
    // face) or a tail (the tail board runs to the pin board's outside face)
    const top = layout.elements[0];
    shapes.push({
        board: (top.kind === 'pin') ? 'pin' : 'tail', surface: 'face', view: 'edge', element: 0,
        points: rect(ex, 0, ex + tailThickness, pinThickness),
    });

    // ---- Lines, labels and dimensions ----
    const overhang = Math.max(3, 0.03 * width);
    const lines = [{ style: 'fold', points: [[-overhang, 0], [width + overhang, 0]] }];
    const labels = [
        { key: 'view.pinBoard', x: width / 2, y: -pinShown, anchor: 'middle', place: 'above' },
        { key: 'view.tailBoard', x: width / 2, y: tailShown, anchor: 'middle', place: 'below' },
        { key: 'view.topEdge', x: ex + (edgeShown / 2), y: edgeShown, anchor: 'middle', place: 'below' },
    ];
    const dimensions = {
        y: tailShown,
        x0: 0,
        x1: width,
        ticks: layout.boundaries.slice(),
    };

    // Everything drawn (the labels and dimensions are added by the view, in
    // screen units, so only the shapes count here)
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of shapes) {
        for (const [x, y] of s.points) {
            minX = Math.min(minX, x);
            minY = Math.min(minY, y);
            maxX = Math.max(maxX, x);
            maxY = Math.max(maxY, y);
        }
    }
    return { shapes, lines, labels, dimensions, bounds: { minX, minY, maxX, maxY }, layout };
}

// The area of a polygon (positive whichever way round it goes): used by the tests
export function polygonArea(points) {
    let a = 0;
    for (let i = 0; i < points.length; i++) {
        const [x0, y0] = points[i];
        const [x1, y1] = points[(i + 1) % points.length];
        a += (x0 * y1) - (x1 * y0);
    }
    return Math.abs(a) / 2;
}
