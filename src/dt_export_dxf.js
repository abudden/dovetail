// dt_export_dxf.js
//
// The drawing as a DXF file: AutoCAD R12 (AC1009) ASCII, which almost every
// CAD program reads.  The same sheet as the SVG export (dt_export_sheet.js),
// in millimetres, with y turned upwards (DXF's y is up, the sheet's down).
// No browser dependencies.
//
//   * The shapes are closed POLYLINEs on layer OUTLINES; the fold and saw
//     lines are LINEs on FOLD and SAW (dashed), and the hidden outlines
//     LINEs on HIDDEN (shorter dashes); text is TEXT on TEXT, with the
//     third-angle projection symbol (CIRCLEs, a POLYLINE and LINEs).
//   * Dimensions are plain lines, filled triangles (SOLID) and text on
//     layer DIMENSIONS: R12's own DIMENSION entities need blocks drawn for
//     them, and programs show them differently.
//
// (R12 has no LWPOLYLINE, which came with R14, so POLYLINE is used.)

import { sheetFor, dimensionParts, thicknessParts, dimensionText } from './dt_export_sheet.js';

// Layers: name, colour (AutoCAD colour index) and line type
const LAYERS = [
    { name: 'OUTLINES', colour: 7, linetype: 'CONTINUOUS' },
    { name: 'FOLD', colour: 5, linetype: 'DASHED' },
    { name: 'SAW', colour: 1, linetype: 'DASHED' },
    { name: 'HIDDEN', colour: 8, linetype: 'HIDDEN' },
    { name: 'TEXT', colour: 7, linetype: 'CONTINUOUS' },
    { name: 'DIMENSIONS', colour: 8, linetype: 'CONTINUOUS' },
];

// Numbers: to 4 decimal places
function n(value) {
    const text = (Math.round(value * 10000) / 10000).toFixed(4);
    return (Number(text) === 0) ? '0.0' : text;
}

// Text for R12, which has no Unicode: other characters as AutoCAD's
// \U+XXXX, and no line breaks
function dxfText(text) {
    return Array.from(String(text).replace(/[\r\n]+/g, ' ')).map((c) => {
        const code = c.codePointAt(0);
        return (code < 128) ? c : ('\\U+' + code.toString(16).toUpperCase().padStart(4, '0'));
    }).join('');
}

