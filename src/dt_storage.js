// dt_storage.js
//
// Things remembered between visits, in the browser's local storage (the
// design being worked on, so that it is still there when the page is
// reloaded).  Storage may be unavailable (e.g. in some private browsing
// modes, or if it is full), in which case nothing is remembered: that is
// never an error.  (Adapted from the STEP Viewer.)

const PREFIX = 'dovetail.';

// The text stored under name, or null
export function loadSetting(name) {
    try {
        return window.localStorage.getItem(PREFIX + name);
    }
    catch (e) {
        return null;
    }
}

// Stores text under name; value null removes it
export function saveSetting(name, value) {
    try {
        if ((value === null) || (value === undefined)) {
            window.localStorage.removeItem(PREFIX + name);
        }
        else {
            window.localStorage.setItem(PREFIX + name, value);
        }
    }
    catch (e) {
        // Not remembered
    }
}
