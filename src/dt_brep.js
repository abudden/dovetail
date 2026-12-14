// dt_brep.js
//
// Turns a solid's triangle mesh (from manifold-3d) into a boundary
// representation with flat faces, for the STEP export (dt_export_step.js):
// the triangles that lie in the same plane, and are joined edge to edge,
// become one face, bounded by loops of vertices (an outer loop and any
// holes).  The boards are made of flat faces only, so this is exact.
//
// manifold-3d keeps its vertices as 32-bit floats, so the corners are a
// little off (by up to about 1e-5 mm on a box of 500 mm).  Each face's
// plane is fitted to all of its triangles, and each corner is moved to
// where its faces' planes meet, so that the faces are truly flat and meet
// exactly.  Vertices part-way along an edge (where the triangles were
// split but the edge goes straight on) are dropped.
//
// No browser dependencies.

// How far (mm) a vertex may be from a face's plane and still be in it
const PLANE_TOLERANCE = 1e-3;
// The cosine of the largest angle between the normals of triangles in one
// face (triangles too small to have a reliable normal are let in on their
// vertices alone)
const NORMAL_COSINE = 0.9999;
// Triangles smaller than this (mm²) have unreliable normals
const TINY_AREA = 1e-6;
// The furthest (mm) a corner is moved onto its planes' intersection: any
// further means the planes meet badly (nearly parallel), and the corner is
// left where it was
const MOST_MOVED = 1e-2;

// ---------------------------------------------------------------------------
// Vectors ([x, y, z] arrays)

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => ((a[0] * b[0]) + (a[1] * b[1]) + (a[2] * b[2]));
const cross = (a, b) => [
    (a[1] * b[2]) - (a[2] * b[1]),
    (a[2] * b[0]) - (a[0] * b[2]),
    (a[0] * b[1]) - (a[1] * b[0]),
];
const length = (a) => Math.sqrt(dot(a, a));
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const normalise = (a) => {
    const l = length(a);
    return (l > 0) ? scale(a, 1 / l) : [0, 0, 0];
};

// Solves the 3 × 3 system m x = b (m: rows); null if it is singular
function solve3(m, b) {
    const det = (a) => ((a[0][0] * ((a[1][1] * a[2][2]) - (a[1][2] * a[2][1])))
        - (a[0][1] * ((a[1][0] * a[2][2]) - (a[1][2] * a[2][0])))
        + (a[0][2] * ((a[1][0] * a[2][1]) - (a[1][1] * a[2][0]))));
    const d = det(m);
    if (Math.abs(d) < 1e-18) {
        return null;
    }
    // Cramer's rule: replace each column by b in turn
    const result = [];
    for (let c = 0; c < 3; c++) {
        const mc = m.map((row, r) => row.map((v, k) => ((k === c) ? b[r] : v)));
        result.push(det(mc) / d);
    }
    return result;
}

// ---------------------------------------------------------------------------

