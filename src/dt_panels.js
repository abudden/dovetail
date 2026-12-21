// dt_panels.js
//
// The settings tabs below the layout strip (docs/plan.md, section 3.4):
// Boards, Joint, Layout, Edges and Export.  (Decoration is added by a later
// milestone.)  Each tab is a panel of controls from dt_form.js.

import { element } from './dt_dom.js';
import { t } from './dt_i18n.js';
import { numberField, textField, selectField, segmentedField, checkboxField, buttonField } from './dt_form.js';
import { STANDARD_RATIOS, angleDegrees, degreesToRatio, ratioToDegrees } from './dt_angles.js';
import { pinWidthForChisel, fitElements, roundLayout } from './dt_layout.js';
import { LIMITS, setUnits, doubleAllowed, tidyScaleRatio } from './dt_model.js';
import { MM_PER_INCH, lengthText } from './dt_units.js';
import { cornerAngle } from './dt_corner.js';
import { jointWidth, boxHeight, stockForHeight, stockWidths } from './dt_joint.js';
import { markingList } from './dt_export_text.js';
import { nodusSvg } from './dt_export_svg.js';
import { pdf } from './dt_export_pdf.js';
import { sheetFor, scaleText, scalesFor, scaleSetting } from './dt_export_sheet.js';
import { dxf } from './dt_export_dxf.js';
import { designStep } from './dt_export_step.js';
import { loadManifold } from './dt_manifold.js';
import { wholeBox } from './dt_corner.js';

// The numbers of sides offered in the corner select (any other can be typed)
const COMMON_SIDES = [3, 4, 5, 6, 8];

// When a setting used by the layout generators is changed while the layout
// is custom, the layout goes back to being generated (in the last
// generated mode used): otherwise the change would seem to do nothing.
function generated(ctx, d) {
    if (d.layout.mode === 'custom') {
        d.layout.mode = ctx.lastGeneratedMode();
        d.layout.elements = null;
    }
}

// (Issue 69) A line below the boards' width saying how it is used, when
// it isn't simply the joint's width: the joint's width along the corner
// (narrower with an offset edge, and different when the boards are
// splayed), and how much of the stock a board needs if it needs less than
// the other (different thicknesses or splays).  Empty (and hidden) for a
// square-edged upright box.
function widthNote(parent) {
    const row = element('div', 'dt-field dt-note', parent);
    row.setAttribute('aria-live', 'polite');
    return {
        row,
        sync(design) {
            const units = design.boards.units;
            const width = design.boards.width;
            const joint = jointWidth(design);
            const stocks = stockWidths(design);
            const parts = [];
            if (Math.abs(joint - width) > 0.05) {
                parts.push(t('boards.jointNote', { joint: lengthText(joint, units) }));
            }
            for (const board of ['tail', 'pin']) {
                if (stocks[board] < (width - 0.05)) {
                    parts.push(t((board === 'tail') ? 'boards.stockNote.tail' : 'boards.stockNote.pin', { width: lengthText(stocks[board], units) }));
                }
            }
            row.textContent = parts.join('  ');
            row.hidden = (parts.length === 0);
        },
    };
}

// (issue 37) A line below the page size saying the scale the SVG drawing
// will be made at (worked out as the export does), and whether it fits;
// (issue 75) enlarged, or at the scale chosen
function scaleNote(parent) {
    const row = element('div', 'dt-field dt-note', parent);
    row.setAttribute('aria-live', 'polite');
    return {
        row,
        sync(design) {
            const sheet = sheetFor(design);
            const scale = scaleText(sheet.scale);
            // (A scale chosen, rather than the largest that fits)
            const given = (scalesFor(scaleSetting(design)).length === 1);
            if (!sheet.fits) {
                row.textContent = t(given ? 'export.scaleGivenNoFit' : 'export.scaleNoFit', { scale });
            }
            else if (sheet.scale === 1) {
                row.textContent = t('export.scaleFull');
            }
            else if (given) {
                row.textContent = t('export.scaleGiven', { scale });
            }
            else if (sheet.scale < 1) {
                row.textContent = t('export.scaleEnlarged', { scale });
            }
            else {
                row.textContent = t('export.scaleReduced', { scale });
            }
            row.classList.toggle('dt-warning', !sheet.fits);
        },
    };
}

export class Panels {
    // parent: where the tabs go; ctx: the application's change interface
    // (dt_form.js), plus lastGeneratedMode()
    constructor(parent, ctx) {
        this.ctx = ctx;
        this.controls = [];
        // How the angle is being given: a standard ratio, another ratio, or
        // degrees (the design only says ratio or degrees, so whether the
        // user wants to type another ratio is kept here)
        this.angleChoice = null;
        // Likewise for the box's corner: a common number of sides, another
        // number of sides, or an angle
        this.cornerChoice = null;

        // The row of tabs, with the Reset to defaults button at its right-hand
        // end (issue 29: there from every tab, but apart from the tabs)
        const tabRow = element('div', 'dt-tabs-row', parent);
        this.tabBar = element('div', 'dt-tabs', tabRow);
        const reset = element('button', 'dt-reset', tabRow);
        reset.type = 'button';
        reset.textContent = t('reset.button');
        reset.title = t('reset.hint');
        reset.addEventListener('click', () => ctx.resetDefaults());
        this.tabBar.setAttribute('role', 'tablist');
        this.body = element('div', 'dt-tab-panels', parent);
        this.tabs = [];
        this.buildBoards(this.addTab('boards', 'tab.boards'));
        this.buildJoint(this.addTab('joint', 'tab.joint'));
        // (Issue 65) The edges before the layout: an edge's treatment
        // (a mitre, an offset) changes what the layout has to fit
        this.buildEdges(this.addTab('edges', 'tab.edges'));
        this.buildLayout(this.addTab('layout', 'tab.layout'));
        // The export settings are on the Export tab, and in the export window
        // (dt_export_window.js), which the application builds with
        // buildExport() too: some people look for one, some for the other
        this.buildExport(this.addTab('export', 'tab.export'));
        // (issue 36) The Boards tab first: its sizes have to be set before
        // anything else
        this.select('boards');
    }

