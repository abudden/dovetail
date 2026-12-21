# Design

How Dovetail Designer is built, and why.  Each significant choice has a
section: what was chosen, the alternatives, and what follows from it.  The
plan for the work still to do is in [plan.md](plan.md).

## Build and hosting

**Chosen:** the same arrangement as the STEP Viewer (`abudden/stepviewer`).
The source is plain ES modules in `src/`; `tools/build.py` bundles them with
esbuild into one minified script, `scripts/dovetail_browserified.min.js`,
which is the only script the page includes.  The site builder runs
`tools/build.py` through `page.nt`'s `ScriptProcessing`, and it rebuilds only
when something in `src/` (or the build script, or `tools/package.json`) has
changed.  `tools/serve.py` serves a test page during development, either
with the bundle (as on the site) or with the unbundled modules (`?dev`).

**Alternatives:** a framework's build system (Vite, webpack, etc.); no build
at all (loading the modules directly).  The site only publishes what is in
`scripts/` and includes every script there, so one bundled file is the
simplest fit; using the same tooling as the STEP Viewer means both projects
are maintained the same way and code can move between them.

**What follows:** the page must work from the one bundle, so anything else
the application loads (e.g. WebAssembly for the 3D solids, later) has to be
copied into `scripts/` by `tools/build.py` and found relative to the
bundle's URL.  Development needs Node.js only for esbuild and the browser
tests; Python 3 runs everything else.

## No server

