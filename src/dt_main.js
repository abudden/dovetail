// dt_main.js
//
// Creates the application (called by dovetail.js) and switches on its
// features.  Later milestones add their features here.

import { App } from './dt_app.js';

export function start(root) {
    const app = new App(root);
    // Available from the browser's console for debugging (and to the
    // browser tests)
    window.dovetailDesigner = app;
    return app;
}
