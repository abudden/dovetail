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
in the STEP Viewer.  The page needs no stylesheet, and the site's own styles
don't leak into the application.

## Testing

Unit tests (`node --test`) for everything without browser dependencies,
and browser tests in headless Chromium through `playwright-core`, run on
both the bundle and the unbundled modules.  `tools/run_tests.sh` runs them
all.  There is no continuous integration (GitHub Actions is deliberately not
used): the tests are run by hand before each pull request.
