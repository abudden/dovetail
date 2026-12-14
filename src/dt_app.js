// dt_app.js
//
// The application shell (see docs/plan.md, section 3): the toolbar, the
// drawing area and, below it (or beside it, when the application fills a
// wide window), the layout strip, the settings tabs and the presets.
//
// The design is plain data (dt_model.js).  Every change goes through
// change(mutate, key): the design is copied, changed, normalised, recorded
// for undo (dt_history.js), shown everywhere, and saved in the browser
// (autosave) a moment later.

import { wholeBox } from './dt_corner.js';
import { warningText } from './dt_names.js';
import { addStyles, BASE_CSS } from './dt_styles.js';
import { element } from './dt_dom.js';
import { ICONS } from './dt_icons.js';
import { t } from './dt_i18n.js';
import { defaultDesign, cloneDesign, normaliseDesign, serialiseDesign, parseDesign, DesignFileError } from './dt_model.js';
import { layoutFor } from './dt_layout.js';
import { ExportWindow, EXPORT_WINDOW_CSS } from './dt_export_window.js';
import { createView2D } from './dt_view2d.js';
import { History } from './dt_history.js';
import { FORM_CSS } from './dt_form.js';
import { Panels, PANELS_CSS } from './dt_panels.js';
import { Help, HELP_CSS } from './dt_help.js';
import { LayoutStrip, STRIP_CSS } from './dt_strip.js';
import { addLongPressTips } from './dt_longpress.js';
import { PresetBar, PRESETS_CSS, applyPreset } from './dt_presets.js';
import { loadSetting, saveSetting } from './dt_storage.js';
import { Mode3D } from './dt_mode3d.js';

// How long after the last change the design is saved in the browser (ms)
const AUTOSAVE_DELAY = 500;
// How long a message (e.g. a file that couldn't be read) is shown (ms)
const TOAST_TIME = 6000;
// How long the start-up tip about the full-window button stays (ms)
const TIP_TIME = 5000;
// How long a long-pressed button's tooltip stays (ms)
const LONG_PRESS_TIP_TIME = 4000;
// The application is laid out side by side when it fills a window at
// least this wide (pixels)
const WIDE = 960;

// The file name for a design: its name (without characters that file
// systems don't allow), or "dovetail", then the extension (the design file's
// own unless another is given, e.g. ".dxf" for an export)
export function fileNameFor(design, extension = '.dovetail.json') {
    const name = design.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim();
    return ((name === '') ? 'dovetail' : name) + extension;
}

