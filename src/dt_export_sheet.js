// dt_export_sheet.js
//
// The exported drawing (SVG and DXF), laid out on a sheet: the 2D view's
// drawing (dt_drawing.js), moved onto a page with a margin, a title at the
// top and the dimensions (design.export.dimensions) below the tail board.
// The SVG and DXF exports both write this, so they match, except that the
// SVG's page can be a paper size (issue 37), the drawing then being drawn
// to the largest scale that fits; the DXF is always at full size on a
// page sized to fit.  No browser dependencies.
//
// Coordinates are millimetres on the page, x to the right and y down (as
// SVG; the DXF export turns them up the other way).
//
// The dimensions measure positions along the end line, from points on the
// tail board's outside face where the end line crosses each mark (so they
// can be attached to the shapes there in Nodus):
//   edge    each mark from the chosen edge (design.export.from), as the
//           2D view shows them: one line along the board, barred at its
//           ends, an extension line from each mark to it, and each
//           mark's distance from the edge centred on the mark beyond the
//           line (a value too close to its neighbour on a second row).
//           Nodus has no dimension of this kind (its dimensions have
//           their text on their line), so these are plain lines and text
//   chain   the width of each pin and tail, in a row, and the overall width
//           below it
//   none    none

import { t, formatNumber } from './dt_i18n.js';
import { lengthNumber, unitsName } from './dt_units.js';
import { drawingFor } from './dt_drawing.js';
import { jointShape } from './dt_joint.js';
import { cornerGeometry, faceMaps, mapPoint } from './dt_corner.js';
import { angleText, styleName } from './dt_names.js';
import { scaleRatio } from './dt_model.js';

const MARGIN = 15;              // round everything (mm)
const PAPER_MARGIN = 10;        // round everything on a paper size (issue 37)
const TITLE_SIZE = 5;           // the title's text height (mm)
const TEXT_SIZE = 3.528;        // other text (10 pt)
const TITLE_SPACE = 18;         // room for the title above the drawing
const PAPER_TITLE_SPACE = 15;   // the same on a paper size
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
const SYMBOL_OVER = 2;
// A dimension's arrowheads (their length) and the gap either side of its
// text (as Nodus's), which decide whether its text fits between its ends
const DIMENSION_ARROW = 2.5;
const DIMENSION_TEXT_MARGIN = 1;          // how far the centre lines run past the outlines
// Ordinate (single-row edge) dimensions: their line's distance from the
// drawing, the gap between it and their values, and between rows of
// values
const ORDINATE_LINE = 6;
// The circle marking an ordinate dimension's datum (its origin, as ISO 129
// draws an ordinate set, and as Nodus Draw draws it for lines this thin):
// its radius
const ORDINATE_ORIGIN = 0.6;
// (Issue 62) The boards' thickness dimensions, on the edge views: how
// far their lines stand off the boards' ends, and the gap between a line
// and its value
const THICKNESS_STANDOFF = 5;
const THICKNESS_TEXT_GAP = 1.5;
const ORDINATE_TEXT_GAP = 2;
const ORDINATE_ROW = 1.25 * TEXT_SIZE;

// The paper sizes (mm, portrait: width, height), as Nodus Draw has them:
// the ISO A sizes, then US Letter
export const PAPER_SIZES = {
    A0: [841, 1189],
    A1: [594, 841],
    A2: [420, 594],
    A3: [297, 420],
    A4: [210, 297],
    A5: [148, 210],
    A6: [105, 148],
    letter: [215.9, 279.4],
};
// The scales a drawing is made at on a paper size (drawing millimetres
// per page millimetre: 2 is 1:2), the first that fits being chosen: never
// enlarged, and only the usual reducing scales (as Nodus Draw's)
export const DRAWING_SCALES = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
// (issue 75) The enlarging scales (ISO 5455's: 2 is 1:2, 0.5 is 2:1), tried
// before the others for the largest scale that fits
export const ENLARGING_SCALES = [0.1, 0.2, 0.5];

// (issue 75) A design's scale setting (design.export.scale, with 'custom'
// already replaced by design.export.customScale) as the scales to try, in
// order, the first that fits being chosen: 'reduce', full size or smaller
// (DRAWING_SCALES); 'largest', the largest that fits, enlarged if it fits
// enlarged (ENLARGING_SCALES, then DRAWING_SCALES); or a ratio ('2:1',
// '1:5', '3:1' ...: scaleRatio), that scale only, whether it fits or not
export function scalesFor(setting) {
    if (setting === 'largest') {
        return ENLARGING_SCALES.concat(DRAWING_SCALES);
    }
    const ratio = scaleRatio(setting);
    if (ratio !== null) {
        return [ratio];
    }
    return DRAWING_SCALES;
}

