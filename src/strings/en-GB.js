// strings/en-GB.js
//
// Every piece of text the application shows, in UK English.  This is the
// reference table: other languages (if any are added) are tables with the
// same keys, and any key missing from them falls back to this one.
//
// Keys are grouped by where the text is used ("app." for the application
// shell, "toolbar." for toolbar buttons and so on).  Text may contain
// {name} placeholders, filled in by t(key, { name: value }) (see
// dt_i18n.js).  tests/i18n.test.mjs checks that every key used in src/ is
// here and that every key here is used.

export default {
    // The application shell
    'app.placeholder.title': 'Dovetail Designer is being built',
    'app.placeholder.body': 'The layout tools will appear here soon.',
    'app.unsupported': 'Sorry, Dovetail Designer needs a more recent web browser ({missing}).  Please try a recent version of Firefox, Chrome, Edge or Safari.',
    'app.failed': 'Sorry, Dovetail Designer couldn\'t be started: {message}',

    // Problems with a layout
    'layout.warning.chisel': 'The narrowest pin is {width} mm at its widest: narrower than your {chisel} mm chisel',
    'layout.warning.noRoom': 'There isn\'t room for these pins: some tails come to nothing',

    // Reading design files
    'file.error.notDesign': 'This isn\'t a Dovetail Designer design file',
    'file.error.newer': 'This design was saved by a newer version of Dovetail Designer: please reload the page',

    // Toolbar buttons (used as their tooltips and accessible names)
    'toolbar.label': 'Dovetail Designer tools',
    'toolbar.fullWindow': 'Fill the browser window (Esc to restore)',
    'toolbar.exitFullWindow': 'Restore the normal size (Esc)',
    'toolbar.fullScreen': 'Fill the screen',
    'toolbar.exitFullScreen': 'Exit full screen',
};
