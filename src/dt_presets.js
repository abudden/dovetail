// dt_presets.js
//
// Presets (docs/plan.md, section 3.5): common kinds of layout, as a row of
// thumbnails.  Choosing one changes the joint and the layout but keeps the
// boards (their width and thicknesses), and the result is a normal design
// that can then be adjusted: a preset is only a starting point.
//
// Later milestones add presets for the features they bring (lapped drawer
// fronts, secret mitres, houndstooth and so on).

import { element } from './dt_dom.js';
import { t } from './dt_i18n.js';
import { drawingFor } from './dt_drawing.js';
import { woodColours } from './dt_view2d.js';
import { normaliseDesign, cloneDesign, defaultDesign, DEFAULT_RATIO, DEFAULT_PROGRESSION } from './dt_model.js';
import { pinWidthForChisel, jointDepth, jointTaper, toCustom } from './dt_layout.js';
import { jointWidth } from './dt_joint.js';

// Rounds to the nearest half millimetre
function half(value) {
    return Math.round(value * 2) / 2;
}

// A sensible number of tails for a width: roughly one every spacing mm,
// and at least one
function tailsFor(width, spacing) {
    return Math.max(1, Math.round(width / spacing));
}

// The width of a mitred or offset edge for a preset (issue 58 follow-up):
// 8 mm, or 6 mm on a narrow board (under 80 mm), where 8 mm would take
// too much of the joint
function edgeWidth(d) {
    return (d.boards.width < 80) ? 6 : 8;
}

// The standard layout, which some presets start from: through dovetails,
// evenly spaced tails with fairly stout pins
function standard(d) {
    d.joint.style = 'through';
    d.joint.angle = { kind: 'ratio', ratio: DEFAULT_RATIO };
    d.layout.mode = 'equal';
    d.layout.edges = 'pins';
    d.layout.tails = tailsFor(d.boards.width, 30);
    d.layout.pinWidth = half(Math.max(2, 0.4 * d.boards.pinThickness));
    d.layout.progression = DEFAULT_PROGRESSION;
}

