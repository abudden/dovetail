// dt_form.js
//
// Form controls for the settings tabs.  Each control reads its value from
// the design (get) and makes a change to it (set), so the controls never
// hold the design themselves: after every change the application calls
// sync(design) on all of them to show the current values.
//
// ctx is the application's change interface:
//     ctx.change(mutate, key)   apply mutate(design) to a copy of the design
//                               and show it; changes with the same key are
//                               one undo step (dt_history.js)
//     ctx.endGroup()            end that step
//
// All text comes from the string tables (labelKey etc.).

import { element } from './dt_dom.js';
import { t } from './dt_i18n.js';
import { parseLength, boxText, suitBox, unitLabel, stepLength } from './dt_units.js';

// The number as typed in a number box: rounded to decimals places, with no
// trailing zeros (number inputs always use "." for the decimal point)
function numberText(value, decimals) {
    return String(Number(value.toFixed(decimals)));
}

// Common: a row with a label, hidden or disabled as the design requires
function fieldRow(parent, labelKey, options) {
    const row = element('div', 'dt-field', parent);
    // (idSuffix: for a field shown in two places, e.g. the export settings
    // on the Export tab and in the export window, so the ids stay unique)
    const id = 'dt-field-' + labelKey.replace(/\./g, '-') + (options.idSuffix || '');
    const label = element('label', 'dt-field-label', row);
    label.textContent = t(labelKey);
    label.htmlFor = id;
    if (options.hintKey) {
        row.title = t(options.hintKey);
    }
    return { row, id };
}

function applyState(row, controls, options, design) {
    if (options.visible) {
        row.hidden = !options.visible(design);
    }
    const enabled = options.enabled ? options.enabled(design) : true;
    row.classList.toggle('dt-disabled', !enabled);
    for (const c of controls) {
        c.disabled = !enabled;
    }
}

// A number in a box, with its unit, and optionally a slider.
//   get(design) -> number (or null if optional and not given)
//   set(design, value) mutates the design (value null: cleared, if optional)
//   min, max: the box's limits; slider: { min, max } (numbers or functions of the design)
//   A field without a unitKey of its own is a length (issue 38): get and
//   set are in millimetres, but it is shown and typed in the design's
//   units (options.units(design), the boards' units unless given), as
//   decimals or fractions, in a text box that also takes a unit after the
//   length ("1 1/4"" in a millimetre box, "6 mm" in an inch box); Up and
//   Down step it to the next whole millimetre (or 1/16")
export function numberField(parent, ctx, options) {
    const { labelKey, unitKey = 'unit.mm', decimals = 2, step = 'any', get, set } = options;
    const isLength = (options.unitKey === undefined);
    const unitsOf = options.units || ((d) => d.boards.units);
    // (The units shown, as of the last sync: what's typed is read in them)
    let units = 'mm';
    const { row, id } = fieldRow(parent, labelKey, options);
    const box = element('span', 'dt-field-input', row);
    const input = element('input', 'dt-number', box);
    input.type = 'number';
    if (isLength) {
        suitBox(input);
    }
    input.id = id;
    input.step = String(step);
    if (!isLength) {
        input.inputMode = 'decimal';
    }
    // (Limits a number box keeps to; a length's text box is kept to them
    // by the design's own limits)
    if ((!isLength) && (options.min !== undefined)) {
        input.min = String(options.min);
    }
    if ((!isLength) && (options.max !== undefined)) {
        input.max = String(options.max);
    }
    if (options.optional) {
        input.placeholder = t('form.optional');
    }
    const unit = element('span', 'dt-unit', box);
    unit.textContent = t(unitKey);
    const key = 'field:' + labelKey;

    // Typing changes the design straight away (if what's typed is a number)
    input.addEventListener('input', () => {
        const text = input.value.trim();
        if (text === '') {
            if (options.optional) {
                ctx.change((d) => set(d, null), key);
            }
            return;
        }
        const value = isLength ? parseLength(text, units) : Number(text);
        if (Number.isFinite(value)) {
            ctx.change((d) => set(d, value), key);
        }
    });
    // Leaving the box shows the value actually used (e.g. brought within its limits)
    input.addEventListener('change', () => {
        ctx.endGroup();
        controls.sync(ctx.design());
    });
    // (A length's box is a text box, without a number box's own arrow
    // keys: Up and Down step it instead, within its limits)
    if (isLength) {
        input.addEventListener('keydown', (event) => {
            if ((event.key !== 'ArrowUp') && (event.key !== 'ArrowDown')) {
                return;
            }
            event.preventDefault();
            const typed = parseLength(input.value, units);
            const current = Number.isFinite(typed) ? typed : (get(ctx.design()) || 0);
            let next = stepLength(current, units, (event.key === 'ArrowUp') ? 1 : -1);
            if (options.min !== undefined) {
                next = Math.max(next, options.min);
            }
            if (options.max !== undefined) {
                next = Math.min(next, options.max);
            }
            input.value = boxText(next, units, decimals);
            ctx.change((d) => set(d, next), key);
        });
    }

    let slider = null;
    if (options.slider) {
        slider = element('input', 'dt-slider', row);
        slider.type = 'range';
        slider.step = String(options.slider.step || 'any');
        slider.setAttribute('aria-label', t(labelKey));
        slider.addEventListener('input', () => {
            ctx.change((d) => set(d, Number(slider.value)), key);
        });
        slider.addEventListener('change', () => ctx.endGroup());
    }

    const resolve = (v, design) => ((typeof v === 'function') ? v(design) : v);
    const controls = {
        row,
        input,
        slider,
        sync(design) {
            const value = get(design);
            if (isLength) {
                units = unitsOf(design);
                unit.textContent = unitLabel(units);
            }
            if (document.activeElement !== input) {
                if ((value === null) || (value === undefined)) {
                    input.value = '';
                }
                else {
                    input.value = isLength ? boxText(value, units, decimals) : numberText(value, decimals);
                }
            }
            if (slider) {
                slider.min = String(resolve(options.slider.min, design));
                slider.max = String(resolve(options.slider.max, design));
                slider.value = String((value === null) ? 0 : value);
            }
            applyState(row, slider ? [input, slider] : [input], options, design);
        },
    };
    return controls;
}

