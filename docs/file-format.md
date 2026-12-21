# Design file format

A Dovetail Designer design is saved as a JSON file (`.dovetail.json`),
UTF-8.  The same structure is used for autosaving.  `src/dt_model.js`
defines it: `defaultDesign()` gives every field and its default,
`normaliseDesign()` checks a design, and `parseDesign()` /
`serialiseDesign()` read and write files.

All lengths are in millimetres.

## Reading rules

* `format` must be `"dovetail-designer"` and `version` a number from 1 up
  to the version the application writes; a newer version is refused (the
  user is asked to reload the page for the latest application).
* Anything missing is given its default, and anything invalid (wrong type,
  unknown choice) is replaced by its default; numbers outside their limits
  are brought within them.  So a file only needs the fields that differ
  from the defaults.
* Unknown fields are ignored (and not written back).

## Versions

| Version | Changes |
|---------|---------|
| 1 | The first version |

New fields with defaults don't need a new version: older files simply get
the default.  A change that would make an older application misread a
newer file does, with a migration in `migrate()` in `src/dt_model.js`.

## Directions

`boards.width` is the width of the **stock** the boards are made from
(issue 69).  The joint runs across it along the corner, from the joint's
**top** edge (position 0, e.g. the lid edge of a box) to its **bottom**
edge (position = the joint's width, `jointWidth()` in `src/dt_joint.js`).
The joint's width is the stock's when the box's edges are square and its
boards upright; an offset edge makes it narrower by the offset (the wider
board is the stock's width), and splayed boards are bevelled level within
the stock, and the corner leans with them (see `docs/design.md`, "The
boards' width").  (Before issue 69, `boards.width` was the joint's width
along the corner; files were not converted, as none had been published.)

Layout widths are measured along the **end line**: where the end of the
tail board meets the pin board (for through dovetails, the outside face of
the pin board).  Along it, the pins are at their narrowest and the tails at
their widest, and together they exactly fill the board's width.

## Fields

```json
{
  "format": "dovetail-designer",
  "version": 1,
  "name": "",
  "boards": {
    "width": 120,
    "tailThickness": 12,
    "pinThickness": 12,
    "sameThickness": true,
    "tailLength": null,
    "pinLength": null
  },
  "joint": {
    "style": "through",
    "lap": 3,
    "angle": { "kind": "ratio", "ratio": 8 }
  },
  "layout": {
    "mode": "equal",
    "edges": "pins",
    "tails": 4,
    "pinWidth": 4,
    "edgeWidth": 6,
    "progression": 50,
    "chisel": 2,
    "symmetric": true,
    "elements": null
  },
  "edges": {
    "top": { "treatment": "plain", "mitreWidth": 8, "offsetBoard": "tail", "offset": 8 },
    "bottom": { "treatment": "plain", "mitreWidth": 8, "offsetBoard": "tail", "offset": 8 }
  },
  "lid": {
    "enabled": false,
    "kerf": 2,
    "balance": "whole",
    "pin": 1,
    "height": 30,
    "tails": 1
  },
  "box": {
    "corner": "sides",
    "sides": 4,
    "angle": 90,
    "splay": "none",
    "splayAngle": 15
  },
  "double": {
    "enabled": false,
    "inlay": 1.5
  },
  "export": {
    "from": "top",
    "baseline": false,
    "dimensions": "edge"
  }
}
```

| Field | Meaning | Limits / choices |
|-------|---------|------------------|
| `name` | The design's name | text, up to 200 characters |
| `boards.width` | Width of the stock the boards are made from (the board that needs most uses all of it): see "Directions" | 5 to 2000 |
| `boards.tailThickness`, `boards.pinThickness` | Thicknesses of the tail board and pin board | 1 to 200 |
| `boards.sameThickness` | Keep the two thicknesses the same when either is changed (if missing: whether they are the same) | `true` / `false` |
| `boards.tailLength`, `boards.pinLength` | Lengths of the boards (for a whole box), or `null`: along the outside face at the bottom edge (for splayed boards, which are longer at the top) | 10 to 5000, or `null` |
| `boards.units` | The units lengths are shown and typed in (issue 38; if missing: `mm`): `mm` or `in`.  Only how they are shown: every length in the file is in millimetres whatever this is | `mm` / `in` |
| `joint.style` | `through`, `lapped` (half-blind), `secretLap`, `secretMitre` | |
| `joint.lap` | Thickness of the lap (lapped and secret joints) | 0.1 to the thinner board's thickness less 0.5 |
| `joint.angle` | `{ "kind": "ratio", "ratio": n }` for 1:n, or `{ "kind": "degrees", "degrees": a }` | 1° to 40° |
| `layout.mode` | How the widths are worked out: `equal`, `ends`, `progression` or `custom` (see `docs/design.md`) | |
| `layout.edges` | `pins` (half pins at the edges) or `tails` | |
| `layout.tails` | Number of tails (with tails at the edges, including the two edge tails) | 1 to 100 (at least 2 with tails at the edges) |
| `layout.pinWidth` | Width of the inner pins on the end line | 0 to the board's width |
| `layout.edgeWidth` | Width of the edge pins (or edge tails) on the end line, in `ends` and `progression` modes | 0 to the board's width |
| `layout.progression` | Each tail's width as a percentage change on the one outside it (`progression` mode) | −90 to 400 |
| `layout.chisel` | Width of the narrowest chisel available (mm, whatever its units) | 0.5 to 100 |
| `layout.chiselUnits` | The units the chisel is shown in (issue 38; if missing: `boards.units`) | `mm` / `in` |
| `layout.symmetric` | Whether editing by hand keeps the layout symmetrical | `true` / `false` |
| `layout.elements` | `custom` mode only (otherwise `null`): the pins and tails from the top edge, `[{ "kind": "pin" \| "tail", "width": w, "locked": false }]`.  A pin may also have `"depth"` (how deep it goes from the end line, in mm, if less than the joint: houndstooth; missing for the full depth) and `"square"` (`"top"` or `"bottom"`: that side is square instead of sloping; missing for both sloping).  They must alternate, be an odd number, and include a tail; the widths are fitted to the width laid out (the board's width less any mitred edges) when read | |
| `edges.top`, `edges.bottom` | Each edge of the joint (added in version 1; if missing: plain) | |
| `edges.*.treatment` | `plain`; `mitre` (mitred right through over `mitreWidth` from the edge; the pins and tails are laid out between the mitres); `offset` (the `offsetBoard` boards are wider than the others by `offset` at this edge) | |
| `edges.*.mitreWidth` | Width of a mitred edge | 0.5 to a quarter of the board's width |
| `edges.*.offsetBoard` | Which boards are wider at an offset edge: `tail` or `pin` | |
| `edges.*.offset` | How much wider | 0.5 to 1000 |
| `lid` | A lid to be sawn off the box (added in version 1; if missing: none) | |
| `lid.enabled` | Whether there is one | `true` / `false` |
| `lid.kerf` | Width of the saw cut, with any allowance for cleaning up: the cut pin is this much wider | 0 to 20 |
| `lid.balance` | `whole`: laid out over the whole width (the box shut), with the cut pin (or tail) wider; `parts`: the lid and the body each laid out on its own, ending at the cut as at the edges (half pins, or tails) | |
| `lid.pin` | `whole`: which inner pin the cut goes through, from the top edge (1 = the first after the edge pin); with tails at the edges (`layout.edges` `tails`), which inner tail | 1 to 100 |
| `lid.height` | `parts`: from the top edge to the middle of the cut | 1 to the board's width |
| `lid.tails` | `parts`: how many of the tails are in the lid (the rest are in the body); with tails at the edges, not counting the tail the cut goes through, which is shared | 1 to the number of tails less 1 (less 2 with tails at the edges, and there are then at least 3 tails) |
| `box` | The shape of the box (added in version 1; if missing: a square box with upright boards) | |
| `box.corner` | How the corner's angle in plan is given: `sides` (a regular box with that many sides) or `angle` | |
| `box.sides` | `sides`: the number of sides (4: a square corner; 6: 120°) | 3 to 12 |
| `box.angle` | `angle`: the corner's angle in plan, inside the box, in degrees | 40 to 160 |
| `box.splay` | Which boards lean outwards (as in a hopper): `none`, `tail`, `pin` or `both` | |
| `box.splayAngle` | How far they lean, in degrees from upright | 0 to 40 |
| `double` | Double (inlay) dovetails (added in version 1; if missing: none) | |
| `double.enabled` | Whether a contrasting inlay lines each socket in the pin board (in a lapped joint it also goes round the tails' ends) | `true` / `false`; always `false` for the secret styles |
| `double.inlay` | The inlay's thickness: across each sloping side (measured along the end line) and at the shoulder; the tails are slimmer and shorter by it | 0.2 to 5, and at most a quarter of the tail board's thickness |
| `export` | The Export tab's settings (also in the export window) (added in version 1; if missing: the defaults shown) | |
| `export.from` | Which edge the positions are measured from: in the 2D view's and the exported drawing's dimensions, the marking-out list and the rounding to a rule's marks (where the edge is offset, each board from its own edge) | `top` / `bottom` |
| `export.baseline` | Whether the marking-out list also gives the pins' positions along the tail board's baseline | `true` / `false` |
| `export.dimensions` | How the SVG, PDF and DXF drawings are dimensioned: `edge` (every position from the chosen edge), `chain` (each pin and tail, and the overall width) or `none` | |
| `export.page` | The SVG and PDF drawings' page (issue 37; if missing: `A4`): `fit` (sized to the drawing, at full size), `A0` to `A6`, or `letter` (US Letter); on a paper size the drawing is at the scale `export.scale` gives | |
| `export.orientation` | The paper's orientation (SVG and PDF) (if missing: `landscape`; not used with `fit`) | `landscape` / `portrait` |
| `export.scale` | The SVG and PDF drawings' scale (issue 75; if missing: `reduce`): `reduce` (full size, or the largest of 1:2, 1:5 ... 1:1000 that fits the paper), `largest` (the largest scale that fits the paper, enlarging to 10:1, 5:1 or 2:1 too; full size with `fit`), or a scale used whether it fits or not (page:drawing; `custom`: the ratio in `export.customScale`) | `reduce` / `largest` / `10:1` / `5:1` / `2:1` / `1:1` / `1:2` / `1:5` / `1:10` / `1:20` / `custom` |
| `export.customScale` | The scale typed in, used when `export.scale` is `custom` (if missing or not a ratio: `3:1`): page:drawing, two positive numbers, from `50:1` to `1:1000` | e.g. `3:1`, `1:2.5` |
