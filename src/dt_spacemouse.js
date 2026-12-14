// dt_spacemouse.js
//
// 3Dconnexion SpaceMouse (3D mouse) support for the 2D and 3D views; the
// 3D view's from the STEP Viewer's sv_spacemouse.js (same author).  It
// uses 3Dconnexion's
// 3DconnexionJS library (loaded from the jsDelivr CDN, not part of this
// site), which talks to 3Dconnexion's driver (3DxWare 10, Windows and macOS
// only).  The driver's "navigation library" does the navigation: it asks
// for the camera, the model's extents etc. through the get...() methods
// below, and moves the camera through the set...() methods.
//
// The library is given one navigation model (NavigationModel), which
// passes each of these calls on to the view that is shown: Navigation3D
// for the 3D view's camera, Navigation2D for the 2D view (issue 18), which
// it presents as a camera looking straight at the drawing that can pan and
// zoom but not turn.  The library watches the focus of one element to know
// whether the application is in use: that is the application's root
// element, which holds both views and takes the focus when either is used.
//
// Connecting to the driver means the page connecting to a server on the
// user's own computer, which browsers may ask permission for, so it is
// only done after the user has clicked the button on the page (in
// dovetail.html, below the application).  The choice is remembered (in the
// browser's local storage), so it connects automatically next time.
//
// The 3DconnexionJS licence requires an attribution, which is on the page
// (dovetail.html).

import * as THREE from './vendor/three.module.js';
import { loadSetting, saveSetting } from './dt_storage.js';
import { t } from './dt_i18n.js';

// The module version is used: the classic script version declares global
// names (such as "global") that can clash with other scripts on the page
const LIBRARY_URL = 'https://cdn.jsdelivr.net/npm/@3dconnexion/3dconnexionjs@0.8.1/build/3dconnexion.module.min.js';
const APP_NAME = 'Dovetail Designer';
const STORAGE_KEY = 'spacemouse';
function storageGet() {
    return loadSetting(STORAGE_KEY);
}

function storageSet(value) {
    saveSetting(STORAGE_KEY, value);
}

export function isSupported() {
    return /Windows|Macintosh|Mac OS X/.test(navigator.userAgent) && !/iPhone|iPad|Android/.test(navigator.userAgent);
}

// Loads 3DconnexionJS; resolves to its _3Dconnexion class.  (If the page
// already has a _3Dconnexion, e.g. a stand-in for testing, that is used.)
let libraryPromise = null;

function loadLibrary() {
    if (!libraryPromise) {
        if (window._3Dconnexion) {
            libraryPromise = Promise.resolve(window._3Dconnexion);
        }
        else {
            if (/[?&]debug3dmouse=true/.test(window.location.search)) {
                window._3DCONNEXION_DEBUG = true;
            }
            libraryPromise = import(LIBRARY_URL).then((module) => module._3Dconnexion).catch((e) => {
                libraryPromise = null;
                throw new Error(t('spacemouse.downloadFailed', { message: e.message }));
            });
        }
    }
    return libraryPromise;
}

// The navigation library's calls about the view (the camera, the model,
// the pivot and hit testing): NavigationModel passes them on to one of
// the two classes below, Navigation3D or Navigation2D
const VIEW_METHODS = [
    'getCoordinateSystem', 'getFrontView', 'getConstructionPlane', 'getFloorPlane', 'getUnitsToMeters',
    'getViewMatrix', 'setViewMatrix', 'getPerspective', 'getViewRotatable', 'getFov', 'setFov',
    'getViewFrustum', 'getViewExtents', 'setViewExtents',
    'getModelExtents', 'getSelectionEmpty', 'getSelectionExtents',
    'getPivotPosition', 'setPivotPosition', 'setPivotVisible',
    'setLookFrom', 'setLookDirection', 'setLookAperture', 'setSelectionOnly', 'getLookAt', 'getPointerPosition',
    'setTransaction', 'onStartMotion', 'onStopMotion', 'setSettingsChanged',
];

// The navigation model: the object whose methods the navigation library
// calls.  It handles the connection and the commands itself, and passes
// the rest on to the view that is shown.
class NavigationModel {
    // TDx: 3DconnexionJS's _3Dconnexion class
    // app: { element (the application's root element), mode() ('2d' or
    //        '3d'), view2d (View2D), viewer (View3D, created when first
    //        asked for), controls (Controls3D), command(name) }
    constructor(TDx, app, onStatus) {
        this.TDx = TDx;
        this.app = app;
        this.onStatus = onStatus;
        this.connected = false;
        // (The 3D view is only made when it is first needed)
        this.three = null;
        this.two = new Navigation2D(app.view2d);
        for (const name of VIEW_METHODS) {
            this[name] = (...args) => this.current()[name](...args);
        }
    }