export class App {
    // root: the page's #dovetail element, which the application fills
    constructor(root) {
        addStyles('base', BASE_CSS);
        this.root = root;
        // The page's placeholder (loading message, styles) is replaced
        root.removeAttribute('style');
        root.innerHTML = '';
        root.classList.add('dt-root');
        // Focusable, so that keyboard shortcuts work once it's been clicked
        root.tabIndex = 0;
        this.buttons = {};

        addStyles('form', FORM_CSS);
        addStyles('panels', PANELS_CSS);
        addStyles('strip', STRIP_CSS);
        addStyles('presets', PRESETS_CSS);
        addStyles('app', APP_CSS);
        addStyles('help', HELP_CSS);
        addStyles('exportWindow', EXPORT_WINDOW_CSS);

        // The design being worked on: the one saved in the browser last
        // time, if there is one (and it can be read), or a new one
        this.design = this.restore();
        this.history = new History(this.design);
        // The selected pin or tail (index into the layout's elements), or null
        this.selected = null;
        // The layout mode to go back to when a generator setting is changed
        // in a custom layout (see dt_panels.js)
        this.generatedMode = (this.design.layout.mode === 'custom') ? 'equal' : this.design.layout.mode;
        this.autosaveTimer = null;
        this.toastTimer = null;

        this.toolbar = element('div', 'dt-toolbar', root);
        this.toolbar.setAttribute('role', 'toolbar');
        this.toolbar.setAttribute('aria-label', t('toolbar.label'));
        this.body = element('div', 'dt-body', root);
        this.view = element('div', 'dt-view', this.body);
        this.view2d = createView2D(this.view, addStyles);
        this.view2d.onInteract = () => this.root.focus({ preventScroll: true });
        this.view2d.onSelect = (index) => this.select(index);
        // Clicking a board's thickness on the drawing shows it on the Boards tab
        this.view2d.onEditField = (key) => this.panels.focusField('boards', key);
        // The 3D view (created when it's first shown)
        this.mode3d = new Mode3D(this.view, addStyles, () => this.root.focus({ preventScroll: true }));
        // Which view is shown: '2d' or '3d'
        this.viewMode = '2d';
        // Problems with the layout, over the bottom of the view
        this.status = element('div', 'dt-status', this.view);
        this.status.setAttribute('role', 'status');
        // Messages that come and go (e.g. a file that couldn't be read)
        this.toast = element('div', 'dt-toast', this.view);
        this.toast.setAttribute('role', 'alert');
        this.toast.hidden = true;
        // A tip pointing at a toolbar button (e.g. the start-up one about
        // filling the window): over the whole application, as the button
        // is in the toolbar rather than the view
        this.tip = element('div', 'dt-tip', root);
        this.tip.setAttribute('role', 'status');
        this.tipTimer = null;
        // The help panel, and the welcome card on the first visit
        this.help = new Help(this.view, () => this.updateButtons());

        // The controls: the layout strip, the settings tabs and the presets
        this.controls = element('div', 'dt-controls', this.body);
        const ctx = {
            change: (mutate, key) => this.change(mutate, key),
            endGroup: () => this.history.endGroup(),
            design: () => this.design,
            lastGeneratedMode: () => this.generatedMode,
            select: (index) => this.select(index),
            selection: () => this.selected,
            // The export window's downloads, named after the design
            download: (content, extension, type) => this.download(content, fileNameFor(this.design, extension), type),
            fileName: (extension) => fileNameFor(this.design, extension),
            toast: (message) => this.showToast(message),
            // Shows a design in the drawing without changing anything (null:
            // back to the design itself), with a note over the drawing
            preview: (design, note = null) => this.preview(design, note),
            // The Reset to defaults button (under the view, by the tabs)
            resetDefaults: () => this.resetDefaults(),
        };
        this.strip = new LayoutStrip(this.controls, ctx);
        this.panels = new Panels(this.controls, ctx);
        // The export window (the toolbar's Export button), over the whole
        // application, with the export settings and downloads
        this.exportWindow = new ExportWindow(root, () => this.updateButtons());
        this.panels.buildExport(this.exportWindow.body, '-window');
        this.presets = new PresetBar(this.controls, (name) => {
            this.change((d) => applyPreset(d, name));
            this.history.endGroup();
        });

        // Design files are opened with a (hidden) file input
        this.fileInput = element('input', 'dt-file-input', root);
        this.fileInput.type = 'file';
        this.fileInput.accept = '.json,application/json';
        this.fileInput.hidden = true;
        this.fileInput.addEventListener('change', () => {
            const file = this.fileInput.files[0];
            this.fileInput.value = '';
            if (file) {
                this.openFile(file);
            }
        });

        this.buildToolbar();
        // On a touch screen, holding a toolbar button shows its tooltip
        // (issue 52)
        addLongPressTips(this.toolbar, (button, text) => this.showTip(button, text, LONG_PRESS_TIP_TIME));
        this.refresh();

        root.addEventListener('keydown', (e) => this.onKeyDown(e));
        document.addEventListener('fullscreenchange', () => {
            this.updateLayout();
            this.updateButtons();
        });
        new ResizeObserver(() => this.updateLayout()).observe(root);
        this.updateLayout();
        // On start-up, point out the button that makes the application
        // bigger (issue 49), unless it already fills the window or screen.
        // (After the first layout, so that the button is where it will be.)
        requestAnimationFrame(() => {
            if (!this.isFilling()) {
                this.showTip(this.buttons.fullWindow, t('tip.fullWindow'), TIP_TIME);
            }
        });
    }

    // Whether the application fills the browser window or the screen
    isFilling() {
        return (this.root.classList.contains('dt-fullwindow') || (document.fullscreenElement === this.root));
    }