    addTab(name, labelKey) {
        const button = element('button', 'dt-tab', this.tabBar);
        button.type = 'button';
        button.textContent = t(labelKey);
        button.setAttribute('role', 'tab');
        button.dataset.tab = name;
        const panel = element('div', 'dt-panel', this.body);
        panel.setAttribute('role', 'tabpanel');
        panel.dataset.tab = name;
        button.addEventListener('click', () => this.select(name));
        this.tabs.push({ name, button, panel });
        return panel;
    }

    select(name) {
        for (const tab of this.tabs) {
            const on = (tab.name === name);
            tab.button.classList.toggle('dt-on', on);
            tab.button.setAttribute('aria-selected', String(on));
            tab.panel.hidden = !on;
        }
        this.selected = name;
    }

    // Shows a field (by its label's key, e.g. 'boards.tailThickness') on
    // its tab, focused with its value selected ready to type over: used
    // when the user clicks a thickness dimension on the drawing
    focusField(tab, labelKey) {
        this.select(tab);
        const panel = this.tabs.find((x) => (x.name === tab)).panel;
        const input = panel.querySelector('#dt-field-' + labelKey.replace(/\./g, '-'));
        if (input) {
            input.scrollIntoView({ block: 'nearest' });
            input.focus();
            input.select();
        }
    }

    add(control) {
        this.controls.push(control);
        return control;
    }

    sync(design) {
        for (const c of this.controls) {
            c.sync(design);
        }
    }

    // ---------------------------------------------------------------------

    buildBoards(panel) {
        const ctx = this.ctx;
        const column = (p) => element('div', 'dt-column', p);
        const a = column(panel);
        const b = column(panel);
        const c = column(panel);
        this.add(textField(a, ctx, {
            labelKey: 'boards.name', placeholderKey: 'boards.namePlaceholder', hintKey: 'boards.nameHint',
            get: (d) => d.name,
            set: (d, v) => { d.name = v; },
        }));
        this.add(numberField(a, ctx, {
            labelKey: 'boards.width', hintKey: 'boards.widthHint', min: LIMITS.width[0], max: LIMITS.width[1],
            slider: { min: 20, max: (d) => Math.max(600, d.boards.width), step: 1 },
            get: (d) => d.boards.width,
            set: (d, v) => { d.boards.width = v; },
        }));
        this.add(widthNote(a));
        this.add(numberField(b, ctx, {
            labelKey: 'boards.tailThickness', min: LIMITS.thickness[0], max: LIMITS.thickness[1],
            slider: { min: 3, max: (d) => Math.max(40, d.boards.tailThickness), step: 0.5 },
            get: (d) => d.boards.tailThickness,
            set: (d, v) => {
                d.boards.tailThickness = v;
                if (d.boards.sameThickness) {
                    d.boards.pinThickness = v;
                }
            },
        }));
        this.add(numberField(b, ctx, {
            labelKey: 'boards.pinThickness', min: LIMITS.thickness[0], max: LIMITS.thickness[1],
            slider: { min: 3, max: (d) => Math.max(40, d.boards.pinThickness), step: 0.5 },
            get: (d) => d.boards.pinThickness,
            set: (d, v) => {
                d.boards.pinThickness = v;
                if (d.boards.sameThickness) {
                    d.boards.tailThickness = v;
                }
            },
        }));
        this.add(checkboxField(b, ctx, {
            labelKey: 'boards.sameThickness',
            get: (d) => d.boards.sameThickness,
            set: (d, v) => {
                d.boards.sameThickness = v;
                if (v) {
                    d.boards.pinThickness = d.boards.tailThickness;
                }
            },
        }));
        this.add(numberField(c, ctx, {
            labelKey: 'boards.tailLength', optional: true, hintKey: 'boards.lengthHint',
            min: LIMITS.length[0], max: LIMITS.length[1],
            get: (d) => d.boards.tailLength,
            set: (d, v) => { d.boards.tailLength = v; },
        }));
        this.add(numberField(c, ctx, {
            labelKey: 'boards.pinLength', optional: true, hintKey: 'boards.lengthHint',
            min: LIMITS.length[0], max: LIMITS.length[1],
            get: (d) => d.boards.pinLength,
            set: (d, v) => { d.boards.pinLength = v; },
        }));
        // (issue 38) The units, last: millimetres unless changed (and New
        // and Reset to defaults go back to them).  A design still at the
        // defaults gets the inch defaults (setUnits)
        this.add(segmentedField(c, ctx, {
            labelKey: 'boards.units', hintKey: 'boards.unitsHint',
            choices: [
                { value: 'mm', labelKey: 'boards.units.mm' },
                { value: 'in', labelKey: 'boards.units.in' },
            ],
            get: (d) => d.boards.units,
            set: (d, v) => setUnits(d, v),
        }));
    }

    // The choice shown in the angle list for a design
    angleChoiceFor(design) {
        const angle = design.joint.angle;
        if (angle.kind === 'degrees') {
            return 'degrees';
        }
        if ((this.angleChoice !== 'ratio') && STANDARD_RATIOS.includes(angle.ratio)) {
            return String(angle.ratio);
        }
        return 'ratio';
    }

