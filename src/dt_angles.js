// dt_angles.js
//
// Dovetail angles.  Woodworkers usually give the angle as a ratio, "1 in n"
// (1:6, 1:7, 1:8): the side of a tail moves sideways by 1 mm for every n mm
// along it.  It can also be given in degrees, measured from the line along
// the tail (so 1:7 is about 8.13°).
//
// An angle is stored in a design as one of:
//     { kind: 'ratio', ratio: 7 }        1:7
//     { kind: 'degrees', degrees: 10 }   10°
// and everything else works from its slope: how far the side of a tail
// moves sideways per millimetre along the tail (1 / 7 for 1:7).
//
// No browser dependencies.

// The standard ratios offered in the user interface
export const STANDARD_RATIOS = [6, 7, 8];

// Limits on an angle, so that a design always makes sense: between about
// 1:40 (1.4°) and 1:1.2 (40°)
export const MIN_DEGREES = 1;
export const MAX_DEGREES = 40;

// Degrees for a ratio 1:n
export function ratioToDegrees(ratio) {
    return (Math.atan(1 / ratio) * 180) / Math.PI;
}

// The ratio n (of 1:n) for an angle in degrees
export function degreesToRatio(degrees) {
    return 1 / Math.tan((degrees * Math.PI) / 180);
}

// The angle in degrees, whichever way it is given
export function angleDegrees(angle) {
    if (angle.kind === 'ratio') {
        return ratioToDegrees(angle.ratio);
    }
    return angle.degrees;
}

// How far (mm) a side moves sideways per mm along the tail
export function angleSlope(angle) {
    return Math.tan((angleDegrees(angle) * Math.PI) / 180);
}

// True if the angle is a valid description within the limits
export function isValidAngle(angle) {
    if ((angle === null) || (typeof angle !== 'object')) {
        return false;
    }
    let degrees;
    if (angle.kind === 'ratio') {
        if ((typeof angle.ratio !== 'number') || (!Number.isFinite(angle.ratio)) || (angle.ratio <= 0)) {
            return false;
        }
        degrees = ratioToDegrees(angle.ratio);
    }
    else if (angle.kind === 'degrees') {
        if ((typeof angle.degrees !== 'number') || (!Number.isFinite(angle.degrees))) {
            return false;
        }
        degrees = angle.degrees;
    }
    else {
        return false;
    }
    return (degrees >= MIN_DEGREES) && (degrees <= MAX_DEGREES);
}
