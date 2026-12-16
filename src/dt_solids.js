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
// shoulder (x = the tail board's thickness), and in lapped dovetails of
// the tail's end (y = the end line, against the lap: issue 43).  The tails are what is left;
// the pin board is cut away for both.
//
// Angled boxes (corners other than 90° in plan, splayed boards): the
// corner is made as above, in "square coordinates", and then mapped onto
// the real corner (dt_corner.js), so the tails slide along the pin board
// there too.  The boards are made long enough in square coordinates
// that, once mapped, they can be cut square to their length (in plan) at
// their true lengths.
//
// For a whole box, each board is cut at its middle and mirrored there, so
// it has the same joint at both ends; then the other boards are copies
// of these two, turned about the box's centre (dt_corner.js wholeBox()).
// A box with four square corners is (pin board length) along x by (tail
// board length) along y.

import { layoutFor, pinOutline } from './dt_layout.js';
import { visibleLength } from './dt_drawing.js';
import { jointShape, mitredStrips, boardOverhangs, jointWidth } from './dt_joint.js';
import {
    cornerGeometry, cornerMatrix, toWorld, wholeBox, reflection, compose, applyLinear, transformMatrix, IDENTITY,
    apartDirections,
} from './dt_corner.js';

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
    const { tailThickness: tt } = design.boards;
    const width = jointWidth(design);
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
    const { tailThickness: tt, pinThickness: tp } = design.boards;
    const width = jointWidth(design);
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
        const linings = pinPrisms(wasm, design, layout, endLine, t).concat(
            [box(wasm, tt - t, endLine - big, -big, tt + big, tp + big, width + big)]);
        // Lapped (half-blind) dovetails (issue 43): round the end of each
        // tail too, against the pin board's lap (which hides it from the
        // pin board's face; it shows on the tail board's)
        if (design.joint.style === 'lapped') {
            linings.push(box(wasm, -big, endLine - big, -big, tt + big, endLine + t, width + big));
        }
        const lining = unionAll(wasm, linings);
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

// How far the joint reaches along each board (in the world, from the
// corner, along the board's level direction): what the boards must be
// longer than
export function jointReach(design) {
    const geometry = cornerGeometry(design);
    const { tailThickness: tt, pinThickness: tp } = design.boards;
    const width = jointWidth(design);
    let tail = 0;
    let pin = 0;
    for (const a of [0, tt]) {
        for (const s of [0, tp]) {
            for (const z of [0, width]) {
                const p = toWorld(geometry, [a, s, z]);
                tail = Math.max(tail, dotProduct(p, geometry.tailAlong));
                pin = Math.max(pin, dotProduct(p, geometry.pinAlong));
            }
        }
    }
    return { tail, pin };
}

function dotProduct(u, v) {
    return (u[0] * v[0]) + (u[1] * v[1]) + (u[2] * v[2]);
}

// The lengths of the boards (along their outside faces, at the bottom
// edge): as given, or (if not) enough to show the joint (a corner) or a
// box about twice as long as it is wide
export function boardLengths(design, whole) {
    const b = design.boards;
    const reach = jointReach(design);
    if (whole) {
        const fallback = DEFAULT_BOX_LENGTH * b.width;
        // A box needs room for the joints at both ends
        const tail = Math.max(b.tailLength ?? fallback, (2 * reach.tail) + 1);
        const pin = Math.max(b.pinLength ?? fallback, (2 * reach.pin) + 1);
        return { tail, pin };
    }
    // A corner shows enough of each board to see the joint (which
    // reaches further along the boards at an angled corner; for a square
    // corner this is just the visible length), or the whole board if it
    // is shorter than that
    const extra = 2 * Math.max(b.tailThickness, b.pinThickness);
    const shown = (given, joint) => ((given === null)
        ? Math.max(visibleLength(design, null), joint + extra)
        : visibleLength(design, given));
    return { tail: shown(b.tailLength, reach.tail), pin: shown(b.pinLength, reach.pin) };
}