    // The corner select's value for a design: one of the common numbers
    // of sides, 'sides' (another number) or 'angle'
    cornerChoiceFor(design) {
        const box = design.box;
        if (box.corner === 'angle') {
            return 'angle';
        }
        if ((this.cornerChoice !== 'sides') && COMMON_SIDES.includes(box.sides)) {
            return String(box.sides);
        }
        return 'sides';
    }

    buildJoint(panel) {
        const ctx = this.ctx;
        const s = element('div', 'dt-column', panel);
        this.add(selectField(s, ctx, {
            labelKey: 'joint.style', hintKey: 'joint.styleHint',
            choices: [
                { value: 'through', labelKey: 'joint.style.through' },
                { value: 'lapped', labelKey: 'joint.style.lapped' },
                { value: 'secretLap', labelKey: 'joint.style.secretLap' },
                { value: 'secretMitre', labelKey: 'joint.style.secretMitre' },
            ],
            get: (d) => d.joint.style,
            set: (d, v) => { d.joint.style = v; },
        }));
        this.add(numberField(s, ctx, {
            labelKey: 'joint.lap', hintKey: 'joint.lapHint', min: 0.1,
            slider: { min: 0.5, max: (d) => Math.max(1, Math.min(d.boards.tailThickness, d.boards.pinThickness) - 0.5), step: 0.1 },
            visible: (d) => (d.joint.style !== 'through'),
            get: (d) => d.joint.lap,
            set: (d, v) => { d.joint.lap = v; },
        }));
        // Double (inlay) dovetails: a contrasting inlay lining the sockets
        this.add(checkboxField(s, ctx, {
            labelKey: 'joint.double', hintKey: 'joint.doubleHint',
            // (Not in the secret styles, which hide it: issue 43)
            enabled: (d) => doubleAllowed(d.joint.style),
            get: (d) => d.double.enabled,
            set: (d, v) => { d.double.enabled = v; },
        }));
        this.add(numberField(s, ctx, {
            labelKey: 'joint.inlay', hintKey: 'joint.inlayHint', min: LIMITS.inlay[0], max: LIMITS.inlay[1],
            slider: { min: LIMITS.inlay[0], max: (d) => Math.max(0.5, Math.min(LIMITS.inlay[1], d.boards.tailThickness / 4)), step: 0.1 },
            visible: (d) => d.double.enabled,
            get: (d) => d.double.inlay,
            set: (d, v) => { d.double.inlay = v; },
        }));
        const a = element('div', 'dt-column', panel);
        // The standard ratios (STANDARD_RATIOS in dt_angles.js), another
        // ratio, or an angle in degrees
        const choices = [
            { value: '6', labelKey: 'joint.angle.6' },
            { value: '7', labelKey: 'joint.angle.7' },
            { value: '8', labelKey: 'joint.angle.8' },
            { value: 'ratio', labelKey: 'joint.angle.ratio' },
            { value: 'degrees', labelKey: 'joint.angle.degrees' },
        ];
        const angleSelect = this.add(selectField(a, ctx, {
            labelKey: 'joint.angle', choices,
            get: (d) => this.angleChoiceFor(d),
            set: (d, v) => {
                this.angleChoice = v;
                const degrees = angleDegrees(d.joint.angle);
                if (v === 'degrees') {
                    d.joint.angle = { kind: 'degrees', degrees: Math.round(degrees * 10) / 10 };
                }
                else if (v === 'ratio') {
                    d.joint.angle = { kind: 'ratio', ratio: Math.round(degreesToRatio(degrees) * 10) / 10 };
                }
                else {
                    d.joint.angle = { kind: 'ratio', ratio: Number(v) };
                }
            },
        }));
        // Shown here for the record: the select is synced with the others
        this.angleSelect = angleSelect;
        this.add(numberField(a, ctx, {
            labelKey: 'joint.ratio', unitKey: 'unit.none', min: 1.2, max: 40, decimals: 2,
            visible: (d) => (this.angleChoiceFor(d) === 'ratio'),
            get: (d) => ((d.joint.angle.kind === 'ratio') ? d.joint.angle.ratio : degreesToRatio(d.joint.angle.degrees)),
            set: (d, v) => {
                if (v > 0) {
                    d.joint.angle = { kind: 'ratio', ratio: v };
                }
            },
        }));
        this.add(numberField(a, ctx, {
            labelKey: 'joint.degrees', unitKey: 'unit.degrees', min: 1, max: 40, decimals: 2,
            slider: { min: 4, max: 20, step: 0.5 },
            visible: (d) => (this.angleChoiceFor(d) === 'degrees'),
            get: (d) => ((d.joint.angle.kind === 'degrees') ? d.joint.angle.degrees : ratioToDegrees(d.joint.angle.ratio)),
            set: (d, v) => { d.joint.angle = { kind: 'degrees', degrees: v }; },
        }));
        this.buildBox(element('div', 'dt-column', panel));
    }