// The scale setting a design's export uses: export.scale, or for 'custom'
// the ratio typed in
export function scaleSetting(design) {
    return (design.export.scale === 'custom') ? design.export.customScale : design.export.scale;
}

// A scale as text, as Nodus Draw writes it: "1:n" (or "n:1" for an
// enlargement: issue 75)
export function scaleText(scale) {
    if (scale >= 1) {
        return '1:' + String(Number(scale.toFixed(2)));
    }
    return String(Number((1 / scale).toFixed(2))) + ':1';
}

// The page for a design's export settings: { width, height } (mm), or
// null for 'fit' (a page sized to the drawing)
export function paperFor(page, orientation) {
    const size = PAPER_SIZES[page];
    if (!size) {
        return null;
    }
    const [short, long] = size;
    return (orientation === 'portrait') ? { width: short, height: long } : { width: long, height: short };
}

// The estimated width of some text (about half the text's height a
// character, about right for the usual fonts; bold a little wider)
function textWidth(text, size, bold) {
    return text.length * size * (bold ? 0.55 : 0.5);
}

// Splits text into lines no wider than width (at spaces; a word longer
// than the width gets a line of its own)
function wrapText(text, size, width) {
    const words = text.split(' ');
    const lines = [];
    let line = '';
    for (const word of words) {
        const next = (line === '') ? word : (line + ' ' + word);
        if ((line !== '') && (textWidth(next, size, false) > width)) {
            lines.push(line);
            line = word;
        }
        else {
            line = next;
        }
    }
    lines.push(line);
    return lines;
}

// The sheet for a design:
//   width, height   the page (mm)
//   scale           drawing millimetres per page millimetre (1: full
//                   size; 2: 1:2): the drawing's geometry is made smaller
//                   by it, but the text and the gaps between the rows of
//                   dimensions aren't, and the dimensions' values are the
//                   real sizes
//   shapes          the drawing's shapes (dt_drawing.js), moved onto the page
//   lines           its lines (fold, saw)
//   texts           [{ id, text, x, y, size, anchor ('start' | 'middle' |
//                   'end'), bold }] (x, y: the baseline's start, middle or
//                   end)
//   dimensions      [{ id, from: [x, y], to: [x, y], y (the dimension
//                   line), value (the real size), outside (null, or
//                   'before' or 'after': its text outside that end, too
//                   short for it between them), textWidth (estimated) }]:
//                   horizontal
//   projection      the third-angle projection symbol: { circles: [{ cx,
//                   cy, r }], outline (the cone's side view, a closed
//                   polygon), centreLines: [[p, q]] }, with its caption in
//                   texts
//   double          true for double dovetails (their colours)
//   units           the units of the text and the dimensions' values
//                   (design.boards.units): the geometry is always mm
//
// page: the page size: design.export.page ('fit', a paper size, or
// 'letter') unless given (the DXF is always 'fit' at full size: CAD
// programs have their own pages and scales).  scale: the scale setting
// (scaleSetting(design) unless given; see scalesFor): the drawing is made at
// the first of its scales at which it fits (see below if none does).  On a
// page sized to fit ('fit') it always fits, so 'reduce' and 'largest' are
// both full size, and a given scale is that scale.
export function sheetFor(design, page = design.export.page, scale = scaleSetting(design)) {
    const paper = paperFor(page, design.export.orientation);
    const scales = scalesFor(scale);
    // (The drawing and the end line are worked out once, whatever the
    // scales tried)
    const parts = {
        drawing: drawingFor(design),
        maps: faceMaps(cornerGeometry(design)),
        endLine: jointShape(design).endLine,
    };
    if (paper === null) {
        // (A page sized to fit never enlarges unasked: 'largest' would
        // have no limit)
        return layoutSheet(design, parts, (scales.length === 1) ? scales[0] : 1, null);
    }
    const tried = [];
    for (const each of scales) {
        const sheet = layoutSheet(design, parts, each, paper);
        if (sheet.fits) {
            return sheet;
        }
        tried.push(sheet);
    }
    // Nothing fits (the paper is too small for the title and the text
    // round the drawing, which aren't made smaller, or a given scale is
    // too large for it): the first scale at which making it smaller makes
    // little more difference (within GRID, 5 mm, of the least it runs off
    // the page)
    const least = Math.min(...tried.map((sheet) => sheet.overflow));
    return tried.find((sheet) => (sheet.overflow <= (least + GRID)));
}