// The faces of a solid.  positions: x, y, z for each vertex; indices: three
// vertices per triangle (anticlockwise seen from outside, as manifold-3d
// gives them).  Returns { points: [[x, y, z]], faces: [{ normal, offset,
// loops: [[vertex indices]] }] }: each face is the plane normal · p =
// offset (the normal pointing out of the solid), and its loops go
// anticlockwise round the face seen from outside (the outer loop first)
// and clockwise round its holes.
export function planarFaces(positions, indices) {
    // ---- Vertices, welded where they are at the same place ----
    const points = [];
    const weld = new Map();
    const vertexOf = [];
    for (let i = 0; i < (positions.length / 3); i++) {
        const p = [positions[3 * i], positions[(3 * i) + 1], positions[(3 * i) + 2]];
        const key = p.join(',');
        if (!weld.has(key)) {
            weld.set(key, points.length);
            points.push(p);
        }
        vertexOf.push(weld.get(key));
    }

    // ---- Triangles: their vertices, normals and areas ----
    const triangles = [];
    for (let t = 0; t < (indices.length / 3); t++) {
        const v = [vertexOf[indices[3 * t]], vertexOf[indices[(3 * t) + 1]], vertexOf[indices[(3 * t) + 2]]];
        const n = cross(sub(points[v[1]], points[v[0]]), sub(points[v[2]], points[v[0]]));
        const doubleArea = length(n);
        triangles.push({ v, normal: normalise(n), area: doubleArea / 2, face: -1 });
    }
    // Each directed edge (a → b) and the triangle it belongs to
    const edgeKey = (a, b) => (String(a) + '>' + String(b));
    const edgeTriangle = new Map();
    triangles.forEach((tri, t) => {
        for (let k = 0; k < 3; k++) {
            edgeTriangle.set(edgeKey(tri.v[k], tri.v[(k + 1) % 3]), t);
        }
    });

    // ---- Grow the faces: from the largest triangle left, take in its
    // neighbours that lie in its plane ----
    const order = triangles.map((tri, t) => t).sort((a, b) => (triangles[b].area - triangles[a].area));
    const regions = [];
    for (const seed of order) {
        if (triangles[seed].face >= 0) {
            continue;
        }
        const index = regions.length;
        const normal = triangles[seed].normal;
        const offset = dot(normal, points[triangles[seed].v[0]]);
        const members = [seed];
        triangles[seed].face = index;
        for (let i = 0; i < members.length; i++) {
            const tri = triangles[members[i]];
            for (let k = 0; k < 3; k++) {
                // The neighbour across this edge (which runs the other way in it)
                const other = edgeTriangle.get(edgeKey(tri.v[(k + 1) % 3], tri.v[k]));
                if ((other === undefined) || (triangles[other].face >= 0)) {
                    continue;
                }
                const o = triangles[other];
                const inPlane = o.v.every((v) => (Math.abs(dot(normal, points[v]) - offset) < PLANE_TOLERANCE));
                const facing = ((o.area < TINY_AREA) || (dot(o.normal, normal) > NORMAL_COSINE));
                if (inPlane && facing) {
                    o.face = index;
                    members.push(other);
                }
            }
        }
        regions.push(members);
    }

    // ---- Each face's plane, fitted to all its triangles (weighted by
    // area), and its boundary ----
    const faces = [];
    for (const members of regions) {
        let sum = [0, 0, 0];
        let centre = [0, 0, 0];
        let area = 0;
        for (const t of members) {
            const tri = triangles[t];
            sum = [sum[0] + (tri.normal[0] * tri.area), sum[1] + (tri.normal[1] * tri.area), sum[2] + (tri.normal[2] * tri.area)];
            for (const v of tri.v) {
                centre = [centre[0] + ((points[v][0] * tri.area) / 3), centre[1] + ((points[v][1] * tri.area) / 3), centre[2] + ((points[v][2] * tri.area) / 3)];
            }
            area += tri.area;
        }
        if (area <= 0) {
            // (Only degenerate triangles: nothing to bound)
            continue;
        }
        const normal = normalise(sum);
        const offset = dot(normal, scale(centre, 1 / area));
        const loops = boundaryLoops(members.map((t) => triangles[t]), points, normal);
        faces.push(...nestLoops(loops, points, normal).map((l) => ({ normal, offset, loops: l })));
    }

    dropStraightVertices(faces);
    const refined = refineCorners(faces, points);
    return { points: refined, faces };
}

// The loops round a face's triangles: their edges that aren't shared with
// another triangle of the face, joined end to end.  Where a vertex has more
// than one way on (two parts of the face meeting at a point), the loop
// turns as far left as it can, so that it keeps to one part.
function boundaryLoops(tris, points, normal) {
    const inside = new Set();
    for (const tri of tris) {
        for (let k = 0; k < 3; k++) {
            inside.add(String(tri.v[k]) + '>' + String(tri.v[(k + 1) % 3]));
        }
    }
    // The boundary edges, by their start
    const from = new Map();
    let count = 0;
    for (const tri of tris) {
        for (let k = 0; k < 3; k++) {
            const a = tri.v[k];
            const b = tri.v[(k + 1) % 3];
            if (!inside.has(String(b) + '>' + String(a))) {
                if (!from.has(a)) {
                    from.set(a, []);
                }
                from.get(a).push(b);
                count += 1;
            }
        }
    }
    const loops = [];
    let used = 0;
    while (used < count) {
        // Start from any vertex with an edge left
        let start = null;
        for (const [a, list] of from) {
            if (list.length > 0) {
                start = a;
                break;
            }
        }
        const loop = [start];
        let previous = start;
        let current = from.get(start).shift();
        used += 1;
        while (current !== start) {
            loop.push(current);
            const choices = from.get(current);
            if (!choices || (choices.length === 0)) {
                // (Can't happen for a closed solid: give up on this loop)
                break;
            }
            let pick = 0;
            if (choices.length > 1) {
                // The most left turn, seen from outside
                const incoming = sub(points[current], points[previous]);
                let best = -Infinity;
                choices.forEach((next, i) => {
                    const outgoing = sub(points[next], points[current]);
                    const turn = Math.atan2(dot(normal, cross(incoming, outgoing)), dot(incoming, outgoing));
                    if (turn > best) {
                        best = turn;
                        pick = i;
                    }
                });
            }
            previous = current;
            current = choices.splice(pick, 1)[0];
            used += 1;
        }
        if (loop.length >= 3) {
            loops.push(loop);
        }
    }
    return loops;
}

// The area of a loop, seen from outside the face (positive if
// anticlockwise: an outer loop; negative for a hole)
function loopArea(loop, points, normal) {
    let sum = [0, 0, 0];
    for (let i = 0; i < loop.length; i++) {
        const c = cross(points[loop[i]], points[loop[(i + 1) % loop.length]]);
        sum = [sum[0] + c[0], sum[1] + c[1], sum[2] + c[2]];
    }
    return dot(sum, normal) / 2;
}

