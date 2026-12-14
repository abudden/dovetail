// Tests of the solids (src/dt_solids.js), with manifold-3d run in Node.js
import { test, before } from 'node:test';
import assert from 'node:assert/strict';

import { loadManifold } from '../src/dt_manifold.js';
import { meshesFor, boardLengths } from '../src/dt_solids.js';
import { defaultDesign, normaliseDesign } from '../src/dt_model.js';
import { layoutFor, toCustom, setPinShape } from '../src/dt_layout.js';

let wasm;
before(async () => {
    wasm = await loadManifold();
});

function close(a, b, tolerance = 1e-3) {
    assert.ok(Math.abs(a - b) <= tolerance, `${a} is not ${b}`);
}

// The joint's volume taken by the pins: each pin's cross-section (a
// trapezoid, or with one side square at an edge) times the tail thickness
function pinVolume(design) {
    const layout = layoutFor(design);
    const n = layout.elements.length;
    let area = 0;
    layout.elements.forEach((e, i) => {
        if (e.kind === 'pin') {
            const sides = ((i === 0) ? 0 : 1) + ((i === (n - 1)) ? 0 : 1);
            area += (e.width + ((sides * layout.taper) / 2)) * layout.depth;
        }
    });
    return area * design.boards.tailThickness;
}

test('a corner: the boards fill the blocks, sharing the joint between them', () => {
    const design = defaultDesign();
    const { width, tailThickness, pinThickness } = design.boards;
    const lengths = boardLengths(design, false);
    const parts = meshesFor(wasm, design, false);
    assert.deepEqual(parts.map((p) => p.name), ['tail', 'pin']);
    const [tail, pin] = parts;
    const joint = tailThickness * pinThickness * width;
    const pins = pinVolume(design);
    close(tail.volume, (tailThickness * lengths.tail * width) - pins);
    close(pin.volume, (lengths.pin * pinThickness * width) - (joint - pins));
    assert.ok(tail.mesh.indices.length > 0);
    assert.equal(tail.mesh.indices.length % 3, 0);
});

test('tails at the edges, and boards of different thicknesses', () => {
    const design = defaultDesign();
    design.layout.edges = 'tails';
    design.boards.sameThickness = false;
    design.boards.tailThickness = 10;
    design.boards.pinThickness = 16;
    const d = normaliseDesign(design);
    const lengths = boardLengths(d, false);
    const [tail, pin] = meshesFor(wasm, d, false);
    const pins = pinVolume(d);
    close(tail.volume, (10 * lengths.tail * 120) - pins);
    close(pin.volume, (lengths.pin * 16 * 120) - ((10 * 16 * 120) - pins));
});

test('a whole box: four boards with joints at both ends', () => {
    const design = defaultDesign();
    design.boards.tailLength = 200;
    design.boards.pinLength = 300;
    const d = normaliseDesign(design);
    const parts = meshesFor(wasm, d, true);
    assert.deepEqual(parts.map((p) => p.name), ['tail', 'tail2', 'pin', 'pin2']);
    const pins = pinVolume(d);
    const joint = 12 * 12 * 120;
    close(parts[0].volume, (12 * 200 * 120) - (2 * pins));
    close(parts[1].volume, parts[0].volume);
    close(parts[2].volume, (300 * 12 * 120) - (2 * (joint - pins)));
    close(parts[3].volume, parts[2].volume);
    // The box's outside: x from 0 to 300, y from 0 to 200
    let maxX = 0;
    let maxY = 0;
    for (const p of parts) {
        for (let i = 0; i < p.mesh.positions.length; i += 3) {
            maxX = Math.max(maxX, p.mesh.positions[i]);
            maxY = Math.max(maxY, p.mesh.positions[i + 1]);
        }
    }
    close(maxX, 300);
    close(maxY, 200);
});

// The volumes of the two boards' parts of the joint block add up to the
// block, whatever the style, and the boards don't overlap
for (const style of ['through', 'lapped', 'secretLap', 'secretMitre']) {
    test(`${style}: the boards share the joint block exactly`, () => {
        const design = defaultDesign();
        design.joint.style = style;
        design.joint.lap = 3;
        const d = normaliseDesign(design);
        const lengths = boardLengths(d, false);
        const [tail, pin] = meshesFor(wasm, d, false);
        const blocks = (12 * lengths.tail * 120) + (lengths.pin * 12 * 120) - (12 * 12 * 120);
        close(tail.volume + pin.volume, blocks, 1e-2);
    });
}