    // The shape of the box (dt_corner.js): the corner's angle in plan and
    // any splay
    buildBox(c) {
        const ctx = this.ctx;
        this.add(selectField(c, ctx, {
            labelKey: 'box.corner', hintKey: 'box.cornerHint',
            choices: [
                { value: '4', labelKey: 'box.corner.4' },
                { value: '6', labelKey: 'box.corner.6' },
                { value: '8', labelKey: 'box.corner.8' },
                { value: '3', labelKey: 'box.corner.3' },
                { value: '5', labelKey: 'box.corner.5' },
                { value: 'sides', labelKey: 'box.corner.sides' },
                { value: 'angle', labelKey: 'box.corner.angle' },
            ],
            get: (d) => this.cornerChoiceFor(d),
            set: (d, v) => {
                this.cornerChoice = v;
                if (v === 'angle') {
                    // Start from the current corner's angle
                    d.box.angle = Math.round(cornerAngle(d) * 10) / 10;
                    d.box.corner = 'angle';
                }
                else if (v === 'sides') {
                    // Start from the number of sides nearest the current angle
                    d.box.sides = Math.max(LIMITS.sides[0], Math.min(LIMITS.sides[1], Math.round(360 / (180 - Math.min(179, cornerAngle(d))))));
                    d.box.corner = 'sides';
                }
                else {
                    d.box.sides = Number(v);
                    d.box.corner = 'sides';
                }
            },
        }));
        this.add(numberField(c, ctx, {
            labelKey: 'box.sides', unitKey: 'unit.none', decimals: 0, step: 1, min: LIMITS.sides[0], max: LIMITS.sides[1],
            visible: (d) => (this.cornerChoiceFor(d) === 'sides'),
            get: (d) => d.box.sides,
            set: (d, v) => { d.box.sides = Math.round(v); },
        }));
        this.add(numberField(c, ctx, {
            labelKey: 'box.angle', unitKey: 'unit.degrees', decimals: 1, min: LIMITS.cornerAngle[0], max: LIMITS.cornerAngle[1],
            slider: { min: LIMITS.cornerAngle[0], max: LIMITS.cornerAngle[1], step: 0.5 },
            visible: (d) => (d.box.corner === 'angle'),
            get: (d) => d.box.angle,
            set: (d, v) => { d.box.angle = v; },
        }));
        this.add(selectField(c, ctx, {
            labelKey: 'box.splay', hintKey: 'box.splayHint',
            choices: [
                { value: 'none', labelKey: 'box.splay.none' },
                { value: 'tail', labelKey: 'box.splay.tail' },
                { value: 'pin', labelKey: 'box.splay.pin' },
                { value: 'both', labelKey: 'box.splay.both' },
            ],
            get: (d) => d.box.splay,
            set: (d, v) => { d.box.splay = v; },
        }));
        this.add(numberField(c, ctx, {
            labelKey: 'box.splayAngle', hintKey: 'box.splayAngleHint', unitKey: 'unit.degrees', decimals: 1,
            min: LIMITS.splay[0], max: LIMITS.splay[1],
            slider: { min: 0, max: LIMITS.splay[1], step: 0.5 },
            visible: (d) => (d.box.splay !== 'none'),
            get: (d) => d.box.splayAngle,
            set: (d, v) => { d.box.splayAngle = v; },
        }));
        // (Issue 69) A splayed box's height, square to its top and bottom:
        // not stored, but worked out from the boards' width (the stock),
        // which typing a height changes
        this.add(numberField(c, ctx, {
            labelKey: 'box.height', hintKey: 'box.heightHint',
            min: LIMITS.width[0], max: LIMITS.width[1],
            visible: (d) => (d.box.splay !== 'none'),
            get: (d) => boxHeight(d),
            set: (d, v) => { d.boards.width = stockForHeight(d, v); },
        }));
    }

    buildLayout(panel) {
        const ctx = this.ctx;
        const a = element('div', 'dt-column', panel);
        const b = element('div', 'dt-column', panel);
        const c = element('div', 'dt-column', panel);
        this.add(numberField(a, ctx, {
            labelKey: 'layout.tails', unitKey: 'unit.none', decimals: 0, step: 1,
            min: LIMITS.tails[0], max: LIMITS.tails[1],
            slider: { min: (d) => ((d.layout.edges === 'tails') ? 2 : 1), max: (d) => Math.max(20, d.layout.tails), step: 1 },
            get: (d) => d.layout.tails,
            set: (d, v) => {
                d.layout.tails = Math.round(v);
                generated(ctx, d);
            },
        }));
        this.add(segmentedField(a, ctx, {
            labelKey: 'layout.edges',
            choices: [{ value: 'pins', labelKey: 'layout.edges.pins' }, { value: 'tails', labelKey: 'layout.edges.tails' }],
            get: (d) => d.layout.edges,
            set: (d, v) => {
                d.layout.edges = v;
                generated(ctx, d);
            },
        }));
        this.add(numberField(b, ctx, {
            labelKey: 'layout.pinWidth', hintKey: 'layout.pinWidthHint', min: 0,
            slider: { min: 0, max: (d) => Math.max(20, d.layout.pinWidth), step: 0.1 },
            get: (d) => d.layout.pinWidth,
            set: (d, v) => {
                d.layout.pinWidth = v;
                generated(ctx, d);
            },
        }));
        const edgeWidth = {
            min: 0,
            slider: { min: 0, max: (d) => Math.max(30, d.layout.edgeWidth), step: 0.1 },
            enabled: (d) => ((d.layout.mode === 'ends') || (d.layout.mode === 'progression')),
            get: (d) => d.layout.edgeWidth,
            set: (d, v) => {
                d.layout.edgeWidth = v;
                if (d.layout.mode === 'custom') {
                    d.layout.mode = 'ends';
                    d.layout.elements = null;
                }
            },
        };
        this.add(numberField(b, ctx, { ...edgeWidth, labelKey: 'layout.edgePinWidth', visible: (d) => (d.layout.edges === 'pins') }));
        this.add(numberField(b, ctx, { ...edgeWidth, labelKey: 'layout.edgeTailWidth', visible: (d) => (d.layout.edges === 'tails') }));
        this.add(numberField(b, ctx, {
            labelKey: 'layout.progression', unitKey: 'unit.percent', decimals: 0, step: 1,
            min: LIMITS.progression[0], max: LIMITS.progression[1],
            slider: { min: -50, max: 100, step: 1 },
            enabled: (d) => (d.layout.mode === 'progression'),
            get: (d) => d.layout.progression,
            set: (d, v) => { d.layout.progression = v; },
        }));
        this.add(this.chiselField(c));
        this.add(buttonField(c, ctx, {
            labelKey: 'layout.fitChisel', hintKey: 'layout.fitChiselHint',
            action: (d) => {
                const width = pinWidthForChisel(d);
                d.layout.pinWidth = width;
                if (d.layout.mode === 'custom') {
                    // Every inner pin, with the tails taking up the difference
                    const n = d.layout.elements.length;
                    const elements = d.layout.elements.map((e, i) => (
                        ((e.kind === 'pin') && (i > 0) && (i < (n - 1))) ? { ...e, width } : e
                    ));
                    d.layout.elements = fitElements(elements, jointWidth(d));
                }
            },
        }));
        // The edge measured from (issue 58): the same setting as the Export
        // tab's, here too as the drawing's dimensions and the rounding
        // below follow it
        this.add(this.fromField(c, '-layout'));
        this.add(this.roundField(c));
        this.add(checkboxField(c, ctx, {
            labelKey: 'layout.symmetric', hintKey: 'layout.symmetricHint',
            get: (d) => d.layout.symmetric,
            set: (d, v) => { d.layout.symmetric = v; },
        }));
    }