    // The navigation for the view that is shown
    current() {
        if (this.app.mode() === '2d') {
            return this.two;
        }
        if (!this.three) {
            this.three = new Navigation3D(this.app);
        }
        return this.three;
    }

    connect() {
        this.spaceMouse = new this.TDx(this);
        this.spaceMouse.connect();
        setTimeout(() => {
            if (!this.connected) {
                this.onStatus(t('spacemouse.noConnection'));
            }
        }, 10000);
    }

    // ---- Connection events ----

    onConnect() {
        // The application's root element: it has the focus whenever either
        // view is being used (and loses it to a text box, say, when the
        // 3D mouse then does nothing)
        this.spaceMouse.create3dmouse(this.app.element, APP_NAME);
    }

    on3dmouseCreated() {
        this.connected = true;
        this.onStatus(t('spacemouse.connected'));
        this.exportCommands();
        this.followFocus();
    }

    // The library tells the driver the application is in use while its
    // element (the root) has the focus, and not when that moves on to a
    // button or a box inside it, say.  The application is in use whenever
    // the focus is anywhere inside it, so tell the driver that too.
    // ('focusin' and 'focusout', unlike 'focus' and 'blur', come up from
    // the elements inside, after the library's own handlers.)
    followFocus() {
        if (this.followingFocus) {
            return;
        }
        this.followingFocus = true;
        const element = this.app.element;
        const tell = (focus) => {
            try {
                this.spaceMouse.update3dcontroller({ focus });
            }
            catch (e) {
                // Not connected any more
            }
        };
        element.addEventListener('focusin', () => tell(true));
        element.addEventListener('focusout', (e) => {
            if (!(e.relatedTarget && element.contains(e.relatedTarget))) {
                tell(false);
            }
        });
    }

    onDisconnect(reason) {
        this.connected = false;
        this.onStatus(t('spacemouse.disconnected', { reason }));
    }

    // Commands that can be assigned to the 3D mouse's buttons in the
    // 3Dconnexion settings
    exportCommands() {
        try {
            const TDx = this.TDx;
            const tree = new TDx.ActionTree();
            const set = tree.push(new TDx.ActionSet('Default', APP_NAME));
            const cat = set.push(new TDx.Category('CAT_VIEW', t('spacemouse.category')));
            cat.push(new TDx.Action('fit', t('spacemouse.fit'), t('spacemouse.fit')));
            cat.push(new TDx.Action('reset', t('spacemouse.reset'), t('spacemouse.reset')));
            cat.push(new TDx.Action('apart', t('spacemouse.apart'), t('spacemouse.apart')));
            this.spaceMouse.update3dcontroller({ commands: { activeSet: 'Default', tree } });
        }
        catch (e) {
            console.warn('3D mouse: couldn\'t export commands', e);
        }
    }

    setActiveCommand(id) {
        if (id) {
            this.app.command(id);
        }
    }
}

// The 3D view's camera
class Navigation3D {
    // app: as for NavigationModel
    constructor(app) {
        this.app = app;
        this.viewer = app.viewer;
        this.pivot = null;
        this.look = { from: new THREE.Vector3(), direction: new THREE.Vector3(0, 0, -1), aperture: 1, selectionOnly: false };
        this.pointer = null;
        const canvas = this.viewer.renderer.domElement;
        canvas.addEventListener('pointermove', (e) => {
            const rect = canvas.getBoundingClientRect();
            this.pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        });
    }

    // ---- Coordinate system and views ----

    getCoordinateSystem() {
        // World coordinates are used directly (x right, y up, z out of the
        // screen in the front view)
        return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    }

    getFrontView() {
        return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    }

    getConstructionPlane() {
        return null;
    }

    getFloorPlane() {
        return null;
    }

    getUnitsToMeters() {
        return 0.001;
    }

    // ---- Camera ----

    getViewMatrix() {
        this.viewer.updateCameras();
        return Array.from(this.viewer.camera.matrixWorld.elements);
    }

