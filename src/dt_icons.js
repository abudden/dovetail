// dt_icons.js
//
// Toolbar icons: 24 x 24 SVG drawings, stroked with the current text colour
// (so they follow the button's colour when it is active or disabled).
// The window controls are the STEP Viewer's icons (same author), so the
// two tools look alike on the website; the rest are drawn to match.

const svg = (body) => ('<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" '
    + 'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>');

export const ICONS = {
    // A sheet of paper with a folded corner: a new design
    newDesign: svg('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>'),
    // An open folder: open a design file
    open: svg('<path d="M3 7V5h6l2 2h8v3"/><path d="M3 7v12h15l3-9H6l-3 9"/>'),
    // An arrow down into a tray: save (download) the design
    save: svg('<path d="M12 4v11M7 10l5 5 5-5"/><path d="M4 15v5h16v-5"/>'),
    // A sheet with an arrow leaving it: export (the marking-out list,
    // drawings and 3D model)
    export: svg('<path d="M13 4H5v16h14v-7"/><path d="M12 12l8-8M15 4h5v5"/>'),
    // Curved arrows: undo and redo
    undo: svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
    redo: svg('<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'),
    // A box in perspective: the whole box (rather than one corner)
    wholeBox: svg('<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>'),
    // Two blocks pulled apart: show the joint apart
    apart: svg('<rect x="2" y="7" width="5" height="10"/><rect x="17" y="7" width="5" height="10"/><path d="M11 12H8M9.5 10.5L8 12l1.5 1.5M13 12h3M14.5 10.5L16 12l-1.5 1.5"/>'),
    // A box drawn with its hidden edges dashed: see-through
    seeThrough: svg('<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M12 12v8M4 8l8 4 8-4"/><path d="M4 16l8-4M20 16l-8-4" stroke-dasharray="2 2"/>'),
    // The STEP viewer's projection icons (issue 53): a frustum narrowing
    // away (perspective) and a box with parallel edges (orthographic)
    perspective: svg('<path d="M3 6l7-3v18l-7-3z"/><path d="M10 3l11 4v10l-11 4"/>'),
    orthographic: svg('<rect x="3" y="5" width="12" height="12"/><path d="M3 5l6-3h12l-6 3M21 2v12l-6 3"/>'),
    // A cube seen from a corner, with an arrow round it: the standard view
    resetView: svg('<path d="M7 9l5-3 5 3v6l-5 3-5-3z"/><path d="M7 9l5 3 5-3M12 12v6"/><path d="M3 12a9 9 0 0 1 15-6.7M18 3v3h-3"/>'),
    // A frame round a square: zoom to fit
    fit: svg('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><rect x="8" y="8" width="8" height="8"/>'),
    // A dimension line with arrows and end bars
    dimensions: svg('<path d="M3 12h18M3 8v8M21 8v8M7 10l-4 2 4 2M17 10l4 2-4 2"/>'),
    // A window with a smaller frame inside it
    fullWindow: svg('<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M7 9V8h3M17 9V8h-3M7 15v1h3M17 15v1h-3"/>'),
    // Corners pointing outwards, and inwards to exit
    // A question mark in a circle
    help: svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7"/><path d="M12 17h.01"/>'),
    fullScreen: svg('<path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5"/>'),
    exitFull: svg('<path d="M8 3v5H3M21 8h-5V3M16 21v-5h5M3 16h5v5"/>'),
};
