// Unit tests of the layout engine (src/dt_layout.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { defaultDesign, normaliseDesign } from '../src/dt_model.js';
import { jointWidth } from '../src/dt_joint.js';
import {
    roundLayout,
    layoutFor, generateElements, fitElements, jointDepth, jointTaper, pinWidthForChisel,
    toCustom, moveBoundary, setElementWidth, setElementLocked, mirrorIndex,
    pinOutline, setPinShape,
} from '../src/dt_layout.js';

const close = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);

// A design with some settings changed
function design(changes = {}) {
    const d = defaultDesign();
    for (const [section, values] of Object.entries(changes)) {
        Object.assign(d[section], values);
    }
    return normaliseDesign(d);
}

const widths = (elements) => elements.map((e) => e.width);
const kinds = (elements) => elements.map((e) => e.kind[0]).join('');
const sum = (elements) => elements.reduce((a, e) => (a + e.width), 0);

// A list of widths is the same read from either end
function assertSymmetric(elements) {
    const w = widths(elements);
    w.forEach((x, i) => close(x, w[w.length - 1 - i]));
}

test('equal spacing with pins at the edges', () => {
    const l = layoutFor(design());
    assert.equal(kinds(l.elements), 'ptptptptp');
    assert.deepEqual(widths(l.elements), [4, 25, 4, 25, 4, 25, 4, 25, 4]);
    close(l.elements[8].end, 120);
    assert.equal(l.elements[0].edge, 'top');
    assert.equal(l.elements[8].edge, 'bottom');
    assert.equal(l.elements[4].edge, null);
    assert.deepEqual(l.boundaries, [4, 29, 33, 58, 62, 87, 91, 116]);
    assert.deepEqual(l.warnings, []);
});

test('equal spacing with tails at the edges', () => {
    const l = layoutFor(design({ layout: { edges: 'tails', tails: 3, pinWidth: 6 } }));
    assert.equal(kinds(l.elements), 'tptpt');
    assert.deepEqual(widths(l.elements), [36, 6, 36, 6, 36]);
});

test('different ends', () => {
    let l = layoutFor(design({ layout: { mode: 'ends', edgeWidth: 10 } }));
    assert.deepEqual(widths(l.elements), [10, 22, 4, 22, 4, 22, 4, 22, 10]);
    // Tails at the edges: the edge tails are edgeWidth and the inner tails share the rest
    l = layoutFor(design({ layout: { mode: 'ends', edges: 'tails', tails: 4, pinWidth: 4, edgeWidth: 12 } }));
    assert.deepEqual(widths(l.elements), [12, 4, 42, 4, 42, 4, 12]);
    close(sum(l.elements), 120);
});

test('progression grows or shrinks towards the centre', () => {
    const d = design({ layout: { mode: 'progression', tails: 5, edgeWidth: 4, progression: 50 } });
    const l = layoutFor(d);
    const tails = l.elements.filter((e) => (e.kind === 'tail')).map((e) => e.width);
    close(tails[1] / tails[0], 1.5);
    close(tails[2] / tails[1], 1.5);
    close(sum(l.elements), 120);
    assertSymmetric(l.elements);
    // Negative: smaller in the middle
    const shrink = layoutFor(design({ layout: { mode: 'progression', tails: 5, progression: -20 } }));
    const t2 = shrink.elements.filter((e) => (e.kind === 'tail')).map((e) => e.width);
    assert.ok(t2[2] < t2[1] && t2[1] < t2[0]);
});

test('every layout fills the board and is symmetrical', () => {
    for (const mode of ['equal', 'ends', 'progression']) {
        for (const edges of ['pins', 'tails']) {
            for (const tails of [1, 2, 3, 6, 9]) {
                const d = design({ layout: { mode, edges, tails, progression: 30, edgeWidth: 7 } });
                const elements = generateElements(d);
                close(sum(elements), 120);
                assertSymmetric(elements);
                assert.equal(elements.length % 2, 1);
            }
        }
    }
});

test('depth and taper depend on the style and angle', () => {
    close(jointDepth(design()), 12);
    close(jointTaper(design()), 12 / 8);
    const lapped = design({ joint: { style: 'lapped', lap: 4 } });
    close(jointDepth(lapped), 8);
    close(jointTaper(lapped), 8 / 8);
});

