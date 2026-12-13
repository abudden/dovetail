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
    'app.unsupported': 'Sorry, Dovetail Designer needs a more recent web browser ({missing}).  Please try a recent version of Firefox, Chrome, Edge or Safari.',
    'app.failed': 'Sorry, Dovetail Designer couldn\'t be started: {message}',

    // Units, after numbers in the settings
    'unit.mm': 'mm',
    'unit.degrees': '°',
    'unit.percent': '%',
    'unit.none': '',
    'form.optional': 'optional',

    // Angles, as shown in the layout strip's summary
    'angle.ratio': '1:{ratio}',
    'angle.degrees': '{degrees}°',

    // The layout strip
    'strip.title': 'Layout',
    'strip.summary.one': '{tails} tail, {angle}',
    'strip.summary.other': '{tails} tails, {angle}',
    'strip.modes': 'How the pins and tails are spaced',
    'strip.description': 'The pins and tails across the width of the joint, with their widths on the end line',
    'strip.caption': 'Widths on the end line, top edge on the left.  Drag a handle to move it; tap a pin or tail to select it.',
    'strip.pin': 'Pin {n}',
    'strip.tail': 'Tail {n}',
    'strip.atEdge': '{name} (at the edge)',
    'strip.width': 'Width on the end line',
    'strip.lock': 'Lock',
    'strip.lockHint': 'Keep this width when other widths are changed',
    'strip.deselect': 'Done',

    // Layout modes (the chips in the layout strip)
    'mode.equal': 'Equal',
    'mode.equal.hint': 'All the tails the same width, and all the pins the same width',
    'mode.ends': 'Different ends',
    'mode.ends.hint': 'The edge pins (or edge tails) a different width from the rest',
    'mode.progression': 'Progression',
    'mode.progression.hint': 'The tails growing (or shrinking) towards the centre',
    'mode.custom': 'Custom',
    'mode.custom.hint': 'Every width set by hand (dragging a handle in the strip does this)',

    // The settings tabs
    'tab.boards': 'Boards',
    'tab.joint': 'Joint',
    'tab.layout': 'Layout',

    // The Boards tab
    'boards.name': 'Name',
    'boards.namePlaceholder': 'e.g. Tea caddy',
    'boards.nameHint': 'The design\'s name, used as the name of its file',
    'boards.width': 'Width of the boards',
    'boards.tailThickness': 'Tail board thickness',
    'boards.pinThickness': 'Pin board thickness',
    'boards.sameThickness': 'Both boards the same thickness',
    'boards.tailLength': 'Tail board length',
    'boards.pinLength': 'Pin board length',
    'boards.lengthHint': 'Only needed to show a whole box',

    // The Joint tab
    'joint.angle': 'Angle',
    'joint.angle.6': '1:6 (softwood)',
    'joint.angle.7': '1:7',
    'joint.angle.8': '1:8 (hardwood)',
    'joint.angle.ratio': 'Another ratio',
    'joint.angle.degrees': 'Degrees',
    'joint.ratio': 'Ratio 1:',
    'joint.degrees': 'Angle',

    // The Layout tab
    'layout.tails': 'Number of tails',
    'layout.edges': 'At the edges',
    'layout.edges.pins': 'Half pins',
    'layout.edges.tails': 'Tails',
    'layout.pinWidth': 'Pin width',
    'layout.pinWidthHint': 'The width of the inner pins at their narrow end (on the end line)',
    'layout.edgePinWidth': 'Edge pin width',
    'layout.edgeTailWidth': 'Edge tail width',
    'layout.progression': 'Progression',
    'layout.chisel': 'Narrowest chisel',
    'layout.fitChisel': 'Fit pins to chisel',
    'layout.fitChiselHint': 'Make the inner pins as narrow as the chisel allows: just as wide as the chisel at their widest',
    'layout.symmetric': 'Keep symmetrical',
    'layout.symmetricHint': 'Changing one pin or tail by hand changes its mirror image too',

    // Presets
    'preset.title': 'Start from a preset (keeps the boards)',
    'preset.standard': 'Standard',
    'preset.standard.hint': 'Evenly spaced tails with sturdy pins',
    'preset.fine': 'Fine pins',
    'preset.fine.hint': 'Pins as narrow as your chisel allows, with larger half pins at the edges',
    'preset.tailsAtEdges': 'Tails at edges',
    'preset.tailsAtEdges.hint': 'Tails at both edges instead of half pins',
    'preset.progression': 'Graduated',
    'preset.progression.hint': 'Tails growing towards the centre',

    // The 2D view
    'view.description': 'The joint: the outside faces of the pin board and the tail board, opened out along the joint line, and the top edge of the corner',
    'view.pinBoard': 'Pin board (outside face)',
    'view.tailBoard': 'Tail board (outside face)',
    'view.topEdge': 'Top edge',

    // Problems with a layout
    'layout.warning.chisel': 'The narrowest pin is {width} mm at its widest: narrower than your {chisel} mm chisel',
    'layout.warning.noRoom': 'There isn\'t room for these pins: some tails come to nothing',

    // Reading design files
    'file.error.notDesign': 'This isn\'t a Dovetail Designer design file',
    'file.error.read': 'Sorry, that file couldn\'t be read',
    'file.error.newer': 'This design was saved by a newer version of Dovetail Designer: please reload the page',

    // Toolbar buttons (used as their tooltips and accessible names)
    'toolbar.label': 'Dovetail Designer tools',
    'toolbar.new': 'New design (it can be undone)',
    'toolbar.open': 'Open a design file (Ctrl+O)',
    'toolbar.save': 'Save the design as a file (Ctrl+S)',
    'toolbar.undo': 'Undo (Ctrl+Z)',
    'toolbar.redo': 'Redo (Ctrl+Y)',
    'toolbar.fit': 'Zoom to fit (F, or double-click the middle mouse button)',
    'toolbar.dimensions': 'Show the positions of the pins and tails, from the top edge',
    'toolbar.fullWindow': 'Fill the browser window (Esc to restore)',
    'toolbar.exitFullWindow': 'Restore the normal size (Esc)',
    'toolbar.fullScreen': 'Fill the screen',
    'toolbar.exitFullScreen': 'Exit full screen',
};
