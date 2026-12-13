// dt_solids.js
//
// The boards as solids, for the 3D view (and later the STEP export).  Each
// board is a block with the other board's part of the joint cut out of it,
// using manifold-3d (dt_manifold.js), which does the boolean operations
// robustly.  No browser dependencies: the tests run it in Node.js.
//
// Coordinates (millimetres), for the corner at the origin:
//   z   across the width of the joint: the top edge is at z = width and a
//       position p along the end line (measured from the top edge, as in
//       the layout) is at z = width - p.
//   The pin board lies along x: x from 0 to its length, y from 0 (its
//       outside face) to its thickness.
//   The tail board lies along y: y from 0 to its length, x from 0 (its
//       outside face) to its thickness.
// So the joint occupies x in [0, tail thickness], y in [0, pin thickness]
// (the "joint block"), which dt_joint.js shares between the boards.
// The tails' end grain shows on the pin board's outside face (y = 0) and
// the pins' end grain on the tail board's outside face (x = 0), as in the
// 2D view.  Through the joint, a pin's sides slope: it is narrowest on the
// end line (y = 0 for through dovetails, y = lap otherwise) and widens by
// the taper on each sloping side to the bottom of the joint (y = the pin
// board's thickness).  Pins and tails are prisms along x, which is the way
// the tail board slides off.
//
// Each board is made by cutting the other board's part of the joint block
// out of a block: the tail board's part is worked out first (tailPart),
// and the pin board's part is the rest of the joint block.
//
// For a whole box, the corner is mirrored: the box is (pin board length)
// along x by (tail board length) along y, with a pin board at each end of
// the tail boards and the other way round.

import { layoutFor } from './dt_layout.js';
import { visibleLength } from './dt_drawing.js';
import { jointShape, mitredStrips, boardOverhangs } from './dt_joint.js';

// Length of each board in a whole box when it isn't given: a box about as
// long as it is wide, and a bit longer
const DEFAULT_BOX_LENGTH = 2;

// A convex solid: the hull of some points
function hull(wasm, points) {
    return wasm.Manifold.hull(points);
}

// The (y, z) cross-sections of the pins (or tails) in the joint: for each,
// [[zAtOutside0, zAtOutside1], [zAtDepth0, zAtDepth1]] (z values), the
// first pair at y = 0 and the second at y = depth.
function sections(design, layout, kind) {
    const width = design.boards.width;
    const { taper } = layout;
    const n = layout.elements.length;
    const z = (p) => (width - p);
    const result = [];
    layout.elements.forEach((e, i) => {
        if ((e.kind !== kind) || (e.width <= 1e-9)) {
            return;
        }
        // Positions at the bottom of the joint (y = depth).  A side on the
        // top or bottom edge of the boards stays where it is.
        let base0;
        let base1;
        if (kind === 'pin') {
            // Pins widen with depth
            base0 = (i === 0) ? e.start : (e.start - taper);
            base1 = (i === (n - 1)) ? e.end : (e.end + taper);
        }
        else {
            // Tails narrow with depth (they are wider at their ends)
            base0 = (i === 0) ? e.start : (e.start + taper);
            base1 = (i === (n - 1)) ? e.end : (e.end - taper);
            if (base0 > base1) {
                // No room: the tail comes to a point
                base0 = (base0 + base1) / 2;
                base1 = base0;
            }
        }
        result.push({ index: i, outside: [z(e.start), z(e.end)], base: [z(base0), z(base1)] });
    });
    return result;
}

// Prisms (along x, from x0 to x1) with the given cross-sections, the
// joint being from y = y0 (the end line) to y = y1
function prisms(wasm, list, y0, y1, x0, x1) {
    return list.map((s) => {
        const points = [];
        for (const x of [x0, x1]) {
            points.push([x, y0, s.outside[0]], [x, y0, s.outside[1]], [x, y1, s.base[0]], [x, y1, s.base[1]]);
        }
        return hull(wasm, points);
    });
}

