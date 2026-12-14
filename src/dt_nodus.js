// dt_nodus.js
//
// The entry point Nodus Draw uses to open Dovetail Designer design files.
// Nodus depends on this repository as an npm
// package (package.json's "exports": "dovetail-designer/nodus" is this
// file) and calls only what is exported here, so that the rest of Dovetail
// Designer can be reorganised freely: as long as these functions keep
// their shape, Nodus keeps working, and a newer Dovetail Designer (a new
// file version, a better drawing) reaches Nodus by updating the commit it
// is pinned to.
//
// A design opens in Nodus exactly as if it had been exported from here as
// a Nodus SVG and that file opened: the text is read by parseDesign() (the
// same checks, defaults and migrations as File > Open here) and drawn by
// nodusSvg() (the same drawing as the Nodus SVG export).  No browser
// dependencies: it runs in Node.js too (Nodus's command line, the tests).

import { FORMAT, VERSION, DesignFileError, parseDesign } from './dt_model.js';
import { nodusSvg } from './dt_export_svg.js';

// The design file format this version reads and writes: its name (the
// "format" field) and the newest version it reads
export const DESIGN_FORMAT = FORMAT;
export const DESIGN_VERSION = VERSION;

// The error thrown for a file that isn't a design this version can read.
// Its `key` says why:
//   'file.error.notDesign' - not a Dovetail Designer design at all (or
//                            unreadable JSON, or a missing/invalid version)
//   'file.error.newer'     - a design from a newer Dovetail Designer
export { DesignFileError };

// True if `text` looks like a Dovetail Designer design file: JSON whose
// "format" is "dovetail-designer".  (Only the format is looked at, so that
// a design from a newer version is still recognised, and then refused with
// 'file.error.newer' rather than taken for some other kind of file.)
export function isDesignFile(text) {
    let data;
    try {
        data = JSON.parse(text);
    }
    catch (e) {
        return false;
    }
    return ((data !== null) && (typeof data === 'object') && (data.format === FORMAT));
}

// A design file's text as a Nodus SVG file's text: what the Nodus SVG
// export would write for it.  Throws a DesignFileError if it isn't a
// design this version can read.
export function designToNodusSvg(text) {
    const design = parseDesign(text);
    return nodusSvg(design);
}
