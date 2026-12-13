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
// Double (inlay) dovetails: a third solid, the inlay, lines each socket
// in the pin board: it is the part of the tails within the inlay's
// thickness of a pin's side (measured along z, as the layout is) or of the
// shoulder (x = the tail board's thickness).  The tails are what is left;
// the pin board is cut away for both.
//
// For a whole box, the corner is mirrored: the box is (pin board length)
// along x by (tail board length) along y, with a pin board at each end of
// the tail boards and the other way round.

import { layoutFor, pinOutline } from './dt_layout.js';
import { visibleLength } from './dt_drawing.js';
import { jointShape, mitredStrips, boardOverhangs } from './dt_joint.js';

// Length of each board in a whole box when it isn't given: a box about as
// long as it is wide, and a bit longer
const DEFAULT_BOX_LENGTH = 2;

// A convex solid: the hull of some points
function hull(wasm, points) {
    return wasm.Manifold.hull(points);
}

// The pins as solids: prisms along x (from 0 to the tail board's
// thickness), from the end line (y = endLine) as deep as each pin goes,
// each side sloping or square (dt_layout.js pinOutline()).  grow widens
// each pin by that much on each side (for a double dovetail's inlay).
function pinPrisms(wasm, design, layout, endLine, grow = 0) {
    const { width, tailThickness: tt } = design.boards;
    const z = (p) => (width - p);
    const result = [];
    for (const e of layout.elements) {
        if (e.kind !== 'pin') {
            continue;
        }
        const o = pinOutline(e, layout);
        if (((o.end - o.start) <= 1e-9) && ((o.baseEnd - o.baseStart) <= 1e-9) && (grow <= 0)) {
            continue;
        }
        const y1 = endLine + o.depth;
        const points = [];
        for (const x of [0, tt]) {
            points.push([x, endLine, z(o.start - grow)], [x, endLine, z(o.end + grow)], [x, y1, z(o.baseStart - grow)], [x, y1, z(o.baseEnd + grow)]);
        }
        result.push(hull(wasm, points));
    }
    return result;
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

// The tail board's part of the joint block (dt_joint.js describes the
// styles) and, for a double dovetail, the inlay's: { tail, inlay } (inlay
// is null if there isn't one)
export function jointParts(wasm, design, layout) {
    const { width, tailThickness: tt, pinThickness: tp } = design.boards;
    const { endLine, tailLap, mitre } = jointShape(design);
    const big = 1;  // how far cutting shapes reach beyond the block (mm)
    // The tails: the joint block from the end line to the bottom of the
    // joint, across the part of the width laid out, less the pins
    let part = box(wasm, 0, endLine, width - layout.span.end, tt, tp, width - layout.span.start);
    const pins = unionAll(wasm, pinPrisms(wasm, design, layout, endLine));
    if (pins !== null) {
        part = consume(part, pins, 'subtract');
    }
    // Double dovetails: the inlay is the part of the tails next to the
    // pins' sides and the shoulder, and is taken off the tails
    let inlay = null;
    if (design.double.enabled) {
        const t = design.double.inlay;
        const lining = unionAll(wasm, pinPrisms(wasm, design, layout, endLine, t).concat(
            [box(wasm, tt - t, endLine - big, -big, tt + big, tp + big, width + big)]));
        inlay = part.intersect(lining);
        part = consume(part, lining, 'subtract');
    }
    // Whatever else is added to the tail board's part (or taken from it)
    // is no longer inlay
    const notInlay = (solid) => {
        if (inlay !== null) {
            inlay = consume(inlay, solid, 'subtract');
        }
        else {
            solid.delete();
        }
    };
    if (tailLap > 0) {
        // The tail board's lap (behind the pin board's lap)
        part = consume(part, box(wasm, 0, endLine, 0, tailLap, tp, width), 'add');
        notInlay(box(wasm, -big, endLine - big, -big, tailLap, tp + big, width + big));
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
        if (inlay !== null) {
            const kept = inlay.intersect(inner);
            inlay.delete();
            inlay = kept;
        }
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
        notInlay(strip());
    }
    return { tail: part, inlay };
}

// The tail board's part of the joint block (less any inlay)
export function tailPart(wasm, design, layout) {
    const { tail, inlay } = jointParts(wasm, design, layout);
    if (inlay !== null) {
        inlay.delete();
    }
    return tail;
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
// one corner.  Returns [{ name, board ('tail', 'pin' or 'inlay'), grain
// (the direction of the grain), apart (the direction the board moves when
// the joints are shown apart), manifold }]; the caller must delete() the
// manifolds when it has finished with them.
export function solidsFor(wasm, design, whole = false) {
    const layout = layoutFor(design);
    const { width, tailThickness, pinThickness } = design.boards;
    const lengths = boardLengths(design, whole);
    // The joint block, shared between the boards (and any inlay).  What
    // the pin board loses is the tail board's part and the inlay; what
    // the tail board loses is the rest of the block (the pins and inlay).
    const tailShare = () => {
        const { tail, inlay } = jointParts(wasm, design, layout);
        return (inlay === null) ? tail : consume(tail, inlay, 'add');
    };
    const pinShare = () => consume(box(wasm, 0, 0, 0, tailThickness, pinThickness, width), tailPart(wasm, design, layout), 'subtract');
    // The inlay at the corner (null if there isn't one)
    const inlayAtCorner = () => {
        const { tail, inlay } = jointParts(wasm, design, layout);
        tail.delete();
        return inlay;
    };
    let inlay = inlayAtCorner();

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
            if (inlay !== null) {
                inlay = subtractAll(inlay, [slab()]);
            }
        }
    }
    // The inlay's grain runs across the joint (it is cut from a thin
    // strip, as a veneer), and when the joint is shown apart it comes
    // half way out of the sockets, between the two boards
    const inlayPart = (name, manifold, apart) => ({ name, board: 'inlay', grain: [0, 0, 1], apart, manifold });

    if (!whole) {
        const parts = [
            { name: 'tail', board: 'tail', grain: [0, 1, 0], apart: [-1, 0, 0], manifold: tail },
            { name: 'pin', board: 'pin', grain: [1, 0, 0], apart: [0, 0, 0], manifold: pin },
        ];
        if (inlay !== null) {
            parts.push(inlayPart('inlay', inlay, [-0.5, 0, 0]));
        }
        return parts;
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
    const parts = [
        { name: 'tail', board: 'tail', grain: [0, 1, 0], apart: [-1, 0, 0], manifold: tail },
        { name: 'tail2', board: 'tail', grain: [0, 1, 0], apart: [1, 0, 0], manifold: mirrorX(tail) },
        { name: 'pin', board: 'pin', grain: [1, 0, 0], apart: [0, 0, 0], manifold: pin },
        { name: 'pin2', board: 'pin', grain: [1, 0, 0], apart: [0, 0, 0], manifold: mirrorY(pin) },
    ];
    if (inlay !== null) {
        // One at each corner, each coming out with its tail board
        const other = mirrorY(inlay);
        parts.push(
            inlayPart('inlay', inlay, [-0.5, 0, 0]),
            inlayPart('inlay2', other, [-0.5, 0, 0]),
            inlayPart('inlay3', mirrorX(inlay), [0.5, 0, 0]),
            inlayPart('inlay4', mirrorX(other), [0.5, 0, 0]),
        );
    }
    return parts;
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
// grain, apart, mesh, volume, double }] (double: true for a double
// dovetail, whose boards are shown in their own colours)
export function meshesFor(wasm, design, whole = false) {
    return solidsFor(wasm, design, whole).map((s) => {
        const result = {
            name: s.name, board: s.board, grain: s.grain, apart: s.apart,
            mesh: meshOf(s.manifold), volume: s.manifold.volume(), double: design.double.enabled,
        };
        s.manifold.delete();
        return result;
    });
}
