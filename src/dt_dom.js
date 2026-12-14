// dt_dom.js
//
// Small helpers for building the user interface.

// Creates an element with the given tag and class, optionally appends it to
// a parent, and optionally sets its contents.  The contents are HTML, so
// must only ever come from the application itself (icons, or text from the
// string tables): never from a design file or anything else the user
// supplies (use textContent for those).
export function element(tag, className, parent = null, html = null) {
    const e = document.createElement(tag);
    if (className) {
        e.className = className;
    }
    if (html !== null) {
        e.innerHTML = html;
    }
    if (parent) {
        parent.appendChild(e);
    }
    return e;
}