    // (issue 38) The narrowest chisel, in its own units: a small mm / in
    // switch in place of the unit beside the box (they follow the design's
    // units when those are changed, but a metric chisel can be used on an
    // inch design, or the other way round).  The chisel is kept in
    // millimetres whichever is shown.
    chiselField(parent) {
        const ctx = this.ctx;
        const field = numberField(parent, ctx, {
            labelKey: 'layout.chisel', min: LIMITS.chisel[0], max: LIMITS.chisel[1],
            // (Three decimals: a 1/8" chisel in millimetres is 3.175)
            decimals: 3,
            units: (d) => d.layout.chiselUnits,
            get: (d) => d.layout.chisel,
            set: (d, v) => { d.layout.chisel = v; },
        });
        const box = field.input.parentElement;
        box.classList.add('dt-has-switch');
        const group = element('span', 'dt-segmented dt-unit-switch', box);
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', t('layout.chiselUnits'));
        group.title = t('layout.chiselUnits');
        const buttons = [['mm', 'unit.mm'], ['in', 'unit.in']].map(([value, key]) => {
            const b = element('button', 'dt-segment', group);
            b.type = 'button';
            b.textContent = t(key);
            b.dataset.value = value;
            b.addEventListener('click', () => {
                ctx.change((d) => { d.layout.chiselUnits = value; });
                ctx.endGroup();
            });
            return b;
        });
        return {
            row: field.row,
            input: field.input,
            sync(design) {
                field.sync(design);
                for (const b of buttons) {
                    const on = (b.dataset.value === design.layout.chiselUnits);
                    b.classList.toggle('dt-on', on);
                    b.setAttribute('aria-pressed', String(on));
                }
            },
        };
    }

    // Rounding the layout to the rule's marks (issue 21): a button for
    // whole millimetres and one for half millimetres (in inches, issue 38:
    // 1/16" and 1/32", a rule's usual marks).  Pointing at a button
    // (or tabbing to it) previews the rounded layout in the drawing, with
    // a note of how far the boundaries move; clicking it applies it (one
    // step to undo).  A button is disabled when the layout is already on
    // its marks, or when rounding would make a pin or tail vanish.
    roundField(parent) {
        const ctx = this.ctx;
        const row = element('div', 'dt-field dt-round', parent);
        element('span', 'dt-field-label', row).textContent = t('layout.round');
        const group = element('span', 'dt-field-input', row);
        // The steps (mm) for each of the design's units: the buttons show
        // those of the design's units
        const CHOICES = {
            mm: [
                { step: 1, labelKey: 'layout.round.whole', hintKey: 'layout.round.wholeHint' },
                { step: 0.5, labelKey: 'layout.round.half', hintKey: 'layout.round.halfHint' },
            ],
            in: [
                { step: MM_PER_INCH / 16, labelKey: 'layout.round.sixteenth', hintKey: 'layout.round.sixteenthHint' },
                { step: MM_PER_INCH / 32, labelKey: 'layout.round.thirtySecond', hintKey: 'layout.round.thirtySecondHint' },
            ],
        };
        // A step as text, with its unit: "1 mm", "0.5 mm", "1/16""
        const stepText = (step, units) => lengthText(step, units, Number.isInteger(step) ? 0 : 1);
        // The preview's note, for a rounding of the current design
        const note = (step, result, units) => t('layout.round.preview', {
            step: stepText(step, units),
            moved: lengthText(result.moved, units, 2),
        });
        const buttons = [0, 1].map((k) => {
            const b = element('button', 'dt-text-btn', group);
            b.type = 'button';
            // (Set by sync, for the design's units)
            let choice = CHOICES.mm[k];
            let units = 'mm';
            const show = () => {
                const result = roundLayout(ctx.design(), choice.step);
                if (result && (result.moved > 0)) {
                    ctx.preview(result.design, note(choice.step, result, units));
                }
            };
            const hide = () => ctx.preview(null);
            b.addEventListener('pointerenter', show);
            b.addEventListener('focus', show);
            b.addEventListener('pointerleave', hide);
            b.addEventListener('blur', hide);
            b.addEventListener('click', () => {
                ctx.preview(null);
                const result = roundLayout(ctx.design(), choice.step);
                if (result) {
                    ctx.change(() => result.design);
                    ctx.endGroup();
                    ctx.toast(t('layout.round.done', { step: stepText(choice.step, units) }));
                }
            });
            const button = {
                b,
                // Shows the step for the design's units
                setUnits(newUnits) {
                    units = newUnits;
                    choice = CHOICES[units][k];
                    b.textContent = t(choice.labelKey);
                    b.dataset.step = String(choice.step);
                    return choice;
                },
            };
            button.setUnits('mm');
            return button;
        });
        return {
            row,
            sync(design) {
                for (const button of buttons) {
                    const b = button.b;
                    const choice = button.setUnits(design.boards.units);
                    const result = roundLayout(design, choice.step);
                    b.disabled = (!result) || (result.moved <= 0);
                    b.title = (!result) ? t('layout.round.impossible')
                        : ((result.moved <= 0) ? t('layout.round.already') : t(choice.hintKey));
                }
            },
        };
    }