    setViewMatrix(m) {
        const v = this.viewer;
        const matrix = new THREE.Matrix4().fromArray(m);
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        matrix.decompose(position, quaternion, new THREE.Vector3());
        if (this.app.controls.rotationLocked) {
            // Only allow the camera to move, not turn
            quaternion.copy(v.orientation);
        }
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion);
        v.cancelAnimation();
        v.orientation.copy(quaternion);
        v.target.copy(position).addScaledVector(forward, v.distance);
        // The user has moved the view: it isn't refitted any more
        v.fitted = false;
        v.requestRender();
    }

    getPerspective() {
        return this.viewer.projection === 'perspective';
    }

    getViewRotatable() {
        return !this.app.controls.rotationLocked;
    }

    getFov() {
        return THREE.MathUtils.degToRad(this.viewer.fov);
    }

    setFov(fov) {
        this.viewer.fov = THREE.MathUtils.radToDeg(fov);
        this.viewer.requestRender();
    }

    getViewFrustum() {
        const v = this.viewer;
        v.updateCameras();
        const cam = v.perspectiveCamera;
        const top = cam.near * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
        const right = top * cam.aspect;
        return [-right, right, -top, top, cam.near, cam.far];
    }

    getViewExtents() {
        const v = this.viewer;
        v.updateCameras();
        const o = v.orthographicCamera;
        return [o.left, o.bottom, -o.far, o.right, o.top, o.far];
    }

    setViewExtents(extents) {
        const v = this.viewer;
        const halfHeight = (extents[4] - extents[1]) / 2;
        if (halfHeight > 0) {
            v.distance = halfHeight / Math.tan(THREE.MathUtils.degToRad(v.fov / 2));
            v.requestRender();
        }
    }

    // ---- Model and selection ----

    getModelExtents() {
        const b = this.viewer.visibleBox();
        return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z];
    }

    selectedIds() {
        // Nothing can be selected in the 3D view (yet)
        return [];
    }

    getSelectionEmpty() {
        return this.selectedIds().length === 0;
    }

    getSelectionExtents() {
        const box = new THREE.Box3();
        for (const id of this.selectedIds()) {
            box.union(this.viewer.visibleBox(id));
        }
        return [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z];
    }

    // ---- Pivot ----

    getPivotPosition() {
        return (this.pivot || this.viewer.rotationCentre()).toArray();
    }

    setPivotPosition(position) {
        this.pivot = new THREE.Vector3().fromArray(position);
    }

    setPivotVisible() {
        // The pivot isn't drawn
    }

    // ---- Hit testing (for the navigation library's automatic pivot) ----

    setLookFrom(origin) {
        this.look.from.fromArray(origin);
    }

    setLookDirection(direction) {
        this.look.direction.fromArray(direction).normalize();
    }

    setLookAperture(aperture) {
        this.look.aperture = aperture;
    }

    setSelectionOnly(selectionOnly) {
        this.look.selectionOnly = selectionOnly;
    }

    getLookAt() {
        const v = this.viewer;
        const raycaster = new THREE.Raycaster(this.look.from, this.look.direction);
        const meshes = v.parts.map((p) => p.mesh);
        const hits = raycaster.intersectObjects(meshes, false);
        return hits.length > 0 ? hits[0].point.toArray() : null;
    }

    getPointerPosition() {
        const v = this.viewer;
        const p = this.pointer || { x: v.width / 2, y: v.height / 2 };
        v.updateCameras();
        const ndc = v.toNdc(p.x, p.y);
        return new THREE.Vector3(ndc.x, ndc.y, -1).unproject(v.camera).toArray();
    }

    // ---- Frames ----

    setTransaction(transaction) {
        if (transaction === 0) {
            this.viewer.requestRender();
        }
    }

    onStartMotion() {}

    onStopMotion() {}

    setSettingsChanged() {}
}

// The 2D view, presented to the navigation library as a camera looking
// straight at the drawing.  The drawing's point (x, y) (millimetres, y
// downwards) is the world's (x, -y, 0) (y upwards, as the library
// expects); the camera is DISTANCE in front of it, looking along -z, and
// never turns.  Moving the camera pans the view; the library zooms an
// orthographic camera by changing its extents (the world's width and
// height that fill the view), which sets the view's scale.
const DISTANCE = 1000;       // mm from the camera to the drawing
const FAR = 10000;           // mm to the camera's far plane

class Navigation2D {
    constructor(view2d) {
        this.view = view2d;
        this.look = { from: [0, 0, DISTANCE], direction: [0, 0, -1] };
    }

    // The view's size, in millimetres of the drawing
    halfSize() {
        const { width, height } = this.view.size();
        return [((width / 2) / this.view.scale), ((height / 2) / this.view.scale)];
    }

    // ---- Coordinate system and views (as the 3D view's) ----

    getCoordinateSystem() {
        return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    }

    getFrontView() {
        return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    }

    getConstructionPlane() {
        return null;
    }

    getFloorPlane() {
        return null;
    }

    getUnitsToMeters() {
        return 0.001;
    }

    // ---- Camera ----