// Whether a point is inside a loop (in the face's plane)
function insideLoop(point, loop, points, normal) {
    // Work in two dimensions: drop the normal's largest component
    const axis = [0, 1, 2].reduce((m, k) => ((Math.abs(normal[k]) > Math.abs(normal[m])) ? k : m), 0);
    const [u, v] = [0, 1, 2].filter((k) => (k !== axis));
    let inside = false;
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
        const a = points[loop[i]];
        const b = points[loop[j]];
        if (((a[v] > point[v]) !== (b[v] > point[v]))
            && (point[u] < ((((b[u] - a[u]) * (point[v] - a[v])) / (b[v] - a[v])) + a[u]))) {
            inside = !inside;
        }
    }
    return inside;
}

// Sorts a face's loops into faces: each outer loop with the holes inside it
function nestLoops(loops, points, normal) {
    const outers = loops.filter((l) => (loopArea(l, points, normal) > 0));
    const holes = loops.filter((l) => (loopArea(l, points, normal) <= 0));
    const result = outers.map((l) => [l]);
    for (const hole of holes) {
        // The smallest outer loop that contains it
        let best = -1;
        let bestArea = Infinity;
        outers.forEach((outer, i) => {
            const area = loopArea(outer, points, normal);
            if ((area < bestArea) && insideLoop(points[hole[0]], outer, points, normal)) {
                best = i;
                bestArea = area;
            }
        });
        if (best >= 0) {
            result[best].push(hole);
        }
    }
    return result;
}

// Drops the vertices that only two faces share: they are part-way along
// the straight edge between those faces.  (Dropped from both faces, so
// that the faces' edges still match.)
function dropStraightVertices(faces) {
    const facesAt = new Map();
    faces.forEach((face, f) => {
        for (const loop of face.loops) {
            for (const v of loop) {
                if (!facesAt.has(v)) {
                    facesAt.set(v, new Set());
                }
                facesAt.get(v).add(f);
            }
        }
    });
    const drop = new Set();
    for (const [v, set] of facesAt) {
        if (set.size === 2) {
            drop.add(v);
        }
    }
    // A loop needs three corners: where dropping would leave fewer, its
    // vertices are kept (in every face), and the check made again
    let changed = true;
    while (changed) {
        changed = false;
        for (const face of faces) {
            for (const loop of face.loops) {
                if (loop.filter((v) => !drop.has(v)).length < 3) {
                    for (const v of loop) {
                        changed = (drop.delete(v) || changed);
                    }
                }
            }
        }
    }
    for (const face of faces) {
        face.loops = face.loops.map((loop) => loop.filter((v) => !drop.has(v)));
    }
}

// Moves each corner to where its faces' planes meet (by least squares,
// held gently to where it was, for corners where only nearly parallel
// planes meet)
function refineCorners(faces, points) {
    const planesAt = new Map();
    for (const face of faces) {
        for (const loop of face.loops) {
            for (const v of loop) {
                if (!planesAt.has(v)) {
                    planesAt.set(v, []);
                }
                planesAt.get(v).push(face);
            }
        }
    }
    const refined = points.map((p) => p.slice());
    const hold = 1e-9;
    for (const [v, list] of planesAt) {
        const p = points[v];
        // Sum of n nᵀ (plus the hold) and of n × offset (plus hold × p)
        const m = [[hold, 0, 0], [0, hold, 0], [0, 0, hold]];
        const b = [hold * p[0], hold * p[1], hold * p[2]];
        for (const face of list) {
            const n = face.normal;
            for (let r = 0; r < 3; r++) {
                for (let c = 0; c < 3; c++) {
                    m[r][c] += n[r] * n[c];
                }
                b[r] += n[r] * face.offset;
            }
        }
        const x = solve3(m, b);
        if ((x !== null) && (length(sub(x, p)) < MOST_MOVED)) {
            refined[v] = x;
        }
    }
    return refined;
}

// Checks that faces bound a closed solid: every edge is used once each way
// (by two faces).  Returns a list of problems (empty if none).
export function checkClosed(brep) {
    const count = new Map();
    for (const face of brep.faces) {
        for (const loop of face.loops) {
            for (let i = 0; i < loop.length; i++) {
                const key = String(loop[i]) + '>' + String(loop[(i + 1) % loop.length]);
                count.set(key, (count.get(key) || 0) + 1);
            }
        }
    }
    const problems = [];
    for (const [key, n] of count) {
        const [a, b] = key.split('>');
        if (n !== 1) {
            problems.push(`edge ${key} used ${n} times`);
        }
        if (count.get(b + '>' + a) !== 1) {
            problems.push(`edge ${key} has no partner`);
        }
    }
    return problems;
}
