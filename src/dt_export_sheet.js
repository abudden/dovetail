// dt_export_sheet.js
//
// The exported drawing (SVG and DXF), laid out on a sheet: the 2D view's
// drawing (dt_drawing.js) at full size, moved onto a page with a margin, a
// title at the top and the dimensions (design.export.dimensions) below the
// tail board.  The SVG and DXF exports both write this, so they match.  No
// browser dependencies.
//
// Coordinates are millimetres on the page, x to the right and y down (as
// SVG; the DXF export turns them up the other way).
//
// The dimensions measure positions along the end line, from points on the
// tail board's outside face where the end line crosses each mark (so they
// can be attached to the shapes there in Nodus):
//   edge    each mark from the chosen edge (design.export.from), stacked
//           with the shortest nearest the drawing
//   chain   the width of each pin and tail, in a row, and the overall width
//           below it
//   none    none

import { t, formatNumber } from './dt_i18n.js';
import { drawingFor } from './dt_drawing.js';
import { jointShape } from './dt_joint.js';
import { cornerGeometry, faceMaps, mapPoint } from './dt_corner.js';
import { angleText, styleName } from './dt_names.js';

const MARGIN = 15;              // round everything (mm)
const TITLE_SIZE = 5;           // the title's text height (mm)
const TEXT_SIZE = 3.528;        // other text (10 pt)
const TITLE_SPACE = 18;         // room for the title above the drawing
const FIRST_ROW = 10;           // the first row of dimensions below the drawing
const ROW = 7.5;                // between rows of dimensions
const LABEL_GAP = 4;            // between a label and what it labels
const GRID = 5;                 // the page's size is a whole number of these
// The third-angle projection symbol (issue 28), after ISO 5456-2: a
// truncated cone, seen from the side (a trapezium) and from its small end
// (two circles), with the end view on the side the cone's small end
// faces, as third-angle projection puts each view on the side it's seen
// from (as the 2D view does: the top edge's view is on the left, by the
// top end of the faces)
const SYMBOL_DIAMETER = 10;     // the large circle, and the cone's large end
const SYMBOL_GAP = 5;           // between the two views
const SYMBOL_OVER = 2;          // how far the centre lines run past the outlines

