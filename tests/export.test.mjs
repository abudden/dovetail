// Unit tests of the 2D exports: the marking-out list (src/dt_export_text.js),
// the drawing sheet (src/dt_export_sheet.js), the Nodus SVG
// (src/dt_export_svg.js) and the DXF (src/dt_export_dxf.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { defaultDesign, normaliseDesign, scaleRatio } from '../src/dt_model.js';
import { markingList } from '../src/dt_export_text.js';
import { sheetFor, paperFor, scaleText, scalesFor, PAPER_SIZES, dimensionParts, dimensionTextAt, ordinateRows } from '../src/dt_export_sheet.js';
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
    assert.match(text, /Through dovetails, 1:8/);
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
    // The pins widen by 12/8 each side: the inner pins are 4 + 24/8 wide
    assert.match(text, /Pin 2: 27\.5 to 34\.5 \(7\.0 wide\)/);
    assert.deepEqual(marks(text, 1), [5.5, 27.5, 34.5, 56.5, 63.5, 85.5, 92.5, 114.5]);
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
    const s = sheetFor(design(), 'fit');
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
    // (A chain's: the dimensions from the edge, in a single row, are
    // plain lines and text: see below)
    const svg = nodusSvg(design({ export: { dimensions: 'chain' } }));
    // (Not the boards' thicknesses, aligned dimensions on the edge views:
    // see below)
    const dimensions = attributeValues(svg, 'nodus:dimension').map((v) => JSON.parse(unescape(v)))
        .filter((d) => (d.orientation !== 'aligned'));
    assert.equal(dimensions.length, 10);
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
    assert.deepEqual(values, [4, 25, 4, 25, 4, 25, 4, 25, 4, 120]);
});

test('the SVG has the dimensions as ordinary SVG too', () => {
    const svg = nodusSvg(design({ export: { dimensions: 'chain' } }));
    // Each dimension's text, inside its group
    for (const value of ['4', '25', '120']) {
        assert.match(svg, new RegExp(`>${value}</text>`));
    }
});

