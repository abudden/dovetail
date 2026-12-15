// dt_units.js
//
// Lengths shown (and typed) in the design's units (issue 38): millimetres,
// the default, or inches.  The design itself is always in millimetres (as
// is everything inside the program: the layout, the drawings and the
// files' geometry); only what the user sees and types is converted, here.
//
// Inches are shown as fractions where they are exact to 1/64" (as on a
// rule: "4 15/16"), otherwise as decimals; they can be typed either way
// ("1.5", "1 1/2", "1-1/2", "3/4").  Any length box takes a unit after the
// length, whatever the box's units ("1 1/4"" in a millimetre box, "6 mm"
// in an inch box).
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

// (Issue 66) A length the user typed (mm), with its unit, as its box shows
// it: in millimetres, to as many places as it has, up to the box's
// decimals, but at least one ("6.35 mm" for a 1/4" chisel, "6.0 mm" for
// a 6 mm one); in inches, as lengthText
export function enteredLengthText(mm, units, decimals) {
    if (units === 'in') {
        return lengthText(mm, units);
    }
    const shown = String(Number(mm.toFixed(decimals)));
    const places = shown.includes('.') ? (shown.length - shown.indexOf('.') - 1) : 0;
    return t('length.mm', { value: formatNumber(mm, Math.max(1, places)) });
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

// The units that can be typed after a length (any box, whatever its
// units: "1 1/4"" in a millimetre box is 31.75 mm, "6 mm" in an inch box
// is 0.236"), and how many millimetres each is
const TYPED_UNITS = [
    { pattern: /(millimetres?|millimeters?|mm)$/i, mm: 1 },
    { pattern: /(centimetres?|centimeters?|cm)$/i, mm: 10 },
    { pattern: /(inches|inch|in|\u2033|''|")$/i, mm: MM_PER_INCH },
];

// A length converted from what was typed, without the conversion's
// rounding error (4 1/4" is 107.95 mm, not 107.94999999999999), so that
// it is saved as typed: to a millionth of a micrometre
function clean(mm) {
    return Math.round(mm * 1e9) / 1e9;
}

// Reads a length typed in a box shown in the given units: a decimal or a
// fraction ("1 1/2", "1-1/2", "3/4"), optionally followed by a unit
// (mm, cm, in, ", ...) which then wins over the box's.  The length in
// millimetres, or NaN if it isn't one
export function parseLength(text, units) {
    let s = String(text).trim();
    // The unit typed, or the box's
    let factor = (units === 'in') ? MM_PER_INCH : 1;
    for (const typed of TYPED_UNITS) {
        if (typed.pattern.test(s)) {
            s = s.replace(typed.pattern, '').trim();
            factor = typed.mm;
            break;
        }
    }
    if (s === '') {
        return NaN;
    }
    // A decimal
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) {
        return clean(Number(s) * factor);
    }
    // A fraction, with a whole number before it (after a space or a hyphen)
    const m = /^(?:(\d+)(?:\s+|-))?(\d+)\s*\/\s*(\d+)$/.exec(s);
    if (m) {
        const whole = (m[1] === undefined) ? 0 : Number(m[1]);
        const denominator = Number(m[3]);
        if (denominator === 0) {
            return NaN;
        }
        return clean((whole + (Number(m[2]) / denominator)) * factor);
    }
    return NaN;
}

// A length (mm) moved one step up (direction 1) or down (-1) by the
// arrow keys in a length box: to the next whole millimetre, or in inches
// the next 1/16" (as a rule is marked)
export function stepLength(mm, units, direction) {
    const step = (units === 'in') ? (MM_PER_INCH / 16) : 1;
    const steps = mm / step;
    // (From a value on a mark, a whole step; from between marks, to the
    // next mark that way)
    const next = (direction > 0) ? (Math.floor(steps + 1e-9) + 1) : (Math.ceil(steps - 1e-9) - 1);
    return next * step;
}

// The text shown in a box for a length (mm) in the given units: a plain
// number in millimetres (to decimals places, "." as the decimal point
// whatever the language, as typed), inchText in inches
export function boxText(mm, units, decimals = 2) {
    if (units === 'in') {
        return inchText(toUnits(mm, units), 3);
    }
    return String(Number(mm.toFixed(decimals)));
}

// Makes a box suit lengths: a text box (not a number box, which won't
// take a fraction or a unit), with a keyboard on phones that has them
export function suitBox(input) {
    if (input.type !== 'text') {
        input.type = 'text';
    }
    input.inputMode = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
}