    // Shows a brief message below a toolbar button, with a small triangle
    // pointing up at the button, for time ms (as the STEP viewer does).
    // Pressing any toolbar button hides it.
    showTip(button, text, time) {
        this.tip.textContent = text;
        // Positions are inside the application's border
        const rootRect = this.root.getBoundingClientRect();
        const originX = rootRect.left + this.root.clientLeft;
        const originY = rootRect.top + this.root.clientTop;
        const rect = button.getBoundingClientRect();
        const centre = (rect.left + (rect.width / 2)) - originX;
        this.tip.style.top = `${(rect.bottom - originY) + 7}px`;
        // Starting a little to the left of the button, but kept within the
        // application (a button near the right-hand end pushes it left)
        const left = Math.max(4, Math.min(centre - 26, this.root.clientWidth - this.tip.offsetWidth - 4));
        this.tip.style.left = `${left}px`;
        this.tip.style.setProperty('--dt-tip-arrow', `${centre - left}px`);
        this.tip.classList.add('dt-show');
        clearTimeout(this.tipTimer);
        this.tipTimer = setTimeout(() => this.hideTip(), time);
    }

    hideTip() {
        clearTimeout(this.tipTimer);
        this.tip.classList.remove('dt-show');
    }

    // ---------------------------------------------------------------------
    // Toolbar
    // ---------------------------------------------------------------------

    // Adds an icon button.  title is the key of its tooltip text.
    addButton(name, titleKey, action) {
        const b = element('button', 'dt-btn', this.toolbar, ICONS[name]);
        b.type = 'button';
        this.setButtonTitle(b, titleKey);
        b.addEventListener('click', () => {
            // A tip about a button has served its purpose once any is pressed
            this.hideTip();
            action();
            this.updateButtons();
            // A button that has just been disabled (e.g. Undo, with nothing
            // more to undo) loses the focus, and with it the keyboard
            // shortcuts: give the focus back to the application
            if (b.disabled) {
                this.root.focus({ preventScroll: true });
            }
        });
        this.buttons[name] = b;
        return b;
    }

    // Adds a button with text (e.g. "2D"), and a tooltip
    addTextButton(parent, name, labelKey, titleKey, action) {
        const b = element('button', 'dt-btn dt-text', parent);
        b.type = 'button';
        b.textContent = t(labelKey);
        b.title = t(titleKey);
        b.addEventListener('click', () => {
            action();
            this.updateButtons();
        });
        this.buttons[name] = b;
        return b;
    }

    setButtonTitle(button, titleKey) {
        const title = t(titleKey);
        button.title = title;
        button.setAttribute('aria-label', title);
    }

    // (issue 26) New and Export first, as the most used; Open and Download
    // (saving the design, which the browser also remembers) last, before
    // the gap, as the least used
    buildToolbar() {
        this.addButton('newDesign', 'toolbar.new', () => this.newDesign());
        this.addButton('export', 'toolbar.export', () => this.exportWindow.toggle());
        element('span', 'dt-sep', this.toolbar);
        this.addButton('undo', 'toolbar.undo', () => this.undo());
        this.addButton('redo', 'toolbar.redo', () => this.redo());
        element('span', 'dt-sep', this.toolbar);
        // The choice of view: 2D or 3D
        this.viewButtons = element('span', 'dt-view-switch', this.toolbar);
        this.viewButtons.setAttribute('role', 'group');
        this.viewButtons.setAttribute('aria-label', t('toolbar.viewChoice'));
        this.addTextButton(this.viewButtons, 'view2d', 'toolbar.view2d', 'toolbar.view2dHint', () => this.setViewMode('2d'));
        this.addTextButton(this.viewButtons, 'view3d', 'toolbar.view3d', 'toolbar.view3dHint', () => this.setViewMode('3d'));
        element('span', 'dt-sep', this.toolbar);
        this.addButton('fit', 'toolbar.fit', () => this.fitView());
        this.addButton('dimensions', 'toolbar.dimensions', () => this.view2d.setShowDimensions(!this.view2d.showDimensions));
        // The 3D view's options
        this.addButton('wholeBox', 'toolbar.wholeBox', () => this.mode3d.setWhole(!this.mode3d.whole));
        this.addButton('apart', 'toolbar.apart', () => this.mode3d.setApart(!this.mode3d.apart));
        this.addButton('seeThrough', 'toolbar.seeThrough', () => this.mode3d.setSeeThrough(!this.mode3d.seeThrough));
        this.addButton('resetView', 'toolbar.resetView', () => this.mode3d.ensureView().resetView());
        // Perspective or orthographic (issue 53): the icon shows the current
        // projection, as in the STEP viewer
        const projection = this.addButton('projection', 'toolbar.perspective', () => {
            this.mode3d.setProjection((this.mode3d.projection === 'perspective') ? 'orthographic' : 'perspective');
        });
        // (Its icon is one of two, set in updateButtons(): this is the first)
        projection.innerHTML = ICONS.perspective;
        element('span', 'dt-sep', this.toolbar);
        this.addButton('open', 'toolbar.open', () => this.fileInput.click());
        this.addButton('save', 'toolbar.save', () => this.save());
        // Everything else goes before this spacer, on the left; the window
        // controls stay on the right
        this.toolbarFeatures = element('span', 'dt-spacer', this.toolbar);
        this.addButton('help', 'toolbar.help', () => this.help.toggle());
        this.addButton('fullWindow', 'toolbar.fullWindow', () => this.toggleFullWindow());
        this.addButton('fullScreen', 'toolbar.fullScreen', () => this.toggleFullScreen());
    }