test('dimensions from the edge are in a single row, as the 2D view has them', () => {
    // From the top edge: each mark's distance from it, centred on the
    // mark beyond one line (the sides of each pin, 4 mm apart at full
    // size, too close for both values in one row: two rows of values)
    const s = sheetFor(design(), 'fit');
    assert.ok(s.dimensions.every((d) => d.ordinate));
    assert.equal(new Set(s.dimensions.map((d) => d.y)).size, 1);
    assert.equal(new Set(s.dimensions.map((d) => d.textY)).size, 2);
    const top = s.dimensions[0].from[0];
    const line = s.dimensions[0].y;
    let bars = 0;
    let circles = 0;
    for (const d of s.dimensions) {
        const p = dimensionParts(d);
        // ... measured from the top edge (the drawing's left)
        close(d.from[0], top);
        close(d.to[0] - top, d.value);
        // Centred on its mark, beyond the line (below it, away from the
        // drawing)
        close(p.text.x, d.to[0]);
        assert.ok(p.text.y > (line + 2));
        // In ISO 129's style, as Nodus draws ordinate sets: an arrowhead
        // at the mark, pointing away from the edge, on a line from the
        // edge to it (stopping under the arrowhead); the mark's extension
        // line reaches the line
        assert.equal(p.arrows.length, 1);
        close(p.arrows[0][0][0], d.to[0]);
        close(p.arrows[0][0][1], line);
        assert.ok(p.arrows[0][1][0] < d.to[0]);
        assert.equal(p.lines.length, 1);
        close(p.lines[0][0][0], top);
        assert.ok((p.lines[0][1][0] < d.to[0]) && (p.lines[0][1][0] > p.arrows[0][1][0] - 1e-9));
        assert.ok(p.extensions.some(([a, b]) => ((Math.abs(a[0] - d.to[0]) < 1e-9) && (b[1] > line))));
        bars += p.bars.length;
        circles += p.circles.length;
    }
    // No bars; the edge (the datum) marked by one small circle on the line
    assert.equal(bars, 0);
    assert.equal(circles, 1);
    const p = dimensionParts(s.dimensions[0]);
    close(p.circles[0].cx, top);
    close(p.circles[0].cy, line);
    // In the SVG: one Nodus ordinate dimension, its datum the top edge and
    // a position at each mark (each attached to a shape's corner), its row
    // where the sheet's line is; drawn with plain lines and text too
    const svg = nodusSvg(design());
    const sets = attributeValues(svg, 'nodus:dimension').map((v) => JSON.parse(unescape(v)))
        .filter((d) => (d.measure === 'ordinate'));
    assert.equal(sets.length, 1);
    const set = sets[0];
    assert.equal(set.measure, 'ordinate');
    assert.equal(set.orientation, 'horizontal');
    assert.equal(set.arrow, 'triangle');
    // (The datum's 0 not shown, as Nodus's new sets)
    assert.equal(set.hideZero, true);
    const positions = set.ends.concat(set.points);
    assert.equal(positions.length, s.dimensions.length + 1);
    const anchors = new Map();
    for (const m of svg.matchAll(/id="([^"]+)"[^>]*nodus:anchors="([^"]*)"/g)) {
        anchors.set(m[1], m[2].split(';').map((a) => a.trim().split(' ')[0]));
    }
    for (const end of positions) {
        assert.ok(end.anchor, 'each position is anchored');
        assert.ok(anchors.get(end.anchor.objectId).includes(end.anchor.anchor));
    }
    // (Nodus works out each value from the positions: the mark's distance
    // from the datum, at the page's scale)
    const page = sheetFor(design());
    const values = positions.slice(1).map((e) => Math.round((e.x - positions[0].x) * page.scale * 10) / 10);
    assert.deepEqual(values, page.dimensions.map((d) => Math.round(d.value * 10) / 10));
    assert.ok(!('texts' in set));
    for (const value of ['4', '29', '116', '120']) {
        assert.match(svg, new RegExp(`>${value}</text>`));
    }
    // Values too close together stagger onto a second row
    assert.deepEqual(ordinateRows([0, 3, 7, 30], [5, 5, 5, 5]), [0, 1, 0, 0]);
    assert.deepEqual(ordinateRows([0, 2, 4], [5, 5, 5]), [0, 1, 2]);
    assert.deepEqual(ordinateRows([30, 7, 3, 0], [5, 5, 5, 5]), [0, 0, 1, 0]);
    // A wide board on A4 (which used to need two stacks of rows, and a
    // smaller scale)
    const wide = sheetFor(design({ boards: { width: 300 } }));
    assert.equal(wide.scale, 2);
    assert.ok(Math.max(...wide.dimensions.map((d) => (d.textY - d.y))) < 10);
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
    // The projection symbol's two circles, and the circle marking each
    // ordinate dimension's datum (one board's, from the edge), on DIMENSIONS
    const circleLayers = [];
    for (let i = 0; i < p.length - 1; i++) {
        if ((p[i][0] === 0) && (p[i][1] === 'CIRCLE') && (p[i + 1][0] === 8)) {
            circleLayers.push(p[i + 1][1]);
        }
    }
    assert.deepEqual(circleLayers.sort(), ['DIMENSIONS', 'TEXT', 'TEXT']);
    // An arrowhead (a SOLID) at each ordinate position, as in the SVG
    const solids = p.filter(([c, v]) => ((c === 0) && (v === 'SOLID'))).length;
    assert.ok(solids >= s.dimensions.filter((d) => d.ordinate).length);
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
    const designs = [design(), design({ boards: { width: 60, tailThickness: 4, pinThickness: 4 }, export: { dimensions: 'chain' } })];
    for (const [d, page] of designs.flatMap((x) => [[x, 'fit'], [x, 'A4']])) {
        const s = sheetFor(d, page);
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
        // On the page, in the bottom right: on a page sized to fit, below
        // every dimension; on paper (issue 37), in the corner, clear of
        // them (beside or below)
        assert.ok(right <= (s.width - 10));
        const top = circles[0].cy - circles[0].r;
        const lowest = Math.max(...s.dimensions.map((x) => x.y));
        if (page === 'fit') {
            assert.ok(lowest < top);
        }
        else {
            const rightmost = Math.max(...s.dimensions.flatMap((x) => [x.from[0], x.to[0]]));
            assert.ok((lowest < top) || (rightmost < (circles[0].cx - circles[0].r)));
            close(right, s.width - 10);
        }
        assert.ok((circles[0].cy + circles[0].r) < s.height);
        // ... captioned
        const caption = s.texts.find((x) => (x.id === 'projection'));
        assert.equal(caption.text, 'Third-angle projection');
        assert.ok(caption.y < s.height);
    }
    assert.match(nodusSvg(design()), /<g id="projection-symbol">(\s*<circle [^>]+>){2}/);
});

