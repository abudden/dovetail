// dt_view2d.js
//
// The 2D view: draws the unfolded corner (dt_drawing.js) as SVG, and lets
// the user pan and zoom it.
//
//   Pan    drag with the middle button (or the left button, on mice
//          without one); one finger on a touch screen; arrow keys
//   Zoom   scroll wheel (towards the point under the pointer); pinch;
//          Z (out) and Shift + Z (in)
//   Fit    double-click the middle button; F; the toolbar's button
//
// The drawing is in millimetres; the view keeps the point at the centre of
// the screen (cx, cy, mm) and the scale (screen pixels per mm), and redraws
// the whole SVG in screen pixels whenever either changes.  (The drawing is
// small, so redrawing is quick, and text and lines then stay the same size
// whatever the zoom.)

import { drawingFor } from './dt_drawing.js';
import { t } from './dt_i18n.js';
import { lengthNumber } from './dt_units.js';
import { ordinateRows } from './dt_export_sheet.js';

// (The woods' colours are in dt_colours.js, shared with the 3D view and
// the exports)
export { WOOD_COLOURS, woodColours } from './dt_colours.js';
import { woodColours } from './dt_colours.js';

const OUTLINE = '#3b2a1e';
const FOLD = '#2f6fbf';
const DIMENSION = '#4a5260';
const SAW = '#c0392b';              // a lid's saw cut
const SELECTED = '#2f6fbf';         // the selected pin or tail's outline
const TAP_DISTANCE = 6;
const THICKNESS_OFFSET = 16;        // pixels a thickness dimension stands off the corner
const ARROW = 6;                    // a dimension's arrowheads' length (pixels)            // pixels a tap may move before it's a pan

const WHEEL_STEP = 1.15;          // zoom factor per wheel notch
const KEY_ZOOM = 1.25;            // zoom factor per Z key press
const KEY_PAN = 40;               // pixels per arrow key press
const DOUBLE_CLICK_MS = 400;
// Room (pixels) around the drawing when it's fitted to the view, for the labels and dimensions
const FIT_MARGIN = { top: 34, bottom: 34, left: 24, right: 24 };
const FIT_MARGIN_DIMENSIONS = 74;  // at the bottom, with the dimensions shown
// ... and at the top and sides, for the thicknesses on the edge views
const FIT_MARGIN_THICKNESSES = { top: 44, left: 58, right: 58 };
// The dimension numbers along a board: rows this far apart (pixels); a
// number's estimated width (pixels a character, for the 11 px font, plus a
// gap between neighbours on a row).  The fit margins and the boards' labels
// allow for two rows; each further row adds DIMENSION_ROW.
const DIMENSION_ROW = 12;
// The radius (pixels) of the circle marking a dimension set's datum (the
// edge it's measured from)
const ORDINATE_ORIGIN = 3;
// Half the length (pixels) of the bar across each of its arrowheads' tips
const ORDINATE_BAR = 5;
const DIMENSION_CHAR = 6.5;
const DIMENSION_GAP = 6;
const DIMENSION_ROWS_ALLOWED = 2;
// The most further rows the fit makes room for: each row it allows shrinks
// the drawing, which can need more rows, so without a limit a short view
// shrinks the drawing to nothing.  Beyond these the rows run into the
// margin (zooming in, or a taller view, brings them back).
const DIMENSION_ROWS_FIT = 2;
// Zooming is limited to this range, relative to the fitted scale
const ZOOM_RANGE = [0.05, 60];

