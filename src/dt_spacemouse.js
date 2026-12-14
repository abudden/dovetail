// dt_spacemouse.js
//
// 3Dconnexion SpaceMouse (3D mouse) support for the 3D view, from the STEP
// Viewer's sv_spacemouse.js (same author).  It uses 3Dconnexion's
// 3DconnexionJS library (loaded from the jsDelivr CDN, not part of this
// site), which talks to 3Dconnexion's driver (3DxWare 10, Windows and macOS
// only).  The driver's "navigation library" does the navigation: it asks
// for the camera, the model's extents etc. through the get...() methods
// below, and moves the camera through the set...() methods.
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

// The navigation model: the object whose methods the navigation library calls
class NavigationModel {
    // TDx: 3DconnexionJS's _3Dconnexion class
    constructor(TDx, app, onStatus) {
        this.TDx = TDx;
        // app: { viewer (View3D), controls (Controls3D), command(name) }
        this.app = app;
        this.viewer = app.viewer;
        this.onStatus = onStatus;
        this.connected = false;
        this.pivot = null;
        this.look = { from: new THREE.Vector3(), direction: new THREE.Vector3(0, 0, -1), aperture: 1, selectionOnly: false };
        this.pointer = null;
        const canvas = this.viewer.renderer.domElement;
        canvas.addEventListener('pointermove', (e) => {
            const rect = canvas.getBoundingClientRect();
            this.pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        });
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
        const canvas = this.viewer.renderer.domElement;
        if (canvas.tabIndex < 0) {
            canvas.tabIndex = 0;
        }
        this.spaceMouse.create3dmouse(canvas, APP_NAME);
    }

    on3dmouseCreated() {
        this.connected = true;
        this.onStatus(t('spacemouse.connected'));
        this.exportCommands();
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
