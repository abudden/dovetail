// dt_view3d.js
//
// The 3D view: the boards as solids (dt_solids.js), drawn with three.js.
// The camera model (a target point, an orientation and a distance, with
// perspective or orthographic projection), zoom to fit and the animation
// between views are adapted from the STEP Viewer's sv_viewer.js (same
// author); navigation is in dt_controls3d.js.
//
// Each board is drawn in its wood's colour, with its end grain (the faces
// across the grain) darker, as in the 2D view, and its edges outlined.
// The joint can be shown apart: the tail boards slide out of the pin
// boards (along x), the way they would be taken apart.

import * as THREE from './vendor/three.module.js';
import { woodColours } from './dt_view2d.js';

const DEFAULT_FOV = 30;
const EDGE_COLOUR = 0x3b2a1e;
// Faces whose normal is within this of the grain direction are end grain
const END_GRAIN_COSINE = 0.9;
// Edges between faces at more than this angle (degrees) are outlined
const EDGE_ANGLE = 20;
// Looking at the corner from outside, a little above: x and y point away
// from the viewer to the right and left, z up
const DEFAULT_VIEW_DIRECTION = new THREE.Vector3(1, 1, -0.8).normalize();
const DEFAULT_UP = new THREE.Vector3(0, 0, 1);
// How far the boards move apart, as a fraction of the joint's size
const APART = 1.2;
// How opaque the faces are when the boards are shown see-through
const SEE_THROUGH_OPACITY = 0.3;