The site is hosted statically, so everything runs in the browser: designs
are never uploaded, and saving is by downloading a file (and, later,
autosave in the browser's local storage).

## The design and the layout

**Chosen:** the design is one plain JSON object (`src/dt_model.js`; format
in [file-format.md](file-format.md)): what is saved, autosaved and kept
for undo.  Everything else (views, exports) is worked out from it, never
stored.  Every design passes through `normaliseDesign()`, which fills in
defaults and replaces invalid values, so the rest of the code can trust
it.

A layout is a list of the widths of the pins and tails along the **end
line** (where the end of the tail board meets the pin board), from the top
edge to the bottom edge.  Along that line the pins and tails exactly fill
the board's width, so a layout is just a list of numbers, and every
sloping side's position elsewhere follows from the joint's depth and slope
("taper" = depth × slope).

The layout modes (`src/dt_layout.js`) are generators of that list:
**equal** (equal tails, all pins `pinWidth`), **ends** (the edge pins or
edge tails `edgeWidth`), **progression** (each tail `progression` per cent
wider or narrower than the one outside it, symmetrically) and **custom**
(the list itself, edited by dragging a boundary or typing a width, with
locks, and kept symmetrical if wanted).  Switching to custom starts from
the current widths, so any generated layout can be fine-tuned.

**Defaults (issue 48):** a new design is cut at 1:8 (`DEFAULT_RATIO` in
`src/dt_model.js`), as are the presets.  The progression defaults to 50%
(`DEFAULT_PROGRESSION`): it is only used in progression mode, and at 0%
choosing Progression looked as if it had done nothing.  For the same
reason the Progression chip starts a progression of 0% (e.g. from a design
saved before this change) at 50%; a progression that has been set, even a
negative one, is kept.  The alternative was to keep the 0% default and have
only the chip change it; changing the default as well means that a new
design's progression field already says what Progression will do.

**Fitting the pins to a chisel:** the waste between the tails is chopped
out at the bottom of the joint, where each pin is widest (`pinWidth` + 2 ×
taper).  "Fit pins to chisel" sets the inner pins so that this is the
chisel's width (the pins may then come to a point on the end line), and a
warning is shown when any inner pin's widest part is narrower than the
chisel.

**Alternatives:** storing positions of boundaries (equivalent, but widths
are what woodworkers think in and what the strip shows); measuring at the
tail baseline (where the pins are widest; but there the pins and tails
don't fill the width exactly, as the edge elements only taper on one
side).

**What follows:** later features (houndstooth depths, square sides, locks)
are properties of the elements; marking-out positions on the other lines
(tail baseline, inside face) are the end-line positions moved by the
taper.

### Rounding to the rule's marks

**Chosen:** (issue 21) two buttons on the Layout tab, "Whole mm" and "Half
mm", move every boundary between the pins and tails to the nearest mark of
a rule (`roundLayout` in `src/dt_layout.js`).  The marks are measured from
the edge the marking out starts from ("Measure from", on the Layout tab
beside the buttons and in the export settings), so the marking-out list's
positions are all whole (or half) millimetres.  Where that edge is offset
(issue 58), they are measured from the tail board's own edge there, as the
tails are usually marked out with a rule and the pins from them; the pin
board's positions then differ by the offset, so they are on the marks too
only if the offset is.  This
really changes the design: the layout becomes a custom one with the new
widths, which is one step to undo.  The ends of the span (the board's
edges, or the ends of any mitres) stay where they are, as does everything
else about each pin and tail.  A lock doesn't stop a boundary moving,
because a locked width that isn't a whole number of marks couldn't be
kept.  Pointing at a button (or tabbing to it) previews the result in the
drawing and the layout strip, with a note of the largest move.  Clicking
applies it.  A button is disabled, with a tooltip saying why, when the
layout is already on its marks or when rounding would leave a pin or tail
with no width.

**Alternatives:** rounding only the numbers shown (the issue asks for the
real positions to change); a rounding setting that applied to every
generated layout (it would fight the generator's own spacing and the
symmetry, and hide a change the user hasn't seen); a separate preview step
with Apply and Cancel buttons (more clicks for a change that undo already
reverses).

**What follows:** after rounding, a layout that was symmetrical may not
be, if the board's width isn't a whole number of marks (the odd part goes
to the far edge).  Touch screens have no pointing, so there the button
applies at once (and undo puts it back).  The application's `preview(design,
note)` can show any other design in the drawing for a moment.

## The 2D view

**Chosen:** the drawing's geometry (`src/dt_drawing.js`, no browser
dependencies) is worked out in millimetres: the "unfolded corner" (both
outside faces opened out along the joint line, the tail board below and
the pin board above, sharing the width across the page, the top edge on
the left) and, either side of it, the edges of the corner seen end on:
the top edge on the left and the bottom edge (seen from below, so a mirror
image) on the right, each next to its end of the faces, as in third-angle
projection (issue 17: a mitred bottom edge used to sit beside the top
edge's view, which didn't show it).  In each, the tail board (at the outer
corner) is next to the faces and the pin board runs away from them (issue
42: they were the other way round, the pin board running towards the
faces, which made each view the mirror image of what third-angle
projection gives).  The
view (`src/dt_view2d.js`) keeps a centre and a scale, and redraws the
whole SVG in screen pixels whenever either changes; text and lines then
stay the same size at any zoom.  The view refits itself when the design or
the window's size changes, until the user pans or zooms.

**Alternatives:** an SVG drawn once in millimetres and scaled with its
`viewBox` (text and line widths would grow and shrink with the zoom, and
need correcting); a canvas (no easy hit-testing of shapes for selecting
pins and tails).

**What follows:** the same geometry is used by the SVG and DXF exports;
shapes carry their board, surface (face or end grain) and layout element,
so they can be coloured, labelled and selected.

### The positions' numbers on the drawing

**Chosen:** each board's dimension numbers are packed into rows as the
export packs them (`ordinateRows`): taken from left to right, each goes on
the first row, nearest the line, where it clears the numbers already
there.  The rows use each number's estimated width in pixels at the
current zoom, so zooming in brings them back onto one row.  There are as
many rows as it takes.  The fit allows for two rows, and each further
row widens the margin and moves the board's label out by a row (the
fit's scale is worked out again for those margins).

**Alternatives:** the earlier rule, which alternated between two rows
when a number was within a fixed distance of the one before (with
closely spaced marks, such as narrow pins on a wide board, the third
number landed on top of the first and the text was unreadable); shrinking
the text (unreadable sooner); leaders out to the side (not how the export
draws them).

**What follows:** a wide board with many narrow pins can need several
rows at the fitted scale, which shrinks the drawing a little to make
room.

### The boards' thicknesses on the drawing

**Chosen:** (issue 16) each edge view dimensions both boards' thicknesses,
each across the board's far end: the tail board's below the view (issue
62 moved it from the outer corner, above the view, so that both are at
the boards' square-cut ends), with the view's label below it; the pin
board's on the side away from the faces (the left of the top edge, the
right of the bottom edge; issue 42 moved it from the outer corner, which
is now next to the faces, where it crowded the gap), clear of the
labels, the faces and the gap between.
The drawing gives each as two points, an outward direction and the value
(`thicknesses`); the view stands it off by a fixed number of pixels and
draws arrowheads (outside the extension lines when the dimension is too
short for them inside).  Clicking one (its number has a hover highlight and
a tooltip) opens the Boards tab with that thickness focused and selected,
ready to type over, which shows that the thickness can be changed.  They
are shown and hidden with the other dimensions.  (Issue 62) Each board's
far end in the edge view is cut square to its faces, so the dimension is
square to them and measures the board's true thickness, in an angled
box as in a square one (see "Angled boxes": the edge views are a section
square to the corner).  Each board is drawn as one outline: the lines
across a board where the pieces of the view met (its length and its
part of the corner), which looked like edges but weren't, are gone.

**Alternatives:** dimensioning the end grain on the faces (through
dovetails only, and crowded by the pins and tails); a label such as
"12 mm" beside each board (not obviously a measurement); making the
dimension's number editable in place (a text box on the drawing, which
would need its own handling of typing, units and undo, all of which the
Boards tab already has).

**What follows:** (issue 62) the exported drawings (SVG and DXF) show
the thicknesses too, as the 2D view does (in the SVG, as aligned Nodus
dimensions attached to the edge views' outlines); they used to be left
out, as the drawings are for marking out the positions along the end
line, but the edge views are the only record of the corner's shape.  The
edge views keep a margin round them for the dimensions when the view is
fitted.

## The controls and changes to the design

**Chosen:** (option B of the plan) the view on top, then the layout strip,
the settings tabs and the presets; when the application fills a window at
least 960 pixels wide they move to a column on the right, so the drawing
keeps the height.  The design is plain data and is never changed in place:
every change goes through the application's `change(mutate, key)`, which
copies it, applies the change, normalises the result (so every control's
limits are in one place, `normaliseDesign`), records it for undo, and shows
it everywhere (view, strip, tabs, presets, warnings).  The controls hold no
state of their own; they are re-synchronised from the design after every
change.  Continuous edits (a drag, a slider, typing) share a key, so they
are one undo step until the drag ends or the box loses the focus.

Changing a setting the layout generators use (number of tails, pin width,
what is at the edges) while the layout is custom goes back to the last
generated mode, as otherwise the change would seem to do nothing.  Dragging
a boundary or typing an element's width makes the layout custom.

Each setting's label runs to its box with a dotted leader (issue 36,
option D of four mocked up: the others put the box just after its label,
lined the boxes up close to the labels, or put the label above the box),
so the gap a wide column leaves between them doesn't hide which box is
whose.  Tick boxes and rows of buttons have none.  The Boards tab is shown
when the page loads and after New, as its sizes come first; Reset to
defaults stays on the tab it's used from.  The tabs are in the order the
design is made in: Boards, Joint, Edges, Layout, Export (issue 65 put
Edges before Layout, as an edge's treatment, such as a mitre or an
offset, changes what the layout has to fit).

Selection (a pin or tail, by index) belongs to the application, not the
design: it is shared by the view (tap a shape) and the strip, and cleared
if the element no longer exists.

**Alternatives:** a framework (React etc.; needs a heavier build and isn't
needed for a few hundred controls); two-way bound controls (harder to keep
consistent with undo and normalisation).

**What follows:** later tabs (Edges, Decoration, Export) are panels of the
same controls; new design fields need a default and limits in
`normaliseDesign` and nothing else to work with undo, files and autosave.

### The toolbar and the export window

**Chosen:** (issue 26) the toolbar runs New and Export (the most used),
then Undo and Redo, the 2D and 3D views and their options, and last, Open
and Download.  Those two are the least used, because the browser remembers
the design.  Then comes the gap before the help and the window controls.
The Export button (or the E key) opens a window over the whole
application, with the export settings, the downloads and the marking-out
list as it stands, so exporting is one click from wherever the user is.
The Export tab has the same contents (it was removed when the window was
added, then brought back, as some people look for a tab): `buildExport()`
builds them twice, the window's fields with an id suffix (`-window`) so
that every label still belongs to its own box, and both copies are kept in
step with the design like every other control.  The window shades the application behind it and
takes its clicks, and it closes with its × button, Esc or a click on the
shading.  Its settings change the design like any other control (and can
be undone).

**Start-up tip (issue 49):** as the application is embedded in a page,
it starts small.  So on every start-up a tip below the full-window button,
with a small triangle pointing up at it, says "Press this button to make the designer
bigger" for five seconds (`showTip()` in `src/dt_app.js`, after the STEP
viewer's).  It isn't shown if the application already fills the window or
the screen, and pressing any toolbar button hides it.  It lets clicks
through, so it never gets in the way.  The alternatives were showing it on
the first visit only (like the welcome card; but the button is easily
forgotten) or the bottom-of-view toast used for messages (it couldn't point
at the button).

**Long-press tips (issue 52):** a touch screen can't hover, so the
buttons' tooltips are never seen there.  Holding a finger on a toolbar
button for half a second shows its tooltip in the same tip as the start-up
one, for four seconds, and the press does nothing else
(`src/dt_longpress.js`).  Fingers and pens only (a mouse has the tooltips);
a finger that moves more than 10 px is a scroll, not a press.  The browser's
own long-press menu is suppressed on the buttons, and the click some
browsers send when the finger is lifted is swallowed before anything sees
it.  The module is the same in the STEP Viewer (its issue 42), each tool
passing in its own way of showing a tip: the two are separate repositories,
each bundling its own sources, so the module is copied rather than shared
(sharing it would mean a package or a submodule for one small file).  The alternatives were a
visible label under each button on narrow screens (more room than the
toolbar has) or a help overlay naming every button (one more thing to
open).

**Alternatives:** the window alone (tried first: the tab was missed); a menu dropping down from the button, with one
item per file (no room for the settings or the list); the browser's own
`<dialog>` element (simpler focus handling, but harder to keep within the
application when it fills the screen, and open to the page's own styles).

**What follows:** a new export or export setting goes in `buildExport()`,
and so appears in both places.

### Reset to defaults

**Chosen:** (issue 29) a "Reset to defaults" button at the right-hand end
of the settings' tab row (on its own line below the tabs on a narrow
screen), so it is there whichever tab is open.  It puts every setting back
to its default but keeps the design's name, which is what makes it
different from the toolbar's New (a new design).  It is one step to undo,
and a message over the drawing says so, instead of asking first.

**Alternatives:** relying on New alone (the reset wasn't obvious); a
button on each tab resetting only that tab's settings (more buttons, and
settings on different tabs depend on each other); asking for confirmation
(undo already covers a mistaken click).

**What follows:** new settings are reset with the rest, from
`defaultDesign()`.

## Files, autosave and presets

**Chosen:** designs are saved by downloading a `.dovetail.json` file named
after the design, and opened with a file chooser (`docs/file-format.md`).
The current design is also saved in the browser's local storage
(`dovetail.design`) half a second after each change, and restored when the
page is opened; if it can't be read (e.g. it was saved by a newer version)
a new design is started.  New can be undone, so it doesn't ask.  Presets
change the joint and the layout but keep the boards; their thumbnails are
drawn from the same geometry as the 2D view, for the current boards.  Each
thumbnail is the design its preset would make, always with a square,
upright corner (an angled or splayed corner's faces, in their true shapes,
don't fit the thumbnail's frame), and is redrawn whenever that design
changes, not only the boards (issue 46).

**Alternatives:** the File System Access API (not in all browsers); keeping
several designs in the browser (possible later: the plan's priority was
files first).

**What follows:** shareable links can encode the same JSON later.

## The 3D view and the solids

**Chosen:** (option A of the plan) each board is a solid made with
manifold-3d (`src/dt_solids.js`): a block with the other board's pins or
tails, as convex prisms (hulls), subtracted from it.  The corner is at the
origin; the width of the joint is along z (top edge at the top), the pin
board along x and the tail board along y, so the pins and tails are prisms
along x, the direction in which the tail board slides off (used to show
the joint apart).  A whole box mirrors each board about its middle and
turns the boards about the box's centre (see "Angled boxes").  The whole box is shown when both boards'
lengths are given, and one corner otherwise, until the toolbar's button
chooses.  The 3D view
(`src/dt_view3d.js`) draws each triangle flat, coloured as the 2D view
(end grain darker, found from the grain direction of each board), with the
edges outlined.  Its camera model, fitting, animation and controls
(`src/dt_controls3d.js`) and the SpaceMouse support come from the STEP
Viewer, so the two tools behave alike.

**Projection (issue 53):** a toolbar button, shown in 3D only, switches
between perspective and orthographic projection, with the STEP Viewer's
icons: the button shows the current projection and its tooltip says what
a click does.  Every visit starts in perspective, as the issue asked: the
choice isn't saved (the STEP Viewer saves it, and switches to orthographic
by itself for views of a face; neither is wanted here, where the view
starts from outside the corner).  The alternative of a pressed/unpressed
"orthographic" button was rejected so that the two tools match.

### The 3D mouse in the 2D view

**Chosen:** (issue 18) the 3D mouse works in both views.  3DconnexionJS
talks to one navigation model, which passes each of the library's calls
about the view on to the view that's shown (`src/dt_spacemouse.js`):
`Navigation3D` (the 3D view's camera, as in the STEP Viewer) or
`Navigation2D`.  The 2D view is presented to the library as an
orthographic camera looking straight at the drawing (turned the right way
up: the drawing's y runs down the page, the library's up) that can't
turn: moving the camera across the drawing pans the view, and the
library's view extents (how much of the drawing fills the view) set its
scale, so pushing and pulling the cap zooms.  The library watches the
focus of the application's root element (which holds both views and takes
the focus when either is used) rather than the 3D view's canvas, and is
told the application is in use whenever the focus is anywhere inside it
(a tab or button just clicked, say).  The 3D mouse's Fit and Reset buttons
fit the 2D view; Apart does nothing there.

**Alternatives:** a second connection to the driver for the 2D view
(the driver gives one application one 3D mouse); reading the raw
movements and panning and zooming the 2D view directly (the library only
offers navigation through the camera calls).

**What follows:** a third view would add a third class with the same
methods; the 2D view gained `panTo` and `zoomTo`, and remembers where the
pointer is.

The 3D view is created only when it's first shown, and manifold-3d's
WebAssembly (600 kB) is loaded then; three.js is in the bundle (the bundle
can't be split).  The solids are rebuilt at most once a frame while the
design changes.  Third-party code is kept in `src/vendor/`, unchanged; the
build copies `manifold.wasm` next to the bundle and makes `import.meta.url`
the bundle's URL so that manifold-3d finds it.

**Alternatives:** building the meshes directly (no booleans): simple for
through dovetails, but secret mitres, houndstooth and the like would each
need their own mesh code; Open CASCADE (the STEP Viewer's kernel, 15 MB):
true B-rep and STEP export, but a very large download (still possible
later, as the plan says).

**What follows:** later joint styles cut their shapes out of the blocks in
the same way; the STEP export (m9) writes these solids, merging coplanar
triangles back into faces.

## Joint styles

**Chosen:** `src/dt_joint.js` says, for each style, which board owns which
part of the corner (the "joint block", the two thicknesses by the width):

* through: the tails and pins run right through;
* lapped (half-blind): the pin board keeps a lap on its outside face; the
  tail board stops at the lap, so the end line (where the layout is
  measured) is the lap's inside face and the tails are as long as the pin
  board's thickness less the lap;
* secret lapped (blind): as lapped, and the tail board keeps a lap of the
  same thickness on its outside face, behind the pin board's lap; only the
  end grain of the pin board's lap shows, as a thin line on the tail
  board's face;
* secret mitre (full-blind): both laps, meeting in a mitre from the
  outside corner to the inside corner, and the edge pins (or tails) are
  mitred right through over their width on the end line, so the joint
  looks like a plain mitre from outside and from the edges.

One lap thickness is used for both boards.  The 2D view draws the end
grain that shows on each outside face, and the edge views the joint
block's cross-section at the top and bottom edges.  Where a face hides the
joint (issue 20), the pins or tails behind its lap are outlined in dashed
lines, as hidden lines are on an engineering drawing: the tails on the pin
board's face (lapped, secret lapped and secret mitre), each as wide as it
is on the end line, its widest; and the pins on the tail board's face
(secret lapped and secret mitre), the shape they show in the other styles.
A secret mitre's edge pins (or tails) are mitred right through, so nothing
is hidden there.  The outlines are lines of the drawing (style `hidden`),
so the exported drawings have them too (short dashes; in the DXF, on layer
`HIDDEN` with a `HIDDEN` line type).  Before issue 20 the secret joints
showed nothing on either face, and their construction could only be seen
in 3D.  The alternatives were to show them only for the secret mitre, the
issue's example (but a lapped joint hides its tails just as well), or
only on the screen (but a hidden outline helps when marking out too).  The solids cut the tail board's part of
the joint block (`tailPart` in `src/dt_solids.js`) out of the pin board,
and the rest of the block out of the tail board, so the boards fill the
block exactly, whatever the style (tested by volume).  In 3D the secret
joints are shown see-through by default (a toolbar button switches).

**Alternatives:** separate laps for the two boards in secret joints (a
second number few would change: can be added as an optional field);
mitring the laps at 45° whatever the thicknesses (the same when they're
equal, which is usual; with different thicknesses the corner-to-corner
mitre is what is seen on the edges).

**What follows:** mitred and offset edges (m5-edges) change the edge
elements' strips of the joint block in the same way.

## The boards' width

**Chosen:** (issue 69) the boards' width (`boards.width`) is the width of
the stock the boards are made from, measured across the board, parallel
to its faces.  Everything worked out along the corner (the layout, the
drawing, the solids) uses the joint's width along the corner,
`jointWidth()` in `src/dt_joint.js`, which follows from it:

* **Square-edged, upright boards:** the joint is the stock's width, and so
  is the box's height.
* **An offset edge:** the wider board is the stock's width; the joint, and
  the other board, are narrower by the offset.
* **Splayed boards:** each board's top and bottom edges are bevelled level,
  within the stock: its faces are narrower than the stock by the bevel
  (thickness x tan splay: the stock's width runs from the long point of
  one face to the long point of the other), and the box's height is the
  face's width x cos splay.  The corner leans more than either board, so
  the joint along it is longer than the box is high.  A 65 mm board 20 mm
  thick leaning 15° has faces 59.6 mm wide and makes a box 57.6 mm high.

Each board along the corner (length L, its own overhangs included) needs
stock L x Z.z / cos(splay) + thickness x tan(splay), Z.z being the
corner's rise per unit of its length (`stockForLength()`).  The joint is
made as wide as fits on the stock for both boards: the board that needs
most uses all of it, and when the two differ (different thicknesses or
splays, or offsets on different boards) the other needs a little less,
which the Boards tab says below the width ("The pin board needs only
57.3 mm"), with the joint's width along the corner when it isn't the
stock's.

**The box's height** (`boxHeight()`, square to the box's top and bottom,
from the highest board's top edge to the lowest board's bottom edge) is
shown with the splay settings on the Joint tab when the boards are
splayed.  It isn't stored: typing a height sets the boards' width to the
stock that gives it (`stockForHeight()`), as its tooltip says.

**Alternatives:** the joint's width along the corner (as before: simple
to lay out, but not the width of any board a woodworker has: an offset
made the wider board wider than the stock, and a splayed box's boards
were wider than the number given); storing the box's height as well as
the width (two settings that must agree); one board's stock (the tail
board's, say) whatever the other needs.

**What follows:** a design's boards keep their stock width when the
edges or the splay change, so the joint (and a custom layout, which is
fitted to it) changes instead.  Files from before this change were not
converted (none had been published).

## Edges and lids

**Chosen:** each edge of the joint (top, bottom) is plain, mitred or
offset (`design.edges`):

* **mitred:** the corner is mitred right through over a given width from
  the edge (the width to cover, e.g., a groove's distance from the edge
  plus its width); the pins and tails are laid out between the mitres
  (`layoutSpan()` in `src/dt_layout.js`), and positions are still
  measured from the top edge.  From the faces it looks like the boards
  run to the corner; from the edge, a mitre.
* **offset:** the tail boards (or the pin boards) are wider than the
  others at that edge, and run right to the corner, so the end tail or pin
  projects into free space (as on some tea caddies).  The board width in
  the design is the width of the stock, which the wider board uses all of:
  the joint (and the other board) is narrower by the offset (issue 69; it
  used to be the joint's width, so that an offset made the wider board
  wider than the stock: see "The boards' width").

**Measuring from an offset edge (issue 58):** positions are worked out
from the joint's top edge, but each board is marked out from its own edge.
At an offset edge the wider board's edge is beyond the joint's, so its
positions are larger by the offset (`measureFrom()` in `src/dt_joint.js`).
The edge measured from (`export.from`) is chosen on the Layout tab as well
as in the export settings, and the 2D view's dimensions follow it (before
issue 58 they were always from the joint's top edge, which is the pin
board's edge when the tail board is wider there).  If the edge measured
from is offset, the drawing has two sets of dimensions: the tail board's
below it, from its own edge, with a mark where the joint (and the other
board's edge) starts, and the pin board's above it, from its own edge.
Otherwise one set, below the tail board, does for both.  The exported
drawing does the same, and the marking-out list gives the positions along
the end line once for each board; on the wider board, the pin or tail at
that edge that is part of it runs on to its edge.  Rounding is from the
tail board's edge (see "Rounding to the rule's marks").  The alternatives
were one set from the joint's edge with a note of the offset (the issue:
not helpful for marking out the wider board), or only the wider board's
set (the other board would need the offset taking off every position).
With edge dimensions, two sets double the rows of the exported drawing, so
on a paper size it may need a smaller scale.

A lid (`design.lid`) is sawn off through a pin, made wider by the kerf (and
any allowance for cleaning up), so that each half of it is like the other
pins once sawn.  Balanced over the whole box, the layout is worked out for
the width less the kerf and the kerf is added to the chosen pin; balanced
in parts, the lid and the body are each laid out on their own (with half
pins at their edges), and the half pins either side of the cut, with the
kerf, make the cut pin.  The saw cut is drawn in the 2D view and the strip,
and taken out of the solids, so the 3D view shows the lid sawn off.

With tails at the edges (issue 19), the cut goes through a tail instead,
so that the lid and the body each end as the box does at its edges
(`cutKind()` in `dt_layout.js`).  Balanced over the whole box, `lid.pin`
then counts the inner tails; balanced in parts, the lid and the body are
each laid out with tails at their edges, the cut tail being made of the
lid's last tail, the kerf and the body's first (so the box has
`lid.tails` tails in the lid, the cut tail, and the rest in the body).
The two halves of the cut tail can differ (a lid with one tail besides the
cut one shares its width between the two), so in parts the cut is placed
at the lid's height rather than in the middle of its element.  Before
this, balancing in parts forced half pins at the edges.

**Alternatives:** an edge both mitred and offset (rare; would complicate
the corner); a lid in a custom layout chosen by tapping a pin (the pin
number does the same job, and works in every mode).

**What follows:** each edge has its own view in 2D, showing its mitre or
offset; the marking-out list (m8) gives the cut's position.

## Houndstooth

**Chosen:** (pins only, as agreed) any pin of a custom layout can have its
own depth (from the end line; shorter than the joint) and either side
square instead of sloping (`pinOutline()` in `src/dt_layout.js`).  Below a
short pin the two tails either side of it join, so the tail board's
socket for it is short: the classic houndstooth.  Selecting a pin in the
layout strip shows its depth (blank for the full depth) and square side;
with "Keep symmetrical" its mirror image gets the same depth and the
opposite side square.  The strip draws a short pin's missing depth in the
tail board's colour.  The Houndstooth preset makes very fine pins (the
short ones just as wide as the chisel at their widest) with every other
pin half as deep, symmetrically.  It always lays out an even number of
tails, at least four (issue 57), so that there is an odd number of inner
pins, alternating full and short with a full one at each end: with three
tails (e.g. on a 60 mm board) neither inner pin was short, and with an odd
number above that the two middle pins were both short.  The solids now make the tails as the
joint block less the pins (rather than as prisms of their own), which
handles short and square pins without special cases.

**Alternatives:** a houndstooth "pattern" setting in the generated modes
(long/short alternation only; the per-pin depths cover it and more, and
the preset sets it up); tails with their own depth (not wanted).

**What follows:** the marking-out list (m8) gives each short pin's depth.

## Double (inlay) dovetails

**Chosen:** (following the agreed mock-up; to be confirmed by the owner)
a thin inlay of a contrasting wood lines each socket in the pin board:
both sloping sides and the shoulder.  So on the pin board's outside face
each tail is outlined on three sides, and on the tail board's outside face
each pin has a strip along its sloping sides (not along the board's
edges).  The pins and the layout are unchanged: the tails are slimmer by
the inlay on each side with a pin beside it, and shorter by it at the
shoulder.  The inlay's thickness (`double.inlay`) is measured along the
end line on the sides (so across a sloping side it is a little thinner, by
the cosine of the angle: under 1% at 1:7) and along the tail board at the
shoulder, and is at most a quarter of the tail board's thickness.  In the
solids, the inlay is the part of the tails within that distance of a pin's
side (the pin prisms widened) or of the shoulder; it is a third part
(`board: 'inlay'`, one per corner), which comes half way out when the joint
is shown apart.  In a lapped (half-blind) joint the inlay also goes round
the end of each tail, against the pin board's lap (issue 43): a strip as
thick as the inlay across the tail board at the end line, so on the tail
board's outside face the inlay runs across the joint's end as well as
round the pins, and in the edge views it shows at an edge tail's end.  The
secret styles (secret lapped and secret mitre) hide the joint, so a
decorative inlay there would never be seen: the option is disabled for
them (`doubleAllowed()` in `src/dt_model.js`), and `normaliseDesign()`
turns it off, keeping the inlay's thickness for when the style changes
back.  With the inlay on, the pin board is drawn in a paler
wood close to the tail board's and the inlay in a very dark one, so that
the inlay is what stands out (`woodColours()` in `src/dt_view2d.js`); the
layout strip keeps its usual colours, as it has to tell pins from tails.
A warning says when the inlay leaves nothing of a tail.  The controls (a
"Double (inlay)" check box and the inlay's thickness) are on the Joint tab
rather than the Decoration tab of the plan: houndstooth is set in the
layout strip, which would have left that tab with only these two.  There
is a Double preset.

**Alternatives:** the inlay on the tails' cheeks only (no shoulder: the
end of each tail then shows its own end grain right to the pin board's
inside face); the inlay taken from the pins rather than the tails (the
pins would be laid out narrower than they look); a "dovetail within a
dovetail", with a second, smaller tail of the contrasting wood inside each
tail (harder to cut, and a different look).

The alternatives for the lapped end were to leave the tails' ends bare
(their end grain then meets the lap with no inlay, which looks unfinished
on the tail board's face) or to line the lap rather than take the inlay
from the tails (the lap would then be thinner than it is set to be).  For
the secret styles the option could have stayed on for a hidden inlay; the
owner judged that nobody would want one.

**What follows:** the marking-out list says that the widths are of the
sockets (the tails are cut slimmer by the inlay, and for a lapped joint
shorter by it at the end too), and
the STEP export (m9) exports the inlay as its own solid.

## Angled boxes

**Chosen:** the corner's angle in plan (by the number of sides of a
regular box, or any angle from 40° to 160°) and splay (the tail boards,
the pin boards or both leaning outwards, as in a hopper, with level top
and bottom edges) are on the Joint tab, in a third column.  Everything is
still worked out for a square corner, and `src/dt_corner.js` maps it onto
the real one: the joint is always the space between the two boards'
faces and the box's top and bottom, a parallelepiped, so it is the image
of the square joint under a linear map.  The map is scaled so that every
thickness, lap and depth stays true (measured square to the boards'
faces) and so that the width is measured along the corner (the end
line), as it would be marked out: the layout and its strip are
unchanged.  The 2D view shows each face in its true shape, unfolded
about the corner (so the faces are stretched or sheared, and the corner
stays straight across the drawing), and the edge views show a section of
the corner square to the corner line (issue 62).  Both boards' faces
contain the corner line, so in that section both are seen edge on: each
board at its true thickness and the angle between them the corner's true
angle, which is what is needed to set out and check the corner.  For
upright boards the section is the plan (the top edge seen from above).

*Alternatives:* (as before issue 62) the top and bottom edges in plan,
seen from above.  For splayed boards the plan shows the top edges'
bevels, which are wider than the boards are thick (12 / cos 30° = 13.9 mm
for a 12 mm board leaning 30°), so a board looked thicker than set, and
its thickness dimension, labelled 12, spanned 13.9 mm; the plan's angle
between the boards isn't the corner's true angle either.  A section
square to one board shows that board's thickness but not the other's.

So the tails slide along the pin board, as at a square corner: the pins
are cut as usual on the bevelled end of the pin board, and the tails'
sides are at an angle to the tail board's face (square to it only at a
square corner).  A whole box can be shown (and exported) for a square box
and for boxes with an even number of sides, alternating tail and pin
boards: each board is cut square to its length at its middle and
mirrored there, and the others are copies turned about the box's centre.
Shown apart, every board moves out from the centre, the pin boards more
slowly than the tail boards, which keeps each joint sliding along its pin
board: that is how such a box goes together (all at once).

**Alternatives:**

* Tails cut square to the tail board's face (the tail board going on
  square to itself).  At an obtuse corner the pins' ends would then have
  to be cut back on the outside (they could no longer run through the pin
  board's full thickness there), and at an acute one there would be gaps
  inside.  The linear map handles neither, and the joint looks less like
  an ordinary dovetail.
* Boxes with an odd number of sides need each board to have tails at one
  end and pins at the other.  The corner can be designed, but the whole
  box isn't shown, and the toolbar's button says why.
* A corner given as an angle that isn't from a regular box: only the
  corner is shown.
* The splay given per board (different angles for the tail and pin
  boards): one angle is simpler and covers the usual hopper.  The model
  could take two angles later.

**What follows:** the marking-out list (m8) gives positions along the end
line, which are true distances.  It should also give the angles to set
(the bevel on each board's ends and edges, and the angle of the tails'
sides to the tail board's face).  The SVG and DXF export the faces as
drawn (true shapes).  The STEP export writes the mapped solids.

## Exports (marking-out list, SVG, PDF and DXF)

The Export tab and the export window (`dt_export_window.js`), their
contents built by `dt_panels.js`, show the marking-out list as it stands,
with buttons to copy it and to download it, the SVG, the PDF (issue 74) and the DXF.  Its
settings (`export` in the design: the edge measured from, whether to give
the baseline positions, how to dimension the drawings) are part of the
design, so they are saved, undone and remembered like any other setting.

**The marking-out list** (`dt_export_text.js`) is plain text, made through
the string tables.  It gives the gauge lines (each board's baseline from
its end, measured on its face, so the depths of angled boxes are true
distances), then every pin and tail along the end line in the order met
from the chosen edge, with a line of the marks to make; optionally the
same along the tail board's baseline (where the pins are widest); then
notes (short pins, square sides, mitred and offset edges, the lid's cut,
the inlay, and for angled boxes the bevels and the tails' slant), any
warnings, and a reminder to check before cutting.  One list does for both
boards: the positions along the end line are the same on each, except
where the edge measured from is offset (issue 58), when they are given for
each board from its own edge.

*Alternatives:* a table per board (the same numbers twice); a printable
page (the SVG serves for that).

**The drawing sheet** (`dt_export_sheet.js`) is shared by the SVG and the
DXF: the 2D view's faces and edge views, full size (or, for the SVG on a
paper size, to scale: see below), moved onto a sheet with
margins (on whole millimetres, with the sheet's size rounded up to 5 mm), a
title and a description of the joint, the labels, and the dimensions.  The
dimensions measure the end line (where the faces fold): from the chosen
edge to every mark in a single row (`edge`), or along a chain with the
overall width beneath (`chain`).

From the edge, the dimensions are exported in ISO 129's style for
ordinate dimensions, as Nodus Draw draws new ordinate sets: one line along
the board, 6 mm from the drawing, from the edge measured from (the datum,
marked by a small circle, its own "0" not shown) out to the furthest mark;
an extension line from each mark to it (from 1 mm off the mark to 1.5 mm
past the line); an arrowhead at each mark on the line, pointing away from
the datum; and each mark's distance from the edge centred on the mark
beyond the line.  Values too close to the one before go on a second row
(taken from left to right, each value in the first row where it clears the
last value in that row: the two sides of a pin usually alternate).  When
the reference edge is offset (issue 58), the pin board's are the same
above it.  The SVG and the DXF draw them alike (`dimensionParts`).  In the
SVG, each board's are one Nodus ordinate dimension (`measure` "ordinate",
`arrow` "triangle", `hideZero`: the datum, its edge, and each mark a
position, attached to the outlines' corners as a chain's ends are; an inch
design's values as its own `texts`), its group holding them drawn as plain
lines and text too, for other programs.  Nodus draws them again from that
description, the values staggered as it staggers them.  (Until Nodus had
ordinate dimensions they were plain lines and text only, grouped per mark;
until Nodus drew ordinate sets in ISO 129's style, with bars at the line's
ends and the datum shown as "0".)

The 2D view draws them in the same style, in pixels: the line from the
edge measured from (`datum` in the drawing's dimension sets, circled, 3 px)
to the board's other edge, an arrowhead (6 px) at each mark and at that
other edge (where the line ends), pointing away from the datum, and the
numbers as before.  It has no extension lines (the marks are on the line),
so each arrowhead has a bar across its tip (`->|`, owner: a plain arrowhead
doesn't show exactly where a mark is without one), as Nodus's "Triangle
->|" line end; the exports, which have extension lines, have plain
arrowheads.  Until then it had bars at both edges and a tick across the
line at each mark.

*Alternatives:* a linear dimension from the edge to each mark, stacked
nearest first (as before: a row per mark, nine rows for a 300 mm board
with nine tails, so that a wide board went to 1:20 on A4 and an offset
edge's two stacks to 1:50; now 1:2); the same dimensions all on one line
with each value beside its mark (Nodus dimensions still, but the values
cross the other marks' extension lines, so most needed a second or
third row anyway, and they didn't look like the 2D view).

A dimension too short for its text between its arrowheads (the text's
width estimated, with Nodus's 1 mm margin either side and 2.5 mm arrows)
is drawn as Nodus draws one with its text outside: `text ->|---|<--`, the
text beyond one end and centred on the line, the line between the ends
barred at each, and an arrowhead pointing in at each end from outside.
The SVG gives Nodus the same place (`textAt`, from the line's middle), so
Nodus draws it so too when it draws the dimensions again.  The text goes
before the left end for a dimension at the drawing's left edge, clear of
everything, and after the right end otherwise.  In a chain, the short
dimensions (the pins, usually) get a row of their own nearer the drawing,
so that their text doesn't sit on their neighbours' lines; the rest go in
the row below, and the overall width below that.

*Alternatives:* arrowheads outside with the text still between the ends
(as before: the text then crowds the extension lines); the text above the
line with a leader (not how Nodus draws it); one row in a chain (the text
of each short dimension lands on the next one's line).

**The SVG** (`dt_export_svg.js`) is a Nodus drawing (`urn:nodus-draw:1`):
a page group, Inkscape layers for the outlines, the text and the
dimensions, and `generated: true` metadata.  Each dimension is a
`nodus:dimension` group whose ends are attached (`nodus:anchors`) to
corners of the outlines, so it follows them when they are edited in Nodus;
as Nodus does itself, the group also holds the dimension drawn with
ordinary SVG, so other programs show it.  An anchor is added to the first
outline with a corner at the point measured (the tail board's shapes
first).  An anchor is a fraction of the outline's box, which Nodus turns
back into a point (and moves the dimension's end to) when it opens the
file, so it is written to 9 decimal places, of the box and the point as
they are written (to 3): to 3 places, a fraction of a 135 mm wide outline
could be 0.07 mm out, and an edge at 120 was measured as 119.9.

**The DXF** (`dt_export_dxf.js`) is release 12 (`AC1009`), the version
that most programs read: the shapes are closed `POLYLINE`s (`LWPOLYLINE`
came later, in release 14), the fold, saw and hidden lines `LINE`s, the
text `TEXT`, and the dimensions plain lines, `SOLID` arrowheads and text,
on layers `OUTLINES`, `FOLD`, `SAW`, `HIDDEN`, `TEXT` and `DIMENSIONS`.
The third-angle projection symbol (issue 28; drawn to ISO 5456-2's
proportions: the end view's circles on the left of the cone's side view,
whose small end faces them) is in the bottom right corner of the sheet,
below the dimensions, captioned.  In the DXF it is on `TEXT` with the other
notes (two `CIRCLE`s, a `POLYLINE` and the centre `LINE`s).  The 2D view
itself doesn't show it: it is for the printed drawing.  The page is also
made wide enough for the title and its description, which ran off narrow
pages before.  Units are
millimetres (`$MEASUREMENT` 1), y upwards.  Text that isn't ASCII is
written as `\U+XXXX`.  The files have been checked by reading them with
ezdxf (not part of the tests, which check the structure).

*Alternatives:* DXF `DIMENSION` entities (each needs an anonymous block
drawn by the writer, and programs differ in how they redraw them); a newer
DXF version (more to write, and nothing needed from it).

**What follows:** the STEP export (m9) adds buttons to this tab.

### The SVG's page size and scale (issue 37)

**Chosen:** the SVG's page is a setting (`export.page`, with
`export.orientation`): *Fit drawing* (a page sized to the drawing at full
size, as before), the ISO A sizes A0 to A6, then US Letter; A4 landscape
by default, so that the file prints as it is.  On a paper size the drawing
is made at the first of the scales 1:1, 1:2, 1:5, 1:10, 1:20, 1:50 and so on
to 1:1000 at which it fits (never enlarged): when the page size or
orientation is changed, the scale follows.  Only the geometry is made
smaller: the text, the gaps between rows of dimensions and the projection
symbol stay their size on the page, and the dimensions give the real
sizes.  As Nodus Draw does it, the page group then has `nodus:scale`
(drawing millimetres per page millimetre: `5` for 1:5), so that Nodus shows
the dimensions (which it redraws from the page millimetres) and any lengths
measured at their real sizes; and as Nodus's own guide asks, the page says
its scale: "Scale 1:5" at the top right and "scale 1:5" (or "full size") at
the end of the description.  The Export settings say the scale the SVG
will be drawn at, and warn when the paper is too small even at the
smallest scale (A6 for most joints: the text and dimensions take most of
it), when the drawing is made at the scale beyond which making it smaller
gains little.

On paper the margin is 10 mm (15 mm on a fitted page) and the room above
the drawing a little less, the description is wrapped and the title made
smaller to fit the page's width, and the projection symbol goes in the
page's bottom right corner when it is clear of the drawing there (beside
the dimensions or below them), otherwise below the dimensions as on a
fitted page.  With these the default joint (120 mm boards) fits A4
landscape at full size.  The drawing stays at the top left, under the
title.

The DXF is always at full size on a fitted page: CAD programs draw in real
sizes and have their own paper layouts.

*Alternatives:* any scale that fits exactly (1:2.37: unusual, and harder to
measure from); scaling the text with the drawing (unreadable at 1:5);
offering the scale as a setting of its own (the issue asked for it to
follow the page; issue 75 then added one, below); centring the drawing on the page (it then often meets
the projection symbol in the corner).

**What follows:** A4 landscape has room for little more than the default
joint at full size: with dimensions from the edge, boards wider than
143 mm, or thicker than 12 mm (the drawing's height is about seven times
the thickness, and the title and the stack of dimensions take about
120 mm), are drawn at 1:2.  A3 (or *Fit drawing*) gives full size for most
joints; the Export settings say which scale each page gives.

### The drawing's scale as a setting (issue 75)

**Chosen:** the scale is a setting (`export.scale`) below the page size,
for when a small joint would be clearer larger.  *Full size or smaller*
(the default) is the behaviour above.  *Largest that fits* tries ISO
5455's enlarging scales first (10:1, 5:1, 2:1) and then the reducing ones,
and takes the first at which the drawing fits.  A scale chosen from the
list (10:1 to 1:20, ISO 5455's) or typed in as a ratio (*Other*, which
shows a box: page:drawing, such as 3:1 or 1:2.5, from 50:1 to 1:1000; the
owner's choice, over the list alone) is used whether it fits or not, and
the Export settings warn when it doesn't.  Text in the box that isn't a
ratio (as while typing "3:" on the way to "3:1") changes nothing and marks
the box; leaving it shows the ratio in use.  The ratio typed is kept
(`export.customScale`) when another scale is chosen.  On a page sized to the drawing,
*Full size or smaller* and *Largest that fits* are both full size (there's
no page to fill), and a chosen scale is that scale, the page sized to the
drawing at it.  An enlarged page is written for Nodus as a reduced one is
(`nodus:scale` `0.5` for 2:1), and says its scale in the same places.
The DXF stays at full size whatever the setting.

*Alternatives:* the list of ISO scales alone (as first proposed: an
unusual scale such as 3:1 is harder to measure from, but the owner wanted
any scale available); a box alone (the usual scales then need typing
too); enlarging by default when it fits (a joint printed larger
than life can't be held against the wood, which is what full size is for).

**What follows:** the default joint at *Largest that fits* is still 1:1 on
A4 and A3 (its height, with the title and dimensions, is what limits it);
a 40 mm joint in 6 mm boards is 2:1 on A4.  A list of the scales offered
lives in `EXPORT_SCALES` (`dt_model.js`), which the panel's choices match;
a typed ratio is read by `scaleRatio` there.  A ratio that isn't a whole
number to one is written as its equivalent (3:2 as "1.5:1") in the
page's scale note and title.

### PDF export (issue 74)

**Chosen:** a PDF of the same sheet as the SVG (`src/dt_export_pdf.js`):
the page size, orientation and scale chosen in the Export settings, and
the same outlines, colours, lines, text and dimensions, drawn as vector
graphics on one page.  The file is written directly, with no library: a
few objects (catalogue, page, one content stream, two fonts, information)
and a cross-reference table of their byte offsets.  It's plain ASCII and
uncompressed, so that a string's characters are its bytes (the offsets
are then simple to work out, and the Blob downloads it as it is).  The
content stream begins with a transformation from millimetres (y down, as
the sheet is) to points (y up), so the drawing is written in the sheet's
own coordinates; each piece of text sets a text matrix that turns it the
right way up again.

The text is in Helvetica and Helvetica-Bold, two of PDF's standard
fonts, which every reader has, so nothing is embedded.  PDF text always
starts at its point, so text centred on a point or ending at one (as the
SVG's `text-anchor` does) is moved by its width, worked out from the
fonts' published character widths (`pdfTextWidth`).  The text is written
in WinAnsiEncoding (Latin-1 and a few more): accented letters in a name
are kept, with their letter's width, and any character outside it is
written as "?".  The document's title (in its information) keeps the
whole name.

*Alternatives:* making the PDF in the browser from the SVG (printing
the SVG to PDF needs the user's print dialogue, and drawing it with a PDF
library means a library of a few hundred kilobytes for one download);
embedding a font such as the SVG's Noto Sans (exact text, but a larger
file and a font file to ship); compressing the stream (smaller, but the
drawings are small already, and it needs a compression library or the
browser's asynchronous one).

**What follows:** the PDF prints at the size of its page: printed at
"actual size" (not "fit to page"), a full-size drawing measures true.
Text is Helvetica rather than the SVG's Noto Sans, so a long line can be
a little wider or narrower than the sheet's estimate; the sheet's widths
are generous, so nothing overlaps.  The DXF is unchanged.

## STEP export

The export window's STEP buttons write the corner, or the whole box (when the
box's shape allows one, as for the 3D view), as an AP214 STEP file
(`dt_export_step.js`).  manifold-3d is loaded for it if the 3D view hasn't
been shown.

**The file** is an assembly named after the design, with one part per
board ("Tail board", "Pin board 2", "Inlay 3"…), each placed where it is
(no moves).  Each part is one `MANIFOLD_SOLID_BREP` per piece (a board
with a lid sawn off it is two pieces; the inlay of a corner is one per
socket), made of flat faces (`ADVANCED_FACE` on a `PLANE`, bounded by
`EDGE_LOOP`s of `LINE` edges, each edge shared by its two faces).  Each
part is coloured as in the 3D view, with its end-grain faces in the
darker shade (a `STYLED_ITEM` for the solid, and one for each end-grain
face).  Millimetres, with an accuracy of 1e-6 mm.

**The faces** (`dt_brep.js`) come from the solids' triangles: triangles
joined edge to edge in one plane (within 1e-3 mm, their normals agreeing)
become a face, grown from the largest triangle left.  Its boundary edges
(those not shared with another of its triangles) are joined into loops,
turning as far left as possible where two parts of the face touch at a
point; anticlockwise loops (seen from outside) are outer loops and
clockwise ones holes, each hole going with the smallest outer loop that
contains it.  Vertices that only two faces share are part-way along a
straight edge, and are dropped.  manifold-3d's vertices are 32-bit floats,
so each face's plane is fitted to all its triangles, and each corner is
moved to where its faces' planes meet (by least squares): the faces are
then flat, and meet, to about 1e-13 mm.

*Alternatives:* writing the triangles as faces (a valid file, but every
face is split into triangles in the CAD program, and its edges can't be
picked as one); building the faces from the design directly (the
geometry of every joint style, edge and box shape again, where the solids
already have it); an OpenCASCADE module (as in the STEP Viewer: 15 MB,
for writing a few hundred lines of text).

**What follows:** the tests read the files back with the STEP Viewer's
OpenCASCADE module when that repository is checked out beside this one
(checking the parts, names, colours and volumes); otherwise those tests
are skipped.

## Help

**Chosen** (from mock-ups of three options; the owner chose the panel with
the welcome card): a ? button on the toolbar (and the ? key) opens a
help panel over the right of the drawing, with a row of topics (getting
started, layouts, joints and boxes, the 3D view, exports, keys) and the
text of the chosen one (`dt_help.js`).  Esc or its close button shuts it;
it opens again at the topic last read.  On the first visit, a welcome
card over the drawing lists the four steps of making a design, with
buttons to read the help or to start; once dismissed (either way) it is
not shown again (`welcomed` in the browser's storage).  The settings keep
their notes (tooltips).  All the text is in the string tables, as
headings, paragraphs and a table of keys (no markup in the strings).

*Alternatives:* help written on the page below the application (simplest,
but out of reach when the application fills the window or the screen, and
not translated through the string tables); a note at the top of each tab
and a guided tour (the most guidance, but clutter for anyone using the
tool a second time).

**What follows:** new features add a paragraph to the matching topic;
`docs/keyboard.md` stays the full reference for the keys, and the Keys
topic its summary.

## Units (issue 38)

**Chosen:** a design is always in millimetres: the layout, the drawings,
the files' geometry and every length saved.  `boards.units` (`mm` or `in`,
the Units choice at the end of the Boards tab) only says how lengths are
shown and typed, and `dt_units.js` does every conversion.  Millimetres are
the default, and New and Reset to defaults go back to them (AGENTS.md:
metric and international standards are always the default).

- **Inches** are shown as fractions where they are exact to 1/64" (as on a
  rule: `4 15/16`), otherwise as decimals (three places).
- **Typing:** every length box is a text box (a number box takes neither
  a fraction nor a unit), which takes a decimal or a fraction (`1.5`,
  `1 1/2`, `1-1/2`, `3/4`) in the box's units, or a length with its own
  unit, whatever the box's: `1 1/4"` (or `in`, `inches`) in a millimetre
  box is 31.75 mm, and `6mm` or `6 mm` (or `cm`) in an inch box shows as
  0.236".  The value is kept to 1e-9 mm, without the conversion's rounding
  error.  Up and Down step the length to the next whole millimetre (or
  1/16"), in place of a number box's spinner.
- **Changing the units** (`setUnits`) of a design still at the defaults
  gives it the other units' defaults: 5" boards, 1/2" thick, 5/32" pins
  and a 1/8" chisel (the pins and the chisel each if still at their
  defaults), and back again.  Sizes
  already changed are kept and shown in the new units.
- **The chisel** has its own units (`layout.chiselUnits`): a small mm / in
  switch in place of the unit beside its box.  They follow the design's
  when those change, but a metric chisel can be used on an inch design.
  The chisel warning gives both widths in the chisel's units.
- **Rounding** to the rule's marks offers 1/16" and 1/32" in inches (whole
  and half millimetres in millimetres).
