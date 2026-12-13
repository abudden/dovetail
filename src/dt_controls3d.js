// dt_controls3d.js
//
// Mouse, touch and keyboard navigation in the 3D view, following
// SolidWorks' conventions (from the STEP Viewer's sv_controls.js, same
// author, so the two tools work alike):
//
//   Middle button drag            rotate
//   Ctrl + middle button drag     pan
//   Shift + middle button drag    zoom
//   Alt + middle button drag      rotate about the axis out of the screen
//   Scroll wheel                  zoom towards the point under the pointer
//   Double-click middle button    zoom to fit
//
// For mice and trackpads without a middle button, left or right button
// drags work in the same way (with the same modifier keys).
//
// Keyboard (when the application has the focus):
//   Arrows        rotate 15°          Shift + arrows   rotate 90°
//   Alt + ←/→     rotate about the axis out of the screen
//   Ctrl + arrows pan                 F                zoom to fit
//   Z / Shift+Z   zoom out / in
//
// Touch: one finger rotates, two fingers pan and pinch to zoom.
//
// When rotation is locked, anything that would rotate pans instead.
//
// callbacks (all optional but zoomToFit): click(x, y, event),
// contextMenu(x, y, event), hover(x, y), zoomToFit(), escape(),
// dragStart(x, y, event), interact() (the user started to move the view)

const CLICK_TOLERANCE = 4; // pixels a press can move and still be a click
const DOUBLE_CLICK_MS = 400;
const WHEEL_STEP = 1.15;

export class Controls3D {
    // callbacks: { click(x, y, event), contextMenu(x, y, event), hover(x, y),
    //              zoomToFit(), escape(), dragStart(x, y, event) }
    // dragStart is called when the left button (or one finger) is pressed:
    // if it returns a drag { move(x, y, event), end(cancelled) }, the drag
    // goes to that instead of moving the view (e.g. to drag a handle).
    constructor(viewer, element, callbacks) {
        this.viewer = viewer;
        this.element = element;
        this.callbacks = callbacks;
        this.rotationLocked = false;
        this.reverseWheel = false;
        this.pointers = new Map();
        this.drag = null;
        this.lastMiddleClick = 0;

        element.addEventListener('pointerdown', (e) => this.onPointerDown(e));
        element.addEventListener('pointermove', (e) => this.onPointerMove(e));
        element.addEventListener('pointerup', (e) => this.onPointerUp(e));
        element.addEventListener('pointercancel', (e) => this.onPointerUp(e, true));
        element.addEventListener('pointerleave', () => {
            if (!this.drag && this.callbacks.hover) {
                this.callbacks.hover(null, null);
            }
        });
        element.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
        element.addEventListener('contextmenu', (e) => this.onContextMenu(e));
        // Stop the middle button starting the browser's auto-scroll
        element.addEventListener('mousedown', (e) => {
            if (e.button === 1) {
                e.preventDefault();
            }
        });
        element.addEventListener('auxclick', (e) => e.preventDefault());
    }

