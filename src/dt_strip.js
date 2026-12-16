// dt_strip.js
//
// The layout strip (docs/plan.md, section 3.3): the width of the joint as a
// bar of pins (dark) and tails (pale) in proportion, as they are along the
// end line, with their widths written in them.
//
//   Drag a handle (on a boundary between a pin and a tail) to move it: the
//   layout becomes custom, and the two neighbours (and, if the layout is
//   kept symmetrical, the mirror image) change.
//   Tap a pin or tail to select it (it's highlighted in the 2D view too);
//   its width can then be typed in, and it can be locked so that other
//   changes leave it alone.
//   The chips choose the layout mode.

import { element } from './dt_dom.js';
import { t } from './dt_i18n.js';
import { lengthNumber, parseLength, boxText, suitBox, unitLabel, stepLength } from './dt_units.js';
import { toCustom, moveBoundary, setElementWidth, setElementLocked, setPinShape } from './dt_layout.js';
import { WOOD_COLOURS } from './dt_view2d.js';
import { DEFAULT_PROGRESSION } from './dt_model.js';
import { jointWidth } from './dt_joint.js';
import { angleText, elementName } from './dt_names.js';

export { angleText, elementName };

const SVG_NS = 'http://www.w3.org/2000/svg';
const MARGIN = 10;          // pixels each side of the bar
const BAR_TOP = 12;
const BAR_HEIGHT = 26;
const HANDLE = 9;           // handle width (pixels)
// The layout modes, with the keys of their names and tooltips (written out
// in full so that the string table test can find them)
const MODES = [
    { mode: 'equal', labelKey: 'mode.equal', hintKey: 'mode.equal.hint' },
    { mode: 'ends', labelKey: 'mode.ends', hintKey: 'mode.ends.hint' },
    { mode: 'progression', labelKey: 'mode.progression', hintKey: 'mode.progression.hint' },
    { mode: 'custom', labelKey: 'mode.custom', hintKey: 'mode.custom.hint' },
];

