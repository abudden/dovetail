// dt_layout.js
//
// The layout engine: works out the widths of the pins and tails across the
// joint from the design's layout settings, and edits a layout by hand.
//
// The end line
// ------------
// Every width here is measured along the "end line": where the end of the
// tail board meets the pin board (for through dovetails, the outside face of
// the pin board).  Along that line the pins are at their narrowest and the
// tails at their widest, and the pins and tails exactly fill the width of
// the board, so a layout is simply a list of widths, in order from the top
// edge (position 0) to the bottom edge (position = board width):
//
//     pins at the edges:   pin, tail, pin, tail, ..., tail, pin
//     tails at the edges:  tail, pin, tail, ..., pin, tail
//
// Going into the joint from the end line (to a depth of "depth", the length
// of the tails), each sloping side moves sideways by depth × slope (the
// "taper"): the tails get narrower and the pins wider.  The outer side of an
// edge pin or edge tail is the edge of the board, so is square.
//
// Layout modes (design.layout.mode)
// ---------------------------------
//     equal        all tails the same width, all pins (including the edge
//                  pins) pinWidth wide
//     ends         as equal, but the edge pins (or edge tails) are edgeWidth
//     progression  as ends, but each tail is (100 + progression)% of the
//                  width of the one outside it, so they grow (or shrink)
//                  towards the centre
//     custom       the widths in design.layout.elements, edited by hand
//                  (moveBoundary, setElementWidth); fitted to the board's
//                  width if that changes
//
// No browser dependencies.

import { angleSlope } from './dt_angles.js';
import { measureFrom, positionFrom, jointWidth } from './dt_joint.js';

// Widths are rounded to this (mm) when edited by hand, to keep the numbers tidy
const EDIT_STEP = 0.1;

// Tolerance for comparing lengths (mm)
const EPSILON = 1e-6;

function roundTo(value, step) {
    return Math.round(value / step) * step;
}

// ---------------------------------------------------------------------------
// The joint's depth and slope
// ---------------------------------------------------------------------------

// The length of the tails (and depth of the sockets in the pin board): the
// pin board's thickness, less the lap for lapped and secret joints
export function jointDepth(design) {
    const { pinThickness } = design.boards;
    if (design.joint.style === 'through') {
        return pinThickness;
    }
    return pinThickness - design.joint.lap;
}

// How far (mm) each sloping side moves sideways between the end line and
// the bottom of the joint
export function jointTaper(design) {
    return jointDepth(design) * angleSlope(design.joint.angle);
}

// ---------------------------------------------------------------------------
// Generating the widths
// ---------------------------------------------------------------------------

// Relative widths of a row of tails for a progression: each tail is
// (100 + progression)% of the one outside it, symmetrically from both edges
function progressionWeights(count, progression) {
    const factor = 1 + (progression / 100);
    const weights = [];
    for (let i = 0; i < count; i++) {
        // How many tails this one is in from the nearer edge
        const steps = Math.min(i, (count - 1) - i);
        weights.push(Math.pow(factor, steps));
    }
    return weights;
}

// Shares a total width between tails in proportion to their weights
function shareWidth(total, weights) {
    const sum = weights.reduce((a, b) => (a + b), 0);
    return weights.map((w) => ((total * w) / sum));
}

// The part of the width that is laid out with pins and tails: all of it,
// less any mitred edges (docs/design.md, "Edges").  { start, end, width }
// in mm from the top edge.
export function layoutSpan(design) {
    // (Along the end line: the joint's width, issue 69)
    const width = jointWidth(design);
    const top = design.edges.top;
    const bottom = design.edges.bottom;
    const start = (top.treatment === 'mitre') ? top.mitreWidth : 0;
    const end = width - ((bottom.treatment === 'mitre') ? bottom.mitreWidth : 0);
    return { start, end, width: end - start };
}

// What a lid's saw cut goes through: the kind of element at the edges (a
// pin, with half pins at the edges; a tail, with tails at the edges), so
// that the lid and the body each end as the box does at its edges
export function cutKind(design) {
    return (design.layout.edges === 'tails') ? 'tail' : 'pin';
}

