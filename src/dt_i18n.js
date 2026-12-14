// dt_i18n.js
//
// Internationalisation: every piece of text the application shows is looked
// up here by a key, rather than being written into the code, so that the
// application can be translated by adding a table of strings
// (src/strings/<locale>.js) without changing any code.
//
//     t('toolbar.fullScreen')                       -> 'Fill the screen'
//     t('app.failed', { message: 'out of memory' }) -> text with {message} filled in
//
// UK English (en-GB) is the reference table: a key missing from another
// table falls back to it, and a key missing from it is shown as the key
// itself (so that the mistake is visible, and tests/i18n.test.mjs catches
// it before it gets that far).
//
// This module has no browser dependencies, so it can be unit-tested in
// Node.js.

import EN_GB from './strings/en-GB.js';

// The reference locale: all keys must exist in its table
export const REFERENCE_LOCALE = 'en-GB';

// The tables of strings, by locale (BCP 47 language tag)
const TABLES = new Map([[REFERENCE_LOCALE, EN_GB]]);

// The locale in use, and its table
let currentLocale = REFERENCE_LOCALE;
let currentTable = EN_GB;

// Keys already reported as missing (each is reported once)
const reported = new Set();

// Adds (or replaces) the table of strings for a locale
export function addLocale(locale, table) {
    TABLES.set(locale, table);
}

// The locales that have tables
export function availableLocales() {
    return Array.from(TABLES.keys());
}

// Chooses the locale to use.  An unknown locale falls back to the
// reference one.  Returns the locale actually chosen.
export function setLocale(locale) {
    if (TABLES.has(locale)) {
        currentLocale = locale;
    }
    else {
        currentLocale = REFERENCE_LOCALE;
    }
    currentTable = TABLES.get(currentLocale);
    return currentLocale;
}

export function getLocale() {
    return currentLocale;
}

// True if the key exists in the reference table
export function hasString(key) {
    return Object.prototype.hasOwnProperty.call(EN_GB, key);
}

// The text for a key, with any {name} placeholders replaced by params.name.
// A placeholder with no matching parameter is left as it is.
export function t(key, params = {}) {
    let text;
    if (Object.prototype.hasOwnProperty.call(currentTable, key)) {
        text = currentTable[key];
    }
    else if (hasString(key)) {
        text = EN_GB[key];
    }
    else {
        if (!reported.has(key)) {
            reported.add(key);
            console.warn('Dovetail Designer: no text for "' + key + '"');
        }
        return key;
    }
    return text.replace(/\{([A-Za-z0-9_]+)\}/g, (match, name) => (
        Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
    ));
}

// A number formatted for the current locale (e.g. "1,234.5" in en-GB),
// with the given number of decimal places.  Dimensions are always in
// millimetres, so no unit conversion is done here.
export function formatNumber(value, decimals = 1) {
    return new Intl.NumberFormat(currentLocale, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
    }).format(value);
}
