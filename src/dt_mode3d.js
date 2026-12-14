// dt_mode3d.js
//
// The 3D view as part of the application: it is created the first time
// it's shown (with manifold-3d loaded then, see dt_manifold.js), and
// rebuilds the solids when the design changes while it's shown (once per
// frame at most, so that dragging a slider stays smooth).

import { element } from './dt_dom.js';
import { t } from './dt_i18n.js';
import { View3D, VIEW3D_CSS } from './dt_view3d.js';
import { Controls3D } from './dt_controls3d.js';
import { loadManifold } from './dt_manifold.js';
import { meshesFor } from './dt_solids.js';
import { wholeBox } from './dt_corner.js';

export class Mode3D {
    // container: the application's view area; addStyles: dt_styles.js's;
    // onInteract: called when the user starts to move the view
    constructor(container, addStyles, onInteract) {
        addStyles('view3d', VIEW3D_CSS);
        this.container = container;
        this.onInteract = onInteract;
        this.view = null;
        this.controls = null;
        this.wasm = null;
        this.design = null;
        this.shown = false;
        // Whole box (true) or one corner (false), as chosen with the
        // toolbar's button; null until then: the whole box if both boards'
        // lengths are given (docs/plan.md, section 3.6)
        this.wholeChoice = null;
        // See-through, as chosen with the toolbar's button; null until then:
        // see-through for the secret joints, whose dovetails are hidden
        this.seeThroughChoice = null;
        // The projection, as chosen with the toolbar's button (issue 53):
        // perspective on every visit (it isn't saved)
        this.projection = 'perspective';
        // Whether the solids last built were the whole box (to refit the view when that changes)
        this.builtWhole = null;
        this.apart = false;
        this.pending = false;
        // Shown while manifold-3d is loading (or if it can't be)
        this.message = element('div', 'dt-message dt-message-3d', container);
        this.message.hidden = true;
    }

    // Creates the view (if it hasn't been) and returns it
    ensureView() {
        if (!this.view) {
            this.view = new View3D(this.container);
            this.view.renderer.domElement.setAttribute('role', 'img');
            this.view.renderer.domElement.setAttribute('aria-label', t('view3d.description'));
            this.view.setProjection(this.projection);
            this.showCanvas(this.shown);
            this.controls = new Controls3D(this.view, this.view.renderer.domElement, {
                zoomToFit: () => this.view.zoomToFit(),
                interact: () => this.onInteract(),
            });
        }
        return this.view;
    }

    // three.js gives the canvas an inline display style, so it's hidden
    // with that rather than the hidden attribute
    showCanvas(shown) {
        this.view.renderer.domElement.style.display = shown ? 'block' : 'none';
    }

    show(design) {
        this.shown = true;
        this.design = design;
        this.ensureView();
        this.showCanvas(true);
        if (this.wasm) {
            this.rebuild();
            return;
        }
        this.message.textContent = t('view3d.loading');
        this.message.hidden = false;
        loadManifold().then((wasm) => {
            this.wasm = wasm;
            this.message.hidden = true;
            if (this.shown) {
                this.rebuild();
            }
        }).catch((e) => {
            this.message.textContent = t('view3d.failed', { message: e.message || String(e) });
        });
    }

    hide() {
        this.shown = false;
        this.message.hidden = true;
        if (this.view) {
            this.showCanvas(false);
        }
    }

    // The design has changed
    update(design) {
        this.design = design;
        if ((!this.shown) || (!this.wasm) || this.pending) {
            return;
        }
        this.pending = true;
        requestAnimationFrame(() => {
            this.pending = false;
            if (this.shown) {
                this.rebuild();
            }
        });
    }

    // Whether the whole box is shown
    // (never for a shape of box that can't be shown whole: dt_corner.js)
    get whole() {
        if ((this.design !== null) && !wholeBox(this.design).available) {
            return false;
        }
        if (this.wholeChoice !== null) {
            return this.wholeChoice;
        }
        return (this.design !== null) && (this.design.boards.tailLength !== null) && (this.design.boards.pinLength !== null);
    }

    // Whether the boards are shown see-through
    get seeThrough() {
        if (this.seeThroughChoice !== null) {
            return this.seeThroughChoice;
        }
        return (this.design !== null) && ((this.design.joint.style === 'secretLap') || (this.design.joint.style === 'secretMitre'));
    }

    // 'perspective' or 'orthographic'
    setProjection(projection) {
        this.projection = projection;
        if (this.view) {
            this.view.setProjection(projection);
        }
    }

    setSeeThrough(seeThrough) {
        this.seeThroughChoice = seeThrough;
        if (this.view) {
            this.view.setSeeThrough(seeThrough);
        }
    }

    rebuild() {
        if (this.view.seeThrough !== this.seeThrough) {
            this.view.setSeeThrough(this.seeThrough);
        }
        const whole = this.whole;
        if (whole !== this.builtWhole) {
            // A different model: fit the view to it
            this.view.fitted = true;
            this.builtWhole = whole;
        }
        this.view.setParts(meshesFor(this.wasm, this.design, whole));
    }

    // A corner or the whole box
    setWhole(whole) {
        this.wholeChoice = whole;
        if (this.view && this.wasm) {
            this.view.fitted = true;
            this.rebuild();
        }
    }

    setApart(apart) {
        this.apart = apart;
        this.ensureView().setApart(apart);
        if (this.view.fitted) {
            this.view.zoomToFit();
        }
    }

    // Keys for the 3D view; returns true if the key was used
    onKeyDown(e) {
        return (this.controls !== null) && this.controls.onKeyDown(e);
    }
}
