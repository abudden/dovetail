// dt_longpress.js
//
// Long-press tips for a toolbar (issue 52): on a touch screen there is no
// hovering, so a button's tooltip (its title) is never seen.  Holding a
// finger on a toolbar button for LONG_PRESS ms instead shows the tooltip as
// a tip pointing at the button, and the press then does nothing else (the
// click that some browsers send when the finger is lifted is swallowed).
//
// The same module is in the STEP Viewer (abudden/stepviewer, as
// src/sv_longpress.js, its issue 42), so that the two tools behave alike:
// keep the two copies the same apart from this header.  Each application
// passes in its own way of showing a tip.

// How long a finger must be held on a button (ms): about as long as the
// browsers' own long press
export const LONG_PRESS = 500;

// How far a finger may move (CSS pixels) and still be a long press, not
// the start of a scroll
const SLOP = 10;

// toolbar: the element holding the buttons.  showTip(button, text) shows
// text as a tip pointing at button.
export function addLongPressTips(toolbar, showTip) {
    const win = toolbar.ownerDocument.defaultView;
    // The press being timed: { button, x, y, pointerId, timer }, or null
    let press = null;
    // Whether the next click on the toolbar is the end of a long press,
    // which should do nothing but leave the tip up
    let swallowClick = false;

    function cancel() {
        if (press !== null) {
            clearTimeout(press.timer);
            press = null;
        }
    }

    toolbar.addEventListener('pointerdown', (e) => {
        cancel();
        swallowClick = false;
        // Fingers and pens only: a mouse has its tooltips
        if ((e.pointerType !== 'touch') && (e.pointerType !== 'pen')) {
            return;
        }
        const button = e.target.closest('button');
        if ((button === null) || (!toolbar.contains(button)) || (!button.title)) {
            return;
        }
        press = {
            button,
            x: e.clientX,
            y: e.clientY,
            pointerId: e.pointerId,
            timer: setTimeout(() => {
                swallowClick = true;
                showTip(button, button.title);
                press = null;
            }, LONG_PRESS),
        };
    });
    toolbar.addEventListener('pointermove', (e) => {
        if ((press !== null) && (e.pointerId === press.pointerId)) {
            const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y);
            if (moved > SLOP) {
                cancel();
            }
        }
    });
    // A finger lifted (or taken by a scroll) before the time is up: an
    // ordinary tap
    for (const type of ['pointerup', 'pointercancel']) {
        toolbar.addEventListener(type, cancel);
    }

    // The click after a long press (if the browser sends one): stopped on
    // the way down, before anything else sees it (window, capture phase)
    win.addEventListener('click', (e) => {
        if (swallowClick && toolbar.contains(e.target)) {
            swallowClick = false;
            e.preventDefault();
            e.stopPropagation();
        }
    }, true);

    // The browser's own long-press menu (and, on iPhones, its callout)
    // would cover the tip
    toolbar.addEventListener('contextmenu', (e) => {
        if (e.target.closest('button') !== null) {
            e.preventDefault();
        }
    });
    toolbar.style.webkitTouchCallout = 'none';
}
