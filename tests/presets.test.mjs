// Unit tests of the presets (src/dt_presets.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { defaultDesign, normaliseDesign } from '../src/dt_model.js';
import { applyPreset, PRESETS } from '../src/dt_presets.js';
import { layoutFor } from '../src/dt_layout.js';

// The default design with boards of the given width
function boards(width) {
    const d = defaultDesign();
    d.boards.width = width;
    return normaliseDesign(d);
}

test('every preset makes a design without problems, for a range of widths', () => {
    for (const width of [40, 60, 90, 120, 200, 300]) {
        for (const p of PRESETS) {
            const d = applyPreset(boards(width), p.name);
            // (The boards are kept)
            assert.equal(d.boards.width, width, p.name);
            const warnings = layoutFor(d).warnings.map((w) => w.key);
            assert.deepEqual(warnings, [], `${p.name} at ${width} mm`);
        }
    }
});

test('the mitred edges preset mitres both edges (issue 57)', () => {
    const d = applyPreset(boards(120), 'mitredEdges');
    assert.equal(d.edges.top.treatment, 'mitre');
    assert.equal(d.edges.bottom.treatment, 'mitre');
    assert.equal(d.edges.top.mitreWidth, d.edges.bottom.mitreWidth);
});

test('the houndstooth preset alternates full and short pins, at any width (issue 57)', () => {
    // (60 mm: the issue's example, which gave three tails and no short pin)
    for (const width of [40, 60, 90, 120, 200, 300]) {
        const d = applyPreset(boards(width), 'houndstooth');
        const pins = d.layout.elements.filter((e) => (e.kind === 'pin'));
        const inner = pins.slice(1, -1);
        // An odd number of inner pins (an even number of tails), at least three
        assert.ok(inner.length >= 3, `${width} mm: ${inner.length} inner pins`);
        assert.equal(inner.length % 2, 1, `${width} mm`);
        // Full, short, full, ... full: never two short pins side by side
        inner.forEach((pin, k) => {
            const short = (pin.depth !== undefined);
            assert.equal(short, ((k % 2) === 1), `${width} mm, inner pin ${k + 1}`);
        });
    }
});

test('mitred and offset edges are 8 mm, or 6 mm on a narrow board', () => {
    for (const [width, expected] of [[60, 6], [79, 6], [80, 8], [120, 8], [300, 8]]) {
        const mitred = applyPreset(boards(width), 'mitredEdges');
        assert.equal(mitred.edges.top.mitreWidth, expected, `mitre at ${width} mm`);
        assert.equal(mitred.edges.bottom.mitreWidth, expected, `mitre at ${width} mm`);
        assert.equal(applyPreset(boards(width), 'offsetEdges').edges.top.offset, expected, `offset at ${width} mm`);
    }
    // ... and a new design's mitre and offset are 8 mm
    assert.equal(defaultDesign().edges.top.mitreWidth, 8);
    assert.equal(defaultDesign().edges.top.offset, 8);
});

