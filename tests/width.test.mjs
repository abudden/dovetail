// Tests for the boards' width (issue 69): the width given is the stock's;
// the joint along the corner, each board's stock and the box's height
// follow from it (dt_joint.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { defaultDesign, normaliseDesign } from '../src/dt_model.js';
import { jointWidth, stockWidths, stockForJoint, boxHeight, stockForHeight } from '../src/dt_joint.js';
import { layoutFor } from '../src/dt_layout.js';
import { drawingFor } from '../src/dt_drawing.js';

const close = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);

function design(change) {
    const d = defaultDesign();
    change(d);
    return normaliseDesign(d);
}

test('a square-edged upright box: the joint, the boards and the box are as wide as the stock', () => {
    const d = defaultDesign();
    close(jointWidth(d), 120);
    close(boxHeight(d), 120);
    assert.deepEqual(stockWidths(d), { tail: 120, pin: 120 });
    // ... at any corner angle
    const hex = design((x) => { x.box.sides = 6; });
    close(jointWidth(hex), 120);
    close(layoutFor(hex).span.width, 120);
});

test('an offset edge makes the other board (and the joint) narrower, not the wider board wider', () => {
    // 120 stock, the tail board 8 mm wider at the top
    const d = design((x) => {
        x.edges.top = { ...x.edges.top, treatment: 'offset', offsetBoard: 'tail', offset: 8 };
    });
    close(jointWidth(d), 112);
    close(layoutFor(d).span.width, 112);
    const stocks = stockWidths(d);
    close(stocks.tail, 120);
    close(stocks.pin, 112);
    // The box is as high as the wider board
    close(boxHeight(d), 120);
    // In the drawing, the tail board's face runs from 8 above the joint to
    // its bottom: 120 in all
    const face = drawingFor(d).shapes.find((s) => ((s.board === 'tail') && (s.surface === 'face') && (s.view === 'faces')));
    const xs = face.points.map(([x]) => x);
    close(Math.max(...xs) - Math.min(...xs), 120);
    // Offsets at both edges, on different boards: the joint is as wide as
    // fits the board that reaches further (the tail board, 8 beyond it),
    // which uses the whole stock; the pin board needs 5 less; the box is
    // from the tail board's top to the pin board's bottom
    const both = design((x) => {
        x.edges.top = { ...x.edges.top, treatment: 'offset', offsetBoard: 'tail', offset: 8 };
        x.edges.bottom = { ...x.edges.bottom, treatment: 'offset', offsetBoard: 'pin', offset: 5 };
    });
    close(jointWidth(both), 112);
    close(stockWidths(both).tail, 120);
    close(stockWidths(both).pin, 117);
    close(boxHeight(both), 125);
    close(stockForHeight(both, 125), 120);
    // ... and with both on the same board, that board is the stock's width
    const same = design((x) => {
        x.edges.top = { ...x.edges.top, treatment: 'offset', offsetBoard: 'tail', offset: 8 };
        x.edges.bottom = { ...x.edges.bottom, treatment: 'offset', offsetBoard: 'tail', offset: 5 };
    });
    close(jointWidth(same), 107);
    close(stockWidths(same).tail, 120);
});

test('splayed boards: the stock is bevelled to the box\'s height (the issue\'s example)', () => {
    // 65 mm stock, 20 mm thick, leaning 15°: each face is 65 - 20 tan 15°
    // = 59.64 between its bevelled edges, and the box 59.64 cos 15° = 57.6
    // high
    const d = design((x) => {
        Object.assign(x.boards, { width: 65, tailThickness: 20, pinThickness: 20, sameThickness: true });
        Object.assign(x.box, { splay: 'both', splayAngle: 15 });
    });
    const radians = (15 * Math.PI) / 180;
    const face = 65 - (20 * Math.tan(radians));
    close(face, 59.64, 0.01);
    close(boxHeight(d), face * Math.cos(radians));
    close(boxHeight(d), 57.6, 0.05);
    close(stockWidths(d).tail, 65);
    close(stockWidths(d).pin, 65);
    // The joint runs along the corner, which leans more than either board:
    // longer than the box is high
    assert.ok(jointWidth(d) > boxHeight(d));
    // The box's height gives the stock back, and the stock for a joint
    // the joint's width
    close(stockForHeight(d, boxHeight(d)), 65);
    close(stockForJoint(d, jointWidth(d)), 65);
    close(stockForHeight(d, 57.6), 65, 0.05);
});

test('boards that differ: the one that needs most uses the whole stock', () => {
    // Only the tail boards splayed: they need more of the stock (their
    // faces are longer than the box is high, and bevelled)
    const d = design((x) => { Object.assign(x.box, { splay: 'tail', splayAngle: 15 }); });
    const stocks = stockWidths(d);
    close(stocks.tail, 120);
    assert.ok(stocks.pin < 120);
    // Different thicknesses, both splayed: the thicker board's bevel is
    // wider
    const thick = design((x) => {
        Object.assign(x.boards, { tailThickness: 20, pinThickness: 12, sameThickness: false });
        Object.assign(x.box, { splay: 'both', splayAngle: 15 });
    });
    close(stockWidths(thick).tail, 120);
    close(stockWidths(thick).pin, 120 - (8 * Math.tan((15 * Math.PI) / 180)));
});