    localPosition(e) {
        const rect = this.element.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    // What a drag with this button and these modifier keys does
    dragMode(button, e) {
        let mode;
        if (e.ctrlKey || e.metaKey) {
            mode = 'pan';
        }
        else if (e.shiftKey) {
            mode = 'zoom';
        }
        else if (e.altKey) {
            mode = 'roll';
        }
        else {
            mode = 'rotate';
        }
        if (this.rotationLocked && (mode === 'rotate' || mode === 'roll')) {
            mode = 'pan';
        }
        return mode;
    }

    onPointerDown(e) {
        if (this.callbacks.interact) {
            this.callbacks.interact();
        }
        const pos = this.localPosition(e);
        this.pointers.set(e.pointerId, { ...pos, startX: pos.x, startY: pos.y });
        this.element.setPointerCapture(e.pointerId);

        if (this.drag) {
            return;
        }
        // Something under the pointer that can be dragged (one finger, or
        // the left button)
        if (this.callbacks.dragStart && (e.pointerType === 'touch' ? this.pointers.size === 1 : e.button === 0)) {
            const handle = this.callbacks.dragStart(pos.x, pos.y, e);
            if (handle) {
                this.drag = { handle, pointerId: e.pointerId, button: e.button };
                if (this.callbacks.hover) {
                    this.callbacks.hover(null, null);
                }
                return;
            }
        }
        if (e.pointerType === 'touch') {
            this.startTouch();
            return;
        }
        if (e.button === 1) {
            e.preventDefault();
        }
        this.drag = {
            button: e.button,
            mode: this.dragMode(e.button, e),
            startX: pos.x,
            startY: pos.y,
            lastX: pos.x,
            lastY: pos.y,
            moved: false,
            pivot: this.viewer.rotationCentre(),
            event: e,
        };
    }

    onPointerMove(e) {
        const pos = this.localPosition(e);
        const p = this.pointers.get(e.pointerId);
        if (p) {
            p.x = pos.x;
            p.y = pos.y;
        }
        if (this.drag && this.drag.handle) {
            if (e.pointerId === this.drag.pointerId) {
                this.drag.handle.move(pos.x, pos.y, e);
            }
            return;
        }
        if (e.pointerType === 'touch') {
            this.moveTouch();
            return;
        }
        const d = this.drag;
        if (!d) {
            if (this.callbacks.hover) {
                this.callbacks.hover(pos.x, pos.y);
            }
            return;
        }
        if (!d.moved && Math.hypot(pos.x - d.startX, pos.y - d.startY) > CLICK_TOLERANCE) {
            d.moved = true;
            if (this.callbacks.hover) {
                this.callbacks.hover(null, null);
            }
        }
        if (d.moved) {
            this.applyDrag(d.mode, pos.x - d.lastX, pos.y - d.lastY, d);
        }
        d.lastX = pos.x;
        d.lastY = pos.y;
    }

    applyDrag(mode, dx, dy, d) {
        const v = this.viewer;
        // Dragging across the full height of the view turns the model ~180°
        const anglePerPixel = Math.PI / Math.max(300, v.height);
        switch (mode) {
            case 'rotate':
                v.rotateScreen(dx * anglePerPixel, dy * anglePerPixel, d.pivot);
                break;
            case 'roll': {
                // Angle swept around the centre of the view
                const cx = v.width / 2;
                const cy = v.height / 2;
                const a1 = Math.atan2(d.lastY - cy, d.lastX - cx);
                const a2 = Math.atan2(d.lastY + dy - cy, d.lastX + dx - cx);
                v.roll(a1 - a2, d.pivot);
                break;
            }
            case 'pan':
                v.pan(dx, dy);
                break;
            case 'zoom':
                // Drag up to zoom in, down to zoom out (the same sense as
                // the wheel)
                v.zoom(Math.pow(1.01, -dy), v.width / 2, v.height / 2);
                break;
            default:
                break;
        }
    }

    onPointerUp(e, cancelled) {
        this.pointers.delete(e.pointerId);
        if (this.drag && this.drag.handle) {
            if (e.pointerId === this.drag.pointerId) {
                const handle = this.drag.handle;
                this.drag = null;
                handle.end(!!cancelled);
            }
            return;
        }
        if (e.pointerType === 'touch') {
            this.endTouch(e, cancelled);
            return;
        }
        const d = this.drag;
        if (!d || e.button !== d.button) {
            return;
        }
        this.drag = null;
        if (cancelled || d.moved) {
            if (d.button === 2) {
                // A right-button drag: no menu
                this.rightDraggedAt = performance.now();
            }
            return;
        }
        // A click
        const pos = this.localPosition(e);
        if (d.button === 0 && this.callbacks.click) {
            this.callbacks.click(pos.x, pos.y, e);
        }
        else if (d.button === 2) {
            // A right click: the menu is shown here if the browser sent the
            // contextmenu event when the button was pressed (Linux, macOS);
            // otherwise (Windows) it comes next and shows the menu
            if (d.wantsMenu) {
                this.showContextMenu(pos.x, pos.y, e);
            }
        }
        else if (d.button === 1) {
            const now = performance.now();
            if (now - this.lastMiddleClick < DOUBLE_CLICK_MS) {
                this.lastMiddleClick = 0;
                this.callbacks.zoomToFit();
            }
            else {
                this.lastMiddleClick = now;
            }
        }
    }

    // The browser's contextmenu event.  Depending on the browser and
    // platform it comes when the right button is pressed or when it's
    // released, and some browsers (e.g. Vivaldi, with its mouse gestures)
    // don't send the button's pointer events at all, so the menu is shown
    // from whichever arrives, but not after a right-button drag.
    onContextMenu(e) {
        e.preventDefault();
        const pos = this.localPosition(e);
        if (this.touch) {
            // A touch and hold: when the finger's lifted, it isn't a tap
            this.touch.moved = true;
        }
        const d = this.drag;
        if (d && d.button === 2) {
            if ((e.buttons & 2) !== 0) {
                // Still held down: wait to see whether it's a drag
                d.wantsMenu = true;
                return;
            }
            // Released, but the pointer events didn't say so
            this.drag = null;
            if (!d.moved) {
                this.showContextMenu(pos.x, pos.y, e);
            }
            return;
        }
        // After the button was released: not if it was a drag just now
        if (this.rightDraggedAt && performance.now() - this.rightDraggedAt < 500) {
            return;
        }
        this.showContextMenu(pos.x, pos.y, e);
    }

    showContextMenu(x, y, e) {
        if (this.callbacks.contextMenu) {
            this.callbacks.contextMenu(x, y, e);
        }
    }

    onWheel(e) {
        e.preventDefault();
        const pos = this.localPosition(e);
        // deltaY > 0 is the wheel rolled towards the user.  Rolling it away
        // from you zooms in and towards you zooms out (unless reversed).
        let steps = -e.deltaY / (e.deltaMode === 1 ? 3 : 100);
        steps = Math.max(-5, Math.min(5, steps));
        if (this.reverseWheel) {
            steps = -steps;
        }
        this.viewer.zoom(Math.pow(WHEEL_STEP, steps), pos.x, pos.y);
    }

    // ---- Touch ----

    touchState() {
        const pts = [...this.pointers.values()];
        if (pts.length === 1) {
            return { count: 1, x: pts[0].x, y: pts[0].y, spread: 0 };
        }
        const [a, b] = pts;
        return {
            count: pts.length,
            x: (a.x + b.x) / 2,
            y: (a.y + b.y) / 2,
            spread: Math.hypot(a.x - b.x, a.y - b.y),
        };
    }

    startTouch() {
        this.touch = { ...this.touchState(), moved: false, pivot: this.viewer.rotationCentre() };
    }

    moveTouch() {
        const t = this.touch;
        if (!t) {
            return;
        }
        const s = this.touchState();
        if (s.count !== t.count) {
            this.startTouch();
            return;
        }
        const dx = s.x - t.x;
        const dy = s.y - t.y;
        if (!t.moved && Math.hypot(dx, dy) < CLICK_TOLERANCE && Math.abs(s.spread - t.spread) < CLICK_TOLERANCE) {
            return;
        }
        t.moved = true;
        if (s.count === 1) {
            this.applyDrag(this.rotationLocked ? 'pan' : 'rotate', dx, dy, { ...t, lastX: t.x, lastY: t.y });
        }
        else {
            this.viewer.pan(dx, dy);
            if (t.spread > 0 && s.spread > 0) {
                this.viewer.zoom(s.spread / t.spread, s.x, s.y);
            }
        }
        Object.assign(t, { x: s.x, y: s.y, spread: s.spread });
    }

    endTouch(e, cancelled) {
        const t = this.touch;
        if (this.pointers.size > 0) {
            this.startTouch();
            if (this.touch && t) {
                this.touch.moved = true;
            }
            return;
        }
        this.touch = null;
        if (t && !t.moved && !cancelled && t.count === 1 && this.callbacks.click) {
            const pos = this.localPosition(e);
            this.callbacks.click(pos.x, pos.y, e);
        }
    }

    // ---- Keyboard ----

    // Returns true if the key was used
    onKeyDown(e) {
        const v = this.viewer;
        const step = (e.shiftKey ? 90 : 15) * Math.PI / 180;
        const panStep = 40;
        switch (e.key) {
            case 'ArrowLeft':
            case 'ArrowRight':
            case 'ArrowUp':
            case 'ArrowDown': {
                const sign = (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ? -1 : 1;
                const horizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
                if (e.ctrlKey || e.metaKey || this.rotationLocked) {
                    v.pan(horizontal ? -sign * panStep : 0, horizontal ? 0 : -sign * panStep);
                }
                else if (e.altKey && horizontal) {
                    v.roll(sign * step);
                }
                else if (horizontal) {
                    v.rotateScreen(sign * step, 0);
                }
                else {
                    v.rotateScreen(0, sign * step);
                }
                return true;
            }
            case 'f':
            case 'F':
                this.callbacks.zoomToFit();
                return true;
            case 'z':
                v.zoom(1 / 1.25, null, null);
                return true;
            case 'Z':
                v.zoom(1.25, null, null);
                return true;
            default:
                return false;
        }
    }
}
