// Unit tests of the units (issue 38): src/dt_units.js, setUnits and the
// units in the marking list, warnings and exported drawings
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { defaultDesign, normaliseDesign, setUnits, INCH_DEFAULTS } from '../src/dt_model.js';
import {
    MM_PER_INCH, toUnits, fromUnits, inchText, lengthNumber, lengthText, parseLength, boxText, stepLength,
} from '../src/dt_units.js';
import { roundLayout, layoutFor } from '../src/dt_layout.js';
import { markingList } from '../src/dt_export_text.js';
import { warningText } from '../src/dt_names.js';
import { sheetFor, dimensionText } from '../src/dt_export_sheet.js';
import { nodusSvg } from '../src/dt_export_svg.js';
import { dxf } from '../src/dt_export_dxf.js';

const close = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);

// A design in inches (at the inch defaults)
function inchDesign() {
    const d = defaultDesign();
    setUnits(d, 'in');
    return normaliseDesign(d);
}

test('lengths convert between millimetres and inches', () => {
    assert.equal(MM_PER_INCH, 25.4);
    close(toUnits(25.4, 'in'), 1);
    close(fromUnits(0.5, 'in'), 12.7);
    assert.equal(toUnits(12, 'mm'), 12);
    assert.equal(fromUnits(12, 'mm'), 12);
});

test('inches are shown as fractions to 1/64", otherwise as decimals', () => {
    assert.equal(inchText(0.5), '1/2');
    assert.equal(inchText(5), '5');
    assert.equal(inchText(0), '0');
    assert.equal(inchText(4 + (15 / 16)), '4 15/16');
    assert.equal(inchText(1 / 64), '1/64');
    assert.equal(inchText(2 + (6 / 32)), '2 3/16');
    // Not a 64th: a decimal (3 places)
    assert.equal(inchText(0.157), '0.157');
    assert.equal(inchText(1.2), '1.2');
    assert.equal(inchText(1.2386), '1.239');
    // Close enough to a 64th (within 0.0005") is shown as it
    assert.equal(inchText(0.50001), '1/2');
    assert.equal(inchText(-0.25), '-1/4');
    // With units
    assert.equal(lengthNumber(12.7, 'in'), '1/2');
    assert.equal(lengthText(12.7, 'in'), '1/2"');
    assert.equal(lengthText(12, 'mm'), '12.0 mm');
    assert.equal(lengthText(1, 'mm', 0), '1 mm');
    assert.equal(lengthNumber(12, 'mm'), '12.0');
    // In a box: plain numbers in mm, finer decimals in inches
    assert.equal(boxText(12, 'mm'), '12');
    assert.equal(boxText(12.345, 'mm'), '12.35');
    assert.equal(boxText(127, 'in'), '5');
    assert.equal(boxText(6, 'in'), '0.236');
});

test('inches can be typed as decimals or fractions', () => {
    close(parseLength('1.5', 'in'), 38.1);
    close(parseLength('.5', 'in'), 12.7);
    close(parseLength('1 1/2', 'in'), 38.1);
    close(parseLength('1-1/2', 'in'), 38.1);
    close(parseLength('3/4', 'in'), 19.05);
    close(parseLength(' 5" ', 'in'), 127);
    close(parseLength('5 in', 'in'), 127);
    close(parseLength('1 3 / 8', 'in'), 34.925);
    for (const bad of ['', 'abc', '1/0', '1 /', '1 1', '1/2/3']) {
        assert.ok(Number.isNaN(parseLength(bad, 'in')), bad);
    }
    // Millimetres are numbers
    assert.equal(parseLength('12.5', 'mm'), 12.5);
    close(parseLength('1 1/2', 'mm'), 1.5);
});

test('a length can be typed with its unit, whatever the box\'s units', () => {
    // In a millimetre box: inches
    close(parseLength('1 1/4"', 'mm'), 31.75);
    close(parseLength('1 1/4 in', 'mm'), 31.75);
    close(parseLength('2 inches', 'mm'), 50.8);
    close(parseLength('.5in', 'mm'), 12.7);
    // In an inch box: millimetres (and centimetres)
    close(parseLength('6mm', 'in'), 6);
    close(parseLength('6 mm', 'in'), 6);
    close(parseLength('6 millimetres', 'in'), 6);
    close(parseLength('2.5 cm', 'in'), 25);
    // Its own unit too
    close(parseLength('12 mm', 'mm'), 12);
    close(parseLength('5"', 'in'), 127);
    for (const bad of ['mm', '"', '6 mmm', 'six mm']) {
        assert.ok(Number.isNaN(parseLength(bad, 'mm')), bad);
    }
});

