// Unit tests of the 2D exports: the marking-out list (src/dt_export_text.js),
// the drawing sheet (src/dt_export_sheet.js), the Nodus SVG
// (src/dt_export_svg.js) and the DXF (src/dt_export_dxf.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { defaultDesign, normaliseDesign } from '../src/dt_model.js';
import { markingList } from '../src/dt_export_text.js';
import { sheetFor } from '../src/dt_export_sheet.js';
import { nodusSvg } from '../src/dt_export_svg.js';
import { dxf } from '../src/dt_export_dxf.js';

const close = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);

// The default design with some sections changed
function design(changes = {}) {
    const d = defaultDesign();
    for (const [section, values] of Object.entries(changes)) {
        if ((typeof values === 'object') && (values !== null)) {
            Object.assign(d[section], values);
        }
        else {
            d[section] = values;
        }
    }
    return normaliseDesign(d);
}

// The numbers on a line of the marking list ("Marks: 4.0, 29.0, ...")
const marks = (text, which = 0) => {
    const lines = text.split('\n').filter((l) => l.trim().startsWith('Marks:'));
    return lines[which].replace(/^.*Marks:/, '').split(',').map((v) => Number(v));
};

// ---------------------------------------------------------------------------
// The marking-out list

test('the marking list gives each element\'s position along the end line', () => {
    const text = markingList(design());
    assert.match(text, /Through dovetails, 1:7/);
    assert.match(text, /measured from the top edge/);
    assert.match(text, /Tail board: baseline 12\.0 from its end/);
    assert.match(text, /Pin 1 \(at the edge\): 0\.0 to 4\.0 \(4\.0 wide\)/);
    assert.match(text, /Tail 1: 4\.0 to 29\.0 \(25\.0 wide\)/);
    assert.deepEqual(marks(text), [4, 29, 33, 58, 62, 87, 91, 116]);
    // No baseline section unless asked for
    assert.doesNotMatch(text, /Along the tail board's baseline/);
});

test('measured from the bottom, the order and positions are reversed', () => {
    const text = markingList(design({ export: { from: 'bottom' } }));
    assert.match(text, /measured from the bottom edge/);
    const lines = text.split('\n');
    const first = lines.findIndex((l) => l.includes('Pin 5'));
    const last = lines.findIndex((l) => l.includes('Pin 1 '));
    assert.ok(first < last, 'the bottom pin comes first');
    // A layout that isn't symmetric shows the reversal: marks from the
    // bottom are the width less those from the top
    const elements = [
        { kind: 'pin', width: 10 }, { kind: 'tail', width: 30 }, { kind: 'pin', width: 5 },
        { kind: 'tail', width: 50 }, { kind: 'pin', width: 25 },
    ];
    const uneven = { layout: { mode: 'custom', symmetric: false, elements } };
    const top = marks(markingList(design({ ...uneven, export: { from: 'top' } })));
    const bottom = marks(markingList(design({ ...uneven, export: { from: 'bottom' } })));
    assert.deepEqual(top, [10, 40, 45, 95]);
    assert.deepEqual(bottom, top.map((m) => Number((120 - m).toFixed(1))).reverse());
});

test('the tail baseline positions are optional, and wider than at the end line', () => {
    const text = markingList(design({ export: { baseline: true } }));
    assert.match(text, /Along the tail board's baseline \(12\.0 from its end\)/);
    // The pins widen by 12/7 each side: the inner pins are 4 + 24/7 wide
    assert.match(text, /Pin 2: 27\.3 to 34\.7 \(7\.4 wide\)/);
    assert.deepEqual(marks(text, 1), [5.7, 27.3, 34.7, 56.3, 63.7, 85.3, 92.7, 114.3]);
});

test('the marking list notes lapped joints, lids and angled boxes', () => {
    const lapped = markingList(design({ joint: { style: 'lapped' } }));
    assert.match(lapped, /Lapped \(half-blind\) dovetails/);
    assert.match(lapped, /Lap: 3\.0/);
    const lid = markingList(design({ lid: { enabled: true } }));
    assert.match(lid, /Lid: saw cut from 30\.5 to 32\.5/);
    const hex = markingList(design({ box: { sides: 6 } }));
    assert.match(hex, /Corner: 120\.0° in plan/);
    assert.match(hex, /Pin board: its ends bevelled 30\.0° from square/);
});

// ---------------------------------------------------------------------------
// The drawing sheet

test('the sheet fits the drawing within margins, on whole millimetres', () => {
    const s = sheetFor(design());
    assert.equal(s.width % 5, 0);
    assert.equal(s.height % 5, 0);
    for (const shape of s.shapes) {
        for (const [x, y] of shape.points) {
            assert.ok((x >= 0) && (x <= s.width) && (y >= 0) && (y <= s.height), `${x}, ${y} on the sheet`);
        }
    }
    // The ids are unique
    const ids = [...s.shapes, ...s.lines, ...s.texts, ...s.dimensions].map((o) => o.id);
    assert.equal(new Set(ids).size, ids.length);
});

test('dimensions from the edge, as a chain, or none', () => {
    assert.deepEqual(sheetFor(design()).dimensions.map((d) => d.value), [4, 29, 33, 58, 62, 87, 91, 116, 120]);
    assert.deepEqual(sheetFor(design({ export: { dimensions: 'chain' } })).dimensions.map((d) => d.value),
        [4, 25, 4, 25, 4, 25, 4, 25, 4, 120]);
    assert.equal(sheetFor(design({ export: { dimensions: 'none' } })).dimensions.length, 0);
    // Each dimension's value is the distance between its ends
    for (const d of sheetFor(design()).dimensions) {
        close(Math.abs(d.to[0] - d.from[0]), d.value);
    }
});

// ---------------------------------------------------------------------------
// The Nodus SVG

// The attributes of every element with the given attribute (a simple
// scanner: the generated SVG is regular)
function attributeValues(svg, name) {
    const values = [];
    const pattern = new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)')`, 'g');
    for (const m of svg.matchAll(pattern)) {
        values.push((m[1] !== undefined) ? m[1] : m[2]);
    }
    return values;
}

const unescape = (v) => v.replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&amp;/g, '&');

