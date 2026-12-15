// dt_corner.js
//
// The shape of the corner for boxes that aren't square: corners other
// than 90° in plan (e.g. a hexagonal box) and splayed boards (leaning
// outwards, as in a hopper).  No browser dependencies, so it is unit-tested.
//
// The idea (docs/design.md, "Angled boxes"): the rest of the application
// works out the joint for a square corner, in "square" coordinates
// (a, s, z), and this module maps it onto the real corner.
//
//   a   distance into the tail board from its outside face (0 to its
//       thickness); along the pin board's length beyond the joint
//   s   distance into the pin board from its outside face (0 to its
//       thickness); along the tail board's length beyond the joint
//   z   along the corner (the end line): 0 at the bottom edge, the
//       boards' width at the top edge (a position p along the layout,
//       measured from the top edge, is at z = width - p)
//
// For a square corner these are the world coordinates x, y and z of
// dt_solids.js.  For any other corner, the joint is the space between the
// two boards' faces and the box's top and bottom (which stay level), and
// that is always a parallelepiped: so it is the image of the square
// joint under a linear map M (a 3 x 3 matrix):
//
//     world = a A + s S + z Z
//
// where A runs along the pin board (level, in its outside face), S along
// the tail board (level, in its outside face) and Z along the corner.
// They are scaled so that a and s are true distances from the boards'
// faces (perpendicular to them) and z is the true distance along the
// corner: so the layout's widths are measured along the end line, as
// they would be marked out, and every thickness, lap and depth is as set.
// Planes of the square joint (a board's faces, a lap, a mitre from the
// outside corner to the inside one, the lid's saw cut) map to the right
// planes of the real corner.
//
// So the tails slide along the pin board (A), as they do at a square
// corner: the pins' sides run along the pin board, so the pins are cut as
// usual (square to the board's end, which is bevelled), and the tails'
// sides are cut at an angle to the tail board's face (square to it only
// at a square corner).  Each corner can be put together on its own; a
// whole polygonal box goes together with every board moving in towards
// the centre at once, the pin boards more slowly than the tail boards
// (apartDirections()).  (The alternative, tails cut square to the tail
// board's face, needs the pins to be shorter on the outside than the pin
// board is thick at an obtuse corner, or leaves gaps inside at an acute
// one: docs/design.md.)
//
// World coordinates: z is up, the corner's outside edge runs up from the
// origin, the tail board runs along +y and the pin board's level
// direction is (sin φ, cos φ, 0), where φ is the corner's angle in plan;
// the inside of the box is between them.

// ---- Small vector helpers (vectors are [x, y, z]) ----

const dot = (u, v) => ((u[0] * v[0]) + (u[1] * v[1]) + (u[2] * v[2]));
const scale = (u, k) => [u[0] * k, u[1] * k, u[2] * k];
const add = (u, v) => [u[0] + v[0], u[1] + v[1], u[2] + v[2]];
const sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
const cross = (u, v) => [
    (u[1] * v[2]) - (u[2] * v[1]),
    (u[2] * v[0]) - (u[0] * v[2]),
    (u[0] * v[1]) - (u[1] * v[0]),
];
const length = (u) => Math.sqrt(dot(u, u));
const unit = (u) => scale(u, 1 / length(u));
const radians = (degrees) => ((degrees * Math.PI) / 180);

// The corner's angle in plan (degrees): between the boards' outside faces,
// inside the box (90° for a square box, 120° for a hexagonal one)
export function cornerAngle(design) {
    const box = design.box;
    if (box.corner === 'sides') {
        return (180 * (box.sides - 2)) / box.sides;
    }
    return box.angle;
}

// How far each board leans outwards (degrees from upright)
export function splayAngles(design) {
    const box = design.box;
    const tail = ((box.splay === 'tail') || (box.splay === 'both')) ? box.splayAngle : 0;
    const pin = ((box.splay === 'pin') || (box.splay === 'both')) ? box.splayAngle : 0;
    return { tail, pin };
}