// The index of the element the lid's saw cut goes through, among elements
// (null if there's no lid, or no such element).  Laid out as a whole, it's
// the lid.pin'th inner element of its kind (cutKind()) from the top; with
// the lid and body laid out on their own, it's the one between them (the
// lid has lid.tails tails besides any cut tail, so either way it is
// 2 × lid.tails from the top).
export function cutIndex(design, elements) {
    const lid = design.lid;
    if (!lid.enabled) {
        return null;
    }
    const kind = cutKind(design);
    const n = elements.length;
    let index;
    if (lid.balance === 'parts') {
        index = 2 * lid.tails;
    }
    else {
        // The inner elements of the kind (not at the edges), from the top
        const inner = [];
        for (let i = 1; i < (n - 1); i++) {
            if (elements[i].kind === kind) {
                inner.push(i);
            }
        }
        index = (lid.pin <= inner.length) ? inner[lid.pin - 1] : null;
    }
    if ((index === null) || (index <= 0) || (index >= (n - 1)) || (elements[index].kind !== kind)) {
        return null;
    }
    return index;
}

// The widths generated from the settings (any mode but custom), as a list
// of elements { kind, width, locked }, for a lid's saw gap if there is one
export function generateElements(design) {
    const span = layoutSpan(design);
    const lid = design.lid;
    if (!lid.enabled) {
        return generateRow(design, span.width, design.layout.tails);
    }
    if (lid.balance === 'parts') {
        // The lid (from the top of the span to the cut) and the body (from
        // the cut to the bottom), each laid out on its own with the edges'
        // kind of element at both ends; the two either side of the cut,
        // with the kerf between them, make the cut pin (or tail).  With
        // tails at the edges, the cut tail is one of the tails, shared
        // between the lid's row and the body's.
        const lidWidth = (lid.height - span.start) - (lid.kerf / 2);
        const bodyWidth = (span.end - lid.height) - (lid.kerf / 2);
        const tailsAtEdges = (cutKind(design) === 'tail');
        const lidCount = tailsAtEdges ? (lid.tails + 1) : lid.tails;
        const bodyCount = design.layout.tails - lid.tails;
        // (Each row needs a tail; with tails at the edges, the body's needs
        // two, the cut tail and the one at the bottom edge)
        if ((lidCount < 1) || (bodyCount < (tailsAtEdges ? 2 : 1))) {
            // No room for the cut: laid out as if there were no lid
            // (layoutFor warns)
            return generateRow(design, span.width, design.layout.tails);
        }
        const top = generateRow(design, lidWidth, lidCount);
        const bottom = generateRow(design, bodyWidth, bodyCount);
        const cut = { kind: cutKind(design), width: top[top.length - 1].width + lid.kerf + bottom[0].width, locked: false };
        return top.slice(0, -1).concat([cut]).concat(bottom.slice(1));
    }
    // The whole width laid out less the kerf, which is then added to the
    // cut pin (so that, once sawn, its halves are like the others)
    const elements = generateRow(design, span.width - lid.kerf, design.layout.tails);
    const index = cutIndex(design, elements);
    if (index === null) {
        // No such pin (or tail): laid out as if there were no lid (layoutFor warns)
        return generateRow(design, span.width, design.layout.tails);
    }
    elements[index].width += lid.kerf;
    return elements;
}