// The sheet at a scale, on a page of a fixed size (paper: { width, height
// }) or (paper null) on one sized to fit; fits: whether the drawing fits
// on the page (always true when the page is sized to fit).  parts: the
// design's drawing, face maps and end line (sheetFor)
function layoutSheet(design, parts, scale, paper) {
    const { drawing, maps, endLine } = parts;
    // (issue 38) The units the text and dimensions are in (the geometry
    // is always millimetres)
    const units = design.boards.units;
    // (A narrower margin on paper, leaving more room for the drawing: a
    // printer's own margin is usually 5 mm or less)
    const margin = (paper === null) ? MARGIN : PAPER_MARGIN;
    const width = design.boards.width;
    // The drawing's geometry made smaller by the scale (text sizes and
    // the gaps between rows aren't: they stay readable on the page)
    const shrink = ([x, y]) => [x / scale, y / scale];
    const b = {
        minX: drawing.bounds.minX / scale,
        minY: drawing.bounds.minY / scale,
        maxX: drawing.bounds.maxX / scale,
        maxY: drawing.bounds.maxY / scale,
    };

    // ---- The thicknesses, on the edge views (issue 62) ----
    // Each board's across its far end in each edge view (as the 2D view
    // shows them: dt_drawing.js), its line standing off beyond the end
    // and its value beyond the line's middle: { from, to (the points
    // measured between), line ([p, q]), out (the way it stands off),
    // value, text: { x, y (baseline), anchor } }, in the drawing's
    // coordinates (shrunk); the edge views' labels go below them
    const thicknessSets = drawing.thicknesses.map((m) => {
        const from = shrink(m.from);
        const to = shrink(m.to);
        const [ox, oy] = m.out;
        const at = (p, distance) => [(p[0] + (ox * distance)), (p[1] + (oy * distance))];
        const line = [at(from, THICKNESS_STANDOFF), at(to, THICKNESS_STANDOFF)];
        const middle = at([((from[0] + to[0]) / 2), ((from[1] + to[1]) / 2)], THICKNESS_STANDOFF);
        // Beside a line standing off to the side; below (or above) one
        // standing off downwards (upwards)
        const sideways = (Math.abs(ox) > Math.abs(oy));
        const text = sideways
            ? { x: middle[0] + (ox * THICKNESS_TEXT_GAP), y: middle[1] + (0.36 * TEXT_SIZE), anchor: (ox < 0) ? 'end' : 'start' }
            : { x: middle[0], y: (oy > 0) ? (middle[1] + THICKNESS_TEXT_GAP + (0.72 * TEXT_SIZE)) : (middle[1] - THICKNESS_TEXT_GAP), anchor: 'middle' };
        const textWidthHere = estimatedWidth(dimensionText(m.value, units), TEXT_SIZE);
        const textLeft = (text.anchor === 'start') ? text.x : ((text.anchor === 'end') ? (text.x - textWidthHere) : (text.x - (textWidthHere / 2)));
        const box = {
            minX: Math.min(textLeft, from[0], to[0], line[0][0], line[1][0]),
            maxX: Math.max(textLeft + textWidthHere, from[0], to[0], line[0][0], line[1][0]),
            minY: Math.min(text.y - (0.72 * TEXT_SIZE), from[1], to[1], line[0][1], line[1][1]),
            maxY: Math.max(text.y + (0.25 * TEXT_SIZE), from[1], to[1], line[0][1], line[1][1]),
        };
        return { key: m.key, edge: m.edge, from, to, line, out: m.out, value: m.value, text, box };
    });
    // (The page has room for them at the sides and the top; below, the
    // edge views' labels go below them, see edgeLabelY)
    for (const m of thicknessSets) {
        b.minX = Math.min(b.minX, m.box.minX);
        b.maxX = Math.max(b.maxX, m.box.maxX);
        b.minY = Math.min(b.minY, m.box.minY);
    }
    // The bottom of each edge view's thicknesses (for its label)
    const thicknessBottom = (edge) => thicknessSets.filter((m) => (m.edge === edge)).reduce((y, m) => Math.max(y, m.box.maxY), -Infinity);

    // ---- The dimensions, in the drawing's coordinates (shrunk) ----
    // The tail board's below the drawing, from points where the end line
    // crosses each mark on its outside face (mapped as the drawing is);
    // (issue 58) the pin board's, when the reference edge is offset, above
    // it, from points along the top of its face.  Each board's are
    // measured from its own reference edge.
    const below = b.maxY;
    const above = b.minY;
    const raw = [];
    // Whether a dimension (its length on the page, and its value) is too
    // short for its text between its arrowheads: its text goes outside
    const tooShort = (length, value) => (
        length < (estimatedWidth(dimensionText(value, units), TEXT_SIZE) + (2 * DIMENSION_TEXT_MARGIN) + (2 * DIMENSION_ARROW))
    );
    // One board's dimensions (set: from the drawing), from the points
    // given by point(x), in rows from base, going down (way 1) or up (-1)
    const addDimensions = (set, point, base, way) => {
        const marks = [set.x0].concat(set.ticks, [set.x1]);
        const rowY = (row) => (base + (way * (FIRST_ROW + (row * ROW))));
        if (design.export.dimensions === 'edge') {
            // Each mark from the board's reference edge, in a single row
            // (ordinate dimensions: see ordinateRows and dimensionParts)
            const edge = (design.export.from === 'top') ? set.x0 : set.x1;
            const others = marks.filter((p) => (Math.abs(p - edge) > 1e-9));
            const datum = point(edge);
            const ends = others.map((p) => point(p));
            const values = others.map((p) => Math.abs(p - edge));
            // The line, nearer the drawing than the first row of other
            // dimensions (the values are beyond it)
            const lineY = base + (way * ORDINATE_LINE);
            // (The line runs from the datum to the furthest mark)
            const furthest = ends.reduce((f, e) => ((Math.abs(e[0] - datum[0]) > Math.abs(f[0] - datum[0])) ? e : f), datum);
            const rows = ordinateRows(ends.map((e) => e[0]), values.map((v) => estimatedWidth(dimensionText(v, units), TEXT_SIZE)));
            others.forEach((p, k) => {
                // The value's baseline, and how far its text reaches (its
                // bottom below the drawing, its top above it)
                const textY = (way > 0)
                    ? (lineY + ORDINATE_TEXT_GAP + (0.72 * TEXT_SIZE) + (rows[k] * ORDINATE_ROW))
                    : (lineY - ORDINATE_TEXT_GAP - (rows[k] * ORDINATE_ROW));
                const reach = (way > 0) ? (textY + (0.25 * TEXT_SIZE)) : (textY - (0.72 * TEXT_SIZE));
                raw.push({
                    from: datum, to: ends[k], y: lineY, value: values[k],
                    ordinate: true, way, textY, reach,
                    // (The first of a board's carries the line, the datum's
                    // extension line and the bars at the line's ends)
                    first: (k === 0), lineTo: furthest[0],
                });
            });
        }
        else if (design.export.dimensions === 'chain') {
            // The pins and tails in a row; those too short for their text
            // between their arrowheads (which have it outside an end) in a
            // row of their own, nearer the drawing, so that their text is
            // clear of their neighbours'
            const links = [];
            for (let k = 0; k < (marks.length - 1); k++) {
                const from = point(marks[k]);
                const to = point(marks[k + 1]);
                const value = marks[k + 1] - marks[k];
                links.push({ from, to, value, short: tooShort(Math.abs(to[0] - from[0]), value) });
            }
            const split = links.some((link) => link.short);
            for (const link of links) {
                const row = ((!split) || link.short) ? 0 : 1;
                raw.push({ from: link.from, to: link.to, y: rowY(row), value: link.value });
            }
            raw.push({ from: point(set.x0), to: point(set.x1), y: rowY(split ? 2 : 1), value: set.x1 - set.x0 });
        }
    };
    addDimensions(drawing.dimensions, (p) => shrink(mapPoint(maps.tail, [p, endLine])), below, 1);
    if (drawing.pinDimensions) {
        addDimensions(drawing.pinDimensions, (p) => shrink(mapPoint(maps.pin, [p, drawing.pinDimensions.faceY])), above, -1);
    }
    // (The highest of the pin board's rows, if any)
    // (An ordinate dimension's values are beyond its line: these are
    // given as where an ordinary dimension's line would be with its text
    // there, so that the labels and the symbol go clear of them, below:
    // its text's height above the bottom of them; above: its text and a
    // millimetre below the top of them)
    const highest = raw.reduce((y, d) => Math.min(y, d.ordinate ? (d.reach + 1 + TEXT_SIZE) : d.y), above);
    const lowest = raw.reduce((y, d) => Math.max(y, d.ordinate ? (d.reach - TEXT_SIZE) : d.y), below);

    // ---- The title ----
    // The design's name and what it is, with the scale at the end of the
    // line below the title ("full size", or e.g. "scale 1:5")
    const name = (design.name === '') ? t('sheet.untitled') : design.name;
    const title = t('sheet.title', { name });
    const subtitle = t('sheet.subtitle', {
        style: styleName(design.joint.style),
        angle: angleText(design.joint.angle),
        width: lengthNumber(width, units, 1),
        tail: lengthNumber(design.boards.tailThickness, units, 1),
        pin: lengthNumber(design.boards.pinThickness, units, 1),
        units: unitsName(units),
        scale: (scale === 1) ? t('sheet.fullSize') : t('sheet.scale', { scale: scaleText(scale) }),
    });
    // On a page sized to fit, the page is made wide enough for the title
    // and the line below it; on paper, the line below it is wrapped to
    // the page's width, and the title made smaller if need be
    let titleSize = TITLE_SIZE;
    let subtitleLines = [subtitle];
    if (paper !== null) {
        const room = paper.width - (2 * margin);
        // (The title shares its line with the scale, at the right)
        const scaleRoom = (scale === 1) ? 0 : (textWidth(t('sheet.scaleNote', { scale: scaleText(scale) }), TITLE_SIZE, true) + GRID);
        titleSize = Math.min(TITLE_SIZE, (room - scaleRoom) / Math.max(1, title.length * 0.55));
        subtitleLines = wrapText(subtitle, TEXT_SIZE, room);
    }
    // (Each line of the subtitle after the first moves the drawing down)
    // (A little less room on paper, which is closer to full)
    const titleSpace = ((paper === null) ? TITLE_SPACE : PAPER_TITLE_SPACE) + ((subtitleLines.length - 1) * 1.6 * TEXT_SIZE);

    // ---- The page ----
    // The tail board's label goes below the dimensions
    const tailLabelY = lowest + LABEL_GAP + TEXT_SIZE + ((lowest > below) ? TEXT_SIZE : 0);
    // ... and the pin board's above its own, if it has them (a dimension's
    // text is above its line, about 1 mm off it)
    const pinLabelY = (highest < above) ? (highest - 1 - TEXT_SIZE - LABEL_GAP) : null;
    // The top of what is above the drawing: the pin board's label
    const topmost = (pinLabelY !== null) ? (pinLabelY - TEXT_SIZE) : (b.minY - LABEL_GAP - TEXT_SIZE);
    const contentWidth = b.maxX - b.minX;
    // The projection symbol goes at the right, below the dimensions, with
    // its caption below it (on paper, in the bottom right corner if it's
    // clear of the drawing there: see below)
    const symbolHeight = SYMBOL_DIAMETER + LABEL_GAP + TEXT_SIZE;
    const captionWidth = textWidth(t('sheet.projection'), TEXT_SIZE, false);
    const symbolWidth = Math.max((2 * SYMBOL_DIAMETER) + SYMBOL_GAP, captionWidth);
    let symbolTop = lowest + LABEL_GAP;
    // Moves a point from the drawing onto the page: below the title, with
    // room for the pin board's label above it
    // (By whole millimetres, so that the drawing's corners stay on a
    // millimetre grid at full size)
    const dx = Math.ceil(margin - b.minX);
    const dy = Math.ceil((margin + titleSpace) - topmost);
    const move = ([x, y]) => [x + dx, y + dy];
    // The room the drawing needs (not counting the title, which is fitted
    // to the page instead)
    const needWidth = Math.max(contentWidth, symbolWidth) + (2 * margin);
    // (The symbol below the dimensions, and the drawing without it, on
    // the page)
    // (With a little to spare below on a page sized to fit)
    const spare = (paper === null) ? 2 : 0;
    const belowBottom = Math.max(tailLabelY, symbolTop + symbolHeight) + spare + dy;
    const drawingBottom = tailLabelY + spare + dy;
    let pageWidth;
    let pageHeight;
    let fits = true;
    let overflow = 0;
    if (paper === null) {
        const titleWidth = Math.max(textWidth(title, TITLE_SIZE, true), textWidth(subtitle, TEXT_SIZE, false));
        pageWidth = Math.ceil(((Math.max(contentWidth, titleWidth) + (2 * margin)) / GRID) - 1e-9) * GRID;
        pageHeight = Math.ceil(((belowBottom + margin) / GRID) - 1e-9) * GRID;
    }
    else {
        pageWidth = paper.width;
        pageHeight = paper.height;
        // The symbol in the page's bottom right corner if it's clear of
        // the drawing there (beside it, or below it); otherwise below the
        // dimensions, as on a page sized to fit
        // (Clear of two boxes: the views with their labels, and the
        // dimensions below them with the tail board's label, each with a
        // gap round it)
        const corner = {
            minX: pageWidth - margin - symbolWidth,
            minY: pageHeight - margin - symbolHeight - TEXT_SIZE,
            maxX: pageWidth - margin,
            maxY: pageHeight - margin,
        };
        const views = {
            minX: b.minX + dx, minY: b.minY + dy,
            maxX: b.maxX + dx, maxY: Math.max(b.maxY, thicknessBottom('top'), thicknessBottom('bottom')) + dy + LABEL_GAP + TEXT_SIZE,
        };
        const tailLabel = drawing.labels.find((label) => (label.key === 'view.tailBoard'));
        const xs = raw.flatMap((d) => [d.from[0], d.to[0]]);
        if (tailLabel) {
            const half = textWidth(t(tailLabel.key), TEXT_SIZE, false) / 2;
            xs.push((tailLabel.x / scale) - half, (tailLabel.x / scale) + half);
        }
        const stack = {
            minX: Math.min(...xs) + dx, minY: b.maxY + dy,
            maxX: Math.max(...xs) + dx, maxY: drawingBottom,
        };
        const apart = (p, q) => ((p.maxX + GRID) <= q.minX) || ((q.maxX + GRID) <= p.minX)
            || ((p.maxY + LABEL_GAP) <= q.minY) || ((q.maxY + LABEL_GAP) <= p.minY);
        const clear = (apart(corner, views) && ((xs.length === 0) || apart(corner, stack)));
        const cornerTop = corner.minY + TEXT_SIZE;
        if (clear) {
            symbolTop = cornerTop - dy;
        }
        // How far the drawing runs off the page, if it does
        const bottom = clear ? drawingBottom : belowBottom;
        overflow = Math.max(0, needWidth - pageWidth, bottom - (pageHeight - margin));
        fits = (overflow < 1e-9);
    }
    const captionY = symbolTop + SYMBOL_DIAMETER + LABEL_GAP + TEXT_SIZE;

    const shapes = drawing.shapes.map((sh, i) => ({ ...sh, id: 'shape-' + String(i + 1), points: sh.points.map((p) => move(shrink(p))) }));
    const lines = drawing.lines.map((l, i) => ({ ...l, id: 'line-' + String(i + 1), points: l.points.map((p) => move(shrink(p))) }));
    const texts = [];
    texts.push({ id: 'title', text: title, x: margin, y: margin + TITLE_SIZE, size: titleSize, anchor: 'start', bold: true });
    subtitleLines.forEach((line, k) => {
        texts.push({
            id: (k === 0) ? 'subtitle' : ('subtitle-' + String(k + 1)),
            text: line,
            x: margin, y: margin + TITLE_SIZE + ((k + 1) * 1.6 * TEXT_SIZE), size: TEXT_SIZE, anchor: 'start', bold: false,
        });
    });
    // The drawing's labels
    drawing.labels.forEach((label, i) => {
        let [x, y] = move(shrink([label.x, label.y]));
        if (label.key === 'view.tailBoard') {
            y = tailLabelY + dy;
        }
        else if ((label.key === 'view.pinBoard') && (pinLabelY !== null)) {
            y = pinLabelY + dy;
        }
        else if (label.place === 'above') {
            y -= LABEL_GAP;
        }
        else {
            // (An edge view's label below its thicknesses, issue 62)
            const edge = { 'view.topEdge': 'top', 'view.bottomEdge': 'bottom' }[label.key];
            if (edge !== undefined) {
                y = Math.max(y, thicknessBottom(edge) + dy);
            }
            y += LABEL_GAP + TEXT_SIZE;
        }
        texts.push({ id: 'label-' + String(i + 1), text: t(label.key), x, y, size: TEXT_SIZE, anchor: label.anchor, bold: false });
    });
    // The projection symbol, right-aligned with the page's margin: the end
    // view (two circles) on the left, the cone's side view on the right,
    // its small end towards them
    const r = SYMBOL_DIAMETER / 2;
    const right = pageWidth - margin;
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
    // (Its caption centred below it, but kept inside the margin)
    const captionX = Math.min((cx - r + right) / 2, right - (captionWidth / 2));
    texts.push({ id: 'projection', text: t('sheet.projection'), x: captionX, y: captionY + dy, size: TEXT_SIZE, anchor: 'middle', bold: false });
    // (issue 37) A drawing not at full size says its scale, large, at the
    // top right, where a title block gives it (as well as at the end of
    // the line below the title)
    if (scale !== 1) {
        texts.push({
            id: 'scale', text: t('sheet.scaleNote', { scale: scaleText(scale) }),
            x: pageWidth - margin, y: margin + TITLE_SIZE, size: TITLE_SIZE, anchor: 'end', bold: true,
        });
    }
    // A dimension too short for its text between its arrowheads has the
    // text outside, as Nodus draws it (text ->|---|<--): before the left
    // end for one at the drawing's left edge (clear of the rest), after
    // the right end otherwise
    const leftmost = Math.min(...raw.map((d) => Math.min(d.from[0], d.to[0])));
    const dimensions = raw.map((d, i) => {
        const textWidth = estimatedWidth(dimensionText(d.value, units), TEXT_SIZE);
        const left = Math.min(d.from[0], d.to[0]);
        let outside = null;
        if ((!d.ordinate) && tooShort(Math.abs(d.to[0] - d.from[0]), d.value)) {
            outside = (Math.abs(left - leftmost) < 1e-6) ? 'before' : 'after';
        }
        return {
            id: 'dimension-' + String(i + 1),
            from: move(d.from),
            to: move(d.to),
            y: d.y + dy,
            value: d.value,
            outside,
            textWidth,
            // Ordinate (single-row edge) dimensions: their value's
            // baseline, and the line's ends (see dimensionParts)
            ordinate: (d.ordinate === true),
            textY: (d.ordinate === true) ? (d.textY + dy) : undefined,
            first: (d.first === true),
            lineTo: (d.ordinate === true) ? (d.lineTo + dx) : undefined,
        };
    });
    // The thicknesses, on the page
    const thicknesses = thicknessSets.map((m, i) => ({
        id: 'thickness-' + String(i + 1),
        key: m.key, edge: m.edge, value: m.value, out: m.out,
        from: move(m.from), to: move(m.to), line: m.line.map(move),
        text: { ...m.text, x: m.text.x + dx, y: m.text.y + dy },
    }));
    return {
        width: pageWidth, height: pageHeight, scale, fits, overflow, units,
        shapes, lines, texts, dimensions, thicknesses, projection, double: drawing.double, textSize: TEXT_SIZE,
    };
}

