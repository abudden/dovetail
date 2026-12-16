// Unit tests of the 2D drawing's geometry (src/dt_drawing.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { defaultDesign, normaliseDesign } from '../src/dt_model.js';
import { drawingFor, polygonArea } from '../src/dt_drawing.js';
import { jointShape, stockForJoint } from '../src/dt_joint.js';

const close = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);

function design(changes = {}) {
    const d = defaultDesign();
    for (const [section, values] of Object.entries(changes)) {
        Object.assign(d[section], values);
    }
    return normaliseDesign(d);
}

const find = (drawing, filter) => drawing.shapes.filter((s) => Object.entries(filter).every(([k, v]) => (s[k] === v)));

test('the faces show the other board\'s end grain in the joint', () => {
    const d = drawingFor(design());
    // Four tails' end grain on the pin board, five pins' end grain on the tail board
    assert.equal(find(d, { board: 'tail', surface: 'end', view: 'faces' }).length, 4);
    assert.equal(find(d, { board: 'pin', surface: 'end', view: 'faces' }).length, 5);
    // The tails' end grain: as wide as the tails on the end line, as deep
    // as the tail board is thick, above the fold
    const tail = find(d, { board: 'tail', surface: 'end' })[0];
    close(polygonArea(tail.points), 25 * 12);
    assert.ok(tail.points.every(([, y]) => (y <= 0)));
});

test('the pins widen by the taper into the joint', () => {
    const d = drawingFor(design());
    const taper = 12 / 8;
    const pins = find(d, { board: 'pin', surface: 'end', view: 'faces' });
    // An inner pin: 4 mm on the end line, 4 + 2 × taper at the bottom of the joint
    const inner = pins[1];
    close(polygonArea(inner.points), ((4 + (4 + (2 * taper))) / 2) * 12);
    // An edge pin is square on the outside
    const edge = pins[0];
    assert.deepEqual(edge.points[0], [0, 0]);
    assert.deepEqual(edge.points[3], [0, 12]);
    close(edge.points[2][0], 4 + taper);
    // Together, the pins and the tails' undercut fill the joint on the tail board: the
    // pins' area is the joint's area less the tails' (each tail narrower by 2 × taper on average... )
    const pinArea = pins.reduce((a, s) => (a + polygonArea(s.points)), 0);
    const tailsArea = 4 * (((25 + (25 - (2 * taper))) / 2) * 12);
    close(pinArea + tailsArea, 120 * 12);
});

test('the edge view shows which board is at the top edge', () => {
    let d = drawingFor(design());
    let corner = find(d, { view: 'edge' }).find((s) => (s.element === 0));
    assert.equal(corner.board, 'pin');
    d = drawingFor(design({ layout: { edges: 'tails', tails: 3 } }));
    corner = find(d, { view: 'edge' }).find((s) => (s.element === 0));
    assert.equal(corner.board, 'tail');
    // It's to the left of the faces, next to the top edge
    assert.ok(corner.points.every(([x]) => (x < 0)));
    assert.equal(corner.edge, 'top');
});

test('the bottom edge has its own view, to the right of the faces (issue 17)', () => {
    // A mitred bottom edge and a plain top: the mitre shows in the bottom
    // edge's view, beside the bottom end of the faces
    const d = drawingFor(design({ edges: { bottom: { treatment: 'mitre', mitreWidth: 6, offsetBoard: 'tail', offset: 5 } } }));
    const edge = (side) => d.shapes.filter((s) => ((s.view === 'edge') && (s.edge === side)));
    // (Each board one outline, issue 62: with the mitre, each runs to a
    // point at the outer corner, its end cut at 45°; at the plain top
    // edge, the corner is the pin board's, and each board is a rectangle)
    const rectangle = (points) => points.every((p, i) => {
        const a = points[(i + points.length - 1) % points.length];
        const b = points[(i + 1) % points.length];
        return Math.abs(((a[0] - p[0]) * (b[0] - p[0])) + ((a[1] - p[1]) * (b[1] - p[1]))) < 1e-6;
    });
    assert.deepEqual(edge('bottom').map((s) => s.points.length), [4, 4]);
    assert.ok(edge('bottom').every((s) => !rectangle(s.points)));
    assert.ok(edge('top').every((s) => rectangle(s.points)));
    const xs = (side) => edge(side).flatMap((s) => s.points.map(([x]) => x));
    assert.ok(Math.min(...xs('bottom')) > 120);
    assert.ok(Math.max(...xs('top')) < 0);
    // (Issue 42) In each, the tail board is next to the faces and the pin
    // board runs away from them: to the right of the bottom edge's view,
    // to the left of the top edge's (a mirror image of it)
    const board = (side, kind) => edge(side).find((s) => (s.board === kind));
    const xsOf = (shape) => shape.points.map(([x]) => x);
    assert.ok(Math.max(...xsOf(board('bottom', 'pin'))) > Math.max(...xsOf(board('bottom', 'tail'))));
    assert.ok(Math.min(...xsOf(board('bottom', 'tail'))) <= (Math.min(...xs('bottom')) + 1e-6));
    assert.ok(Math.min(...xsOf(board('top', 'pin'))) < Math.min(...xsOf(board('top', 'tail'))));
    assert.ok(Math.max(...xsOf(board('top', 'tail'))) >= (Math.max(...xs('top')) - 1e-6));
    // Each view labelled
    assert.deepEqual(d.labels.map((l) => l.key).filter((k) => k.endsWith('Edge')), ['view.topEdge', 'view.bottomEdge']);
    // The bottom edge's corner belongs to the last element
    const n = d.layout.elements.length;
    assert.ok(edge('bottom').some((s) => (s.element === (n - 1))));
});