test('Up and Down step a length to the next whole millimetre or 1/16"', () => {
    assert.equal(stepLength(12, 'mm', 1), 13);
    assert.equal(stepLength(12, 'mm', -1), 11);
    assert.equal(stepLength(12.3, 'mm', 1), 13);
    assert.equal(stepLength(12.3, 'mm', -1), 12);
    close(stepLength(12.7, 'in', 1), 12.7 + 1.5875);
    close(stepLength(12.7, 'in', -1), 12.7 - 1.5875);
    // From between marks, to the next mark that way
    close(stepLength(6, 'in', 1), 4 * 1.5875);
    close(stepLength(6, 'in', -1), 3 * 1.5875);
    assert.ok(Number.isNaN(parseLength('', 'mm')));
});

test('designs are in millimetres unless changed, and files keep their units', () => {
    const d = defaultDesign();
    assert.equal(d.boards.units, 'mm');
    assert.equal(d.layout.chiselUnits, 'mm');
    assert.equal(normaliseDesign({}).boards.units, 'mm');
    const read = normaliseDesign({ boards: { units: 'in' }, layout: { chiselUnits: 'mm' } });
    assert.equal(read.boards.units, 'in');
    assert.equal(read.layout.chiselUnits, 'mm');
    // A file without the chisel's units: the design's
    assert.equal(normaliseDesign({ boards: { units: 'in' } }).layout.chiselUnits, 'in');
    // Anything else: the defaults
    const wrong = normaliseDesign({ boards: { units: 'cubits' }, layout: { chiselUnits: 7 } });
    assert.equal(wrong.boards.units, 'mm');
    assert.equal(wrong.layout.chiselUnits, 'mm');
});

test('a design still at the defaults gets the inch defaults, and back', () => {
    const d = defaultDesign();
    setUnits(d, 'in');
    assert.equal(d.boards.units, 'in');
    assert.equal(d.layout.chiselUnits, 'in');
    // 5" wide, 1/2" thick, a 1/8" chisel
    assert.equal(d.boards.width, INCH_DEFAULTS.width);
    close(toUnits(d.boards.width, 'in'), 5);
    close(toUnits(d.boards.tailThickness, 'in'), 0.5);
    close(toUnits(d.boards.pinThickness, 'in'), 0.5);
    close(toUnits(d.layout.chisel, 'in'), 1 / 8);
    close(toUnits(d.layout.pinWidth, 'in'), 5 / 32);
    // Back to millimetres: the metric defaults again
    setUnits(d, 'mm');
    assert.equal(d.boards.width, 120);
    assert.equal(d.boards.tailThickness, 12);
    assert.equal(d.layout.chisel, 2);
    assert.equal(d.layout.pinWidth, 4);
    assert.equal(d.layout.chiselUnits, 'mm');
});

test('sizes already changed are kept when the units are changed', () => {
    const d = defaultDesign();
    d.boards.width = 150;
    d.layout.chisel = 6;
    setUnits(d, 'in');
    assert.equal(d.boards.width, 150);
    assert.equal(d.boards.tailThickness, 12);
    assert.equal(d.layout.chisel, 6);
    assert.equal(d.boards.units, 'in');
    // Boards at the defaults but a chisel of one's own: the chisel is kept
    const e = defaultDesign();
    e.layout.chisel = 6;
    setUnits(e, 'in');
    assert.equal(e.boards.width, 127);
    assert.equal(e.layout.chisel, 6);
    // Setting the same units changes nothing
    const f = defaultDesign();
    setUnits(f, 'mm');
    assert.deepEqual(f, defaultDesign());
});

test('in inches, the layout rounds to 1/16" and 1/32" marks', () => {
    const d = inchDesign();
    for (const step of [MM_PER_INCH / 16, MM_PER_INCH / 32]) {
        const result = roundLayout(d, step);
        assert.ok(result);
        for (const e of layoutFor(result.design).elements) {
            for (const x of [e.start, e.end]) {
                close(Math.round(x / step) * step, x, 1e-6);
            }
        }
        // ... so that the marking list gives fractions
        const text = markingList(result.design);
        const marks = text.split('\n').find((l) => l.trim().startsWith('Marks:'));
        assert.match(marks, /^\s*Marks: (\d+ )?\d+\/\d+, /);
        assert.ok(!/\d\.\d/.test(marks), marks);
    }
});