// A dimension's value (mm) as text: in millimetres, one decimal place,
// trailing zeros left off (as Nodus shows it with trimZeros); in inches
// (issue 38), as a fraction (to 1/64") or a decimal
export function dimensionText(value, units = 'mm') {
    if (units === 'in') {
        return lengthNumber(value, units);
    }
    const rounded = Math.round(value * 10) / 10;
    return formatNumber(rounded, Number.isInteger(rounded) ? 0 : 1);
}

// The parts of a dimension drawn as plain lines (for programs other than
// Nodus, and the DXF): { extensions: [[p, q]], lines: [[p, q]], arrows:
// [[points]] (filled triangles), bars: [[p, q]], circles: [{ cx, cy, r }]
// (unfilled: an ordinate dimension's origin), text: { x, y } (its
// baseline's middle) }.  Drawn as Nodus's "triangleBar" ends (an ordinate
// dimension: see below).
//
// With its text between the ends (d.outside null): |<-- 25 -->|, the text
// above the line.  Too short for that (d.outside 'before' or 'after'), as
// Nodus draws it: the text beyond one end, centred on the line, the line
// between the ends barred at each, and an arrowhead pointing in at each
// end from outside: a short leader from the text, and a short tail past
// the other end (text ->|---|<--).
export function dimensionParts(d) {
    const gap = 1;          // between the point measured and its extension line
    const over = 1.5;       // how far the extension line goes past the dimension line
    const arrow = DIMENSION_ARROW;
    const half = 0.6;       // arrowhead half width
    const bar = 1.5;        // half the bar's length
    const tail = 3;         // the outside arrow's line past the far end
    const [x0, y0] = d.from;
    const [x1, y1] = d.to;
    const y = d.y;
    // (The extension lines go from the points down to the line)
    const extension = (x, py) => [[x, py + ((y > py) ? gap : -gap)], [x, y + ((y > py) ? over : -over)]];
    const left = Math.min(x0, x1);
    const right = Math.max(x0, x1);
    // An arrowhead with its tip at x, pointing the way given (1: right)
    const head = (x, way) => [[x, y], [x - (way * arrow), y - half], [x - (way * arrow), y + half]];
    const bars = [[[left, y - bar], [left, y + bar]], [[right, y - bar], [right, y + bar]]];
    const extensions = [extension(x0, y0), extension(x1, y1)];
    if (d.ordinate) {
        // An ordinate dimension (edge dimensions in a single row), in ISO
        // 129's style, as Nodus Draw draws an ordinate set: an extension
        // line from its mark to the line, the line from the datum (the
        // edge measured from, d.from) to the mark with an arrowhead there
        // pointing away from the datum, and its value centred on the mark
        // beyond the line (in its row: d.textY).  (Each mark's line runs
        // from the datum, so together they make one line out to the
        // furthest mark, the nearer marks' arrowheads on it.)  The first
        // of a board's also has the datum's extension line and the small
        // circle marking the datum (its origin); the datum's own value
        // (0) is not shown.
        const datumX = x0;
        // (1: the mark is to the right of the datum)
        const way = (x1 >= datumX) ? 1 : -1;
        return {
            extensions: d.first ? extensions : [extension(x1, y1)],
            // (The line stops at the arrowhead's base, under it)
            lines: [[[datumX, y], [x1 - (way * arrow), y]]],
            arrows: [head(x1, way)],
            bars: [],
            circles: d.first ? [{ cx: datumX, cy: y, r: ORDINATE_ORIGIN }] : [],
            text: { x: x1, y: d.textY },
        };
    }
    if (!d.outside) {
        return {
            extensions,
            lines: [[[left, y], [right, y]]],
            arrows: [head(left, -1), head(right, 1)],
            bars,
            circles: [],
            text: { x: (left + right) / 2, y: y - 1 },
        };
    }
    const after = (d.outside === 'after');
    // The text's middle: past the end, beyond the arrowhead and a margin
    // (as Nodus's textAt: dimensionTextAt)
    const halfText = ((d.textWidth || 0) / 2) + DIMENSION_TEXT_MARGIN;
    const textX = after ? (right + arrow + halfText) : (left - arrow - halfText);
    const near = after ? right : left;
    const far = after ? left : right;
    // (Pointing in: from outside each end towards the other)
    const inNear = after ? -1 : 1;
    return {
        extensions,
        lines: [
            [[left, y], [right, y]],
            // The leader from the text to the near end
            [[near - (inNear * arrow), y], [near, y]],
            // The tail into the far end from outside
            [[far + (inNear * (arrow + tail)), y], [far, y]],
        ],
        arrows: [head(near, inNear), head(far, -inNear)],
        bars,
        circles: [],
        // (Centred on the line: the baseline a third of the text's height
        // below it)
        text: { x: textX, y: y + (TEXT_SIZE * 0.35) },
    };
}