export class LayoutStrip {
    // ctx: the application's change interface (dt_form.js), plus
    // select(index) and selection()
    constructor(parent, ctx) {
        this.ctx = ctx;
        this.root = element('div', 'dt-strip', parent);
        const header = element('div', 'dt-strip-header', this.root);
        element('span', 'dt-strip-title', header).textContent = t('strip.title');
        this.summary = element('span', 'dt-strip-summary', header);
        element('span', 'dt-grow', header);
        this.chips = element('span', 'dt-chips', header);
        this.chips.setAttribute('role', 'group');
        this.chips.setAttribute('aria-label', t('strip.modes'));
        this.chipButtons = MODES.map(({ mode, labelKey, hintKey }) => {
            const b = element('button', 'dt-chip', this.chips);
            b.type = 'button';
            b.textContent = t(labelKey);
            b.title = t(hintKey);
            b.dataset.mode = mode;
            b.addEventListener('click', () => this.setMode(mode));
            return b;
        });

        this.svg = document.createElementNS(SVG_NS, 'svg');
        this.svg.setAttribute('class', 'dt-strip-bar');
        this.svg.setAttribute('role', 'img');
        this.svg.setAttribute('aria-label', t('strip.description'));
        this.root.appendChild(this.svg);
        this.caption = element('div', 'dt-strip-caption', this.root);
        this.caption.textContent = t('strip.caption');

        // The editor for the selected pin or tail
        this.editor = element('div', 'dt-strip-editor', this.root);
        this.editorName = element('span', 'dt-strip-name', this.editor);
        const box = element('span', 'dt-field-input', this.editor);
        this.widthInput = element('input', 'dt-number', box);
        this.widthInput.setAttribute('aria-label', t('strip.width'));
        // (issue 38) Text boxes: a length in the design's units, a
        // fraction, or a length with its unit ("1 1/4"", "6 mm")
        suitBox(this.widthInput);
        this.widthInput.addEventListener('keydown', (event) => this.stepBox(event, this.widthInput, () => this.typeWidth()));
        // (issue 38) The units (and the boxes' kind) follow the design's: see sync
        this.widthUnit = element('span', 'dt-unit', box);
        this.widthUnit.textContent = t('unit.mm');
        const lockLabel = element('label', 'dt-strip-lock', this.editor);
        this.lockBox = element('input', '', lockLabel);
        this.lockBox.type = 'checkbox';
        lockLabel.appendChild(document.createTextNode(' ' + t('strip.lock')));
        lockLabel.title = t('strip.lockHint');
        // Pins only: their own depth (houndstooth) and a square side
        this.pinControls = element('span', 'dt-strip-pin', this.editor);
        const depthLabel = element('label', 'dt-strip-depth', this.pinControls);
        depthLabel.appendChild(document.createTextNode(t('strip.depth') + ' '));
        depthLabel.title = t('strip.depthHint');
        const depthBox = element('span', 'dt-field-input', depthLabel);
        this.depthInput = element('input', 'dt-number', depthBox);
        this.depthInput.placeholder = t('strip.depthFull');
        suitBox(this.depthInput);
        this.depthInput.addEventListener('keydown', (event) => this.stepBox(event, this.depthInput, () => this.shapePin('strip-depth')));
        this.depthUnit = element('span', 'dt-unit', depthBox);
        this.depthUnit.textContent = t('unit.mm');
        this.squareSelect = element('select', 'dt-select', this.pinControls);
        this.squareSelect.title = t('strip.squareHint');
        this.squareSelect.setAttribute('aria-label', t('strip.squareHint'));
        for (const [value, key] of [['', 'strip.square.none'], ['top', 'strip.square.top'], ['bottom', 'strip.square.bottom']]) {
            const o = element('option', '', this.squareSelect);
            o.value = value;
            o.textContent = t(key);
        }
        this.depthInput.addEventListener('input', () => this.shapePin('strip-depth'));
        this.depthInput.addEventListener('change', () => {
            this.ctx.endGroup();
            this.sync(this.design, this.layout);
        });
        this.squareSelect.addEventListener('change', () => {
            this.shapePin(null);
            this.ctx.endGroup();
        });
        this.deselect = element('button', 'dt-text-btn', this.editor);
        this.deselect.type = 'button';
        this.deselect.textContent = t('strip.deselect');
        this.widthInput.addEventListener('input', () => this.typeWidth());
        this.widthInput.addEventListener('change', () => {
            this.ctx.endGroup();
            this.sync(this.design, this.layout);
        });
        this.lockBox.addEventListener('change', () => this.setLocked(this.lockBox.checked));
        this.deselect.addEventListener('click', () => this.ctx.select(null));

        this.drag = null;
        this.svg.addEventListener('pointerdown', (e) => this.onPointerDown(e));
        this.svg.addEventListener('pointermove', (e) => this.onPointerMove(e));
        this.svg.addEventListener('pointerup', (e) => this.onPointerUp(e));
        this.svg.addEventListener('pointercancel', (e) => this.onPointerUp(e));
        new ResizeObserver(() => this.render()).observe(this.root);
    }

    // ---------------------------------------------------------------------

    setMode(mode) {
        if (mode === 'custom') {
            this.ctx.change((d) => {
                if (d.layout.mode !== 'custom') {
                    Object.assign(d, toCustom(d));
                }
            });
        }
        else {
            this.ctx.change((d) => {
                // Choosing Progression with no progression set would look
                // as if nothing had happened (issue 48): start it from the
                // default instead (e.g. for designs saved before it was 50%)
                if ((mode === 'progression') && (d.layout.mode !== 'progression') && (d.layout.progression === 0)) {
                    d.layout.progression = DEFAULT_PROGRESSION;
                }
                d.layout.mode = mode;
                d.layout.elements = null;
            });
        }
        this.ctx.endGroup();
    }

    // The elements of a design as a custom layout (toCustom copies them,
    // with their current widths, whatever the mode)
    customElements(design) {
        return toCustom(design).layout.elements;
    }

