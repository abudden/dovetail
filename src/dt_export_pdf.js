// dt_export_pdf.js
//
// The drawing as a PDF file (issue 74): the same sheet as the SVG export
// (dt_export_sheet.js: the page size, orientation and scale chosen in the
// Export settings), drawn as vector graphics, ready to print.  No browser
// dependencies.
//
//   * One page, its size the sheet's (millimetres, as PDF points: 72 to
//     the inch).  The drawing is written in the sheet's millimetres with y
//     down: the content stream starts with a transformation (cm) that
//     scales millimetres to points and turns y round (PDF's y is up).
//   * The text is in Helvetica and Helvetica-Bold, two of the fonts every
//     PDF reader has (the "standard 14"), so no font is embedded.  Their
//     characters' widths (below) place text centred or ending at a point,
//     as the SVG's text-anchor does, since PDF text always starts at its
//     point.  Text is written in WinAnsiEncoding (Latin-1 and a few
//     more, enough for the strings, numbers and most names): any other
//     character is written as "?".
//   * The colours, line widths and dashes are the SVG's.
//   * The file is plain ASCII, uncompressed (no compression library is
//     needed, and the drawings are small), with its cross-reference table
//     worked out from the objects' byte offsets.

import { t } from './dt_i18n.js';
import { sheetFor, dimensionParts, thicknessParts, dimensionText } from './dt_export_sheet.js';
import { woodColours } from './dt_colours.js';

const POINTS_PER_MM = 72 / 25.4;

// The look, as the SVG's (dt_export_svg.js): colours, widths (mm) and
// dashes (mm)
const OUTLINE = '#000000';
const OUTLINE_WIDTH = 0.25;
const FOLD = '#2f6fbf';
const SAW = '#c0392b';
const DIMENSION = '#000000';
const DIMENSION_WIDTH = 0.18;
const LINE_STYLES = {
    fold: { stroke: FOLD, dashes: [3, 2] },
    saw: { stroke: SAW, dashes: [1, 1.5] },
    hidden: { stroke: OUTLINE, dashes: [1.5, 1] },
};
const CENTRE_LINE_DASHES = [3, 1, 0.5, 1];

// The standard fonts' character widths (thousandths of the text size),
// for the printable ASCII characters (32 to 126), then for the few other
// WinAnsi characters likely in the text.  These are the fonts' published
// metrics (the same as any font made to match them).
const HELVETICA_ASCII = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,     //   ! " # $ % & ' ( ) * + , - . /
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,     // 0 - 9 : ; < = > ?
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,    // @ A - O
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,     // P - Z [ \ ] ^ _
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,     // ` a - o
    556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,          // p - z { | } ~
];
const HELVETICA_BOLD_ASCII = [
    278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
    975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
    333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
    611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];
// Other characters: their WinAnsi code, and their widths in Helvetica and
// Helvetica-Bold
const OTHER_CHARACTERS = {
    '\u2013': [0x96, 556, 556],     // en dash
    '\u2014': [0x97, 1000, 1000],   // em dash
    '\u2018': [0x91, 222, 278],     // quotation marks
    '\u2019': [0x92, 222, 278],
    '\u201C': [0x93, 333, 500],
    '\u201D': [0x94, 333, 500],
    '\u2022': [0x95, 350, 350],     // bullet
    '\u2026': [0x85, 1000, 1000],   // ellipsis
    '\u00A0': [0xA0, 278, 278],     // no-break space
    '\u00B0': [0xB0, 400, 400],     // degree
    '\u00B1': [0xB1, 584, 584],     // plus-minus
    '\u00B5': [0xB5, 556, 611],     // micro
    '\u00BC': [0xBC, 834, 834],     // fractions
    '\u00BD': [0xBD, 834, 834],
    '\u00BE': [0xBE, 834, 834],
    '\u00D7': [0xD7, 584, 584],     // multiplication
    '\u00E9': [0xE9, 556, 556],     // e acute
};
// (A character missing from both: "?")
const MISSING = '?';

