// dt_model.js
//
// The design: everything the user chooses, as a plain JSON-compatible
// object.  It is what a design file holds (docs/file-format.md), what is
// autosaved, and what undo/redo keep copies of.  Everything shown (the 2D
// and 3D views, the exports) is worked out from it.
//
// All lengths are in millimetres.
//
// Directions: the joint runs across the width of the boards ("across the
// joint"), from one edge of the boards (the "top" edge, position 0: e.g. the
// lid edge of a box) to the other (the "bottom" edge, position = width).
// In the 2D view, the top edge is on the left.
//
// A design read from a file (or anywhere else) is always passed through
// normaliseDesign(), which fills in anything missing with the defaults and
// replaces anything invalid, so the rest of the application can rely on
// every field being present and sensible.
//
// No browser dependencies.

import { isValidAngle } from './dt_angles.js';

// Written in every design file, to recognise one
export const FORMAT = 'dovetail-designer';

// The version of the file format written.  Increase it (and add a
// migration to migrate()) when a change would make older versions of the
// application misread a new file; adding a new field with a default does
// not need a new version.
export const VERSION = 1;

// Limits on the values (mm unless stated)
export const LIMITS = {
    width: [5, 2000],
    thickness: [1, 200],
    length: [10, 5000],
    tails: [1, 100],
    progression: [-90, 400],     // per cent
    chisel: [0.5, 100],
    mitre: [0.5, 500],          // width of a mitred edge
    offset: [0.5, 1000],        // how much wider one board is at an offset edge
    kerf: [0, 20],              // the saw cut for a lid (with any allowance)
    inlay: [0.2, 5],            // the inlay lining the sockets of a double dovetail
    sides: [3, 12],             // sides of a polygonal box
    cornerAngle: [40, 160],     // the corner's angle in plan (degrees), when given as an angle
    splay: [0, 40],             // how far splayed boards lean (degrees from upright)
};

// Choices
export const STYLES = ['through', 'lapped', 'secretLap', 'secretMitre'];
// (issue 43) Whether a style can have double (inlay) dovetails: not the
// secret styles, which hide the joint, inlay and all
export function doubleAllowed(style) {
    return ((style !== 'secretLap') && (style !== 'secretMitre'));
}
export const LAYOUT_MODES = ['equal', 'ends', 'progression', 'custom'];

// The default dovetail angle, as a ratio (1:8, issue 48), used by new
// designs and by the presets
export const DEFAULT_RATIO = 8;

// The default progression (per cent): only used in 'progression' mode, so
// it is set to something that shows (issue 48: at 0% choosing Progression
// seemed to do nothing).  The presets that aren't progressions set it too,
// so that choosing Progression after one of them shows a change.
export const DEFAULT_PROGRESSION = 50;

export const EDGE_KINDS = ['pins', 'tails'];
export const ELEMENT_KINDS = ['pin', 'tail'];
// What is done at each edge of the joint (top and bottom)
export const EDGE_TREATMENTS = ['plain', 'mitre', 'offset'];
// Which board is wider at an offset edge
export const OFFSET_BOARDS = ['tail', 'pin'];
// How a lid's saw gap is balanced
export const LID_BALANCES = ['whole', 'parts'];
// How the corner's angle (in plan) is given: by the number of sides of a
// regular box, or as an angle
export const CORNER_KINDS = ['sides', 'angle'];
// Which boards are splayed (lean outwards, as in a hopper)
export const SPLAYS = ['none', 'tail', 'pin', 'both'];
// The units lengths are shown in (issue 38): millimetres (the default) or
// inches
export const UNITS = ['mm', 'in'];
// The defaults for a design in inches (issue 38), used when a design still
// at the metric defaults is changed to inches (and back): 5" boards, 1/2"
// thick, 5/32" pins and a 1/8" chisel; in millimetres
export const INCH_DEFAULTS = { width: 127, thickness: 12.7, pinWidth: 3.96875, chisel: 3.175 };
// Which edge the exports measure from
export const EXPORT_FROM = ['top', 'bottom'];
// The exported drawing's dimensions: each mark from the edge, each pin and
// tail's width, or none
export const EXPORT_DIMENSIONS = ['edge', 'chain', 'none'];
// The SVG drawing's page (issue 37): 'fit' (a page sized to the drawing,
// at full size, as the DXF always is), the ISO A sizes, then US Letter
export const EXPORT_PAGES = ['fit', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'letter'];
// The page's orientation (not used with 'fit')
export const EXPORT_ORIENTATIONS = ['landscape', 'portrait'];
// (issue 75) The exported drawing's scale: 'reduce' (full size, or the
// largest reducing scale that fits), 'largest' (the largest scale that
// fits, enlarging too), or one of ISO 5455's scales (page:drawing)
export const EXPORT_SCALES = ['reduce', 'largest', '10:1', '5:1', '2:1', '1:1', '1:2', '1:5', '1:10', '1:20', 'custom'];
// ... 'custom': a ratio typed in (export.customScale), from 50:1 to 1:1000
export const CUSTOM_SCALE_LIMITS = [1 / 50, 1000];

