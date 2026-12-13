// Tests of the solids (src/dt_solids.js), with manifold-3d run in Node.js
import { test, before } from 'node:test';
import assert from 'node:assert/strict';

import { loadManifold } from '../src/dt_manifold.js';
import { meshesFor, boardLengths } from '../src/dt_solids.js';
import { defaultDesign, normaliseDesign } from '../src/dt_model.js';
import { layoutFor } from '../src/dt_layout.js';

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
