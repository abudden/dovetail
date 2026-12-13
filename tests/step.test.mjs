// Tests of the STEP export: the faces made from the solids' triangles
// (src/dt_brep.js) and the file (src/dt_export_step.js).
//
// If the STEP Viewer (abudden/stepviewer) is checked out beside this
// repository (or STEPVIEWER names its directory), the files are also read
// back with its OpenCASCADE module, which checks them as a CAD program
// would; otherwise those tests are skipped.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { loadManifold } from '../src/dt_manifold.js';
import { solidsFor } from '../src/dt_solids.js';
import { normaliseDesign } from '../src/dt_model.js';
import { planarFaces, checkClosed } from '../src/dt_brep.js';
import { stepReal, stepString, designStep } from '../src/dt_export_step.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const occtScript = path.join(process.env.STEPVIEWER || path.join(here, '..', '..', 'stepviewer'), 'src', 'stepviewer_occt.js');
const haveOcct = existsSync(occtScript);

let wasm;
let occt = null;
before(async () => {
    wasm = await loadManifold();
    if (haveOcct) {
        const require = createRequire(import.meta.url);
        occt = await require(occtScript)({ print: () => {}, printErr: () => {} });
    }
});

// Designs covering the shapes the faces can take
const DESIGNS = {
    square: {},
    lapped: { joint: { style: 'lapped' } },
    secretMitre: { joint: { style: 'secretMitre' } },
    hopper: { box: { sides: 6, splay: 'both', splayAngle: 10 } },
    double: { double: { enabled: true } },
    lid: { lid: { enabled: true }, edges: { top: { treatment: 'mitre' } } },
};

const TIME = '2026-12-13T10:00:00';

// ---------------------------------------------------------------------------

test('numbers and text are written as STEP needs', () => {
    assert.equal(stepReal(0), '0.');
    assert.equal(stepReal(12), '12.');
    assert.equal(stepReal(-0.5), '-0.5');
    assert.equal(stepReal(1e-7), '1.E-7');
    assert.equal(stepReal(2.5e21), '2.5E21');
    assert.equal(stepReal(1 / 3), '0.333333333333333');
    assert.equal(stepString('Tea caddy'), '\'Tea caddy\'');
    assert.equal(stepString('Bob\'s box'), '\'Bob\'\'s box\'');
    assert.equal(stepString('a\\b'), '\'a\\\\b\'');
    assert.equal(stepString('caddy °'), '\'caddy \\X2\\00B0\\X0\\\'');
});

test('a cube has six square faces', () => {
    const cube = wasm.Manifold.cube([10, 20, 30]);
    const mesh = cube.getMesh();
    const brep = planarFaces(mesh.vertProperties, mesh.triVerts);
    cube.delete();
    assert.equal(brep.faces.length, 6);
    assert.ok(brep.faces.every((f) => ((f.loops.length === 1) && (f.loops[0].length === 4))));
    assert.deepEqual(checkClosed(brep), []);
});

test('a face with a hole has an outer loop and an inner one', () => {
    // A block with a square hole through it
    const block = wasm.Manifold.cube([30, 30, 10]);
    const hole = wasm.Manifold.cube([10, 10, 30]).translate([10, 10, -10]);
    const solid = block.subtract(hole);
    const mesh = solid.getMesh();
    const brep = planarFaces(mesh.vertProperties, mesh.triVerts);
    block.delete();
    hole.delete();
    solid.delete();
    // Top, bottom, four outside and four inside faces
    assert.equal(brep.faces.length, 10);
    const holed = brep.faces.filter((f) => (f.loops.length === 2));
    assert.equal(holed.length, 2);
    assert.deepEqual(checkClosed(brep), []);
});

test('every board\'s faces are flat, and bound a closed solid', () => {
    for (const [label, changes] of Object.entries(DESIGNS)) {
        for (const whole of [false, true]) {
            for (const s of solidsFor(wasm, normaliseDesign(changes), whole)) {
                const mesh = s.manifold.getMesh();
                s.manifold.delete();
                const brep = planarFaces(mesh.vertProperties, mesh.triVerts);
                assert.deepEqual(checkClosed(brep), [], `${label} ${s.name}`);
                // Every corner is in the plane of each of its faces
                for (const face of brep.faces) {
                    for (const v of face.loops.flat()) {
                        const p = brep.points[v];
                        const distance = ((p[0] * face.normal[0]) + (p[1] * face.normal[1]) + (p[2] * face.normal[2])) - face.offset;
                        assert.ok(Math.abs(distance) < 1e-9, `${label} ${s.name}: ${distance}`);
                    }
                }
            }
        }
    }
});