test('the marking list is in the design\'s units', () => {
    const text = markingList(inchDesign());
    assert.match(text, /marking out \(inches\)/);
    assert.match(text, /Boards 5 wide; tail board 1\/2 thick, pin board 1\/2 thick/);
    assert.match(markingList(defaultDesign()), /marking out \(millimetres\)/);
    assert.match(markingList(defaultDesign()), /Boards 120\.0 wide/);
});

test('warnings give lengths in the design\'s units, the chisel\'s in its own', () => {
    const d = inchDesign();
    const chisel = { key: 'layout.warning.chisel', params: { width: 2.38125, chisel: 3.175 } };
    assert.equal(warningText(chisel, d), 'The narrowest pin is 3/32" at its widest: narrower than your 1/8" chisel');
    d.layout.chiselUnits = 'mm';
    // (Issue 66) The chisel, which the user typed, as its box shows it (to
    // three places); the pin's width, worked out, to one
    assert.equal(warningText(chisel, d), 'The narrowest pin is 2.4 mm at its widest: narrower than your 3.175 mm chisel');
    const inlay = { key: 'layout.warning.inlay', params: { inlay: 1.5875 } };
    assert.equal(warningText(inlay, d), 'There isn\'t room for the 1/16" inlay: some tails come to nothing inside it');
    // (The inlay's box shows two places)
    assert.equal(warningText(inlay, defaultDesign()), 'There isn\'t room for the 1.59 mm inlay: some tails come to nothing inside it');
});

test('a length the user typed is shown in a warning with its own decimal places, at least one (issue 66)', () => {
    const d = defaultDesign();
    const chisel = (value) => warningText({ key: 'layout.warning.chisel', params: { width: 5.04, chisel: value } }, d);
    // The issue's example: a 1/4" chisel typed in a millimetre box
    assert.equal(chisel(6.35), 'The narrowest pin is 5.0 mm at its widest: narrower than your 6.35 mm chisel');
    assert.equal(chisel(6), 'The narrowest pin is 5.0 mm at its widest: narrower than your 6.0 mm chisel');
    assert.equal(chisel(6.1), 'The narrowest pin is 5.0 mm at its widest: narrower than your 6.1 mm chisel');
    // (No more places than the box shows)
    assert.equal(chisel(6.35001), 'The narrowest pin is 5.0 mm at its widest: narrower than your 6.35 mm chisel');
    // The lid's saw kerf, typed; the pin's width, worked out
    const kerf = warningText({ key: 'layout.warning.kerf', params: { width: 1.875, kerf: 2.25 } }, d);
    assert.match(kerf, /1\.9 mm/);
    assert.match(kerf, /2\.25 mm/);
});

test('the drawings\' text is in the design\'s units; their geometry stays in millimetres', () => {
    const d = inchDesign();
    const result = roundLayout(d, MM_PER_INCH / 32).design;
    const s = sheetFor(result, 'fit');
    assert.equal(s.units, 'in');
    assert.match(s.texts.find((x) => (x.id === 'subtitle')).text, /boards 5 wide, tail board 1\/2 and pin board 1\/2 thick; inches, full size/);
    assert.equal(dimensionText(127, 'in'), '5');
    assert.equal(dimensionText(12.7, 'in'), '1/2');
    assert.equal(dimensionText(12.7), '12.7');
    // The geometry: the same as the metric drawing of the same boards
    const metric = normaliseDesign({ ...result, boards: { ...result.boards, units: 'mm' } });
    // (Each relative to the first shape's first corner: the thicknesses'
    // text, beside the edge views, is a little wider or narrower in
    // inches, which can move the drawing along the page, issue 62)
    const relative = (sheet) => {
        const [x0, y0] = sheet.shapes[0].points[0];
        return sheet.shapes.map((x) => x.points.map(([x, y]) => [Number((x - x0).toFixed(9)), Number((y - y0).toFixed(9))]));
    };
    assert.deepEqual(relative(s), relative(sheetFor(metric, 'fit')));
    // The SVG: Nodus is given each dimension's text in inches (a chain's
    // Nodus dimensions; from the edge, the ordinate set's texts)
    const svg = nodusSvg(normaliseDesign({ ...result, export: { ...result.export, dimensions: 'chain' } }));
    assert.match(svg, /"text":"5"/);
    assert.match(svg, />5<\/text>/);
    assert.match(nodusSvg(result), /"texts":\["0",[^\]]*"5"\]/);
    assert.match(nodusSvg(result), />5<\/text>/);
    assert.ok(!/"texts?":/.test(nodusSvg(defaultDesign())));
    // The DXF: still millimetres, its dimensions' text in inches
    const text = dxf(result);
    assert.ok(text.includes('\r\n  1\r\n5\r\n'));
    assert.match(text, /inches, full size/);
});