// The DXF of a design's drawing (text, with Windows line ends as DXF is
// usually written; programs read either)
export function dxf(design) {
    const sheet = sheetFor(design, 'fit', 'reduce');
    const out = [];
    // A group: its code and value
    const g = (code, value) => {
        out.push(String(code).padStart(3, ' '), String(value));
    };
    // The sheet's y is down; DXF's is up
    const X = (x) => n(x);
    const Y = (y) => n(sheet.height - y);

    // ---- Header ----
    g(0, 'SECTION');
    g(2, 'HEADER');
    g(9, '$ACADVER');
    g(1, 'AC1009');
    g(9, '$INSBASE');
    g(10, '0.0');
    g(20, '0.0');
    g(30, '0.0');
    g(9, '$EXTMIN');
    g(10, '0.0');
    g(20, '0.0');
    g(30, '0.0');
    g(9, '$EXTMAX');
    g(10, n(sheet.width));
    g(20, n(sheet.height));
    g(30, '0.0');
    g(9, '$LIMMIN');
    g(10, '0.0');
    g(20, '0.0');
    g(9, '$LIMMAX');
    g(10, n(sheet.width));
    g(20, n(sheet.height));
    // Metric
    g(9, '$MEASUREMENT');
    g(70, 1);
    g(0, 'ENDSEC');

    // ---- Tables: line types and layers ----
    g(0, 'SECTION');
    g(2, 'TABLES');
    g(0, 'TABLE');
    g(2, 'LTYPE');
    g(70, 3);
    g(0, 'LTYPE');
    g(2, 'CONTINUOUS');
    g(70, 0);
    g(3, 'Solid line');
    g(72, 65);
    g(73, 0);
    g(40, '0.0');
    g(0, 'LTYPE');
    g(2, 'DASHED');
    g(70, 0);
    g(3, '__ __ __ __');
    g(72, 65);
    g(73, 2);
    g(40, '5.0');
    g(49, '3.0');
    g(49, '-2.0');
    // (Shorter dashes, for the hidden outlines)
    g(0, 'LTYPE');
    g(2, 'HIDDEN');
    g(70, 0);
    g(3, '_ _ _ _ _ _');
    g(72, 65);
    g(73, 2);
    g(40, '2.5');
    g(49, '1.5');
    g(49, '-1.0');
    g(0, 'ENDTAB');
    g(0, 'TABLE');
    g(2, 'LAYER');
    g(70, LAYERS.length);
    for (const layer of LAYERS) {
        g(0, 'LAYER');
        g(2, layer.name);
        g(70, 0);
        g(62, layer.colour);
        g(6, layer.linetype);
    }
    g(0, 'ENDTAB');
    g(0, 'ENDSEC');

    // ---- Entities ----
    g(0, 'SECTION');
    g(2, 'ENTITIES');
    const line = (layer, [x0, y0], [x1, y1]) => {
        g(0, 'LINE');
        g(8, layer);
        g(10, X(x0));
        g(20, Y(y0));
        g(30, '0.0');
        g(11, X(x1));
        g(21, Y(y1));
        g(31, '0.0');
    };
    const polyline = (layer, points, closed) => {
        g(0, 'POLYLINE');
        g(8, layer);
        g(66, 1);
        g(10, '0.0');
        g(20, '0.0');
        g(30, '0.0');
        g(70, closed ? 1 : 0);
        for (const [x, y] of points) {
            g(0, 'VERTEX');
            g(8, layer);
            g(10, X(x));
            g(20, Y(y));
            g(30, '0.0');
        }
        g(0, 'SEQEND');
        g(8, layer);
    };
    // Text: anchored at the start (left), middle or end (right) of its baseline
    const text = (layer, value, x, y, size, anchor) => {
        g(0, 'TEXT');
        g(8, layer);
        g(10, X(x));
        g(20, Y(y));
        g(30, '0.0');
        g(40, n(size));
        g(1, dxfText(value));
        const align = { start: 0, middle: 1, end: 2 }[anchor];
        if (align !== 0) {
            g(72, align);
            g(11, X(x));
            g(21, Y(y));
            g(31, '0.0');
        }
    };
    // A filled triangle
    const solid = (layer, [a, b, c]) => {
        g(0, 'SOLID');
        g(8, layer);
        // (SOLID's corners: the fourth repeats the third for a triangle)
        for (const [code, [x, y]] of [[10, a], [11, b], [12, c], [13, c]]) {
            g(code, X(x));
            g(code + 10, Y(y));
            g(code + 20, '0.0');
        }
    };

    for (const s of sheet.shapes) {
        polyline('OUTLINES', s.points, true);
    }
    for (const l of sheet.lines) {
        const layer = { fold: 'FOLD', saw: 'SAW', hidden: 'HIDDEN' }[l.style];
        for (let i = 0; i < (l.points.length - 1); i++) {
            line(layer, l.points[i], l.points[i + 1]);
        }
    }
    for (const t of sheet.texts) {
        text('TEXT', t.text, t.x, t.y, t.size, t.anchor);
    }
    // The projection symbol, on TEXT with the notes: circles, the cone's
    // outline, and its centre lines
    for (const c of sheet.projection.circles) {
        g(0, 'CIRCLE');
        g(8, 'TEXT');
        g(10, X(c.cx));
        g(20, Y(c.cy));
        g(30, '0.0');
        g(40, n(c.r));
    }
    polyline('TEXT', sheet.projection.outline, true);
    for (const [a, b] of sheet.projection.centreLines) {
        line('TEXT', a, b);
    }
    for (const d of sheet.dimensions) {
        const p = dimensionParts(d);
        for (const [a, b] of p.extensions.concat(p.bars, p.lines)) {
            line('DIMENSIONS', a, b);
        }
        for (const arrow of p.arrows) {
            solid('DIMENSIONS', arrow);
        }
        // (An ordinate dimension's origin: the circle marking its datum)
        for (const c of p.circles) {
            g(0, 'CIRCLE');
            g(8, 'DIMENSIONS');
            g(10, X(c.cx));
            g(20, Y(c.cy));
            g(30, '0.0');
            g(40, n(c.r));
        }
        text('DIMENSIONS', dimensionText(d.value, sheet.units), p.text.x, p.text.y, sheet.textSize, 'middle');
    }
    // The boards' thicknesses on the edge views (issue 62)
    for (const m of sheet.thicknesses) {
        const p = thicknessParts(m);
        for (const [a, b] of p.extensions.concat(p.lines)) {
            line('DIMENSIONS', a, b);
        }
        for (const arrow of p.arrows) {
            solid('DIMENSIONS', arrow);
        }
        text('DIMENSIONS', dimensionText(m.value, sheet.units), p.text.x, p.text.y, sheet.textSize, p.text.anchor);
    }
    g(0, 'ENDSEC');
    g(0, 'EOF');
    return out.join('\r\n') + '\r\n';
}