test('pins are fitted to the chisel', () => {
    // 12 mm deep at 1:8: each side moves 12/8 = 1.5 mm.  A 6.5 mm chisel
    // needs 6.5 - 3 = 3.5 mm on the end line
    const d = design({ layout: { chisel: 6.5 } });
    close(pinWidthForChisel(d), 3.5);
    // A 2 mm chisel fits pins that come to a point
    close(pinWidthForChisel(design()), 0);
    // The fitted pins no longer cause a warning
    const fitted = design({ layout: { chisel: 6.5, pinWidth: pinWidthForChisel(d) } });
    assert.deepEqual(layoutFor(fitted).warnings, []);
    close(layoutFor(fitted).narrowestPin.atBase, 3.5 + (24 / 8));
    // ... and a part millimetre is rounded up to the next tenth: a 6.37 mm
    // chisel needs 3.37, so 3.4
    close(pinWidthForChisel(design({ layout: { chisel: 6.37 } })), 3.4);
});

test('problems are reported', () => {
    // Pins too narrow at their widest for the chisel
    const narrow = layoutFor(design({ layout: { chisel: 10 } }));
    assert.equal(narrow.warnings[0].key, 'layout.warning.chisel');
    close(narrow.warnings[0].params.width, 4 + (24 / 8));
    // Pins so wide that the tails come to nothing
    const crowded = layoutFor(design({ layout: { tails: 10, pinWidth: 10 } }));
    assert.ok(crowded.warnings.some((w) => (w.key === 'layout.warning.noRoom')));
});

test('custom layouts start from the current one and fit the board', () => {
    const d = toCustom(design());
    assert.equal(d.layout.mode, 'custom');
    assert.deepEqual(widths(d.layout.elements), [4, 25, 4, 25, 4, 25, 4, 25, 4]);
    // A wider board: the extra goes to the unlocked tails, in proportion
    let elements = setElementLocked(d.layout.elements, 1, true, false);
    elements = fitElements(elements, 150);
    close(sum(elements), 150);
    assert.equal(elements[1].width, 25);
    close(elements[3].width, 35);
    // Through layoutFor too
    const wider = { ...d, boards: { ...d.boards, width: 130 } };
    close(layoutFor(wider).elements[8].end, 130);
});

test('moving a boundary resizes its neighbours (and the mirror image)', () => {
    const elements = toCustom(design()).layout.elements;
    // Boundary 0 (between the top pin and the first tail) from 4 to 6
    let moved = moveBoundary(elements, 0, 6, false);
    assert.deepEqual(widths(moved), [6, 23, 4, 25, 4, 25, 4, 25, 4]);
    moved = moveBoundary(elements, 0, 6, true);
    close(sum(moved), 120);
    assertSymmetric(moved);
    close(moved[8].width, 6);
    close(moved[7].width, 23);
    // It can't go past its neighbour's other side
    moved = moveBoundary(elements, 0, 50, false);
    assert.deepEqual(widths(moved), [29, 0, 4, 25, 4, 25, 4, 25, 4]);
    // Next to the centre element, symmetric: the centre can't go below zero
    const three = [{ kind: 'pin', width: 10, locked: false }, { kind: 'tail', width: 100, locked: false }, { kind: 'pin', width: 10, locked: false }];
    moved = moveBoundary(three, 0, 100, true);
    assert.deepEqual(widths(moved), [60, 0, 60]);
    // Locked elements don't move
    const locked = setElementLocked(elements, 1, true, false);
    assert.deepEqual(widths(moveBoundary(locked, 0, 6, false)), widths(elements));
    assert.equal(mirrorIndex(9, 1), 7);
});

test('setting a width takes the difference from the other tails', () => {
    const elements = toCustom(design()).layout.elements;
    // The centre pin to 10: the four tails each lose 1.5
    let changed = setElementWidth(elements, 4, 10, true);
    assert.deepEqual(widths(changed), [4, 23.5, 4, 23.5, 10, 23.5, 4, 23.5, 4]);
    // A tail (and its mirror) to 30: the other two tails lose 5 each
    changed = setElementWidth(elements, 1, 30, true);
    assert.deepEqual(widths(changed), [4, 30, 4, 20, 4, 20, 4, 30, 4]);
    // Not symmetric: just the one tail
    changed = setElementWidth(elements, 1, 31, false);
    assert.deepEqual(widths(changed), [4, 31, 4, 23, 4, 23, 4, 23, 4]);
    // Locked tails don't give up width: with every other tail locked, the
    // difference comes from the pins
    const locked = setElementLocked(elements, 3, true, true);
    changed = setElementWidth(locked, 1, 30, true);
    assert.deepEqual(widths(changed), [2, 30, 2, 25, 2, 25, 2, 30, 2]);
    // Only as far as there is room: the pins can give up 20 mm in all
    changed = setElementWidth(locked, 1, 60, true);
    assert.deepEqual(widths(changed), [0, 35, 0, 25, 0, 25, 0, 35, 0]);
});

