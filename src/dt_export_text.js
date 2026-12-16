// dt_export_text.js
//
// The marking-out list: plain text giving everything needed to mark the
// joint out on the boards, with the positions along the end of each board
// measured from the chosen edge (design.export.from).  No browser
// dependencies.
//
// The positions are along the end line, which is where the tail board's
// end meets the pin board (dt_joint.js): the same positions on both
// boards, on their outside faces.  Optionally (design.export.baseline) the
// positions along the tail board's baseline are given too, where the pins
// are widest (from which the tails' sides can be drawn instead of with a
// dovetail marker).

import { t, formatNumber } from './dt_i18n.js';
import { lengthNumber, unitsName } from './dt_units.js';
import { layoutFor, pinOutline } from './dt_layout.js';
import { jointShape, referenceOffset, measureFrom, boardOverhangs, jointWidth } from './dt_joint.js';
import { angleDegrees } from './dt_angles.js';
import { angleText, elementName, warningText, styleName } from './dt_names.js';
import { cornerGeometry, faceMaps, isSquare } from './dt_corner.js';

// (issue 38) Lengths (mm) as numbers in the design's units: millimetres to
// a tenth, inches as fractions (to 1/64") or decimals.  A formatter for a
// design
const lengthsFor = (design) => ((value) => lengthNumber(value, design.boards.units, 1));
const degrees = (radians) => formatNumber((radians * 180) / Math.PI, 1);

// A position measured from the chosen edge, on a board ('tail' or 'pin')
// from its own edge there (issue 58: where that edge is offset, the wider
// board's edge is beyond the joint's)
function measure(design, p, board) {
    return measureFrom(design, p, board);
}

// One element's line: name, then from and to (in the order measured), on
// a board
function elementLine(design, elements, index, start, end, board) {
    const mm = lengthsFor(design);
    let a = measure(design, start, board);
    let b = measure(design, end, board);
    if (a > b) {
        [a, b] = [b, a];
    }
    return t('marking.element', { name: elementName(elements, index), from: mm(a), to: mm(b), width: mm(b - a) });
}

// The list of marks along a line on a board (sorted from the chosen edge)
function marksLine(design, positions, board) {
    const mm = lengthsFor(design);
    const marks = positions.map((p) => measure(design, p, board)).sort((x, y) => (x - y));
    return t('marking.marks', { marks: marks.map(mm).join(', ') });
}