test('the page is wide enough for its title', () => {
    const s = sheetFor(design({ boards: { width: 30, tailThickness: 3, pinThickness: 3 } }), 'fit');
    const subtitle = s.texts.find((x) => (x.id === 'subtitle'));
    assert.ok(s.width >= ((subtitle.text.length * subtitle.size * 0.5) + 30));
});

test('the DXF\'s text is ASCII, with other characters escaped', () => {
    const text = dxf(design({ name: 'Caddy °' }));
    assert.ok(/^[\x00-\x7f]*$/.test(text));
    assert.match(text, /\\U\+00B0/);
});

test('the export settings are read from files, with defaults for anything wrong', () => {
    const defaults = { from: 'top', baseline: false, dimensions: 'edge', page: 'A4', orientation: 'landscape', scale: 'reduce', customScale: '3:1' };
    assert.deepEqual(normaliseDesign({}).export, defaults);
    assert.deepEqual(normaliseDesign({ export: { from: 'bottom', baseline: true, dimensions: 'chain', page: 'letter', orientation: 'portrait', scale: 'custom', customScale: ' 1 : 2.50 ' } }).export,
        { from: 'bottom', baseline: true, dimensions: 'chain', page: 'letter', orientation: 'portrait', scale: 'custom', customScale: '1:2.5' });
    assert.deepEqual(normaliseDesign({ export: { from: 'left', baseline: 'yes', dimensions: 7, page: 'B5', orientation: 'sideways', scale: 2, customScale: '0:1' } }).export,
        defaults);
});

// ---------------------------------------------------------------------------
// Page sizes and scales (issue 37)

// Every point of a sheet's drawing (shapes, lines, dimension ends)
const sheetPoints = (s) => [
    ...s.shapes.flatMap((x) => x.points),
    ...s.lines.flatMap((x) => x.points),
    ...s.dimensions.flatMap((x) => [x.from, x.to, [x.from[0], x.y]]),
];

test('the SVG\'s page is A4 landscape at full size by default (issue 37)', () => {
    const d = design();
    assert.equal(d.export.page, 'A4');
    assert.equal(d.export.orientation, 'landscape');
    const s = sheetFor(d);
    assert.equal(s.width, 297);
    assert.equal(s.height, 210);
    assert.equal(s.scale, 1);
    assert.ok(s.fits);
    // At full size, the drawing is as on a page sized to fit, only moved
    const fit = sheetFor(d, 'fit');
    const a = s.shapes[0].points;
    const b = fit.shapes[0].points;
    close(a[1][0] - a[0][0], b[1][0] - b[0][0]);
    close(a[1][1] - a[0][1], b[1][1] - b[0][1]);
    // ... within the page's margins
    for (const [x, y] of sheetPoints(s)) {
        assert.ok((x >= 10) && (x <= (s.width - 10)) && (y >= 10) && (y <= (s.height - 10)), `${x}, ${y} on the page`);
    }
    // ... says it's full size, and the SVG has no scale
    assert.match(s.texts.find((x) => (x.id === 'subtitle')).text, /millimetres, full size$/);
    assert.equal(s.texts.find((x) => (x.id === 'scale')), undefined);
    const svg = nodusSvg(d);
    assert.match(svg, /width="297mm" height="210mm" viewBox="0 0 297 210"/);
    assert.ok(!/nodus:scale=/.test(svg));
});