// ---- Edges and lids ----

test('mitred edges: the pins and tails are laid out between the mitres', () => {
    const d = defaultDesign();
    d.edges.top.treatment = 'mitre';
    d.edges.top.mitreWidth = 6;
    d.edges.bottom.treatment = 'mitre';
    d.edges.bottom.mitreWidth = 10;
    const layout = layoutFor(normaliseDesign(d));
    assert.deepEqual(layout.span, { start: 6, end: 110, width: 104 });
    assert.equal(layout.elements[0].start, 6);
    assert.ok(Math.abs(layout.elements[layout.elements.length - 1].end - 110) < 1e-9);
    // Offset edges: the joint is narrower than the stock (the boards'
    // width) by the offsets (issue 69): here the tail board reaches 8 mm
    // beyond the joint at each edge
    d.edges.top.treatment = 'offset';
    d.edges.bottom.treatment = 'offset';
    assert.equal(layoutFor(normaliseDesign(d)).span.width, 104);
});

test('a lid laid out with the whole box: the cut pin is wider by the kerf', () => {
    const d = defaultDesign();
    d.lid.enabled = true;
    d.lid.kerf = 2;
    d.lid.pin = 1;
    const layout = layoutFor(normaliseDesign(d));
    const widths = layout.elements.map((e) => e.width);
    // Four tails: the first inner pin (index 2) is 4 + 2; the tails are all equal
    assert.equal(widths[2], 6);
    const tails = widths.filter((w, i) => ((i % 2) === 1));
    assert.ok(tails.every((w) => (Math.abs(w - tails[0]) < 1e-9)));
    assert.ok(Math.abs(tails[0] - ((120 - (4 * 4) - 6) / 4)) < 1e-9);
    assert.equal(layout.cut.index, 2);
    assert.ok(Math.abs(layout.cut.centre - (layout.elements[2].start + 3)) < 1e-9);
    // A pin that doesn't exist: a warning, and no cut
    d.lid.pin = 9;
    const none = layoutFor(normaliseDesign(d));
    assert.equal(none.cut, null);
    assert.ok(none.warnings.some((w) => (w.key === 'layout.warning.noCutPin')));
});

test('a lid and body laid out on their own', () => {
    const d = defaultDesign();
    d.layout.mode = 'ends';
    d.layout.edgeWidth = 6;
    d.lid.enabled = true;
    d.lid.balance = 'parts';
    d.lid.height = 40;
    d.lid.tails = 1;
    d.lid.kerf = 2;
    const layout = layoutFor(normaliseDesign(d));
    const widths = layout.elements.map((e) => e.width);
    // Lid: 6 + tail + (6 + 2 + 6) + three tails of the body + 6
    assert.equal(widths.length, 9);
    assert.equal(widths[2], 14);
    assert.ok(Math.abs(widths[1] - (39 - 12)) < 1e-9);
    // The cut is at the lid's height
    assert.ok(Math.abs(layout.cut.centre - 40) < 1e-9);
});

test('with tails at the edges, the lid is sawn through a tail (issue 19)', () => {
    const d = defaultDesign();
    d.layout.edges = 'tails';
    d.layout.tails = 5;
    d.lid.enabled = true;
    d.lid.kerf = 2;
    d.lid.pin = 1;
    const layout = layoutFor(normaliseDesign(d));
    // tail, pin, TAIL (the cut), pin, tail, pin, tail, pin, tail
    assert.equal(layout.cut.index, 2);
    assert.equal(layout.elements[2].kind, 'tail');
    // The cut tail is wider by the kerf than the others
    const widths = layout.elements.map((e) => e.width);
    assert.ok(Math.abs(widths[2] - (widths[4] + 2)) < 1e-9);
    assert.ok(Math.abs(layout.cut.centre - (layout.elements[2].start + (widths[2] / 2))) < 1e-9);
    assert.equal(layout.warnings.length, 0);
    // No such tail: the tail-worded warning
    d.lid.pin = 4;
    const none = layoutFor(normaliseDesign(d));
    assert.equal(none.cut, null);
    assert.ok(none.warnings.some((w) => (w.key === 'layout.warning.noCutTail')));
});