    typeWidth() {
        const index = this.ctx.selection();
        // (Typed in the design's units: millimetres, or inches as decimals
        // or fractions)
        const value = parseLength(this.widthInput.value, this.units());
        if ((index === null) || (this.widthInput.value.trim() === '') || (!Number.isFinite(value))) {
            return;
        }
        this.ctx.change((d) => {
            const elements = setElementWidth(this.customElements(d), index, value, d.layout.symmetric);
            d.layout.mode = 'custom';
            d.layout.elements = elements;
        }, 'strip-width');
    }

    // Sets the selected pin's depth and square side from the editor
    shapePin(key) {
        const index = this.ctx.selection();
        if (index === null) {
            return;
        }
        const text = this.depthInput.value.trim();
        const depth = (text === '') ? null : parseLength(text, this.units());
        if ((depth !== null) && ((!Number.isFinite(depth)) || (depth <= 0))) {
            return;
        }
        const square = this.squareSelect.value || null;
        this.ctx.change((d) => {
            const elements = setPinShape(this.customElements(d), index, depth, square, d.layout.symmetric);
            d.layout.mode = 'custom';
            d.layout.elements = elements;
        }, key);
    }

    setLocked(locked) {
        const index = this.ctx.selection();
        if (index === null) {
            return;
        }
        this.ctx.change((d) => {
            const elements = setElementLocked(this.customElements(d), index, locked, d.layout.symmetric);
            d.layout.mode = 'custom';
            d.layout.elements = elements;
        });
        this.ctx.endGroup();
    }

    // ---------------------------------------------------------------------
    // Drawing
    // ---------------------------------------------------------------------

    // Up and Down in a length box (issue 38: a text box, without a number
    // box's own arrow keys): the next whole millimetre (or 1/16"), then
    // apply it as if typed
    stepBox(event, input, apply) {
        if ((event.key !== 'ArrowUp') && (event.key !== 'ArrowDown')) {
            return;
        }
        const current = parseLength(input.value, this.units());
        if (!Number.isFinite(current)) {
            return;
        }
        event.preventDefault();
        const next = Math.max(0, stepLength(current, this.units(), (event.key === 'ArrowUp') ? 1 : -1));
        input.value = boxText(next, this.units(), 2);
        apply();
    }

    // The design's units (issue 38)
    units() {
        return this.design ? this.design.boards.units : 'mm';
    }

    sync(design, layout) {
        this.design = design;
        this.layout = layout;
        const units = design.boards.units;
        this.widthUnit.textContent = unitLabel(units);
        this.depthUnit.textContent = unitLabel(units);
        const tails = layout.elements.filter((e) => (e.kind === 'tail')).length;
        this.summary.textContent = t((tails === 1) ? 'strip.summary.one' : 'strip.summary.other', {
            tails,
            angle: angleText(design.joint.angle),
        });
        for (const b of this.chipButtons) {
            const on = (b.dataset.mode === design.layout.mode);
            b.classList.toggle('dt-on', on);
            b.setAttribute('aria-pressed', String(on));
        }
        const index = this.ctx.selection();
        this.editor.hidden = (index === null);
        if (index !== null) {
            const e = layout.elements[index];
            this.editorName.textContent = elementName(layout.elements, index);
            if (document.activeElement !== this.widthInput) {
                this.widthInput.value = boxText(e.width, units, 2);
            }
            this.lockBox.checked = Boolean(e.locked);
            // Pins: their depth (blank: as deep as the joint) and square side
            const isPin = (e.kind === 'pin');
            this.pinControls.hidden = !isPin;
            if (isPin) {
                if (document.activeElement !== this.depthInput) {
                    this.depthInput.value = ((e.depth !== undefined) && (e.depth !== null)) ? boxText(e.depth, units, 2) : '';
                }
                this.squareSelect.value = e.square || '';
                // An edge pin's outer side is square already
                this.squareSelect.disabled = (e.edge !== null);
            }
        }
        this.render();
    }