test('a drawing too big for the page is made smaller, at the first scale that fits (issue 37)', () => {
    // A wide board on A4 landscape, then portrait (narrower still)
    const wide = design({ boards: { width: 300 } });
    const s = sheetFor(wide);
    assert.equal(s.scale, 2);
    assert.ok(s.fits);
    assert.equal(sheetFor(wide, 'A3').scale, 2);
    assert.equal(sheetFor(wide, 'A0').scale, 1);
    // The geometry is made smaller by the scale, but the dimensions'
    // values are the real sizes
    const fit = sheetFor(wide, 'fit');
    const a = s.shapes[0].points;
    const b = fit.shapes[0].points;
    close((a[2][1] - a[0][1]) * 2, b[2][1] - b[0][1]);
    assert.deepEqual(s.dimensions.map((x) => x.value), fit.dimensions.map((x) => x.value));
    for (const x of s.dimensions) {
        close(Math.abs(x.to[0] - x.from[0]) * 2, x.value);
    }
    // ... and still on the page
    for (const [x, y] of sheetPoints(s)) {
        assert.ok((x >= 10) && (x <= (s.width - 10)) && (y >= 10) && (y <= (s.height - 10)), `${x}, ${y} on the page`);
    }
    // The text isn't made smaller
    assert.equal(s.textSize, fit.textSize);
    // Changing the orientation can change the scale
    const portrait = design({ boards: { width: 300 }, export: { orientation: 'portrait' } });
    assert.equal(sheetFor(portrait).scale, 5);
    assert.equal(sheetFor(portrait).width, 210);
});

test('the drawing\'s scale: the largest that fits, enlarging too, or a scale chosen (issue 75)', () => {
    // The settings as the scales tried
    assert.deepEqual(scalesFor('reduce'), [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]);
    assert.deepEqual(scalesFor('largest').slice(0, 4), [0.1, 0.2, 0.5, 1]);
    assert.deepEqual(scalesFor('2:1'), [0.5]);
    assert.deepEqual(scalesFor('1:5'), [5]);
    assert.equal(scaleText(0.5), '2:1');
    // A small joint: full size by default; enlarged to fill A4 when the
    // largest scale is asked for
    const small = { boards: { width: 40, tailThickness: 6, pinThickness: 6 } };
    assert.equal(sheetFor(design(small)).scale, 1);
    const largest = sheetFor(design({ ...small, export: { scale: 'largest' } }));
    assert.ok(largest.scale < 1);
    assert.ok(largest.fits);
    // ... the largest: the next larger doesn't fit
    const next = scalesFor('largest')[scalesFor('largest').indexOf(largest.scale) - 1];
    assert.ok(next !== undefined);
    assert.equal(sheetFor(design({ ...small, export: { scale: 'largest' } }), 'A4', String(1 / next) + ':1').fits, false);
    // ... the geometry made larger by the scale; the values the real sizes
    const fit = sheetFor(design(small), 'fit');
    const a = largest.dimensions;
    for (const x of a) {
        close(Math.abs(x.to[0] - x.from[0]) * largest.scale, x.value);
    }
    assert.deepEqual(a.map((x) => x.value), fit.dimensions.map((x) => x.value));
    // ... said in the title, and given to Nodus
    const svg = nodusSvg(design({ ...small, export: { scale: 'largest' } }));
    assert.match(svg, new RegExp(`nodus:scale="${largest.scale}"`));
    assert.ok(largest.texts.some((x) => x.text.includes(scaleText(largest.scale))));
    // A scale chosen is used whether it fits or not
    assert.equal(sheetFor(design({ ...small, export: { scale: '2:1' } })).scale, 0.5);
    const tooBig = sheetFor(design({ boards: { width: 300 }, export: { scale: '1:1' } }));
    assert.equal(tooBig.scale, 1);
    assert.equal(tooBig.fits, false);
    // ... and on a page sized to fit, which is otherwise full size
    assert.equal(sheetFor(design({ ...small, export: { scale: '2:1' } }), 'fit').scale, 0.5);
    assert.equal(sheetFor(design({ ...small, export: { scale: 'largest' } }), 'fit').scale, 1);
    // The DXF is always full size
    const dxfText = dxf(design({ ...small, export: { scale: '2:1' } }));
    assert.equal(dxfText, dxf(design(small)));
    // A ratio typed in ('custom'): any, from 50:1 to 1:1000
    assert.equal(scaleRatio('3:1'), 1 / 3);
    assert.equal(scaleRatio(' 1 : 2.5 '), 2.5);
    for (const bad of ['3:', '3', '3:0', '0:1', '-1:2', '1:2:3', 'a:b', '100:1', '1:2000', '']) {
        assert.equal(scaleRatio(bad), null, bad);
    }
    assert.equal(scaleRatio('50:1'), 1 / 50);
    assert.equal(scaleRatio('1:1000'), 1000);
    const three = sheetFor(design({ ...small, export: { scale: 'custom', customScale: '3:1' } }));
    close(three.scale, 1 / 3);
    assert.equal(scaleText(three.scale), '3:1');
    assert.match(nodusSvg(design({ ...small, export: { scale: 'custom', customScale: '3:1' } })), /nodus:scale="0.333"/);
    // (The ratio is kept when another scale is chosen, and used only for 'custom')
    assert.equal(sheetFor(design({ ...small, export: { scale: 'reduce', customScale: '3:1' } })).scale, 1);
    // An unknown setting is the default
    assert.equal(normaliseDesign({ ...defaultDesign(), export: { ...defaultDesign().export, scale: '3:7' } }).export.scale, 'reduce');
});