// The union of a list of solids (which are freed); null if the list is empty
function unionAll(wasm, list) {
    if (list.length === 0) {
        return null;
    }
    const result = wasm.Manifold.union(list);
    for (const m of list) {
        m.delete();
    }
    return result;
}

// Applies an operation (e.g. a.subtract(b)) and frees both operands
function consume(a, b, operation) {
    const result = a[operation](b);
    a.delete();
    b.delete();
    return result;
}

// A box from (x0, y0, z0) to (x1, y1, z1)
function box(wasm, x0, y0, z0, x1, y1, z1) {
    return wasm.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
}

// The tail board's part of the joint block (dt_joint.js describes the styles)
export function tailPart(wasm, design, layout) {
    const { width, tailThickness: tt, pinThickness: tp } = design.boards;
    const { endLine, tailLap, mitre } = jointShape(design);
    const big = 1;  // how far cutting shapes reach beyond the block (mm)
    // The tails, from the end line to the bottom of the joint, right
    // through the tail board's thickness
    let part = unionAll(wasm, prisms(wasm, sections(design, layout, 'tail'), endLine, tp, 0, tt));
    if (part === null) {
        part = wasm.Manifold.cube([0, 0, 0]);
    }
    if (tailLap > 0) {
        // The tail board's lap (behind the pin board's lap)
        part = consume(part, box(wasm, 0, endLine, 0, tailLap, tp, width), 'add');
    }
    // The tail board's side of a mitre from the outside corner (0, 0) to
    // the inside corner (tt, tp): the side towards its own length (larger y)
    const tailSide = () => hull(wasm, [
        [0, 0, -big], [tt, tp, -big], [0, tp, -big],
        [0, 0, width + big], [tt, tp, width + big], [0, tp, width + big],
    ]);
    if (mitre) {
        // Secret mitre: the laps meet in the mitre
        // Inside the laps: the tails (as cut above, less the tail lap)
        const inner = box(wasm, tailLap, endLine, -big, tt + big, tp + big, width + big);
        part = consume(part, inner, 'intersect');
        // The laps: the tail board's side of the mitre
        const laps = consume(
            consume(box(wasm, 0, 0, 0, tt, tp, width), box(wasm, tailLap, endLine, -big, tt + big, tp + big, width + big), 'subtract'),
            tailSide(), 'intersect');
        part = consume(part, laps, 'add');
    }
    // Strips mitred right through (mitred edges, and a secret mitre's edge
    // pins or tails): the tail board has its side of the mitre
    for (const [start, end] of mitredStrips(design, layout)) {
        if ((end - start) <= 1e-9) {
            continue;
        }
        // The strip of the joint block across those positions
        const strip = () => box(wasm, 0, 0, width - end, tt, tp, width - start);
        part = consume(part, strip(), 'subtract');
        part = consume(part, consume(strip(), tailSide(), 'intersect'), 'add');
    }
    return part;
}

// Subtracts a list of solids from one (and frees them)
function subtractAll(solid, cutters) {
    let result = solid;
    for (const c of cutters) {
        const next = result.subtract(c);
        result.delete();
        c.delete();
        result = next;
    }
    return result;
}

// The lengths of the boards: as given, or (if not) enough to show the
// joint (a corner) or a box about twice as long as it is wide
export function boardLengths(design, whole) {
    const b = design.boards;
    if (whole) {
        const fallback = DEFAULT_BOX_LENGTH * b.width;
        // A box needs room for the joints at both ends
        const tail = Math.max(b.tailLength ?? fallback, (2 * b.pinThickness) + 1);
        const pin = Math.max(b.pinLength ?? fallback, (2 * b.tailThickness) + 1);
        return { tail, pin };
    }
    return { tail: visibleLength(design, b.tailLength), pin: visibleLength(design, b.pinLength) };
}

