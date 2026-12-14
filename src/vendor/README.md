# Third-party code

Copied here unchanged, so that the site can be built without downloading anything but esbuild:

| Files | What | Version | Licence |
|-------|------|---------|---------|
| `three.module.js`, `three.core.js` | [three.js](https://threejs.org/): the 3D view (the same copy as the STEP Viewer's) | r186 | MIT (`three.LICENSE.txt`) |
| `manifold/manifold.js`, `manifold/manifold.wasm` | [manifold-3d](https://github.com/elalish/manifold) (from npm): solid geometry (booleans) for the 3D model | 4.0.0 | Apache 2.0 (`manifold/LICENSE`) |

To update one, replace its files with the new version's and change the version here.
