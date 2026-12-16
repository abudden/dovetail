// Tests of the solids (src/dt_solids.js), with manifold-3d run in Node.js
import { test, before } from 'node:test';
import assert from 'node:assert/strict';

import { loadManifold } from '../src/dt_manifold.js';
import { meshesFor, boardLengths, solidsFor } from '../src/dt_solids.js';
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
    // The tail board is the stock's width (120), 10 mm wider than the
    // joint, including over the corner; the pin board (and the joint) 110
    // (issue 69)
    close(tail.volume, (12 * lengths.tail * 120) - pinVolume(d));
    close(pin.volume, (lengths.pin * 12 * 110) - ((12 * 12 * 110) - pinVolume(d)));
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
    // at the end line and widening 1/8 each side per mm
    const missing = 12 * (((4 + (2 * (6 / 8))) + (4 + (2 * (12 / 8)))) / 2) * 6;
    close(tail.volume, fullTail.volume + missing, 1e-2);
    const blocks = (12 * lengths.tail * 120) + (lengths.pin * 12 * 120) - (12 * 12 * 120);
    close(tail.volume + pin.volume, blocks, 1e-2);
});

test('double dovetails: the inlay lines the sockets, taken from the tails', () => {
    const design = defaultDesign();
    design.double.enabled = true;
    design.double.inlay = 1.5;
    const d = normaliseDesign(design);
    const t = 1.5;
    const { width, tailThickness: tt, pinThickness: tp } = d.boards;
    const lengths = boardLengths(d, false);
    const parts = meshesFor(wasm, d, false);
    assert.deepEqual(parts.map((p) => p.name), ['tail', 'pin', 'inlay']);
    const [tail, pin, inlay] = parts;
    assert.equal(inlay.board, 'inlay');
    assert.equal(inlay.double, true);
    // The pins are unchanged, so the pin board is as before
    const pins = pinVolume(d);
    const joint = tt * tp * width;
    close(pin.volume, (lengths.pin * tp * width) - (joint - pins));
    // The inlay: a strip along each side of each tail (all four tails have
    // pins on both sides), as thick as the inlay across the joint and as
    // long as the tail board is thick, less where it meets the strip
    // across the tails' ends (at the shoulder)
    const tailsArea = (width * tp) - (pins / tt);
    const expected = (4 * 2 * t * tp * (tt - t)) + (tailsArea * t);
    close(inlay.volume, expected, 1e-2);
    // ... which the tail board has lost
    close(tail.volume + inlay.volume, (tt * lengths.tail * width) - pins, 1e-2);
    // A whole box has an inlay at each corner
    const box = normaliseDesign({ ...d, boards: { ...d.boards, tailLength: 200, pinLength: 300 } });
    const whole = meshesFor(wasm, box, true);
    assert.deepEqual(whole.map((p) => p.name), ['tail', 'tail2', 'pin', 'pin2', 'inlay', 'inlay2', 'inlay3', 'inlay4']);
    for (const p of whole.slice(4)) {
        close(p.volume, expected, 1e-2);
    }
    // A lapped (half-blind) joint's inlay goes round the tails' ends too
    // (issue 43): it reaches the lap (at the end line) and is still all
    // taken from the tail board
    const lapped = normaliseDesign({ ...d, joint: { ...d.joint, style: 'lapped' } });
    const lappedParts = meshesFor(wasm, lapped, false);
    assert.deepEqual(lappedParts.map((p) => p.name), ['tail', 'pin', 'inlay']);
    const lappedSolids = solidsFor(wasm, lapped, false);
    const lappedBounds = lappedSolids[2].manifold.boundingBox();
    for (const p of lappedSolids) {
        p.manifold.delete();
    }
    close(lappedBounds.min[1], lapped.joint.lap, 1e-6);
    // ... the end strip runs across the outside face of the tail board too
    close(lappedBounds.min[0], 0, 1e-6);
    const lappedLengths = boardLengths(lapped, false);
    const plainLapped = meshesFor(wasm, normaliseDesign({ ...lapped, double: { ...lapped.double, enabled: false } }), false);
    close(lappedParts[0].volume + lappedParts[2].volume, plainLapped[0].volume, 1e-2);
    assert.equal(lappedLengths.tail, lengths.tail);
    // The secret styles hide the joint, so they have no inlay at all
    for (const style of ['secretLap', 'secretMitre']) {
        const hidden = normaliseDesign({ ...d, joint: { ...d.joint, style } });
        assert.equal(hidden.double.enabled, false);
        assert.deepEqual(meshesFor(wasm, hidden, false).map((p) => p.name), ['tail', 'pin']);
    }
});