    // The Edges tab: each edge (top, bottom) plain, mitred or offset, and a
    // lid sawn off the box
    buildEdges(panel) {
        const ctx = this.ctx;
        // One column per edge
        const sides = [
            { side: 'top', titleKey: 'edges.top' },
            { side: 'bottom', titleKey: 'edges.bottom' },
        ];
        for (const { side, titleKey } of sides) {
            const column = element('div', 'dt-column', panel);
            element('div', 'dt-column-title', column).textContent = t(titleKey);
            const edge = (d) => d.edges[side];
            this.add(segmentedField(column, ctx, {
                labelKey: 'edges.treatment', hintKey: 'edges.treatmentHint',
                choices: [
                    { value: 'plain', labelKey: 'edges.treatment.plain' },
                    { value: 'mitre', labelKey: 'edges.treatment.mitre' },
                    { value: 'offset', labelKey: 'edges.treatment.offset' },
                ],
                get: (d) => edge(d).treatment,
                set: (d, v) => { edge(d).treatment = v; },
            }));
            this.add(numberField(column, ctx, {
                labelKey: 'edges.mitreWidth', hintKey: 'edges.mitreWidthHint', min: 0.5,
                slider: { min: 1, max: (d) => Math.max(10, Math.min(40, jointWidth(d) / 4)), step: 0.5 },
                visible: (d) => (edge(d).treatment === 'mitre'),
                get: (d) => edge(d).mitreWidth,
                set: (d, v) => { edge(d).mitreWidth = v; },
            }));
            this.add(segmentedField(column, ctx, {
                labelKey: 'edges.offsetBoard',
                choices: [
                    { value: 'tail', labelKey: 'edges.offsetBoard.tail' },
                    { value: 'pin', labelKey: 'edges.offsetBoard.pin' },
                ],
                visible: (d) => (edge(d).treatment === 'offset'),
                get: (d) => edge(d).offsetBoard,
                set: (d, v) => { edge(d).offsetBoard = v; },
            }));
            this.add(numberField(column, ctx, {
                labelKey: 'edges.offset', hintKey: 'edges.offsetHint', min: 0.5,
                slider: { min: 1, max: 40, step: 0.5 },
                visible: (d) => (edge(d).treatment === 'offset'),
                get: (d) => edge(d).offset,
                set: (d, v) => { edge(d).offset = v; },
            }));
        }

        // The lid
        const column = element('div', 'dt-column', panel);
        element('div', 'dt-column-title', column).textContent = t('lid.title');
        const lidOn = (d) => d.lid.enabled;
        this.add(checkboxField(column, ctx, {
            labelKey: 'lid.enabled', hintKey: 'lid.enabledHint',
            get: (d) => d.lid.enabled,
            set: (d, v) => {
                d.lid.enabled = v;
                generated(ctx, d);
            },
        }));
        this.add(numberField(column, ctx, {
            labelKey: 'lid.kerf', hintKey: 'lid.kerfHint', min: 0, max: 20,
            slider: { min: 0, max: 5, step: 0.1 },
            visible: lidOn,
            get: (d) => d.lid.kerf,
            set: (d, v) => {
                d.lid.kerf = v;
                generated(ctx, d);
            },
        }));
        this.add(segmentedField(column, ctx, {
            labelKey: 'lid.balance', hintKey: 'lid.balanceHint',
            choices: [
                { value: 'whole', labelKey: 'lid.balance.whole' },
                { value: 'parts', labelKey: 'lid.balance.parts' },
            ],
            visible: lidOn,
            get: (d) => d.lid.balance,
            set: (d, v) => {
                d.lid.balance = v;
                generated(ctx, d);
            },
        }));
        // Which pin (or tail, with tails at the edges) the cut goes
        // through: one field each, for their labels (both set lid.pin)
        const tailsAtEdges = (d) => (d.layout.edges === 'tails');
        this.add(numberField(column, ctx, {
            labelKey: 'lid.pin', hintKey: 'lid.pinHint', unitKey: 'unit.none', decimals: 0, step: 1, min: 1,
            visible: (d) => (lidOn(d) && (d.lid.balance === 'whole') && (!tailsAtEdges(d))),
            get: (d) => d.lid.pin,
            set: (d, v) => {
                d.lid.pin = Math.round(v);
                generated(ctx, d);
            },
        }));
        this.add(numberField(column, ctx, {
            labelKey: 'lid.tail', hintKey: 'lid.tailHint', unitKey: 'unit.none', decimals: 0, step: 1, min: 1,
            visible: (d) => (lidOn(d) && (d.lid.balance === 'whole') && tailsAtEdges(d)),
            get: (d) => d.lid.pin,
            set: (d, v) => {
                d.lid.pin = Math.round(v);
                generated(ctx, d);
            },
        }));
        this.add(numberField(column, ctx, {
            labelKey: 'lid.height', hintKey: 'lid.heightHint', min: 1,
            slider: { min: 5, max: (d) => jointWidth(d), step: 0.5 },
            visible: (d) => (lidOn(d) && (d.lid.balance === 'parts')),
            get: (d) => d.lid.height,
            set: (d, v) => {
                d.lid.height = v;
                generated(ctx, d);
            },
        }));
        this.add(numberField(column, ctx, {
            labelKey: 'lid.tails', hintKey: 'lid.tailsHint', unitKey: 'unit.none', decimals: 0, step: 1, min: 1,
            visible: (d) => (lidOn(d) && (d.lid.balance === 'parts')),
            get: (d) => d.lid.tails,
            set: (d, v) => {
                d.lid.tails = Math.round(v);
                generated(ctx, d);
            },
        }));
    }

