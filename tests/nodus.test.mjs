// Unit tests of the entry point Nodus Draw uses (src/dt_nodus.js): it
// recognises design files and draws them exactly as the Nodus SVG export
// does
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { defaultDesign, normaliseDesign, serialiseDesign, VERSION } from '../src/dt_model.js';
import { nodusSvg } from '../src/dt_export_svg.js';
import { isDesignFile, designToNodusSvg, DesignFileError, DESIGN_FORMAT, DESIGN_VERSION } from '../src/dt_nodus.js';

const close = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);

test('a saved design is recognised; other JSON and text are not', () => {
    assert.equal(isDesignFile(serialiseDesign(defaultDesign())), true);
    assert.equal(isDesignFile('{"format": "something-else", "version": 1}'), false);
    assert.equal(isDesignFile('[1, 2, 3]'), false);
    assert.equal(isDesignFile('null'), false);
    assert.equal(isDesignFile('not JSON'), false);
    // A newer version is still recognised (and then refused when opened)
    assert.equal(isDesignFile(JSON.stringify({ format: DESIGN_FORMAT, version: DESIGN_VERSION + 1 })), true);
});

test('a design file is drawn exactly as the Nodus SVG export draws the design', () => {
    const design = defaultDesign();
    design.name = 'Tea caddy';
    design.units = 'in';
    const text = serialiseDesign(design);
    assert.equal(designToNodusSvg(text), nodusSvg(normaliseDesign(design)));
    assert.match(designToNodusSvg(text), /<svg [^>]*xmlns:nodus="urn:nodus-draw:1"/);
});

test('only the fields that differ from the defaults are needed', () => {
    const svg = designToNodusSvg(JSON.stringify({ format: DESIGN_FORMAT, version: 1 }));
    assert.equal(svg, nodusSvg(normaliseDesign(defaultDesign())));
});

test('a file that is not a design, or is from a newer version, is refused with the reason', () => {
    const refused = (text, key) => assert.throws(() => designToNodusSvg(text), (e) => ((e instanceof DesignFileError) && (e.key === key)));
    refused('not JSON', 'file.error.notDesign');
    refused('{"format": "something-else", "version": 1}', 'file.error.notDesign');
    refused(JSON.stringify({ format: DESIGN_FORMAT, version: VERSION + 1 }), 'file.error.newer');
});

test('each board\'s dimensions from its edge open in Nodus as one ordinate dimension, attached to the outlines', () => {
    // (The default export: dimensions from the edge.)  Nodus reads a
    // dimension from its nodus:dimension description: an ordinate set has
    // its datum and first position in "ends" and the rest in "points"
    const read = (svg) => [...svg.matchAll(/nodus:dimension='([^']*)'/g)].map((m) => JSON.parse(m[1].replace(/&apos;/g, '\'').replace(/&lt;/g, '<').replace(/&amp;/g, '&')));
    // (Besides the boards' thicknesses on the edge views, issue 62)
    const sets = read(designToNodusSvg(serialiseDesign(defaultDesign()))).filter((d) => (d.measure === 'ordinate'));
    assert.equal(sets.length, 1);
    const set = sets[0];
    assert.equal(set.measure, 'ordinate');
    assert.ok(['horizontal', 'vertical'].includes(set.orientation));
    assert.equal(set.ends.length, 2);
    assert.ok(Array.isArray(set.points) && (set.points.length > 0));
    for (const end of set.ends.concat(set.points)) {
        assert.equal(typeof end.x, 'number');
        assert.equal(typeof end.y, 'number');
        assert.equal(typeof end.anchor.objectId, 'string');
        assert.equal(typeof end.anchor.anchor, 'string');
    }
    assert.equal(typeof set.offset, 'number');
    // In ISO 129's style, as Nodus draws new ordinate sets: an arrowhead
    // at each position, the datum circled, its 0 not shown
    assert.equal(set.arrow, 'triangle');
    assert.equal(set.hideZero, true);
    // (issue 38) An inch design's values are its own texts, one for each
    // position, the datum's first
    const design = defaultDesign();
    design.boards.units = 'in';
    const [inches] = read(designToNodusSvg(serialiseDesign(design))).filter((d) => (d.measure === 'ordinate'));
    assert.equal(inches.texts.length, inches.ends.length + inches.points.length);
    assert.ok(inches.texts.every((text) => (typeof text === 'string')));
    // With a reference edge offset (issue 58), the pin board's too, from
    // its own edge: two sets, the pin board's above it (offset negative)
    const offset = defaultDesign();
    Object.assign(offset.layout, { edges: 'tails', tails: 5, pinWidth: 5 });
    offset.edges.top = { treatment: 'offset', offsetBoard: 'tail', offset: 9.5, mitreWidth: 6 };
    const two = read(designToNodusSvg(serialiseDesign(offset))).filter((d) => (d.measure === 'ordinate'));
    assert.equal(two.length, 2);
    assert.deepEqual(two.map((s) => Math.sign(s.offset)).sort(), [-1, 1]);
    // (Issue 62) The boards' thicknesses on the edge views: aligned
    // dimensions, attached to the edge views' outlines
    const thicknesses = read(designToNodusSvg(serialiseDesign(defaultDesign()))).filter((d) => (d.orientation === 'aligned'));
    assert.equal(thicknesses.length, 4);
    for (const t of thicknesses) {
        assert.equal(t.measure, 'linear');
        assert.ok(t.ends.every((end) => (typeof end.anchor.objectId === 'string')));
        close(Math.hypot(t.ends[1].x - t.ends[0].x, t.ends[1].y - t.ends[0].y), 12, 1e-3);
    }
});