// A drop-down list.  choices: [{ value, labelKey }]
export function selectField(parent, ctx, options) {
    const { labelKey, choices, get, set } = options;
    const { row, id } = fieldRow(parent, labelKey, options);
    const select = element('select', 'dt-select', row);
    select.id = id;
    for (const c of choices) {
        const o = element('option', '', select);
        o.value = c.value;
        o.textContent = t(c.labelKey);
    }
    select.addEventListener('change', () => {
        ctx.change((d) => set(d, select.value));
        ctx.endGroup();
    });
    return {
        row,
        input: select,
        sync(design) {
            select.value = get(design);
            applyState(row, [select], options, design);
        },
    };
}

// A choice of a few options as a row of buttons, one pressed.  choices: [{ value, labelKey }]
export function segmentedField(parent, ctx, options) {
    const { labelKey, choices, get, set } = options;
    const { row } = fieldRow(parent, labelKey, options);
    const group = element('span', 'dt-segmented', row);
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', t(labelKey));
    const buttons = choices.map((c) => {
        const b = element('button', 'dt-segment', group);
        b.type = 'button';
        b.textContent = t(c.labelKey);
        b.dataset.value = c.value;
        b.addEventListener('click', () => {
            ctx.change((d) => set(d, c.value));
            ctx.endGroup();
        });
        return b;
    });
    return {
        row,
        sync(design) {
            const value = get(design);
            for (const b of buttons) {
                const on = (b.dataset.value === value);
                b.classList.toggle('dt-on', on);
                b.setAttribute('aria-pressed', String(on));
            }
            applyState(row, buttons, options, design);
        },
    };
}

// A line of text.  get(design) -> text; set(design, text)
export function textField(parent, ctx, options) {
    const { labelKey, get, set } = options;
    const { row, id } = fieldRow(parent, labelKey, options);
    const input = element('input', 'dt-text', row);
    input.type = 'text';
    input.id = id;
    if (options.placeholderKey) {
        input.placeholder = t(options.placeholderKey);
    }
    input.addEventListener('input', () => ctx.change((d) => set(d, input.value), 'field:' + labelKey));
    input.addEventListener('change', () => ctx.endGroup());
    return {
        row,
        input,
        sync(design) {
            if (document.activeElement !== input) {
                input.value = get(design);
            }
            applyState(row, [input], options, design);
        },
    };
}

// A tick box
export function checkboxField(parent, ctx, options) {
    const { labelKey, get, set } = options;
    const row = element('div', 'dt-field dt-check', parent);
    const label = element('label', '', row);
    const box = element('input', '', label);
    box.type = 'checkbox';
    label.appendChild(document.createTextNode(' ' + t(labelKey)));
    if (options.hintKey) {
        row.title = t(options.hintKey);
    }
    box.addEventListener('change', () => {
        ctx.change((d) => set(d, box.checked));
        ctx.endGroup();
    });
    return {
        row,
        input: box,
        sync(design) {
            box.checked = Boolean(get(design));
            applyState(row, [box], options, design);
        },
    };
}

