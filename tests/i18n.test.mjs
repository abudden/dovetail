// Unit tests of the internationalisation module (src/dt_i18n.js), and a
// check that the string table and the code agree: every key the code uses
// exists in the reference (en-GB) table, and every key in the table is used.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { t, setLocale, getLocale, addLocale, hasString, formatNumber, REFERENCE_LOCALE } from '../src/dt_i18n.js';
import EN_GB from '../src/strings/en-GB.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, '..', 'src');

// Every .js file in src/ (recursively), except the string tables and src/vendor/
function sourceFiles(directory) {
    let files = [];
    for (const name of readdirSync(directory)) {
        const full = path.join(directory, name);
        if (statSync(full).isDirectory()) {
            // Not the string tables, nor third-party code
            if ((name !== 'strings') && (name !== 'vendor')) {
                files = files.concat(sourceFiles(full));
            }
        }
        else if (name.endsWith('.js')) {
            files.push(full);
        }
    }
    return files;
}

// The string keys used in the code: the first argument of t('...'), and
// any string literal that looks like a key (e.g. a key passed to a helper
// such as addButton(name, 'toolbar.fullWindow', ...)).  A key is a quoted
// word of letters and digits with at least one dot, whose first part is
// one of the table's groups.
function usedKeys() {
    const groups = new Set(Object.keys(EN_GB).map((k) => k.split('.')[0]));
    const keys = new Set();
    for (const file of sourceFiles(src)) {
        const text = readFileSync(file, 'utf-8');
        for (const m of text.matchAll(/'([A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)+)'/g)) {
            if (groups.has(m[1].split('.')[0])) {
                keys.add(m[1]);
            }
        }
    }
    return keys;
}

test('every key used in the code has text', () => {
    const missing = [...usedKeys()].filter((k) => !hasString(k));
    assert.deepEqual(missing, []);
});

test('every key in the table is used', () => {
    const used = usedKeys();
    const unused = Object.keys(EN_GB).filter((k) => !used.has(k));
    assert.deepEqual(unused, []);
});

test('t() looks up text and fills in placeholders', () => {
    assert.equal(t('toolbar.fullScreen'), 'Fill the screen');
    assert.equal(t('app.failed', { message: 'oops' }), 'Sorry, Dovetail Designer couldn\'t be started: oops');
    // A placeholder without a parameter is left alone
    assert.match(t('app.failed'), /\{message\}$/);
});

test('t() shows an unknown key as itself', () => {
    const warn = console.warn;
    const warnings = [];
    console.warn = (m) => warnings.push(m);
    try {
        assert.equal(t('no.such.key'), 'no.such.key');
        assert.equal(t('no.such.key'), 'no.such.key');
    }
    finally {
        console.warn = warn;
    }
    // Reported once only
    assert.equal(warnings.length, 1);
});

test('other locales fall back to the reference table', () => {
    addLocale('test-XX', { 'toolbar.fullScreen': 'FULL SCREEN' });
    try {
        assert.equal(setLocale('test-XX'), 'test-XX');
        assert.equal(t('toolbar.fullScreen'), 'FULL SCREEN');
        assert.equal(t('toolbar.fullWindow'), EN_GB['toolbar.fullWindow']);
        // An unknown locale gives the reference one
        assert.equal(setLocale('zz-ZZ'), REFERENCE_LOCALE);
        assert.equal(getLocale(), REFERENCE_LOCALE);
    }
    finally {
        setLocale(REFERENCE_LOCALE);
    }
});

test('numbers are formatted for the locale', () => {
    assert.equal(formatNumber(1234.56, 1), '1,234.6');
    assert.equal(formatNumber(2, 0), '2');
    assert.equal(formatNumber(0.5), '0.5');
});