test('the STEP file: an assembly of named, coloured boards', () => {
    const design = normaliseDesign({ name: 'Tea caddy' });
    const text = designStep(wasm, design, false, 'Tea caddy.step', TIME);
    assert.match(text, /^ISO-10303-21;\nHEADER;/);
    assert.match(text, /FILE_SCHEMA\(\('AUTOMOTIVE_DESIGN \{ 1 0 10303 214 1 1 1 1 \}'\)\);/);
    assert.match(text, /FILE_NAME\('Tea caddy\.step','2026-12-13T10:00:00'/);
    assert.match(text, /END-ISO-10303-21;\n$/);
    assert.match(text, /SI_UNIT\(\.MILLI\.,\.METRE\.\)/);
    // The assembly and its two boards
    const products = [...text.matchAll(/PRODUCT\('([^']*)'/g)].map((m) => m[1]);
    assert.deepEqual(products, ['Tea caddy', 'Tail board', 'Pin board']);
    assert.equal((text.match(/NEXT_ASSEMBLY_USAGE_OCCURRENCE/g) || []).length, 2);
    assert.equal((text.match(/MANIFOLD_SOLID_BREP/g) || []).length, 2);
    // Colours: the two woods, each with its end grain
    assert.equal((text.match(/COLOUR_RGB/g) || []).length, 4);
    // Every entity referred to is defined
    const defined = new Set([...text.matchAll(/^#(\d+)=/gm)].map((m) => m[1]));
    for (const m of text.matchAll(/#(\d+)/g)) {
        assert.ok(defined.has(m[1]), `#${m[1]} is defined`);
    }
});

test('the whole box, and boards in more than one piece', () => {
    const whole = designStep(wasm, normaliseDesign({}), true, 'x.step', TIME);
    const products = [...whole.matchAll(/PRODUCT\('([^']*)'/g)].map((m) => m[1]);
    assert.deepEqual(products, ['Dovetail joint', 'Tail board', 'Tail board 2', 'Pin board', 'Pin board 2']);
    // A lid sawn off: each board is two solids
    const lid = designStep(wasm, normaliseDesign({ lid: { enabled: true } }), false, 'x.step', TIME);
    assert.equal((lid.match(/MANIFOLD_SOLID_BREP/g) || []).length, 4);
});

// ---------------------------------------------------------------------------
// Read back by OpenCASCADE (if available)

test('OpenCASCADE reads the files: the parts, their names, colours and volumes', { skip: !haveOcct && 'the STEP Viewer isn\'t checked out' }, () => {
    for (const [label, changes] of Object.entries(DESIGNS)) {
        for (const whole of [false, true]) {
            const design = normaliseDesign({ name: 'Box', ...changes });
            const volumes = solidsFor(wasm, design, whole).map((s) => {
                const v = s.manifold.volume();
                s.manifold.delete();
                return v;
            });
            occt.FS.writeFile('/test.step', designStep(wasm, design, whole, 'test.step', TIME));
            const result = occt.loadModel('/test.step', 'step', {});
            occt.FS.unlink('/test.step');
            assert.equal(result.success, true, `${label}: ${result.error}`);
            assert.equal(result.tree[0].name, 'Box');
            assert.equal(result.tree[0].children.length, volumes.length);
            assert.equal(result.parts[0].name, 'Tail board');
            // The tail board's colour (#e6c99a)
            const colour = result.parts[0].colour.slice(0, 3);
            assert.ok([0xe6, 0xc9, 0x9a].every((c, i) => (Math.abs((c / 255) - colour[i]) < 1e-3)), String(colour));
            // The same volume of wood
            const read = result.parts.reduce((sum, p) => (sum + occt.massProperties(p.entity).volume), 0);
            const made = volumes.reduce((sum, v) => (sum + v), 0);
            assert.ok(Math.abs(read - made) < (made * 1e-6), `${label}: ${read} != ${made}`);
        }
    }
});