test('each edge view dimensions both boards\' thicknesses (issue 16)', () => {
    const d = drawingFor(design({ boards: { tailThickness: 12, pinThickness: 19, sameThickness: false } }));
    assert.equal(d.thicknesses.length, 4);
    for (const side of ['top', 'bottom']) {
        const of = (key) => d.thicknesses.find((m) => ((m.edge === side) && (m.key === key)));
        const tail = of('boards.tailThickness');
        const pin = of('boards.pinThickness');
        assert.equal(tail.value, 12);
        assert.equal(pin.value, 19);
        // Square corner: the tail board's measured across its far end
        // (issue 62), from its outside face, standing off below the view
        close(Math.abs(tail.to[0] - tail.from[0]), 12);
        close(tail.to[1], tail.from[1]);
        assert.deepEqual(tail.out.map((v) => (Math.round(v) + 0)), [0, 1]);
        // ... the pin board's down, across its far end, standing off on
        // the side away from the faces (the left for the top edge, the
        // right for the bottom: issue 42)
        close(pin.to[1] - pin.from[1], 19);
        close(pin.to[0], pin.from[0]);
        assert.deepEqual(pin.out.map((v) => (Math.round(v) + 0)), [(side === 'top') ? -1 : 1, 0]);
        const corners = d.shapes.filter((s) => ((s.view === 'edge') && (s.edge === side))).flatMap((s) => s.points);
        const xs = corners.map(([x]) => x);
        close(pin.from[0], (side === 'top') ? Math.min(...xs) : Math.max(...xs));
        // The tail board's from its outside face's far corner, which is a
        // corner of the view, next to the faces, at its bottom
        assert.ok(corners.some(([x, y]) => ((Math.abs(x - tail.from[0]) < 1e-6) && (Math.abs(y - tail.from[1]) < 1e-6))));
        close(tail.from[0], (side === 'top') ? Math.max(...xs) : Math.min(...xs));
        close(tail.from[1], Math.max(...corners.map(([, y]) => y)));
    }
    // An angled box: the dimensions still name the boards' thicknesses
    const hex = drawingFor(design({ box: { corner: 'sides', sides: 6 } }));
    assert.ok(hex.thicknesses.every((m) => (Math.abs(Math.hypot(...m.out) - 1) < 1e-9)));
});