// The largest volume shared by any two of the parts, each moved along its
// apart direction by distance
function worstOverlap(parts, distance) {
    const moved = parts.map((p) => p.manifold.translate(p.apart.map((v) => v * distance)));
    let worst = 0;
    for (let i = 0; i < moved.length; i++) {
        for (let j = i + 1; j < moved.length; j++) {
            const common = moved[i].intersect(moved[j]);
            worst = Math.max(worst, common.volume());
            common.delete();
        }
    }
    for (const m of moved) {
        m.delete();
    }
    return worst;
}

test('angled corners: the boards fit and slide apart', () => {
    const boxes = [
        { corner: 'sides', sides: 6 },
        { corner: 'sides', sides: 3 },
        { corner: 'angle', angle: 100, splay: 'pin', splayAngle: 25 },
        { corner: 'sides', sides: 4, splay: 'both', splayAngle: 20 },
    ];
    for (const box of boxes) {
        for (const style of ['through', 'lapped', 'secretMitre']) {
            const d = normaliseDesign({ box, joint: { style }, double: { enabled: (style === 'through') } });
            const parts = solidsFor(wasm, d, false);
            assert.equal(parts.length, (style === 'through') ? 3 : 2);
            for (const p of parts) {
                assert.ok(p.manifold.volume() > 0);
            }
            close(worstOverlap(parts, 0), 0);
            close(worstOverlap(parts, 1), 0);
            close(worstOverlap(parts, 20), 0);
            for (const p of parts) {
                p.manifold.delete();
            }
        }
    }
});

test('an angled corner: the joint is the square one, mapped', () => {
    // Upright boards at 120°: the square joint stretched by 1 / sin 120°
    // across the corner (level), so the pins take that much more of the
    // tail board
    const square = normaliseDesign({});
    const hex = normaliseDesign({ box: { sides: 6 } });
    const stretch = 1 / Math.sin((120 * Math.PI) / 180);
    const pins = pinVolume(square);
    const length = boardLengths(hex, false).tail;
    const [tail] = meshesFor(wasm, hex, false);
    // In plan, the tail board runs from the pin board's outside face (its
    // end, for through dovetails, is flush with it) to where it is cut
    // square, length mm along its outside face: beyond the outside
    // corner, the pin board's face (at 30° to the tail board's end) adds a
    // triangle 12 mm by 12 tan 30°
    const triangle = (12 * (12 * Math.tan(Math.PI / 6))) / 2;
    close(tail.volume, (((12 * length) + triangle) * 120) - (pins * stretch), 1e-2);
});

test('whole angled boxes: every board fits, and the box comes apart', () => {
    for (const box of [{ sides: 6 }, { sides: 8, splay: 'both', splayAngle: 10 }, { sides: 4, splay: 'tail', splayAngle: 15 }]) {
        const d = normaliseDesign({ box, boards: { tailLength: 150, pinLength: 120 } });
        const parts = solidsFor(wasm, d, true);
        assert.equal(parts.length, box.sides);
        assert.equal(parts.filter((p) => (p.board === 'tail')).length, box.sides / 2);
        close(worstOverlap(parts, 0), 0);
        close(worstOverlap(parts, 5), 0);
        // All the tail boards are alike, and so are the pin boards
        const volumes = parts.map((p) => p.manifold.volume());
        parts.forEach((p, i) => {
            const like = parts.findIndex((q) => (q.board === p.board));
            close(volumes[i], volumes[like], 1e-3);
            p.manifold.delete();
        });
    }
    // A box with an odd number of sides can only be shown as a corner
    const odd = solidsFor(wasm, normaliseDesign({ box: { sides: 5 } }), true);
    assert.deepEqual(odd.map((p) => p.name), ['tail', 'pin']);
    for (const p of odd) {
        p.manifold.delete();
    }
});
