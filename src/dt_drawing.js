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
// Either side of the faces are the edge views (third-angle projection):
// on the left, next to the top edge, the top edge of the corner seen end
// on, with the tail board running down the page (as in the face view) next
// to the faces and the pin board running away from them, to the left,
// their outside faces meeting at the outer corner; on the right, next to
// the bottom edge, the bottom edge, seen from below, so a mirror image of
// the top's (the tail board next to the faces again, the pin board running
// to the right).  (Issue 42: they were the other way round, the pin board
// running towards the faces.)  Each edge view's shapes have edge: 'top' or
// 'bottom'.
//
// Each shape is a closed polygon with:
//   board     'tail' or 'pin'
//   surface   'face' (long grain), or 'end' (end grain)
//   view      'faces' or 'edge'
//   edge      (edge views) 'top' or 'bottom'
//   element   the index of the layout element it belongs to, or null
//
// Double (inlay) dovetails add shapes for the inlay (board 'inlay'): it
// lines each socket in the pin board, so on the pin board's face it
// outlines each tail on three sides (the two sloping sides and the
// shoulder), and on the tail board's face it runs along each pin's
// sloping sides (and, in lapped dovetails, across the end of each tail,
// against the lap: issue 43).  The tails are slimmer by it; the pins are
// as laid out.
//
// Angled boxes (dt_corner.js): everything is worked out for a square
// corner, as above, and then each face is mapped to its true shape,
// unfolded about the corner (which stays along the x axis, so positions
// along the end line are unchanged), and the edge view to the top edge's
// true shape, seen from above.

import { layoutFor, pinOutline } from './dt_layout.js';
import { jointShape, visibleEndGrain, edgeSection, boardOverhangs, referenceOffset, measureFrom, jointWidth } from './dt_joint.js';
import { cornerGeometry, faceMaps, mapPoint } from './dt_corner.js';

// How much of each board is shown beyond the joint: enough to see the
// boards, but not so much that the joint is small
export function visibleLength(design, actual) {
    const { tailThickness, pinThickness } = design.boards;
    const width = jointWidth(design);
    const length = Math.max(3.5 * Math.max(tailThickness, pinThickness), 0.3 * width);
    // A board shorter than that is shown whole
    return ((actual !== null) && (actual < length)) ? actual : length;
}