    // Pixels per mm, and the x of position 0
    scale() {
        const width = this.svg.clientWidth || 300;
        return { width, s: (width - (2 * MARGIN)) / jointWidth(this.design) };
    }

    render() {
        if (!this.layout) {
            return;
        }
        const { width, s } = this.scale();
        const height = BAR_TOP + BAR_HEIGHT + 4;
        this.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
        this.svg.setAttribute('height', height);
        const selected = this.ctx.selection();
        const parts = ['<defs><pattern id="dt-strip-mitre" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
            + '<rect width="5" height="5" fill="#d9dde3"/><line x1="0" y1="0" x2="0" y2="5" stroke="#9aa3ae" stroke-width="1.5"/></pattern></defs>'];
        this.layout.elements.forEach((e, i) => {
            const x = MARGIN + (e.start * s);
            const w = e.width * s;
            const colours = WOOD_COLOURS[(e.kind === 'pin') ? 'pin' : 'tail'];
            const isSelected = (i === selected);
            parts.push(`<rect x="${x.toFixed(1)}" y="${BAR_TOP}" width="${Math.max(0, w).toFixed(1)}" height="${BAR_HEIGHT}"`
                + ` fill="${colours.face}" stroke="${isSelected ? '#2f6fbf' : '#3b2a1e'}" stroke-width="${isSelected ? 2.5 : 1}"`
                + ` data-element="${i}" class="dt-strip-element"/>`);
            // A pin shorter than the joint (houndstooth): the tail board
            // below it, in proportion
            if ((e.kind === 'pin') && (e.depth !== undefined) && (e.depth !== null) && (e.depth < this.layout.depth)) {
                const h = BAR_HEIGHT * (1 - (e.depth / this.layout.depth));
                parts.push(`<rect x="${x.toFixed(1)}" y="${(BAR_TOP + BAR_HEIGHT - h).toFixed(1)}" width="${Math.max(0, w).toFixed(1)}" height="${h.toFixed(1)}"`
                    + ` fill="${WOOD_COLOURS.tail.face}" stroke="#3b2a1e" stroke-width="1" pointer-events="none" class="dt-strip-short"/>`);
            }
            if (w > 30) {
                const colour = (e.kind === 'pin') ? '#fff' : '#3b2a1e';
                parts.push(`<text x="${(x + (w / 2)).toFixed(1)}" y="${BAR_TOP + 17}" text-anchor="middle" fill="${colour}" pointer-events="none" class="dt-strip-text">${lengthNumber(e.width, this.units(), 1)}</text>`);
            }
            if (e.locked) {
                parts.push(`<circle cx="${(x + (w / 2)).toFixed(1)}" cy="${BAR_TOP + BAR_HEIGHT - 4}" r="2" fill="#2f6fbf" pointer-events="none"/>`);
            }
        });
        // Mitred edges: grey, hatched
        const span = this.layout.span;
        const W = jointWidth(this.design);
        for (const [a, b] of [[0, span.start], [span.end, W]]) {
            if ((b - a) > 1e-9) {
                parts.push(`<rect x="${(MARGIN + (a * s)).toFixed(1)}" y="${BAR_TOP}" width="${((b - a) * s).toFixed(1)}" height="${BAR_HEIGHT}" fill="url(#dt-strip-mitre)" stroke="#3b2a1e" stroke-width="1" class="dt-strip-mitre"><title>${t('strip.mitre')}</title></rect>`);
            }
        }
        // A lid's saw cut
        if (this.layout.cut !== null) {
            const x = MARGIN + (this.layout.cut.centre * s);
            parts.push(`<line x1="${x.toFixed(1)}" y1="${BAR_TOP - 3}" x2="${x.toFixed(1)}" y2="${BAR_TOP + BAR_HEIGHT + 3}" stroke="#c0392b" stroke-width="2" stroke-dasharray="3 2" pointer-events="none" class="dt-strip-cut"/>`);
        }
        // A handle on every boundary
        this.layout.boundaries.forEach((b, i) => {
            const x = MARGIN + (b * s);
            parts.push(`<line x1="${x.toFixed(1)}" y1="${BAR_TOP}" x2="${x.toFixed(1)}" y2="${BAR_TOP + BAR_HEIGHT}" stroke="#2f6fbf" pointer-events="none"/>`);
            parts.push(`<rect x="${(x - (HANDLE / 2)).toFixed(1)}" y="${BAR_TOP - 10}" width="${HANDLE}" height="10" rx="2" fill="#2f6fbf" data-boundary="${i}" class="dt-strip-handle"/>`);
        });
        this.svg.innerHTML = parts.join('');
    }

