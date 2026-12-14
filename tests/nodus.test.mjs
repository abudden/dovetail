// Unit tests of the entry point Nodus Draw uses (src/dt_nodus.js): it
// recognises design files and draws them exactly as the Nodus SVG export
// does
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { defaultDesign, normaliseDesign, serialiseDesign, VERSION } from '../src/dt_model.js';
import { nodusSvg } from '../src/dt_export_svg.js';
import { isDesignFile, designToNodusSvg, DesignFileError, DESIGN_FORMAT, DESIGN_VERSION } from '../src/dt_nodus.js';

test('a saved design is recognised; other JSON and text are not', () => {
    assert.equal(isDesignFile(serialiseDesign(defaultDesign())), true);
    assert.equal(isDesignFile('{"format": "something-else", "version": 1}'), false);
    assert.equal(isDesignFile('[1, 2, 3]'), false);
    assert.equal(isDesignFile('null'), false);
    assert.equal(isDesignFile('not JSON'), false);
    // A newer version is still recognised (and then refused when opened)
    assert.equal(isDesignFile(JSON.stringify({ format: DESIGN_FORMAT, version: DESIGN_VERSION + 1 })), true);
});

test('a design file is drawn exactly as the Nodus SVG export draws the design', () => {
    const design = defaultDesign();
    design.name = 'Tea caddy';
    design.units = 'in';
    const text = serialiseDesign(design);
    assert.equal(designToNodusSvg(text), nodusSvg(normaliseDesign(design)));
    assert.match(designToNodusSvg(text), /<svg [^>]*xmlns:nodus="urn:nodus-draw:1"/);
});

test('only the fields that differ from the defaults are needed', () => {
    const svg = designToNodusSvg(JSON.stringify({ format: DESIGN_FORMAT, version: 1 }));
    assert.equal(svg, nodusSvg(normaliseDesign(defaultDesign())));
});

test('a file that is not a design, or is from a newer version, is refused with the reason', () => {
    const refused = (text, key) => assert.throws(() => designToNodusSvg(text), (e) => ((e instanceof DesignFileError) && (e.key === key)));
    refused('not JSON', 'file.error.notDesign');
    refused('{"format": "something-else", "version": 1}', 'file.error.notDesign');
    refused(JSON.stringify({ format: DESIGN_FORMAT, version: VERSION + 1 }), 'file.error.newer');
});