// One row of elements generated from the settings, width wide with count tails
function generateRow(design, width, count) {
    const { mode, edges, pinWidth, progression } = design.layout;
    // The edge pins/tails' width: in 'equal' mode the same as the others
    const edgeWidth = (mode === 'equal') ? null : design.layout.edgeWidth;
    const usesProgression = (mode === 'progression');
    const elements = [];

    if (edges === 'pins') {
        // pin, tail, pin, ..., tail, pin: count tails, count + 1 pins
        const edgePin = (edgeWidth === null) ? pinWidth : edgeWidth;
        const pinsTotal = (2 * edgePin) + ((count - 1) * pinWidth);
        const weights = usesProgression ? progressionWeights(count, progression) : new Array(count).fill(1);
        const tailWidths = shareWidth(width - pinsTotal, weights);
        elements.push({ kind: 'pin', width: edgePin, locked: false });
        for (let i = 0; i < count; i++) {
            elements.push({ kind: 'tail', width: tailWidths[i], locked: false });
            elements.push({ kind: 'pin', width: ((i === (count - 1)) ? edgePin : pinWidth), locked: false });
        }
    }
    else {
        // tail, pin, tail, ..., pin, tail: count tails (including the two
        // edge tails), count - 1 pins
        const pinsTotal = (count - 1) * pinWidth;
        let tailWidths;
        if ((edgeWidth === null) || (count === 2)) {
            // All the tails equal (with only the two edge tails, they share
            // the width whatever the mode)
            tailWidths = shareWidth(width - pinsTotal, new Array(count).fill(1));
        }
        else {
            // Edge tails edgeWidth wide; the inner tails share the rest
            const inner = count - 2;
            const weights = usesProgression ? progressionWeights(inner, progression) : new Array(inner).fill(1);
            tailWidths = [edgeWidth].concat(shareWidth(width - pinsTotal - (2 * edgeWidth), weights)).concat([edgeWidth]);
        }
        for (let i = 0; i < count; i++) {
            if (i > 0) {
                elements.push({ kind: 'pin', width: pinWidth, locked: false });
            }
            elements.push({ kind: 'tail', width: tailWidths[i], locked: false });
        }
    }
    return elements;
}

// The elements fitted to a board width: any difference is shared between
// the unlocked tails, in proportion to their widths (or equally if they
// have none).  If every tail is locked, all the tails share it.
export function fitElements(elements, width) {
    const result = elements.map((e) => ({ ...e }));
    const sum = result.reduce((a, e) => (a + e.width), 0);
    const difference = width - sum;
    if (Math.abs(difference) < EPSILON) {
        return result;
    }
    let tails = result.filter((e) => ((e.kind === 'tail') && (!e.locked)));
    if (tails.length === 0) {
        tails = result.filter((e) => (e.kind === 'tail'));
    }
    const tailSum = tails.reduce((a, e) => (a + e.width), 0);
    for (const e of tails) {
        const share = (tailSum > EPSILON) ? (e.width / tailSum) : (1 / tails.length);
        // A tail can't be less than nothing: if it would be, the layout
        // doesn't fit, which layoutFor() reports
        e.width = Math.max(0, e.width + (difference * share));
    }
    return result;
}

// The elements of a design's layout, whatever the mode
export function layoutElements(design) {
    if ((design.layout.mode === 'custom') && (design.layout.elements !== null)) {
        return fitElements(design.layout.elements, layoutSpan(design).width);
    }
    return generateElements(design);
}

// ---------------------------------------------------------------------------
// The worked-out layout
// ---------------------------------------------------------------------------