// Each preset: name, the keys of its name and tooltip, and apply(design),
// which changes a copy of the design.  The thickness used for proportions is the pin board's, as the
// pins are what is cut through it.
export const PRESETS = [
    {
        // Evenly spaced tails with fairly stout pins: quick to cut, strong
        name: 'standard',
        labelKey: 'preset.standard',
        hintKey: 'preset.standard.hint',
        apply(d) {
            standard(d);
        },
    },
    {
        // Pins as narrow as the chisel allows, with larger half pins at the
        // edges: the fine look of a cabinetmaker's drawer
        name: 'fine',
        labelKey: 'preset.fine',
        hintKey: 'preset.fine.hint',
        apply(d) {
            d.joint.style = 'through';
            d.joint.angle = { kind: 'ratio', ratio: DEFAULT_RATIO };
            d.layout.mode = 'ends';
            d.layout.edges = 'pins';
            d.layout.tails = tailsFor(d.boards.width, 35);
            d.layout.edgeWidth = half(Math.max(3, 0.6 * d.boards.pinThickness));
            d.layout.progression = DEFAULT_PROGRESSION;
            d.layout.pinWidth = pinWidthForChisel(normaliseDesign(d));
        },
    },
    {
        // Tails at both edges (e.g. so that the pin board's end grain
        // doesn't show on the top edge)
        name: 'tailsAtEdges',
        labelKey: 'preset.tailsAtEdges',
        hintKey: 'preset.tailsAtEdges.hint',
        apply(d) {
            d.joint.style = 'through';
            d.joint.angle = { kind: 'ratio', ratio: DEFAULT_RATIO };
            d.layout.mode = 'equal';
            d.layout.edges = 'tails';
            d.layout.tails = Math.max(2, tailsFor(d.boards.width, 30) + 1);
            d.layout.pinWidth = half(Math.max(2, 0.4 * d.boards.pinThickness));
            d.layout.progression = DEFAULT_PROGRESSION;
        },
    },
    {
        // A drawer front: lapped (half-blind), so the joint doesn't show on
        // the front, with fine pins
        name: 'lapped',
        labelKey: 'preset.lapped',
        hintKey: 'preset.lapped.hint',
        apply(d) {
            d.joint.style = 'lapped';
            d.joint.lap = half(Math.max(1.5, 0.3 * d.boards.pinThickness));
            d.joint.angle = { kind: 'ratio', ratio: DEFAULT_RATIO };
            d.layout.mode = 'ends';
            d.layout.edges = 'pins';
            d.layout.tails = tailsFor(d.boards.width, 35);
            d.layout.edgeWidth = half(Math.max(3, 0.6 * d.boards.pinThickness));
            d.layout.progression = DEFAULT_PROGRESSION;
            d.layout.pinWidth = pinWidthForChisel(normaliseDesign(d));
        },
    },
    {
        // Secret mitre: looks like a plain mitre from outside
        name: 'secretMitre',
        labelKey: 'preset.secretMitre',
        hintKey: 'preset.secretMitre.hint',
        apply(d) {
            d.joint.style = 'secretMitre';
            d.joint.lap = half(Math.max(1.5, 0.3 * Math.min(d.boards.pinThickness, d.boards.tailThickness)));
            d.joint.angle = { kind: 'ratio', ratio: DEFAULT_RATIO };
            d.layout.mode = 'equal';
            d.layout.edges = 'pins';
            d.layout.tails = tailsFor(d.boards.width, 30);
            d.layout.pinWidth = half(Math.max(2, 0.4 * d.boards.pinThickness));
            d.layout.progression = DEFAULT_PROGRESSION;
        },
    },
    {
        // A mitre at both edges (issue 57), e.g. to hide the grooves for a
        // bottom and a top panel (each mitre covers its groove's distance
        // from the edge and its width: here up to a 4 mm groove 4 mm from the
        // edge, or a narrower one on a narrow board)
        name: 'mitredEdges',
        labelKey: 'preset.mitredEdges',
        hintKey: 'preset.mitredEdges.hint',
        apply(d) {
            standard(d);
            for (const side of ['top', 'bottom']) {
                d.edges[side].treatment = 'mitre';
                d.edges[side].mitreWidth = edgeWidth(d);
            }
        },
    },
    {
        // The tail boards wider than the pin boards at the top edge, so the
        // end tail stands proud (as on some tea caddies)
        name: 'offsetEdges',
        labelKey: 'preset.offsetEdges',
        hintKey: 'preset.offsetEdges.hint',
        apply(d) {
            standard(d);
            d.layout.edges = 'tails';
            d.layout.tails = Math.max(2, tailsFor(d.boards.width, 30) + 1);
            d.edges.top.treatment = 'offset';
            d.edges.top.offsetBoard = 'tail';
            d.edges.top.offset = edgeWidth(d);
        },
    },
    {
        // A box made in one and the lid sawn off through a pin
        name: 'lid',
        labelKey: 'preset.lid',
        hintKey: 'preset.lid.hint',
        apply(d) {
            standard(d);
            d.layout.tails = Math.max(3, tailsFor(d.boards.width, 25));
            d.lid.enabled = true;
            d.lid.balance = 'whole';
            d.lid.pin = 1;
            d.lid.kerf = 2;
        },
    },
    {
        // Houndstooth: very fine pins, every other one half as deep, so
        // pairs of tails join below the short pins.  Symmetrical: a pin is
        // short if it is an odd number of pins in from the nearer edge.
        name: 'houndstooth',
        labelKey: 'preset.houndstooth',
        hintKey: 'preset.houndstooth.hint',
        apply(d) {
            standard(d);
            // Proper half pins at the edges, whatever the inner pins
            d.layout.mode = 'ends';
            d.layout.edgeWidth = half(Math.max(3, 0.5 * d.boards.pinThickness));
            // An even number of tails, at least four (issue 57): then there
            // is an odd number of inner pins, which alternate full and short
            // with a full one at each end, as the pattern needs.  (With three
            // tails neither inner pin is short; with an odd number above
            // that, the two middle pins are both short.)
            d.layout.tails = 2 * Math.max(2, Math.round(d.boards.width / 44));
            const short = 0.5;
            // The short pins (the narrowest at their widest) just as wide as the chisel
            const plain = normaliseDesign(d);
            d.layout.pinWidth = Math.max(0, Math.ceil((d.layout.chisel - (2 * jointTaper(plain) * short)) * 10) / 10);
            const elements = toCustom(normaliseDesign(d)).layout.elements;
            const inner = [];
            for (let i = 1; i < (elements.length - 1); i++) {
                if (elements[i].kind === 'pin') {
                    inner.push(i);
                }
            }
            inner.forEach((index, k) => {
                if ((Math.min(k, (inner.length - 1) - k) % 2) === 1) {
                    elements[index].depth = jointDepth(plain) * short;
                }
            });
            d.layout.mode = 'custom';
            d.layout.elements = elements;
        },
    },
    {
        // Double (inlay) dovetails: fairly broad tails, so the inlay
        // around them shows, and pins wide enough to be lined on both sides
        name: 'double',
        labelKey: 'preset.double',
        hintKey: 'preset.double.hint',
        apply(d) {
            standard(d);
            d.layout.tails = tailsFor(d.boards.width, 35);
            d.double.enabled = true;
            d.double.inlay = half(Math.max(1, 0.12 * d.boards.tailThickness));
        },
    },
    {
        // Tails growing towards the centre
        name: 'progression',
        labelKey: 'preset.progression',
        hintKey: 'preset.progression.hint',
        apply(d) {
            d.joint.style = 'through';
            d.joint.angle = { kind: 'ratio', ratio: DEFAULT_RATIO };
            d.layout.mode = 'progression';
            d.layout.edges = 'pins';
            d.layout.tails = Math.max(3, tailsFor(d.boards.width, 30));
            d.layout.pinWidth = half(Math.max(2, 0.3 * d.boards.pinThickness));
            d.layout.edgeWidth = half(Math.max(3, 0.5 * d.boards.pinThickness));
            d.layout.progression = 40;
        },
    },
];

