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
import { jointShape } from './dt_joint.js';
import { angleDegrees } from './dt_angles.js';
import { angleText, elementName, warningText, styleName } from './dt_names.js';
import { cornerGeometry, faceMaps, isSquare } from './dt_corner.js';

// (issue 38) Lengths (mm) as numbers in the design's units: millimetres to
// a tenth, inches as fractions (to 1/64") or decimals.  A formatter for a
// design
const lengthsFor = (design) => ((value) => lengthNumber(value, design.boards.units, 1));
const degrees = (radians) => formatNumber((radians * 180) / Math.PI, 1);

// A position measured from the chosen edge
function measure(design, p) {
    const width = design.boards.width;
    // (0 - ... so that the bottom edge's own position is 0, not -0)
    return (design.export.from === 'top') ? p : (0 - (p - width));
}

// One element's line: name, then from and to (in the order measured)
function elementLine(design, elements, index, start, end) {
    const mm = lengthsFor(design);
    let a = measure(design, start);
    let b = measure(design, end);
    if (a > b) {
        [a, b] = [b, a];
    }
    return t('marking.element', { name: elementName(elements, index), from: mm(a), to: mm(b), width: mm(b - a) });
}

// The list of marks along a line (sorted from the chosen edge)
function marksLine(design, positions) {
    const mm = lengthsFor(design);
    const marks = positions.map((p) => measure(design, p)).sort((x, y) => (x - y));
    return t('marking.marks', { marks: marks.map(mm).join(', ') });
}

// The marking-out list for a design, as text (lines ending in \n)
export function markingList(design) {
    const layout = layoutFor(design);
    const mm = lengthsFor(design);
    const { width, tailThickness, pinThickness } = design.boards;
    const shape = jointShape(design);
    const geometry = cornerGeometry(design);
    const maps = faceMaps(geometry);
    const lines = [];
    const blank = () => lines.push('');

    lines.push(t('marking.title', { units: unitsName(design.boards.units) }));
    if (design.name !== '') {
        lines.push(t('marking.name', { name: design.name }));
    }
    lines.push(t('marking.boards', { width: mm(width), tail: mm(tailThickness), pin: mm(pinThickness) }));
    lines.push(t('marking.joint', {
        style: styleName(design.joint.style),
        angle: angleText(design.joint.angle),
        degrees: formatNumber(angleDegrees(design.joint.angle), 1),
    }));
    if (design.joint.style !== 'through') {
        lines.push(t('marking.lap', { lap: mm(design.joint.lap) }));
    }
    lines.push(t((design.export.from === 'top') ? 'marking.fromTop' : 'marking.fromBottom'));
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
    lines.push(t('marking.endLine'));
    const elements = layout.elements;
    const order = elements.map((e, i) => i);
    if (design.export.from === 'bottom') {
        order.reverse();
    }
    for (const i of order) {
        const e = elements[i];
        lines.push('  ' + elementLine(design, elements, i, e.start, e.end));
    }
    // (The boundaries, and where any mitred edge ends)
    const span = layout.span;
    const marks = [span.start].filter((p) => (p > 0)).concat(layout.boundaries, [span.end].filter((p) => (p < width)));
    lines.push('  ' + marksLine(design, marks));
    blank();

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
            lines.push('  ' + elementLine(design, elements, i, o.baseStart, o.baseEnd));
            positions.push(o.baseStart, o.baseEnd);
        }
        // (The board's edges aren't marks)
        lines.push('  ' + marksLine(design, positions.filter((p) => ((p > 1e-9) && (p < (width - 1e-9))))));
        blank();
    }

    // ---- Notes on particular features ----
    const notes = [];
    // Short pins (houndstooth)
    elements.forEach((e, i) => {
        if (e.kind === 'pin') {
            const o = pinOutline(e, layout);
            if (o.depth < (layout.depth - 1e-9)) {
                let a = measure(design, o.baseStart);
                let b = measure(design, o.baseEnd);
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
    if (layout.cut !== null) {
        let a = measure(design, layout.cut.centre - (layout.cut.kerf / 2));
        let b = measure(design, layout.cut.centre + (layout.cut.kerf / 2));
        if (a > b) {
            [a, b] = [b, a];
        }
        notes.push(t('marking.lid', { from: mm(a), to: mm(b), middle: mm(measure(design, layout.cut.centre)) }));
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