// Everything the views and exports need about a layout:
//   elements   [{ kind, width, locked, start, end, edge }]: start and end
//              are positions along the end line (mm from the top edge);
//              edge is 'top' or 'bottom' for the edge elements, else null
//   boundaries the positions between elements (not including 0 and width)
//   depth      the length of the tails
//   slope      sideways movement of a sloping side per mm of depth
//   taper      depth × slope
//   narrowestPin   the narrowest inner pin's width at the end line and at
//              the bottom of the joint (null if there are no inner pins)
//   span       the part of the width laid out (layoutSpan())
//   cut        the lid's saw cut: { index (of the cut pin), centre
//              (position of the middle of the cut), kerf }, or null
//   warnings   [{ key, params }]: problems to tell the user about (keys of
//              the string tables)
export function layoutFor(design) {
    const raw = layoutElements(design);
    const span = layoutSpan(design);
    const depth = jointDepth(design);
    const slope = angleSlope(design.joint.angle);
    const taper = depth * slope;
    const elements = [];
    const boundaries = [];
    let position = span.start;
    raw.forEach((e, i) => {
        let edge = null;
        if (i === 0) {
            edge = 'top';
        }
        else if (i === (raw.length - 1)) {
            edge = 'bottom';
        }
        elements.push({ ...e, start: position, end: position + e.width, edge });
        position += e.width;
        if (i < (raw.length - 1)) {
            boundaries.push(position);
        }
    });

    const warnings = [];
    // Pins: the inner pins are widest (2 × taper wider) at the bottom of the
    // joint, where the waste between the tails is chopped out
    let narrowestPin = null;
    const shape = { depth, slope };
    for (const e of elements) {
        if ((e.kind === 'pin') && (e.edge === null)) {
            const outline = pinOutline(e, shape);
            const atBase = outline.baseEnd - outline.baseStart;
            if ((narrowestPin === null) || (atBase < narrowestPin.atBase)) {
                narrowestPin = { atEnd: e.width, atBase };
            }
        }
    }
    if ((narrowestPin !== null) && (narrowestPin.atBase < (design.layout.chisel - EPSILON))) {
        warnings.push({
            key: 'layout.warning.chisel',
            params: { width: narrowestPin.atBase, chisel: design.layout.chisel },
        });
    }
    // Tails: narrowest at the bottom of the joint (an edge tail only tapers on one side)
    // (Each neighbouring pin narrows it by however far its side slopes)
    // Double dovetails: the inlay takes a little more off each side that
    // has a pin beside it
    const inlay = (design.double && design.double.enabled) ? design.double.inlay : 0;
    let noRoom = false;
    let noRoomForInlay = false;
    for (let i = 0; i < elements.length; i++) {
        const e = elements[i];
        if (e.kind === 'tail') {
            let base = e.width;
            let lined = 0;      // how many of its sides are lined with the inlay
            if (i > 0) {
                const o = pinOutline(elements[i - 1], shape);
                base -= (o.baseEnd - o.end);
                lined += 1;
            }
            if (i < (elements.length - 1)) {
                const o = pinOutline(elements[i + 1], shape);
                base -= (o.start - o.baseStart);
                lined += 1;
            }
            if (base <= EPSILON) {
                noRoom = true;
            }
            else if ((base - (lined * inlay)) <= EPSILON) {
                noRoomForInlay = true;
            }
        }
    }
    if (noRoom) {
        warnings.push({ key: 'layout.warning.noRoom', params: {} });
    }
    else if (noRoomForInlay) {
        warnings.push({ key: 'layout.warning.inlay', params: { inlay } });
    }
    // The lid's saw cut, in the middle of its pin (or tail)
    let cut = null;
    if (design.lid.enabled) {
        const index = cutIndex(design, elements);
        const tail = (cutKind(design) === 'tail');
        if (index === null) {
            warnings.push({ key: (tail ? 'layout.warning.noCutTail' : 'layout.warning.noCutPin'), params: {} });
        }
        else {
            const e = elements[index];
            const kerf = design.lid.kerf;
            // In the middle of it; with the lid and body laid out on their
            // own, at the lid's height (the halves either side of the cut
            // may differ: with tails at the edges, a lid with only one tail
            // besides the cut tail shares its width between the two), kept
            // within the element
            let centre = (e.start + e.end) / 2;
            if (design.lid.balance === 'parts') {
                centre = Math.min(Math.max(design.lid.height, e.start + (kerf / 2)), e.end - (kerf / 2));
            }
            cut = { index, centre, kerf };
            if (e.width < design.lid.kerf) {
                warnings.push({ key: (tail ? 'layout.warning.kerfTail' : 'layout.warning.kerf'), params: { width: e.width, kerf: design.lid.kerf } });
            }
        }
    }
    return { elements, boundaries, depth, slope, taper, narrowestPin, span, cut, warnings };
}

// The outline of a pin (an element of layoutFor()'s elements) on the tail
// board's face: { depth, start, end, baseStart, baseEnd }: it is start to
// end wide on the end line and baseStart to baseEnd at depth (mm from the
// end line).  A pin is as deep as the joint unless it has its own depth
// (houndstooth); each of its sides slopes by the taper, unless it is at the
// edge of the joint or made square (square: 'top' or 'bottom').
export function pinOutline(e, layout) {
    const depth = ((e.depth !== undefined) && (e.depth !== null)) ? Math.min(e.depth, layout.depth) : layout.depth;
    const taper = depth * layout.slope;
    const squareTop = (e.edge === 'top') || (e.square === 'top');
    const squareBottom = (e.edge === 'bottom') || (e.square === 'bottom');
    return {
        depth,
        start: e.start,
        end: e.end,
        baseStart: squareTop ? e.start : (e.start - taper),
        baseEnd: squareBottom ? e.end : (e.end + taper),
    };
}