// A button that does something to the design
export function buttonField(parent, ctx, options) {
    const row = element('div', 'dt-field dt-buttons', parent);
    const b = element('button', 'dt-text-btn', row);
    b.type = 'button';
    b.textContent = t(options.labelKey);
    if (options.hintKey) {
        b.title = t(options.hintKey);
    }
    b.addEventListener('click', () => {
        ctx.change((d) => options.action(d));
        ctx.endGroup();
    });
    return {
        row,
        input: b,
        sync(design) {
            applyState(row, [b], options, design);
        },
    };
}

export const FORM_CSS = `
.dt-field { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 10px; margin: 6px 0; }
.dt-field[hidden] { display: none; }
.dt-field-label { color: var(--dt-muted); }
/* (issue 36) A dotted leader from each label to its box, so it's clear which
   box is whose across the gap between them.  Not on tick boxes (whose label
   is beside the box) or button rows (nothing to lead to) */
.dt-root .dt-field:not(.dt-check):not(.dt-buttons):not(.dt-round) > .dt-field-label {
    flex: 1 1 auto; display: flex; align-items: baseline; gap: 6px; min-width: 0;
}
.dt-root .dt-field:not(.dt-check):not(.dt-buttons):not(.dt-round) > .dt-field-label::after {
    content: ''; flex: 1 1 12px; min-width: 12px; border-bottom: 1px dotted #b7bfca; transform: translateY(-3px);
}
.dt-field.dt-disabled .dt-field-label { opacity: 0.55; }
/* (issue 37) A line of information below a field, e.g. the SVG drawing's scale */
.dt-field.dt-note { display: block; margin-top: -2px; font-size: 12px; color: #7a8594; }
.dt-field.dt-note.dt-warning { color: #b0451b; }
.dt-field-input { display: inline-flex; align-items: center; gap: 4px; }
.dt-root input.dt-number { width: 84px; padding: 3px 6px; border: 1px solid var(--dt-border); border-radius: 4px; font: inherit; text-align: right; background: #fff; color: var(--dt-text); }
.dt-root input.dt-number:disabled { background: #f2f4f7; color: #8a93a0; }
.dt-unit { color: #7a8594; font-size: 12px; min-width: 22px; }
/* (issue 38) A unit chosen beside the box (the chisel's): a small mm / in switch in place of the unit */
.dt-field-input.dt-has-switch > .dt-unit { display: none; }
.dt-root .dt-unit-switch button.dt-segment { padding: 1px 6px; font-size: 12px; }
.dt-root input.dt-slider { flex: 1 0 100%; margin: 0; accent-color: var(--dt-accent); }
.dt-root input.dt-text { flex: 1; min-width: 120px; padding: 3px 6px; border: 1px solid var(--dt-border); border-radius: 4px; font: inherit; background: #fff; color: var(--dt-text); }
.dt-root input.dt-text[aria-invalid="true"] { border-color: #c0392b; outline-color: #c0392b; }
.dt-root select.dt-select { padding: 3px 4px; border: 1px solid var(--dt-border); border-radius: 4px; font: inherit; background: #fff; color: var(--dt-text); }
.dt-segmented { display: inline-flex; border: 1px solid #c8d0da; border-radius: 6px; overflow: hidden; }
.dt-root button.dt-segment { all: unset; padding: 4px 10px; cursor: pointer; font: inherit; --dt-fg: var(--dt-text); pointer-events: auto; }
.dt-root button.dt-segment + button.dt-segment { border-left: 1px solid #c8d0da; }
.dt-root button.dt-segment.dt-on { background: var(--dt-accent); --dt-fg: #fff; }
.dt-root button.dt-segment:focus-visible { outline: 2px solid var(--dt-accent); outline-offset: -2px; }
.dt-check label { cursor: pointer; }
.dt-root button.dt-text-btn {
    all: unset; display: inline-block; padding: 4px 11px; border: 1px solid var(--dt-accent); border-radius: 5px;
    --dt-fg: var(--dt-accent); background: #fff; cursor: pointer; font: inherit; pointer-events: auto;
}
.dt-root button.dt-text-btn:hover { background: #eef4fc; }
.dt-root button.dt-text-btn:disabled { opacity: 0.45; cursor: default; }
.dt-root button.dt-text-btn:focus-visible { outline: 2px solid var(--dt-accent); outline-offset: 1px; }
`;
