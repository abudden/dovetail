# Implementation plan (proposal for review)

This started as a proposal; the owner's answers are recorded in section 0.
Remaining questions are collected at the end.  As milestones are built, the
architecture parts move into `docs/design.md` and this file tracks progress.

## 0. Decisions so far

| Topic | Decision |
|-------|----------|
| UI layout | Option B: view on top, layout strip, tabs, presets (section 3) |
| 3D solids and STEP | Option A (manifold-3d + own STEP writer); can move to Open CASCADE later if A falls short (section 2.3) |
| Bevelled boxes | Splayed (hopper) sides, one or both boards leaning; **and** corners other than 90° in plan (e.g. hexagonal boxes) |
| SVG export | Nodus SVG (`abudden/nodus`, `userguide/file-format.md`), with `nodus:dimension` objects for the dimensions, also drawn as ordinary SVG so other programs show them (as Nodus itself does) |
| Offset edges | One pair of boards (tails or pins) wider than the other, so the end tail or pin projects into free space (as the tea caddies) |
| Lid saw gap | Added, and flexible: the user chooses which gap the cut falls in, the kerf allowance, and whether the layout is balanced over the whole box (lid shut) or the lid and body are each balanced on their own |
| Houndstooth | Pins only, and flexible: each pin has its own depth (from long/short alternation to any pattern); pins are symmetrical by default (either side can be made square if wanted); pins can be very fine (almost a point at the tail board's end); works with through and lapped joints |
| Mitred edges | Look like a mitre from the edge, dovetails from the face; mitre width is specified (to allow for groove offset and width) |
| Marking out | Positions along the end of each board; along the tail baseline optional |
| Repository and licence notice | Public once ready for publication; the notice wording in section 6 is agreed, with the source link added when the repository is public |
| Saving | Downloadable design files first; autosave in the browser next; shareable links possibly later |


## 1. Summary

Dovetail Designer is a static, browser-only page on cgtk.co.uk.  The user
describes two boards meeting at a corner, picks a joint style and a layout,
sees the result immediately in 2D (default) and 3D, and exports marking-out
dimensions, SVG, DXF or STEP.  All dimensions are in millimetres.

The approach is the same as the STEP Viewer's: plain ES modules in `src/`,
bundled by esbuild into `scripts/` by `tools/build.py` (run by the site
builder through `page.nt`'s `ScriptProcessing`), with Node.js unit tests and
Playwright browser tests.  Much of the 3D viewer (three.js scene, SolidWorks
style mouse/touch controls, SpaceMouse, full window/screen, storage helpers)
can be lifted from `abudden/stepviewer`.

## 2. Architecture

### 2.1 Build and repository layout (copied from the STEP Viewer)

| Path | Purpose |
|------|---------|
| `dovetail.html` | Page content: brief summary, the app container, 3D mouse note, licence notice |
| `page.nt` | Site metadata; `ScriptProcessing` enabled to run `tools/build.py` |
| `src/dovetail.js` | Entry point (browser checks, then starts the app) |
| `src/dt_*.js` | Application modules (see below) |
| `src/three.module.js`, `src/three.core.js` | three.js (MIT), as in the STEP Viewer |
| `src/strings/en-GB.js` | All UI text (see 2.4) |
| `tools/build.py` | Builds `scripts/dovetail_browserified.min.js` with esbuild (rebuilds only when `src/` changes) |
| `tools/serve.py` | Local development server (`/` bundled, `/?dev` unbundled modules) |
| `tools/run_tests.sh` | `node --test` unit tests, then Playwright browser tests |
| `tests/` | Unit tests (geometry, layout, exporters) and browser tests (screenshots in `build/test-output/`) |
| `docs/` | `requirements.md`, `design.md`, `file-format.md`, `keyboard.md`, mock-ups |

Unlike the STEP Viewer there is no web worker or 15 MB CAD kernel: the
geometry is simple enough to compute on the main thread in a few
milliseconds, which is what makes sliders feel instant.

### 2.2 Modules

Pure modules (no browser dependencies, fully unit-tested):

* `dt_model.js` – the design document: a plain, versioned JSON object
  (boards, joint style, angle, layout, edges, decoration, view settings),
  with defaults, validation and migration between versions.
* `dt_layout.js` – the layout engine.  Generators (equal; equal with
  different ends; progression; fit-to-chisel) turn the parameters into an
  explicit list of boundaries across the width.  "Custom" layouts are
  just that list with per-element overrides, so every design – generated or
  hand-dragged – is stored and drawn the same way.
* `dt_joint.js` – turns the model and layout into geometry: 2D profiles of
  each face (polygons, in board coordinates) and the 3D board solids, for
  each joint style (through, lapped, secret lap, secret mitre), edge
  treatment (half pins/tails, mitred, offset) and decoration (double,
  houndstooth).
* `dt_angles.js` – angle conversions (1:n ⇄ degrees) and, later, the
  compound-angle maths for bevelled boxes.
* `dt_export_text.js`, `dt_export_svg.js`, `dt_export_dxf.js`,
  `dt_export_step.js` – exporters.
* `dt_i18n.js` – the `t(key, params)` translation function.

Browser modules:

* `dt_app.js` – toolbar, panels, tabs, undo/redo, persistence.
* `dt_view2d.js` – SVG rendering of the 2D view; pan/zoom (middle-drag,
  wheel, touch, SpaceMouse); hit-testing for selecting tails/pins.
* `dt_strip.js` – the layout strip (section 3.3).
* `dt_view3d.js` – three.js scene, adapted from `sv_viewer.js`.
* `dt_controls.js`, `dt_spacemouse.js`, `dt_storage.js` – adapted from
  `sv_controls.js`, `sv_spacemouse.js`, `sv_storage.js` (2D view gets the
  pan/zoom subset of the same controls).

### 2.3 3D solids and STEP export (decided: option A)

All dovetail geometry is made of flat faces, even for bevelled boxes.  The
3D view needs triangle meshes; STEP export needs a proper boundary
representation (B-rep).  Options:

| Option | How | For | Against |
|--------|-----|-----|---------|
| **A. Boolean library + own STEP writer (chosen)** | Each board = block minus socket prisms using [manifold-3d](https://github.com/elalish/manifold) (Apache 2.0, WebAssembly, ~1 MB, robust booleans).  The STEP writer merges coplanar triangles back into planar faces and writes an AP214 `MANIFOLD_SOLID_BREP` with `PLANE` surfaces. | Small download; one code path for the 3D view and STEP; booleans make secret mitre, houndstooth etc. straightforward. | A STEP writer (~400 lines) to write and test; output tested by loading in the STEP Viewer's OCCT build. |
| B. Reuse the STEP Viewer's Open CASCADE build | Extend its C++ wrapper with prism/boolean functions, rebuild with Docker. | Exact, proven STEP output. | 15 MB download (lazy-loaded); a Docker rebuild of the kernel; a web worker. |
| C. Hand-built polyhedra | Generate every face directly for each style. | No dependencies. | Every combination of style × edge × decoration needs its own topology code: fragile. |

The 2D view does not depend on this choice: its profiles come from
`dt_joint.js` directly.

### 2.4 Internationalisation

Every UI string is a key in `src/strings/en-GB.js`, looked up through
`t('layout.tailCount')`.  Numbers are formatted with `Intl.NumberFormat`.
The prose in `dovetail.html` is page content (managed by the site builder,
like the STEP Viewer's) rather than UI text.  A unit test checks every key
used in `src/` exists in the string table.

### 2.5 Persistence and sharing

In order of priority:

1. Save/Open a design file (`.dovetail.json`, format documented in
   `docs/file-format.md`, versioned so old files keep opening).
2. Autosave of the current design in the browser's local storage.
3. Possibly later: "Copy link", the design encoded in the URL hash
   (compact JSON, compressed, base64url) so it can be shared with no server.

Undo/redo covers every change.

### 2.6 Testing

* Unit tests: layout generators (widths sum to the board width, symmetry,
  narrowest gap ≥ chisel when fitted, progressions), angle conversions,
  geometry (solids are closed and the two boards don't overlap – checked
  by boolean intersection volume ≈ 0), exporters (golden files; DXF and
  STEP parsed back).
* Browser tests (Playwright, as the STEP Viewer): page loads, controls
  change the drawing, screenshots of each style, touch gestures, export
  downloads.
* No continuous integration: GitHub Actions is not used (the owner's
  Actions allowance is limited), so `tools/run_tests.sh` is run by hand
  before every pull request.

## 3. User interface

The challenge is the requirement list: dozens of options, but most users
want "4 tails, 1:7, through" and a slider.  The plan is **progressive
disclosure**: sensible defaults and presets first, the common controls
always visible, rarer options in tabs, and direct manipulation of the
layout for full flexibility.

### 3.1 The 2D view: an "unfolded corner"

Both outside faces are drawn sharing the width axis, as if the corner were
opened like a book along the joint line (dashed):

* below the line, the **tail board** face – tails flaring to the end, with
  the pins' end grain between them;
* above it, the **pin board** face – showing the tails' end grain (through
  dovetails) or plain (lapped).

Everything lines up vertically, so the relationship between tails and pins
is obvious.  Beside it, an **edge view** shows the top edge of the corner
(the two board thicknesses as an "L"): this is where mitred edges, laps,
secret joints, offset edges and splayed boards show, which the faces alone
cannot.  The boards are different woods (pale tail board, dark pin
board; contrasting third colour for double dovetails), end grain is
hatched.  Optional dimension line from the chosen edge (toggle on the
toolbar).  Clicking a tail or pin selects it (shown in the strip too).
Further views (end views, inside faces, the bottom edge) can be added as
toggles.

### 3.2 Layout options

**Option A – settings sidebar** (`docs/mockups/option-a-sidebar.png`):
accordion of sections (Boards, Joint, Layout, Edges, Decoration, Export) on
the left, view on the right.  Familiar, everything in one place; but on the
site's ~870 px column the view becomes narrow, and on a phone the sidebar
has to move below the view anyway.

![Option A](mockups/option-a-sidebar.png)

**Option B – view on top, layout strip, tabs below (chosen)**
(`docs/mockups/option-b-strip.png`): the full-width view; beneath it the
*layout strip*; then tabs of settings; then a row of presets.  The page is
taller (the requirements anticipate this) but the drawing gets the full
width, and the same arrangement works unchanged on a phone
(`docs/mockups/option-b-phone.png`).  In full-window/full-screen mode the
tabs move to a sidebar, since there is then room for both.

![Option B](mockups/option-b-strip.png)

![Option B on a phone](mockups/option-b-phone.png)

### 3.3 The layout strip

A one-dimensional bar representing the width of the board: pins (dark) and
tails (pale) in proportion, with their widths written in them.

* Drag a boundary handle to resize: the neighbours adjust, and the layout
  switches to "Custom" (the chips above it show which mode is in force).
* Tap a tail or pin to select it (also highlighted in the 2D/3D view) and
  type an exact width, or lock it so the generators keep it fixed.
* For houndstooth designs, the selected pin's depth (and whether each of
  its sides is angled or square) can be set too, so any pattern of long and
  short pins can be built up.
* Symmetry is kept by default (dragging one handle moves its mirror image);
  a toggle turns this off.

This gives "any layout" flexibility without a large form, and works with a
finger as well as a mouse.

### 3.4 Tabs

| Tab | Contents |
|-----|----------|
| Boards | Width across the joint; tail and pin board thicknesses (linked by default); optional board lengths (for whole-box 3D/STEP); wood colours |
| Joint | Style (through / lapped / secret lap / secret mitre) with lap thickness; dovetail angle (1:8, 1:7, 1:6, custom ratio or degrees); corner angle in plan (90°, or by number of sides, e.g. 6 for a hexagonal box, or any angle); splay (none / tail boards / pin boards / both, with angle) |
| Layout | Number of tails (stepper + slider); at the edges (half pins / half tails); narrowest pin; edge half-pin width; progression (%); smallest chisel and "Fit pins to chisel" |
| Edges | Each edge (top / bottom) independently: plain, or mitred with its width (e.g. to cover a groove: offset + groove width).  Offset edges: which boards are wider (tail or pin boards) and by how much at each edge.  Lid saw gap: which gap the cut falls in, the kerf allowance, and the balance: over the whole box with the lid shut, or the lid and body each laid out on their own |
| Decoration | Double (inlay) dovetails: liner thickness and contrasting wood colour.  Houndstooth: a pattern of pin depths (e.g. long/short alternating, or a repeating list), which sides of the pins are angled or square, the width of the pins at their narrow end (down to almost nothing), and per-pin depths set from the strip |
| Export | Marking-out list (positions along the end of each board, from the chosen edge; tail baseline optional), Nodus SVG with dimensions, DXF, STEP (corner or whole box) |

Each tab heading shows a one-line summary ("Through, 1:7") so the state is
visible without opening it.  Options that don't apply to the current style
are hidden rather than greyed out.  A status chip in the view reports
problems (e.g. "narrowest gap 1.6 mm: smaller than your 2 mm chisel").

### 3.5 Presets

A row of thumbnails, each a miniature of the 2D view with its edge view:
Through, Lapped (half-blind), Mitred edges, Houndstooth, Double (inlay),
Offset edges, Lid saw gap, … plus designs the user has saved.  Choosing one
sets the style options but keeps the board sizes.

### 3.6 The 3D view

Same toolbar position (2D | 3D switch).  Looks into the corner by default,
scaled to fit; boards shown ~10 thicknesses long when no lengths are
given, the whole box when they are.  Mouse controls, touch and SpaceMouse
exactly as the STEP Viewer.  Secret joints are shown translucent (toggle
for wireframe).

### 3.7 Keyboard

As the STEP Viewer in 3D; in 2D: F fit, Z/Shift+Z zoom, arrows pan,
Ctrl+Z/Ctrl+Y undo/redo, +/− change the number of tails, Tab/Shift+Tab to
step through tails and pins in the strip.  Documented in `docs/keyboard.md`
and on the page.

## 4. Milestones (one branch and stacked pull request each)

| # | Branch | Contents |
|---|--------|----------|
| 0 | `m0-scaffold` | Build tooling (esbuild, `build.py`, `serve.py`, `run_tests.sh`), entry point, i18n, page text and licence notice, `page.nt` processing, `design.md`, README development section |
| 1 | `m1-model-layout` | Document model and layout engine (equal, different ends, progression, custom, fit to chisel) for through dovetails, square corner; unit tests |
| 2 | `m2-view-2d` | The unfolded-corner 2D view; pan/zoom by mouse and touch; dimension line |
| 3 | `m3-ui` | Toolbar, tabs, layout strip, presets, undo/redo, autosave, link sharing, full window/screen |
| 4 | `m4-view-3d` | Solids (per the 2.3 decision), three.js view, controls and SpaceMouse from the STEP Viewer, whole-box view |
| 5 | `m5-joint-styles` | Lapped, secret lap, secret mitre; tails at the outside; mitred edges (with width), offset edges, lid saw gap |
| 6 | `m6-decoration` | Double (inlay) dovetails, houndstooth (per-element depths) |
| 7 | `m7-angled-boxes` | Corners other than 90° (polygonal boxes), splayed (hopper) boards, one or both |
| 8 | `m8-export-2d` | Marking-out list, Nodus SVG with dimensions, DXF |
| 9 | `m9-export-step` | STEP of the corner and of the whole box |
| 10 | `m10-help-polish` | On-page help, accessibility, performance, final screenshots, publish |

Milestones 0–3 produce a useful tool (through dovetails in 2D) early, so
the UI can be tried on real devices before the harder geometry.  UI
choices along the way will be offered as mock-ups for review first.

## 5. Exports

* **Marking-out list:** for each board, the positions of every cut along
  its end, measured from the chosen edge (and, optionally, along the tail
  baseline), as plain text to copy or print.
* **Nodus SVG:** a Nodus drawing (SVG, 1 user unit = 1 mm, `nodus:role`
  pages and Inkscape layers) of the two faces and the edge view, drawn to
  size, with a layer each for outlines and dimensions.  Dimensions are
  `nodus:dimension` groups attached to anchor points on the outlines, so
  they stay attached when edited in Nodus.  As Nodus does itself, each group
  holds its description and is also drawn with ordinary SVG (lines,
  arrowheads, text), so the file looks right in a browser or Inkscape too.
* **DXF:** the same outlines (R12 `LINE` and closed `POLYLINE` entities on
  layers, millimetres), with dimensions as plain lines and text.
* **STEP:** AP214 solids of the corner, or of the whole box when the board
  lengths are given, each board a named, coloured part.

## 6. Licence notice (agreed)

"Dovetail Designer is free software, © 2026 A. S. Budden, licensed under
the GNU GPL v3; the source is on GitHub.  It is provided as is, without
warranty: check dimensions before cutting.  It uses three.js (MIT licence)
and manifold-3d (Apache 2.0 licence)." followed by the 3Dconnexion
attribution.  The source link is added when the repository is public.

## 7. Remaining questions

None at present; questions about UI details will come with mock-ups as each
milestone is built.