function escapeXml(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export class View2D {
    // container: the element the view fills
    constructor(container) {
        this.container = container;
        this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        this.svg.setAttribute('class', 'dt-svg');
        // The units the dimensions are shown in (issue 38): set by setDesign
        this.units = 'mm';
        this.svg.setAttribute('role', 'img');
        container.appendChild(this.svg);
        this.drawing = null;
        this.showDimensions = true;
        // The view: centre (mm) and scale (pixels per mm); set by fit()
        this.cx = 0;
        this.cy = 0;
        this.scale = 1;
        this.fitScale = 1;
        // True until the user moves the view: until then it is refitted
        // whenever the drawing or the window's size changes
        this.fitted = true;
        this.pointers = new Map();
        this.drag = null;
        this.lastMiddleClick = 0;
        // Called when the user starts to pan or zoom (the application uses
        // it to take the keyboard focus, for the shortcuts)
        this.onInteract = null;
        // The selected pin or tail (index into the layout's elements), or
        // null; it is outlined in the accent colour
        this.selected = null;
        // Called with an element index (or null) when the user taps a pin
        // or tail (or the background) without moving the view
        this.onSelect = null;
        // Called with a Boards tab field's key (e.g. 'boards.tailThickness')
        // when the user taps a thickness dimension
        this.onEditField = null;
        // The mouse pointer's last position over the view (pixels), or null
        this.pointer = null;
        // Where the current tap started, to tell a tap from a pan
        this.tap = null;
        this.listen();
        this.resizeObserver = new ResizeObserver(() => this.onResize());
        this.resizeObserver.observe(container);
    }

    // ---------------------------------------------------------------------
    // Drawing
    // ---------------------------------------------------------------------

    setDesign(design) {
        this.drawing = drawingFor(design);
        // (issue 38) The units the dimensions are shown in
        this.units = design.boards.units;
        this.svg.setAttribute('aria-label', t('view.description'));
        if (this.fitted) {
            this.fit();
        }
        else {
            this.render();
        }
    }

    // Outlines a pin or tail (index into the layout's elements, or null)
    setSelected(index) {
        this.selected = index;
        this.render();
    }

    setShowDimensions(show) {
        this.showDimensions = show;
        if (this.fitted) {
            this.fit();
        }
        else {
            this.render();
        }
    }

    size() {
        return { width: this.container.clientWidth, height: this.container.clientHeight };
    }

    // Screen position (pixels) of a drawing point (mm)
    toScreen(x, y) {
        const { width, height } = this.size();
        return [((x - this.cx) * this.scale) + (width / 2), ((y - this.cy) * this.scale) + (height / 2)];
    }

    // Drawing point (mm) at a screen position (pixels)
    toDrawing(sx, sy) {
        const { width, height } = this.size();
        return [((sx - (width / 2)) / this.scale) + this.cx, ((sy - (height / 2)) / this.scale) + this.cy];
    }

    // Scales the drawing to fit the view, centred
    fit() {
        if (!this.drawing) {
            return;
        }
        const { width, height } = this.size();
        const b = this.drawing.bounds;
        const margin = { ...FIT_MARGIN };
        if (this.showDimensions) {
            margin.bottom = FIT_MARGIN_DIMENSIONS;
            Object.assign(margin, FIT_MARGIN_THICKNESSES);
            // (issue 58) The pin board's own dimensions above it
            if (this.drawing.pinDimensions) {
                margin.top = FIT_MARGIN_DIMENSIONS;
            }
        }
        // The numbers' rows depend on the scale and the margins on the rows,
        // so fit with room for two rows, then refit once with room for the
        // further rows that scale needs (up to DIMENSION_ROWS_FIT)
        const scaleFor = () => {
            const availableWidth = Math.max(10, width - margin.left - margin.right);
            const availableHeight = Math.max(10, height - margin.top - margin.bottom);
            return Math.min(availableWidth / (b.maxX - b.minX), availableHeight / (b.maxY - b.minY));
        };
        this.scale = scaleFor();
        if (this.showDimensions) {
            const allowed = DIMENSION_ROWS_FIT * DIMENSION_ROW;
            margin.bottom += Math.min(allowed, this.extraRowsHeight(this.drawing.dimensions));
            if (this.drawing.pinDimensions) {
                margin.top += Math.min(allowed, this.extraRowsHeight(this.drawing.pinDimensions));
            }
            this.scale = scaleFor();
        }
        // Centre the drawing in the space left by the margins
        this.cx = ((b.minX + b.maxX) / 2) - (((margin.right - margin.left) / 2) / this.scale);
        this.cy = ((b.minY + b.maxY) / 2) + (((margin.bottom - margin.top) / 2) / this.scale);
        this.fitted = true;
        this.render();
    }

    render() {
        if (!this.drawing) {
            return;
        }
        const { width, height } = this.size();
        this.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
        this.svg.setAttribute('width', width);
        this.svg.setAttribute('height', height);
        const parts = [];
        // End grain is hatched with fine arcs, like growth rings, as well as being darker
        parts.push('<defs><pattern id="dt-endgrain" width="7" height="7" patternUnits="userSpaceOnUse">'
            + '<path d="M0 7 Q3.5 0 7 7" fill="none" stroke="rgba(0,0,0,0.2)" stroke-width="0.8"/></pattern></defs>');
        for (const s of this.drawing.shapes) {
            const points = s.points.map(([x, y]) => this.toScreen(x, y).map((v) => v.toFixed(2)).join(',')).join(' ');
            const fill = woodColours(this.drawing.double)[s.board][s.surface];
            const attributes = `data-board="${s.board}" data-surface="${s.surface}" data-view="${s.view}"`
                + ((s.element !== null) ? ` data-element="${s.element}"` : '');
            parts.push(`<polygon points="${points}" fill="${fill}" stroke="${OUTLINE}" stroke-width="1" stroke-linejoin="round" ${attributes}/>`);
            if (s.surface === 'end') {
                parts.push(`<polygon points="${points}" fill="url(#dt-endgrain)" stroke="none" pointer-events="none"/>`);
            }
        }
        // The selected element's shapes are outlined again, on top, so the
        // outline isn't hidden by its neighbours
        if (this.selected !== null) {
            for (const s of this.drawing.shapes) {
                if (s.element === this.selected) {
                    const points = s.points.map(([x, y]) => this.toScreen(x, y).map((v) => v.toFixed(2)).join(',')).join(' ');
                    parts.push(`<polygon points="${points}" fill="none" stroke="${SELECTED}" stroke-width="3" stroke-linejoin="round" pointer-events="none" class="dt-selected"/>`);
                }
            }
        }
        for (const line of this.drawing.lines) {
            const points = line.points.map(([x, y]) => this.toScreen(x, y).map((v) => v.toFixed(2)).join(',')).join(' ');
            if (line.style === 'hidden') {
                parts.push(`<polyline points="${points}" fill="none" stroke="${OUTLINE}" stroke-width="1" stroke-dasharray="4 3" stroke-opacity="0.75" stroke-linejoin="round" pointer-events="none" class="dt-hidden"/>`);
            }
            else if (line.style === 'saw') {
                parts.push(`<polyline points="${points}" fill="none" stroke="${SAW}" stroke-width="1.2" stroke-dasharray="2 3" class="dt-saw"/>`);
            }
            else {
                parts.push(`<polyline points="${points}" fill="none" stroke="${FOLD}" stroke-width="1" stroke-dasharray="6 4" class="dt-fold"/>`);
            }
        }
        for (const label of this.drawing.labels) {
            const [x, y] = this.toScreen(label.x, label.y);
            const dy = (label.place === 'above') ? -8 : 17;
            // The tail board's label goes below the dimensions, if they're
            // shown, and the pin board's above its own, if it has them
            let extra = 0;
            if (this.showDimensions && (label.key === 'view.tailBoard')) {
                extra = 46 + this.extraRowsHeight(this.drawing.dimensions);
            }
            else if (this.showDimensions && (label.key === 'view.pinBoard') && this.drawing.pinDimensions) {
                extra = -46 - this.extraRowsHeight(this.drawing.pinDimensions);
            }
            // ... and the edge views' below the tail board's thickness,
            // which is across the tail board's end, below the view (issue 62)
            else if (this.showDimensions && ((label.key === 'view.topEdge') || (label.key === 'view.bottomEdge'))) {
                extra = THICKNESS_OFFSET + 20;
            }
            parts.push(`<text x="${x.toFixed(1)}" y="${(y + dy + extra).toFixed(1)}" text-anchor="${label.anchor}" class="dt-label">${escapeXml(t(label.key))}</text>`);
        }
        if (this.showDimensions) {
            parts.push(this.renderDimensions());
            parts.push(this.renderThicknesses());
        }
        this.svg.innerHTML = parts.join('');
    }

    // The boards' thicknesses, on the edge views (issue 16): each stands off
    // the corner by a fixed number of pixels, with extension lines back to
    // the board's faces.  Clicking one (its number, or anywhere on it)
    // asks the application to show the thickness on the Boards tab, so
    // that it's clear it can be changed.
    renderThicknesses() {
        const parts = [];
        for (const m of this.drawing.thicknesses) {
            const [ox, oy] = m.out;
            const from = this.toScreen(m.from[0], m.from[1]);
            const to = this.toScreen(m.to[0], m.to[1]);
            // Where the dimension line stands, and the extension lines
            // (from a small gap off the board to a little beyond the line)
            const at = (p, distance) => [(p[0] + (ox * distance)), (p[1] + (oy * distance))];
            const line = [at(from, THICKNESS_OFFSET), at(to, THICKNESS_OFFSET)];
            const text = lengthNumber(m.value, this.units, 1);
            const title = t('view.changeThickness', { name: t(m.key) });
            parts.push(`<g class="dt-thickness" data-field="${escapeXml(m.key)}" data-edge="${m.edge}" stroke="${DIMENSION}" fill="${DIMENSION}">`);
            parts.push(`<title>${escapeXml(title)}</title>`);
            for (const p of [from, to]) {
                const [x0, y0] = at(p, 3);
                const [x1, y1] = at(p, THICKNESS_OFFSET + 4);
                parts.push(`<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke-width="1"/>`);
            }
            parts.push(`<line x1="${line[0][0].toFixed(1)}" y1="${line[0][1].toFixed(1)}" x2="${line[1][0].toFixed(1)}" y2="${line[1][1].toFixed(1)}" stroke-width="1"/>`);
            // Arrowheads at both ends, pointing out to the extension lines
            // (on a short line they would overlap, so they then point in
            // from outside it)
            const length = Math.hypot((line[1][0] - line[0][0]), (line[1][1] - line[0][1]));
            if (length > 1e-6) {
                const ux = (line[1][0] - line[0][0]) / length;
                const uy = (line[1][1] - line[0][1]) / length;
                const inside = (length >= (3 * ARROW));
                for (const [p, sign] of [[line[0], 1], [line[1], -1]]) {
                    // The arrow's direction: towards its tip, at p
                    const dx = (inside ? -sign : sign) * ux;
                    const dy = (inside ? -sign : sign) * uy;
                    const back = [(p[0] - (dx * ARROW)), (p[1] - (dy * ARROW))];
                    const side = [(-dy * (ARROW / 3)), (dx * (ARROW / 3))];
                    const points = [p, [(back[0] + side[0]), (back[1] + side[1])], [(back[0] - side[0]), (back[1] - side[1])]];
                    parts.push(`<polygon points="${points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}" stroke="none"/>`);
                    if (!inside) {
                        // A short tail beyond the arrow
                        const end = [(p[0] - (dx * (ARROW * 2))), (p[1] - (dy * (ARROW * 2)))];
                        parts.push(`<line x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${end[0].toFixed(1)}" y2="${end[1].toFixed(1)}" stroke-width="1"/>`);
                    }
                }
            }
            // The number: beyond the middle of the line, away from the view
            // (above a line standing above it; beside one standing to the
            // side, at the end towards it)
            const middle = at([((from[0] + to[0]) / 2), ((from[1] + to[1]) / 2)], THICKNESS_OFFSET);
            const sideways = (Math.abs(ox) > Math.abs(oy));
            const anchor = sideways ? ((ox < 0) ? 'end' : 'start') : 'middle';
            const tx = middle[0] + (sideways ? (ox * 6) : 0);
            const ty = middle[1] + (sideways ? 4 : ((oy < 0) ? -5 : 14));
            // A clear box behind the number, which is easier to click than
            // the thin lines
            const width = (text.length * 6.5) + 8;
            const left = (anchor === 'middle') ? (tx - (width / 2)) : ((anchor === 'end') ? (tx - width + 4) : (tx - 4));
            parts.push(`<rect x="${left.toFixed(1)}" y="${(ty - 12).toFixed(1)}" width="${width.toFixed(1)}" height="16" rx="3" class="dt-thickness-box"/>`);
            parts.push(`<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}" stroke="none" class="dt-dim-text">${escapeXml(text)}</text>`);
            parts.push('</g>');
        }
        return parts.join('');
    }

    // Positions along the end line, measured from the reference edge
    // (design.export.from): the tail board's below it, and (issue 58), when
    // the reference edge is offset, the pin board's above it, each from
    // the board's own edge
    renderDimensions() {
        const parts = [`<g class="dt-dimensions" stroke="${DIMENSION}" fill="${DIMENSION}">`];
        parts.push(this.renderDimensionSet(this.drawing.dimensions, 1));
        if (this.drawing.pinDimensions) {
            parts.push(this.renderDimensionSet(this.drawing.pinDimensions, -1));
        }
        parts.push('</g>');
        return parts.join('');
    }

    // A dimension set's numbers (as shown) and the row each goes on at the
    // current scale, packed from each number's estimated width in pixels
    dimensionRows(d) {
        const texts = d.values.map((v) => lengthNumber(v, this.units, 1));
        const xs = d.ticks.map((v) => (v * this.scale));
        const widths = texts.map((text) => ((text.length * DIMENSION_CHAR) + DIMENSION_GAP));
        const rows = ordinateRows(xs, widths);
        const count = (rows.length > 0) ? (Math.max(...rows) + 1) : 0;
        return { texts, rows, count };
    }

    // The room (pixels) a dimension set's rows need beyond the two the
    // margins and labels allow for
    extraRowsHeight(d) {
        const { count } = this.dimensionRows(d);
        return Math.max(0, count - DIMENSION_ROWS_ALLOWED) * DIMENSION_ROW;
    }

    // One board's dimensions (a set from dt_drawing.js), in ISO 129's
    // style for ordinate dimensions, as the exports and Nodus Draw draw
    // them: a line along the board from the edge measured from (the
    // datum, d.datum, marked by a small circle) to its other edge, an
    // arrowhead at each mark (and at the other edge, where the line ends)
    // pointing away from the datum, and each mark numbered; way 1 below
    // the drawing (numbers below the line), -1 above it (numbers above
    // the line).  The view has no extension lines (the marks are on the
    // line), so each arrowhead has a bar across its tip (->|, as Nodus's
    // "Triangle ->|" line end) to show exactly where its mark is.
    renderDimensionSet(d, way) {
        const [, y] = this.toScreen(d.x0, d.y);
        const [datumX] = this.toScreen(d.datum, d.y);
        // (The other edge: where the line ends)
        const [farX] = this.toScreen((d.datum === d.x0) ? d.x1 : d.x0, d.y);
        const ly = y + (way * 14);
        const parts = [`<g class="dt-dimension-set" data-board="${d.board}">`];
        parts.push(`<line x1="${datumX.toFixed(1)}" y1="${ly}" x2="${farX.toFixed(1)}" y2="${ly}" stroke-width="1" class="dt-dim-line"/>`);
        // The datum's circle (unfilled)
        parts.push(`<circle cx="${datumX.toFixed(1)}" cy="${ly}" r="${ORDINATE_ORIGIN}" fill="none" stroke-width="1" class="dt-dim-origin"/>`);
        // An arrowhead with its tip at sx, on the line, pointing away from
        // the datum
        const arrowAt = (sx) => {
            const dir = (sx >= datumX) ? 1 : -1;
            const back = sx - (dir * ARROW);
            const points = [[sx, ly], [back, ly - (ARROW / 3)], [back, ly + (ARROW / 3)]];
            parts.push(`<polygon points="${points.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(' ')}" stroke="none" class="dt-dim-arrow"/>`);
            // (The bar across the tip)
            parts.push(`<line x1="${sx.toFixed(1)}" y1="${ly - ORDINATE_BAR}" x2="${sx.toFixed(1)}" y2="${ly + ORDINATE_BAR}" stroke-width="1" class="dt-dim-bar"/>`);
        };
        arrowAt(farX);
        // Each number goes on the first row (nearest the line) where it
        // clears the numbers already there, taken from left to right, as the
        // export does (ordinateRows); as many rows as it takes
        const { texts, rows } = this.dimensionRows(d);
        d.ticks.forEach((value, k) => {
            const [sx] = this.toScreen(value, d.y);
            arrowAt(sx);
            // (Below the line, the text's baseline 15 px down; above it, 7 px up)
            const ty = (way > 0) ? (ly + 15 + (rows[k] * DIMENSION_ROW)) : (ly - 7 - (rows[k] * DIMENSION_ROW));
            parts.push(`<text x="${sx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" stroke="none" class="dt-dim-text" data-row="${rows[k]}">${escapeXml(texts[k])}</text>`);
        });
        parts.push('</g>');
        return parts.join('');
    }

    // ---------------------------------------------------------------------
    // Panning and zooming
    // ---------------------------------------------------------------------

    // Moves the view by a number of pixels
    panBy(dx, dy) {
        this.cx -= dx / this.scale;
        this.cy -= dy / this.scale;
        this.fitted = false;
        this.render();
    }

    // Moves the view so that the drawing point (cx, cy) is at its centre
    // (the 3D mouse, dt_spacemouse.js)
    panTo(cx, cy) {
        if ((!Number.isFinite(cx)) || (!Number.isFinite(cy))) {
            return;
        }
        this.cx = cx;
        this.cy = cy;
        this.fitted = false;
        this.render();
    }

    // Zooms to a scale (pixels per mm), about the centre of the view
    // (the 3D mouse)
    zoomTo(scale) {
        if (Number.isFinite(scale) && (scale > 0)) {
            this.zoomBy(scale / this.scale);
        }
    }

    // Zooms by a factor, keeping the drawing point under (sx, sy) where it is
    // (by default, the centre of the view)
    zoomBy(factor, sx = null, sy = null) {
        const { width, height } = this.size();
        const px = (sx === null) ? (width / 2) : sx;
        const py = (sy === null) ? (height / 2) : sy;
        const [mx, my] = this.toDrawing(px, py);
        const scale = Math.min(this.fitScale * ZOOM_RANGE[1], Math.max(this.fitScale * ZOOM_RANGE[0], this.scale * factor));
        this.scale = scale;
        // Put (mx, my) back under (px, py)
        this.cx = mx - ((px - (width / 2)) / scale);
        this.cy = my - ((py - (height / 2)) / scale);
        this.fitted = false;
        this.render();
    }

    onResize() {
        if (this.fitted) {
            this.fit();
        }
        else {
            this.render();
        }
    }

    localPosition(e) {
        const rect = this.svg.getBoundingClientRect();
        return [e.clientX - rect.left, e.clientY - rect.top];
    }

    listen() {
        const el = this.svg;
        el.addEventListener('pointerdown', (e) => this.onPointerDown(e));
        el.addEventListener('pointermove', (e) => this.onPointerMove(e));
        el.addEventListener('pointerup', (e) => this.onPointerUp(e));
        el.addEventListener('pointercancel', (e) => this.onPointerUp(e));
        el.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
        // Stop the middle button starting the browser's auto-scroll
        el.addEventListener('mousedown', (e) => {
            if (e.button === 1) {
                e.preventDefault();
            }
        });
        el.addEventListener('auxclick', (e) => e.preventDefault());
    }

    onPointerDown(e) {
        // Mouse: the middle or left button pans; touch and pens: any contact
        if ((e.pointerType === 'mouse') && (e.button !== 0) && (e.button !== 1)) {
            return;
        }
        if ((e.pointerType === 'mouse') && (e.button === 1)) {
            const now = Date.now();
            if ((now - this.lastMiddleClick) < DOUBLE_CLICK_MS) {
                this.lastMiddleClick = 0;
                this.fit();
                e.preventDefault();
                return;
            }
            this.lastMiddleClick = now;
        }
        if (this.onInteract) {
            this.onInteract();
        }
        // A single left-button (or finger) press might be a tap: remember
        // what was under it
        if ((this.pointers.size === 0) && (e.button === 0)) {
            const element = (e.target.dataset && (e.target.dataset.element !== undefined)) ? Number(e.target.dataset.element) : null;
            // (A thickness dimension: the field it shows)
            const dimension = e.target.closest ? e.target.closest('[data-field]') : null;
            const field = dimension ? dimension.dataset.field : null;
            this.tap = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, element, field };
        }
        else {
            this.tap = null;
        }
        this.svg.setPointerCapture(e.pointerId);
        this.pointers.set(e.pointerId, this.localPosition(e));
        this.startGesture();
        e.preventDefault();
    }

    // A gesture starts (or changes) whenever a pointer is added or removed:
    // remember where the pointers were, and the view then
    startGesture() {
        const points = Array.from(this.pointers.values());
        if (points.length === 0) {
            this.drag = null;
            return;
        }
        const centre = points.reduce(([ax, ay], [x, y]) => [ax + (x / points.length), ay + (y / points.length)], [0, 0]);
        const spread = (points.length > 1) ? Math.hypot(points[0][0] - points[1][0], points[0][1] - points[1][1]) : 0;
        this.drag = { centre, spread };
    }

    onPointerMove(e) {
        // Where the pointer is (for the 3D mouse's zooming towards it)
        this.pointer = this.localPosition(e);
        if ((!this.drag) || (!this.pointers.has(e.pointerId))) {
            return;
        }
        this.pointers.set(e.pointerId, this.localPosition(e));
        // Moved too far for a tap: it's a pan
        if (this.tap && (Math.hypot(e.clientX - this.tap.x, e.clientY - this.tap.y) > TAP_DISTANCE)) {
            this.tap = null;
        }
        const points = Array.from(this.pointers.values());
        const centre = points.reduce(([ax, ay], [x, y]) => [ax + (x / points.length), ay + (y / points.length)], [0, 0]);
        // Pinch: zoom about the centre of the fingers
        if ((points.length > 1) && (this.drag.spread > 0)) {
            const spread = Math.hypot(points[0][0] - points[1][0], points[0][1] - points[1][1]);
            this.zoomBy(spread / this.drag.spread, centre[0], centre[1]);
            this.drag.spread = spread;
        }
        this.panBy(centre[0] - this.drag.centre[0], centre[1] - this.drag.centre[1]);
        this.drag.centre = centre;
    }

    onPointerUp(e) {
        if (this.pointers.has(e.pointerId)) {
            this.pointers.delete(e.pointerId);
            this.startGesture();
        }
        if (this.tap && (this.tap.pointerId === e.pointerId)) {
            const tap = this.tap;
            this.tap = null;
            if ((e.type === 'pointerup') && (tap.field !== null) && this.onEditField) {
                // A thickness dimension: change it on the Boards tab
                this.onEditField(tap.field);
            }
            else if ((e.type === 'pointerup') && this.onSelect) {
                // Tapping the selected element again deselects it
                this.onSelect((tap.element === this.selected) ? null : tap.element);
            }
        }
    }

    onWheel(e) {
        e.preventDefault();
        // Lines or pages (deltaMode 1, 2) count as notches; pixels are
        // scaled so that a typical mouse notch (100 pixels) is one step
        const notches = (e.deltaMode === 0) ? (e.deltaY / 100) : Math.sign(e.deltaY);
        const [sx, sy] = this.localPosition(e);
        // Rolling the wheel away from you (negative deltaY) zooms in
        this.zoomBy(Math.pow(WHEEL_STEP, -notches), sx, sy);
    }

    // Keyboard shortcuts for the view; returns true if the key was used
    onKeyDown(e) {
        if (e.ctrlKey || e.metaKey || e.altKey) {
            return false;
        }
        switch (e.key) {
        case 'f':
        case 'F':
            this.fit();
            return true;
        case 'z':
            this.zoomBy(1 / KEY_ZOOM);
            return true;
        case 'Z':
            this.zoomBy(KEY_ZOOM);
            return true;
        case 'ArrowLeft':
            this.panBy(KEY_PAN, 0);
            return true;
        case 'ArrowRight':
            this.panBy(-KEY_PAN, 0);
            return true;
        case 'ArrowUp':
            this.panBy(0, KEY_PAN);
            return true;
        case 'ArrowDown':
            this.panBy(0, -KEY_PAN);
            return true;
        default:
            return false;
        }
    }
}

// The view's CSS (added by the application)
export const VIEW2D_CSS = `
.dt-svg { display: block; position: absolute; inset: 0; width: 100%; height: 100%; cursor: grab; touch-action: none; user-select: none; }
.dt-svg:active { cursor: grabbing; }
.dt-svg .dt-label { font-size: 13px; fill: #4a5260; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.dt-svg .dt-thickness { cursor: pointer; }
.dt-svg .dt-thickness-box { fill: transparent; stroke: none; }
.dt-svg .dt-thickness:hover .dt-thickness-box { fill: rgba(47, 111, 191, 0.12); }
.dt-svg .dt-thickness:hover .dt-dim-text { fill: #2f6fbf; text-decoration: underline; }
.dt-svg .dt-dim-text { font-size: 11px; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
`;

// Creates a 2D view in a container (with its CSS)
export function createView2D(container, addStyles) {
    addStyles('view2d', VIEW2D_CSS);
    return new View2D(container);
}