test('a drawing at a scale says so, and Nodus is given the scale (issue 37)', () => {
    const d = design({ boards: { width: 300 } });
    const s = sheetFor(d);
    const note = s.texts.find((x) => (x.id === 'scale'));
    assert.equal(note.text, 'Scale 1:2');
    assert.equal(note.anchor, 'end');
    assert.ok(note.x <= s.width);
    assert.match(s.texts.find((x) => (x.id === 'subtitle')).text, /millimetres, scale 1:2$/);
    // Nodus's page scale: drawing millimetres per page millimetre
    const svg = nodusSvg(d);
    assert.match(svg, /nodus:role="page"[^>]*nodus:scale="2"/);
    // ... and the dimensions' own text is the real size
    assert.match(svg, />300<\/text>/);
    // The scales are written as Nodus writes them
    assert.equal(scaleText(1), '1:1');
    assert.equal(scaleText(20), '1:20');
    assert.equal(scaleText(1000), '1:1000');
    assert.equal(scaleText(0.5), '2:1');
});

test('"Fit drawing" sizes the page to the drawing at full size; the DXF always does (issue 37)', () => {
    const d = design({ boards: { width: 300 }, export: { page: 'fit' } });
    const s = sheetFor(d);
    assert.equal(s.scale, 1);
    assert.equal(s.width % 5, 0);
    assert.ok(s.width > 297);
    assert.ok(!/nodus:scale=/.test(nodusSvg(d)));
    // The DXF is at full size whatever the page
    const onA4 = design({ boards: { width: 300 } });
    const text = dxf(onA4);
    assert.equal(text, dxf(d));
});

test('the paper sizes are the ISO A sizes and US Letter, either way round (issue 37)', () => {
    assert.deepEqual(Object.keys(PAPER_SIZES), ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'letter']);
    assert.deepEqual(paperFor('A4', 'portrait'), { width: 210, height: 297 });
    assert.deepEqual(paperFor('A3', 'landscape'), { width: 420, height: 297 });
    assert.deepEqual(paperFor('letter', 'landscape'), { width: 279.4, height: 215.9 });
    assert.equal(paperFor('fit', 'landscape'), null);
    // Every size gives a sheet of that size, with the projection symbol
    // and the title on it
    for (const page of Object.keys(PAPER_SIZES)) {
        for (const orientation of ['landscape', 'portrait']) {
            const s = sheetFor(design({ export: { page, orientation } }));
            const paper = paperFor(page, orientation);
            assert.equal(s.width, paper.width);
            assert.equal(s.height, paper.height);
            const right = Math.max(...s.projection.outline.map(([x]) => x));
            assert.ok(right <= (s.width - 10), `${page} ${orientation}: the symbol on the page`);
            assert.ok((s.projection.circles[0].cy + s.projection.circles[0].r) <= (s.height - 10));
            // (A6 landscape is too small for the default joint's text and
            // dimensions at any scale: the drawing is still made small)
            if (s.fits) {
                for (const [x, y] of sheetPoints(s)) {
                    assert.ok((x >= 0) && (x <= s.width) && (y >= 0) && (y <= s.height), `${page} ${orientation}: ${x}, ${y}`);
                }
            }
            else {
                assert.ok(s.scale > 1);
            }
        }
    }
});