test('with tails at the edges, a lid and body laid out on their own share the cut tail', () => {
    const d = defaultDesign();
    d.layout.edges = 'tails';
    d.layout.mode = 'ends';
    d.layout.edgeWidth = 10;
    d.layout.tails = 4;
    d.lid.enabled = true;
    d.lid.balance = 'parts';
    d.lid.height = 40;
    d.lid.tails = 1;
    d.lid.kerf = 2;
    const n = normaliseDesign(d);
    // Tails at the edges are kept (they were once forced to half pins)
    assert.equal(n.layout.edges, 'tails');
    const layout = layoutFor(n);
    const kinds = layout.elements.map((e) => e.kind[0]).join('');
    // Lid: tail, pin, half the cut tail; body: the other half, pin, tail, pin, tail
    assert.equal(kinds, 'tptptpt');
    assert.equal(layout.cut.index, 2);
    // The cut tail: the lid's half (its two tails share 39 less a pin),
    // the kerf, and the body's edge-width half
    assert.ok(Math.abs(layout.elements[2].width - (17.5 + 2 + 10)) < 1e-9);
    assert.ok(Math.abs(layout.cut.centre - 40) < 1e-9);
    // Four tails in all
    assert.equal(layout.elements.filter((e) => (e.kind === 'tail')).length, 4);
});

test('with tails at the edges, the lid needs a tail besides the cut one in each part', () => {
    const n = normaliseDesign({ layout: { edges: 'tails', tails: 2 }, lid: { enabled: true, balance: 'parts', tails: 5 } });
    assert.equal(n.layout.tails, 3);
    assert.equal(n.lid.tails, 1);
    const pins = normaliseDesign({ layout: { edges: 'pins', tails: 1 }, lid: { enabled: true, balance: 'parts', tails: 5 } });
    assert.equal(pins.layout.tails, 2);
    assert.equal(pins.lid.tails, 1);
});

// ---- Houndstooth: pins with their own depth and square sides ----

test('pin outlines: depth and square sides', () => {
    const d = toCustom(normaliseDesign(defaultDesign()));
    // The second inner pin (element 4) half as deep, square at the top
    d.layout.elements = setPinShape(d.layout.elements, 4, 6, 'top', true);
    const layout = layoutFor(normaliseDesign(d));
    const o = pinOutline(layout.elements[4], layout);
    assert.equal(o.depth, 6);
    assert.equal(o.baseStart, o.start);
    assert.ok(Math.abs((o.baseEnd - o.end) - (6 / 8)) < 1e-9);
    // Symmetrical: its mirror image (element 4 of 9 is the centre, so try 2)
    const e = setPinShape(d.layout.elements, 2, 5, 'top', true);
    assert.equal(e[2].depth, 5);
    assert.equal(e[6].depth, 5);
    assert.equal(e[2].square, 'top');
    assert.equal(e[6].square, 'bottom');
    // Back to a full pin
    const full = setPinShape(e, 2, null, null, true);
    assert.equal(full[2].depth, undefined);
    assert.equal(full[6].square, undefined);
    // Kept through a file
    const read = normaliseDesign(JSON.parse(JSON.stringify({ ...d, layout: { ...d.layout, elements: e } })));
    assert.equal(read.layout.elements[6].square, 'bottom');
});

test('double dovetails: a warning if the inlay leaves nothing of a tail', () => {
    // Narrow tails at their narrowest (at the bottom of the joint), but
    // not so narrow that they come to nothing without the inlay
    const base = { boards: { width: 60 }, layout: { tails: 6, pinWidth: 2 } };
    const without = layoutFor(design(base));
    assert.ok(!without.warnings.some((w) => (w.key === 'layout.warning.noRoom')));
    const narrowest = Math.min(...without.elements.filter((e) => (e.kind === 'tail')).map((e) => e.width)) - (2 * without.taper);
    assert.ok(narrowest > 0);
    // An inlay thicker than half of that is a problem...
    const inlay = Math.min(3, (narrowest / 2) + 0.1);
    const lined = layoutFor(design({ ...base, double: { enabled: true, inlay } }));
    assert.ok((2 * inlay) >= narrowest);
    assert.ok(lined.warnings.some((w) => (w.key === 'layout.warning.inlay')));
    // ... and a thin one isn't
    const thin = layoutFor(design({ ...base, double: { enabled: true, inlay: 0.2 } }));
    assert.ok(!thin.warnings.some((w) => (w.key === 'layout.warning.inlay')));
});