- **What is shown in the units:** the boxes (Boards, Joint, Edges, Layout
  and the layout strip's editor), the 2D view's dimensions and the strip's
  widths, warnings, the rounding notes, the marking-out list, and the
  exported drawings' description and dimensions.
- **Decimal places in millimetres:** lengths worked out (a pin's width, a
  dimension) are shown to one place, so that 6.1 isn't shown as 6.10.  A
  length the user typed (the narrowest chisel, the inlay, the lid's saw
  kerf) is shown in a warning as its box shows it, with as many places as
  it has, up to the box's (three for the chisel, two for the others), and
  at least one: so a 1/4" chisel typed in a millimetre box is 6.35 mm, not
  6.4 mm (issue 66).  *Alternative:* always two or three places (6.10 mm
  for a pin worked out to 6.1, which reads as more precise than it is).
- **The exported drawings' geometry stays in millimetres**: the SVG because
  Nodus Draw works in millimetres (an inch design's dimensions are given
  Nodus's own `text`, the size in inches, which Nodus shows in place of
  its measurement in mm); the DXF says it is metric (`$MEASUREMENT`), and
  only its text is in inches.  The STEP file is millimetres, as before.
  Angles, ratios and percentages don't change.

*Alternatives:* storing the design in its own units (every limit, default
and calculation twice, and rounding errors on each change); decimal inches
only (not how a rule is marked); number boxes in millimetres (a spinner,
but no units typed: the owner wanted `1 1/4"` to work in a metric box); converting the drawings'
geometry to inches (Nodus can't, and CAD programs handle a metric DXF);
one units setting for the chisel too (the owner chose its own switch).

**What follows:** a new length field is a length unless it gives its own
`unitKey` (`numberField`), and any new text with a length must go through
`lengthText` or `lengthNumber`, never `formatNumber` directly.  Strings
with lengths take the unit with the value (`{width}`, not `{width} mm`).

## Internationalisation

**Chosen:** every piece of text the application shows is a key in a table
of strings (`src/strings/en-GB.js`), looked up with `t(key, params)`
(`src/dt_i18n.js`), with `{name}` placeholders for values.  UK English is
the reference table; a translation is another table with the same keys,
and any key it lacks falls back to UK English.  Numbers are formatted with
`Intl.NumberFormat` for the current locale (`formatNumber`).  A unit test
checks that every key the code uses exists, and that every key in the
table is used.

**Alternatives:** a library (i18next and the like): more than is needed for
one language with a possible few more later; the browser's own `Intl`
APIs are used where they help (numbers).

**What follows:** no text is written into the code; new text means a new
key.  Keys are written as quoted literals (`'toolbar.fullScreen'`), never
built up from pieces, so that the test can find them.  The prose on the page
itself (`dovetail.html`: the summary, the 3D mouse notes, the licence
notice, the loading and no-JavaScript messages) is page content, like the
rest of the website's pages, rather than application text.

## Styles

**Chosen:** the CSS is in the code (`src/dt_styles.js`, added to the page
when the application starts), scoped to `.dt-root`, with buttons reset, as
in the STEP Viewer.  The page needs no stylesheet.

**Defence against the site's styles** (issue 15): resetting the buttons
wasn't enough.  The site the application is published on styles every
`button`'s text colour with `!important` (which hid the text of selected
buttons, blue on blue), takes away the native look of every `input` and
`select` (leaving the sliders as bare dots), hides checkboxes (for its own
drawn ones) and makes labels bold blocks.  `dt_styles.js` now restores all
of these within `.dt-root`, with rules more specific than a site's element
rules (form controls are named by type for this).  For the text colour of
buttons, the one property that needs `!important` to win, every button
rule sets a custom property, `--dt-fg`, and a single rule applies it with
`!important`; custom properties are the application's alone.  A browser
test adds a stylesheet of the same kinds of rules and checks that the
application keeps its look.

*Alternatives:* putting the application in a shadow root, which a page's
styles can't reach (complete isolation, but the pointer, keyboard, focus
and full-screen handling and the tests all assume the ordinary document,
and the 3D mouse library looks up its elements there); `!important` on
every rule (harder to follow, and still beaten by a site's more specific
`!important` rules).

