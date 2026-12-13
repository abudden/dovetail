// Unit tests of dovetail angles (src/dt_angles.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { ratioToDegrees, degreesToRatio, angleDegrees, angleSlope, isValidAngle } from '../src/dt_angles.js';

const close = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);

test('ratios and degrees convert both ways', () => {
    close(ratioToDegrees(7), 8.130102354155978);
    close(ratioToDegrees(6), 9.462322208025617);
    close(ratioToDegrees(8), 7.125016348901798);
    for (const r of [3, 6, 7, 8, 12.5]) {
        close(degreesToRatio(ratioToDegrees(r)), r);
    }
});

test('slope is sideways movement per mm along the tail', () => {
    close(angleSlope({ kind: 'ratio', ratio: 7 }), 1 / 7);
    close(angleSlope({ kind: 'degrees', degrees: 45 }), 1);
    close(angleDegrees({ kind: 'degrees', degrees: 10 }), 10);
});

test('angles are validated', () => {
    assert.ok(isValidAngle({ kind: 'ratio', ratio: 7 }));
    assert.ok(isValidAngle({ kind: 'degrees', degrees: 14 }));
    assert.ok(!isValidAngle({ kind: 'ratio', ratio: 0 }));
    assert.ok(!isValidAngle({ kind: 'ratio', ratio: 100 }));   // under 1°
    assert.ok(!isValidAngle({ kind: 'degrees', degrees: 60 }));
    assert.ok(!isValidAngle({ kind: 'degrees', degrees: NaN }));
    assert.ok(!isValidAngle({ kind: 'slope', slope: 0.1 }));
    assert.ok(!isValidAngle(null));
});