    // Shows the buttons' current states (active, icon, tooltip)
    updateButtons() {
        this.buttons.undo.disabled = !this.history.canUndo();
        this.buttons.redo.disabled = !this.history.canRedo();
        const in3d = (this.viewMode === '3d');
        this.setPressed(this.buttons.view2d, !in3d);
        this.setPressed(this.buttons.view3d, in3d);
        this.buttons.dimensions.hidden = in3d;
        this.setPressed(this.buttons.dimensions, this.view2d.showDimensions);
        for (const name of ['wholeBox', 'apart', 'seeThrough', 'resetView', 'projection']) {
            this.buttons[name].hidden = !in3d;
        }
        // A whole box can't be shown for every shape of box (dt_corner.js)
        const shape = wholeBox(this.design);
        this.buttons.wholeBox.disabled = !shape.available;
        this.setButtonTitle(this.buttons.wholeBox, shape.available ? 'toolbar.wholeBox' : shape.reason);
        this.setPressed(this.buttons.wholeBox, this.mode3d.whole);
        this.setPressed(this.buttons.apart, this.mode3d.apart);
        this.setPressed(this.buttons.seeThrough, this.mode3d.seeThrough);
        const ortho = (this.mode3d.projection === 'orthographic');
        this.buttons.projection.innerHTML = ortho ? ICONS.orthographic : ICONS.perspective;
        this.setButtonTitle(this.buttons.projection, ortho ? 'toolbar.orthographic' : 'toolbar.perspective');
        this.setPressed(this.buttons.help, this.help.isOpen);
        this.setPressed(this.buttons.export, this.exportWindow.isOpen);
        const full = this.root.classList.contains('dt-fullwindow');
        this.buttons.fullWindow.classList.toggle('dt-active', full);
        this.setButtonTitle(this.buttons.fullWindow, full ? 'toolbar.exitFullWindow' : 'toolbar.fullWindow');
        const fs = (document.fullscreenElement === this.root);
        this.buttons.fullScreen.innerHTML = fs ? ICONS.exitFull : ICONS.fullScreen;
        this.setButtonTitle(this.buttons.fullScreen, fs ? 'toolbar.exitFullScreen' : 'toolbar.fullScreen');
        // Some browsers (e.g. on iPhones) can't make an element fill the screen
        this.buttons.fullScreen.hidden = !document.fullscreenEnabled;
    }

    setPressed(button, pressed) {
        button.classList.toggle('dt-active', pressed);
        button.setAttribute('aria-pressed', String(pressed));
    }

    // Shows the 2D or the 3D view
    setViewMode(mode) {
        this.viewMode = mode;
        if (mode === '3d') {
            this.view2d.svg.style.display = 'none';
            this.mode3d.show(this.design);
        }
        else {
            this.mode3d.hide();
            this.view2d.svg.style.display = '';
            this.view2d.onResize();
        }
        this.updateButtons();
    }

    // A different design: both views are fitted to it (the 3D view when it
    // has been rebuilt)
    refitViews() {
        this.view2d.fit();
        if (this.mode3d.view) {
            this.mode3d.view.fitted = true;
        }
    }

    // Zooms the view that's shown to fit
    fitView() {
        if (this.viewMode === '3d') {
            this.mode3d.ensureView().zoomToFit();
        }
        else {
            this.view2d.fit();
        }
    }

