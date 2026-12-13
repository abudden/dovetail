// dt_app.js
//
// The application shell: the toolbar, the drawing area and (in later
// milestones) the layout strip, the settings tabs and the presets below it
// (see docs/plan.md, section 3).  Features are added to it by the other
// modules.

import { addStyles, BASE_CSS } from './dt_styles.js';
import { element } from './dt_dom.js';
import { ICONS } from './dt_icons.js';
import { t } from './dt_i18n.js';
import { defaultDesign } from './dt_model.js';
import { createView2D } from './dt_view2d.js';

export class App {
    // root: the page's #dovetail element, which the application fills
    constructor(root) {
        addStyles('base', BASE_CSS);
        this.root = root;
        // The page's placeholder (loading message, styles) is replaced
        root.removeAttribute('style');
        root.innerHTML = '';
        root.classList.add('dt-root');
        // Focusable, so that keyboard shortcuts work once it's been clicked
        root.tabIndex = 0;
        this.buttons = {};

        this.toolbar = element('div', 'dt-toolbar', root);
        this.toolbar.setAttribute('role', 'toolbar');
        this.toolbar.setAttribute('aria-label', t('toolbar.label'));
        this.view = element('div', 'dt-view', root);
        // The design being worked on
        this.design = defaultDesign();
        this.view2d = createView2D(this.view, addStyles);
        this.view2d.onInteract = () => this.root.focus({ preventScroll: true });

        this.buildToolbar();
        this.view2d.setDesign(this.design);
        this.updateButtons();

        root.addEventListener('keydown', (e) => this.onKeyDown(e));
        document.addEventListener('fullscreenchange', () => this.updateButtons());
    }

    // ---------------------------------------------------------------------
    // Toolbar
    // ---------------------------------------------------------------------

    // Adds an icon button.  title is the key of its tooltip text.
    addButton(name, titleKey, action) {
        const b = element('button', 'dt-btn', this.toolbar, ICONS[name]);
        b.type = 'button';
        this.setButtonTitle(b, titleKey);
        b.addEventListener('click', () => {
            action();
            this.updateButtons();
        });
        this.buttons[name] = b;
        return b;
    }

    setButtonTitle(button, titleKey) {
        const title = t(titleKey);
        button.title = title;
        button.setAttribute('aria-label', title);
    }

    buildToolbar() {
        this.addButton('fit', 'toolbar.fit', () => this.view2d.fit());
        this.addButton('dimensions', 'toolbar.dimensions', () => this.view2d.setShowDimensions(!this.view2d.showDimensions));
        // Everything else goes before this spacer, on the left; the window
        // controls stay on the right
        this.toolbarFeatures = element('span', 'dt-spacer', this.toolbar);
        this.addButton('fullWindow', 'toolbar.fullWindow', () => this.toggleFullWindow());
        this.addButton('fullScreen', 'toolbar.fullScreen', () => this.toggleFullScreen());
    }

    // Shows the buttons' current states (active, icon, tooltip)
    updateButtons() {
        this.buttons.dimensions.classList.toggle('dt-active', this.view2d.showDimensions);
        this.buttons.dimensions.setAttribute('aria-pressed', String(this.view2d.showDimensions));
        const full = this.root.classList.contains('dt-fullwindow');
        this.buttons.fullWindow.classList.toggle('dt-active', full);
        this.setButtonTitle(this.buttons.fullWindow, full ? 'toolbar.exitFullWindow' : 'toolbar.fullWindow');
        const fs = (document.fullscreenElement === this.root);
        this.buttons.fullScreen.innerHTML = fs ? ICONS.exitFull : ICONS.fullScreen;
        this.setButtonTitle(this.buttons.fullScreen, fs ? 'toolbar.exitFullScreen' : 'toolbar.fullScreen');
        // Some browsers (e.g. on iPhones) can't make an element fill the screen
        this.buttons.fullScreen.hidden = !document.fullscreenEnabled;
    }

    toggleFullWindow() {
        const full = !this.root.classList.contains('dt-fullwindow');
        this.root.classList.toggle('dt-fullwindow', full);
        // Stop the page scrolling behind the application
        document.documentElement.style.overflow = full ? 'hidden' : '';
        this.root.focus({ preventScroll: true });
        this.updateButtons();
    }

    toggleFullScreen() {
        if (document.fullscreenElement === this.root) {
            document.exitFullscreen();
        }
        else {
            // Refused if not allowed (e.g. in some frames): nothing to do
            this.root.requestFullscreen().catch(() => {});
        }
    }

    // ---------------------------------------------------------------------
    // The design
    // ---------------------------------------------------------------------

    // Replaces the design being worked on, and shows it
    setDesign(design) {
        this.design = design;
        this.view2d.setDesign(design);
        this.updateButtons();
    }

    // ---------------------------------------------------------------------
    // Keyboard
    // ---------------------------------------------------------------------

    onKeyDown(e) {
        // Only keys pressed with the application itself focused (not, say,
        // typing in a text box in it)
        if (e.target !== this.root) {
            return;
        }
        if ((e.key === 'Escape') && this.root.classList.contains('dt-fullwindow')) {
            this.toggleFullWindow();
            e.preventDefault();
            return;
        }
        if (this.view2d.onKeyDown(e)) {
            e.preventDefault();
            this.updateButtons();
        }
    }
}
