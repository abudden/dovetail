# Dovetail Designer

A web page for designing the layout of dovetails when making boxes, cabinets and other woodwork projects.  Lay out your dovetails and have a look at the design before you pick up the saw.  Export the model as a STEP file so you can continue the design in 3D CAD.

It's published at <https://www.cgtk.co.uk/woodwork/calculators/dovetail>.  This repository holds the page (`dovetail.html`, `page.nt`) and its scripts; the site builder adds the page template.

## Features

Being built: see [docs/plan.md](docs/plan.md) for what is planned and the milestones, and [docs/requirements.md](docs/requirements.md) for the requirements.  So far:

* The application shell: toolbar, drawing area, full window and full screen.
* All text the application shows comes from a table of strings (`src/strings/en-GB.js`), so it can be translated.
* The 2D view: the "unfolded corner" (both boards' outside faces, opened out along the joint) and the top edge of the corner, with the positions of the pins and tails; pan and zoom with the mouse, touch or keyboard (see [docs/keyboard.md](docs/keyboard.md)).
* The design model and design files (`docs/file-format.md`), and the layout engine: equal spacing, different ends, progressions and custom layouts edited by hand, with pins fitted to the narrowest chisel.

## How it works

* **`src/`** holds the source: the application's modules (`dt_*.js`, plain ES modules).  The page doesn't load these directly.
* **`tools/build.py`** builds **`scripts/`**, which is what the site publishes (and isn't kept in the repository):
  `dovetail_browserified.min.js` is the whole application (`src/dovetail.js` and everything it imports) bundled and minified by [esbuild](https://esbuild.github.io/).
  It's the only script the page includes: the site includes every `.js` file in `scripts/` unless some have "browserified" in their names, in which case only those (and, of those, the `.min.` ones by preference), so the name matters.

  `page.nt`'s `ScriptProcessing` entry (`Method: script`) makes the site builder run `tools/build.py` whenever the site is built; it only rebuilds if something in `src/` has changed.
  It needs Node.js/npm, to install esbuild (pinned in `tools/package.json`) into `tools/node_modules` the first time.

| Module (in `src/`) | Purpose |
|--------|---------|
| `dovetail.js` | Entry point: checks the browser can run the application and starts it |
| `dt_main.js` | Creates the application and switches on its features |
| `dt_app.js` | The application shell: toolbar, drawing area, full window/screen, keyboard |
| `dt_drawing.js` | The 2D drawing's geometry, in millimetres (no browser dependencies) |
| `dt_view2d.js` | The 2D view: draws it as SVG; pan and zoom |
| `dt_model.js` | The design: defaults, checking, design files (no browser dependencies) |
| `dt_layout.js` | The layout engine: the widths of the pins and tails, and editing them (no browser dependencies) |
| `dt_angles.js` | Dovetail angles: ratios, degrees and slopes (no browser dependencies) |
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