test('pins and tails hidden behind a lap are outlined with dashed lines (issue 20)', () => {
    const hidden = (d) => d.lines.filter((l) => (l.style === 'hidden'));
    // On the pin board's face (y < 0) or the tail board's (y > 0)
    const onPin = (l) => l.points.every(([, y]) => (y <= 1e-9));
    const onTail = (l) => l.points.every(([, y]) => (y >= -1e-9));
    // Through dovetails: nothing is hidden
    assert.equal(hidden(drawingFor(design())).length, 0);
    // Lapped: the 4 tails, behind the pin board's lap
    const lapped = drawingFor(design({ joint: { style: 'lapped' } }));
    assert.equal(hidden(lapped).length, 4);
    assert.ok(hidden(lapped).every(onPin));
    // ... each a closed outline, as wide as the tail on the end line and
    // as deep as the tail board is thick
    const tail = lapped.layout.elements.find((e) => (e.kind === 'tail'));
    const first = hidden(lapped)[0].points;
    assert.deepEqual(first[0], first.at(-1));
    close(Math.min(...first.map(([x]) => x)), tail.start);
    close(Math.max(...first.map(([x]) => x)), tail.end);
    close(Math.min(...first.map(([, y]) => y)), -12);
    close(Math.max(...first.map(([, y]) => y)), 0);
    // Secret lapped: the tails (from the tail board's lap) and the 5 pins
    const secret = drawingFor(design({ joint: { style: 'secretLap', lap: 3 } }));
    assert.equal(hidden(secret).filter(onPin).length, 4);
    assert.equal(hidden(secret).filter(onTail).length, 5);
    close(Math.max(...hidden(secret).filter(onPin)[0].points.map(([, y]) => y)), -3);
    // Secret mitre: the same, but not the edge pins, which are mitred through
    const mitre = drawingFor(design({ joint: { style: 'secretMitre', lap: 3 } }));
    assert.equal(hidden(mitre).filter(onPin).length, 4);
    assert.equal(hidden(mitre).filter(onTail).length, 3);
});

test('dimensions and bounds', () => {
    const d = drawingFor(design());
    assert.deepEqual(d.dimensions.ticks, [4, 29, 33, 58, 62, 87, 91, 116]);
    // The faces from 0 to 120, with an edge view either side
    assert.ok(d.bounds.minX < 0);
    assert.ok(d.bounds.maxX > 120);
    assert.ok(d.bounds.minY < -12);
    assert.ok(d.bounds.maxY > 12);
    // A short board is shown whole
    const short = drawingFor(design({ boards: { tailLength: 20 } }));
    assert.equal(short.dimensions.y, 20);
});

// The end grain that shows on the two faces, for each joint style
function endShapes(design, board) {
    return drawingFor(design).shapes.filter((s) => ((s.view === 'faces') && (s.surface === 'end') && (s.board === board)));
}

test('joint styles: what shows on the faces', () => {
    const d = defaultDesign();
    d.joint.style = 'lapped';
    d.joint.lap = 3;
    // Lapped: no tails on the pin board's face; the pins (from the end
    // line, 3 mm from the fold) and the lap's end grain on the tail board's
    assert.equal(endShapes(d, 'tail').length, 0);
    const pins = endShapes(d, 'pin');
    assert.equal(pins.length, 6);
    assert.ok(pins.some((s) => (s.element === null) && (Math.max(...s.points.map((p) => p[1])) === 3)));
    assert.ok(pins.filter((s) => (s.element !== null)).every((s) => (Math.min(...s.points.map((p) => p[1])) === 3)));
    // Secret lap: only the lap's end grain
    d.joint.style = 'secretLap';
    assert.equal(endShapes(d, 'tail').length, 0);
    assert.equal(endShapes(d, 'pin').length, 1);
    // Secret mitre: nothing
    d.joint.style = 'secretMitre';
    assert.equal(endShapes(d, 'tail').length + endShapes(d, 'pin').length, 0);
});

test('joint styles: the edge view shares the corner between the boards', () => {
    for (const style of ['through', 'lapped', 'secretLap', 'secretMitre']) {
        const d = defaultDesign();
        d.joint.style = style;
        // (Each board is one outline, issue 62: together they cover the
        // corner and the two boards' lengths beyond it, 36 mm shown)
        const view = drawingFor(d).shapes.filter((s) => ((s.view === 'edge') && (s.edge === 'top')));
        assert.equal(view.length, 2, style);
        const area = view.reduce((sum, s) => (sum + Math.abs(polygonArea(s.points))), 0);
        assert.ok(Math.abs(area - ((12 * 12) + (2 * 12 * 24))) < 1e-9, style);
        // ... the board with the corner (or part of it) selects the pin or
        // tail at the edge
        assert.ok(view.some((s) => (s.element === 0)), style);
    }
});