// A character's WinAnsi code and its width (thousandths) in the font
function character(c, bold) {
    const code = c.codePointAt(0);
    if ((code >= 32) && (code <= 126)) {
        return { code, width: (bold ? HELVETICA_BOLD_ASCII : HELVETICA_ASCII)[code - 32] };
    }
    const other = OTHER_CHARACTERS[c];
    if (other) {
        return { code: other[0], width: bold ? other[2] : other[1] };
    }
    // The rest of Latin-1 (accented letters, mostly) has the same codes in
    // WinAnsi; an accented letter is as wide as its letter, near enough
    // (é as e), and anything else as wide as a digit
    if ((code >= 0xA0) && (code <= 0xFF)) {
        const base = c.normalize('NFD').charAt(0);
        const baseCode = base.codePointAt(0);
        const width = ((base !== c) && (baseCode >= 32) && (baseCode <= 126)) ? character(base, bold).width : 556;
        return { code, width };
    }
    return character(MISSING, bold);
}

// Text's width (mm) at a size (mm), in Helvetica or Helvetica-Bold
export function pdfTextWidth(text, size, bold) {
    let total = 0;
    for (const c of Array.from(String(text))) {
        total += character(c, bold).width;
    }
    return (total / 1000) * size;
}

// Text as a PDF string: WinAnsi codes, in brackets, with the brackets and
// backslash escaped and anything outside printable ASCII as an octal
// escape (so that the file stays ASCII)
function pdfString(text, bold) {
    const parts = Array.from(String(text).replace(/[\r\n]+/g, ' ')).map((c) => {
        const { code } = character(c, bold);
        if ((code === 0x28) || (code === 0x29) || (code === 0x5C)) {
            return '\\' + String.fromCharCode(code);
        }
        if ((code < 32) || (code > 126)) {
            return '\\' + code.toString(8).padStart(3, '0');
        }
        return String.fromCharCode(code);
    });
    return '(' + parts.join('') + ')';
}

// Text for the document's information (its title): UTF-16, as hex, so
// that any name is kept
function pdfTextString(text) {
    let hex = 'FEFF';
    for (let i = 0; i < text.length; i++) {
        hex += text.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
    }
    return '<' + hex + '>';
}

// Numbers: to 3 decimal places, without trailing zeros
function n(value) {
    const text = (Math.round(value * 1000) / 1000).toFixed(3).replace(/\.?0+$/, '');
    return ((text === '-0') || (text === '')) ? '0' : text;
}

