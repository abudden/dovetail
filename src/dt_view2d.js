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
import { t, formatNumber } from './dt_i18n.js';

// The woods: pale for the tail board, dark for the pin board, each with a
// darker shade for its end grain, so the two boards are never confused
export const WOOD_COLOURS = {
    tail: { face: '#e6c99a', end: '#d2ae74' },
    pin: { face: '#8b5a3c', end: '#6f4329' },
    // A double dovetail's inlay: a very dark wood (ebony, say), so that it
    // stands out against both boards
    inlay: { face: '#2a1d33', end: '#3a2a46' },
};
// Double dovetails are usually made with the two boards in similar woods,
// so that the inlay is what shows: the pin board is then a paler wood,
// close to the tail board's
const DOUBLE_PIN = { face: '#c79a62', end: '#b3854f' };

// The colours for a design: double (true for double dovetails) changes the
// pin board's
export function woodColours(double) {
    return double ? { ...WOOD_COLOURS, pin: DOUBLE_PIN } : WOOD_COLOURS;
}
const OUTLINE = '#3b2a1e';
const FOLD = '#2f6fbf';
const DIMENSION = '#4a5260';
const SAW = '#c0392b';              // a lid's saw cut
const SELECTED = '#2f6fbf';         // the selected pin or tail's outline
const TAP_DISTANCE = 6;            // pixels a tap may move before it's a pan

const WHEEL_STEP = 1.15;          // zoom factor per wheel notch
const KEY_ZOOM = 1.25;            // zoom factor per Z key press
const KEY_PAN = 40;               // pixels per arrow key press
const DOUBLE_CLICK_MS = 400;
// Room (pixels) around the drawing when it's fitted to the view, for the labels and dimensions
const FIT_MARGIN = { top: 34, bottom: 34, left: 24, right: 24 };
const FIT_MARGIN_DIMENSIONS = 74;  // at the bottom, with the dimensions shown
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
        }
        const availableWidth = Math.max(10, width - margin.left - margin.right);
        const availableHeight = Math.max(10, height - margin.top - margin.bottom);
        this.scale = Math.min(availableWidth / (b.maxX - b.minX), availableHeight / (b.maxY - b.minY));
        this.fitScale = this.scale;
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
            if (line.style === 'saw') {
                parts.push(`<polyline points="${points}" fill="none" stroke="${SAW}" stroke-width="1.2" stroke-dasharray="2 3" class="dt-saw"/>`);
            }
            else {
                parts.push(`<polyline points="${points}" fill="none" stroke="${FOLD}" stroke-width="1" stroke-dasharray="6 4" class="dt-fold"/>`);
            }
        }
        for (const label of this.drawing.labels) {
            const [x, y] = this.toScreen(label.x, label.y);
            const dy = (label.place === 'above') ? -8 : 17;
            // The tail board's label goes below the dimensions, if they're shown
            const extra = ((label.key === 'view.tailBoard') && this.showDimensions) ? 46 : 0;
            parts.push(`<text x="${x.toFixed(1)}" y="${(y + dy + extra).toFixed(1)}" text-anchor="${label.anchor}" class="dt-label">${escapeXml(t(label.key))}</text>`);
        }
        if (this.showDimensions) {
            parts.push(this.renderDimensions());
        }
        this.svg.innerHTML = parts.join('');
    }

    // Positions along the end line from the top edge, below the tail board
    renderDimensions() {
        const d = this.drawing.dimensions;
        const [x0, y] = this.toScreen(d.x0, d.y);
        const [x1] = this.toScreen(d.x1, d.y);
        const ly = y + 14;
        const parts = [`<g class="dt-dimensions" stroke="${DIMENSION}" fill="${DIMENSION}">`];
        parts.push(`<line x1="${x0.toFixed(1)}" y1="${ly}" x2="${x1.toFixed(1)}" y2="${ly}" stroke-width="1"/>`);
        for (const x of [x0, x1]) {
            parts.push(`<line x1="${x.toFixed(1)}" y1="${ly - 6}" x2="${x.toFixed(1)}" y2="${ly + 6}" stroke-width="1"/>`);
        }
        // Numbers too close to their neighbour go on a second row
        let lastX = -Infinity;
        let lastRow = 1;
        for (const value of d.ticks) {
            const [sx] = this.toScreen(value, d.y);
            const row = ((sx - lastX) < 34) ? (1 - lastRow) : 0;
            parts.push(`<line x1="${sx.toFixed(1)}" y1="${ly - 4}" x2="${sx.toFixed(1)}" y2="${ly + 4}" stroke-width="1"/>`);
            parts.push(`<text x="${sx.toFixed(1)}" y="${(ly + 15 + (row * 12)).toFixed(1)}" text-anchor="middle" stroke="none" class="dt-dim-text">${escapeXml(formatNumber(value, 1))}</text>`);
            lastX = (row === 0) ? sx : lastX;
            lastRow = row;
        }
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
            this.tap = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, element };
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
            if ((e.type === 'pointerup') && this.onSelect) {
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
.dt-svg .dt-dim-text { font-size: 11px; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
`;

// Creates a 2D view in a container (with its CSS)
export function createView2D(container, addStyles) {
    addStyles('view2d', VIEW2D_CSS);
    return new View2D(container);
}