test('edges: offset boards reach beyond the joint; mitres are dimensioned', () => {
    const d = defaultDesign();
    // (On 128 stock: the joint 120 wide, issue 69)
    d.boards.width = 128;
    d.edges.top.treatment = 'offset';
    d.edges.top.offsetBoard = 'tail';
    d.edges.top.offset = 8;
    d.edges.bottom.treatment = 'mitre';
    d.edges.bottom.mitreWidth = 6;
    const drawing = drawingFor(normaliseDesign(d));
    // The tail board's face starts 8 mm above the top edge, and its end
    // grain shows beside the pin board's face
    const tailFace = drawing.shapes.find((s) => ((s.board === 'tail') && (s.surface === 'face') && (s.view === 'faces')));
    assert.equal(Math.min(...tailFace.points.map((p) => p[0])), -8);
    assert.ok(drawing.shapes.some((s) => ((s.board === 'tail') && (s.surface === 'end') && (s.element === null))));
    const facesLeft = Math.min(...drawing.shapes.filter((s) => (s.view === 'faces')).flatMap((s) => s.points.map(([x]) => x)));
    assert.equal(facesLeft, -8);
    // The mitre's start is dimensioned
    assert.equal(drawing.dimensions.ticks[drawing.dimensions.ticks.length - 1], 114);
});

test('a lid: the saw cut is drawn through the cut pin', () => {
    const d = defaultDesign();
    d.lid.enabled = true;
    const drawing = drawingFor(normaliseDesign(d));
    const saw = drawing.lines.filter((l) => (l.style === 'saw'));
    assert.equal(saw.length, 2);
    close(saw[1].points[0][0] - saw[0].points[0][0], 2);
});

test('double dovetails: the inlay outlines the tails and lines the pins\' sides', () => {
    const plain = drawingFor(design());
    const d = design({ double: { enabled: true, inlay: 1.5 } });
    const drawing = drawingFor(d);
    assert.equal(drawing.double, true);
    assert.equal(plain.double, false);
    const tails = plain.layout.elements.filter((e) => (e.kind === 'tail'));
    const pins = plain.layout.elements.filter((e) => (e.kind === 'pin'));
    // On the pin board's face: one inlay shape per tail, and per pin on the tail board's
    const inlays = find(drawing, { board: 'inlay', view: 'faces' });
    assert.equal(inlays.length, tails.length + pins.length);
    // Each tail's end grain is inset within its inlay: on both sides (it
    // has pins on both) and at the shoulder
    const tailEnds = find(drawing, { board: 'tail', surface: 'end', view: 'faces' }).filter((s) => (s.element !== null));
    tails.forEach((e, k) => {
        close(polygonArea(tailEnds[k].points), (e.width - 3) * (d.boards.tailThickness - 1.5));
    });
    // The edge pins are lined on their inner side only (the board's edge
    // isn't lined): their inlay is wider than the pin by one inlay
    const pinEnds = find(drawing, { board: 'pin', surface: 'end', view: 'faces' }).filter((s) => (s.element !== null));
    const pinInlays = inlays.filter((s) => (s.points[0][1] >= 0));
    close(polygonArea(pinInlays[0].points) - polygonArea(pinEnds[0].points), 1.5 * plain.layout.depth);
    close(polygonArea(pinInlays[1].points) - polygonArea(pinEnds[1].points), 2 * 1.5 * plain.layout.depth);
    // A tail at the top edge: the inlay shows in the edge view, at its end
    const tailsAtEdges = drawingFor(design({ layout: { edges: 'tails' }, double: { enabled: true, inlay: 1.5 } }));
    // (In each edge's view)
    assert.equal(find(tailsAtEdges, { board: 'inlay', view: 'edge', edge: 'top' }).length, 1);
    assert.equal(find(tailsAtEdges, { board: 'inlay', view: 'edge', edge: 'bottom' }).length, 1);
    assert.equal(find(drawing, { board: 'inlay', view: 'edge' }).length, 0);
    // Lapped (issue 43): the inlay also goes round the tails' ends, a strip
    // across the tail board's face at the end line, as wide as the joint
    const lapped = design({ joint: { style: 'lapped' }, double: { enabled: true, inlay: 1.5 } });
    const lappedDrawing = drawingFor(lapped);
    const lappedInlays = find(lappedDrawing, { board: 'inlay', view: 'faces' });
    // (The pin board's lap hides the tails on its face, so only the tail
    // board's face shows inlay: round each pin, and the strip)
    assert.equal(lappedInlays.length, pins.length + 1);
    const span = lappedDrawing.layout.span;
    const strip = lappedInlays.find((s) => (s.element === null));
    close(polygonArea(strip.points), (span.end - span.start) * 1.5);
    close(Math.min(...strip.points.map((p) => p[1])), jointShape(lapped).endLine);
    // ... and in the edge views, at the end of an edge tail
    const lappedEdges = drawingFor(design({ joint: { style: 'lapped' }, layout: { edges: 'tails' }, double: { enabled: true, inlay: 1.5 } }));
    assert.equal(find(lappedEdges, { board: 'inlay', view: 'edge', edge: 'top' }).length, 2);
});

