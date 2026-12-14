// dt_history.js
//
// Undo and redo: a list of designs (each a complete copy: they are small),
// and where we are in it.
//
// A continuous edit (dragging a boundary in the layout strip, moving a
// slider, typing a number) makes many changes; they are coalesced into one
// step by giving them the same key: a change with the same key as the
// previous one replaces it instead of adding a step.  endGroup() ends the
// coalescing (e.g. when the drag ends or the field loses the focus), so the
// next change with that key starts a new step.
//
// No browser dependencies.

import { cloneDesign } from './dt_model.js';

// The most steps kept (the oldest are dropped)
const LIMIT = 200;

export class History {
    constructor(design) {
        this.steps = [cloneDesign(design)];
        this.index = 0;
        this.groupKey = null;
    }

    // The current design (a copy, so it can't be changed by accident)
    current() {
        return cloneDesign(this.steps[this.index]);
    }

    // Records a new design.  key: changes with the same key (until endGroup())
    // are one step.  Anything that had been undone is forgotten.
    push(design, key = null) {
        this.steps.length = this.index + 1;
        if ((key !== null) && (key === this.groupKey) && (this.index > 0)) {
            this.steps[this.index] = cloneDesign(design);
            return;
        }
        this.steps.push(cloneDesign(design));
        if (this.steps.length > LIMIT) {
            this.steps.shift();
        }
        this.index = this.steps.length - 1;
        this.groupKey = key;
    }

    endGroup() {
        this.groupKey = null;
    }

    canUndo() {
        return (this.index > 0);
    }

    canRedo() {
        return (this.index < (this.steps.length - 1));
    }

    // Goes back a step; returns the design then (or null if there's nothing to undo)
    undo() {
        this.groupKey = null;
        if (!this.canUndo()) {
            return null;
        }
        this.index -= 1;
        return this.current();
    }

    redo() {
        this.groupKey = null;
        if (!this.canRedo()) {
            return null;
        }
        this.index += 1;
        return this.current();
    }
}
