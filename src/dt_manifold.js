// dt_manifold.js
//
// Loads manifold-3d (src/vendor/manifold: solid geometry in WebAssembly)
// when it's first needed, i.e. when the 3D view is first shown, so that
// people who only use the 2D view don't download it.
//
// manifold.js finds its manifold.wasm next to itself (import.meta.url):
// unbundled that is src/vendor/manifold/; in the bundle, tools/build.py
// makes import.meta.url the bundle's own URL and copies manifold.wasm into
// scripts/ beside it.

import Module from './vendor/manifold/manifold.js';

let loading = null;

// Resolves to the manifold-3d module (its Manifold class etc.), set up
export function loadManifold() {
    if (!loading) {
        loading = Module().then((wasm) => {
            wasm.setup();
            return wasm;
        });
        // A failure (e.g. a network problem) can be retried later
        loading.catch(() => {
            loading = null;
        });
    }
    return loading;
}
