# Dovetail Designer

A web page for designing the layout of dovetails when making boxes, cabinets and other woodwork projects.  Lay out your dovetails and have a look at the design before you pick up the saw.  Export the model as a STEP file so you can continue the design in 3D CAD.

It's published at <https://www.cgtk.co.uk/woodwork/calculators/dovetail>.  This repository holds the page (`dovetail.html`, `page.nt`) and its scripts; the site builder adds the page template.

## Features

Being built: see [docs/plan.md](docs/plan.md) for what is planned and the milestones, and [docs/requirements.md](docs/requirements.md) for the requirements.  So far:

* The application shell: toolbar, drawing area, full window and full screen.
* All text the application shows comes from a table of strings (`src/strings/en-GB.js`), so it can be translated.
* The 2D view: the "unfolded corner" (both boards' outside faces, opened out along the joint) and the top and bottom edges of the corner, either side, with the positions of the pins and tails and the boards' thicknesses (click one to change it); pan and zoom with the mouse, touch or keyboard (see [docs/keyboard.md](docs/keyboard.md)).
* The design model and design files (`docs/file-format.md`), and the layout engine: equal spacing, different ends, progressions and custom layouts edited by hand, with pins fitted to the narrowest chisel, and layouts rounded to a rule's whole or half millimetre marks.
* Joint styles: through, lapped (half-blind), secret lapped and secret mitre, with pins or tails at the edges; pins and tails hidden behind a lap are drawn in dashed outline.
* Edges: each edge plain, mitred (with its width, e.g. to hide a groove) or offset (one pair of boards wider); a lid sawn off through a pin, widened for the saw kerf, with the layout balanced over the whole box or the lid and body separately.
* Houndstooth: any pin can be shorter than the joint, and have a square side, set by selecting it in the layout strip; a preset alternates long and short fine pins.
* Double dovetails: a contrasting inlay lining each socket in the pin board.
* Angled boxes: corners of any angle in plan (or a box of 3 to 12 sides), and boards that lean outwards as in a hopper.
* Help: a ? button (or the ? key) opens a help panel over the drawing, with topics on getting started, layouts, joints and boxes, the 3D view, exports and keys; on the first visit a welcome card gives the four steps of making a design.
* A Reset to defaults button beside the settings' tabs (it keeps the design's name, and can be undone).
* Units: millimetres by default, or inches (shown as fractions to 1/64"), with the narrowest chisel in either; any length box takes decimals, fractions and a unit (`1 1/4"` in millimetres, `6 mm` in inches); the design itself is always in millimetres.
* Exports (the Export tab, or the toolbar's Export button, or E): a marking-out list (positions along the board ends, from the top or bottom edge, optionally along the baseline) to copy or download; the drawing with dimensions (in third-angle projection, with its symbol) as a Nodus SVG or a PDF to print (on a paper size, A4 landscape by default, at full size or the largest reducing scale that fits, the largest scale that fits, enlarging too, or a scale chosen; or on a page fitted to it) or a DXF (full size); and the boards as solids in a STEP file (the corner or the whole box), named and coloured, for CAD programs.
* The 3D view: the boards as solids (one corner, or the whole box), which can be shown apart; rotate, pan and zoom as in the STEP Viewer (SolidWorks-style), and a 3Dconnexion SpaceMouse can be used (in the 2D view too, to pan and zoom).
* The controls: the layout strip (drag the boundaries between pins and tails, select one to type its width or lock it), the Boards, Joint and Layout tabs, and presets; undo and redo; saving and opening design files, and the design is remembered by the browser between visits.  When the application fills a wide window, the controls go beside the drawing.

## How it works

* **`src/`** holds the source: the application's modules (`dt_*.js`, plain ES modules).  The page doesn't load these directly.
* **`package.json`** (at the top) makes this repository an npm package for Nodus Draw, which depends on it (pinned to a commit) to open design files: its only entry point is `dovetail-designer/nodus` (`src/dt_nodus.js`).  It isn't used to build or test Dovetail Designer itself (`tools/package.json` is).
* **`tools/build.py`** builds **`scripts/`**, which is what the site publishes (and isn't kept in the repository):
  `dovetail_browserified.min.js` is the whole application (`src/dovetail.js` and everything it imports) bundled and minified by [esbuild](https://esbuild.github.io/).
  It's the only script the page includes: the site includes every `.js` file in `scripts/` unless some have "browserified" in their names, in which case only those (and, of those, the `.min.` ones by preference), so the name matters.

  `page.nt`'s `ScriptProcessing` entry (`Method: script`) makes the site builder run `tools/build.py` whenever the site is built; it only rebuilds if something in `src/` has changed.
  It needs Node.js/npm, to install esbuild (pinned in `tools/package.json`) into `tools/node_modules` the first time.

| Module (in `src/`) | Purpose |
|--------|---------|
| `dovetail.js` | Entry point: checks the browser can run the application and starts it |
| `dt_main.js` | Creates the application and switches on its features |
| `dt_app.js` | The application shell: toolbar, drawing area, controls, changes to the design, files, autosave, full window/screen, keyboard |
| `dt_joint.js` | The joint styles: which board owns which part of the corner (no browser dependencies) |
| `dt_solids.js` | The boards as solids, made with manifold-3d (no browser dependencies) |
| `dt_manifold.js` | Loads manifold-3d when the 3D view is first shown |
| `dt_mode3d.js` | The 3D view in the application: created and updated as needed |
| `dt_view3d.js`, `dt_controls3d.js` | The 3D view (three.js) and its mouse, touch and keyboard controls (from the STEP Viewer) |
| `dt_spacemouse.js` | 3Dconnexion SpaceMouse support for both views (the 3D view's from the STEP Viewer) |
| `vendor/` | Third-party code: three.js and manifold-3d (see `src/vendor/README.md`) |
| `dt_strip.js` | The layout strip: the pins and tails as a bar, dragged, selected and edited |
| `dt_names.js` | Names of the pins and tails, angles, joint styles and warnings, as shown (no browser dependencies) |
| `dt_colours.js` | The colours of the woods (no browser dependencies) |
| `dt_export_text.js` | The marking-out list (no browser dependencies) |
| `dt_units.js` | Lengths shown and typed in millimetres or inches: conversion, fractions, parsing (no browser dependencies) |
| `dt_export_sheet.js` | The drawing sheet for the SVG and DXF: the 2D drawing, full size or to scale on a paper size, with title and dimensions (no browser dependencies) |
| `dt_export_svg.js`, `dt_export_pdf.js`, `dt_export_dxf.js` | The drawing as a Nodus SVG, as a PDF (issue 74) and as a DXF (no browser dependencies) |
| `dt_nodus.js` | What Nodus Draw uses to open design files: recognises them and draws them as the Nodus SVG export does (no browser dependencies) |
| `dt_export_window.js` | The export window: the export settings, downloads and marking-out list, over the application |
| `dt_help.js` | The help panel and the first-visit welcome card |
| `dt_longpress.js` | Long-press tips: a toolbar button's tooltip, on a touch screen (shared with the STEP Viewer) |
| `dt_brep.js` | A solid's triangles as flat faces bounded by loops of edges, for the STEP export (no browser dependencies) |
| `dt_export_step.js` | The boards as a STEP file (AP214): an assembly of solids (no browser dependencies) |
| `dt_panels.js`, `dt_form.js` | The settings tabs, and the form controls they are made of |
| `dt_presets.js` | Presets, with thumbnails |
| `dt_history.js` | Undo and redo (no browser dependencies) |
| `dt_storage.js` | Remembering things in the browser (the design) |
| `dt_drawing.js` | The 2D drawing's geometry, in millimetres (no browser dependencies) |
| `dt_view2d.js` | The 2D view: draws it as SVG; pan and zoom |
| `dt_model.js` | The design: defaults, checking, design files (no browser dependencies) |
| `dt_layout.js` | The layout engine: the widths of the pins and tails, and editing them (no browser dependencies) |
| `dt_angles.js` | Dovetail angles: ratios, degrees and slopes (no browser dependencies) |
| `dt_corner.js` | Angled boxes: maps the square corner onto corners of any angle and splayed boards (no browser dependencies) |
| `dt_i18n.js` | Translation: `t(key, params)` and number formatting (no browser dependencies) |
| `strings/en-GB.js` | Every piece of text the application shows, in UK English |
| `dt_styles.js`, `dt_icons.js`, `dt_dom.js` | Helpers: CSS, toolbar icons, building elements |

The architecture and the reasons for it are in [docs/design.md](docs/design.md).

## Development

Requirements: Python 3 (standard library only) and Node.js 20 or later.
No apt packages or extra Python modules are needed.

* **Run it locally:** `python3 tools/serve.py`, then open <http://localhost:8000/>.
  This serves a test page that wraps `dovetail.html` and loads the built script (rebuilding it first if anything in `src/` has changed).
  <http://localhost:8000/?dev> loads the unbundled modules from `src/` instead, for easier debugging.
* **Build the scripts:** `python3 tools/build.py` (`--force` to rebuild even if nothing has changed).  The site builder does this itself.
* **Run the tests:** `tools/run_tests.sh`.  This builds the scripts, then runs the unit tests (`tests/*.test.mjs`) and tests of the page in headless Chromium (`tests/browser.test.mjs`: the `playwright-core` npm package is installed into `tools/node_modules` for these, and they are skipped if there isn't a Chrome/Chromium browser; set `DOVETAIL_CHROME` to the browser's path if it isn't found).
  Use `tools/run_tests.sh --no-browser` to skip the browser tests.  Screenshots from the browser tests are saved in `build/test-output/`.
  The tests are run by hand (there is no continuous integration), so run them before every pull request.

## Licence

© 2026 A. S. Budden.  Dovetail Designer is free software, licensed under the GNU General Public License version 3 (see [LICENCE](LICENCE)).
It is provided as is, without warranty: check dimensions before cutting.