// True for an ordinary square corner (no mapping needed)
export function isSquare(design) {
    const splay = splayAngles(design);
    return (Math.abs(cornerAngle(design) - 90) < 1e-9) && (splay.tail === 0) && (splay.pin === 0);
}

// The corner's geometry:
//   angle, splay   the corner's angle in plan and the boards' splays (degrees)
//   square         true for an ordinary square corner
//   A, S, Z        the columns of M (see above)
//   tailNormal     unit vector into the tail board, square to its faces
//   pinNormal      ... into the pin board
//   pinAlong       unit vector along the pin board (level), away from the
//                  corner: the tails slide along it
//   tailAlong      ... along the tail board: [0, 1, 0]
export function cornerGeometry(design) {
    const angle = cornerAngle(design);
    const splay = splayAngles(design);
    const phi = radians(angle);
    const bt = radians(splay.tail);
    const bp = radians(splay.pin);
    // The boards' outward directions in plan, and the normals into them
    // (a board leaning outwards at the top faces a little downwards)
    const outTail = [-1, 0, 0];
    const outPin = [Math.cos(phi), -Math.sin(phi), 0];
    const tailNormal = add(scale(outTail, -Math.cos(bt)), [0, 0, Math.sin(bt)]);
    const pinNormal = add(scale(outPin, -Math.cos(bp)), [0, 0, Math.sin(bp)]);
    // The boards' level directions, away from the corner
    const pinAlong = [Math.sin(phi), Math.cos(phi), 0];
    const tailAlong = [0, 1, 0];
    // Scaled so that a (and s) is the distance from the tail (pin)
    // board's outside face
    const A = scale(pinAlong, 1 / dot(pinAlong, tailNormal));
    const S = scale(tailAlong, 1 / dot(tailAlong, pinNormal));
    // Along the corner (in both outside faces), upwards, unit length
    let Z = unit(cross(tailNormal, pinNormal));
    if (Z[2] < 0) {
        Z = scale(Z, -1);
    }
    return { angle, splay, square: isSquare(design), A, S, Z, tailNormal, pinNormal, pinAlong, tailAlong };
}

// The directions the parts move when the joint is shown apart (as the
// box would be taken apart): { tail, pin, inlay }.
//   corner     the pin board stays put and the tail board slides off
//              along it, away from the corner (the inlay half as far)
//   whole box  every board moves out from the centre: the tail board
//              square to itself (in plan) and the pin board as much
//              less as keeps their joint sliding along the pin board
//              (for a square box, the pin board stays put)
export function apartDirections(geometry, whole) {
    const { pinAlong } = geometry;
    if (!whole) {
        const tail = scale(pinAlong, -1);
        return { tail, pin: [0, 0, 0], inlay: scale(tail, 0.5) };
    }
    const phi = radians(geometry.angle);
    // Square to the boards in plan, into the box
    const inTail = [1, 0, 0];
    const inPin = [-Math.cos(phi), Math.sin(phi), 0];
    const tail = scale(inTail, -1);
    // (The tail board relative to the pin board then moves along -pinAlong)
    const pin = scale(inPin, -dot(inTail, inPin));
    return { tail, pin, inlay: scale(add(tail, pin), 0.5) };
}

// A point in square coordinates [a, s, z] in the world
export function toWorld(geometry, point) {
    const [a, s, z] = point;
    return add(add(scale(geometry.A, a), scale(geometry.S, s)), scale(geometry.Z, z));
}

// M as manifold-3d's 4 x 4 matrix (column-major, no translation)
export function cornerMatrix(geometry) {
    const { A, S, Z } = geometry;
    return [A[0], A[1], A[2], 0, S[0], S[1], S[2], 0, Z[0], Z[1], Z[2], 0, 0, 0, 0, 1];
}