// ---- Rounding to the rule's marks (issue 21) ----

const onMarks = (positions, step) => positions.every((p) => (Math.abs((p / step) - Math.round(p / step)) < 1e-6));

test('rounding moves every boundary to the nearest whole or half millimetre', () => {
    const d = design({ boards: { width: 101.3 }, layout: { tails: 5 } });
    const before = layoutFor(d);
    for (const step of [1, 0.5]) {
        const result = roundLayout(d, step);
        const after = layoutFor(normaliseDesign(result.design));
        // Really changed: a custom layout with the boundaries on the marks
        assert.equal(result.design.layout.mode, 'custom');
        assert.ok(onMarks(after.boundaries, step));
        assert.ok(!onMarks(before.boundaries, step));
        // Each the nearest mark, so none moves more than half a step
        after.boundaries.forEach((b, i) => assert.ok(Math.abs(b - before.boundaries[i]) <= ((step / 2) + 1e-9)));
        assert.ok(result.moved > 0);
        assert.ok(result.moved <= (step / 2));
        // The same pins and tails, filling the same width
        assert.equal(after.elements.length, before.elements.length);
        assert.ok(Math.abs(sum(after.elements) - 101.3) < 1e-6);
        // Rounding again changes nothing
        assert.equal(roundLayout(normaliseDesign(result.design), step).moved, 0);
    }
});

test('rounding at an offset reference edge measures from the tail board\'s own edge (issue 58)', () => {
    // The tail board 3.3 wider at the top: its marks are 3.3 more than the
    // joint's positions, so it is those that land on the rule's marks
    const offset = { treatment: 'offset', offsetBoard: 'tail', offset: 3.3, mitreWidth: 6 };
    const d = normaliseDesign({ ...design({ layout: { tails: 5 } }), edges: { top: offset, bottom: defaultDesign().edges.bottom } });
    const result = roundLayout(d, 1);
    const after = layoutFor(normaliseDesign(result.design));
    assert.ok(onMarks(after.boundaries.map((b) => (b + 3.3)), 1));
    assert.ok(!onMarks(after.boundaries, 1));
    // Measured from the bottom, which isn't offset: as before
    const bottom = normaliseDesign({ ...d, export: { ...d.export, from: 'bottom' } });
    const fromBottom = layoutFor(normaliseDesign(roundLayout(bottom, 1).design));
    // (From the joint's bottom edge: the joint is narrower than the stock
    // by the offset, issue 69)
    assert.ok(onMarks(fromBottom.boundaries.map((b) => (jointWidth(d) - b)), 1));
});

test('rounding measures from the edge the marking out starts from', () => {
    const d = design({ boards: { width: 101.3 }, layout: { tails: 5 }, export: { from: 'bottom' } });
    const after = layoutFor(normaliseDesign(roundLayout(d, 1).design));
    assert.ok(onMarks(after.boundaries.map((b) => (101.3 - b)), 1));
    assert.ok(!onMarks(after.boundaries, 1));
});

test('rounding keeps the mitres, pin shapes and locks, and refuses to lose a pin', () => {
    // A mitred top edge: the layout starts at the mitre's end, which stays put
    const mitred = design({ edges: { top: { treatment: 'mitre', mitreWidth: 6.3 } } });
    const span = layoutFor(mitred).span;
    const rounded = layoutFor(normaliseDesign(roundLayout(mitred, 1).design));
    assert.equal(rounded.span.start, span.start);
    assert.ok(onMarks(rounded.boundaries.filter((b) => (b > span.start)), 1));
    // A pin's own depth and lock are kept
    const custom = design({ layout: { mode: 'custom', elements: [
        { kind: 'pin', width: 4.3 }, { kind: 'tail', width: 25.4 }, { kind: 'pin', width: 4.6, depth: 5, locked: true },
        { kind: 'tail', width: 25.4 }, { kind: 'pin', width: 4.3 },
    ] }, boards: { width: 64 } });
    const kept = roundLayout(custom, 1).design.layout.elements[2];
    assert.equal(kept.depth, 5);
    assert.equal(kept.locked, true);
    // Pins too fine for the marks would vanish: no rounding
    const fine = design({ layout: { mode: 'custom', elements: [
        { kind: 'pin', width: 2.6 }, { kind: 'tail', width: 0.3 }, { kind: 'pin', width: 2.4 },
    ] }, boards: { width: 5.3 } });
    assert.equal(roundLayout(fine, 1), null);
});