// The sheet for a design:
//   width, height   the page (mm)
//   shapes          the drawing's shapes (dt_drawing.js), moved onto the page
//   lines           its lines (fold, saw)
//   texts           [{ id, text, x, y, size, anchor ('start' | 'middle'), bold }]
//                   (x, y: the baseline's start, middle or end)
//   dimensions      [{ id, from: [x, y], to: [x, y], y (the dimension
//                   line), value }]: horizontal
//   projection      the third-angle projection symbol: { circles: [{ cx,
//                   cy, r }], outline (the cone's side view, a closed
//                   polygon), centreLines: [[p, q]] }, with its caption in
//                   texts
//   double          true for double dovetails (their colours)
export function sheetFor(design) {
    const drawing = drawingFor(design);
    const maps = faceMaps(cornerGeometry(design));
    const width = design.boards.width;
    const b = drawing.bounds;

    // ---- The dimensions, in the drawing's coordinates ----
    // The end line on the tail board's face, mapped as the drawing is
    const endLine = jointShape(design).endLine;
    const onEndLine = (p) => mapPoint(maps.tail, [p, endLine]);
    const marks = [0].concat(drawing.dimensions.ticks, [width]);
    const below = b.maxY;
    const raw = [];
    if (design.export.dimensions === 'edge') {
        // Each mark from the chosen edge, the nearest first
        const edge = (design.export.from === 'top') ? 0 : width;
        const others = marks.filter((p) => (Math.abs(p - edge) > 1e-9))
            .sort((p, q) => (Math.abs(p - edge) - Math.abs(q - edge)));
        others.forEach((p, k) => {
            raw.push({ from: onEndLine(edge), to: onEndLine(p), y: below + FIRST_ROW + (k * ROW), value: Math.abs(p - edge) });
        });
    }
    else if (design.export.dimensions === 'chain') {
        for (let k = 0; k < (marks.length - 1); k++) {
            raw.push({ from: onEndLine(marks[k]), to: onEndLine(marks[k + 1]), y: below + FIRST_ROW, value: marks[k + 1] - marks[k] });
        }
        raw.push({ from: onEndLine(0), to: onEndLine(width), y: below + FIRST_ROW + ROW, value: width });
    }
    const lowest = raw.reduce((y, d) => Math.max(y, d.y), below);

    // ---- The page ----
    // The tail board's label goes below the dimensions
    const tailLabelY = lowest + LABEL_GAP + TEXT_SIZE + ((raw.length > 0) ? TEXT_SIZE : 0);
    const contentWidth = b.maxX - b.minX;
    // The projection symbol goes in the bottom right corner, below the
    // dimensions, with its caption below it
    const symbolTop = lowest + LABEL_GAP;
    const captionY = symbolTop + SYMBOL_DIAMETER + LABEL_GAP + TEXT_SIZE;
    const contentBottom = Math.max(tailLabelY, captionY) + 2;
    // The title and the line below it, which the page must be wide
    // enough for (their widths estimated at half their height a character,
    // about right for the usual fonts)
    const name = (design.name === '') ? t('sheet.untitled') : design.name;
    const title = t('sheet.title', { name });
    const subtitle = t('sheet.subtitle', {
        style: styleName(design.joint.style),
        angle: angleText(design.joint.angle),
        width: formatNumber(width, 1),
        tail: formatNumber(design.boards.tailThickness, 1),
        pin: formatNumber(design.boards.pinThickness, 1),
    });
    const titleWidth = Math.max(title.length * TITLE_SIZE * 0.55, subtitle.length * TEXT_SIZE * 0.5);
    const pageWidth = Math.ceil(((Math.max(contentWidth, titleWidth) + (2 * MARGIN)) / GRID) - 1e-9) * GRID;
    // Moves a point from the drawing onto the page: below the title, with
    // room for the pin board's label above it
    // (By whole millimetres, so that the drawing's corners stay on a
    // millimetre grid)
    const dx = Math.ceil(MARGIN - b.minX);
    const dy = Math.ceil((MARGIN + TITLE_SPACE + LABEL_GAP + TEXT_SIZE) - b.minY);
    const pageHeight = Math.ceil(((contentBottom + dy + MARGIN) / GRID) - 1e-9) * GRID;
    const move = ([x, y]) => [x + dx, y + dy];

    const shapes = drawing.shapes.map((s, i) => ({ ...s, id: 'shape-' + String(i + 1), points: s.points.map(move) }));
    const lines = drawing.lines.map((l, i) => ({ ...l, id: 'line-' + String(i + 1), points: l.points.map(move) }));
    const texts = [];
    // The title: the design's name and what it is
    texts.push({ id: 'title', text: title, x: MARGIN, y: MARGIN + TITLE_SIZE, size: TITLE_SIZE, anchor: 'start', bold: true });
    texts.push({
        id: 'subtitle',
        text: subtitle,
        x: MARGIN, y: MARGIN + TITLE_SIZE + (1.6 * TEXT_SIZE), size: TEXT_SIZE, anchor: 'start', bold: false,
    });
    // The drawing's labels
    drawing.labels.forEach((label, i) => {
        let [x, y] = move([label.x, label.y]);
        if (label.key === 'view.tailBoard') {
            y = tailLabelY + dy;
        }
        else if (label.place === 'above') {
            y -= LABEL_GAP;
        }
        else {
            y += LABEL_GAP + TEXT_SIZE;
        }
        texts.push({ id: 'label-' + String(i + 1), text: t(label.key), x, y, size: TEXT_SIZE, anchor: label.anchor, bold: false });
    });
    // The projection symbol, right-aligned with the page's margin: the end
    // view (two circles) on the left, the cone's side view on the right,
    // its small end towards them
    const r = SYMBOL_DIAMETER / 2;
    const right = pageWidth - MARGIN;
    const cy = symbolTop + dy + r;
    const coneLeft = right - SYMBOL_DIAMETER;
    const cx = coneLeft - SYMBOL_GAP - r;
    const projection = {
        circles: [{ cx, cy, r }, { cx, cy, r: r / 2 }],
        outline: [[coneLeft, cy - (r / 2)], [right, cy - r], [right, cy + r], [coneLeft, cy + (r / 2)]],
        centreLines: [
            [[cx - r - SYMBOL_OVER, cy], [right + SYMBOL_OVER, cy]],
            [[cx, cy - r - SYMBOL_OVER], [cx, cy + r + SYMBOL_OVER]],
        ],
    };
    texts.push({ id: 'projection', text: t('sheet.projection'), x: (cx - r + right) / 2, y: captionY + dy, size: TEXT_SIZE, anchor: 'middle', bold: false });
    const dimensions = raw.map((d, i) => ({
        id: 'dimension-' + String(i + 1),
        from: move(d.from),
        to: move(d.to),
        y: d.y + dy,
        value: d.value,
    }));
    return { width: pageWidth, height: pageHeight, shapes, lines, texts, dimensions, projection, double: drawing.double, textSize: TEXT_SIZE };
}

// A dimension's value as text: one decimal place, trailing zeros left off
// (as Nodus shows it with trimZeros)
export function dimensionText(value) {
    const rounded = Math.round(value * 10) / 10;
    return formatNumber(rounded, Number.isInteger(rounded) ? 0 : 1);
}

// The parts of a dimension drawn as plain lines (for programs other than
// Nodus, and the DXF): { extensions: [[p, q]], line: [p, q], arrows:
// [[points]] (filled triangles), bars: [[p, q]], text: { x, y } (its
// baseline's middle) }.  Drawn as Nodus's "triangleBar" ends.
export function dimensionParts(d) {
    const gap = 1;          // between the point measured and its extension line
    const over = 1.5;       // how far the extension line goes past the dimension line
    const arrow = 2.5;      // arrowhead length
    const half = 0.6;       // arrowhead half width
    const bar = 1.5;        // half the bar's length
    const [x0, y0] = d.from;
    const [x1, y1] = d.to;
    const y = d.y;
    // (The extension lines go from the points down to the line)
    const extension = (x, py) => [[x, py + ((y > py) ? gap : -gap)], [x, y + ((y > py) ? over : -over)]];
    const left = Math.min(x0, x1);
    const right = Math.max(x0, x1);
    // Too short for both arrowheads (with a little line between them): the
    // arrowheads go outside, pointing in, and the line runs out to them
    const outside = ((right - left) < ((2 * arrow) + 1));
    const tip = outside ? -arrow : arrow;
    const reach = outside ? (arrow + 1.5) : 0;
    return {
        extensions: [extension(x0, y0), extension(x1, y1)],
        line: [[left - reach, y], [right + reach, y]],
        arrows: [
            [[left, y], [left + tip, y - half], [left + tip, y + half]],
            [[right, y], [right - tip, y - half], [right - tip, y + half]],
        ],
        bars: [[[left, y - bar], [left, y + bar]], [[right, y - bar], [right, y + bar]]],
        text: { x: (left + right) / 2, y: y - 1 },
    };
}