**What follows:** new buttons set `--dt-fg`, never `color`; new kinds of
element that a site might style (e.g. `textarea`, `fieldset`) join the
reset in `dt_styles.js`.

## Opening designs in Nodus Draw

**What was chosen:** Nodus Draw opens design files (`.dovetail.json`, and
any `.json` whose `format` is `"dovetail-designer"`) by running this
application's own code: it depends on this repository as an npm package,
pinned to a commit, and calls only `src/dt_nodus.js` (the package's one
entry point, `dovetail-designer/nodus`):

* `isDesignFile(text)`: whether the text is a design file (only `format`
  is looked at, so that a newer version's file is recognised, then
  refused);
* `designToNodusSvg(text)`: `parseDesign()` then `nodusSvg()`, so a design
  opens in Nodus exactly as its Nodus SVG export would (the same checks,
  defaults and migrations as File > Open here, and the same drawing);
* `DesignFileError` (its `key`: `file.error.notDesign` or
  `file.error.newer`), `DESIGN_FORMAT` and `DESIGN_VERSION`.

The rest of `src/` can change freely as long as these keep their shape: a
new file version, or a better drawing, reaches Nodus when it updates the
commit it is pinned to.  `tests/nodus.test.mjs` checks that a design file
is drawn exactly as the export draws the design.