test('angled boxes: each face in its true shape, the positions along the end line unchanged', () => {
    const square = drawingFor(design());
    const hex = drawingFor(design({ box: { sides: 6 } }));
    // The same marks along the end line
    assert.deepEqual(hex.dimensions.ticks, square.dimensions.ticks);
    // The faces stretched away from the corner by 1 / sin 120°
    const stretch = 1 / Math.sin((120 * Math.PI) / 180);
    const tails = (d) => find(d, { board: 'tail', surface: 'end', view: 'faces' }).filter((s) => (s.element !== null));
    tails(hex).forEach((s, k) => close(polygonArea(s.points), stretch * polygonArea(tails(square)[k].points)));
    const pins = (d) => find(d, { board: 'pin', surface: 'end', view: 'faces' }).filter((s) => (s.element !== null));
    pins(hex).forEach((s, k) => close(polygonArea(s.points), stretch * polygonArea(pins(square)[k].points)));
    // The top edge, seen from above: the pin board runs off at 120° to the
    // tail board, rising away from the faces, to the left (issue 42: the
    // view is a mirror image of the bottom's): its sides at 30° to the
    // horizontal, rising to the left (as a line, either way along it)
    const edge = find(hex, { view: 'edge', board: 'pin', edge: 'top' })[0].points;
    const sideAngles = edge.map(([x0, y0], i) => {
        const [x1, y1] = edge[(i + 1) % edge.length];
        const angle = Math.atan2(y1 - y0, x1 - x0) * (180 / Math.PI);
        return (((angle % 180) + 180) % 180);
    });
    assert.ok(sideAngles.some((a) => (Math.abs(a - 30) < 1e-6)));
    // (The far end, cut square to the board, issue 62: its highest corner
    // within the board's thickness of its leftmost)
    const pinXs = edge.map(([x]) => x);
    const pinYs = edge.map(([, y]) => y);
    const highest = edge[pinYs.indexOf(Math.min(...pinYs))];
    assert.ok(highest[0] < (Math.min(...pinXs) + 12));
    // ... to the left of the faces (and the bottom edge to the right)
    const facesX = hex.shapes.filter((s) => (s.view === 'faces')).flatMap((s) => s.points.map(([x]) => x));
    const edgeX = (side) => hex.shapes.filter((s) => (s.edge === side)).flatMap((s) => s.points.map(([x]) => x));
    assert.ok(Math.max(...edgeX('top')) < Math.min(...facesX));
    assert.ok(Math.min(...edgeX('bottom')) > Math.max(...facesX));
    // Splayed: the faces are sheared, the corner still along the x axis
    // (On stock wide enough for a joint 120 along the corner, issue 69)
    const hopperDesign = design({ box: { splay: 'both', splayAngle: 20 } });
    hopperDesign.boards.width = stockForJoint(hopperDesign, 120);
    const hopper = drawingFor(hopperDesign);
    assert.deepEqual(hopper.dimensions.ticks, square.dimensions.ticks);
    const tailFace = find(hopper, { board: 'tail', surface: 'face', view: 'faces' })[0].points;
    // (The top edge's corner on the fold stays put; further along the
    // board, the top edge has moved along: the board is wider at the top)
    close(tailFace[0][1], 0);
    assert.ok(tailFace[3][0] > tailFace[0][0]);
});