export class View3D {
    constructor(container) {
        this.container = container;
        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        this.renderer.setPixelRatio(window.devicePixelRatio || 1);
        this.renderer.setClearColor(0x000000, 0);
        this.renderer.domElement.className = 'dt-canvas';
        container.appendChild(this.renderer.domElement);

        this.scene = new THREE.Scene();
        this.modelGroup = new THREE.Group();
        this.scene.add(this.modelGroup);
        this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8090a0, 1.6));
        // A light that follows the camera, so whatever is looked at is lit
        this.headlight = new THREE.DirectionalLight(0xffffff, 1.4);
        this.scene.add(this.headlight);
        this.scene.add(this.headlight.target);

        this.perspectiveCamera = new THREE.PerspectiveCamera(DEFAULT_FOV, 1, 0.1, 1000);
        this.orthographicCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
        this.projection = 'perspective';
        this.target = new THREE.Vector3();
        this.orientation = new THREE.Quaternion();
        this.distance = 100;
        this.fov = DEFAULT_FOV;
        this.setOrientationFromDirection(DEFAULT_VIEW_DIRECTION, DEFAULT_UP);

        this.faceMaterial = new THREE.MeshStandardMaterial({
            vertexColors: true, roughness: 0.85, metalness: 0,
            // Push the faces back a little so that the outlines are drawn over them
            polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
        });
        this.edgeMaterial = new THREE.LineBasicMaterial({ color: EDGE_COLOUR });
        // See-through: the faces are drawn faintly, so that the joint's
        // hidden parts (e.g. in secret joints) show through, by their edges
        this.seeThrough = false;
        // The boards: [{ name, group, mesh, edges, box, apart }]
        this.parts = [];
        this.apart = false;
        this.apartDistance = 0;
        this.modelBox = new THREE.Box3();
        // True until the user moves the view: until then the view is
        // refitted when the model changes
        this.fitted = true;
        this.animation = null;
        this.renderRequested = false;
        this.resizeObserver = new ResizeObserver(() => this.resize());
        this.resizeObserver.observe(container);
        this.resize();
    }

    // ---------------------------------------------------------------------
    // Size and rendering
    // ---------------------------------------------------------------------

    get width() {
        return Math.max(1, this.container.clientWidth);
    }

    get height() {
        return Math.max(1, this.container.clientHeight);
    }

    resize() {
        this.renderer.setSize(this.width, this.height, false);
        if (this.fitted && (this.parts.length > 0)) {
            this.zoomToFit(null, false);
            this.fitted = true;
        }
        this.requestRender();
    }

    get camera() {
        return (this.projection === 'perspective') ? this.perspectiveCamera : this.orthographicCamera;
    }

    requestRender() {
        if (!this.renderRequested) {
            this.renderRequested = true;
            requestAnimationFrame(() => this.render());
        }
    }

    // Sets up both cameras from the view state
    updateCameras() {
        const aspect = this.width / this.height;
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.orientation);
        const position = this.target.clone().addScaledVector(forward, -this.distance);
        // The near and far planes enclose the model's bounding sphere
        const sphere = this.visibleBox().getBoundingSphere(new THREE.Sphere());
        const radius = Math.max(sphere.radius, 1e-3);
        const centreDepth = sphere.center.clone().sub(position).dot(forward);
        for (const cam of [this.perspectiveCamera, this.orthographicCamera]) {
            cam.position.copy(position);
            cam.quaternion.copy(this.orientation);
        }
        const p = this.perspectiveCamera;
        p.fov = this.fov;
        p.aspect = aspect;
        p.far = Math.max(centreDepth + (radius * 2), this.distance * 2, 1e-3);
        p.near = Math.max(centreDepth - (radius * 2), p.far / 10000, 1e-4);
        p.updateProjectionMatrix();
        const o = this.orthographicCamera;
        const halfHeight = this.distance * Math.tan(THREE.MathUtils.degToRad(this.fov / 2));
        o.top = halfHeight;
        o.bottom = -halfHeight;
        o.left = -halfHeight * aspect;
        o.right = halfHeight * aspect;
        o.near = centreDepth - (radius * 2);
        o.far = centreDepth + (radius * 2);
        o.updateProjectionMatrix();
        for (const cam of [p, o]) {
            cam.updateMatrixWorld();
        }
        // The headlight is a little above the camera
        this.headlight.position.copy(position).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(this.orientation), this.distance * 0.3);
        this.headlight.target.position.copy(this.target);
        this.headlight.target.updateMatrixWorld();
    }

    render() {
        this.renderRequested = false;
        if (this.animation) {
            this.stepAnimation();
        }
        this.updateCameras();
        this.renderer.render(this.scene, this.camera);
    }

    // ---------------------------------------------------------------------
    // The model
    // ---------------------------------------------------------------------

    // Shows the boards: meshes from dt_solids.js meshesFor()
    setParts(parts) {
        for (const part of this.parts) {
            this.modelGroup.remove(part.group);
            part.mesh.geometry.dispose();
            part.edges.geometry.dispose();
        }
        this.parts = parts.map((p) => this.buildPart(p));
        this.modelBox.makeEmpty();
        for (const part of this.parts) {
            this.modelBox.union(part.box);
        }
        // The distance apart is in proportion to the joint
        const size = this.modelBox.getSize(new THREE.Vector3());
        this.apartDistance = APART * Math.min(size.x, size.y, 200);
        this.placeParts();
        if (this.fitted) {
            this.zoomToFit(null, false);
            this.fitted = true;
        }
        this.requestRender();
    }

    buildPart(part) {
        // Each triangle gets its own vertices, so that it can have its own
        // normal (the faces are flat) and colour (face or end grain)
        const { positions, indices } = part.mesh;
        const count = indices.length;
        const p = new Float32Array(count * 3);
        const colours = new Float32Array(count * 3);
        const grain = new THREE.Vector3(...part.grain);
        const wood = woodColours(part.double === true)[part.board];
        const faceColour = new THREE.Color(wood.face);
        const endColour = new THREE.Color(wood.end);
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        const c = new THREE.Vector3();
        for (let t = 0; t < count; t += 3) {
            a.fromArray(positions, 3 * indices[t]);
            b.fromArray(positions, 3 * indices[t + 1]);
            c.fromArray(positions, 3 * indices[t + 2]);
            a.toArray(p, 3 * t);
            b.toArray(p, 3 * (t + 1));
            c.toArray(p, 3 * (t + 2));
            const normal = new THREE.Vector3().subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
            const colour = (Math.abs(normal.dot(grain)) > END_GRAIN_COSINE) ? endColour : faceColour;
            for (let k = 0; k < 3; k++) {
                colour.toArray(colours, 3 * (t + k));
            }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(p, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        const group = new THREE.Group();
        const mesh = new THREE.Mesh(geometry, this.faceMaterial);
        mesh.userData.part = part.name;
        group.add(mesh);
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, EDGE_ANGLE), this.edgeMaterial);
        group.add(edges);
        this.modelGroup.add(group);
        return { name: part.name, board: part.board, group, mesh, edges, apart: new THREE.Vector3(...part.apart), fileBox: geometry.boundingBox.clone(), box: geometry.boundingBox.clone() };
    }

    // Faint faces (true), so that hidden parts show, or solid ones
    setSeeThrough(seeThrough) {
        this.seeThrough = seeThrough;
        const m = this.faceMaterial;
        m.transparent = seeThrough;
        m.opacity = seeThrough ? SEE_THROUGH_OPACITY : 1;
        m.depthWrite = !seeThrough;
        m.needsUpdate = true;
        this.requestRender();
    }

    // Moves the boards apart (or together)
    setApart(apart) {
        this.apart = apart;
        this.placeParts();
        this.requestRender();
    }

    placeParts() {
        for (const part of this.parts) {
            part.group.position.copy(part.apart).multiplyScalar(this.apart ? this.apartDistance : 0);
            part.group.updateMatrix();
            part.box = part.fileBox.clone().translate(part.group.position);
        }
    }

    // The box round the boards (as they are shown, apart or not)
    visibleBox() {
        const box = new THREE.Box3();
        for (const part of this.parts) {
            box.union(part.box);
        }
        if (box.isEmpty()) {
            box.set(new THREE.Vector3(-50, -50, -50), new THREE.Vector3(50, 50, 50));
        }
        return box;
    }

    // An image of the view (data URL)
    snapshot(type = 'image/png') {
        this.render();
        return this.renderer.domElement.toDataURL(type);
    }

    // ---------------------------------------------------------------------
    // Moving the view (from the STEP Viewer)
    // ---------------------------------------------------------------------

    // Unit vectors of the camera in world space
    viewAxes() {
        return {
            right: new THREE.Vector3(1, 0, 0).applyQuaternion(this.orientation),
            up: new THREE.Vector3(0, 1, 0).applyQuaternion(this.orientation),
            forward: new THREE.Vector3(0, 0, -1).applyQuaternion(this.orientation),
        };
    }

    // The orientation looking along direction with up as near to vertical
    // on the screen as possible
    orientationFor(direction, up) {
        const forward = direction.clone().normalize();
        let upVec = up.clone().normalize();
        if (Math.abs(forward.dot(upVec)) > 0.9999) {
            // Looking straight along the up direction: choose another up
            upVec = (Math.abs(forward.z) < 0.9) ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
        }
        const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), forward, upVec);
        return new THREE.Quaternion().setFromRotationMatrix(m);
    }

    setOrientationFromDirection(direction, up) {
        this.orientation.copy(this.orientationFor(direction, up));
    }

    // Something the user did moved the view: stop refitting it
    moved() {
        this.fitted = false;
        this.cancelAnimation();
        this.requestRender();
    }

    // Rotates the view about a world-space axis through pivot
    rotateAbout(axis, angle, pivot) {
        const q = new THREE.Quaternion().setFromAxisAngle(axis.clone().normalize(), angle);
        // The camera turns one way, so the model seems to turn the other
        const inverse = q.clone().invert();
        this.orientation.premultiply(inverse).normalize();
        const offset = this.target.clone().sub(pivot).applyQuaternion(inverse);
        this.target.copy(pivot).add(offset);
        this.moved();
    }

    // Rotates the model by screen-relative angles: horizontal about the
    // screen's vertical axis, vertical about its horizontal axis
    rotateScreen(horizontal, vertical, pivot) {
        const p = pivot || this.rotationCentre();
        const { right, up } = this.viewAxes();
        if (horizontal) {
            this.rotateAbout(up, horizontal, p);
        }
        if (vertical) {
            this.rotateAbout(right, vertical, p);
        }
    }

    // Rotates about the axis pointing out of the screen
    roll(angle, pivot) {
        const { forward } = this.viewAxes();
        this.rotateAbout(forward.negate(), angle, pivot || this.rotationCentre());
    }

    // The centre of rotation: the middle of the model
    rotationCentre() {
        return this.visibleBox().getCenter(new THREE.Vector3());
    }

    // The size in the world of one screen pixel at the target's distance
    pixelSize() {
        return (2 * this.distance * Math.tan(THREE.MathUtils.degToRad(this.fov / 2))) / this.height;
    }

    // Moves the view by a number of screen pixels (the model follows the pointer)
    pan(dxPixels, dyPixels) {
        const { right, up } = this.viewAxes();
        const s = this.pixelSize();
        this.target.addScaledVector(right, -dxPixels * s).addScaledVector(up, dyPixels * s);
        this.moved();
    }

    // Zooms by factor (> 1 zooms in), keeping the point under (x, y) (CSS
    // pixels in the view; null: the centre) where it is
    zoom(factor, x, y) {
        const newDistance = THREE.MathUtils.clamp(this.distance / factor, 1e-3, 1e7);
        if ((x !== null) && (x !== undefined)) {
            const point = this.screenToTargetPlane(x, y);
            const ratio = newDistance / this.distance;
            this.target.lerp(point, 1 - ratio);
        }
        this.distance = newDistance;
        this.moved();
    }

    // The point on the plane through the target (parallel to the screen)
    // under the screen position (x, y)
    screenToTargetPlane(x, y) {
        const { right, up } = this.viewAxes();
        const s = this.pixelSize();
        return this.target.clone()
            .addScaledVector(right, (x - (this.width / 2)) * s)
            .addScaledVector(up, ((this.height / 2) - y) * s);
    }

    getViewState() {
        return { target: this.target.clone(), orientation: this.orientation.clone(), distance: this.distance };
    }

    setViewState(state, animate = true) {
        if (!animate) {
            this.cancelAnimation();
            this.target.copy(state.target);
            this.orientation.copy(state.orientation);
            this.distance = state.distance;
            this.requestRender();
            return;
        }
        this.animation = { from: this.getViewState(), to: state, start: performance.now(), duration: 350 };
        this.requestRender();
    }

    stepAnimation() {
        const a = this.animation;
        let t = (performance.now() - a.start) / a.duration;
        if (t >= 1) {
            t = 1;
            this.animation = null;
        }
        else {
            this.requestRender();
        }
        // Ease in and out
        const e = (t < 0.5) ? (2 * t * t) : (1 - (Math.pow((-2 * t) + 2, 2) / 2));
        this.target.lerpVectors(a.from.target, a.to.target, e);
        this.orientation.slerpQuaternions(a.from.orientation, a.to.orientation, e);
        // The distance changes logarithmically, so that zooming looks even
        this.distance = Math.exp((Math.log(a.from.distance) * (1 - e)) + (Math.log(a.to.distance) * e));
    }

    cancelAnimation() {
        this.animation = null;
    }

    // The view state that fits box in the view with the given orientation
    fitState(box, orientation) {
        const q = orientation || this.orientation;
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
        // The extent of the box's corners in the screen's directions
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        const corners = [];
        for (let i = 0; i < 8; i++) {
            const c = new THREE.Vector3(
                (i & 1) ? box.max.x : box.min.x,
                (i & 2) ? box.max.y : box.min.y,
                (i & 4) ? box.max.z : box.min.z);
            const v = [c.dot(right), c.dot(up), c.dot(forward)];
            corners.push(v);
            for (let k = 0; k < 3; k++) {
                min[k] = Math.min(min[k], v[k]);
                max[k] = Math.max(max[k], v[k]);
            }
        }
        const margin = 1.08;
        const aspect = this.width / this.height;
        const tanHalf = Math.tan(THREE.MathUtils.degToRad(this.fov / 2));
        const centre = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
        let distance;
        if (this.projection === 'perspective') {
            // The distance at which every corner is in the view: a corner
            // further away than the target can be further off centre
            distance = 1e-3;
            for (const c of corners) {
                const dx = Math.abs(c[0] - centre[0]) * margin;
                const dy = Math.abs(c[1] - centre[1]) * margin;
                const depth = c[2] - centre[2];
                distance = Math.max(distance, (dx / (tanHalf * aspect)) - depth, (dy / tanHalf) - depth);
            }
        }
        else {
            const halfHeight = Math.max((max[1] - min[1]) / 2, ((max[0] - min[0]) / 2) / aspect, 1e-3) * margin;
            distance = halfHeight / tanHalf;
        }
        const target = new THREE.Vector3()
            .addScaledVector(right, centre[0])
            .addScaledVector(up, centre[1])
            .addScaledVector(forward, centre[2]);
        return { target, orientation: q.clone(), distance };
    }

    // Zooms to show box (by default, the whole model)
    zoomToFit(box = null, animate = true) {
        this.setViewState(this.fitState(box || this.visibleBox()), animate);
        this.fitted = true;
    }

    // Looks along direction with up vertical, fitting the model
    setView(direction, up, animate = true) {
        const q = this.orientationFor(direction, up);
        this.setViewState(this.fitState(this.visibleBox(), q), animate);
        this.fitted = true;
    }

    // The standard view: from outside the corner, a little above
    resetView(animate = true) {
        this.setView(DEFAULT_VIEW_DIRECTION, DEFAULT_UP, animate);
    }

    setProjection(projection) {
        this.projection = projection;
        this.requestRender();
    }

    // A point in the view (CSS pixels) in normalised device coordinates
    toNdc(x, y) {
        return new THREE.Vector2(((x / this.width) * 2) - 1, -((y / this.height) * 2) + 1);
    }
}

export const VIEW3D_CSS = `
.dt-message[hidden] { display: none; }
.dt-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; outline: none; touch-action: none; }
`;
