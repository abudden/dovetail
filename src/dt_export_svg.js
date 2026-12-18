// dt_export_svg.js
//
// The drawing as a Nodus Draw drawing: an SVG file in Nodus's own form
// (Nodus's userguide/file-format.md), which any SVG viewer shows too.  No
// browser dependencies.
//
//   * One page: a paper size (design.export.page and orientation, A4
//     landscape unless changed) with the drawing at the largest scale
//     that fits (1:1 if it does), or (page 'fit') sized to the drawing at
//     full size; 1 SVG unit = 1 mm on the page.  A page drawn to scale
//     has nodus:scale, as Nodus Draw writes it (drawing millimetres per
//     page millimetre: 5 for 1:5), so that Nodus shows the dimensions
//     (and any lengths measured) at their real sizes; the page says its
//     scale too.
//   * In an inch design (issue 38) the text and dimensions are in inches,
//     but the geometry is still millimetres (Nodus works in them): each
//     dimension is given its own text, the size in inches.
//   * Three layers (Inkscape layers, which Nodus and Inkscape read):
//     Outlines (the boards' faces, the edge view, the fold and saw lines),
//     Text (title and labels) and Dimensions.
//   * Each dimension is a group with its description in nodus:dimension,
//     its ends attached to anchor points on the shapes they measure (added
//     to those shapes in nodus:anchors), so that they stay attached when
//     the drawing is edited in Nodus.  As Nodus does itself, the group
//     also holds the dimension drawn with ordinary SVG (lines, arrowheads
//     and text), so that other programs show it.  The document is marked
//     "generated", so Nodus draws the dimensions again from their
//     descriptions when it opens the file.  The single-row edge
//     dimensions are each board's one Nodus ordinate dimension (a set of
//     positions measured from one datum, its reference edge).

import { t } from './dt_i18n.js';
import { sheetFor, dimensionParts, thicknessParts, dimensionText, dimensionTextAt } from './dt_export_sheet.js';
import { woodColours } from './dt_colours.js';

const OUTLINE = '#000000';
const OUTLINE_WIDTH = 0.25;
const FOLD = '#2f6fbf';
const SAW = '#c0392b';
const DIMENSION = '#000000';
const DIMENSION_WIDTH = 0.18;
const FONT = 'Noto Sans';

// Numbers: millimetres to 3 decimal places, without trailing zeros
function n(value) {
    const text = (Math.round(value * 1000) / 1000).toFixed(3).replace(/\.?0+$/, '');
    return (text === '-0') ? '0' : text;
}

// An anchor point's fraction of its shape's box (0 to 1), to 9 decimal
// places, without trailing zeros.  Not to n()'s 3 places: Nodus puts a
// dimension's end where its anchor is, a fraction of the shape's width
// from its left, so 0.001 of a 135 mm wide shape would move it by 0.14 mm
// (an edge at 120 measured as 119.9)
function fraction(value) {
    const text = (Math.round(value * 1e9) / 1e9).toFixed(9).replace(/\.?0+$/, '');
    return (text === '-0') ? '0' : text;
}

