// Unit tests of the corner's shape for angled boxes (src/dt_corner.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { normaliseDesign } from '../src/dt_model.js';
import {
    cornerAngle, splayAngles, isSquare, cornerGeometry, faceMaps, mapPoint, wholeBox, toWorld,
    reflection, compose, applyLinear, apartDirections, IDENTITY,
} from '../src/dt_corner.js';

const close = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);
const dot = (u, v) => ((u[0] * v[0]) + (u[1] * v[1]) + (u[2] * v[2]));
const closeVector = (u, v) => u.forEach((x, i) => close(x, v[i]));

test('the corner\'s angle: from the number of sides, or as given', () => {
    assert.equal(cornerAngle(normaliseDesign({})), 90);
    assert.equal(cornerAngle(normaliseDesign({ box: { sides: 6 } })), 120);
    assert.equal(cornerAngle(normaliseDesign({ box: { sides: 8 } })), 135);
    assert.equal(cornerAngle(normaliseDesign({ box: { sides: 3 } })), 60);
    assert.equal(cornerAngle(normaliseDesign({ box: { corner: 'angle', angle: 100 } })), 100);
    // Limits
    assert.equal(normaliseDesign({ box: { sides: 40 } }).box.sides, 12);
    assert.equal(normaliseDesign({ box: { corner: 'angle', angle: 10 } }).box.angle, 40);
    assert.equal(normaliseDesign({ box: { splay: 'both', splayAngle: 70 } }).box.splayAngle, 40);
    assert.equal(normaliseDesign({ box: { splay: 'sideways' } }).box.splay, 'none');
    // Splays apply to the boards chosen
    assert.deepEqual(splayAngles(normaliseDesign({ box: { splay: 'tail', splayAngle: 12 } })), { tail: 12, pin: 0 });
    assert.deepEqual(splayAngles(normaliseDesign({ box: { splay: 'both', splayAngle: 12 } })), { tail: 12, pin: 12 });
    assert.equal(isSquare(normaliseDesign({ box: { splayAngle: 12 } })), true);
});

test('a square corner maps to itself', () => {
    const g = cornerGeometry(normaliseDesign({}));
    assert.equal(g.square, true);
    closeVector(g.A, [1, 0, 0]);
    closeVector(g.S, [0, 1, 0]);
    closeVector(g.Z, [0, 0, 1]);
    const maps = faceMaps(g);
    for (const map of [maps.pin, maps.tail, maps.edge]) {
        closeVector(mapPoint(map, [3, -7]), [3, -7]);
    }
});

for (const box of [{ sides: 6 }, { sides: 3 }, { corner: 'angle', angle: 100, splay: 'pin', splayAngle: 25 }, { splay: 'both', splayAngle: 20 }]) {
    test(`an angled corner keeps the thicknesses and widths true (${JSON.stringify(box)})`, () => {
        const g = cornerGeometry(normaliseDesign({ box }));
        assert.equal(g.square, false);
        // a and s are distances from the tail and pin boards' outside faces
        close(dot(g.A, g.tailNormal), 1);
        close(dot(g.S, g.pinNormal), 1);
        close(dot(g.S, g.tailNormal), 0);
        close(dot(g.A, g.pinNormal), 0);
        // z runs along the corner (in both faces), its true length
        close(dot(g.Z, g.Z), 1);
        close(dot(g.Z, g.tailNormal), 0);
        close(dot(g.Z, g.pinNormal), 0);
        assert.ok(g.Z[2] > 0);
        // The boards' level directions are level
        close(g.A[2], 0);
        close(g.S[2], 0);
        // The faces' maps keep the corner where it is, and the distances
        // along each face from the corner true
        const maps = faceMaps(g);
        closeVector(mapPoint(maps.tail, [25, 0]), [25, 0]);
        closeVector(mapPoint(maps.pin, [25, 0]), [25, 0]);
        // A point 10 mm into the tail board's face (s = 10) at z = 0
        // (position = width) is as far from the corner in the drawing as
        // in the world
        const width = 120;
        const world = toWorld(g, [0, 10, 0]);
        const along = dot(world, g.Z);
        const away = Math.sqrt(dot(world, world) - (along * along));
        const drawn = mapPoint(maps.tail, [width, 10]);
        close(drawn[1], away);
        close(width - drawn[0], along);
    });
}

test('the corner\'s angle in plan', () => {
    const g = cornerGeometry(normaliseDesign({ box: { sides: 6 } }));
    // Between the boards' level directions
    close(Math.acos(dot(g.pinAlong, g.tailAlong)) * (180 / Math.PI), 120);
    // Upright boards: the corner is upright
    closeVector(g.Z, [0, 0, 1]);
    // Both boards splayed: the corner leans out
    const hopper = cornerGeometry(normaliseDesign({ box: { splay: 'both', splayAngle: 20 } }));
    assert.ok(hopper.Z[0] < 0);
    assert.ok(hopper.Z[1] < 0);
});

test('which boxes can be shown whole', () => {
    assert.equal(wholeBox(normaliseDesign({})).available, true);
    assert.equal(wholeBox(normaliseDesign({ box: { sides: 6 } })).sides, 6);
    assert.equal(wholeBox(normaliseDesign({ box: { sides: 5 } })).reason, 'box.whole.odd');
    assert.equal(wholeBox(normaliseDesign({ box: { corner: 'angle', angle: 100 } })).reason, 'box.whole.angle');
    assert.equal(wholeBox(normaliseDesign({ box: { corner: 'angle', angle: 90 } })).available, true);
});

test('reflections and turns', () => {
    const r = reflection([0, 1, 0], 50);
    closeVector(compose(r, IDENTITY).t, [0, 100, 0]);
    // Reflecting twice in the same plane changes nothing
    const twice = compose(r, r);
    closeVector(twice.t, [0, 0, 0]);
    closeVector(applyLinear(twice, [1, 2, 3]), [1, 2, 3]);
    // Two perpendicular mirrors make a half turn
    const turn = compose(reflection([1, 0, 0], 0), reflection([0, 1, 0], 0));
    closeVector(applyLinear(turn, [1, 2, 3]), [-1, -2, 3]);
});

test('coming apart: the joint slides along the pin board', () => {
    for (const sides of [4, 6, 8]) {
        const g = cornerGeometry(normaliseDesign({ box: { sides } }));
        const corner = apartDirections(g, false);
        closeVector(corner.tail, g.pinAlong.map((v) => -v));
        const whole = apartDirections(g, true);
        // The tail board relative to the pin board
        const relative = whole.tail.map((v, i) => (v - whole.pin[i]));
        const cross = (relative[0] * g.pinAlong[1]) - (relative[1] * g.pinAlong[0]);
        close(cross, 0);
        assert.ok(dot(relative, g.pinAlong) < 0);
    }
    // A square box: the pin boards stay put
    closeVector(apartDirections(cornerGeometry(normaliseDesign({})), true).pin, [0, 0, 0]);
});