function rect(x0, y0, x1, y1) {
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

// Joins the polygons of the same board in an edge view (shapes, changed
// in place) that share an edge, or part of one: so that each board is
// one outline, without lines across it where its pieces meet.  A joined
// shape keeps the element of the piece that has one (the pin or tail at
// the edge), so that tapping the board in the edge view selects it.
export function mergeBoards(view) {
    const close = (p, q) => ((Math.abs(p[0] - q[0]) < 1e-9) && (Math.abs(p[1] - q[1]) < 1e-9));
    const area = (points) => points.reduce((sum, p, i) => {
        const q = points[(i + 1) % points.length];
        return sum + ((p[0] * q[1]) - (q[0] * p[1]));
    }, 0);
    // Whether q is on the segment from a to b, between its ends
    const between = (a, b, q) => {
        const cross = ((b[0] - a[0]) * (q[1] - a[1])) - ((b[1] - a[1]) * (q[0] - a[0]));
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (Math.abs(cross) > (1e-9 * Math.max(1, length))) {
            return false;
        }
        const along = (((q[0] - a[0]) * (b[0] - a[0])) + ((q[1] - a[1]) * (b[1] - a[1]))) / (length * length);
        return (along > 1e-9) && (along < (1 - 1e-9));
    };
    // Drops repeated points, and points in the middle of a straight side
    const tidy = (points) => {
        let result = points.filter((p, i) => !close(p, points[(i + 1) % points.length]));
        let changed = true;
        while (changed && (result.length > 3)) {
            changed = false;
            for (let i = 0; i < result.length; i += 1) {
                const a = result[(i + result.length - 1) % result.length];
                const b = result[(i + 1) % result.length];
                if (between(a, b, result[i])) {
                    result.splice(i, 1);
                    changed = true;
                    break;
                }
            }
        }
        return result;
    };
    // All the same way round
    for (const v of view) {
        if (area(v.points) < 0) {
            v.points = v.points.slice().reverse();
        }
    }
    let merged = true;
    while (merged) {
        merged = false;
        const boards = view.filter((v) => (v.board !== 'inlay'));
        // Each polygon's sides split where another's corner is on them, so
        // that shared parts of sides are sides of both
        for (const v of boards) {
            const points = [];
            v.points.forEach((p, i) => {
                const q = v.points[(i + 1) % v.points.length];
                points.push(p);
                const on = boards.flatMap((w) => w.points).filter((r) => between(p, q, r))
                    .sort((r, t) => (Math.hypot(r[0] - p[0], r[1] - p[1]) - Math.hypot(t[0] - p[0], t[1] - p[1])));
                points.push(...on);
            });
            v.points = points.filter((p, i) => !close(p, points[(i + 1) % points.length]));
        }
        for (let i = 0; (i < view.length) && !merged; i += 1) {
            for (let j = i + 1; (j < view.length) && !merged; j += 1) {
                const P = view[i];
                const Q = view[j];
                if ((P.board !== Q.board) || (P.board === 'inlay')) {
                    continue;
                }
                // A side a -> b of P that is b -> a in Q
                for (let k = 0; (k < P.points.length) && !merged; k += 1) {
                    const a = P.points[k];
                    const b = P.points[(k + 1) % P.points.length];
                    const m = Q.points.findIndex((q, n) => (close(q, b) && close(Q.points[(n + 1) % Q.points.length], a)));
                    if (m < 0) {
                        continue;
                    }
                    // P from b round to a, then Q from a round to b
                    const fromP = [];
                    for (let n = 0; n < P.points.length; n += 1) {
                        fromP.push(P.points[(k + 1 + n) % P.points.length]);
                    }
                    const fromQ = [];
                    for (let n = 0; n < Q.points.length; n += 1) {
                        fromQ.push(Q.points[(m + 1 + n) % Q.points.length]);
                    }
                    P.points = tidy(fromP.concat(fromQ.slice(1, -1)));
                    P.element = (P.element !== null) ? P.element : Q.element;
                    view.splice(j, 1);
                    merged = true;
                }
            }
        }
    }
    for (const v of view) {
        v.points = tidy(v.points);
    }
}

// The drawing of a design: { shapes, lines, labels, dimensions, pinDimensions, thicknesses, bounds, layout }
//   lines       [{ points, style }]: 'fold' is the joint line, 'saw' a
//               lid's saw cut, 'hidden' a pin or tail hidden behind a lap
//   labels      [{ key, x, y, anchor }]: text (keys of the string tables)
//               at a point, anchored 'start' (text to the right of it),
//               'middle' or 'end'
//   dimensions  positions along the end line, for marking out the tail
//               board, drawn below it: { board: 'tail', y, x0, x1 (the
//               board's edges), ticks: [x] (between them), values: [v]
//               (each tick measured from the board's own reference edge,
//               design.export.from), datum (that edge: x0 or x1), faceY
//               (the face's own y there) }
//   pinDimensions  (issue 58) the same for the pin board, drawn above it
//               (y is the top of the faces), when the reference edge is
//               offset, so that its positions differ from the tail
//               board's; otherwise null (one set does for both)
//   thicknesses the boards' thicknesses, dimensioned in each edge view:
//               [{ key, value, from, to, out, edge }] (see below); the view
//               lets the user click one to change it on the Boards tab
//   bounds      { minX, minY, maxX, maxY } of everything drawn
//   layout      the worked-out layout (dt_layout.js)
//   double      true for double (inlay) dovetails, which are shown in
//               their own colours (dt_view2d.js woodColours())
export function drawingFor(design) {
    const layout = layoutFor(design);
    const { tailThickness, pinThickness } = design.boards;
    // (Along the end line: the joint's width, issue 69)
    const width = jointWidth(design);
    const { taper, depth } = layout;
    const tailShown = visibleLength(design, design.boards.tailLength);
    const pinShown = visibleLength(design, design.boards.pinLength);
    const shapes = [];

    // ---- The faces ----
    const visible = visibleEndGrain(design);
    const shape = jointShape(design);
    const span = layout.span;
    // Offset edges: a board wider than the joint reaches beyond its top
    // (negative positions) or bottom (beyond the width)
    const over = boardOverhangs(design);
    // Pin board's outside face, above the fold
    shapes.push({ board: 'pin', surface: 'face', view: 'faces', element: null, points: rect(0 - over.pin.top, -pinShown, width + over.pin.bottom, 0) });
    // Where the tail board is wider, its end grain shows beside the pin
    // board's face, running to the corner
    if (over.tail.top > 0) {
        shapes.push({ board: 'tail', surface: 'end', view: 'faces', element: null, points: rect(0 - over.tail.top, -tailThickness, 0, 0) });
    }
    if (over.tail.bottom > 0) {
        shapes.push({ board: 'tail', surface: 'end', view: 'faces', element: null, points: rect(width, -tailThickness, width + over.tail.bottom, 0) });
    }
    // Through dovetails: the tails' end grain shows on it, as wide as the
    // tails on the end line and as deep as the tail board is thick.  (In
    // the other styles the pin board's lap hides them.)
    // Double dovetails: the inlay, then each tail inside it (inset on the
    // sides with a pin beside them, and at the shoulder)
    const inlay = design.double.enabled ? design.double.inlay : 0;
    const last = layout.elements.length - 1;
    layout.elements.forEach((e, i) => {
        if (visible.tailsOnPinFace && (e.kind === 'tail')) {
            if (inlay > 0) {
                shapes.push({ board: 'inlay', surface: 'face', view: 'faces', element: null, points: rect(e.start, -tailThickness, e.end, 0) });
                const start = e.start + ((i > 0) ? inlay : 0);
                const end = e.end - ((i < last) ? inlay : 0);
                shapes.push({ board: 'tail', surface: 'end', view: 'faces', element: i, points: rect(start, -tailThickness + inlay, end, 0) });
            }
            else {
                shapes.push({ board: 'tail', surface: 'end', view: 'faces', element: i, points: rect(e.start, -tailThickness, e.end, 0) });
            }
        }
    });
    // Tail board's outside face, below the fold
    shapes.push({ board: 'tail', surface: 'face', view: 'faces', element: null, points: rect(0 - over.tail.top, 0, width + over.tail.bottom, tailShown) });
    // ... and the pin board's beside the tail board's
    if (over.pin.top > 0) {
        shapes.push({ board: 'pin', surface: 'end', view: 'faces', element: null, points: rect(0 - over.pin.top, 0, 0, pinThickness) });
    }
    if (over.pin.bottom > 0) {
        shapes.push({ board: 'pin', surface: 'end', view: 'faces', element: null, points: rect(width, 0, width + over.pin.bottom, pinThickness) });
    }
    // Lapped and secret lapped joints: the end grain of the pin board's
    // lap shows along it, from the fold to the end line
    if (visible.lapOnTailFace) {
        // (Not across mitred edges, which are mitred right through)
        shapes.push({ board: 'pin', surface: 'end', view: 'faces', element: null, points: rect(span.start, 0, span.end, shape.endLine) });
    }
    // Double lapped dovetails (issue 43): the inlay round the end of each
    // tail, against the lap, shows as a strip across the tails below the
    // lap's end grain (the pins, drawn next, cover it where they are)
    if ((inlay > 0) && (design.joint.style === 'lapped')) {
        shapes.push({ board: 'inlay', surface: 'face', view: 'faces', element: null, points: rect(span.start, shape.endLine, span.end, shape.endLine + inlay) });
    }
    // The pins' end grain shows on it (through and lapped joints):
    // narrowest on the end line, widening by the taper on each sloping side
    // down to the bottom of the joint.  The outer side of an edge pin is
    // the board's edge.
    const y0 = shape.endLine;
    layout.elements.forEach((e, i) => {
        if (visible.pinsOnTailFace && (e.kind === 'pin')) {
            // (A pin may be shorter than the joint, or have a square side:
            // dt_layout.js pinOutline())
            const o = pinOutline(e, layout);
            // Double dovetails: the inlay along its sloping sides (not
            // along the board's edges), beneath the pin
            if (inlay > 0) {
                const before = (i > 0) ? inlay : 0;
                const after = (i < last) ? inlay : 0;
                shapes.push({
                    board: 'inlay', surface: 'face', view: 'faces', element: null,
                    points: [[o.start - before, y0], [o.end + after, y0], [o.baseEnd + after, y0 + o.depth], [o.baseStart - before, y0 + o.depth]],
                });
            }
            shapes.push({
                board: 'pin', surface: 'end', view: 'faces', element: i,
                points: [[o.start, y0], [o.end, y0], [o.baseEnd, y0 + o.depth], [o.baseStart, y0 + o.depth]],
            });
        }
    });

    // ---- Hidden outlines (issue 20) ----
    // Where a face hides the joint (behind a lap), the pins or tails
    // behind it are outlined with dashed lines, as on an engineering
    // drawing, so the joint can be seen in 2D as well as in 3D:
    //   the pin board's face (lapped, secret lapped and secret mitre):
    //     the tails, behind the pin board's lap: each as wide as it is
    //     on the end line (its widest, at the tail's end) and running
    //     from the tail board's lap (or outside face) to its inside face
    //   the tail board's face (secret lapped and secret mitre): the pins,
    //     behind the tail board's lap, the same shape as the pins that
    //     show on the face in the other styles
    // A secret mitre's edge pins (or tails) are mitred right through
    // (dt_joint.js mitredStrips()): there is nothing hidden there.
    // [{ board (whose face they're on), points (a closed outline) }]
    const hidden = [];
    const mitredEnds = (shape.mitre) ? [0, last] : [];
    layout.elements.forEach((e, i) => {
        if (mitredEnds.includes(i)) {
            return;
        }
        if ((!visible.tailsOnPinFace) && (e.kind === 'tail')) {
            hidden.push({ board: 'pin', points: rect(e.start, -tailThickness, e.end, -shape.tailLap) });
        }
        if ((!visible.pinsOnTailFace) && (e.kind === 'pin')) {
            const o = pinOutline(e, layout);
            hidden.push({ board: 'tail', points: [[o.start, y0], [o.end, y0], [o.baseEnd, y0 + o.depth], [o.baseStart, y0 + o.depth]] });
        }
    });

    // ---- Angled boxes: the faces in their true shapes ----
    const maps = faceMaps(cornerGeometry(design));
    for (const s of shapes) {
        // (Each shape is on one face or the other: y <= 0 is the pin
        // board's, y >= 0 the tail board's)
        const map = s.points.every(([, y]) => (y <= 1e-9)) ? maps.pin : maps.tail;
        s.points = s.points.map((point) => mapPoint(map, point));
    }
    const facesRight = Math.max(...shapes.map((s) => Math.max(...s.points.map(([x]) => x))));

    // ---- The edge views (the top and bottom edges of the corner) ----
    // Each drawn with the outer corner at x = 0, then mapped to the edge's
    // true shape (seen from above) and moved beside the faces: the top's
    // (mirrored, so that its pin board runs away from the faces) to the
    // left, the bottom's to the right
    const gap = Math.max(12, 0.12 * width);
    const edgeShown = 3 * Math.max(tailThickness, pinThickness);
    const facesLeft = Math.min(...shapes.map((s) => Math.min(...s.points.map(([x]) => x))));
    const edgeViews = {};
    // The boards' thickness dimensions, in both edge views
    const thicknesses = [];
    // (Issue 62) Each board's far end is cut square to its faces in the
    // section (dt_corner.js): in the square corner's coordinates (a, s),
    // the inside corner of the pin board's end is at (pinEnd, pinThickness)
    // and the tail board's at (tailThickness, tailEnd), which for a square
    // corner are just edgeShown.  (Moving along a board's inside face from
    // the point square across from its outside face's end:
    // A2.(a A2 + s S2) = 0 for the pin board, and the same for the tail.)
    const edgeA = [maps.edge[0][0], maps.edge[1][0]];
    const edgeS = [maps.edge[0][1], maps.edge[1][1]];
    const dot2 = (u, v) => ((u[0] * v[0]) + (u[1] * v[1]));
    const pinEnd = edgeShown - ((pinThickness * dot2(edgeA, edgeS)) / dot2(edgeA, edgeA));
    const tailEnd = edgeShown - ((tailThickness * dot2(edgeA, edgeS)) / dot2(edgeS, edgeS));
    for (const side of ['top', 'bottom']) {
        const index = (side === 'top') ? 0 : last;
        const view = [];
        // Tail board running down, its outside face on the left; pin board
        // running right, its outside face at the top
        view.push({ board: 'tail', surface: 'face', view: 'edge', edge: side, element: null, points: [[0, pinThickness], [tailThickness, pinThickness], [tailThickness, tailEnd], [0, edgeShown]] });
        view.push({ board: 'pin', surface: 'face', view: 'edge', edge: side, element: null, points: [[tailThickness, 0], [edgeShown, 0], [pinEnd, pinThickness], [tailThickness, pinThickness]] });
        // The corner itself (dt_joint.js): through dovetails, it belongs to
        // whichever board's element is at the edge (a half pin: the pin
        // board runs to the tail board's outside face; a tail: the other
        // way round); the other styles and edges show their laps or mitre
        const element = layout.elements[index];
        const section = edgeSection(design, element.kind, side);
        for (const board of ['pin', 'tail']) {
            for (const polygon of section[board]) {
                view.push({ board, surface: 'face', view: 'edge', edge: side, element: index, points: polygon });
            }
        }
        // Double dovetails with a tail at a plain edge: the inlay at the
        // tail's end, against the pin board's shoulder
        if ((inlay > 0) && (element.kind === 'tail') && (design.edges[side].treatment === 'plain') && (design.joint.style !== 'secretMitre')) {
            view.push({ board: 'inlay', surface: 'face', view: 'edge', edge: side, element: null, points: rect(tailThickness - inlay, shape.endLine, tailThickness, pinThickness) });
            // ... and lapped (issue 43): round the tail's end, against the lap
            if (design.joint.style === 'lapped') {
                view.push({ board: 'inlay', surface: 'face', view: 'edge', edge: side, element: null, points: rect(0, shape.endLine, tailThickness - inlay, shape.endLine + inlay) });
            }
        }
        // (Issue 62) Each board is one outline: the pieces of the same
        // board (its length and its part of the corner) are joined, as the
        // lines between them aren't edges of anything
        mergeBoards(view);
        // The boards' thicknesses (issue 16), each across the board's far
        // end (cut square to its faces, so the dimension is square to
        // them, issue 62), standing off beyond it: the tail board's below
        // the view, the pin board's on the side away from the faces (the
        // outer corner is next to them, issue 42).  Each is { key (the
        // Boards tab's field, which is also its name), value, from, to (the
        // points measured between), out (the unit direction, away from the
        // view, in which the dimension line stands off) }.
        const measures = [
            { key: 'boards.tailThickness', value: tailThickness, from: [0, edgeShown], to: [tailThickness, tailEnd], out: [0, 1] },
            { key: 'boards.pinThickness', value: pinThickness, from: [edgeShown, 0], to: [pinEnd, pinThickness], out: [1, 0] },
        ];
        // The edge's true shape, seen from above; the top mirrored, so
        // that the tail board (at the outer corner) is next to the faces
        // and the pin board runs away from them (issue 42)
        const mirror = (side === 'top') ? -1 : 1;
        const toEdge = (point) => {
            const [x, y] = mapPoint(maps.edge, point);
            return [(mirror * x), y];
        };
        for (const v of view) {
            v.points = v.points.map(toEdge);
            if (mirror < 0) {
                // (Mirroring turns a polygon round: keep them all the same way round)
                v.points.reverse();
            }
        }
        for (const m of measures) {
            m.from = toEdge(m.from);
            m.to = toEdge(m.to);
            // (A direction is mapped like a point: the map is linear)
            const [dx, dy] = toEdge(m.out);
            const size = Math.hypot(dx, dy);
            m.out = [(dx / size), (dy / size)];
        }
        // Beside the faces
        const xs = view.flatMap((v) => v.points.map(([x]) => x));
        const shift = (side === 'top') ? ((facesLeft - gap) - Math.max(...xs)) : ((facesRight + gap) - Math.min(...xs));
        for (const v of view) {
            v.points = v.points.map(([x, y]) => [x + shift, y]);
        }
        for (const m of measures) {
            m.from = [(m.from[0] + shift), m.from[1]];
            m.to = [(m.to[0] + shift), m.to[1]];
            thicknesses.push({ ...m, edge: side });
        }
        shapes.push(...view);
        const moved = view.flatMap((v) => v.points);
        edgeViews[side] = {
            bottom: Math.max(...moved.map(([, y]) => y)),
            middle: (Math.min(...moved.map(([x]) => x)) + Math.max(...moved.map(([x]) => x))) / 2,
        };
    }

    // ---- Lines, labels and dimensions ----
    const overhang = Math.max(3, 0.03 * width);
    // The view's lines: 'fold' (the joint line), 'saw' (a lid's saw cut)
    // and 'hidden' (the outlines of pins and tails hidden behind a lap,
    // closed: the last point is the first again)
    const lines = [{ style: 'fold', points: [[-overhang, 0], [width + overhang, 0]] }];
    for (const h of hidden) {
        const map = (h.board === 'pin') ? maps.pin : maps.tail;
        const points = h.points.map((point) => mapPoint(map, point));
        lines.push({ style: 'hidden', points: points.concat([points[0]]) });
    }
    // A lid's saw cut: its two sides, across both faces (bent at the fold,
    // where the faces are at an angle)
    if (layout.cut !== null) {
        for (const x of [layout.cut.centre - (layout.cut.kerf / 2), layout.cut.centre + (layout.cut.kerf / 2)]) {
            lines.push({ style: 'saw', points: [mapPoint(maps.pin, [x, -pinShown]), [x, 0], mapPoint(maps.tail, [x, tailShown])] });
        }
    }
    // The faces' furthest extents, for the labels and dimensions
    const faceShapes = shapes.filter((s) => (s.view === 'faces'));
    const facesTop = Math.min(...faceShapes.map((s) => Math.min(...s.points.map(([, y]) => y))));
    const facesBottom = Math.max(...faceShapes.map((s) => Math.max(...s.points.map(([, y]) => y))));
    const labels = [
        { key: 'view.pinBoard', x: width / 2, y: facesTop, anchor: 'middle', place: 'above' },
        { key: 'view.tailBoard', x: width / 2, y: facesBottom, anchor: 'middle', place: 'below' },
        { key: 'view.topEdge', x: edgeViews.top.middle, y: edgeViews.top.bottom, anchor: 'middle', place: 'below' },
        { key: 'view.bottomEdge', x: edgeViews.bottom.middle, y: edgeViews.bottom.bottom, anchor: 'middle', place: 'below' },
    ];
    // The marks along the joint: the boundaries between the pins and tails,
    // and the ends of any mitres
    const jointMarks = [span.start].filter((p) => (p > 0)).concat(layout.boundaries, [span.end].filter((p) => (p < width)));
    // One board's dimensions: its own edges (beyond the joint's where it is
    // wider, at an offset edge), and the marks between them, including the
    // joint's edges where it is wider (issue 58)
    const dimensionsFor = (board, y, faceY) => {
        const x0 = 0 - over[board].top;
        const x1 = width + over[board].bottom;
        const ticks = [];
        if (over[board].top > 0) {
            ticks.push(0);
        }
        ticks.push(...jointMarks);
        if (over[board].bottom > 0) {
            ticks.push(width);
        }
        const values = ticks.map((x) => measureFrom(design, x, board));
        // (The edge they're measured from: the board's top edge, x0, or its
        // bottom edge, x1)
        const datum = (design.export.from === 'top') ? x0 : x1;
        return { board, y, x0, x1, ticks, values, datum, faceY };
    };
    const dimensions = dimensionsFor('tail', facesBottom, tailShown);
    const pinDimensions = referenceOffset(design) ? dimensionsFor('pin', facesTop, -pinShown) : null;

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
    return { shapes, lines, labels, dimensions, pinDimensions, thicknesses, bounds: { minX, minY, maxX, maxY }, layout, double: design.double.enabled };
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