    // ---------------------------------------------------------------------
    // Dragging and tapping
    // ---------------------------------------------------------------------

    onPointerDown(e) {
        if ((e.pointerType === 'mouse') && (e.button !== 0)) {
            return;
        }
        const target = e.target;
        if (target.dataset && (target.dataset.boundary !== undefined)) {
            this.drag = {
                pointerId: e.pointerId,
                boundary: Number(target.dataset.boundary),
                elements: this.customElements(this.design),
                symmetric: this.design.layout.symmetric,
            };
            this.svg.setPointerCapture(e.pointerId);
            e.preventDefault();
        }
        else if (target.dataset && (target.dataset.element !== undefined)) {
            const index = Number(target.dataset.element);
            this.ctx.select((index === this.ctx.selection()) ? null : index);
        }
    }

    onPointerMove(e) {
        if ((!this.drag) || (e.pointerId !== this.drag.pointerId)) {
            return;
        }
        const rect = this.svg.getBoundingClientRect();
        const { s } = this.scale();
        // Measured from the start of the elements (after any mitre at the top)
        const position = (((e.clientX - rect.left) - MARGIN) / s) - this.layout.span.start;
        const { boundary, elements, symmetric } = this.drag;
        this.ctx.change((d) => {
            d.layout.mode = 'custom';
            d.layout.elements = moveBoundary(elements, boundary, position, symmetric);
        }, 'strip-drag');
    }

    onPointerUp(e) {
        if (this.drag && (e.pointerId === this.drag.pointerId)) {
            this.drag = null;
            this.ctx.endGroup();
        }
    }
}

export const STRIP_CSS = `
.dt-strip { padding: 6px 12px 6px; border-top: 1px solid var(--dt-border); background: #fff; }
.dt-strip-header { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.dt-strip-title { font-weight: 600; }
.dt-strip-summary { color: #6b7684; }
.dt-grow { flex: 1; }
.dt-chips { display: inline-flex; flex-wrap: wrap; gap: 4px; }
.dt-root button.dt-chip { all: unset; padding: 3px 10px; border: 1px solid #c8d0da; border-radius: 12px; font-size: 13px; cursor: pointer; background: #fff; pointer-events: auto; }
.dt-root button.dt-chip.dt-on { background: var(--dt-accent); border-color: var(--dt-accent); --dt-fg: #fff; }
.dt-root button.dt-chip:focus-visible { outline: 2px solid var(--dt-accent); outline-offset: 1px; }
.dt-strip-bar { display: block; width: 100%; margin-top: 4px; touch-action: none; user-select: none; }
.dt-strip-bar .dt-strip-handle { cursor: ew-resize; }
.dt-strip-bar .dt-strip-element { cursor: pointer; }
.dt-strip-bar .dt-strip-text { font-size: 11.5px; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.dt-strip-caption { color: #6b7684; font-size: 12px; text-align: center; }
.dt-strip-editor { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-top: 6px; padding: 6px 8px; background: #f2f6fc; border-radius: 6px; }
.dt-strip-editor[hidden] { display: none; }
.dt-strip-name { font-weight: 600; }
.dt-strip-lock { cursor: pointer; }
.dt-strip-pin { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.dt-strip-pin[hidden] { display: none; }
`;