test('on paper, the title is fitted to the page\'s width (issue 37)', () => {
    const s = sheetFor(design({ name: 'A rather long name for a small box of dovetails', export: { page: 'A5', orientation: 'portrait' } }));
    const room = s.width - 20;
    for (const text of s.texts.filter((x) => x.id.startsWith('subtitle'))) {
        assert.ok((text.text.length * text.size * 0.5) <= room, text.text);
    }
    assert.ok(s.texts.filter((x) => x.id.startsWith('subtitle')).length > 1);
    const title = s.texts.find((x) => (x.id === 'title'));
    assert.ok(title.size < 5);
});

// ---------------------------------------------------------------------------
// Short dimensions

test('a dimension too short for its text has it outside, as Nodus draws it', () => {
    // In a chain: the 4 mm half pin is too short; its text goes before
    // the left end (at the drawing's edge), the tails' between their ends
    const chain = { dimensions: 'chain' };
    const s = sheetFor(design({ export: chain }), 'fit');
    const [first, ...rest] = s.dimensions;
    assert.equal(first.value, 4);
    assert.equal(first.outside, 'before');
    assert.ok(rest.filter((d) => (d.value > 4)).every((d) => (d.outside === null)));
    const p = dimensionParts(first);
    const left = Math.min(first.from[0], first.to[0]);
    const right = Math.max(first.from[0], first.to[0]);
    // The text before the left end, centred on the line
    assert.ok(p.text.x < (left - 2.5));
    assert.ok(Math.abs(p.text.y - first.y) < 2);
    // Arrowheads pointing in at each end, from outside
    const [nearHead, farHead] = p.arrows;
    assert.equal(nearHead[0][0], left);
    assert.ok(nearHead[1][0] < left);
    assert.equal(farHead[0][0], right);
    assert.ok(farHead[1][0] > right);
    // ... the line between the ends, and both ends barred
    assert.deepEqual(p.lines[0], [[left, first.y], [right, first.y]]);
    assert.equal(p.bars.length, 2);
    // Nodus is told where the text is: textAt, from the line's middle
    const at = dimensionTextAt(first);
    assert.ok(at < (-(right - left) / 2));
    close((left + right) / 2 + at, p.text.x);
    const svg = nodusSvg(design({ export: { page: 'fit', ...chain } }));
    assert.match(svg, new RegExp(`"textAt":${String(Number(at.toFixed(3))).replace('.', '\\.')}`));
    assert.equal((svg.match(/"textAt"/g) || []).length, 5);
    // The last half pin is at the drawing's right, so its text goes after
    // its right end
    const b = { dimensions: s.dimensions.filter((d) => (d.value === 4)).slice(-1) };
    assert.equal(b.dimensions[0].value, 4);
    assert.equal(b.dimensions[0].outside, 'after');
    const q = dimensionParts(b.dimensions[0]);
    assert.ok(q.text.x > (Math.max(b.dimensions[0].from[0], b.dimensions[0].to[0]) + 2.5));
    assert.ok(dimensionTextAt(b.dimensions[0]) > 0);
});

test('in a chain, the short dimensions have a row of their own', () => {
    const s = sheetFor(design({ export: { dimensions: 'chain' } }), 'fit');
    const rows = [...new Set(s.dimensions.map((d) => d.y))].sort((a, b) => (a - b));
    assert.equal(rows.length, 3);
    const pins = s.dimensions.filter((d) => (d.value === 4));
    const tails = s.dimensions.filter((d) => (d.value === 25));
    assert.ok(pins.every((d) => ((d.y === rows[0]) && (d.outside !== null))));
    assert.ok(tails.every((d) => ((d.y === rows[1]) && (d.outside === null))));
    assert.equal(s.dimensions.find((d) => (d.value === 120)).y, rows[2]);
    // The first half pin's text before it; the rest after
    assert.deepEqual(pins.map((d) => d.outside), ['before', 'after', 'after', 'after', 'after']);
    // With nothing short, one row and the overall width below
    const wide = sheetFor(design({ boards: { width: 300 }, layout: { mode: 'ends', pinWidth: 12, edgeWidth: 12 }, export: { dimensions: 'chain' } }), 'fit');
    assert.ok(wide.dimensions.every((d) => (d.outside === null)));
    assert.equal(new Set(wide.dimensions.map((d) => d.y)).size, 2);
});