test('the SVG is a Nodus drawing: page, layers and metadata', () => {
    const svg = nodusSvg(design({ name: 'Tea caddy <1> & "2"' }));
    assert.match(svg, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.match(svg, /xmlns:nodus="urn:nodus-draw:1"/);
    assert.match(svg, /<nodus:document version="1">\{[^<]*"generated":true/);
    assert.match(svg, /nodus:role="page"/);
    const s = sheetFor(design());
    assert.match(svg, new RegExp(`width="${s.width}mm" height="${s.height}mm"`));
    assert.equal((svg.match(/inkscape:groupmode="layer"/g) || []).length, 4);
    // The name is escaped
    assert.match(svg, /Tea caddy &lt;1&gt; &amp; "2"/);
    // Every id is unique
    const ids = attributeValues(svg, 'id');
    assert.equal(new Set(ids).size, ids.length);
});

test('the SVG\'s dimensions are Nodus dimensions anchored to the outlines', () => {
    const svg = nodusSvg(design());
    const dimensions = attributeValues(svg, 'nodus:dimension').map((v) => JSON.parse(unescape(v)));
    assert.equal(dimensions.length, 9);
    // The anchors each shape offers: "name fx fy; ..."
    const anchors = new Map();
    for (const m of svg.matchAll(/id="([^"]+)"[^>]*nodus:anchors="([^"]*)"/g)) {
        anchors.set(m[1], m[2].split(';').map((a) => a.trim().split(' ')[0]));
    }
    for (const d of dimensions) {
        assert.equal(d.measure, 'linear');
        assert.equal(d.orientation, 'horizontal');
        assert.equal(d.ends.length, 2);
        for (const end of d.ends) {
            assert.ok(end.anchor, 'each end is anchored');
            assert.ok(anchors.get(end.anchor.objectId).includes(end.anchor.anchor),
                `${end.anchor.objectId} has anchor ${end.anchor.anchor}`);
        }
    }
    // The values agree with the sheet's
    const values = dimensions.map((d) => Math.abs(d.ends[1].x - d.ends[0].x));
    assert.deepEqual(values, [4, 29, 33, 58, 62, 87, 91, 116, 120]);
});

test('the SVG has the dimensions as ordinary SVG too', () => {
    const svg = nodusSvg(design());
    // Each dimension's text, inside its group
    for (const value of ['4', '29', '116', '120']) {
        assert.match(svg, new RegExp(`>${value}</text>`));
    }
});

// ---------------------------------------------------------------------------
// The DXF

// The group code / value pairs of a DXF
function pairs(text) {
    const lines = text.split('\r\n');
    assert.equal(lines.pop(), '', 'ends with a line end');
    assert.equal(lines.length % 2, 0, 'an even number of lines');
    const result = [];
    for (let i = 0; i < lines.length; i += 2) {
        assert.match(lines[i], /^\s*-?\d+$/, `group code at line ${i + 1}`);
        result.push([Number(lines[i]), lines[i + 1]]);
    }
    return result;
}

test('the DXF is R12, with the drawing\'s layers and entities', () => {
    const text = dxf(design());
    const p = pairs(text);
    assert.deepEqual(p[p.length - 1], [0, 'EOF']);
    const version = p.findIndex(([c, v]) => ((c === 9) && (v === '$ACADVER')));
    assert.deepEqual(p[version + 1], [1, 'AC1009']);
    // The sections
    const sections = p.filter(([c, v], i) => ((c === 0) && (v === 'SECTION'))).length;
    assert.equal(sections, 3);
    // The layers
    const layers = [];
    for (let i = 0; i < p.length - 1; i++) {
        if ((p[i][0] === 0) && (p[i][1] === 'LAYER') && (p[i + 1][0] === 2)) {
            layers.push(p[i + 1][1]);
        }
    }
    assert.deepEqual(layers.sort(), ['DIMENSIONS', 'FOLD', 'HIDDEN', 'OUTLINES', 'SAW', 'TEXT']);
    // One polyline per shape, each closed and ended
    const s = sheetFor(design());
    const polylines = p.filter(([c, v]) => ((c === 0) && (v === 'POLYLINE'))).length;
    // (... and the projection symbol's cone)
    assert.equal(polylines, s.shapes.length + 1);
    assert.equal(p.filter(([c, v]) => ((c === 0) && (v === 'CIRCLE'))).length, 2);
    assert.equal(p.filter(([c, v]) => ((c === 0) && (v === 'SEQEND'))).length, polylines);
    // The dimension values are there as text
    const texts = p.filter(([c]) => (c === 1)).map(([, v]) => v);
    assert.ok(texts.includes('116'));
    assert.ok(texts.includes('120'));
});

test('hidden pins and tails are dashed in both exports (issue 20)', () => {
    const d = design({ joint: { style: 'secretMitre', lap: 3 } });
    // SVG: 4 tails and 3 pins, outlined in short dashes
    const svg = nodusSvg(d);
    assert.equal((svg.match(/stroke-dasharray="1\.5 1"/g) || []).length, 7);
    // DXF: each outline's sides are lines on the HIDDEN layer
    const p = pairs(dxf(d));
    let hiddenLines = 0;
    for (let i = 0; i < p.length - 1; i++) {
        if ((p[i][0] === 0) && (p[i][1] === 'LINE') && (p[i + 1][0] === 8) && (p[i + 1][1] === 'HIDDEN')) {
            hiddenLines += 1;
        }
    }
    assert.equal(hiddenLines, 7 * 4);
    // ... and through dovetails have none
    assert.ok(!/stroke-dasharray="1\.5 1"/.test(nodusSvg(design())));
});

test('the drawings carry the third-angle projection symbol (issue 28)', () => {
    for (const d of [design(), design({ boards: { width: 60, tailThickness: 4, pinThickness: 4 }, export: { dimensions: 'chain' } })]) {
        const s = sheetFor(d);
        const { circles, outline } = s.projection;
        // Two concentric circles, the small one half the size
        assert.equal(circles.length, 2);
        assert.equal(circles[0].cx, circles[1].cx);
        assert.equal(circles[1].r, circles[0].r / 2);
        // The cone's side view to their right, its small end (as tall as
        // the small circle) towards them, its large end as the large one
        const xs = outline.map(([x]) => x);
        const left = Math.min(...xs);
        const right = Math.max(...xs);
        assert.ok(left > (circles[0].cx + circles[0].r));
        const height = (x) => {
            const ys = outline.filter(([px]) => (Math.abs(px - x) < 1e-9)).map(([, y]) => y);
            return Math.max(...ys) - Math.min(...ys);
        };
        close(height(left), 2 * circles[1].r);
        close(height(right), 2 * circles[0].r);
        // On the page, in the bottom right, below every dimension
        assert.ok(right <= (s.width - 10));
        assert.ok(Math.max(...s.dimensions.map((x) => x.y)) < (circles[0].cy - circles[0].r));
        assert.ok((circles[0].cy + circles[0].r) < s.height);
        // ... captioned
        const caption = s.texts.find((x) => (x.id === 'projection'));
        assert.equal(caption.text, 'Third-angle projection');
        assert.ok(caption.y < s.height);
    }
    assert.match(nodusSvg(design()), /<g id="projection-symbol">(\s*<circle [^>]+>){2}/);
});

test('the page is wide enough for its title', () => {
    const s = sheetFor(design({ boards: { width: 30, tailThickness: 3, pinThickness: 3 } }));
    const subtitle = s.texts.find((x) => (x.id === 'subtitle'));
    assert.ok(s.width >= ((subtitle.text.length * subtitle.size * 0.5) + 30));
});

test('the DXF\'s text is ASCII, with other characters escaped', () => {
    const text = dxf(design({ name: 'Caddy °' }));
    assert.ok(/^[\x00-\x7f]*$/.test(text));
    assert.match(text, /\\U\+00B0/);
});

test('the export settings are read from files, with defaults for anything wrong', () => {
    assert.deepEqual(normaliseDesign({}).export, { from: 'top', baseline: false, dimensions: 'edge' });
    assert.deepEqual(normaliseDesign({ export: { from: 'bottom', baseline: true, dimensions: 'chain' } }).export,
        { from: 'bottom', baseline: true, dimensions: 'chain' });
    assert.deepEqual(normaliseDesign({ export: { from: 'left', baseline: 'yes', dimensions: 7 } }).export,
        { from: 'top', baseline: false, dimensions: 'edge' });
});
