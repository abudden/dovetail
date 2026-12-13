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
import { WOOD_COLOURS } from './dt_view2d.js';
import { normaliseDesign, cloneDesign } from './dt_model.js';
import { pinWidthForChisel } from './dt_layout.js';

// Rounds to the nearest half millimetre
function half(value) {
    return Math.round(value * 2) / 2;
}

// A sensible number of tails for a width: roughly one every spacing mm,
// and at least one
function tailsFor(width, spacing) {
    return Math.max(1, Math.round(width / spacing));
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
            d.joint.style = 'through';
            d.joint.angle = { kind: 'ratio', ratio: 7 };
            d.layout.mode = 'equal';
            d.layout.edges = 'pins';
            d.layout.tails = tailsFor(d.boards.width, 30);
            d.layout.pinWidth = half(Math.max(2, 0.4 * d.boards.pinThickness));
            d.layout.progression = 0;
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
            d.joint.angle = { kind: 'ratio', ratio: 7 };
            d.layout.mode = 'ends';
            d.layout.edges = 'pins';
            d.layout.tails = tailsFor(d.boards.width, 35);
            d.layout.edgeWidth = half(Math.max(3, 0.6 * d.boards.pinThickness));
            d.layout.progression = 0;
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
            d.joint.angle = { kind: 'ratio', ratio: 7 };
            d.layout.mode = 'equal';
            d.layout.edges = 'tails';
            d.layout.tails = Math.max(2, tailsFor(d.boards.width, 30) + 1);
            d.layout.pinWidth = half(Math.max(2, 0.4 * d.boards.pinThickness));
            d.layout.progression = 0;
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
            d.joint.angle = { kind: 'ratio', ratio: 7 };
            d.layout.mode = 'ends';
            d.layout.edges = 'pins';
            d.layout.tails = tailsFor(d.boards.width, 35);
            d.layout.edgeWidth = half(Math.max(3, 0.6 * d.boards.pinThickness));
            d.layout.progression = 0;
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
            d.joint.angle = { kind: 'ratio', ratio: 7 };
            d.layout.mode = 'equal';
            d.layout.edges = 'pins';
            d.layout.tails = tailsFor(d.boards.width, 30);
            d.layout.pinWidth = half(Math.max(2, 0.4 * d.boards.pinThickness));
            d.layout.progression = 0;
        },
    },
    {
        // Tails growing towards the centre
        name: 'progression',
        labelKey: 'preset.progression',
        hintKey: 'preset.progression.hint',
        apply(d) {
            d.joint.style = 'through';
            d.joint.angle = { kind: 'ratio', ratio: 7 };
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
    const b = { minX: 0, maxX: design.boards.width };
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
        parts.push(`<polygon points="${points}" fill="${WOOD_COLOURS[s.board][s.surface]}" stroke="#3b2a1e" stroke-width="0.7" stroke-linejoin="round"/>`);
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
        this.key = null;
    }

    // Draws the thumbnails for the current boards (only when they change)
    sync(design) {
        const key = JSON.stringify(design.boards);
        if (key === this.key) {
            return;
        }
        this.key = key;
        for (const b of this.buttons) {
            b.querySelector('.dt-preset-picture').innerHTML = thumbnailSvg(applyPreset(design, b.dataset.preset), 96, 52);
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