    // The edge the positions are measured from (design.export.from), on the
    // Layout tab and in the export settings (idSuffix: for each copy's ids)
    fromField(parent, idSuffix) {
        return segmentedField(parent, this.ctx, {
            labelKey: 'export.from', hintKey: 'export.fromHint', idSuffix,
            choices: [
                { value: 'top', labelKey: 'export.from.top' },
                { value: 'bottom', labelKey: 'export.from.bottom' },
            ],
            get: (d) => d.export.from,
            set: (d, v) => { d.export.from = v; },
        });
    }

    // The Export tab's contents, and the export window's: the marking-out list (shown, to copy or download) and
    // the drawing as a Nodus SVG or a DXF.  The settings (measured from
    // which edge, the baseline, the dimensions) are kept in the design.
    // idSuffix: added to the fields' ids, for the second copy (the window)
    buildExport(panel, idSuffix = '') {
        const ctx = this.ctx;
        const column = element('div', 'dt-column', panel);
        element('div', 'dt-column-title', column).textContent = t('export.settings');
        this.add(this.fromField(column, idSuffix));
        this.add(checkboxField(column, ctx, {
            labelKey: 'export.baseline', hintKey: 'export.baselineHint', idSuffix,
            get: (d) => d.export.baseline,
            set: (d, v) => { d.export.baseline = v; },
        }));
        this.add(selectField(column, ctx, {
            labelKey: 'export.dimensions', hintKey: 'export.dimensionsHint', idSuffix,
            choices: [
                { value: 'edge', labelKey: 'export.dimensions.edge' },
                { value: 'chain', labelKey: 'export.dimensions.chain' },
                { value: 'none', labelKey: 'export.dimensions.none' },
            ],
            get: (d) => d.export.dimensions,
            set: (d, v) => { d.export.dimensions = v; },
        }));
        // (issue 37) The SVG drawing's page: a paper size (the drawing at
        // the largest scale that fits) or a page sized to the drawing
        this.add(selectField(column, ctx, {
            labelKey: 'export.page', hintKey: 'export.pageHint', idSuffix,
            choices: [
                { value: 'fit', labelKey: 'export.page.fit' },
                { value: 'A0', labelKey: 'export.page.a0' },
                { value: 'A1', labelKey: 'export.page.a1' },
                { value: 'A2', labelKey: 'export.page.a2' },
                { value: 'A3', labelKey: 'export.page.a3' },
                { value: 'A4', labelKey: 'export.page.a4' },
                { value: 'A5', labelKey: 'export.page.a5' },
                { value: 'A6', labelKey: 'export.page.a6' },
                { value: 'letter', labelKey: 'export.page.letter' },
            ],
            get: (d) => d.export.page,
            set: (d, v) => { d.export.page = v; },
        }));
        this.add(segmentedField(column, ctx, {
            labelKey: 'export.orientation', hintKey: 'export.orientationHint', idSuffix,
            choices: [
                { value: 'landscape', labelKey: 'export.orientation.landscape' },
                { value: 'portrait', labelKey: 'export.orientation.portrait' },
            ],
            visible: (d) => (d.export.page !== 'fit'),
            get: (d) => d.export.orientation,
            set: (d, v) => { d.export.orientation = v; },
        }));
        // (issue 75) The drawing's scale: full size or smaller (the
        // default), the largest that fits, or one of ISO 5455's
        this.add(selectField(column, ctx, {
            labelKey: 'export.scale', hintKey: 'export.scaleHint', idSuffix,
            choices: [
                { value: 'reduce', labelKey: 'export.scale.reduce' },
                { value: 'largest', labelKey: 'export.scale.largest' },
                { value: '10:1', labelKey: 'export.scale.10to1' },
                { value: '5:1', labelKey: 'export.scale.5to1' },
                { value: '2:1', labelKey: 'export.scale.2to1' },
                { value: '1:1', labelKey: 'export.scale.1to1' },
                { value: '1:2', labelKey: 'export.scale.1to2' },
                { value: '1:5', labelKey: 'export.scale.1to5' },
                { value: '1:10', labelKey: 'export.scale.1to10' },
                { value: '1:20', labelKey: 'export.scale.1to20' },
                { value: 'custom', labelKey: 'export.scale.custom' },
            ],
            get: (d) => d.export.scale,
            set: (d, v) => { d.export.scale = v; },
        }));
        // ... any other scale, typed as a ratio (page:drawing).  Text that
        // isn't one (yet: "3:" on the way to "3:1") changes nothing, and the
        // box is marked until it is; leaving the box shows the scale in use.
        const custom = textField(column, ctx, {
            labelKey: 'export.customScale', hintKey: 'export.customScaleHint', idSuffix,
            placeholderKey: 'export.customScalePlaceholder',
            visible: (d) => (d.export.scale === 'custom'),
            get: (d) => d.export.customScale,
            set: (d, v) => {
                const tidy = tidyScaleRatio(v);
                if (tidy !== null) {
                    d.export.customScale = tidy;
                }
            },
        });
        custom.input.addEventListener('input', () => {
            custom.input.setAttribute('aria-invalid', String(tidyScaleRatio(custom.input.value) === null));
        });
        custom.input.addEventListener('blur', () => custom.input.removeAttribute('aria-invalid'));
        this.add(custom);
        this.add(scaleNote(column));

        // The downloads (each made from the design as it is when clicked)
        const files = element('div', 'dt-column', panel);
        element('div', 'dt-column-title', files).textContent = t('export.files');
        const download = (labelKey, hintKey, make) => {
            const row = element('div', 'dt-field dt-buttons', files);
            const b = element('button', 'dt-text-btn', row);
            b.type = 'button';
            b.textContent = t(labelKey);
            b.title = t(hintKey);
            b.addEventListener('click', make);
            return b;
        };
        download('export.downloadText', 'export.downloadTextHint',
            () => ctx.download(markingList(ctx.design()), '.txt', 'text/plain;charset=utf-8'));
        download('export.downloadSvg', 'export.downloadSvgHint',
            () => ctx.download(nodusSvg(ctx.design()), '.svg', 'image/svg+xml'));
        // (issue 74) The same drawing as a PDF, to print
        download('export.downloadPdf', 'export.downloadPdfHint',
            () => ctx.download(pdf(ctx.design()), '.pdf', 'application/pdf'));
        download('export.downloadDxf', 'export.downloadDxfHint',
            () => ctx.download(dxf(ctx.design()), '.dxf', 'application/dxf'));
        const copy = download('export.copy', 'export.copyHint', async () => {
            try {
                await navigator.clipboard.writeText(markingList(ctx.design()));
                ctx.toast(t('export.copied'));
            }
            catch (e) {
                // (No clipboard: e.g. the page isn't served securely)
                ctx.toast(t('export.copyFailed'));
            }
        });
        copy.classList.add('dt-export-copy');

        // The 3D model (STEP): the corner, or the whole box.  manifold-3d
        // is loaded first if the 3D view hasn't been shown yet.
        element('div', 'dt-column-title', files).textContent = t('export.step');
        const step = async (whole) => {
            const design = ctx.design();
            try {
                const wasm = await loadManifold();
                const fileName = ctx.fileName('.step');
                ctx.download(designStep(wasm, design, whole, fileName), '.step', 'application/step');
            }
            catch (e) {
                ctx.toast(t('export.stepFailed'));
            }
        };
        download('export.stepCorner', 'export.stepCornerHint', () => step(false));
        const wholeButton = download('export.stepWhole', 'export.stepWholeHint', () => step(true));
        // A whole box can't be made for every shape of box (dt_corner.js)
        this.add({
            row: wholeButton.parentElement,
            input: wholeButton,
            sync(design) {
                const shape = wholeBox(design);
                wholeButton.disabled = !shape.available;
                wholeButton.title = t(shape.available ? 'export.stepWholeHint' : shape.reason);
            },
        });

        // The marking-out list as it stands, across the rest of the panel
        const preview = element('div', 'dt-column dt-export-preview', panel);
        element('div', 'dt-column-title', preview).textContent = t('export.list');
        const text = element('pre', 'dt-marking-list', preview);
        this.add({
            row: preview,
            input: text,
            sync(design) {
                text.textContent = markingList(design);
            },
        });
    }
}