The licence is unchanged (GPL-3.0-only, `package.json`'s `license`): the
owner wrote both applications and uses this code in Nodus as its author.

**Alternatives:** Nodus reading the JSON itself (a second implementation of
the layout and the drawing, which would drift from this one); a copy of
these modules in Nodus updated by a script (every update a copy and a
commit there, and no version seen by its build); Nodus importing the
modules by their paths in `src/` (any reorganisation here would break it).

**What follows:** the top-level `package.json` is only for Nodus: the
build and the tests use `tools/package.json`.  Its `"type": "module"`
says what the `src/` modules already are.  `dt_nodus.js` keeps no browser
dependencies, nor do the modules it imports (they run in Nodus's command
line and tests under Node.js); changing what it exports is a change for
Nodus too.

## Testing

Unit tests (`node --test`) for everything without browser dependencies,
and browser tests in headless Chromium through `playwright-core`, run on
both the bundle and the unbundled modules.  `tools/run_tests.sh` runs them
all.  There is no continuous integration (GitHub Actions is deliberately not
used): the tests are run by hand before each pull request.

The STEP tests (`tests/step.test.mjs`) also read the exported files with
the STEP Viewer's OpenCASCADE module if the STEP Viewer is checked out
beside this repository (`../stepviewer`, or the directory named by the
`STEPVIEWER` environment variable); without it those tests are skipped.
The module isn't copied here: it is large, and it is the STEP Viewer's.