test('lapped: the pin board keeps its lap, and the tails are shorter', () => {
    const design = defaultDesign();
    design.joint.style = 'lapped';
    design.joint.lap = 4;
    const d = normaliseDesign(design);
    const lengths = boardLengths(d, false);
    const [tail] = meshesFor(wasm, d, false);
    // The tail board starts at the lap: its block is 4 mm shorter, less the pins (8 mm deep)
    close(tail.volume, (12 * (lengths.tail - 4) * 120) - pinVolume(d));
    // Nothing of the tail board is on the pin board's outside face (y = 0)
    let minY = Infinity;
    for (let i = 1; i < tail.mesh.positions.length; i += 3) {
        minY = Math.min(minY, tail.mesh.positions[i]);
    }
    close(minY, 4);
});

test('secret mitre: neither board shows the other on its outside face', () => {
    const design = defaultDesign();
    design.joint.style = 'secretMitre';
    const d = normaliseDesign(design);
    const [tail, pin] = meshesFor(wasm, d, false);
    // Every point of the tail board on the plane y = 0 is at x = 0 (the
    // mitre's edge), and the pin board on x = 0 only at y = 0
    for (let i = 0; i < tail.mesh.positions.length; i += 3) {
        if (Math.abs(tail.mesh.positions[i + 1]) < 1e-6) {
            close(tail.mesh.positions[i], 0, 1e-6);
        }
    }
    for (let i = 0; i < pin.mesh.positions.length; i += 3) {
        if (Math.abs(pin.mesh.positions[i]) < 1e-6) {
            close(pin.mesh.positions[i + 1], 0, 1e-6);
        }
    }
});

test('mitred edges: the boards still fill the joint block', () => {
    for (const style of ['through', 'lapped', 'secretMitre']) {
        const design = defaultDesign();
        design.joint.style = style;
        design.edges.top.treatment = 'mitre';
        design.edges.top.mitreWidth = 8;
        design.edges.bottom.treatment = 'mitre';
        const d = normaliseDesign(design);
        const lengths = boardLengths(d, false);
        const [tail, pin] = meshesFor(wasm, d, false);
        const blocks = (12 * lengths.tail * 120) + (lengths.pin * 12 * 120) - (12 * 12 * 120);
        close(tail.volume + pin.volume, blocks, 1e-2);
    }
});

test('offset edges: the wider board runs to the corner', () => {
    const design = defaultDesign();
    design.edges.top.treatment = 'offset';
    design.edges.top.offsetBoard = 'tail';
    design.edges.top.offset = 10;
    const d = normaliseDesign(design);
    const lengths = boardLengths(d, false);
    const [tail, pin] = meshesFor(wasm, d, false);
    // The tail board is 10 mm wider, including over the corner
    close(tail.volume, (12 * lengths.tail * 130) - pinVolume(d));
    close(pin.volume, (lengths.pin * 12 * 120) - ((12 * 12 * 120) - pinVolume(d)));
});

test('a lid: the kerf is taken out of both boards', () => {
    const design = defaultDesign();
    design.lid.enabled = true;
    design.lid.kerf = 2;
    const d = normaliseDesign(design);
    const lengths = boardLengths(d, false);
    const [tail, pin] = meshesFor(wasm, d, false);
    const blocks = (12 * lengths.tail * 120) + (lengths.pin * 12 * 120) - (12 * 12 * 120);
    // Less a 2 mm slice of the two boards (which overlap the joint block)
    close(tail.volume + pin.volume, blocks - (2 * ((12 * lengths.tail) + (lengths.pin * 12) - (12 * 12))), 1e-2);
});

test('houndstooth: a short pin leaves more of the tail board', () => {
    const base = normaliseDesign(defaultDesign());
    const lengths = boardLengths(base, false);
    const [fullTail] = meshesFor(wasm, base, false);
    const d = toCustom(base);
    // The middle pin (element 4): 6 mm deep instead of 12
    d.layout.elements = setPinShape(d.layout.elements, 4, 6, null, false);
    const shaped = normaliseDesign(d);
    const [tail, pin] = meshesFor(wasm, shaped, false);
    // The part of the pin no longer there: from 6 to 12 mm deep, 4 mm wide
    // at the end line and widening 1/7 each side per mm
    const missing = 12 * (((4 + (2 * (6 / 7))) + (4 + (2 * (12 / 7)))) / 2) * 6;
    close(tail.volume, fullTail.volume + missing, 1e-2);
    const blocks = (12 * lengths.tail * 120) + (lengths.pin * 12 * 120) - (12 * 12 * 120);
    close(tail.volume + pin.volume, blocks, 1e-2);
});
