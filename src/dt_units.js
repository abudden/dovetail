// dt_units.js
//
// Lengths shown (and typed) in the design's units (issue 38): millimetres,
// the default, or inches.  The design itself is always in millimetres (as
// is everything inside the program: the layout, the drawings and the
// files' geometry); only what the user sees and types is converted, here.
//
// Inches are shown as fractions where they are exact to 1/64" (as on a
// rule: "4 15/16"), otherwise as decimals; they can be typed either way
// ("1.5", "1 1/2", "1-1/2", "3/4", with or without a trailing ").
//
// Metric is always the default (AGENTS.md): a new design, and Reset to
// defaults, are in millimetres.  No browser dependencies.

import { t, formatNumber } from './dt_i18n.js';

export const MM_PER_INCH = 25.4;

// The finest fraction of an inch shown as a fraction
const FINEST = 64;

// A length (mm) in the given units (a number)
export function toUnits(mm, units) {
    return (units === 'in') ? (mm / MM_PER_INCH) : mm;
}

// A number in the given units as millimetres
export function fromUnits(value, units) {
    return (units === 'in') ? (value * MM_PER_INCH) : value;
}

// Inches as text without the inch mark: a fraction (to 1/64") if it is
// one, to within 0.0005", otherwise a decimal (to decimals places,
// without trailing zeros)
export function inchText(inches, decimals = 3) {
    const negative = (inches < 0);
    const value = Math.abs(inches);
    const sixtyFourths = Math.round(value * FINEST);
    let text;
    if (Math.abs(value - (sixtyFourths / FINEST)) < 0.0005) {
        // Whole inches and the fraction, in its lowest terms
        const whole = Math.floor(sixtyFourths / FINEST);
        let numerator = sixtyFourths - (whole * FINEST);
        let denominator = FINEST;
        while ((numerator > 0) && ((numerator % 2) === 0)) {
            numerator /= 2;
            denominator /= 2;
        }
        if (numerator === 0) {
            text = String(whole);
        }
        else if (whole === 0) {
            text = `${numerator}/${denominator}`;
        }
        else {
            text = `${whole} ${numerator}/${denominator}`;
        }
    }
    else {
        text = String(Number(value.toFixed(decimals)));
    }
    return (negative && (text !== '0')) ? ('-' + text) : text;
}

// A length (mm) as a number in the design's units, without the unit:
// millimetres to decimals places (as formatNumber), inches as inchText
export function lengthNumber(mm, units, decimals = 1) {
    if (units === 'in') {
        return inchText(toUnits(mm, units));
    }
    return formatNumber(mm, decimals);
}

// A length (mm) with its unit: "12.0 mm" or "1/2""
export function lengthText(mm, units, decimals = 1) {
    if (units === 'in') {
        return t('length.in', { value: lengthNumber(mm, units, decimals) });
    }
    return t('length.mm', { value: lengthNumber(mm, units, decimals) });
}

// The unit's short name, as shown beside a box
export function unitLabel(units) {
    return (units === 'in') ? t('unit.in') : t('unit.mm');
}

// The units' name as a word, for a drawing's description or the marking
// list's title ("millimetres", "inches")
export function unitsName(units) {
    return (units === 'in') ? t('units.inches') : t('units.millimetres');
}

// Reads a length typed in the given units: millimetres or inches,
// decimals or (in inches) fractions.  The length in millimetres, or NaN
// if it isn't one
export function parseLength(text, units) {
    let s = String(text).trim();
    if (units !== 'in') {
        return (s === '') ? NaN : Number(s);
    }
    // An inch mark (or two primes) at the end is allowed
    s = s.replace(/(″|''|"|in)$/i, '').trim();
    if (s === '') {
        return NaN;
    }
    // A decimal
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) {
        return fromUnits(Number(s), units);
    }
    // A fraction, with whole inches before it (after a space or a hyphen)
    const m = /^(?:(\d+)(?:\s+|-))?(\d+)\s*\/\s*(\d+)$/.exec(s);
    if (m) {
        const whole = (m[1] === undefined) ? 0 : Number(m[1]);
        const denominator = Number(m[3]);
        if (denominator === 0) {
            return NaN;
        }
        return fromUnits(whole + (Number(m[2]) / denominator), units);
    }
    return NaN;
}

// The text shown in a box for a length (mm) in the given units: a plain
// number in millimetres (to decimals places, as typed: number boxes use
// "." whatever the language), inchText in inches (finer than elsewhere: a
// box holds what was typed)
export function boxText(mm, units, decimals = 2) {
    if (units === 'in') {
        return inchText(toUnits(mm, units), 4);
    }
    return String(Number(mm.toFixed(decimals)));
}

// Makes a number box suit the units: a number box in millimetres (with its
// spinner), a text box in inches (so that fractions can be typed)
export function suitBox(input, units) {
    const type = (units === 'in') ? 'text' : 'number';
    if (input.type !== type) {
        input.type = type;
    }
    // (A phone's number keyboard has no "/" or space)
    input.inputMode = (units === 'in') ? 'text' : 'decimal';
}