// Text in an element (quotes needn't be escaped)
function escapeText(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeXml(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

// JSON in a single-quoted attribute (double quotes are left as they are,
// as Nodus writes it)
function escapeJsonAttribute(json) {
    return json.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/'/g, '&apos;');
}

// A path through some points; closed: back to the first
function pathData(points, closed) {
    const d = points.map(([x, y], i) => `${(i === 0) ? 'M' : 'L'} ${n(x)} ${n(y)}`).join(' ');
    return closed ? (d + ' Z') : d;
}

// The bounding box of some points
function boxOf(points) {
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

// Finds a shape with a corner at a point, and gives it an anchor point
// there (once), for a dimension to be attached to: { objectId, anchor },
// or null if no shape has a corner there
// (view: the shapes looked at, 'faces' for the joint's dimensions or
// 'edge' for the boards' thicknesses on the edge views)
function anchorAt(shapes, anchors, point, view = 'faces') {
    const [px, py] = point;
    // The dimensions measure the tail board's face, below the point: the
    // shapes there first
    const below = (s) => (Math.min(...s.points.map(([, y]) => y)) >= (py - 1e-6));
    const ordered = shapes.filter(below).concat(shapes.filter((s) => !below(s)));
    for (const s of ordered) {
        if (s.view !== view) {
            continue;
        }
        if (!s.points.some(([x, y]) => ((Math.abs(x - px) < 1e-6) && (Math.abs(y - py) < 1e-6)))) {
            continue;
        }
        const list = anchors.get(s.id) || [];
        // (Of the box of the shape as it is written, and of the point as
        // its dimension's end is written: both to n()'s 3 places, so that
        // the anchor is exactly where Nodus finds the end)
        const box = boxOf(s.points.map(([x, y]) => [Number(n(x)), Number(n(y))]));
        const [wx, wy] = [Number(n(px)), Number(n(py))];
        const fx = (box.maxX > box.minX) ? ((wx - box.minX) / (box.maxX - box.minX)) : 0;
        const fy = (box.maxY > box.minY) ? ((wy - box.minY) / (box.maxY - box.minY)) : 0;
        let anchor = list.find((a) => ((Math.abs(a.fx - fx) < 1e-9) && (Math.abs(a.fy - fy) < 1e-9)));
        if (!anchor) {
            anchor = { id: 'a' + String(list.length + 1), fx, fy };
            list.push(anchor);
            anchors.set(s.id, list);
        }
        return { objectId: s.id, anchor: anchor.id };
    }
    return null;
}

// A board's ordinate (single-row edge) dimensions, `set` (the first of
// them carries the line: see dimensionParts), as one Nodus ordinate
// dimension: its datum (the reference edge, d.from, the same for all of
// them) and each mark (d.to) as a position, attached to the shapes' corners
// as the other dimensions' ends are.  In its group, the set drawn with plain
// lines and text too, for other programs (Nodus draws it again from its
// description).  In ISO 129's style, as Nodus Draw draws new ordinate
// sets: an arrowhead at each position pointing away from the datum, the
// datum marked by a small circle and its "0" not shown (hideZero).
function ordinateGroup(set, sheet, anchors) {
    const first = set[0];
    const end = (point) => {
        const e = { x: Number(n(point[0])), y: Number(n(point[1])) };
        const anchor = anchorAt(sheet.shapes, anchors, point);
        if (anchor !== null) {
            e.anchor = anchor;
        }
        return e;
    };
    const ends = [end(first.from)].concat(set.map((d) => end(d.to)));
    const description = {
        measure: 'ordinate',
        orientation: 'horizontal',
        ends: [ends[0], ends[1]],
        // (The rest of the positions after the first: Nodus's "points")
        offset: Number(n(first.y - ends[0].y)),
        decimals: 1,
        trimZeros: true,
        showUnit: false,
        arrow: 'triangle',
        extensions: true,
        hideZero: true,
    };
    if (ends.length > 2) {
        description.points = ends.slice(2);
    }
    // (issue 38) An inch design's values are given as their own texts, the
    // datum's first, as the other dimensions' are (Nodus measures in
    // millimetres)
    if (sheet.units === 'in') {
        description.texts = [dimensionText(0, sheet.units)].concat(set.map((d) => dimensionText(d.value, sheet.units)));
    }
    const children = [];
    let k = 0;
    for (const d of set) {
        const p = dimensionParts(d);
        for (const [a, b] of p.extensions.concat(p.bars, p.lines)) {
            k += 1;
            children.push(`<path id="${first.id}-${k}" d="${pathData([a, b], false)}" fill="none" stroke="${DIMENSION}" stroke-width="${DIMENSION_WIDTH}"/>`);
        }
        for (const arrow of p.arrows) {
            k += 1;
            children.push(`<path id="${first.id}-${k}" d="${pathData(arrow, true)}" fill="${DIMENSION}" stroke="none"/>`);
        }
        for (const c of p.circles) {
            k += 1;
            children.push(`<circle id="${first.id}-${k}" cx="${n(c.cx)}" cy="${n(c.cy)}" r="${n(c.r)}" fill="none" stroke="${DIMENSION}" stroke-width="${DIMENSION_WIDTH}"/>`);
        }
        k += 1;
        children.push(`<text id="${first.id}-${k}" x="${n(p.text.x)}" y="${n(p.text.y)}" font-family="${FONT}" font-size="${n(sheet.textSize)}" text-anchor="middle" fill="${DIMENSION}">${escapeText(dimensionText(d.value, sheet.units))}</text>`);
    }
    return `      <g id="${first.id}" nodus:dimension='${escapeJsonAttribute(JSON.stringify(description))}'>\n        ${children.join('\n        ')}\n      </g>`;
}

// The design's drawing as a Nodus SVG file (text)
export function nodusSvg(design) {
    const sheet = sheetFor(design);
    const colours = woodColours(sheet.double);
    const anchors = new Map();       // shape id -> [{ id, fx, fy }]

    // ---- The dimensions (first, so that the shapes get their anchors) ----
    const dimensionGroups = [];
    // Each board's ordinate dimensions, in order, each set started by its
    // first (d.first), as one Nodus ordinate dimension
    const ordinateSets = [];
    for (const d of sheet.dimensions) {
        if (d.ordinate) {
            if (d.first || (ordinateSets.length === 0)) {
                ordinateSets.push([]);
            }
            ordinateSets[ordinateSets.length - 1].push(d);
        }
    }
    for (const set of ordinateSets) {
        dimensionGroups.push(ordinateGroup(set, sheet, anchors));
    }
    for (const d of sheet.dimensions) {
        if (d.ordinate) {
            continue;
        }
        const ends = [d.from, d.to].map((point) => {
            const end = { x: Number(n(point[0])), y: Number(n(point[1])) };
            const anchor = anchorAt(sheet.shapes, anchors, point);
            if (anchor !== null) {
                end.anchor = anchor;
            }
            return end;
        });
        // The dimension line is below its first end (offset positive is
        // below a horizontal dimension measured left to right, as y is
        // down); measured from left to right
        if (ends[0].x > ends[1].x) {
            ends.reverse();
        }
        const description = {
            measure: 'linear',
            orientation: 'horizontal',
            ends,
            offset: Number(n(d.y - ends[0].y)),
            decimals: 1,
            trimZeros: true,
            showUnit: false,
            arrow: 'triangleBar',
            extensions: true,
        };
        // A short dimension's text outside an end, where Nodus puts it when
        // it draws the dimension again (textAt: from the line's middle)
        if (d.outside) {
            description.textAt = Number(n(dimensionTextAt(d)));
        }
        // (issue 38) Nodus measures in millimetres: an inch design's
        // dimensions are given their own text, the size in inches (which
        // Nodus shows in place of the measurement)
        if (sheet.units === 'in') {
            description.text = dimensionText(d.value, sheet.units);
        }
        const p = dimensionParts(d);
        const children = [];
        let k = 0;
        const childId = () => {
            k += 1;
            return `${d.id}-${k}`;
        };
        for (const [a, b] of p.extensions.concat(p.bars, p.lines)) {
            children.push(`<path id="${childId()}" d="${pathData([a, b], false)}" fill="none" stroke="${DIMENSION}" stroke-width="${DIMENSION_WIDTH}"/>`);
        }
        for (const arrow of p.arrows) {
            children.push(`<path id="${childId()}" d="${pathData(arrow, true)}" fill="${DIMENSION}" stroke="none"/>`);
        }
        children.push(`<text id="${childId()}" x="${n(p.text.x)}" y="${n(p.text.y)}" font-family="${FONT}" font-size="${n(sheet.textSize)}" text-anchor="middle" fill="${DIMENSION}">${escapeText(dimensionText(d.value, sheet.units))}</text>`);
        dimensionGroups.push(`      <g id="${d.id}" nodus:dimension='${escapeJsonAttribute(JSON.stringify(description))}'>\n        ${children.join('\n        ')}\n      </g>`);
    }

    // ---- The thicknesses (issue 62): aligned Nodus dimensions, square to
    // the boards' faces, across their ends on the edge views ----
    for (const m of sheet.thicknesses) {
        const ends = [m.from, m.to].map((point) => {
            const end = { x: Number(n(point[0])), y: Number(n(point[1])) };
            const anchor = anchorAt(sheet.shapes, anchors, point, 'edge');
            if (anchor !== null) {
                end.anchor = anchor;
            }
            return end;
        });
        // (Nodus's offset: from the first end to the line, along the
        // line's direction turned a quarter towards +y from +x)
        const length = Math.hypot(m.to[0] - m.from[0], m.to[1] - m.from[1]);
        const normal = [-(m.to[1] - m.from[1]) / length, (m.to[0] - m.from[0]) / length];
        const offset = ((m.line[0][0] - m.from[0]) * normal[0]) + ((m.line[0][1] - m.from[1]) * normal[1]);
        const description = {
            measure: 'linear',
            orientation: 'aligned',
            ends,
            offset: Number(n(offset)),
            decimals: 1,
            trimZeros: true,
            showUnit: false,
            arrow: 'triangleBar',
            extensions: true,
        };
        if (sheet.units === 'in') {
            description.text = dimensionText(m.value, sheet.units);
        }
        const p = thicknessParts(m);
        const children = [];
        let k = 0;
        const childId = () => {
            k += 1;
            return `${m.id}-${k}`;
        };
        for (const [a, b] of p.extensions.concat(p.lines)) {
            children.push(`<path id="${childId()}" d="${pathData([a, b], false)}" fill="none" stroke="${DIMENSION}" stroke-width="${DIMENSION_WIDTH}"/>`);
        }
        for (const arrow of p.arrows) {
            children.push(`<path id="${childId()}" d="${pathData(arrow, true)}" fill="${DIMENSION}" stroke="none"/>`);
        }
        children.push(`<text id="${childId()}" x="${n(p.text.x)}" y="${n(p.text.y)}" font-family="${FONT}" font-size="${n(sheet.textSize)}" text-anchor="${p.text.anchor}" fill="${DIMENSION}">${escapeText(dimensionText(m.value, sheet.units))}</text>`);
        dimensionGroups.push(`      <g id="${m.id}" nodus:dimension='${escapeJsonAttribute(JSON.stringify(description))}'>\n        ${children.join('\n        ')}\n      </g>`);
    }

    // ---- The outlines ----
    const outlines = [];
    for (const s of sheet.shapes) {
        const list = anchors.get(s.id);
        const anchorText = list ? ` nodus:anchors="${list.map((a) => `${a.id} ${fraction(a.fx)} ${fraction(a.fy)}`).join('; ')}"` : '';
        outlines.push(`      <path id="${s.id}" d="${pathData(s.points, true)}" fill="${colours[s.board][s.surface]}" stroke="${OUTLINE}" stroke-width="${OUTLINE_WIDTH}" stroke-linejoin="round"${anchorText}/>`);
    }
    // The lines: fold, saw and hidden outlines, each with its own colour
    // and dashes (millimetres)
    const LINE_STYLES = {
        fold: { stroke: FOLD, dashes: '3 2' },
        saw: { stroke: SAW, dashes: '1 1.5' },
        hidden: { stroke: OUTLINE, dashes: '1.5 1' },
    };
    for (const line of sheet.lines) {
        const look = LINE_STYLES[line.style];
        outlines.push(`      <path id="${line.id}" d="${pathData(line.points, false)}" fill="none" stroke="${look.stroke}" stroke-width="${OUTLINE_WIDTH}" stroke-dasharray="${look.dashes}"/>`);
    }

    // ---- The projection symbol (with the text: it's a note, not part of the drawing) ----
    const pr = sheet.projection;
    const symbol = [`      <g id="projection-symbol">`];
    for (const c of pr.circles) {
        symbol.push(`        <circle cx="${n(c.cx)}" cy="${n(c.cy)}" r="${n(c.r)}" fill="none" stroke="${OUTLINE}" stroke-width="${OUTLINE_WIDTH}"/>`);
    }
    symbol.push(`        <path d="${pathData(pr.outline, true)}" fill="none" stroke="${OUTLINE}" stroke-width="${OUTLINE_WIDTH}" stroke-linejoin="round"/>`);
    for (const [a, b] of pr.centreLines) {
        // (Centre lines: long and short dashes)
        symbol.push(`        <path d="${pathData([a, b], false)}" fill="none" stroke="${OUTLINE}" stroke-width="${n(OUTLINE_WIDTH / 2)}" stroke-dasharray="3 1 0.5 1"/>`);
    }
    symbol.push('      </g>');

    // ---- The text ----
    const texts = sheet.texts.map((text) => {
        const anchor = { start: 'start', middle: 'middle', end: 'end' }[text.anchor];
        const align = { start: 'left', middle: 'centre', end: 'right' }[text.anchor];
        return `      <text id="${text.id}" nodus:shape="text" nodus:x="${n(text.x)}" nodus:y="${n(text.y)}" nodus:align="${align}"`
            + ` font-family="${FONT}" font-size="${n(text.size)}"${text.bold ? ' font-weight="bold"' : ''} text-anchor="${anchor}" fill="#000000">`
            + `<tspan x="${n(text.x)}" y="${n(text.y)}">${escapeText(text.text)}</tspan></text>`;
    });

    const w = n(sheet.width);
    const h = n(sheet.height);
    // (Left out at full size, as Nodus does)
    const scaleAttribute = (sheet.scale === 1) ? '' : ` nodus:scale="${n(sheet.scale)}"`;
    const settings = { generated: true, settings: { grid: { spacing: 5 } } };
    return [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<svg xmlns="http://www.w3.org/2000/svg" xmlns:nodus="urn:nodus-draw:1"',
        '     xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"',
        '     xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"',
        `     width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" version="1.1">`,
        '  <metadata>',
        `    <nodus:document version="1">${escapeText(JSON.stringify(settings))}</nodus:document>`,
        '  </metadata>',
        `  <g id="page-1" nodus:role="page" inkscape:groupmode="layer" inkscape:label="${escapeXml(t('sheet.page'))}"`,
        `     nodus:auto-name="false" nodus:width="${w}" nodus:height="${h}"${scaleAttribute}>`,
        `    <g id="layer-outlines" inkscape:groupmode="layer" inkscape:label="${escapeXml(t('sheet.layer.outlines'))}">`,
        ...outlines,
        '    </g>',
        `    <g id="layer-text" inkscape:groupmode="layer" inkscape:label="${escapeXml(t('sheet.layer.text'))}">`,
        ...texts,
        ...symbol,
        '    </g>',
        `    <g id="layer-dimensions" inkscape:groupmode="layer" inkscape:label="${escapeXml(t('sheet.layer.dimensions'))}">`,
        ...dimensionGroups,
        '    </g>',
        '  </g>',
        '</svg>',
        '',
    ].join('\n');
}
