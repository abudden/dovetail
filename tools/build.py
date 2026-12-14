#!/usr/bin/env python3
"""Builds Dovetail Designer's scripts/ folder from src/.

scripts/ is what the site publishes and isn't kept in the repository:

    scripts/manifold.wasm
        manifold-3d's WebAssembly (src/vendor/manifold), loaded by the
        bundle when the 3D view is first shown.
    scripts/dovetail_browserified.min.js
        the whole application (src/dovetail.js and everything it imports),
        bundled and minified by esbuild.  It's the only script the page
        includes: the site includes every .js file in scripts/ unless some
        have "browserified" in their names, in which case only those (and,
        of those, the .min. ones by preference), so the name matters.

It's only rebuilt if something in src/ (or this script, or
tools/package.json) has changed since the last build, so it can be run
every time the site is built (page.nt's ScriptProcessing runs it).  Use
--force to rebuild anyway.

Requirements: Python 3 (standard library only), and Node.js/npm, which is
used to install esbuild into tools/node_modules the first time.

    python3 tools/build.py [--force]
"""
import hashlib
import os
import shutil
import subprocess
import sys

TOOLS = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(TOOLS)
SRC = os.path.join(REPO, 'src')
OUT = os.path.join(REPO, 'scripts')
STATE = os.path.join(OUT, '.build_state')

BUNDLE = 'dovetail_browserified.min.js'
# manifold-3d's WebAssembly, loaded by the bundle when the 3D view is first
# shown (see src/dt_manifold.js): it must be next to the bundle
WASM = 'manifold.wasm'
WASM_SOURCE = os.path.join(SRC, 'vendor', 'manifold', WASM)
# Every file the build writes (all must exist for the build to be up to date)
OUTPUTS = (BUNDLE, WASM)


def inputs_hash():
    """A hash of everything the build depends on (file names and contents)."""
    h = hashlib.sha256()
    files = [os.path.abspath(__file__), os.path.join(TOOLS, 'package.json')]
    for directory, _, names in os.walk(SRC):
        files += [os.path.join(directory, n) for n in names]
    for path in sorted(files):
        h.update(os.path.relpath(path, REPO).replace(os.sep, '/').encode('utf-8'))
        with open(path, 'rb') as f:
            h.update(hashlib.sha256(f.read()).digest())
    return h.hexdigest()


def up_to_date(state):
    """True if scripts/ was built from exactly these inputs and is complete."""
    if not os.path.exists(STATE):
        return False
    with open(STATE, encoding='utf-8') as f:
        if f.read().strip() != state:
            return False
    return all(os.path.exists(os.path.join(OUT, n)) for n in OUTPUTS)


def esbuild_path():
    """esbuild, installed in tools/node_modules (from tools/package.json) if needed."""
    name = 'esbuild.cmd' if (os.name == 'nt') else 'esbuild'
    path = os.path.join(TOOLS, 'node_modules', '.bin', name)
    if not os.path.exists(path):
        npm = shutil.which('npm')
        if not npm:
            sys.exit('npm is needed to install esbuild (tools/package.json)')
        print('Installing esbuild...')
        subprocess.run([npm, 'install', '--omit=dev', '--no-audit', '--no-fund', '--loglevel=error'],
                       cwd=TOOLS, check=True)
    return path


def run_esbuild(esbuild, args):
    """Runs esbuild in the repository's root; returns what it writes to stdout."""
    result = subprocess.run([esbuild] + args, cwd=REPO, check=True, capture_output=True, text=True)
    if result.stderr.strip():
        print(result.stderr.strip())
    return result.stdout


def build(force=False):
    """Build scripts/ if needed.  Returns True if it was built."""
    state = inputs_hash()
    if (not force) and up_to_date(state):
        print('Dovetail Designer scripts are up to date')
        return False
    esbuild = esbuild_path()
    os.makedirs(OUT, exist_ok=True)
    # Nothing else is left in scripts/ (the site would publish it)
    for name in os.listdir(OUT):
        path = os.path.join(OUT, name)
        if os.path.isfile(path):
            os.remove(path)

    run_esbuild(esbuild, [
        'src/dovetail.js', '--bundle', '--minify', '--format=iife', '--target=es2020',
        '--define:__DOVETAIL_BUNDLE__=true', '--legal-comments=eof', '--log-level=warning',
        # import.meta.url (used by manifold-3d to find its .wasm file) is
        # the bundle's own URL, noted as it starts (document.currentScript
        # is only set then)
        '--define:import.meta.url=__dovetailScriptUrl',
        '--banner:js=var __dovetailScriptUrl=(document.currentScript&&document.currentScript.src)||location.href;',
        # manifold-3d only imports this when it runs in Node.js
        '--external:node:module',
        '--outfile=' + os.path.join('scripts', BUNDLE),
    ])
    shutil.copyfile(WASM_SOURCE, os.path.join(OUT, WASM))

    with open(STATE, 'w', encoding='utf-8') as f:
        f.write(state + '\n')
    sizes = ', '.join(f'{n} {os.path.getsize(os.path.join(OUT, n)) / 1e3:.0f} kB' for n in OUTPUTS)
    print(f'Built scripts/: {sizes}')
    return True


if __name__ == '__main__':
    build(force=('--force' in sys.argv[1:]))
