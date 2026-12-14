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
    'strip.mitre': 'Mitred edge',
    'strip.depth': 'Depth',
    'strip.depthHint': 'How deep this pin goes, from the end line (houndstooth); blank for the full depth of the joint',
    'strip.depthFull': 'full',
    'strip.squareHint': 'Whether either side of this pin is square instead of sloping',
    'strip.square.none': 'Both sides sloping',
    'strip.square.top': 'Top side square',
    'strip.square.bottom': 'Bottom side square',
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
    'tab.edges': 'Edges',

    // The Edges tab
    'edges.top': 'Top edge',
    'edges.bottom': 'Bottom edge',
    'edges.treatment': 'Edge',
    'edges.treatmentHint': 'Plain; mitred (looks like a mitre from the edge, e.g. to hide a groove); or offset (one board wider than the other)',
    'edges.treatment.plain': 'Plain',
    'edges.treatment.mitre': 'Mitred',
    'edges.treatment.offset': 'Offset',
    'edges.mitreWidth': 'Mitre width',
    'edges.mitreWidthHint': 'How far the mitre goes in from the edge: for a groove, its distance from the edge plus its width',
    'edges.offsetBoard': 'Wider boards',
    'edges.offsetBoard.tail': 'Tail boards',
    'edges.offsetBoard.pin': 'Pin boards',
    'edges.offset': 'Wider by',
    'edges.offsetHint': 'How far the wider boards reach beyond the others',

    // A lid to be sawn off
    'lid.title': 'Lid',
    'lid.enabled': 'Saw off a lid',
    'lid.enabledHint': 'Make the box in one and saw the lid off: the saw cut goes through a pin, made wider to allow for it',
    'lid.kerf': 'Saw kerf',
    'lid.kerfHint': 'The width of the saw cut, with anything allowed for cleaning up',
    'lid.balance': 'Spacing',
    'lid.balanceHint': 'Space the pins and tails over the whole box (lid shut), or the lid and the body each on their own',
    'lid.balance.whole': 'Whole box',
    'lid.balance.parts': 'Lid and body',
    'lid.pin': 'Cut through pin',
    'lid.pinHint': 'Which pin the saw cut goes through, counting from the top edge (not the half pin at the edge)',
    'lid.height': 'Lid height',
    'lid.heightHint': 'From the top edge to the middle of the saw cut',
    'lid.tails': 'Tails in the lid',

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
    'joint.style': 'Style',
    'joint.styleHint': 'How much of the joint shows from outside',
    'joint.style.through': 'Through',
    'joint.style.lapped': 'Lapped (half-blind)',
    'joint.style.secretLap': 'Secret lapped (blind)',
    'joint.style.secretMitre': 'Secret mitre (full-blind)',
    'joint.lap': 'Lap',
    'joint.lapHint': 'The thickness left on the outside of the pin board (and, for secret joints, the tail board) to hide the joint',
    'joint.double': 'Double (inlay)',
    'joint.doubleHint': 'Line each socket in the pin board with a thin inlay of a contrasting wood, so each tail is outlined in it',
    'joint.inlay': 'Inlay',
    'joint.inlayHint': 'The inlay\'s thickness: the tails are this much slimmer on each side with a pin beside it, and this much shorter',
    'joint.angle': 'Angle',
    'box.corner': 'Corner',
    'box.cornerHint': 'The angle of the corner, seen from above: a square box, a box with more (or fewer) sides, or any angle',
    'box.corner.4': 'Square (4 sides)',
    'box.corner.6': 'Hexagonal (6 sides, 120°)',
    'box.corner.8': 'Octagonal (8 sides, 135°)',
    'box.corner.3': 'Triangular (3 sides, 60°)',
    'box.corner.5': 'Pentagonal (5 sides, 108°)',
    'box.corner.sides': 'Another number of sides',
    'box.corner.angle': 'Any angle',
    'box.sides': 'Sides',
    'box.angle': 'Corner angle',
    'box.splay': 'Splay',
    'box.splayHint': 'Boards that lean outwards, as in a hopper: their top and bottom edges are bevelled to be level',
    'box.splay.none': 'None (upright)',
    'box.splay.tail': 'Tail boards',
    'box.splay.pin': 'Pin boards',
    'box.splay.both': 'Both',
    'box.splayAngle': 'Lean',
    'box.splayAngleHint': 'How far the splayed boards lean outwards from upright',
    'box.whole.angle': 'A corner given as an angle isn\'t a box: only the corner can be shown',
    'box.whole.odd': 'A box with an odd number of sides would need boards with tails at one end and pins at the other: only the corner can be shown',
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
    'preset.lapped': 'Drawer front',
    'preset.lapped.hint': 'Lapped (half-blind) dovetails with fine pins: nothing shows on the front',
    'preset.secretMitre': 'Secret mitre',
    'preset.secretMitre.hint': 'Looks like a plain mitre from outside: the dovetails are hidden',
    'preset.mitredEdges': 'Mitred edge',
    'preset.mitredEdges.hint': 'Mitred at the bottom edge, e.g. to hide the groove for the bottom',
    'preset.offsetEdges': 'Offset edge',
    'preset.offsetEdges.hint': 'The tail boards wider at the top, so the end tails stand proud',
    'preset.lid': 'Lid saw gap',
    'preset.lid.hint': 'Make the box in one and saw the lid off: the cut pin is wider to allow for the saw',
    'preset.houndstooth': 'Houndstooth',
    'preset.houndstooth.hint': 'Very fine pins, every other one half as deep (each pin\'s depth can be changed in the layout strip)',
    'preset.double': 'Double',
    'preset.double.hint': 'Double (inlay) dovetails: each tail outlined in a thin inlay of a contrasting wood',
    'preset.progression': 'Graduated',
    'preset.progression.hint': 'Tails growing towards the centre',

    // The 2D view
    'view.description': 'The joint: the outside faces of the pin board and the tail board, opened out along the joint line, and the top edge of the corner',
    'view.pinBoard': 'Pin board (outside face)',
    'view.tailBoard': 'Tail board (outside face)',
    'view.topEdge': 'Top edge',

    // The 3D view
    'view3d.description': 'The boards in 3D',
    'view3d.loading': 'Loading the 3D view…',
    'view3d.failed': 'Sorry, the 3D view couldn\'t be loaded: {message}',

    // 3D mouse support (the button and messages go in the page, below the application)
    'spacemouse.enable': 'Enable 3D Mouse Support',
    'spacemouse.disable': 'Disable 3D Mouse Support',
    'spacemouse.warning': 'This lets you use a 3Dconnexion SpaceMouse (or other 3Dconnexion 3D mouse) in the 3D view.\n\n'
        + '• It needs 3Dconnexion\'s 3DxWare 10 driver to be installed and running, so only works on the '
        + 'operating systems 3Dconnexion supports (Windows and macOS).\n'
        + '• Dovetail Designer connects to the driver on your computer, so your browser may ask whether to allow '
        + 'this site to access apps and devices on your computer: please allow it.\n'
        + '• After allowing it, you may need to reload the page before the 3D mouse works.\n\n'
        + 'Enable 3D mouse support?',
    'spacemouse.connecting': 'Connecting to the 3Dconnexion driver…',
    'spacemouse.connected': '3D mouse connected.  Click in the 3D view to give it the focus.',
    'spacemouse.disconnected': '3D mouse disconnected ({reason}).',
    'spacemouse.noConnection': 'No connection to the 3Dconnexion driver: check that 3DxWare 10 is installed and running, and that your browser allowed the connection (reload the page after allowing it).',
    'spacemouse.failed': '3D mouse support couldn\'t be started: {message}',
    'spacemouse.downloadFailed': '3DconnexionJS couldn\'t be downloaded ({message})',
    'spacemouse.off': '3D mouse support will be off when the page is next loaded.',
    'spacemouse.unsupported': '3D mouse support needs Windows or macOS (with 3Dconnexion\'s 3DxWare 10 driver).',
    'spacemouse.category': 'View',
    'spacemouse.fit': 'Zoom to fit',
    'spacemouse.reset': 'Standard view',
    'spacemouse.apart': 'Show the joint apart or together',

    // Problems with a layout
    'layout.warning.chisel': 'The narrowest pin is {width} mm at its widest: narrower than your {chisel} mm chisel',
    'layout.warning.noCutPin': 'There isn\'t a pin there for the lid\'s saw cut',
    'layout.warning.kerf': 'The pin the lid is sawn through is {width} mm: narrower than the {kerf} mm saw cut',
    'layout.warning.noRoom': 'There isn\'t room for these pins: some tails come to nothing',
    'layout.warning.inlay': 'There isn\'t room for the {inlay} mm inlay: some tails come to nothing inside it',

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
    'toolbar.viewChoice': 'The view',
    'toolbar.view2d': '2D',
    'toolbar.view2dHint': 'The joint in 2D: the boards\' faces opened out, with dimensions',
    'toolbar.view3d': '3D',
    'toolbar.view3dHint': 'The boards in 3D',
    'toolbar.wholeBox': 'Show the whole box or one corner',
    'toolbar.apart': 'Show the joint apart',
    'toolbar.seeThrough': 'See through the boards (to see hidden dovetails)',
    'toolbar.resetView': 'Standard view (from outside the corner)',
    'toolbar.fit': 'Zoom to fit (F, or double-click the middle mouse button)',
    'toolbar.dimensions': 'Show the positions of the pins and tails, from the top edge',
    'toolbar.fullWindow': 'Fill the browser window (Esc to restore)',
    'toolbar.exitFullWindow': 'Restore the normal size (Esc)',
    'toolbar.fullScreen': 'Fill the screen',
    'toolbar.exitFullScreen': 'Exit full screen',
};
