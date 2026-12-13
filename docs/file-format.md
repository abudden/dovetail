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

The joint runs across the width of the boards, from the **top** edge
(position 0, e.g. the lid edge of a box) to the **bottom** edge (position
= `boards.width`).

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
    "angle": { "kind": "ratio", "ratio": 7 }
  },
  "layout": {
    "mode": "equal",
    "edges": "pins",
    "tails": 4,
    "pinWidth": 4,
    "edgeWidth": 6,
    "progression": 0,
    "chisel": 2,
    "symmetric": true,
    "elements": null
  }
}
```

| Field | Meaning | Limits / choices |
|-------|---------|------------------|
| `name` | The design's name | text, up to 200 characters |
| `boards.width` | Width of the boards across the joint | 5 to 2000 |
| `boards.tailThickness`, `boards.pinThickness` | Thicknesses of the tail board and pin board | 1 to 200 |
| `boards.sameThickness` | Keep the two thicknesses the same when either is changed (if missing: whether they are the same) | `true` / `false` |
| `boards.tailLength`, `boards.pinLength` | Lengths of the boards (for a whole box), or `null` | 10 to 5000, or `null` |
| `joint.style` | `through`, `lapped` (half-blind), `secretLap`, `secretMitre` | |
| `joint.lap` | Thickness of the lap (lapped and secret joints) | 0.1 to the thinner board's thickness less 0.5 |
| `joint.angle` | `{ "kind": "ratio", "ratio": n }` for 1:n, or `{ "kind": "degrees", "degrees": a }` | 1° to 40° |
| `layout.mode` | How the widths are worked out: `equal`, `ends`, `progression` or `custom` (see `docs/design.md`) | |
| `layout.edges` | `pins` (half pins at the edges) or `tails` | |
| `layout.tails` | Number of tails (with tails at the edges, including the two edge tails) | 1 to 100 (at least 2 with tails at the edges) |
| `layout.pinWidth` | Width of the inner pins on the end line | 0 to the board's width |
| `layout.edgeWidth` | Width of the edge pins (or edge tails) on the end line, in `ends` and `progression` modes | 0 to the board's width |
| `layout.progression` | Each tail's width as a percentage change on the one outside it (`progression` mode) | −90 to 400 |
| `layout.chisel` | Width of the narrowest chisel available | 0.5 to 100 |
| `layout.symmetric` | Whether editing by hand keeps the layout symmetrical | `true` / `false` |
| `layout.elements` | `custom` mode only (otherwise `null`): the pins and tails from the top edge, `[{ "kind": "pin" \| "tail", "width": w, "locked": false }]`.  They must alternate, be an odd number, and include a tail; the widths are fitted to the board's width when read | |
