// dovetail.js
//
// Starts Dovetail Designer: the entry point of the bundle that
// tools/build.py makes (scripts/dovetail_browserified.min.js, the only
// script the page includes).  During development it can also be loaded
// unbundled, as a native module (see tools/serve.py).

import { start } from './dt_main.js';
import { t } from './dt_i18n.js';

// Reasons the application can't run in this browser (the names of the
// missing features; empty if it can).  Later milestones add to this (e.g.
// WebGL for the 3D view, WebAssembly for the solids).
function problems() {
    const missing = [];
    if (typeof Intl !== 'object') {
        missing.push('Intl');
    }
    return missing;
}

// Shows a message in place of the application.  textContent, not
// innerHTML: an error message could contain anything.
function showMessage(root, text) {
    root.textContent = '';
    const p = document.createElement('p');
    p.textContent = text;
    root.appendChild(p);
}

function run() {
    const root = document.getElementById('dovetail');
    // Only start once, even if the script is included more than once
    if ((!root) || window.dovetailDesigner) {
        return;
    }
    const missing = problems();
    if (missing.length > 0) {
        showMessage(root, t('app.unsupported', { missing: missing.join(', ') }));
        return;
    }
    try {
        start(root);
    }
    catch (e) {
        console.error(e);
        showMessage(root, t('app.failed', { message: e.message }));
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run);
}
else {
    run();
}