// A scale typed as a ratio, page:drawing ("3:1", "1:2.5", " 1 : 4 "): its
// drawing millimetres per page millimetre (3:1 is 1/3), or null if it isn't
// a ratio of two positive numbers within CUSTOM_SCALE_LIMITS
export function scaleRatio(text) {
    const match = /^\s*(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*$/.exec(String(text));
    if (!match) {
        return null;
    }
    const page = Number(match[1]);
    const drawing = Number(match[2]);
    if ((page <= 0) || (drawing <= 0)) {
        return null;
    }
    const scale = drawing / page;
    if ((scale < (CUSTOM_SCALE_LIMITS[0] - 1e-12)) || (scale > (CUSTOM_SCALE_LIMITS[1] + 1e-12))) {
        return null;
    }
    return scale;
}

// A typed ratio tidied ("3 : 1" as "3:1", "02:1" as "2:1"), or null if it
// isn't one (scaleRatio)
export function tidyScaleRatio(text) {
    if (scaleRatio(text) === null) {
        return null;
    }
    return String(text).split(':').map((part) => String(Number(part.trim()))).join(':');
}

// The settings of one edge (top or bottom) of a new design
function defaultEdge() {
    return {
        // plain, mitre (the corner mitred over mitreWidth from the edge),
        // or offset (one board wider than the other by offset)
        treatment: 'plain',
        // (8 mm: wide enough for a usual groove for a bottom; the Mitred
        // edges preset uses the same, or 6 mm on a narrow board)
        mitreWidth: 8,
        offsetBoard: 'tail',
        offset: 8,
    };
}

// A new design: a small box corner with four tails, through dovetails at 1:8
export function defaultDesign() {
    return {
        format: FORMAT,
        version: VERSION,
        name: '',
        boards: {
            // Width of the boards across the joint
            width: 120,
            // Thicknesses of the tail board and the pin board
            tailThickness: 12,
            pinThickness: 12,
            // Keep the two thicknesses the same when either is changed
            sameThickness: true,
            // Lengths of the boards, for a whole box (optional: null if not given)
            tailLength: null,
            pinLength: null,
            // (issue 38) The units lengths are shown and typed in: 'mm'
            // or 'in'.  Only what is shown: the design is always in
            // millimetres.  Metric is always the default
            units: 'mm',
        },
        joint: {
            style: 'through',
            // Thickness of the lap left on the pin board (lapped and secret
            // joints) and on the tail board (secret joints)
            lap: 3,
            angle: { kind: 'ratio', ratio: DEFAULT_RATIO },
        },
        layout: {
            // How the widths are worked out: see dt_layout.js
            mode: 'equal',
            // What is at the edges: half pins, or (half) tails
            edges: 'pins',
            // Number of tails (with tails at the edges, including the two edge tails)
            tails: 4,
            // Width of the inner pins at their narrow end (on the end line)
            pinWidth: 4,
            // Width of the edge pins (or edge tails) on the end line ('ends' and 'progression' modes)
            edgeWidth: 6,
            // How much each tail grows (positive) or shrinks (negative)
            // towards the centre, per cent ('progression' mode)
            progression: DEFAULT_PROGRESSION,
            // The narrowest chisel available
            chisel: 2,
            // (issue 38) The units the chisel is given in ('mm' or 'in'),
            // which follow the design's units when they are changed, but
            // can differ (a metric chisel used on an inch design)
            chiselUnits: 'mm',
            // Keep the layout symmetrical when it is edited by hand
            symmetric: true,
            // The pins and tails, in order from the top edge ('custom' mode
            // only; null otherwise): [{ kind: 'pin'|'tail', width, locked }]
            elements: null,
        },
        // The top and bottom edges of the joint
        edges: { top: defaultEdge(), bottom: defaultEdge() },
        // A lid to be sawn off the box: the saw cut goes through one of the
        // pins, made wider by the kerf (and any allowance for cleaning up)
        lid: {
            enabled: false,
            kerf: 2,
            // whole: laid out over the whole width (box shut), the cut
            // pin made wider; parts: the lid and the body each laid out on
            // their own, each with half pins at the cut
            balance: 'whole',
            // whole: which inner pin is cut (1 = nearest the top edge)
            pin: 1,
            // parts: the lid's height (top edge to the middle of the cut)
            // and how many of the tails are in the lid
            height: 30,
            tails: 1,
        },
        // The shape of the box: the corner's angle in plan (between the
        // boards' outside faces) and whether the boards lean outwards.  A
        // square box has four sides; a hexagonal box six (120° corners).
        box: {
            corner: 'sides',
            sides: 4,
            // The corner's angle (degrees) when corner is 'angle'
            angle: 90,
            // Which boards lean outwards (as in a hopper), and how far
            // (degrees from upright)
            splay: 'none',
            splayAngle: 15,
        },
        // Double (inlay) dovetails: a thin layer of a contrasting wood lines
        // each socket in the pin board (both sloping sides and the
        // shoulder), so each tail is outlined in it.  The tails are slimmer
        // by the inlay; the pins and the layout are unchanged.
        double: {
            enabled: false,
            // The inlay's thickness, measured along the end line (on the
            // sides) and along the tail board (at the shoulder)
            inlay: 1.5,
        },
        // How the design is exported (the marking-out list, SVG and DXF)
        export: {
            // The edge positions are measured from
            from: 'top',
            // Whether the marking-out list gives the positions along the
            // tail board's baseline too
            baseline: false,
            // The exported drawing's dimensions
            dimensions: 'edge',
            // The SVG drawing's page size and orientation: A4 landscape,
            // drawn to the largest scale (1:1 if it fits) that fits
            page: 'A4',
            orientation: 'landscape',
            // (issue 75) ... or the largest that fits (enlarging too), or
            // a given scale (EXPORT_SCALES)
            scale: 'reduce',
            // ... the ratio typed in, for scale 'custom'
            customScale: '3:1',
        },
    };
}

// (issue 38) Changes the units a design is shown in.  A design still at
// the defaults for the units it was in gets the other units' defaults (a
// new design changed to inches is 5" wide and 1/2" thick, with 5/32" pins
// and a 1/8" chisel, not 4.724" and 0.472"); anything already changed is kept, and
// shown in the new units.  The chisel's units follow (they can then be
// changed on their own).  Mutates the design.
export function setUnits(d, units) {
    if ((!UNITS.includes(units)) || (d.boards.units === units)) {
        return;
    }
    const base = defaultDesign();
    const metric = {
        width: base.boards.width,
        thickness: base.boards.tailThickness,
        pinWidth: base.layout.pinWidth,
        chisel: base.layout.chisel,
    };
    const [from, to] = (units === 'in') ? [metric, INCH_DEFAULTS] : [INCH_DEFAULTS, metric];
    const close = (a, b) => (Math.abs(a - b) < 1e-9);
    const boardsAtDefaults = (close(d.boards.width, from.width)
        && close(d.boards.tailThickness, from.thickness)
        && close(d.boards.pinThickness, from.thickness));
    if (boardsAtDefaults) {
        d.boards.width = to.width;
        d.boards.tailThickness = to.thickness;
        d.boards.pinThickness = to.thickness;
        // (The pins and the chisel too, each if still at its default)
        if (close(d.layout.pinWidth, from.pinWidth)) {
            d.layout.pinWidth = to.pinWidth;
        }
        if (close(d.layout.chisel, from.chisel)) {
            d.layout.chisel = to.chisel;
        }
    }
    d.boards.units = units;
    d.layout.chiselUnits = units;
}

// A deep copy of a design (designs are plain data)
export function cloneDesign(design) {
    return JSON.parse(JSON.stringify(design));
}

// ---------------------------------------------------------------------------
// Validation helpers: each returns the value if it is valid, else the default
// ---------------------------------------------------------------------------

function isNumber(value) {
    return (typeof value === 'number') && Number.isFinite(value);
}

// A number within [min, max] (values outside are clamped to the limits)
function number(value, fallback, min, max) {
    if (!isNumber(value)) {
        return fallback;
    }
    return Math.min(max, Math.max(min, value));
}

// A number within [min, max], or null
function optionalNumber(value, min, max) {
    if ((value === null) || (value === undefined) || (!isNumber(value))) {
        return null;
    }
    return Math.min(max, Math.max(min, value));
}

function choice(value, fallback, options) {
    return options.includes(value) ? value : fallback;
}

function object(value) {
    return ((value !== null) && (typeof value === 'object') && (!Array.isArray(value))) ? value : {};
}

// A list of layout elements if valid (alternating pins and tails, an odd
// number of them, starting and ending with the same kind, no negative
// widths), else null.  Widths are not required to add up to the board's
// width here: dt_layout.js fits them to it.
export function validElements(value) {
    if ((!Array.isArray(value)) || (value.length < 1) || ((value.length % 2) !== 1)) {
        return null;
    }
    const elements = [];
    for (let i = 0; i < value.length; i++) {
        const e = object(value[i]);
        if ((!ELEMENT_KINDS.includes(e.kind)) || (!isNumber(e.width)) || (e.width < 0)) {
            return null;
        }
        // Alternating: every other element is the same kind as the first
        if ((i > 0) && (e.kind === elements[i - 1].kind)) {
            return null;
        }
        const element = { kind: e.kind, width: e.width, locked: (e.locked === true) };
        // Pins can be shorter than the joint (houndstooth) and have a
        // square side instead of a sloping one
        if (e.kind === 'pin') {
            if (isNumber(e.depth) && (e.depth > 0)) {
                element.depth = e.depth;
            }
            if ((e.square === 'top') || (e.square === 'bottom')) {
                element.square = e.square;
            }
        }
        elements.push(element);
    }
    // A layout needs at least one tail
    if (!elements.some((e) => (e.kind === 'tail'))) {
        return null;
    }
    return elements;
}

// ---------------------------------------------------------------------------
// Normalising
// ---------------------------------------------------------------------------

// A complete, valid design made from any object: missing or invalid values
// are replaced by the defaults (or the nearest valid value).
export function normaliseDesign(input) {
    const d = defaultDesign();
    const src = object(input);

    d.name = (typeof src.name === 'string') ? src.name.slice(0, 200) : '';

    const b = object(src.boards);
    d.boards.width = number(b.width, d.boards.width, LIMITS.width[0], LIMITS.width[1]);
    d.boards.tailThickness = number(b.tailThickness, d.boards.tailThickness, LIMITS.thickness[0], LIMITS.thickness[1]);
    d.boards.pinThickness = number(b.pinThickness, d.boards.pinThickness, LIMITS.thickness[0], LIMITS.thickness[1]);
    d.boards.sameThickness = (typeof b.sameThickness === 'boolean')
        ? b.sameThickness
        : (d.boards.tailThickness === d.boards.pinThickness);
    d.boards.tailLength = optionalNumber(b.tailLength, LIMITS.length[0], LIMITS.length[1]);
    d.boards.pinLength = optionalNumber(b.pinLength, LIMITS.length[0], LIMITS.length[1]);
    d.boards.units = choice(b.units, d.boards.units, UNITS);

    const j = object(src.joint);
    d.joint.style = choice(j.style, d.joint.style, STYLES);
    // The lap must leave something of the board for the tails or pins: at
    // most the thinner board's thickness less 0.5 mm
    const maxLap = Math.max(0.1, (Math.min(d.boards.pinThickness, d.boards.tailThickness) - 0.5));
    d.joint.lap = number(j.lap, Math.min(d.joint.lap, maxLap), 0.1, maxLap);
    if (isValidAngle(j.angle)) {
        d.joint.angle = (j.angle.kind === 'ratio')
            ? { kind: 'ratio', ratio: j.angle.ratio }
            : { kind: 'degrees', degrees: j.angle.degrees };
    }

    const l = object(src.layout);
    const width = d.boards.width;
    d.layout.mode = choice(l.mode, d.layout.mode, LAYOUT_MODES);
    d.layout.edges = choice(l.edges, d.layout.edges, EDGE_KINDS);
    d.layout.tails = Math.round(number(l.tails, d.layout.tails, LIMITS.tails[0], LIMITS.tails[1]));
    // With tails at the edges there are at least two (the edge tails)
    if ((d.layout.edges === 'tails') && (d.layout.tails < 2)) {
        d.layout.tails = 2;
    }
    d.layout.pinWidth = number(l.pinWidth, d.layout.pinWidth, 0, width);
    d.layout.edgeWidth = number(l.edgeWidth, d.layout.edgeWidth, 0, width);
    d.layout.progression = number(l.progression, d.layout.progression, LIMITS.progression[0], LIMITS.progression[1]);
    d.layout.chisel = number(l.chisel, d.layout.chisel, LIMITS.chisel[0], LIMITS.chisel[1]);
    // (A file without the chisel's units: the design's)
    d.layout.chiselUnits = choice(l.chiselUnits, d.boards.units, UNITS);
    d.layout.symmetric = (typeof l.symmetric === 'boolean') ? l.symmetric : d.layout.symmetric;
    d.layout.elements = validElements(l.elements);
    // A custom layout needs its elements; without them, start again from equal spacing
    if ((d.layout.mode === 'custom') && (d.layout.elements === null)) {
        d.layout.mode = 'equal';
    }
    if (d.layout.mode !== 'custom') {
        d.layout.elements = null;
    }

    const e = object(src.edges);
    for (const side of ['top', 'bottom']) {
        const s = object(e[side]);
        const edge = d.edges[side];
        edge.treatment = choice(s.treatment, edge.treatment, EDGE_TREATMENTS);
        edge.mitreWidth = number(s.mitreWidth, edge.mitreWidth, LIMITS.mitre[0], LIMITS.mitre[1]);
        edge.offsetBoard = choice(s.offsetBoard, edge.offsetBoard, OFFSET_BOARDS);
        edge.offset = number(s.offset, edge.offset, LIMITS.offset[0], LIMITS.offset[1]);
    }
    // The mitres leave at least half the width for the dovetails
    for (const side of ['top', 'bottom']) {
        d.edges[side].mitreWidth = Math.min(d.edges[side].mitreWidth, width / 4);
    }

    const lid = object(src.lid);
    d.lid.enabled = (lid.enabled === true);
    d.lid.kerf = number(lid.kerf, d.lid.kerf, LIMITS.kerf[0], LIMITS.kerf[1]);
    d.lid.balance = choice(lid.balance, d.lid.balance, LID_BALANCES);
    d.lid.pin = Math.round(number(lid.pin, d.lid.pin, 1, LIMITS.tails[1]));
    d.lid.height = number(lid.height, Math.min(d.lid.height, width / 2), 1, width);
    d.lid.tails = Math.round(number(lid.tails, d.lid.tails, 1, LIMITS.tails[1]));
    const bx = object(src.box);
    d.box.corner = choice(bx.corner, d.box.corner, CORNER_KINDS);
    d.box.sides = Math.round(number(bx.sides, d.box.sides, LIMITS.sides[0], LIMITS.sides[1]));
    d.box.angle = number(bx.angle, d.box.angle, LIMITS.cornerAngle[0], LIMITS.cornerAngle[1]);
    d.box.splay = choice(bx.splay, d.box.splay, SPLAYS);
    d.box.splayAngle = number(bx.splayAngle, d.box.splayAngle, LIMITS.splay[0], LIMITS.splay[1]);

    const dbl = object(src.double);
    // (Never in the secret styles: issue 43)
    d.double.enabled = ((dbl.enabled === true) && doubleAllowed(d.joint.style));
    d.double.inlay = number(dbl.inlay, d.double.inlay, LIMITS.inlay[0], LIMITS.inlay[1]);
    // The inlay at the shoulder must leave most of the tails: at most a
    // quarter of the tail board's thickness
    d.double.inlay = Math.max(LIMITS.inlay[0], Math.min(d.double.inlay, d.boards.tailThickness / 4));

    const ex = object(src.export);
    d.export.from = choice(ex.from, d.export.from, EXPORT_FROM);
    d.export.baseline = (ex.baseline === true);
    d.export.dimensions = choice(ex.dimensions, d.export.dimensions, EXPORT_DIMENSIONS);
    d.export.page = choice(ex.page, d.export.page, EXPORT_PAGES);
    d.export.orientation = choice(ex.orientation, d.export.orientation, EXPORT_ORIENTATIONS);
    d.export.scale = choice(ex.scale, d.export.scale, EXPORT_SCALES);
    d.export.customScale = tidyScaleRatio(ex.customScale) || d.export.customScale;

    // A lid laid out on its own ends as the box does at its edges (half
    // pins, or tails) and so does the body, the two sharing the cut pin (or
    // tail).  With half pins at the edges, each part needs a tail; with
    // tails at the edges, the cut tail is one of the tails, and the lid and
    // the body each need another besides it.
    if (d.lid.enabled && (d.lid.balance === 'parts')) {
        if (d.layout.edges === 'tails') {
            d.layout.tails = Math.max(3, d.layout.tails);
            d.lid.tails = Math.min(d.lid.tails, d.layout.tails - 2);
        }
        else {
            d.layout.tails = Math.max(2, d.layout.tails);
            d.lid.tails = Math.min(d.lid.tails, d.layout.tails - 1);
        }
    }
    return d;
}

// ---------------------------------------------------------------------------
// Design files
// ---------------------------------------------------------------------------

// A problem reading a design file.  key is the key of the message (in the
// string tables) to show the user.
export class DesignFileError extends Error {
    constructor(key) {
        super(key);
        this.name = 'DesignFileError';
        this.key = key;
    }
}

// The text of a design file
export function serialiseDesign(design) {
    const d = normaliseDesign(design);
    return JSON.stringify(d, null, 2) + '\n';
}

// Brings an older version's design up to date.  (Version 1 is the first:
// nothing to do yet.  Each new version adds a step here.)
function migrate(data) {
    return data;
}

// Reads a design file's text.  Returns the design; throws a
// DesignFileError if it isn't a design this version can read.
export function parseDesign(text) {
    let data;
    try {
        data = JSON.parse(text);
    }
    catch (e) {
        throw new DesignFileError('file.error.notDesign');
    }
    if ((data === null) || (typeof data !== 'object') || (data.format !== FORMAT)) {
        throw new DesignFileError('file.error.notDesign');
    }
    if ((!isNumber(data.version)) || (data.version < 1)) {
        throw new DesignFileError('file.error.notDesign');
    }
    if (data.version > VERSION) {
        throw new DesignFileError('file.error.newer');
    }
    return normaliseDesign(migrate(data));
}