test('offset edges: the marking list and the drawing give each board from its own edge (issue 58)', () => {
    // The tail board 9.5 wider at the top, with tails at the edges (on
    // 129.5 stock, so that the joint is 120 wide: issue 69)
    const offset = { treatment: 'offset', offsetBoard: 'tail', offset: 9.5, mitreWidth: 6 };
    const d = normaliseDesign({ ...design({ boards: { width: 129.5 }, layout: { edges: 'tails', tails: 5, pinWidth: 5 } }), edges: { top: offset, bottom: defaultDesign().edges.bottom } });
    const text = markingList(d);
    assert.match(text, /on each board from its own edge/);
    assert.match(text, /Along the end line on the tail board/);
    assert.match(text, /Along the end line on the pin board/);
    // On the tail board, its edge tail runs on to its own edge
    assert.match(text, /Tail 1 \(at the edge\): 0\.0 to 29\.5 \(29\.5 wide\)/);
    assert.match(text, /Pin 1: 29\.5 to 34\.5/);
    assert.deepEqual(marks(text, 0), [9.5, 29.5, 34.5, 54.5, 59.5, 79.5, 84.5, 104.5, 109.5]);
    // On the pin board, from its own edge
    assert.match(text, /Tail 1 \(at the edge\): 0\.0 to 20\.0 \(20\.0 wide\)/);
    assert.deepEqual(marks(text, 1), [20, 25, 45, 50, 70, 75, 95, 100]);
    // Not offset at the edge measured from: one list, as before
    const bottom = markingList(normaliseDesign({ ...d, export: { ...d.export, from: 'bottom' } }));
    assert.doesNotMatch(bottom, /on the pin board/);
    assert.match(bottom, /Along the end line \(the end of both boards/);
    // The drawing: the pin board's dimensions above it, the tail board's below
    const chain = sheetFor(normaliseDesign({ ...d, export: { ...d.export, dimensions: 'chain', page: 'fit' } }));
    const top = Math.min(...chain.shapes.map((sh) => Math.min(...sh.points.map(([, y]) => y))));
    const above = chain.dimensions.filter((dim) => (dim.y < top));
    const below = chain.dimensions.filter((dim) => (dim.y > top));
    // (Each board's overall width last: the pin board's 120, the tail board's 129.5)
    assert.equal(above[above.length - 1].value, 120);
    assert.equal(below[below.length - 1].value, 129.5);
    // ... and the tail board's first link is the offset itself
    assert.equal(below[0].value, 9.5);
    // The pin board's label is above its dimensions
    const pinLabel = chain.texts.find((tx) => (tx.text === 'Pin board (outside face)'));
    assert.ok(pinLabel.y < Math.min(...above.map((dim) => dim.y)));
    // Edge dimensions: each board's from its own edge
    const edge = sheetFor(normaliseDesign({ ...d, export: { ...d.export, dimensions: 'edge', page: 'fit' } }));
    const edgeTop = Math.min(...edge.shapes.map((sh) => Math.min(...sh.points.map(([, y]) => y))));
    const edgeAbove = edge.dimensions.filter((dim) => (dim.y < edgeTop)).map((dim) => dim.value);
    assert.deepEqual(edgeAbove, [20, 25, 45, 50, 70, 75, 95, 100, 120]);
    const edgeBelow = edge.dimensions.filter((dim) => (dim.y > edgeTop)).map((dim) => dim.value);
    assert.deepEqual(edgeBelow, [9.5, 29.5, 34.5, 54.5, 59.5, 79.5, 84.5, 104.5, 109.5, 129.5]);
});