// The inner pins' width on the end line that makes their widest part (at
// the bottom of the joint) the chisel's width, rounded up to 0.1 mm.  (Never
// less than nothing: with a wide chisel or shallow joint the pins can come
// to a point.)
export function pinWidthForChisel(design) {
    const width = design.layout.chisel - (2 * jointTaper(design));
    return Math.max(0, Math.ceil((width - EPSILON) / EDIT_STEP) * EDIT_STEP);
}

// ---------------------------------------------------------------------------
// Editing by hand (custom layouts)
// ---------------------------------------------------------------------------

// The design switched to a custom layout, starting from its current widths
export function toCustom(design) {
    // (Copies, keeping any pin's own depth and square side)
    const elements = layoutElements(design).map((e) => ({ ...e }));
    return { ...design, layout: { ...design.layout, mode: 'custom', elements } };
}

// ---------------------------------------------------------------------------
// Rounding to the rule's marks (issue 21)
// ---------------------------------------------------------------------------

// The steps the layout can be rounded to: whole and half millimetres
export const ROUND_STEPS = [1, 0.5];

// The layout with every boundary between the pins and tails moved to the
// nearest mark of a rule marked every step mm, measured from the edge the
// marking out starts from (design.export.from: the top edge, or the bottom
// edge, from which the positions are measured in the other direction), so
// that the joint can be marked out with the rule.  (issue 58) If that edge
// is offset, it is measured from the tail board's own edge there: the
// tails are usually marked out with the rule, and the pins from them.  This really changes the
// widths, not just how they're shown.  The ends of the span (the board's
// edges, or the ends of any mitres) stay where they are, and so does
// everything else about each pin and tail (its lock, depth and square
// side).  Locks don't stop a boundary moving: a locked width that isn't
// a whole number of marks couldn't be kept.
// Returns { design (the rounded design, with a custom layout), moved (the
// largest distance any boundary moves, mm) }, or null if a pin or tail
// would vanish (two boundaries rounding to the same mark).
export function roundLayout(design, step) {
    const layout = layoutFor(design);
    // A position (mm from the joint's top edge) moved to the nearest mark,
    // measured on the tail board from its own reference edge
    const toMark = (p) => {
        const measured = measureFrom(design, p, 'tail');
        const marked = Math.round((measured / step) + EPSILON) * step;
        return positionFrom(design, marked, 'tail');
    };
    const original = [layout.span.start].concat(layout.boundaries, [layout.span.end]);
    const rounded = [layout.span.start].concat(layout.boundaries.map(toMark), [layout.span.end]);
    let moved = 0;
    const widths = [];
    for (let i = 0; i < (rounded.length - 1); i++) {
        moved = Math.max(moved, Math.abs(rounded[i] - original[i]));
        // (Kept to a millionth of a millimetre, so that the sums come out)
        const w = Math.round((rounded[i + 1] - rounded[i]) * 1e6) / 1e6;
        if (w < EPSILON) {
            return null;
        }
        widths.push(w);
    }
    const custom = toCustom(design);
    const elements = custom.layout.elements.map((e, i) => ({ ...e, width: widths[i] }));
    return {
        design: { ...custom, layout: { ...custom.layout, elements } },
        moved: Math.round(moved * 1e6) / 1e6,
    };
}

// The index of the element that mirrors element i about the centre
export function mirrorIndex(count, i) {
    return (count - 1) - i;
}

// Applies a change of delta (multiplied by each element's coefficient) to
// the widths, limiting delta so that no width goes below zero.  changes is
// a Map from element index to coefficient.  Returns the new widths.
function applyLimited(widths, changes, delta) {
    let lo = -Infinity;
    let hi = Infinity;
    for (const [i, c] of changes) {
        if (Math.abs(c) < EPSILON) {
            continue;
        }
        // widths[i] + c × delta >= 0
        const limit = -widths[i] / c;
        if (c > 0) {
            lo = Math.max(lo, limit);
        }
        else {
            hi = Math.min(hi, limit);
        }
    }
    const d = Math.min(hi, Math.max(lo, delta));
    const result = widths.slice();
    for (const [i, c] of changes) {
        result[i] = Math.max(0, result[i] + (c * d));
    }
    return result;
}