// A colour ('#rrggbb') as PDF's red, green and blue (0 to 1)
function rgb(hex) {
    const value = parseInt(hex.slice(1), 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((c) => n(c / 255)).join(' ');
}

// The design's drawing as a PDF file (text: ASCII only, so it can be
// downloaded as it is)
export function pdf(design) {
    const sheet = sheetFor(design);
    const colours = woodColours(sheet.double);
    const ops = [];

    // ---- Drawing operations (the sheet's millimetres, y down) ----
    const strokeStyle = (colour, width, dashes) => {
        ops.push(`${rgb(colour)} RG ${n(width)} w [${dashes.map(n).join(' ')}] 0 d`);
    };
    const path = (points, closed) => {
        points.forEach(([x, y], i) => ops.push(`${n(x)} ${n(y)} ${(i === 0) ? 'm' : 'l'}`));
        if (closed) {
            ops.push('h');
        }
    };
    // A circle: four Bézier curves (the usual 0.5523 of the radius for
    // the control points)
    const circle = ({ cx, cy, r }) => {
        const k = 0.5523 * r;
        ops.push(`${n(cx + r)} ${n(cy)} m`);
        ops.push(`${n(cx + r)} ${n(cy + k)} ${n(cx + k)} ${n(cy + r)} ${n(cx)} ${n(cy + r)} c`);
        ops.push(`${n(cx - k)} ${n(cy + r)} ${n(cx - r)} ${n(cy + k)} ${n(cx - r)} ${n(cy)} c`);
        ops.push(`${n(cx - r)} ${n(cy - k)} ${n(cx - k)} ${n(cy - r)} ${n(cx)} ${n(cy - r)} c`);
        ops.push(`${n(cx + k)} ${n(cy - r)} ${n(cx + r)} ${n(cy - k)} ${n(cx + r)} ${n(cy)} c`);
        ops.push('h');
    };
    // Text: its baseline's start, middle or end at x, y.  The text matrix
    // turns y back up, so that the text isn't upside down.
    const text = (value, x, y, size, anchor, bold, colour) => {
        const width = pdfTextWidth(value, size, bold);
        const startX = (anchor === 'middle') ? (x - (width / 2)) : ((anchor === 'end') ? (x - width) : x);
        ops.push(`BT ${rgb(colour)} rg /${bold ? 'F2' : 'F1'} 1 Tf ${n(size)} 0 0 ${n(-size)} ${n(startX)} ${n(y)} Tm ${pdfString(value, bold)} Tj ET`);
    };

    // The page's millimetres to points, y turned round
    ops.push(`${n(POINTS_PER_MM)} 0 0 ${n(-POINTS_PER_MM)} 0 ${n(sheet.height * POINTS_PER_MM)} cm`);
    ops.push('1 J 1 j');

    // The boards' outlines, filled
    strokeStyle(OUTLINE, OUTLINE_WIDTH, []);
    for (const s of sheet.shapes) {
        ops.push(`${rgb(colours[s.board][s.surface])} rg`);
        path(s.points, true);
        ops.push('B');
    }
    // The fold, saw and hidden lines
    for (const line of sheet.lines) {
        const look = LINE_STYLES[line.style];
        strokeStyle(look.stroke, OUTLINE_WIDTH, look.dashes);
        path(line.points, false);
        ops.push('S');
    }
    // The projection symbol
    const pr = sheet.projection;
    strokeStyle(OUTLINE, OUTLINE_WIDTH, []);
    for (const c of pr.circles) {
        circle(c);
        ops.push('S');
    }
    path(pr.outline, true);
    ops.push('S');
    strokeStyle(OUTLINE, OUTLINE_WIDTH / 2, CENTRE_LINE_DASHES);
    for (const [a, b] of pr.centreLines) {
        path([a, b], false);
        ops.push('S');
    }
    // The text (title, labels, notes)
    for (const x of sheet.texts) {
        text(x.text, x.x, x.y, x.size, x.anchor, x.bold, '#000000');
    }
    // The dimensions: lines, arrowheads (filled), an ordinate set's datum
    // circle, and the values
    strokeStyle(DIMENSION, DIMENSION_WIDTH, []);
    ops.push(`${rgb(DIMENSION)} rg`);
    const dimensionLines = (segments, arrows) => {
        for (const [a, b] of segments) {
            path([a, b], false);
            ops.push('S');
        }
        for (const arrow of arrows) {
            path(arrow, true);
            ops.push('f');
        }
    };
    for (const d of sheet.dimensions) {
        const p = dimensionParts(d);
        dimensionLines(p.extensions.concat(p.bars, p.lines), p.arrows);
        for (const c of p.circles) {
            circle(c);
            ops.push('S');
        }
        text(dimensionText(d.value, sheet.units), p.text.x, p.text.y, sheet.textSize, 'middle', false, DIMENSION);
    }
    // The boards' thicknesses on the edge views
    for (const m of sheet.thicknesses) {
        const p = thicknessParts(m);
        dimensionLines(p.extensions.concat(p.lines), p.arrows);
        text(dimensionText(m.value, sheet.units), p.text.x, p.text.y, sheet.textSize, p.text.anchor, false, DIMENSION);
    }
    const content = ops.join('\n') + '\n';

    // ---- The file: the objects, then the cross-reference table ----
    const title = (sheet.texts.find((x) => (x.id === 'title')) || { text: '' }).text;
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(sheet.width * POINTS_PER_MM)} ${n(sheet.height * POINTS_PER_MM)}]`
            + ' /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>',
        `<< /Length ${content.length} >>\nstream\n${content}endstream`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
        `<< /Title ${pdfTextString(title)} /Creator ${pdfTextString(t('pdf.creator'))} >>`,
    ];
    // (No line of bytes above 127 after the header, which the standard
    // suggests for files with binary content: this one is ASCII, and its
    // byte offsets are its characters', which a Blob would make two bytes
    // each in UTF-8)
    let out = '%PDF-1.4\n';
    const offsets = [];
    objects.forEach((body, i) => {
        offsets.push(out.length);
        out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xref = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const offset of offsets) {
        out += `${String(offset).padStart(10, '0')} 00000 n \n`;
    }
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return out;
}
