# Working on Dovetail Designer

Dovetail Designer is a tool for laying out dovetails on boxes, cabinets and other woodworking projects.  Most of the design and code is written by Claude, so these conventions exist to keep the project coherent across many separate sessions.

## Before starting work

1. Read `README.md`, then the documents relevant to the task. At minimum, read `docs/requirements.md` and, when written, `docs/design.md`.

## Rules

- **Branches and pull requests:** each body of work goes on a meaningfully named branch (e.g. `m1-document-model`, `node-tool-join`) with its own pull request against `main`, normally linked to a GitHub issue.

- Where multiple pull-requests are generated and may conflict, stack them so that they can be reviewed and merged in order.

- **UK English** in the UI, documentation, comments and identifiers where practical (colour, centre, millimetre, licence as a noun). Every user-visible string goes through some form of internationalisation method; never hard-code UI text.

- **Drawing Units:** everything is done in millimetres.  Lengths may be shown and typed in inches (issue 38), but the design, the layout and the files' geometry stay in millimetres.

- Metric and international standards should always be the default; inches and American standards can be supported but never as the default.

- Tests should be implemented to ensure correct operation.  Run `tools/run_tests.sh` before every pull request: there is no continuous integration.

- **Don't add GitHub Actions workflows** (or anything else that uses GitHub Actions): the owner's Actions allowance is limited.

- If the cloud environment restricts access to a website that would be useful for development, ask for access (and it will usually be granted).

- If anything is ambiguous in the requirements, ask.

- When writing code, explicit is better than implicit (e.g. use parentheses rather than depending on operator precedence) and comments should be extensive.

- **Keep the documentation current.** Any change to architecture, the file format, keyboard shortcuts or behaviour must update the matching document in `docs/` in the same commit. Significant design choices get a section in `docs/design.md` (what was chosen, the alternatives, and what follows).

- Never copy other products' code, icons, text or templates; never drive or take data from commercial software.

- Where necessary, source code can be pulled from the STEP Viewer repository (abudden/stepviewer in github).  This includes a working 3D model viewer and 3D mouse support which will be useful in this project.

- Keep this document up to date as new agent requirements arise.

- UI interactions are subjective; propose options (with mocked-up screenshots) and allow the owner to review.

- Nodus Draw uses a small subset of the modules; specifically those required to go from saved JSON to Nodus SVG. Where those files change, make it clear in the PR description.