function addChange(changes, i, c) {
    changes.set(i, (changes.get(i) || 0) + c);
}

// Moves the boundary between elements index and index + 1 to a new
// position (mm from the start of the elements: the top edge, or the end of
// a mitre there), resizing those two elements (and, if
// symmetric, the mirror image of the boundary the other way).  Locked
// elements don't change: if one would, nothing moves.  Returns the new
// elements.
export function moveBoundary(elements, index, position, symmetric) {
    const n = elements.length;
    const widths = elements.map((e) => e.width);
    const current = widths.slice(0, index + 1).reduce((a, b) => (a + b), 0);
    const delta = roundTo(position, EDIT_STEP) - current;
    const changes = new Map();
    addChange(changes, index, 1);
    addChange(changes, index + 1, -1);
    if (symmetric) {
        // The mirror boundary is between the mirrors of the two elements; it
        // moves the opposite way, so each mirror element changes as its original
        addChange(changes, mirrorIndex(n, index), 1);
        addChange(changes, mirrorIndex(n, index + 1), -1);
    }
    for (const [i, c] of changes) {
        if ((Math.abs(c) > EPSILON) && elements[i].locked) {
            return elements.map((e) => ({ ...e }));
        }
    }
    const result = applyLimited(widths, changes, delta);
    return elements.map((e, i) => ({ ...e, width: result[i] }));
}

// Sets an element's width (and, if symmetric, its mirror's), taking the
// difference from (or giving it to) the other unlocked tails equally, or,
// if there are none, the other unlocked pins.  If there's no room for the
// whole change, it goes as far as it can.  Returns the new elements.
export function setElementWidth(elements, index, width, symmetric) {
    const n = elements.length;
    const widths = elements.map((e) => e.width);
    const targets = new Set([index]);
    if (symmetric) {
        targets.add(mirrorIndex(n, index));
    }
    const pick = (kind) => elements
        .map((e, i) => i)
        .filter((i) => ((elements[i].kind === kind) && (!elements[i].locked) && (!targets.has(i))));
    let others = pick('tail');
    if (others.length === 0) {
        others = pick('pin');
    }
    if (others.length === 0) {
        return elements.map((e) => ({ ...e }));
    }
    const delta = roundTo(Math.max(0, width), EDIT_STEP) - widths[index];
    const changes = new Map();
    for (const t of targets) {
        addChange(changes, t, 1);
    }
    for (const o of others) {
        addChange(changes, o, -targets.size / others.length);
    }
    const result = applyLimited(widths, changes, delta);
    return elements.map((e, i) => ({ ...e, width: result[i] }));
}

// Locks or unlocks an element (and its mirror, if symmetric)
// Gives a pin its own depth (null: as deep as the joint) and square side
// ('top', 'bottom' or null), and (if symmetric) its mirror image the same
// depth and the opposite side square.  Returns the new elements.
export function setPinShape(elements, index, depth, square, symmetric) {
    const n = elements.length;
    const mirror = { top: 'bottom', bottom: 'top' };
    const shaped = (e, side) => {
        const result = { ...e };
        delete result.depth;
        delete result.square;
        if ((depth !== null) && (depth > 0)) {
            result.depth = depth;
        }
        if (side) {
            result.square = side;
        }
        return result;
    };
    return elements.map((e, i) => {
        if (i === index) {
            return shaped(e, square);
        }
        if (symmetric && (i === mirrorIndex(n, index))) {
            return shaped(e, square ? mirror[square] : null);
        }
        return { ...e };
    });
}

export function setElementLocked(elements, index, locked, symmetric) {
    const n = elements.length;
    return elements.map((e, i) => {
        if ((i === index) || (symmetric && (i === mirrorIndex(n, index)))) {
            return { ...e, locked };
        }
        return { ...e };
    });
}
