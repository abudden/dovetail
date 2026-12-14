// dt_main.js
//
// Creates the application (called by dovetail.js) and switches on its
// features.  Later milestones add their features here.

import { App } from './dt_app.js';
import { installSpaceMouse } from './dt_spacemouse.js';

export function start(root) {
    const app = new App(root);
    // Available from the browser's console for debugging (and to the
    // browser tests)
    window.dovetailDesigner = app;
    // 3D mouse support: its button goes in the page, below the application
    installSpaceMouse({
        // The application's root element, which has the focus whenever
        // either view is in use
        element: app.root,
        mode: () => app.viewMode,
        view2d: app.view2d,
        get viewer() {
            return app.mode3d.ensureView();
        },
        get controls() {
            app.mode3d.ensureView();
            return app.mode3d.controls;
        },
        command: (name) => app.command3d(name),
    }, document.getElementById('dovetail-spacemouse'));
    return app;
}
