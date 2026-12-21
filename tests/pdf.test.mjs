// Tests for the PDF export (issue 74): dt_export_pdf.js

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { defaultDesign, normaliseDesign } from '../src/dt_model.js';
import { pdf, pdfTextWidth } from '../src/dt_export_pdf.js';
import { sheetFor } from '../src/dt_export_sheet.js';

// A design: the default, with some settings changed (one level deep)
function design(changes = {}) {
    const d = defaultDesign();
    for (const [key, value] of Object.entries(changes)) {
        d[key] = (typeof value === 'object') ? { ...d[key], ...value } : value;
    }
    return normaliseDesign(d);
}

// The page's content stream
function content(file) {
    return /stream\n([\s\S]*?)endstream/.exec(file)[1];
}

test('the PDF is a well-formed file: its objects where the cross-reference table says (issue 74)', () => {
    const file = pdf(design());
    assert.ok(file.startsWith('%PDF-1.4\n'));
    assert.ok(file.endsWith('%%EOF\n'));
    // ASCII only (so the byte offsets are the characters')
    assert.ok(/^[\x00-\x7F]*$/.test(file));
    // startxref points at the table, and each entry at its object
    const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(file)[1]);
    assert.ok(file.startsWith('xref\n', start));
    const entries = file.slice(start).split('\n').slice(3).filter((line) => / 00000 n $/.test(line));
    assert.equal(entries.length, 7);
    entries.forEach((line, i) => {
        assert.ok(file.startsWith(`${i + 1} 0 obj\n`, Number(line.slice(0, 10))), `object ${i + 1}`);
    });
    // The stream's length is right
    const length = Number(/\/Length (\d+) >>\nstream\n/.exec(file)[1]);
    assert.equal(content(file).length, length);
    // The standard fonts, not embedded
    assert.match(file, /\/BaseFont \/Helvetica \/Encoding \/WinAnsiEncoding/);
    assert.match(file, /\/BaseFont \/Helvetica-Bold \/Encoding \/WinAnsiEncoding/);
});

test('the PDF\'s page is the SVG\'s: its size and scale from the Export settings (issues 74 and 75)', () => {
    // A4 landscape by default, in points
    const box = (file) => /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(file).slice(1).map(Number);
    const [w, h] = box(pdf(design()));
    assert.ok(Math.abs(w - ((297 * 72) / 25.4)) < 0.01);
    assert.ok(Math.abs(h - ((210 * 72) / 25.4)) < 0.01);
    // A page sized to the drawing, and a scale chosen: the sheet's size
    for (const ex of [{ page: 'fit' }, { page: 'A3', orientation: 'portrait' }, { scale: '2:1', page: 'fit' }]) {
        const d = design({ export: ex });
        const sheet = sheetFor(d);
        const [pw, ph] = box(pdf(d));
        assert.ok(Math.abs(pw - ((sheet.width * 72) / 25.4)) < 0.01);
        assert.ok(Math.abs(ph - ((sheet.height * 72) / 25.4)) < 0.01);
    }
    // Drawn in millimetres, y down
    assert.ok(content(pdf(design())).startsWith(`2.835 0 0 -2.835 0 ${Math.round((210 * 72000) / 25.4) / 1000} cm\n`));
});

test('the PDF draws the sheet: each shape filled, the text placed as the SVG places it (issue 74)', () => {
    const d = design();
    const sheet = sheetFor(d);
    const ops = content(pdf(d));
    // One filled and outlined path a shape
    assert.equal(ops.split('\n').filter((line) => (line === 'B')).length, sheet.shapes.length);
    // The title, in bold, starting at its point
    const title = sheet.texts.find((x) => (x.id === 'title'));
    assert.ok(ops.includes(`/F2 1 Tf ${Math.round(title.size * 1000) / 1000} 0 0 -${Math.round(title.size * 1000) / 1000} ${title.x} ${title.y} Tm (Dovetail Designer: dovetail joint) Tj`));
    // A label centred on its point: started half its width before it
    const label = sheet.texts.find((x) => (x.text === 'Tail board (outside face)'));
    const startX = label.x - (pdfTextWidth(label.text, label.size, false) / 2);
    assert.ok(ops.includes(` ${Math.round(startX * 1000) / 1000} ${Math.round(label.y * 1000) / 1000} Tm (Tail board \\(outside face\\)) Tj`));
    // The dimensions' values
    assert.ok(ops.includes('(116) Tj'));
    assert.ok(ops.includes('(120) Tj'));
});

test('the PDF\'s text: widths from the fonts\' metrics, and characters outside ASCII (issue 74)', () => {
    // Digits are 0.556 of the size in both fonts
    assert.ok(Math.abs(pdfTextWidth('120', 10, false) - 16.68) < 1e-9);
    assert.ok(Math.abs(pdfTextWidth('120', 10, true) - 16.68) < 1e-9);
    // Bold is wider
    assert.ok(pdfTextWidth('Tail board', 10, true) > pdfTextWidth('Tail board', 10, false));
    // A name with accents and other characters: Latin-1 as octal codes,
    // anything else as "?"; the document's title keeps the name (UTF-16)
    const file = pdf(design({ name: 'Boîte (über) 10° \u4E00' }));
    assert.ok(content(file).includes('(Dovetail Designer: Bo\\356te \\(\\374ber\\) 10\\260 ?) Tj'));
    assert.match(file, /\/Title <FEFF0044/);
    assert.match(file, /4E00>/);
    // An inch design's values in inches
    const inches = content(pdf(design({ boards: { units: 'in' } })));
    assert.ok(inches.includes('(4.724) Tj'));
});