// The solids of a design.  whole: a whole box (if the box's shape allows
// one: dt_corner.js wholeBox()), otherwise one corner.  Returns [{ name,
// board ('tail', 'pin' or 'inlay'), grain (the direction of the grain),
// apart (the direction the board moves when the joints are shown apart),
// manifold }]; the caller must delete() the manifolds when it has
// finished with them.
export function solidsFor(wasm, design, whole = false) {
    const layout = layoutFor(design);
    const geometry = cornerGeometry(design);
    const { tailThickness, pinThickness } = design.boards;
    const width = jointWidth(design);
    const shape = wholeBox(design);
    const isWhole = (whole && shape.available);
    const lengths = boardLengths(design, isWhole);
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
    // How long the boards are made in square coordinates: their lengths
    // if the corner is square, and otherwise long enough to reach the
    // true lengths everywhere once mapped (they are then cut there)
    //   length      the board's true length
    //   along       its level direction in the world
    //   lengthwise  the square coordinates' axis along it (S or A)
    //   across      the axis through it (A or S), and its thickness
    const reachFor = (length, along, lengthwise, across, thickness) => {
        if (geometry.square) {
            return length;
        }
        // The end in square coordinates is slanted in the world: find how
        // far back from the end its nearest point is (through the board's
        // thickness and up its width)
        const zs = [-Math.max(over.tail.bottom, over.pin.bottom), width + Math.max(over.tail.top, over.pin.top)];
        const lowest = Math.min(0, thickness * dotProduct(across, along))
            + Math.min(...zs.map((zz) => (zz * dotProduct(geometry.Z, along))));
        return ((length - lowest) / dotProduct(lengthwise, along)) + 1;
    };
    const reach = {
        tail: reachFor(lengths.tail, geometry.tailAlong, geometry.S, geometry.A, tailThickness),
        pin: reachFor(lengths.pin, geometry.pinAlong, geometry.A, geometry.S, pinThickness),
    };
    // Tail board: a block with the pin board's part cut out
    let tail = box(wasm, 0, 0, -over.tail.bottom, tailThickness, reach.tail, width + over.tail.top);
    tail = subtractAll(tail, [pinShare()]);
    // Pin board: a block with the tail board's part cut out
    let pin = box(wasm, 0, 0, -over.pin.bottom, reach.pin, pinThickness, width + over.pin.top);
    pin = subtractAll(pin, [tailShare()]);
    // A lid: the saw cut (the kerf) taken out of both boards, so the lid
    // is shown sawn off
    if (layout.cut !== null) {
        const z0 = width - (layout.cut.centre + (layout.cut.kerf / 2));
        const z1 = width - (layout.cut.centre - (layout.cut.kerf / 2));
        const slab = () => box(wasm, -1, -1, z0, Math.max(reach.pin, tailThickness) + 1, Math.max(reach.tail, pinThickness) + 1, z1);
        if (z1 > z0) {
            tail = subtractAll(tail, [slab()]);
            pin = subtractAll(pin, [slab()]);
            if (inlay !== null) {
                inlay = subtractAll(inlay, [slab()]);
            }
        }
    }

    // Onto the real corner, and cut to length (in a whole box, at the
    // middle of each board, which is then mirrored)
    const cut = isWhole ? 0.5 : 1;
    if (!geometry.square) {
        const matrix = cornerMatrix(geometry);
        const map = (m) => {
            const result = m.transform(matrix);
            m.delete();
            return result;
        };
        tail = map(tail);
        pin = map(pin);
        if (inlay !== null) {
            inlay = map(inlay);
        }
    }
    const trim = (m, along, length) => {
        const result = m.trimByPlane(along.map((v) => -v), -length);
        m.delete();
        return result;
    };
    if (isWhole || !geometry.square) {
        tail = trim(tail, geometry.tailAlong, cut * lengths.tail);
        pin = trim(pin, geometry.pinAlong, cut * lengths.pin);
    }

    // How the parts come apart (dt_corner.js).  The inlay's grain runs
    // along the corner (it is cut from a thin strip, as a veneer).
    const apart = apartDirections(geometry, isWhole);
    if (!isWhole) {
        const parts = [
            { name: 'tail', board: 'tail', grain: geometry.tailAlong, apart: apart.tail, manifold: tail },
            { name: 'pin', board: 'pin', grain: geometry.pinAlong, apart: apart.pin, manifold: pin },
        ];
        if (inlay !== null) {
            parts.push({ name: 'inlay', board: 'inlay', grain: geometry.Z, apart: apart.inlay, manifold: inlay });
        }
        return parts;
    }

    // The whole box.  Each board is mirrored about its middle (a plane
    // square to it), so it has the same joint at both ends
    const mirrorTail = reflection(geometry.tailAlong, lengths.tail / 2);
    const mirrorPin = reflection(geometry.pinAlong, lengths.pin / 2);
    const whole2 = (m, mirror) => {
        const other = m.transform(transformMatrix(mirror));
        const result = m.add(other);
        m.delete();
        other.delete();
        return result;
    };
    tail = whole2(tail, mirrorTail);
    pin = whole2(pin, mirrorPin);
    // The other boards: turned about the box's centre by mirroring in one
    // board's middle and then the other's (for a box with four square
    // corners, a half turn)
    const turn = compose(mirrorPin, mirrorTail);
    const turns = [IDENTITY];
    for (let k = 1; k < (shape.sides / 2); k++) {
        turns.push(compose(turn, turns[k - 1]));
    }
    const name = (base, k) => ((k === 0) ? base : (base + String(k + 1)));
    const copy = (m, transform) => ((transform === IDENTITY) ? m : m.transform(transformMatrix(transform)));
    const parts = [];
    turns.forEach((g, k) => {
        parts.push({ name: name('tail', k), board: 'tail', grain: applyLinear(g, geometry.tailAlong), apart: applyLinear(g, apart.tail), manifold: copy(tail, g) });
    });
    turns.forEach((g, k) => {
        parts.push({ name: name('pin', k), board: 'pin', grain: applyLinear(g, geometry.pinAlong), apart: applyLinear(g, apart.pin), manifold: copy(pin, g) });
    });
    if (inlay !== null) {
        // One at each corner: at both ends of each tail board
        const far = inlay.transform(transformMatrix(mirrorTail));
        let n = 0;
        turns.forEach((g) => {
            for (const m of [inlay, far]) {
                const corner = (m === inlay) ? g : compose(g, mirrorTail);
                parts.push({ name: name('inlay', n), board: 'inlay', grain: applyLinear(corner, geometry.Z), apart: applyLinear(corner, apart.inlay), manifold: copy(m, g) });
                n += 1;
            }
        });
    }
    // (The first turn's solids are the originals, so nothing is left to free)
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