test('offset edges: each board\'s dimensions from its own edge (issue 58)', () => {
    // The tail board 9.5 wider at the top
    const offset = { treatment: 'offset', offsetBoard: 'tail', offset: 9.5 };
    // (On 129.5 stock: the joint 120 wide, issue 69)
    const d = design({ boards: { width: 129.5 }, edges: { top: { ...defaultDesign().edges.top, ...offset } } });
    const drawing = drawingFor(d);
    const plain = drawingFor(design());
    // The tail board's: along the board, from its own edge, with a mark
    // where the joint (and the pin board) starts
    const tail = drawing.dimensions;
    assert.equal(tail.board, 'tail');
    assert.equal(tail.x0, -9.5);
    assert.equal(tail.x1, 120);
    assert.deepEqual(tail.ticks, [0].concat(plain.dimensions.ticks));
    assert.deepEqual(tail.values, tail.ticks.map((x) => (x + 9.5)));
    // The pin board's, above it, from its own edge
    const pin = drawing.pinDimensions;
    assert.equal(pin.board, 'pin');
    assert.equal(pin.x0, 0);
    assert.deepEqual(pin.ticks, plain.dimensions.ticks);
    assert.deepEqual(pin.values, plain.dimensions.ticks);
    assert.ok(pin.y < tail.y);
    // Without an offset there, one set does for both
    assert.equal(plain.pinDimensions, null);
    assert.deepEqual(plain.dimensions.values, plain.dimensions.ticks);
    // Measured from the bottom (not offset): one set, from the bottom edge
    const bottom = drawingFor(design({ boards: { width: 129.5 }, edges: { top: { ...defaultDesign().edges.top, ...offset } }, export: { from: 'bottom' } }));
    assert.equal(bottom.pinDimensions, null);
    assert.deepEqual(bottom.dimensions.values, bottom.dimensions.ticks.map((x) => (120 - x)));
    // The pin board wider at the bottom, measured from there: its marks
    // are from its own bottom edge
    const pinWider = drawingFor(design({
        boards: { width: 124 },
        edges: { bottom: { ...defaultDesign().edges.bottom, treatment: 'offset', offsetBoard: 'pin', offset: 4 } },
        export: { from: 'bottom' },
    }));
    assert.deepEqual(pinWider.pinDimensions.ticks, plain.dimensions.ticks.concat([120]));
    assert.deepEqual(pinWider.pinDimensions.values, pinWider.pinDimensions.ticks.map((x) => (124 - x)));
    assert.deepEqual(pinWider.dimensions.values, plain.dimensions.ticks.map((x) => (120 - x)));
});


test('edge views of an angled box: a section square to the corner, each board its true thickness (issue 62)', () => {
    // A hexagonal box with both boards splayed 30° (the issue's example),
    // mitred at both edges
    const mitre = { treatment: 'mitre', mitreWidth: 6, offsetBoard: 'tail', offset: 6 };
    for (const box of [{ sides: 6 }, { sides: 6, splay: 'both', splayAngle: 30 }, { sides: 8, splay: 'tail', splayAngle: 10 }]) {
        const d = drawingFor(design({ box, edges: { top: mitre, bottom: mitre }, boards: { tailThickness: 12, pinThickness: 15, sameThickness: false } }));
        for (const side of ['top', 'bottom']) {
            const view = d.shapes.filter((s) => ((s.view === 'edge') && (s.edge === side)));
            // One outline for each board: no lines across a board where
            // its pieces meet (only the mitre between the two)
            assert.deepEqual(view.map((s) => s.board).sort(), ['pin', 'tail']);
            for (const key of ['boards.tailThickness', 'boards.pinThickness']) {
                const m = d.thicknesses.find((t) => ((t.edge === side) && (t.key === key)));
                const board = view.find((s) => (s.board === ((key === 'boards.tailThickness') ? 'tail' : 'pin')));
                // The dimension measures the board's true thickness ...
                const span = [m.to[0] - m.from[0], m.to[1] - m.from[1]];
                close(Math.hypot(...span), m.value);
                // ... between two corners of the board's outline (its far end) ...
                const corner = (p) => board.points.some(([x, y]) => ((Math.abs(x - p[0]) < 1e-6) && (Math.abs(y - p[1]) < 1e-6)));
                assert.ok(corner(m.from) && corner(m.to), `${side} ${key}`);
                // ... square to its faces: the sides from those corners
                // (the faces) are square to the span, and the line stands
                // off along them
                const same = (p, r) => ((Math.abs(p[0] - r[0]) < 1e-6) && (Math.abs(p[1] - r[1]) < 1e-6));
                const touches = (p, q) => (same(p, m.from) || same(q, m.from) || same(p, m.to) || same(q, m.to));
                const isEnd = (p, q) => ((same(p, m.from) && same(q, m.to)) || (same(p, m.to) && same(q, m.from)));
                const sides = board.points.map((p, i) => [p, board.points[(i + 1) % board.points.length]])
                    .filter(([p, q]) => (touches(p, q) && !isEnd(p, q)));
                assert.equal(sides.length, 2);
                for (const [p, q] of sides) {
                    const along = [q[0] - p[0], q[1] - p[1]];
                    const dotted = (along[0] * span[0]) + (along[1] * span[1]);
                    assert.ok(Math.abs(dotted) < (1e-6 * Math.hypot(...along) * Math.hypot(...span)), `${side} ${key}: square`);
                }
                close((m.out[0] * span[0]) + (m.out[1] * span[1]), 0);
            }
        }
    }
});
