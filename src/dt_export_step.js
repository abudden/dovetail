// dt_export_step.js
//
// Writes the boards as a STEP file (ISO 10303-21, application protocol
// AP214, "automotive design", which CAD programs commonly read): an
// assembly with one part per board, each part one or more solids
// (MANIFOLD_SOLID_BREP) with flat faces, coloured as in the 3D view (the
// end grain darker).  Millimetres.
//
// The solids come from dt_solids.js, and their faces from dt_brep.js; this
// module only writes the file.  No browser dependencies.

import { planarFaces } from './dt_brep.js';
import { solidsFor } from './dt_solids.js';
import { woodColours } from './dt_colours.js';
import { t } from './dt_i18n.js';

// How close to the grain an end-grain face's normal is (the cosine of the
// angle between them), as in the 3D view
const END_GRAIN_COSINE = 0.9;

// ---------------------------------------------------------------------------
// Writing values

// A real number as STEP writes it: always with a decimal point
// (e.g. "12.", "-0.5", "1.E-07")
export function stepReal(x) {
    if (!Number.isFinite(x) || (Math.abs(x) < 1e-12)) {
        return '0.';
    }
    // 15 significant figures: as precise as a double, without the noise
    let text = String(Number(x.toPrecision(15)));
    let exponent = '';
    const e = text.indexOf('e');
    if (e >= 0) {
        exponent = 'E' + text.slice(e + 1).replace('+', '');
        text = text.slice(0, e);
    }
    if (!text.includes('.')) {
        text += '.';
    }
    return text + exponent;
}