    // The camera's position and orientation (column by column): looking
    // along -z at the centre of the view
    getViewMatrix() {
        return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, this.view.cx, -this.view.cy, DISTANCE, 1];
    }

    // Only the camera's position across the drawing is used: it pans the
    // view (the camera can't turn, and moving it nearer changes nothing in
    // an orthographic view)
    setViewMatrix(m) {
        this.view.panTo(m[12], -m[13]);
    }

    getPerspective() {
        return false;
    }

    getViewRotatable() {
        return false;
    }

    getFov() {
        // (Not used for an orthographic camera, but asked for): the angle
        // the view would cover from the camera
        const [, hh] = this.halfSize();
        return 2 * Math.atan(hh / DISTANCE);
    }

    setFov() {
        // The view has no field of view to change
    }

    getViewFrustum() {
        const [hw, hh] = this.halfSize();
        return [(-hw / DISTANCE), (hw / DISTANCE), (-hh / DISTANCE), (hh / DISTANCE), 1, FAR];
    }

    // [left, bottom, near, right, top, far], from the camera
    getViewExtents() {
        const [hw, hh] = this.halfSize();
        return [-hw, -hh, -FAR, hw, hh, FAR];
    }

    // Zooms so that the given height (mm) fills the view
    setViewExtents(extents) {
        const height = extents[4] - extents[1];
        if (height > 0) {
            this.view.zoomTo(this.view.size().height / height);
        }
    }

    // ---- Model and selection ----

    // The whole drawing
    getModelExtents() {
        const b = this.view.drawing ? this.view.drawing.bounds : { minX: 0, minY: 0, maxX: 0, maxY: 0 };
        return [b.minX, -b.maxY, 0, b.maxX, -b.minY, 0];
    }

    getSelectionEmpty() {
        return true;
    }

    getSelectionExtents() {
        return this.getModelExtents();
    }

    // ---- Pivot (the view can't turn, so it's only for completeness) ----

    getPivotPosition() {
        return [this.view.cx, -this.view.cy, 0];
    }

    setPivotPosition() {
        // The view doesn't turn about a pivot
    }

    setPivotVisible() {
        // The pivot isn't drawn
    }

    // ---- Hit testing: everything is on the drawing's plane ----

    setLookFrom(origin) {
        this.look.from = Array.from(origin);
    }

    setLookDirection(direction) {
        this.look.direction = Array.from(direction);
    }

    setLookAperture() {
        // A ray hits the plane at a point, whatever its width
    }

    setSelectionOnly() {
        // Nothing can be selected for the 3D mouse
    }

    // Where the ray meets the drawing's plane (null if it doesn't, or
    // misses the drawing)
    getLookAt() {
        const [fx, fy, fz] = this.look.from;
        const [dx, dy, dz] = this.look.direction;
        if (Math.abs(dz) < 1e-12) {
            return null;
        }
        const along = -fz / dz;
        if (along < 0) {
            return null;
        }
        const x = fx + (along * dx);
        const y = fy + (along * dy);
        const [minX, minY, , maxX, maxY] = this.getModelExtents();
        if ((x < minX) || (x > maxX) || (y < minY) || (y > maxY)) {
            return null;
        }
        return [x, y, 0];
    }

    // The point under the mouse pointer (on the camera's near plane, as
    // for the 3D view), or the centre of the view
    getPointerPosition() {
        const p = this.view.pointer;
        const [x, y] = p ? this.view.toDrawing(p[0], p[1]) : [this.view.cx, this.view.cy];
        return [x, -y, (DISTANCE - 1)];
    }

    // ---- Frames: the view redraws itself after each change ----

    setTransaction() {}

    onStartMotion() {}

    onStopMotion() {}

    setSettingsChanged() {}
}

// container: element in the page for the Enable button and status
export function installSpaceMouse(app, container) {
    if (!container) {
        return;
    }
    container.innerHTML = '';
    const button = document.createElement('button');
    button.type = 'button';
    const status = document.createElement('span');
    status.className = 'dovetail-spacemouse-status';
    container.appendChild(button);
    container.appendChild(document.createTextNode(' '));
    container.appendChild(status);

    let model = null;
    const setStatus = (text) => {
        status.textContent = text;
    };

    function updateButton() {
        const on = storageGet() === 'on';
        button.textContent = on ? t('spacemouse.disable') : t('spacemouse.enable');
    }

    async function enable() {
        setStatus(t('spacemouse.connecting'));
        try {
            const TDx = await loadLibrary();
            model = new NavigationModel(TDx, app, setStatus);
            app.spaceMouse = model;
            model.connect();
        }
        catch (e) {
            setStatus(t('spacemouse.failed', { message: e.message }));
        }
    }

    button.addEventListener('click', () => {
        if (storageGet() === 'on') {
            storageSet(null);
            updateButton();
            setStatus(t('spacemouse.off'));
            if (model && model.spaceMouse) {
                try {
                    model.spaceMouse.delete3dmouse();
                }
                catch (e) {
                    // ignore
                }
            }
            return;
        }
        // eslint-disable-next-line no-alert
        if (!window.confirm(t('spacemouse.warning'))) {
            return;
        }
        storageSet('on');
        updateButton();
        enable();
    });

    if (!isSupported()) {
        button.disabled = true;
        button.textContent = t('spacemouse.enable');
        setStatus(t('spacemouse.unsupported'));
        return;
    }
    updateButton();
    if (storageGet() === 'on') {
        enable();
    }
}