test('each dimension end is exactly where its anchor point is, as Nodus finds it (an edge at 120 not measured as 119.9)', () => {
    // A layout whose tail board's face is 135.532 wide, its far edge at
    // 120 from the near one: an anchor at 0.885 of it (to 3 places) was
    // 0.054 short, and Nodus showed 119.9
    const design = defaultDesign();
    Object.assign(design.boards, { width: 120, tailLength: 100, pinLength: 100 });
    design.joint.angle = { kind: 'ratio', ratio: 6 };
    Object.assign(design.layout, { mode: 'custom', edges: 'tails', tails: 5, pinWidth: 2, edgeWidth: 6, symmetric: true });
    design.layout.elements = [];
    for (let k = 0; k < 5; k++) {
        if (k > 0) {
            design.layout.elements.push({ kind: 'pin', width: 2, locked: false });
        }
        design.layout.elements.push({ kind: 'tail', width: 20, locked: false });
    }
    design.edges.top = { treatment: 'mitre', mitreWidth: 6, offsetBoard: 'tail', offset: 6 };
    design.edges.bottom = { treatment: 'mitre', mitreWidth: 6, offsetBoard: 'tail', offset: 6 };
    for (const dimensions of ['edge', 'chain']) {
        design.export.dimensions = dimensions;
        const svg = designToNodusSvg(serialiseDesign(design));
        // Each shape's box (from its path, as written) and anchor points
        const shapes = new Map();
        for (const m of svg.matchAll(/<path id="([^"]+)" d="([^"]+)"[^>]*nodus:anchors="([^"]*)"/g)) {
            const numbers = m[2].match(/-?[0-9.]+/g).map(Number);
            const xs = numbers.filter((v, i) => ((i % 2) === 0));
            const ys = numbers.filter((v, i) => ((i % 2) === 1));
            const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
            const anchors = new Map(m[3].split(';').map((a) => a.trim().split(' ')).map(([id, fx, fy]) => [id, { x: box.x + (Number(fx) * box.w), y: box.y + (Number(fy) * box.h) }]));
            shapes.set(m[1], anchors);
        }
        let checked = 0;
        for (const m of svg.matchAll(/nodus:dimension='([^']*)'/g)) {
            const d = JSON.parse(m[1].replace(/&apos;/g, '\'').replace(/&lt;/g, '<').replace(/&amp;/g, '&'));
            for (const end of d.ends.concat(d.points || [])) {
                if (!end.anchor) {
                    continue;
                }
                const at = shapes.get(end.anchor.objectId).get(end.anchor.anchor);
                assert.ok(Math.abs(at.x - end.x) < 1e-6, `${dimensions}: ${end.anchor.objectId} ${end.anchor.anchor} at ${at.x}, not ${end.x}`);
                assert.ok(Math.abs(at.y - end.y) < 1e-6);
                checked += 1;
            }
        }
        assert.ok(checked > 10);
    }
});