// The 2D drawing's maps (dt_drawing.js), each [[xx, xy], [yx, yy]] so
// that (x, y) goes to (xx x + xy y, yx x + yy y).  The drawing is of the
// square corner: x is the position along the end line and y is negative
// on the pin board's face (y = -a) and positive on the tail board's
// (y = s).  Each face is shown in its true shape, unfolded about the
// corner, which stays along the x axis (and positions along it are
// unchanged, as z is the true distance along it):
//   pin    the pin board's face (y <= 0)
//   tail   the tail board's face (y >= 0)
//   edge   (issue 62) a section square to the corner line: (a, s) to
//          x (square to the tail board's faces, into it: the true
//          distance from its outside face) and y (along the tail board,
//          away from the corner, down the page).  Both boards' faces
//          contain the corner line, so both are seen edge on, each board
//          at its true thickness, and the angle between them is the
//          corner's true angle.  For upright boards this is the top edge
//          seen from above (the plan); for splayed boards the plan would
//          show the top edges' bevels, wider than the boards are thick
//          (12 / cos 30 = 13.9 mm for a 12 mm board leaning 30°).
export function faceMaps(geometry) {
    const { A, S, Z, tailNormal, tailAlong } = geometry;
    // A point on a face, as (distance along the corner, distance from it)
    const across = (v) => length(sub(v, scale(Z, dot(v, Z))));
    // The section's axes: square to the tail board (in the section, as
    // the tail board's faces contain the corner line), and square to that
    // and to the corner line, along the tail board
    let down = unit(cross(Z, tailNormal));
    if (dot(down, tailAlong) < 0) {
        down = scale(down, -1);
    }
    return {
        pin: [[1, dot(A, Z)], [0, across(A)]],
        tail: [[1, -dot(S, Z)], [0, across(S)]],
        edge: [[dot(A, tailNormal), dot(S, tailNormal)], [dot(A, down), dot(S, down)]],
    };
}

// Applies a 2D map to a point
export function mapPoint(map, point) {
    const [x, y] = point;
    return [(map[0][0] * x) + (map[0][1] * y), (map[1][0] * x) + (map[1][1] * y)];
}

// Whether the whole box can be shown (and exported), and if not, the key
// of the reason.  A square box always can; a polygonal box needs an even
// number of sides, so that the tail and pin boards alternate (with an odd
// number each board would need tails at one end and pins at the other);
// a corner given only as an angle isn't a box.
export function wholeBox(design) {
    if (design.box.corner === 'angle') {
        return (Math.abs(design.box.angle - 90) < 1e-9)
            ? { available: true, sides: 4 }
            : { available: false, reason: 'box.whole.angle' };
    }
    if ((design.box.sides % 2) === 1) {
        return { available: false, reason: 'box.whole.odd' };
    }
    return { available: true, sides: design.box.sides };
}

// ---- Rigid transforms, for putting a whole box together ----
// A transform is { m: [row0, row1, row2], t: [x, y, z] }: x' = m x + t

export const IDENTITY = { m: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] };

// The reflection in the plane n . x = c (n a unit vector)
export function reflection(n, c) {
    const m = [0, 1, 2].map((i) => [0, 1, 2].map((j) => (((i === j) ? 1 : 0) - (2 * n[i] * n[j]))));
    return { m, t: scale(n, 2 * c) };
}

// f after g (g first)
export function compose(f, g) {
    const m = [0, 1, 2].map((i) => [0, 1, 2].map((j) => ((f.m[i][0] * g.m[0][j]) + (f.m[i][1] * g.m[1][j]) + (f.m[i][2] * g.m[2][j]))));
    return { m, t: add(applyLinear(f, g.t), f.t) };
}

// The transform's linear part applied to a vector (a direction)
export function applyLinear(f, v) {
    return [dot(f.m[0], v), dot(f.m[1], v), dot(f.m[2], v)];
}

// As manifold-3d's 4 x 4 matrix (column-major)
export function transformMatrix(f) {
    const { m, t } = f;
    return [m[0][0], m[1][0], m[2][0], 0, m[0][1], m[1][1], m[2][1], 0, m[0][2], m[1][2], m[2][2], 0, t[0], t[1], t[2], 1];
}