// The solids of a design.  whole: a whole box (four boards), otherwise
// one corner.  Returns [{ name, board ('tail' or 'pin'), grain (the
// direction of the grain), apart (the direction the board moves when the
// joints are shown apart), manifold }]; the caller must delete() the
// manifolds when it has finished with them.
export function solidsFor(wasm, design, whole = false) {
    const layout = layoutFor(design);
    const { width, tailThickness, pinThickness } = design.boards;
    const lengths = boardLengths(design, whole);
    // The joint block, shared between the boards
    const tailShare = () => tailPart(wasm, design, layout);
    const pinShare = () => consume(box(wasm, 0, 0, 0, tailThickness, pinThickness, width), tailShare(), 'subtract');

    // Offset edges: a board wider than the joint reaches beyond its top
    // (z > width) or bottom (z < 0), right to the corner
    const over = boardOverhangs(design);
    // Tail board: a block with the pin board's part cut out (at both ends
    // for a box)
    let tail = box(wasm, 0, 0, -over.tail.bottom, tailThickness, lengths.tail, width + over.tail.top);
    tail = subtractAll(tail, [pinShare()]);
    // Pin board: a block with the tail board's part cut out
    let pin = box(wasm, 0, 0, -over.pin.bottom, lengths.pin, pinThickness, width + over.pin.top);
    pin = subtractAll(pin, [tailShare()]);
    // A lid: the saw cut (the kerf) taken out of both boards, so the lid
    // is shown sawn off
    if (layout.cut !== null) {
        const z0 = width - (layout.cut.centre + (layout.cut.kerf / 2));
        const z1 = width - (layout.cut.centre - (layout.cut.kerf / 2));
        const slab = () => box(wasm, -1, -1, z0, Math.max(lengths.pin, tailThickness) + 1, Math.max(lengths.tail, pinThickness) + 1, z1);
        if (z1 > z0) {
            tail = subtractAll(tail, [slab()]);
            pin = subtractAll(pin, [slab()]);
        }
    }

    if (!whole) {
        return [
            { name: 'tail', board: 'tail', grain: [0, 1, 0], apart: [-1, 0, 0], manifold: tail },
            { name: 'pin', board: 'pin', grain: [1, 0, 0], apart: [0, 0, 0], manifold: pin },
        ];
    }

    // The other end of each board: the same joint, mirrored about the
    // board's middle
    const mirrorY = (m) => m.mirror([0, 1, 0]).translate([0, lengths.tail, 0]);
    const mirrorX = (m) => m.mirror([1, 0, 0]).translate([lengths.pin, 0, 0]);
    const pinCut = pinShare();
    tail = subtractAll(tail, [mirrorY(pinCut)]);
    pinCut.delete();
    const tailCut = tailShare();
    pin = subtractAll(pin, [mirrorX(tailCut)]);
    tailCut.delete();
    return [
        { name: 'tail', board: 'tail', grain: [0, 1, 0], apart: [-1, 0, 0], manifold: tail },
        { name: 'tail2', board: 'tail', grain: [0, 1, 0], apart: [1, 0, 0], manifold: mirrorX(tail) },
        { name: 'pin', board: 'pin', grain: [1, 0, 0], apart: [0, 0, 0], manifold: pin },
        { name: 'pin2', board: 'pin', grain: [1, 0, 0], apart: [0, 0, 0], manifold: mirrorY(pin) },
    ];
}

// A solid's triangles: { positions: Float32Array (x, y, z per vertex),
// indices: Uint32Array (three per triangle) }
export function meshOf(manifold) {
    const mesh = manifold.getMesh();
    const count = mesh.vertProperties.length / mesh.numProp;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        for (let k = 0; k < 3; k++) {
            positions[(3 * i) + k] = mesh.vertProperties[(mesh.numProp * i) + k];
        }
    }
    return { positions, indices: Uint32Array.from(mesh.triVerts) };
}

// The design's solids as meshes (the manifolds are freed): [{ name, board,
// grain, apart, mesh, volume }]
export function meshesFor(wasm, design, whole = false) {
    return solidsFor(wasm, design, whole).map((s) => {
        const result = { name: s.name, board: s.board, grain: s.grain, apart: s.apart, mesh: meshOf(s.manifold), volume: s.manifold.volume() };
        s.manifold.delete();
        return result;
    });
}