export const PANELS_CSS = `
.dt-tabs-row { display: flex; flex-wrap: wrap; align-items: center; border-top: 1px solid var(--dt-border); border-bottom: 1px solid #dde2e8; background: #fafbfc; padding: 0 6px; }
.dt-tabs { display: flex; flex-wrap: wrap; flex: 1 1 auto; }
.dt-root button.dt-reset {
    all: unset; margin: 3px 4px 3px auto; padding: 3px 10px; border: 1px solid var(--dt-border); border-radius: 5px;
    --dt-fg: var(--dt-muted); background: #fff; cursor: pointer; font: inherit; font-size: 13px; pointer-events: auto;
}
.dt-root button.dt-reset:hover { border-color: var(--dt-accent); --dt-fg: var(--dt-accent); }
.dt-root button.dt-reset:focus-visible { outline: 2px solid var(--dt-accent); outline-offset: 1px; }
.dt-root button.dt-tab { all: unset; padding: 7px 12px; --dt-fg: var(--dt-muted); border-bottom: 2px solid transparent; cursor: pointer; font: inherit; pointer-events: auto; }
.dt-root button.dt-tab.dt-on { --dt-fg: #1d4f91; border-bottom-color: var(--dt-accent); font-weight: 600; }
.dt-root button.dt-tab:focus-visible { outline: 2px solid var(--dt-accent); outline-offset: -2px; }
.dt-panel { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0 24px; padding: 6px 14px 10px; }
.dt-panel[hidden] { display: none; }
.dt-column-title { font-weight: 600; margin: 8px 0 2px; }
.dt-export-preview { grid-column: span 2; min-width: 0; }
.dt-marking-list { margin: 4px 0; padding: 8px 10px; max-height: 260px; overflow: auto; background: #f6f8fa; border: 1px solid #dde2e8; border-radius: 4px; font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; white-space: pre; }
`;
