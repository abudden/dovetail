// dt_icons.js
//
// Toolbar icons: 24 x 24 SVG drawings, stroked with the current text colour
// (so they follow the button's colour when it is active or disabled).
// These are the STEP Viewer's icons (same author), so the two tools look
// alike on the website.

const svg = (body) => ('<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" '
    + 'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>');

export const ICONS = {
    // A window with a smaller frame inside it
    fullWindow: svg('<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M7 9V8h3M17 9V8h-3M7 15v1h3M17 15v1h-3"/>'),
    // Corners pointing outwards, and inwards to exit
    fullScreen: svg('<path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5"/>'),
    exitFull: svg('<path d="M8 3v5H3M21 8h-5V3M16 21v-5h5M3 16h5v5"/>'),
};