// The marking-out list for a design, as text (lines ending in \n)
export function markingList(design) {
    const layout = layoutFor(design);
    const mm = lengthsFor(design);
    const { tailThickness, pinThickness } = design.boards;
    // (Positions along the end line: within the joint's width; the boards'
    // width given is the stock's, issue 69)
    const width = jointWidth(design);
    const shape = jointShape(design);
    const geometry = cornerGeometry(design);
    const maps = faceMaps(geometry);
    const lines = [];
    const blank = () => lines.push('');

    lines.push(t('marking.title', { units: unitsName(design.boards.units) }));
    if (design.name !== '') {
        lines.push(t('marking.name', { name: design.name }));
    }
    lines.push(t('marking.boards', { width: mm(design.boards.width), tail: mm(tailThickness), pin: mm(pinThickness) }));
    lines.push(t('marking.joint', {
        style: styleName(design.joint.style),
        angle: angleText(design.joint.angle),
        degrees: formatNumber(angleDegrees(design.joint.angle), 1),
    }));
    if (design.joint.style !== 'through') {
        lines.push(t('marking.lap', { lap: mm(design.joint.lap) }));
    }
    // (issue 58) With the reference edge offset, each board is measured from
    // its own edge, and the positions along the end line are given for each
    const offset = referenceOffset(design);
    if (offset) {
        lines.push(t((design.export.from === 'top') ? 'marking.fromTopOwn' : 'marking.fromBottomOwn'));
    }
    else {
        lines.push(t((design.export.from === 'top') ? 'marking.fromTop' : 'marking.fromBottom'));
    }
    blank();

    // ---- Gauge lines (the depths of the joint on each board) ----
    // Distances on the faces: true distances, so at an angled corner they
    // are stretched (dt_corner.js)
    lines.push(t('marking.gauges'));
    const tailBaseline = layout.depth * maps.tail[1][1];
    const pinBaseline = (tailThickness - shape.tailLap) * maps.pin[1][1];
    lines.push(t('marking.tailBaseline', { depth: mm(tailBaseline) }));
    lines.push(t('marking.pinBaseline', { depth: mm(pinBaseline) }));
    blank();

    // ---- Along the end line ----
    const elements = layout.elements;
    const order = elements.map((e, i) => i);
    if (design.export.from === 'bottom') {
        order.reverse();
    }
    // (The boundaries, and where any mitred edge ends)
    const span = layout.span;
    const jointMarks = [span.start].filter((p) => (p > 0)).concat(layout.boundaries, [span.end].filter((p) => (p < width)));
    // The positions on a board: each pin and tail, then the marks (which,
    // on a board wider than the joint, include the joint's edge there,
    // where the other board's edge comes)
    const endLine = (board) => {
        const over = boardOverhangs(design)[board];
        for (const i of order) {
            const e = elements[i];
            // On a board wider than the joint, an element of its own at
            // that edge (a tail on the tail board, a pin on the pin board)
            // runs on to the board's edge
            const own = (e.kind === board);
            const start = ((i === 0) && own) ? (e.start - over.top) : e.start;
            const end = ((i === (elements.length - 1)) && own) ? (e.end + over.bottom) : e.end;
            lines.push('  ' + elementLine(design, elements, i, start, end, board));
        }
        const marks = ((over.top > 0) ? [0] : []).concat(jointMarks, (over.bottom > 0) ? [width] : []);
        lines.push('  ' + marksLine(design, marks, board));
        blank();
    };
    if (offset) {
        lines.push(t('marking.endLineTail'));
        endLine('tail');
        lines.push(t('marking.endLinePin'));
        endLine('pin');
    }
    else {
        lines.push(t('marking.endLine'));
        endLine('tail');
    }

    // ---- Along the tail board's baseline (optional) ----
    if (design.export.baseline) {
        lines.push(t('marking.baseline', { depth: mm(tailBaseline) }));
        // Each pin at its widest; a short pin's base is shallower, so it is
        // left out here and given below
        const positions = [];
        for (const i of order) {
            const e = elements[i];
            if (e.kind !== 'pin') {
                continue;
            }
            const o = pinOutline(e, layout);
            if (o.depth < (layout.depth - 1e-9)) {
                continue;
            }
            lines.push('  ' + elementLine(design, elements, i, o.baseStart, o.baseEnd, 'tail'));
            positions.push(o.baseStart, o.baseEnd);
        }
        // (The board's edges aren't marks)
        lines.push('  ' + marksLine(design, positions.filter((p) => ((p > 1e-9) && (p < (width - 1e-9)))), 'tail'));
        blank();
    }

    // ---- Notes on particular features ----
    const notes = [];
    // Short pins (houndstooth)
    elements.forEach((e, i) => {
        if (e.kind === 'pin') {
            const o = pinOutline(e, layout);
            if (o.depth < (layout.depth - 1e-9)) {
                // (On the tail board, whose baseline it is)
                let a = measure(design, o.baseStart, 'tail');
                let b = measure(design, o.baseEnd, 'tail');
                if (a > b) {
                    [a, b] = [b, a];
                }
                notes.push(t('marking.shortPin', { name: elementName(elements, i), depth: mm(o.depth * maps.tail[1][1]), from: mm(a), to: mm(b) }));
            }
            if (e.square === 'top' || e.square === 'bottom') {
                notes.push(t((e.square === 'top') ? 'marking.squareTop' : 'marking.squareBottom', { name: elementName(elements, i) }));
            }
        }
    });
    // Edges
    for (const side of ['top', 'bottom']) {
        const edge = design.edges[side];
        const sideName = t((side === 'top') ? 'marking.topEdge' : 'marking.bottomEdge');
        if (edge.treatment === 'mitre') {
            notes.push(t('marking.mitre', { edge: sideName, width: mm(edge.mitreWidth) }));
        }
        else if (edge.treatment === 'offset') {
            notes.push(t((edge.offsetBoard === 'tail') ? 'marking.offsetTail' : 'marking.offsetPin', { edge: sideName, offset: mm(edge.offset) }));
        }
    }
    // A lid's saw cut
    // (Across both boards: with the reference edge offset, on each)
    if (layout.cut !== null) {
        const cut = (key, board) => {
            let a = measure(design, layout.cut.centre - (layout.cut.kerf / 2), board);
            let b = measure(design, layout.cut.centre + (layout.cut.kerf / 2), board);
            if (a > b) {
                [a, b] = [b, a];
            }
            notes.push(t(key, { from: mm(a), to: mm(b), middle: mm(measure(design, layout.cut.centre, board)) }));
        };
        if (offset) {
            cut('marking.lidTail', 'tail');
            cut('marking.lidPin', 'pin');
        }
        else {
            cut('marking.lid', 'tail');
        }
    }
    // Double dovetails: the positions are of the sockets
    if (design.double.enabled) {
        // (Lapped: round the tails' ends too, issue 43)
        notes.push(t((design.joint.style === 'lapped') ? 'marking.doubleLapped' : 'marking.double', { inlay: mm(design.double.inlay) }));
    }
    // Angled boxes: the angles to cut
    if (!isSquare(design)) {
        notes.push(t('marking.corner', { angle: formatNumber(geometry.angle, 1) }));
        const dot = (u, v) => ((u[0] * v[0]) + (u[1] * v[1]) + (u[2] * v[2]));
        // Each board's end is in the other board's outside face: its bevel
        // is the angle between the board's length and the other's normal
        notes.push(t('marking.pinEnd', { angle: degrees(Math.acos(Math.min(1, dot(geometry.pinAlong, geometry.tailNormal)))) }));
        notes.push(t('marking.tailEnd', { angle: degrees(Math.acos(Math.min(1, dot(geometry.tailAlong, geometry.pinNormal)))) }));
        // The tails' sides run along the pin board
        notes.push(t('marking.tailSides', { angle: degrees(Math.acos(Math.min(1, dot(geometry.pinAlong, geometry.tailNormal)))) }));
        // Splayed boards: their edges are bevelled to be level, and the end
        // line is no longer square across the face
        if (geometry.splay.tail > 0) {
            notes.push(t('marking.tailSplay', { angle: formatNumber(geometry.splay.tail, 1) }));
        }
        if (geometry.splay.pin > 0) {
            notes.push(t('marking.pinSplay', { angle: formatNumber(geometry.splay.pin, 1) }));
        }
        const tailSlant = Math.asin(Math.min(1, Math.abs(dot(geometry.Z, geometry.tailAlong))));
        const pinSlant = Math.asin(Math.min(1, Math.abs(dot(geometry.Z, geometry.pinAlong))));
        if (tailSlant > 1e-6) {
            notes.push(t('marking.tailSlant', { angle: degrees(tailSlant) }));
        }
        if (pinSlant > 1e-6) {
            notes.push(t('marking.pinSlant', { angle: degrees(pinSlant) }));
        }
    }
    if (notes.length > 0) {
        lines.push(t('marking.notes'));
        for (const note of notes) {
            lines.push('  ' + note);
        }
        blank();
    }
    // Problems with the layout
    for (const w of layout.warnings) {
        lines.push(t('marking.warning', { warning: warningText(w, design) }));
    }
    lines.push(t('marking.check'));
    return lines.join('\n') + '\n';
}
