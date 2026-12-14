// dt_joint.js
//
// The joint styles (docs/plan.md, section 3.4; docs/design.md, "Joint
// styles"): which board owns which part of the corner.  Used by the 2D
// drawing (dt_drawing.js) and the solids (dt_solids.js).  No browser
// dependencies.
//
// In the coordinates of dt_solids.js, the corner (the "joint block") is x
// from 0 to the tail board's thickness and y from 0 to the pin board's
// thickness, x = 0 being the tail board's outside face and y = 0 the pin
// board's.  In it:
//
//   through       the tails run right through the pin board (y from 0)
//                 and the pins right through the tail board (x from 0).
//   lapped        (half-blind) the pin board keeps a lap on its outside
//                 face (y < lap) that hides the tails: the tail board stops
//                 at y = lap and the tails run from there.  The pins still
//                 show on the tail board's outside face.
//   secretLap     (blind lap) as lapped, and the tail board keeps a lap on
//                 its outside face too (x < lap, behind the pin board's
//                 lap) that hides the pins.  Only the end grain of the pin
//                 board's lap shows, as a thin line on the tail board's face.
//   secretMitre   (full-blind) both boards keep laps, which meet in a mitre
//                 (from the outside corner to the inside corner), as do the
//                 edge pins (or tails): the joint looks like a plain mitre
//                 from outside and from the edges.
//
// The end line (where the layout is measured) is where the tail board's
// end meets the pin board: y = 0 for through dovetails, y = lap otherwise.

// The joint's dimensions for a design:
//   endLine    y of the end line
//   tailLap    the tail board's lap (x < tailLap is solid tail board)
//   mitre      true if the laps and edges are mitred
export function jointShape(design) {
    const style = design.joint.style;
    const lap = (style === 'through') ? 0 : design.joint.lap;
    return {
        style,
        endLine: lap,
        tailLap: ((style === 'secretLap') || (style === 'secretMitre')) ? lap : 0,
        mitre: (style === 'secretMitre'),
    };
}

// Which board's end grain shows on each outside face:
//   tailsOnPinFace     the tails' end grain shows on the pin board's face
//   pinsOnTailFace     the pins' end grain shows on the tail board's face
//   lapOnTailFace      the pin board's lap shows (end grain) along the
//                      tail board's face, as a strip lap wide
export function visibleEndGrain(design) {
    const style = design.joint.style;
    return {
        tailsOnPinFace: (style === 'through'),
        pinsOnTailFace: ((style === 'through') || (style === 'lapped')),
        lapOnTailFace: ((style === 'lapped') || (style === 'secretLap')),
    };
}

// The joint block's cross-section on the top (or bottom) edge, where the
// element at the edge (a pin or a tail) is cut: { pin: [polygons], tail:
// [polygons] }, each polygon a list of [x, y] points.
export function edgeSection(design, edgeKind) {
    const { tailThickness: tt, pinThickness: tp } = design.boards;
    const { style, endLine, tailLap } = jointShape(design);
    const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const result = { pin: [], tail: [] };
    if (style === 'secretMitre') {
        // A mitre from the outside corner to the inside corner
        result.pin.push([[0, 0], [tt, 0], [tt, tp]]);
        result.tail.push([[0, 0], [tt, tp], [0, tp]]);
        return result;
    }
    // The pin board's lap
    if (endLine > 0) {
        result.pin.push(rect(0, 0, tt, endLine));
    }
    // The tail board's lap
    if (tailLap > 0) {
        result.tail.push(rect(0, endLine, tailLap, tp));
    }
    // The rest belongs to whichever is at the edge
    result[edgeKind].push(rect(tailLap, endLine, tt, tp));
    return result;
}