    // Commands from the 3D mouse's buttons (dt_spacemouse.js): in the 2D
    // view, fitting and the starting view are the same, and the joint
    // can't be shown apart
    command3d(name) {
        if (this.viewMode === '2d') {
            if ((name === 'fit') || (name === 'reset')) {
                this.view2d.fit();
            }
        }
        else if (name === 'fit') {
            this.mode3d.ensureView().zoomToFit();
        }
        else if (name === 'reset') {
            this.mode3d.ensureView().resetView();
        }
        else if (name === 'apart') {
            this.mode3d.setApart(!this.mode3d.apart);
        }
        this.updateButtons();
    }

    toggleFullWindow() {
        const full = !this.root.classList.contains('dt-fullwindow');
        this.root.classList.toggle('dt-fullwindow', full);
        // Stop the page scrolling behind the application
        document.documentElement.style.overflow = full ? 'hidden' : '';
        this.root.focus({ preventScroll: true });
        this.updateLayout();
        this.updateButtons();
    }

    // Side by side (view on the left, controls on the right) when the
    // application fills a wide window; otherwise the controls go below the
    // view, as on the page
    updateLayout() {
        const filling = this.isFilling();
        const wide = filling && (this.root.clientWidth >= WIDE);
        this.root.classList.toggle('dt-wide', wide);
    }

    toggleFullScreen() {
        if (document.fullscreenElement === this.root) {
            document.exitFullscreen();
        }
        else {
            // Refused if not allowed (e.g. in some frames): nothing to do
            this.root.requestFullscreen().catch(() => {});
        }
    }

    // ---------------------------------------------------------------------
    // The design
    // ---------------------------------------------------------------------

    // Makes a change to the design.  mutate(design) changes the copy it is
    // given (or returns a new design).  key: changes with the same key are
    // one undo step, until the history's group is ended (dt_history.js).
    change(mutate, key = null) {
        const copy = cloneDesign(this.design);
        const result = mutate(copy);
        const design = normaliseDesign(result || copy);
        if (design.layout.mode !== 'custom') {
            this.generatedMode = design.layout.mode;
        }
        this.design = design;
        this.history.push(design, key);
        this.refresh();
        this.scheduleAutosave();
    }

    // Replaces the design being worked on (as one undo step)
    setDesign(design) {
        this.change(() => normaliseDesign(design));
        this.history.endGroup();
    }

    // Shows the design everywhere
    refresh() {
        const layout = layoutFor(this.design);
        if ((this.selected !== null) && (this.selected >= layout.elements.length)) {
            this.selected = null;
        }
        this.view2d.selected = this.selected;
        this.view2d.setDesign(this.design);
        this.mode3d.update(this.design);
        this.strip.sync(this.design, layout);
        this.panels.sync(this.design);
        this.presets.sync(this.design);
        this.showStatus(layout);
        this.updateButtons();
    }

    // Shows a design in the 2D view and the layout strip for a moment, as a preview (e.g. of
    // the layout rounded to the rule's marks), with a note saying so; null
    // goes back to the design being worked on.  Any change to the design
    // ends the preview.
    preview(design, note = null) {
        if (design === null) {
            if (this.previewing) {
                this.previewing = false;
                this.view2d.setDesign(this.design);
                const layout = layoutFor(this.design);
                this.strip.sync(this.design, layout);
                this.showStatus(layout);
            }
            return;
        }
        this.previewing = true;
        const shown = normaliseDesign(design);
        this.view2d.setDesign(shown);
        // (The layout strip too: it only shows the widths)
        this.strip.sync(shown, layoutFor(shown));
        this.status.innerHTML = '';
        element('div', 'dt-chip-preview', this.status).textContent = note;
        this.status.hidden = false;
    }

    // Problems with the layout (e.g. pins too narrow for the chisel)
    showStatus(layout) {
        this.previewing = false;
        this.status.innerHTML = '';
        for (const w of layout.warnings) {
            element('div', 'dt-chip-warning', this.status).textContent = warningText(w, this.design);
        }
        this.status.hidden = (layout.warnings.length === 0);
    }

    // Selects a pin or tail (index into the layout's elements), or nothing
    select(index) {
        this.selected = index;
        this.refresh();
    }