// The parts of a thickness dimension (issue 62), drawn as plain lines, as
// dimensionParts: { extensions, lines, arrows, bars, text: { x, y,
// anchor } }.  Its line stands off from the board's end (m.line), with
// extension lines from just off the board to just beyond it, and an
// arrowhead at each end pointing out to the extension lines (or, on a
// line too short for them, pointing in from outside, each with a short
// tail).
export function thicknessParts(m) {
    const gap = 1;
    const over = 1.5;
    const arrow = DIMENSION_ARROW;
    const half = 0.6;
    const [ox, oy] = m.out;
    const [p, q] = m.line;
    const extension = (point, end) => [[point[0] + (ox * gap), point[1] + (oy * gap)], [end[0] + (ox * over), end[1] + (oy * over)]];
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const ux = (q[0] - p[0]) / length;
    const uy = (q[1] - p[1]) / length;
    // An arrowhead with its tip at t, pointing along (dx, dy)
    const head = (t, dx, dy) => [t, [t[0] - (dx * arrow) - (dy * half), t[1] - (dy * arrow) + (dx * half)], [t[0] - (dx * arrow) + (dy * half), t[1] - (dy * arrow) - (dx * half)]];
    const inside = (length >= (3 * arrow));
    const lines = [[p, q]];
    let arrows;
    if (inside) {
        arrows = [head(p, -ux, -uy), head(q, ux, uy)];
    }
    else {
        arrows = [head(p, ux, uy), head(q, -ux, -uy)];
        lines.push([[p[0] - (ux * 2 * arrow), p[1] - (uy * 2 * arrow)], p]);
        lines.push([q, [q[0] + (ux * 2 * arrow), q[1] + (uy * 2 * arrow)]]);
    }
    return {
        extensions: [extension(m.from, p), extension(m.to, q)],
        lines,
        arrows,
        bars: [],
        circles: [],
        text: m.text,
    };
}

