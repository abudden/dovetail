// dt_export_window.js
//
// The export window (issue 26): opened by the toolbar's Export button (or
// the E key), over the whole application, with the export settings, the
// downloads and the marking-out list as it stands (built by dt_panels.js
// buildExport() into the window's body, as they are on the Export tab), so
// that exporting is one click from anywhere.
//
// It closes with its × button, the Esc key, or a click on the shaded
// background around it.  The design can't be changed by anything behind
// it while it is open (the background takes the clicks), but its own
// settings change the design like any other control (and can be undone).

import { element } from './dt_dom.js';
import { t } from './dt_i18n.js';

export class ExportWindow {
    // parent: the application's root element, which the window covers;
    // onChange(): called when the window is opened or closed (to show the
    // toolbar button's state)
    constructor(parent, onChange) {
        this.onChange = onChange;
        // The shaded background over the application, holding the window
        this.backdrop = element('div', 'dt-export-backdrop', parent);
        this.backdrop.hidden = true;
        this.backdrop.addEventListener('pointerdown', (e) => {
            // (Only a click on the background itself, not in the window)
            if (e.target === this.backdrop) {
                this.close();
            }
        });
        this.panel = element('div', 'dt-export-window', this.backdrop);
        this.panel.setAttribute('role', 'dialog');
        this.panel.setAttribute('aria-modal', 'true');
        this.panel.setAttribute('aria-label', t('export.title'));
        const head = element('div', 'dt-export-head', this.panel);
        element('span', 'dt-export-title', head).textContent = t('export.title');
        const close = element('button', 'dt-export-close', head);
        close.type = 'button';
        close.textContent = '×';
        close.title = t('export.close');
        close.setAttribute('aria-label', t('export.close'));
        close.addEventListener('click', () => this.close());
        // The settings, downloads and list go in here
        this.body = element('div', 'dt-export-body', this.panel);
        // Esc closes it (the application's own Esc only sees keys sent to
        // the application itself, not to the window's controls)
        this.panel.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.close();
                e.preventDefault();
                e.stopPropagation();
            }
        });
        this.returnFocus = null;
    }

    get isOpen() {
        return !this.backdrop.hidden;
    }

    open() {
        if (this.isOpen) {
            return;
        }
        // Where the focus goes back to when it closes
        this.returnFocus = document.activeElement;
        this.backdrop.hidden = false;
        // The focus in the window, on its first control
        const first = this.body.querySelector('button, input, select');
        (first || this.panel).focus({ preventScroll: true });
        this.onChange();
    }

    close() {
        if (!this.isOpen) {
            return;
        }
        this.backdrop.hidden = true;
        if (this.returnFocus && this.returnFocus.focus) {
            this.returnFocus.focus({ preventScroll: true });
        }
        this.returnFocus = null;
        this.onChange();
    }

    toggle() {
        if (this.isOpen) {
            this.close();
        }
        else {
            this.open();
        }
    }
}

// The window's CSS (added by the application).  The window is as wide as
// the three columns need, within the application, and scrolls if the
// application is short.
export const EXPORT_WINDOW_CSS = `
.dt-export-backdrop {
    position: absolute; inset: 0; z-index: 30; display: flex; align-items: flex-start; justify-content: center;
    padding: 48px 8px 8px; background: rgba(31, 35, 40, 0.28); box-sizing: border-box;
}
.dt-export-backdrop[hidden] { display: none; }
.dt-export-window {
    display: flex; flex-direction: column; width: 760px; max-width: 100%; max-height: 100%;
    background: #fff; border: 1px solid var(--dt-border); border-radius: 8px; box-shadow: 0 8px 30px rgba(0, 0, 0, 0.22);
}
.dt-export-head { display: flex; align-items: center; justify-content: space-between; padding: 8px 10px 8px 14px; border-bottom: 1px solid #dde2e8; }
.dt-export-title { font-weight: 600; }
.dt-root button.dt-export-close { all: unset; width: 28px; height: 28px; text-align: center; line-height: 28px; font-size: 20px; border-radius: 5px; cursor: pointer; --dt-fg: var(--dt-muted); }
.dt-root button.dt-export-close:hover { background: #eef1f5; }
.dt-root button.dt-export-close:focus-visible { outline: 2px solid var(--dt-accent); }
.dt-export-body { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0 24px; padding: 6px 14px 14px; overflow: auto; }
`;
