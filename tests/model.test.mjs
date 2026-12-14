// Unit tests of the design model and design files (src/dt_model.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    defaultDesign, normaliseDesign, serialiseDesign, parseDesign, cloneDesign, validElements,
    DesignFileError, FORMAT, VERSION,
} from '../src/dt_model.js';

test('the default design is already normal', () => {
    assert.deepEqual(normaliseDesign(defaultDesign()), defaultDesign());
});

test('the defaults: 1:8, and a progression that shows (issue 48)', () => {
    const d = defaultDesign();
    assert.deepEqual(d.joint.angle, { kind: 'ratio', ratio: 8 });
    assert.equal(d.layout.mode, 'equal');
    assert.equal(d.layout.progression, 50);
});

test('missing and invalid values are replaced', () => {
    const d = normaliseDesign({
        boards: { width: 'wide', tailThickness: -3, pinThickness: 1e6, tailLength: 300 },
        joint: { style: 'glued', angle: { kind: 'ratio', ratio: 0 } },
        layout: { mode: 'random', tails: 3.6, pinWidth: 999 },
    });
    const def = defaultDesign();
    assert.equal(d.boards.width, def.boards.width);
    assert.equal(d.boards.tailThickness, 1);        // clamped to the limit
    assert.equal(d.boards.pinThickness, 200);
    assert.equal(d.boards.tailLength, 300);
    assert.equal(d.boards.pinLength, null);
    assert.equal(d.joint.style, 'through');
    assert.deepEqual(d.joint.angle, def.joint.angle);
    assert.equal(d.layout.mode, 'equal');
    assert.equal(d.layout.tails, 4);                // rounded
    assert.equal(d.layout.pinWidth, d.boards.width); // no wider than the board
    assert.deepEqual(normaliseDesign(null), def);
});

test('the lap leaves something of the boards', () => {
    const d = normaliseDesign({ boards: { pinThickness: 10, tailThickness: 6 }, joint: { style: 'lapped', lap: 20 } });
    assert.equal(d.joint.lap, 5.5);
});

test('tails at the edges need at least two tails', () => {
    assert.equal(normaliseDesign({ layout: { edges: 'tails', tails: 1 } }).layout.tails, 2);
});

test('custom layouts keep valid elements only', () => {
    const elements = [
        { kind: 'pin', width: 5 }, { kind: 'tail', width: 110 }, { kind: 'pin', width: 5, locked: true },
    ];
    const d = normaliseDesign({ layout: { mode: 'custom', elements } });
    assert.equal(d.layout.mode, 'custom');
    assert.deepEqual(d.layout.elements, [
        { kind: 'pin', width: 5, locked: false }, { kind: 'tail', width: 110, locked: false }, { kind: 'pin', width: 5, locked: true },
    ]);
    // Not alternating, even count, negative, no tails: rejected, and the mode falls back
    assert.equal(validElements([{ kind: 'pin', width: 5 }, { kind: 'pin', width: 5 }, { kind: 'tail', width: 5 }]), null);
    assert.equal(validElements([{ kind: 'pin', width: 5 }, { kind: 'tail', width: 5 }]), null);
    assert.equal(validElements([{ kind: 'tail', width: -1 }]), null);
    assert.equal(validElements([{ kind: 'pin', width: 5 }]), null);
    assert.equal(normaliseDesign({ layout: { mode: 'custom', elements: 'no' } }).layout.mode, 'equal');
    // Elements are only kept in custom mode
    assert.equal(normaliseDesign({ layout: { mode: 'equal', elements } }).layout.elements, null);
});

test('design files round-trip', () => {
    const d = defaultDesign();
    d.name = 'Tea caddy';
    d.boards.width = 87.5;
    d.joint.angle = { kind: 'degrees', degrees: 10 };
    const text = serialiseDesign(d);
    assert.match(text, /"format": "dovetail-designer"/);
    assert.deepEqual(parseDesign(text), d);
    // Copies are independent
    const copy = cloneDesign(d);
    copy.boards.width = 1;
    assert.equal(d.boards.width, 87.5);
});

test('files that are not designs are refused', () => {
    const refuse = (text, key) => assert.throws(() => parseDesign(text), (e) => ((e instanceof DesignFileError) && (e.key === key)));
    refuse('not json', 'file.error.notDesign');
    refuse('[]', 'file.error.notDesign');
    refuse(JSON.stringify({ format: 'something else', version: 1 }), 'file.error.notDesign');
    refuse(JSON.stringify({ format: FORMAT }), 'file.error.notDesign');
    refuse(JSON.stringify({ format: FORMAT, version: VERSION + 1 }), 'file.error.newer');
});

test('double dovetails: off unless asked for, the inlay kept within limits', () => {
    // Older files have no double settings: no inlay
    const plain = normaliseDesign({ boards: { width: 100 } });
    assert.equal(plain.double.enabled, false);
    assert.equal(plain.double.inlay, 1.5);
    const d = normaliseDesign({ double: { enabled: true, inlay: 2 } });
    assert.equal(d.double.enabled, true);
    assert.equal(d.double.inlay, 2);
    // Only true turns it on
    assert.equal(normaliseDesign({ double: { enabled: 'yes' } }).double.enabled, false);
    // At most a quarter of the tail board's thickness (and the limit)
    assert.equal(normaliseDesign({ boards: { tailThickness: 6, sameThickness: false }, double: { inlay: 4 } }).double.inlay, 1.5);
    assert.equal(normaliseDesign({ boards: { tailThickness: 40, pinThickness: 40 }, double: { inlay: 9 } }).double.inlay, 5);
    assert.equal(normaliseDesign({ double: { inlay: 0 } }).double.inlay, 0.2);
    // Not in the secret styles, which hide the joint (issue 43): the
    // inlay's thickness is kept for when the style changes back
    assert.equal(normaliseDesign({ joint: { style: 'lapped' }, double: { enabled: true } }).double.enabled, true);
    for (const style of ['secretLap', 'secretMitre']) {
        const hidden = normaliseDesign({ joint: { style }, double: { enabled: true, inlay: 2 } });
        assert.equal(hidden.double.enabled, false);
        assert.equal(hidden.double.inlay, 2);
    }
});
