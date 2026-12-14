// Unit tests of undo and redo (src/dt_history.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { defaultDesign } from '../src/dt_model.js';
import { History } from '../src/dt_history.js';

function withWidth(width) {
    const d = defaultDesign();
    d.boards.width = width;
    return d;
}

test('undo and redo step through the changes', () => {
    const h = new History(withWidth(100));
    assert.ok(!h.canUndo());
    h.push(withWidth(110));
    h.push(withWidth(120));
    assert.equal(h.undo().boards.width, 110);
    assert.equal(h.undo().boards.width, 100);
    assert.equal(h.undo(), null);
    assert.equal(h.redo().boards.width, 110);
    // A new change forgets what was undone
    h.push(withWidth(130));
    assert.ok(!h.canRedo());
    assert.equal(h.undo().boards.width, 110);
});

test('changes with the same key are one step until the group ends', () => {
    const h = new History(withWidth(100));
    h.push(withWidth(101), 'drag');
    h.push(withWidth(102), 'drag');
    h.push(withWidth(103), 'drag');
    assert.equal(h.undo().boards.width, 100);
    h.redo();
    h.endGroup();
    h.push(withWidth(104), 'drag');
    assert.equal(h.undo().boards.width, 103);
});

test('the designs kept are copies', () => {
    const d = withWidth(100);
    const h = new History(d);
    d.boards.width = 5;
    assert.equal(h.current().boards.width, 100);
    h.current().boards.width = 7;
    assert.equal(h.current().boards.width, 100);
});