    // Selects the next (step 1) or previous (step -1) pin or tail
    selectStep(step) {
        const count = layoutFor(this.design).elements.length;
        if (this.selected === null) {
            this.select((step > 0) ? 0 : (count - 1));
        }
        else {
            this.select((((this.selected + step) % count) + count) % count);
        }
    }

    undo() {
        const design = this.history.undo();
        if (design) {
            this.design = design;
            this.refresh();
            this.scheduleAutosave();
        }
    }

    redo() {
        const design = this.history.redo();
        if (design) {
            this.design = design;
            this.refresh();
            this.scheduleAutosave();
        }
    }

    // A new design (it can be undone, so nothing is lost)
    // (A new design starts on the Boards tab, as the page does: its sizes
    // come first.  Reset to defaults, below, stays on the tab it's used from.)
    newDesign() {
        this.selected = null;
        this.setDesign(defaultDesign());
        this.refitViews();
        this.panels.select('boards');
    }

    // Every setting back to its default (issue 29), keeping the design's
    // name (unlike New, which starts a new design): one step to undo, and
    // a message says so
    resetDefaults() {
        const name = this.design.name;
        this.selected = null;
        this.setDesign({ ...defaultDesign(), name });
        this.refitViews();
        this.showToast(t('reset.done'));
    }

    // ---------------------------------------------------------------------
    // Files and autosave
    // ---------------------------------------------------------------------

    // Downloads the design as a file
    save() {
        this.download(serialiseDesign(this.design), fileNameFor(this.design), 'application/json');
    }

    // Downloads text (a design or an export) as a file called fileName
    download(content, fileName, type) {
        const blob = new Blob([content], { type });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        // Give the browser time to start the download before the URL goes
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    }

    // Reads a design file (a File from the file input or a drop)
    async openFile(file) {
        let text;
        try {
            text = await file.text();
        }
        catch (e) {
            this.showToast(t('file.error.read'));
            return;
        }
        this.openText(text, file.name);
    }

    // Opens a design from a file's text; fileName gives the design a name
    // if it hasn't got one
    openText(text, fileName = '') {
        try {
            const design = parseDesign(text);
            if ((design.name === '') && fileName) {
                design.name = fileName.replace(/\.json$/i, '').replace(/\.dovetail$/i, '');
            }
            this.selected = null;
            this.setDesign(design);
            this.refitViews();
        }
        catch (e) {
            this.showToast((e instanceof DesignFileError) ? t(e.key) : t('file.error.read'));
        }
    }

    // The design saved in the browser last time, or a new one
    restore() {
        const text = loadSetting('design');
        if (text) {
            try {
                return parseDesign(text);
            }
            catch (e) {
                // Unreadable (e.g. saved by a newer version): start afresh
            }
        }
        return defaultDesign();
    }

    scheduleAutosave() {
        clearTimeout(this.autosaveTimer);
        this.autosaveTimer = setTimeout(() => saveSetting('design', serialiseDesign(this.design)), AUTOSAVE_DELAY);
    }

