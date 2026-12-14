// dt_panels.js
//
// The settings tabs below the layout strip (docs/plan.md, section 3.4):
// Boards, Joint and Layout so far.  (Edges, Decoration and Export are added
// by later milestones.)  Each tab is a panel of controls from dt_form.js.

import { element } from './dt_dom.js';
import { t } from './dt_i18n.js';
import { numberField, textField, selectField, segmentedField, checkboxField, buttonField } from './dt_form.js';
import { STANDARD_RATIOS, angleDegrees, degreesToRatio, ratioToDegrees } from './dt_angles.js';
import { pinWidthForChisel, fitElements } from './dt_layout.js';
import { LIMITS } from './dt_model.js';

// When a setting used by the layout generators is changed while the layout
// is custom, the layout goes back to being generated (in the last
// generated mode used): otherwise the change would seem to do nothing.
function generated(ctx, d) {
    if (d.layout.mode === 'custom') {
        d.layout.mode = ctx.lastGeneratedMode();
        d.layout.elements = null;
    }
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

        this.tabBar = element('div', 'dt-tabs', parent);
        this.tabBar.setAttribute('role', 'tablist');
        this.body = element('div', 'dt-tab-panels', parent);
        this.tabs = [];
        this.buildBoards(this.addTab('boards', 'tab.boards'));
        this.buildJoint(this.addTab('joint', 'tab.joint'));
        this.buildLayout(this.addTab('layout', 'tab.layout'));
        this.select('layout');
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
            labelKey: 'boards.width', min: LIMITS.width[0], max: LIMITS.width[1],
            slider: { min: 20, max: (d) => Math.max(600, d.boards.width), step: 1 },
            get: (d) => d.boards.width,
            set: (d, v) => { d.boards.width = v; },
        }));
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
        this.add(numberField(c, ctx, {
            labelKey: 'layout.chisel', min: LIMITS.chisel[0], max: LIMITS.chisel[1],
            get: (d) => d.layout.chisel,
            set: (d, v) => { d.layout.chisel = v; },
        }));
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
                    d.layout.elements = fitElements(elements, d.boards.width);
                }
            },
        }));
        this.add(checkboxField(c, ctx, {
            labelKey: 'layout.symmetric', hintKey: 'layout.symmetricHint',
            get: (d) => d.layout.symmetric,
            set: (d, v) => { d.layout.symmetric = v; },
        }));
    }
}

export const PANELS_CSS = `
.dt-tabs { display: flex; flex-wrap: wrap; border-top: 1px solid var(--dt-border); border-bottom: 1px solid #dde2e8; background: #fafbfc; padding: 0 6px; }
.dt-root button.dt-tab { all: unset; padding: 7px 12px; color: var(--dt-muted); border-bottom: 2px solid transparent; cursor: pointer; font: inherit; pointer-events: auto; }
.dt-root button.dt-tab.dt-on { color: #1d4f91; border-bottom-color: var(--dt-accent); font-weight: 600; }
.dt-root button.dt-tab:focus-visible { outline: 2px solid var(--dt-accent); outline-offset: -2px; }
.dt-panel { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0 24px; padding: 6px 14px 10px; }
.dt-panel[hidden] { display: none; }
`;
