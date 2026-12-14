// dt_names.js
//
// Names of things in the user's language: a dovetail angle ("1:7"), a pin
// or tail ("Pin 2").  Used by the layout strip and the exports.  No browser
// dependencies.

import { t, formatNumber } from './dt_i18n.js';
import { lengthText } from './dt_units.js';
import { angleDegrees, STANDARD_RATIOS } from './dt_angles.js';

// A short description of the angle: "1:7" or "10°"
export function angleText(angle) {
    if (angle.kind === 'ratio') {
        return t('angle.ratio', { ratio: formatNumber(angle.ratio, STANDARD_RATIOS.includes(angle.ratio) ? 0 : 1) });
    }
    return t('angle.degrees', { degrees: formatNumber(angleDegrees(angle), 1) });
}

// The name of a layout element: "Pin 2", "Tail 1 (at the edge)"
export function elementName(elements, index) {
    const kind = elements[index].kind;
    let n = 0;
    for (let i = 0; i <= index; i++) {
        if (elements[i].kind === kind) {
            n += 1;
        }
    }
    const name = t((kind === 'pin') ? 'strip.pin' : 'strip.tail', { n });
    if ((index === 0) || (index === (elements.length - 1))) {
        return t('strip.atEdge', { name });
    }
    return name;
}


// A layout warning (dt_layout.js) as text, its numbers (all lengths, in
// millimetres) formatted with their units: the design's (issue 38), except
// that the chisel warning gives the pin's width and the chisel's in the
// chisel's own units, so that they can be compared
export function warningText(warning, design) {
    const units = (warning.key === 'layout.warning.chisel') ? design.layout.chiselUnits : design.boards.units;
    const params = {};
    for (const [name, value] of Object.entries(warning.params || {})) {
        params[name] = (typeof value === 'number') ? lengthText(value, units, 1) : value;
    }
    return t(warning.key, params);
}

// The name of a joint style
export function styleName(style) {
    const keys = {
        through: 'joint.style.through',
        lapped: 'joint.style.lapped',
        secretLap: 'joint.style.secretLap',
        secretMitre: 'joint.style.secretMitre',
    };
    return t(keys[style]);
}