// A string as STEP writes it: in single quotes, with quotes doubled,
// backslashes doubled, and characters that aren't printable ASCII written
// as \X2\hhhh\X0\ (UTF-16)
export function stepString(text) {
    let result = '';
    for (const ch of String(text)) {
        const code = ch.codePointAt(0);
        if (ch === '\'') {
            result += '\'\'';
        }
        else if (ch === '\\') {
            result += '\\\\';
        }
        else if ((code >= 32) && (code < 127)) {
            result += ch;
        }
        else {
            // (Characters beyond the first 65536 take two UTF-16 units)
            const units = [];
            for (let i = 0; i < ch.length; i++) {
                units.push(ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0'));
            }
            result += '\\X2\\' + units.join('') + '\\X0\\';
        }
    }
    return '\'' + result + '\'';
}

// A colour '#rrggbb' as fractions [r, g, b]
function rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// ---------------------------------------------------------------------------

// The entities of the file, numbered as they are added
class Entities {
    constructor() {
        this.lines = [];
    }

    // Adds an entity (its text after "#n="), returning its reference "#n"
    add(text) {
        this.lines.push(text);
        return '#' + String(this.lines.length);
    }

    text() {
        return this.lines.map((line, i) => ('#' + String(i + 1) + '=' + line + ';')).join('\n');
    }
}

const list = (items) => ('(' + items.join(',') + ')');
const point = (p) => list(p.map(stepReal));

// The STEP file.
//   name: the assembly's name (and the file's)
//   fileName: the file's name, for its header
//   parts: [{ name, colour ('#rrggbb'), endColour, grain ([x, y, z]),
//             solids: [{ positions, indices }] }] (each solid one piece:
//             positions x, y, z per vertex, indices three per triangle)
//   timestamp: the time written, as ISO 8601 text (e.g. "2026-12-13T10:00:00")
//   software: the program's name, for the header
export function stepFile({ name, fileName, parts, timestamp, software }) {
    const e = new Entities();

    // ---- Contexts and units ----
    const application = e.add('APPLICATION_CONTEXT(\'core data for automotive mechanical design processes\')');
    e.add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${application})`);
    const productContext = e.add(`PRODUCT_CONTEXT('',${application},'mechanical')`);
    const definitionContext = e.add(`PRODUCT_DEFINITION_CONTEXT('part definition',${application},'design')`);
    const millimetre = e.add('(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))');
    const radian = e.add('(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))');
    const steradian = e.add('(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())');
    const uncertainty = e.add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-06),${millimetre},'distance_accuracy_value','confusion accuracy')`);
    const context = e.add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${uncertainty}))`
        + `GLOBAL_UNIT_ASSIGNED_CONTEXT((${millimetre},${radian},${steradian}))REPRESENTATION_CONTEXT('','3D'))`);

    // The origin, as a placement (each representation gets its own)
    const placement = () => {
        const origin = e.add(`CARTESIAN_POINT('',${point([0, 0, 0])})`);
        const z = e.add(`DIRECTION('',${point([0, 0, 1])})`);
        const x = e.add(`DIRECTION('',${point([1, 0, 0])})`);
        return e.add(`AXIS2_PLACEMENT_3D('',${origin},${z},${x})`);
    };

    // A product (the assembly or a part) and its shape's definition
    const product = (productName) => {
        const p = e.add(`PRODUCT(${stepString(productName)},${stepString(productName)},'',(${productContext}))`);
        e.add(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${p}))`);
        const formation = e.add(`PRODUCT_DEFINITION_FORMATION('','',${p})`);
        const definition = e.add(`PRODUCT_DEFINITION('design','',${formation},${definitionContext})`);
        const shape = e.add(`PRODUCT_DEFINITION_SHAPE('','',${definition})`);
        return { definition, shape };
    };

    // ---- The assembly ----
    const assembly = product(name);
    const assemblyPlacement = placement();
    const assemblyShape = e.add(`SHAPE_REPRESENTATION(${stepString(name)},(${assemblyPlacement}),${context})`);
    e.add(`SHAPE_DEFINITION_REPRESENTATION(${assembly.shape},${assemblyShape})`);

    // Colours: one presentation style per colour
    const styles = new Map();
    const style = (hex) => {
        if (!styles.has(hex)) {
            const [r, g, b] = rgb(hex);
            const colour = e.add(`COLOUR_RGB('',${stepReal(r)},${stepReal(g)},${stepReal(b)})`);
            const fillColour = e.add(`FILL_AREA_STYLE_COLOUR('',${colour})`);
            const fill = e.add(`FILL_AREA_STYLE('',(${fillColour}))`);
            const area = e.add(`SURFACE_STYLE_FILL_AREA(${fill})`);
            const side = e.add(`SURFACE_SIDE_STYLE('',(${area}))`);
            const usage = e.add(`SURFACE_STYLE_USAGE(.BOTH.,${side})`);
            styles.set(hex, e.add(`PRESENTATION_STYLE_ASSIGNMENT((${usage}))`));
        }
        return styles.get(hex);
    };
    const styled = [];

    // ---- The parts ----
    parts.forEach((part, index) => {
        const breps = [];
        for (const solid of part.solids) {
            const { brep, endFaces } = writeSolid(e, solid, part.name, part.grain);
            breps.push(brep);
            styled.push(e.add(`STYLED_ITEM('color',(${style(part.colour)}),${brep})`));
            for (const face of endFaces) {
                styled.push(e.add(`STYLED_ITEM('color',(${style(part.endColour)}),${face})`));
            }
        }
        const p = product(part.name);
        const partPlacement = placement();
        const representation = e.add(`ADVANCED_BREP_SHAPE_REPRESENTATION(${stepString(part.name)},(${breps.join(',')},${partPlacement}),${context})`);
        e.add(`SHAPE_DEFINITION_REPRESENTATION(${p.shape},${representation})`);
        // The part in the assembly, where it is (no move)
        const usage = e.add(`NEXT_ASSEMBLY_USAGE_OCCURRENCE(${stepString(String(index + 1))},${stepString(part.name)},'',${assembly.definition},${p.definition},$)`);
        const usageShape = e.add(`PRODUCT_DEFINITION_SHAPE('','',${usage})`);
        const transformation = e.add(`ITEM_DEFINED_TRANSFORMATION('','',${partPlacement},${assemblyPlacement})`);
        const relationship = e.add(`(REPRESENTATION_RELATIONSHIP('','',${representation},${assemblyShape})`
            + `REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(${transformation})SHAPE_REPRESENTATION_RELATIONSHIP())`);
        e.add(`CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(${relationship},${usageShape})`);
    });
    if (styled.length > 0) {
        e.add(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${styled.join(',')}),${context})`);
    }

    const header = [
        'ISO-10303-21;',
        'HEADER;',
        `FILE_DESCRIPTION((${stepString(name)}),'2;1');`,
        `FILE_NAME(${stepString(fileName)},${stepString(timestamp)},(''),(''),${stepString(software)},${stepString(software)},'');`,
        'FILE_SCHEMA((\'AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }\'));',
        'ENDSEC;',
        'DATA;',
    ];
    return header.join('\n') + '\n' + e.text() + '\nENDSEC;\nEND-ISO-10303-21;\n';
}

// Writes one solid (one piece) as a MANIFOLD_SOLID_BREP of flat faces.
// Returns { brep, endFaces } (the references of the solid and of its faces
// across the grain).
function writeSolid(e, solid, name, direction) {
    const { points, faces } = planarFaces(solid.positions, solid.indices);
    const size = Math.hypot(...direction);
    const grain = direction.map((c) => (c / size));
    // The vertices, as they are used
    const vertices = new Map();
    const vertex = (v) => {
        if (!vertices.has(v)) {
            const p = e.add(`CARTESIAN_POINT('',${point(points[v])})`);
            vertices.set(v, e.add(`VERTEX_POINT('',${p})`));
        }
        return vertices.get(v);
    };
    // The edges: each written once (from its lower-numbered vertex), and
    // used forwards by one face and backwards by the other
    const edges = new Map();
    const edge = (a, b) => {
        const [from, to] = (a < b) ? [a, b] : [b, a];
        const key = String(from) + '-' + String(to);
        if (!edges.has(key)) {
            const p = points[from];
            const d = [points[to][0] - p[0], points[to][1] - p[1], points[to][2] - p[2]];
            const length = Math.sqrt((d[0] * d[0]) + (d[1] * d[1]) + (d[2] * d[2]));
            const start = e.add(`CARTESIAN_POINT('',${point(p)})`);
            const direction = e.add(`DIRECTION('',${point(d.map((c) => (c / length)))})`);
            const vector = e.add(`VECTOR('',${direction},${stepReal(length)})`);
            const line = e.add(`LINE('',${start},${vector})`);
            edges.set(key, e.add(`EDGE_CURVE('',${vertex(from)},${vertex(to)},${line},.T.)`));
        }
        return e.add(`ORIENTED_EDGE('',*,*,${edges.get(key)},${(a < b) ? '.T.' : '.F.'})`);
    };

    const written = [];
    const endFaces = [];
    for (const face of faces) {
        const bounds = face.loops.map((loop, i) => {
            const oriented = loop.map((v, k) => edge(v, loop[(k + 1) % loop.length]));
            const edgeLoop = e.add(`EDGE_LOOP('',(${oriented.join(',')}))`);
            return e.add(`${(i === 0) ? 'FACE_OUTER_BOUND' : 'FACE_BOUND'}('',${edgeLoop},.T.)`);
        });
        // The face's plane: through its first corner, with the normal out of
        // the solid and a direction across it (along its first edge)
        const outer = face.loops[0];
        const origin = points[outer[0]];
        const along = [points[outer[1]][0] - origin[0], points[outer[1]][1] - origin[1], points[outer[1]][2] - origin[2]];
        const n = face.normal;
        // (Made square to the normal, in case the corner isn't exactly in the plane)
        const k = (along[0] * n[0]) + (along[1] * n[1]) + (along[2] * n[2]);
        const across = [along[0] - (k * n[0]), along[1] - (k * n[1]), along[2] - (k * n[2])];
        const l = Math.sqrt((across[0] * across[0]) + (across[1] * across[1]) + (across[2] * across[2]));
        const location = e.add(`CARTESIAN_POINT('',${point(origin)})`);
        const axis = e.add(`DIRECTION('',${point(n)})`);
        const reference = e.add(`DIRECTION('',${point(across.map((c) => (c / l)))})`);
        const placement = e.add(`AXIS2_PLACEMENT_3D('',${location},${axis},${reference})`);
        const plane = e.add(`PLANE('',${placement})`);
        const ref = e.add(`ADVANCED_FACE('',(${bounds.join(',')}),${plane},.T.)`);
        written.push(ref);
        if (Math.abs((n[0] * grain[0]) + (n[1] * grain[1]) + (n[2] * grain[2])) > END_GRAIN_COSINE) {
            endFaces.push(ref);
        }
    }
    const shell = e.add(`CLOSED_SHELL('',(${written.join(',')}))`);
    const brep = e.add(`MANIFOLD_SOLID_BREP(${stepString(name)},${shell})`);
    return { brep, endFaces };
}

// ---------------------------------------------------------------------------

// The name of a board as shown in the file: "Tail board", "Pin board 2",
// "Inlay 3" (from dt_solids.js's names: tail, pin2, inlay3)
function partName(solidName, board) {
    const number = solidName.slice(board.length);
    const n = (number === '') ? 1 : Number(number);
    if (board === 'tail') {
        return (n === 1) ? t('step.part.tail') : t('step.part.tailN', { n });
    }
    if (board === 'pin') {
        return (n === 1) ? t('step.part.pin') : t('step.part.pinN', { n });
    }
    return (n === 1) ? t('step.part.inlay') : t('step.part.inlayN', { n });
}

// The STEP file of a design: the corner, or the whole box (whole: if the
// box's shape allows one).  wasm: manifold-3d (dt_manifold.js).
//   fileName: the file's name, for its header
//   timestamp: as ISO 8601 text (default: now, to the second)
export function designStep(wasm, design, whole, fileName, timestamp = null) {
    const colours = woodColours(design.double.enabled);
    const parts = solidsFor(wasm, design, whole).map((s) => {
        // One solid per piece (a board with a lid sawn off it is two)
        const pieces = s.manifold.decompose();
        const solids = pieces.map((piece) => {
            const mesh = piece.getMesh();
            // (Only the positions: the first three properties of each vertex)
            const count = mesh.vertProperties.length / mesh.numProp;
            const positions = new Float64Array(count * 3);
            for (let i = 0; i < count; i++) {
                for (let k = 0; k < 3; k++) {
                    positions[(3 * i) + k] = mesh.vertProperties[(mesh.numProp * i) + k];
                }
            }
            piece.delete();
            return { positions, indices: mesh.triVerts };
        });
        s.manifold.delete();
        return {
            name: partName(s.name, s.board),
            colour: colours[s.board].face,
            endColour: colours[s.board].end,
            grain: s.grain,
            solids,
        };
    });
    const name = (design.name.trim() === '') ? t('step.untitled') : design.name.trim();
    const time = (timestamp !== null) ? timestamp : new Date().toISOString().slice(0, 19);
    return stepFile({ name, fileName, parts, timestamp: time, software: t('step.software') });
}