// Where a dimension's text is along its line, from the line's middle,
// as Nodus's textAt (mm, positive towards the right end): 0 (absent) in
// the middle, or just outside an end, past the arrowhead
export function dimensionTextAt(d) {
    if (!d.outside) {
        return 0;
    }
    const length = Math.abs(d.to[0] - d.from[0]);
    const halfText = ((d.textWidth || 0) / 2) + DIMENSION_TEXT_MARGIN;
    const at = (length / 2) + DIMENSION_ARROW + halfText;
    return (d.outside === 'after') ? at : -at;
}

// The rows of ordinate (single-row edge) dimensions' values, as the 2D
// view staggers them: xs, the marks' x on the page; widths, their
// values' estimated widths.  Each value is centred on its mark; taken
// from left to right, each goes in the first row (0 nearest the line)
// where it clears the last value in that row.  Returns each one's row.
export function ordinateRows(xs, widths) {
    const order = xs.map((x, k) => k).sort((j, k) => (xs[j] - xs[k]));
    const rows = new Array(xs.length).fill(0);
    const rightmost = [];          // row -> the right of its last value
    for (const k of order) {
        const left = xs[k] - (widths[k] / 2);
        let row = 0;
        while ((row < rightmost.length) && (left < (rightmost[row] + DIMENSION_TEXT_MARGIN))) {
            row += 1;
        }
        rows[k] = row;
        rightmost[row] = xs[k] + (widths[k] / 2);
    }
    return rows;
}

// The estimated width of a dimension's text (numbers: about 0.55 of the
// text's height a character)
function estimatedWidth(text, size) {
    return text.length * size * 0.55;
}
