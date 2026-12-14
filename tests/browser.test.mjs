// Browser tests: opens the page in headless Chromium (via playwright-core,
// installed in tools/node_modules by tools/run_tests.sh) and checks the
// application's behaviour.  Each test is run on the built bundle (as on the
// website) and on the unbundled modules (tools/serve.py's ?dev page).
//
// The browser is found from $DOVETAIL_CHROME, or the usual install
// locations; if there isn't one (or playwright-core isn't installed) the
// tests are skipped.  Screenshots are saved in build/test-output/.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, '..');
const output = path.join(repo, 'build', 'test-output');
const PORT = 8766;

// A Chromium or Chrome to test with
function findBrowser() {
    const candidates = [
        process.env.DOVETAIL_CHROME,
        '/opt/pw-browsers/chromium/chrome-linux/chrome',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/usr/bin/google-chrome',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    ];
    // Playwright's own browsers, whatever their version
    if (existsSync('/opt/pw-browsers')) {
        for (const name of readdirSync('/opt/pw-browsers')) {
            if (/^chromium-\d+$/.test(name)) {
                candidates.push(path.join('/opt/pw-browsers', name, 'chrome-linux', 'chrome'));
                candidates.push(path.join('/opt/pw-browsers', name, 'chrome-linux64', 'chrome'));
            }
        }
    }
    return candidates.find((c) => c && existsSync(c));
}

let chromium = null;
try {
    chromium = createRequire(path.join(repo, 'tools', 'package.json'))('playwright-core').chromium;
}
catch (e) {
    chromium = null;
}
const browserPath = findBrowser();
const skip = ((!chromium) || (!browserPath)) ? 'playwright-core or a Chromium browser is not available' : false;

let server;
let browser;

before(async () => {
    if (skip) {
        return;
    }
    mkdirSync(output, { recursive: true });
    server = spawn('python3', [path.join(repo, 'tools', 'serve.py'), String(PORT)],
        { stdio: 'ignore', env: { ...process.env, SERVE_QUIET: '1' } });
    browser = await chromium.launch({ executablePath: browserPath });
});

after(async () => {
    if (browser) {
        await browser.close();
    }
    if (server) {
        server.kill();
    }
});

// Opens the page (bundled, or the unbundled modules with dev = true) and
// waits for the application to start.  Returns the page and a list that
// collects any errors it reports.
async function openPage(dev, viewport = { width: 1000, height: 800 }) {
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if ((m.type() === 'error') || (m.type() === 'warning')) {
            errors.push(m.text());
        }
    });
    const url = 'http://localhost:' + PORT + '/' + (dev ? '?dev' : '');
    // The server may still be starting
    for (let i = 0; i < 50; i++) {
        try {
            await page.goto(url);
            break;
        }
        catch (e) {
            await new Promise((r) => setTimeout(r, 100));
        }
    }
    await page.waitForFunction(() => window.dovetailDesigner !== undefined);
    return { page, errors };
}

for (const dev of [false, true]) {
    const which = dev ? 'unbundled' : 'bundled';

    test(`starts and shows the application (${which})`, { skip }, async () => {
        const { page, errors } = await openPage(dev);
        // The loading message has been replaced by the application
        assert.equal(await page.locator('.dovetail-starting').count(), 0);
        assert.equal(await page.locator('#dovetail.dt-root .dt-toolbar').count(), 1);
        // The 2D view: the two boards' faces, the end grain in the joint and the edge view
        assert.equal(await page.locator('.dt-svg polygon[data-board="tail"][data-surface="end"]').count(), 4);
        assert.equal(await page.locator('.dt-svg polygon[data-board="pin"][data-surface="end"]').count(), 5);
        assert.equal(await page.locator('.dt-svg polygon[data-view="edge"]').count(), 3);
        assert.match(await page.locator('.dt-svg').textContent(), /Pin board.*Tail board.*Top edge/);
        // The buttons have their (translated) tooltips
        assert.equal(await page.locator('.dt-btn').first().getAttribute('title'), 'Zoom to fit (F, or double-click the middle mouse button)');
        if (!dev) {
            await page.screenshot({ path: path.join(output, 'start.png') });
        }
        assert.deepEqual(errors, []);
        await page.close();
    });

    test(`fills the window and restores it with Esc (${which})`, { skip }, async () => {
        const { page, errors } = await openPage(dev);
        const root = page.locator('#dovetail');
        await page.locator('.dt-btn[title^="Fill the browser window"]').click();
        // The view fills the window too
        const viewBox = await page.locator('.dt-view').boundingBox();
        assert.ok(viewBox.height > 700);
        assert.match(await root.getAttribute('class'), /dt-fullwindow/);
        const box = await root.boundingBox();
        assert.equal(Math.round(box.width), 1000);
        assert.equal(Math.round(box.height), 800);
        await page.keyboard.press('Escape');
        assert.doesNotMatch(await root.getAttribute('class'), /dt-fullwindow/);
        assert.deepEqual(errors, []);
        await page.close();
    });
}

test('the 2D view pans, zooms and fits', { skip }, async () => {
    const { page, errors } = await openPage(false);
    const view = () => page.evaluate(() => {
        const v = window.dovetailDesigner.view2d;
        return { cx: v.cx, cy: v.cy, scale: v.scale, fitted: v.fitted };
    });
    const start = await view();
    assert.ok(start.fitted);
    const box = await page.locator('.dt-svg').boundingBox();
    // Zoom in with the wheel, towards the pointer
    await page.mouse.move(box.x + 100, box.y + 100);
    await page.mouse.wheel(0, -300);
    const zoomed = await view();
    assert.ok(zoomed.scale > start.scale * 1.4);
    assert.ok(!zoomed.fitted);
    // Pan with the middle button
    await page.mouse.move(box.x + 300, box.y + 200);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(box.x + 350, box.y + 260, { steps: 3 });
    await page.mouse.up({ button: 'middle' });
    const panned = await view();
    assert.ok(Math.abs(((zoomed.cx - panned.cx) * panned.scale) - 50) < 1);
    assert.ok(Math.abs(((zoomed.cy - panned.cy) * panned.scale) - 60) < 1);
    // F fits it again (the application has the focus after the drag)
    await page.keyboard.press('f');
    const refitted = await view();
    assert.ok(refitted.fitted);
    assert.ok(Math.abs(refitted.scale - start.scale) < 1e-9);
    // The dimensions can be hidden
    assert.ok(await page.locator('.dt-dimensions').count() === 1);
    await page.locator('.dt-btn[title^="Show the positions"]').click();
    assert.ok(await page.locator('.dt-dimensions').count() === 0);
    await page.screenshot({ path: path.join(output, 'view2d-no-dimensions.png') });
    assert.deepEqual(errors, []);
    await page.close();
});

test('fits a phone screen', { skip }, async () => {
    const { page, errors } = await openPage(false, { width: 390, height: 844 });
    const box = await page.locator('#dovetail').boundingBox();
    // Nothing wider than the screen (the page has a 1em margin each side)
    assert.ok(box.width <= 390);
    await page.screenshot({ path: path.join(output, 'start-phone.png') });
    assert.deepEqual(errors, []);
    await page.close();
});
