// dt_styles.js
//
// The application's CSS is kept with the code (each module can add its own)
// so that the page itself needs no stylesheet.  Everything is scoped to
// .dt-root and buttons are reset, so that the site's own styles don't affect
// the application.  (Adapted from the STEP Viewer, so the two look alike.)

const added = new Set();

// Adds a block of CSS to the page, once (id identifies it)
export function addStyles(id, css) {
    if (added.has(id)) {
        return;
    }
    added.add(id);
    const style = document.createElement('style');
    style.dataset.dovetail = id;
    style.textContent = css;
    document.head.appendChild(style);
}

export const BASE_CSS = `
.dt-root {
    --dt-accent: #2f6fbf;
    --dt-border: #c5ccd6;
    --dt-text: #1f2328;
    --dt-muted: #4a5260;
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: 420px;
    border: 1px solid var(--dt-border);
    background: #fff;
    color: var(--dt-text);
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    font-size: 14px;
    line-height: 1.35;
    text-align: left;
    box-sizing: border-box;
    outline: none;
}
.dt-root *, .dt-root *::before, .dt-root *::after { box-sizing: border-box; }
/* Defence against the host page's styles (docs/design.md, "Styles").
   A site's stylesheet may style buttons, form controls, labels, headings,
   lists and tables for its own pages, sometimes with !important (one sets
   every button's text colour that way, which hid the text of selected
   buttons, and hides checkboxes and the sliders' tracks).  Rules here are
   more specific than a site's element rules, and come after them.
   Buttons: each button rule sets its text colour as --dt-fg (custom
   properties are ours alone), and this one rule applies it, the only use
   of !important. */
.dt-root button { --dt-fg: var(--dt-text); color: var(--dt-fg) !important; text-transform: none; letter-spacing: normal; box-shadow: none; }
/* Form controls look as the browser draws them, at their natural size */
/* (Named by type, to be more specific than a site's rules for each type) */
.dt-root input, .dt-root select, .dt-root textarea,
.dt-root input[type="checkbox"], .dt-root input[type="range"], .dt-root input[type="text"], .dt-root input[type="number"], .dt-root input[type="file"] {
    -webkit-appearance: auto; -moz-appearance: auto; appearance: auto;
    display: inline-block; float: none; position: static; width: auto; height: auto;
    opacity: 1; z-index: auto; line-height: normal; box-shadow: none; outline: revert;
}
/* (hidden still hides them: the display above would override it) */
.dt-root input[hidden], .dt-root select[hidden], .dt-root input[type="file"][hidden] { display: none; }
.dt-root input[type="checkbox"] { margin: 0 4px 0 0; vertical-align: -2px; }
.dt-root input[type="range"] { padding: 0; border: none; background: none; }
.dt-root input:focus, .dt-root select:focus { border-color: var(--dt-accent); box-shadow: none; }
.dt-root select { background-image: none; padding-right: 4px; text-overflow: clip; }
.dt-root label, .dt-root .dt-field label { display: inline; margin: 0; font-size: inherit; font-weight: inherit; color: inherit; letter-spacing: normal; text-transform: none; }
/* Text */
.dt-root h1, .dt-root h2, .dt-root h3, .dt-root h4, .dt-root p, .dt-root pre, .dt-root ol, .dt-root ul, .dt-root li {
    font-family: inherit; color: inherit; letter-spacing: normal; text-transform: none; line-height: inherit;
}
.dt-root pre { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.dt-root table { width: auto; margin: 0; }
.dt-root tr { border: none; background: none; }
.dt-root th, .dt-root td { color: inherit; font-size: inherit; }
/* Filling the browser window (the toolbar's full window button) */
.dt-root.dt-fullwindow {
    position: fixed;
    inset: 0;
    z-index: 100000;
    border: none;
}
.dt-root:fullscreen { height: 100%; border: none; }
.dt-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px;
    padding: 4px 6px;
    border-bottom: 1px solid var(--dt-border);
    background: #f4f6f9;
}
.dt-toolbar .dt-sep { width: 1px; align-self: stretch; margin: 2px 4px; background: var(--dt-border); }
.dt-toolbar .dt-spacer { flex: 1; }
.dt-root button.dt-btn {
    all: unset;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-width: 28px;
    height: 30px;
    padding: 0 4px;
    border-radius: 4px;
    --dt-fg: var(--dt-text);
    cursor: pointer;
    font: inherit;
    white-space: nowrap;
    /* "all: unset" would otherwise inherit pointer-events from the parent */
    pointer-events: auto;
}
.dt-root button.dt-btn[hidden] { display: none; }
.dt-root button.dt-btn:hover { background: #e2e7ee; }
.dt-root button.dt-btn:focus-visible { outline: 2px solid var(--dt-accent); }
.dt-root button.dt-btn.dt-active { background: #d3e1f7; --dt-fg: #1b4fa3; }
.dt-root button.dt-btn:disabled { opacity: 0.4; cursor: default; background: none; }
/* The drawing area: as tall as the page allows (see the plan: the settings
   go below it), filling the space when the application fills the window */
.dt-view {
    position: relative;
    flex: 1;
    min-height: 330px;
    height: 420px;
    overflow: hidden;
    background: linear-gradient(#f6f8fb, #e9edf2);
    touch-action: none;
}
.dt-root.dt-fullwindow .dt-view, .dt-root:fullscreen .dt-view { height: auto; }
.dt-message {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 20px;
    text-align: center;
    color: var(--dt-muted);
    pointer-events: none;
}
.dt-message .dt-big { font-size: 18px; color: var(--dt-text); }
`;