    showToast(message) {
        this.toast.textContent = message;
        this.toast.hidden = false;
        clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => {
            this.toast.hidden = true;
        }, TOAST_TIME);
    }

    // ---------------------------------------------------------------------
    // Keyboard
    // ---------------------------------------------------------------------

    onKeyDown(e) {
        const ctrl = (e.ctrlKey || e.metaKey) && (!e.altKey);
        // Typing in a box: the box has the keys (including its own undo)
        const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) && (e.target.type !== 'checkbox');
        // Saving and opening work wherever the focus is in the application
        if (ctrl && ((e.key === 's') || (e.key === 'S'))) {
            this.save();
            e.preventDefault();
            return;
        }
        if (ctrl && ((e.key === 'o') || (e.key === 'O'))) {
            this.fileInput.click();
            e.preventDefault();
            return;
        }
        if (typing) {
            return;
        }
        // The help (from anywhere in the application but a box)
        if ((e.key === '?') && (!ctrl) && (!e.altKey)) {
            this.help.toggle();
            e.preventDefault();
            return;
        }
        if (ctrl && (e.key.toLowerCase() === 'z')) {
            if (e.shiftKey) {
                this.redo();
            }
            else {
                this.undo();
            }
            e.preventDefault();
            return;
        }
        if (ctrl && (e.key.toLowerCase() === 'y')) {
            this.redo();
            e.preventDefault();
            return;
        }
        // The other keys only with the application itself focused (not a
        // button or tab in it, which have their own keys)
        if (e.target !== this.root) {
            return;
        }
        if (e.key === 'Escape') {
            if (this.exportWindow.isOpen) {
                this.exportWindow.close();
            }
            else if (this.help.isOpen) {
                this.help.close();
            }
            else if (this.selected !== null) {
                this.select(null);
            }
            else if (this.root.classList.contains('dt-fullwindow')) {
                this.toggleFullWindow();
            }
            e.preventDefault();
            return;
        }
        if ((!ctrl) && (!e.altKey)) {
            // E: the export window
            if ((e.key === 'e') || (e.key === 'E')) {
                this.exportWindow.toggle();
                e.preventDefault();
                return;
            }
            if ((e.key === ']') || (e.key === '[')) {
                this.selectStep((e.key === ']') ? 1 : -1);
                e.preventDefault();
                return;
            }
            if ((e.key === '+') || (e.key === '=') || (e.key === '-')) {
                const step = (e.key === '-') ? -1 : 1;
                this.change((d) => {
                    d.layout.tails += step;
                    if (d.layout.mode === 'custom') {
                        d.layout.mode = this.generatedMode;
                        d.layout.elements = null;
                    }
                });
                this.history.endGroup();
                e.preventDefault();
                return;
            }
        }
        const used = (this.viewMode === '3d') ? this.mode3d.onKeyDown(e) : this.view2d.onKeyDown(e);
        if (used) {
            e.preventDefault();
            this.updateButtons();
        }
    }
}

// The layout of the application (the base layout is in dt_styles.js)
const APP_CSS = `
.dt-view-switch { display: inline-flex; gap: 1px; }
.dt-root button.dt-btn.dt-text { padding: 0 8px; font-weight: 600; font-size: 13px; }
.dt-body { flex: 1; display: flex; flex-direction: column; min-height: 0; }
.dt-controls { background: #fff; }
.dt-root.dt-fullwindow .dt-body, .dt-root:fullscreen .dt-body { overflow: hidden; }
.dt-root.dt-fullwindow:not(.dt-wide) .dt-controls, .dt-root:fullscreen:not(.dt-wide) .dt-controls { max-height: 50%; overflow-y: auto; }
.dt-root.dt-wide .dt-body { flex-direction: row; }
.dt-root.dt-wide .dt-controls { width: 400px; flex: none; overflow-y: auto; border-left: 1px solid var(--dt-border); }
.dt-root.dt-wide .dt-controls .dt-strip { border-top: none; }
.dt-root.dt-wide .dt-panel { grid-template-columns: 1fr; }
.dt-status { position: absolute; left: 8px; top: 8px; right: 8px; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; pointer-events: none; }
.dt-status[hidden] { display: none; }
.dt-chip-preview { padding: 3px 10px; border-radius: 12px; background: #e3eefb; border: 1px solid #2f6fbf; color: #173a66; font-size: 13px; }
.dt-chip-warning { padding: 3px 10px; border-radius: 12px; background: #fff4d6; border: 1px solid #e0b84c; color: #5c4300; font-size: 13px; }
.dt-toast { position: absolute; bottom: 8px; left: 50%; transform: translateX(-50%); max-width: 90%; padding: 6px 14px; border-radius: 6px; background: #3a2020; color: #fff; font-size: 13px; }
.dt-toast[hidden] { display: none; }
.dt-tip {
    position: absolute; top: 0; left: 0; z-index: 10; max-width: 260px; padding: 5px 10px; border-radius: 4px;
    background: #2b3138; color: #fff; font-size: 13px; line-height: 1.35; box-shadow: 0 1px 5px rgba(0, 0, 0, 0.3);
    pointer-events: none; opacity: 0; visibility: hidden; transition: opacity 0.3s, visibility 0.3s;
}
.dt-tip.dt-show { opacity: 1; visibility: visible; }
/* A small triangle pointing up at the button the tip is about */
.dt-tip::before {
    content: ''; position: absolute; top: -6px; left: var(--dt-tip-arrow, 20px); margin-left: -6px;
    border: 6px solid transparent; border-top: none; border-bottom-color: #2b3138;
}
`;