// The design a preset makes from the current one
export function applyPreset(design, name) {
    const preset = PRESETS.find((p) => (p.name === name));
    const d = cloneDesign(design);
    d.layout.elements = null;
    // Everything but the boards starts afresh: plain edges, no lid, no inlay
    const fresh = defaultDesign();
    d.edges = fresh.edges;
    d.lid = fresh.lid;
    d.double = fresh.double;
    preset.apply(d);
    return normaliseDesign(d);
}

// A small picture of a design: the two faces of the corner (not the edge
// view), as SVG text, width x height pixels
export function thumbnailSvg(design, width, height) {
    const drawing = drawingFor(design);
    const shapes = drawing.shapes.filter((s) => (s.view === 'faces'));
    // Only a little of each board is shown, as deep as the joint and a bit
    let minY = 0;
    let maxY = 0;
    for (const s of shapes) {
        if (s.surface === 'end') {
            for (const [, y] of s.points) {
                minY = Math.min(minY, y);
                maxY = Math.max(maxY, y);
            }
        }
    }
    const extra = 0.6 * Math.max(design.boards.tailThickness, design.boards.pinThickness);
    minY -= extra;
    maxY += extra;
    // Across: the width of the boards (the drawing's bounds include the edge view)
    const b = { minX: 0, maxX: jointWidth(design) };
    const margin = 3;
    const scale = Math.min((width - (2 * margin)) / (b.maxX - b.minX), (height - (2 * margin)) / (maxY - minY));
    const ox = (width - ((b.maxX - b.minX) * scale)) / 2;
    const oy = (height - ((maxY - minY) * scale)) / 2;
    const parts = [`<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">`];
    for (const s of shapes) {
        // The boards' faces are cut short by limiting them to the range
        // shown (they are rectangles, so they stay rectangles)
        const points = s.points.map(([x, y]) => {
            const yy = Math.min(maxY, Math.max(minY, y));
            return `${(ox + ((x - b.minX) * scale)).toFixed(1)},${(oy + ((yy - minY) * scale)).toFixed(1)}`;
        }).join(' ');
        parts.push(`<polygon points="${points}" fill="${woodColours(drawing.double)[s.board][s.surface]}" stroke="#3b2a1e" stroke-width="0.7" stroke-linejoin="round"/>`);
    }
    parts.push('</svg>');
    return parts.join('');
}

// The row of presets
export class PresetBar {
    // choose(name) is called when one is clicked
    constructor(parent, choose) {
        this.root = element('div', 'dt-presets', parent);
        element('div', 'dt-presets-title', this.root).textContent = t('preset.title');
        const row = element('div', 'dt-presets-row', this.root);
        this.buttons = PRESETS.map((p) => {
            const b = element('button', 'dt-preset', row);
            b.type = 'button';
            b.dataset.preset = p.name;
            b.title = t(p.hintKey);
            element('span', 'dt-preset-picture', b);
            element('span', 'dt-preset-name', b).textContent = t(p.labelKey);
            b.addEventListener('click', () => choose(p.name));
            return b;
        });
    }

    // Draws the thumbnails for the current design.  Each is drawn from the
    // design its preset would make, and redrawn only when that changes
    // (drawing is the slow part; making the designs is quick).  The key
    // used to be the boards alone, but the presets keep more than the
    // boards (the chisel, the box's shape), so the thumbnails could be left
    // showing a box that had since changed (issue 46).
    sync(design) {
        // The pictures show the layout, so always for a square, upright
        // corner: a splayed or angled corner's faces are drawn in their true
        // shapes, which the thumbnails' fixed frame would cut off
        const square = cloneDesign(design);
        square.box = defaultDesign().box;
        for (const b of this.buttons) {
            const preset = applyPreset(square, b.dataset.preset);
            const key = JSON.stringify(preset);
            if (b.dataset.key === key) {
                continue;
            }
            b.dataset.key = key;
            b.querySelector('.dt-preset-picture').innerHTML = thumbnailSvg(preset, 96, 52);
        }
    }
}

export const PRESETS_CSS = `
.dt-presets { padding: 6px 12px 10px; border-top: 1px solid var(--dt-border); }
.dt-presets-title { color: var(--dt-muted); font-size: 12px; margin-bottom: 4px; }
.dt-presets-row { display: flex; flex-wrap: wrap; gap: 8px; }
.dt-root button.dt-preset {
    all: unset; display: inline-flex; flex-direction: column; align-items: center; gap: 2px; padding: 4px;
    border: 1px solid #d5dbe3; border-radius: 6px; background: #fff; cursor: pointer; font-size: 12px; pointer-events: auto;
}
.dt-root button.dt-preset:hover { border-color: var(--dt-accent); background: #f2f6fc; }
.dt-root button.dt-preset:focus-visible { outline: 2px solid var(--dt-accent); outline-offset: 1px; }
.dt-preset-picture { display: block; width: 96px; height: 52px; background: #f6f8fb; border-radius: 3px; }
`;
