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
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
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
    // Headless Chromium has no GPU: WebGL (the 3D view) is drawn in
    // software, which it only does without complaint when asked to
    browser = await chromium.launch({ executablePath: browserPath, args: ['--enable-unsafe-swiftshader'] });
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
// welcomed: as after the first visit (no welcome card over the drawing)
async function openPage(dev, viewport = { width: 1000, height: 800 }, welcomed = true) {
    const page = await browser.newPage({ viewport });
    if (welcomed) {
        await page.addInitScript(() => window.localStorage.setItem('dovetail.welcomed', '1'));
    }
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        // (The software WebGL's performance notes aren't the page's problems)
        if (((m.type() === 'error') || (m.type() === 'warning')) && (!m.text().includes('GL Driver Message'))) {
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
        // The 2D view: the two boards' faces, the end grain in the joint and the edge views
        assert.equal(await page.locator('.dt-svg polygon[data-board="tail"][data-surface="end"]').count(), 4);
        assert.equal(await page.locator('.dt-svg polygon[data-board="pin"][data-surface="end"]').count(), 5);
        // (Each board one outline in each edge view, issue 62)
        assert.equal(await page.locator('.dt-svg polygon[data-view="edge"]').count(), 4);
        assert.match(await page.locator('.dt-svg').textContent(), /Pin board.*Tail board.*Top edge.*Bottom edge/);
        // The buttons have their (translated) tooltips
        assert.equal(await page.locator('.dt-btn').first().getAttribute('title'), 'New design (it can be undone)');
        // The controls: the layout strip, the tabs and the presets
        assert.equal(await page.locator('.dt-strip-element').count(), 9);
        assert.equal(await page.locator('.dt-tab').count(), 5);
        // ... in the order the design is made in: the edges before the
        // layout (issue 65)
        assert.deepEqual(await page.locator('.dt-tab').allTextContents(), ['Boards', 'Joint', 'Edges', 'Layout', 'Export']);
        // (issue 36) "optional" fits in the length boxes
        const fits = await page.locator('#dt-field-boards-tailLength').evaluate((el) => {
            const c = document.createElement('canvas').getContext('2d');
            const st = getComputedStyle(el);
            c.font = st.font;
            const room = el.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
            return c.measureText(el.placeholder).width <= room;
        });
        assert.ok(fits);
        // The Boards tab first (issue 36): its sizes come first
        assert.equal(await page.locator('.dt-tab[data-tab="boards"]').getAttribute('aria-selected'), 'true');
        // The toolbar (issue 26): New and Export first; Open and Download
        // last before the gap
        const titles = await page.locator('.dt-toolbar > .dt-btn').evaluateAll((bs) => bs.filter((b) => (!b.hidden)).map((b) => b.title));
        assert.match(titles[0], /^New design/);
        assert.match(titles[1], /^Export/);
        assert.match(titles[2], /^Undo/);
        const open = titles.findIndex((x) => /^Open/.test(x));
        assert.ok(open > titles.findIndex((x) => /dimensions/i.test(x)));
        assert.match(titles[open + 1], /^Save/);
        assert.equal(await page.locator('.dt-preset').count(), 11);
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

test('a tip on start-up points at the full-window button (issue 49)', { skip }, async () => {
    const { page, errors } = await openPage(false);
    const tip = page.locator('.dt-tip');
    await page.waitForFunction(() => document.querySelector('.dt-tip').classList.contains('dt-show'));
    assert.match(await tip.textContent(), /make the designer bigger/);
    // Below the button, with its arrow under the button's middle
    const button = await page.locator('.dt-btn[title^="Fill the browser window"]').boundingBox();
    const box = await tip.boundingBox();
    assert.ok(box.y > (button.y + button.height));
    const arrow = await tip.evaluate((e) => parseFloat(e.style.getPropertyValue('--dt-tip-arrow')));
    assert.ok(Math.abs((box.x + arrow) - (button.x + (button.width / 2))) < 1.5);
    // ... and inside the application
    const root = await page.locator('.dt-root').boundingBox();
    assert.ok((box.x + box.width) <= (root.x + root.width));
    // Pressing a button hides it (here the full-window button itself)
    await page.locator('.dt-btn[title^="Fill the browser window"]').click();
    assert.equal(await tip.evaluate((e) => e.classList.contains('dt-show')), false);
    assert.deepEqual(errors, []);
    await page.close();
});

test('a long press on a toolbar button shows its tooltip, and does nothing else (issue 52)', { skip }, async () => {
    const { page, errors } = await openPage(false);
    // (The start-up tip goes first)
    const hide = () => page.locator('.dt-tip').evaluate((e) => e.classList.remove('dt-show'));
    await page.waitForFunction(() => document.querySelector('.dt-tip').classList.contains('dt-show'));
    await hide();
    // A finger held on the 3D button: its tooltip, and still the 2D view
    const press = (selector, type, extra = {}) => page.locator(selector).evaluate((b, [t, x]) => {
        const r = b.getBoundingClientRect();
        b.dispatchEvent(new PointerEvent(t, {
            bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 7, isPrimary: true,
            clientX: r.left + (r.width / 2) + (x.dx || 0), clientY: r.top + (r.height / 2),
        }));
    }, [type, extra]);
    const button = '.dt-btn[title^="The boards in 3D"]';
    const title = await page.locator(button).getAttribute('title');
    await press(button, 'pointerdown');
    await page.waitForTimeout(700);
    await press(button, 'pointerup');
    const tip = page.locator('.dt-tip');
    assert.equal(await tip.evaluate((e) => e.classList.contains('dt-show')), true);
    assert.equal(await tip.textContent(), title);
    // The click the browser may send as the finger lifts is swallowed
    await page.locator(button).evaluate((b) => b.click());
    assert.equal(await page.evaluate(() => window.dovetailDesigner.viewMode), '2d');
    assert.equal(await tip.evaluate((e) => e.classList.contains('dt-show')), true);
    // A quick tap is a press as usual
    await press(button, 'pointerdown');
    await press(button, 'pointerup');
    await page.locator(button).evaluate((b) => b.click());
    assert.equal(await page.evaluate(() => window.dovetailDesigner.viewMode), '3d');
    // A finger that moves (a scroll) isn't a long press
    await hide();
    await press('.dt-btn[title^="The joint in 2D"]', 'pointerdown');
    await press('.dt-btn[title^="The joint in 2D"]', 'pointermove', { dx: 30 });
    await page.waitForTimeout(700);
    assert.equal(await tip.evaluate((e) => e.classList.contains('dt-show')), false);
    assert.deepEqual(errors, []);
    await page.close();
});

test('offset edges: each board\'s dimensions from its own edge, measured from the edge chosen on the Layout tab (issue 58)', { skip }, async () => {
    const { page, errors } = await openPage(false);
    await page.locator('.dt-tab', { hasText: 'Joint' }).click();
    await page.locator('.dt-preset', { hasText: 'Offset edge' }).click();
    // Measured from the top, where the tail board is wider: two sets, the
    // pin board's above it
    const sets = page.locator('.dt-svg .dt-dimension-set');
    assert.equal(await sets.count(), 2);
    const tailSet = await page.locator('.dt-dimension-set[data-board="tail"]').boundingBox();
    const pinSet = await page.locator('.dt-dimension-set[data-board="pin"]').boundingBox();
    assert.ok(pinSet.y < tailSet.y);
    const numbers = (board) => page.locator(`.dt-dimension-set[data-board="${board}"] text`).allTextContents();
    assert.equal((await numbers('tail'))[0], '8.0');
    // (The joint 8 narrower than the stock, issue 69)
    assert.equal((await numbers('pin'))[0], '18.4');
    // The pin board's label is above its dimensions
    const label = await page.locator('.dt-label', { hasText: 'Pin board' }).boundingBox();
    assert.ok((label.y + label.height) <= (pinSet.y + 1));
    // The Layout tab chooses the edge (the same setting as the Export tab's)
    await page.locator('.dt-tab', { hasText: 'Layout' }).click();
    await page.locator('.dt-panel:visible .dt-field', { hasText: 'Measure from' }).locator('button', { hasText: 'Bottom' }).click();
    assert.equal((await design(page)).export.from, 'bottom');
    assert.equal(await sets.count(), 1);
    // (The joint's top edge: 8 below the tail board's, issue 69)
    assert.equal((await numbers('tail'))[0], '112.0');
    assert.deepEqual(errors, []);
    await page.close();
});

test('the dimensions\' numbers never overlap: as many rows as they need', { skip }, async () => {
    const { page, errors } = await openPage(false);
    // A wide board with many tails: the two sides of each pin are close
    await page.evaluate(() => {
        const d = JSON.parse(JSON.stringify(window.dovetailDesigner.design));
        d.boards.width = 400;
        d.layout.tails = 12;
        d.edges.top = { ...d.edges.top, treatment: 'offset', offsetBoard: 'tail', offset: 8 };
        window.dovetailDesigner.setDesign(d);
    });
    await page.waitForTimeout(300);
    const overlaps = await page.evaluate(() => {
        const found = [];
        let rows = 0;
        for (const set of document.querySelectorAll('.dt-dimension-set')) {
            const texts = [...set.querySelectorAll('text')];
            const boxes = texts.map((text) => text.getBBox());
            texts.forEach((text, j) => {
                rows = Math.max(rows, Number(text.dataset.row) + 1);
                texts.forEach((other, k) => {
                    // (Numbers on different rows are a row apart)
                    if ((k > j) && (text.dataset.row === other.dataset.row) && (boxes[j].x < (boxes[k].x + boxes[k].width)) && (boxes[k].x < (boxes[j].x + boxes[j].width))) {
                        found.push(`${text.textContent} ${other.textContent}`);
                    }
                });
            });
        }
        return { found, rows };
    });
    assert.deepEqual(overlaps.found, []);
    assert.ok(overlaps.rows > 2);
    // The tail board's label is below its numbers
    const numbers = await page.locator('.dt-dimension-set[data-board="tail"]').boundingBox();
    const label = await page.locator('.dt-label', { hasText: 'Tail board' }).boundingBox();
    assert.ok(label.y >= ((numbers.y + numbers.height) - 1));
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

// The design the application is showing
function design(page) {
    return page.evaluate(() => window.dovetailDesigner.design);
}

test('the settings change the design, and can be undone', { skip }, async () => {
    const { page, errors } = await openPage(false);
    await page.locator('.dt-tab', { hasText: 'Layout' }).click();
    const tails = page.locator('#dt-field-layout-tails');
    await tails.fill('5');
    assert.equal((await design(page)).layout.tails, 5);
    assert.equal(await page.locator('.dt-svg polygon[data-board="tail"][data-surface="end"]').count(), 5);
    await tails.blur();
    // The boards tab: both thicknesses change together
    await page.locator('.dt-tab', { hasText: 'Boards' }).click();
    await page.locator('#dt-field-boards-tailThickness').fill('15');
    await page.locator('#dt-field-boards-tailThickness').blur();
    assert.equal((await design(page)).boards.pinThickness, 15);
    // Undo (Ctrl+Z with the application focused) goes back a step at a time
    await page.locator('#dovetail').focus();
    await page.keyboard.press('Control+z');
    assert.equal((await design(page)).boards.pinThickness, 12);
    await page.locator('.dt-btn[title^="Undo"]').click();
    assert.equal((await design(page)).layout.tails, 4);
    assert.ok(await page.locator('.dt-btn[title^="Undo"]').isDisabled());
    await page.keyboard.press('Control+y');
    assert.equal((await design(page)).layout.tails, 5);
    // + and - change the number of tails
    await page.locator('#dovetail').focus();
    await page.keyboard.press('-');
    assert.equal((await design(page)).layout.tails, 4);
    assert.deepEqual(errors, []);
    await page.close();
});

test('the layout strip edits the layout', { skip }, async () => {
    const { page, errors } = await openPage(false);
    const before = (await design(page));
    assert.equal(before.layout.mode, 'equal');
    const edgeBefore = await page.evaluate(() => window.dovetailDesigner.strip.layout.elements[0].width);
    // Drag the first handle (between the edge pin and the first tail) to the right
    const handle = page.locator('.dt-strip-handle').first();
    const box = await handle.boundingBox();
    await page.mouse.move(box.x + (box.width / 2), box.y + (box.height / 2));
    await page.mouse.down();
    await page.mouse.move(box.x + (box.width / 2) + 30, box.y + (box.height / 2), { steps: 5 });
    await page.mouse.up();
    const after = await design(page);
    assert.equal(after.layout.mode, 'custom');
    const widths = after.layout.elements.map((e) => e.width);
    // The edge pin grew, and (symmetrical) so did the other edge pin
    assert.ok(widths[0] > (edgeBefore + 2));
    assert.ok(Math.abs(widths[0] - widths[8]) < 1e-6);
    // The whole drag is one undo step
    await page.locator('.dt-btn[title^="Undo"]').click();
    assert.equal((await design(page)).layout.mode, 'equal');
    await page.locator('.dt-btn[title^="Redo"]').click();
    // Tap a tail to select it, then type its width
    await page.locator('.dt-strip-element').nth(1).click();
    assert.ok(await page.locator('.dt-strip-editor').isVisible());
    assert.match(await page.locator('.dt-strip-name').textContent(), /Tail 1/);
    assert.equal(await page.locator('.dt-svg .dt-selected').count(), 1);
    await page.locator('.dt-strip-editor input.dt-number').first().fill('20');
    const typed = (await design(page)).layout.elements;
    assert.ok(Math.abs(typed[1].width - 20) < 1e-6);
    assert.ok(Math.abs(typed[7].width - 20) < 1e-6);
    // A mode chip goes back to a generated layout
    await page.locator('.dt-chip', { hasText: 'Equal' }).click();
    // Progression shows a change straight away (issue 48), even for a
    // design saved with no progression: it starts from 50%
    await page.evaluate(() => window.dovetailDesigner.change((d) => { d.layout.progression = 0; }));
    await page.locator('.dt-chip', { hasText: 'Progression' }).click();
    assert.equal((await design(page)).layout.progression, 50);
    // ... but a progression that has been set is kept
    await page.locator('.dt-chip', { hasText: 'Equal' }).click();
    await page.evaluate(() => window.dovetailDesigner.change((d) => { d.layout.progression = -20; }));
    await page.locator('.dt-chip', { hasText: 'Progression' }).click();
    assert.equal((await design(page)).layout.progression, -20);
    await page.locator('.dt-chip', { hasText: 'Equal' }).click();
    assert.equal((await design(page)).layout.mode, 'equal');
    await page.screenshot({ path: path.join(output, 'strip-selected.png') });
    assert.deepEqual(errors, []);
    await page.close();
});

test('tapping a pin in the view selects it', { skip }, async () => {
    const { page, errors } = await openPage(false);
    await page.locator('.dt-svg polygon[data-surface="end"][data-element="2"]').first().click();
    assert.equal(await page.evaluate(() => window.dovetailDesigner.selected), 2);
    assert.match(await page.locator('.dt-strip-name').textContent(), /Pin 2/);
    // ] and [ step through the pins and tails; Esc deselects
    await page.keyboard.press(']');
    assert.equal(await page.evaluate(() => window.dovetailDesigner.selected), 3);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => window.dovetailDesigner.selected), null);
    assert.deepEqual(errors, []);
    await page.close();
});

test('clicking a board\'s thickness on the drawing shows it on the Boards tab (issue 16)', { skip }, async () => {
    const { page, errors } = await openPage(false);
    // Both thicknesses on both edge views
    assert.equal(await page.locator('.dt-svg .dt-thickness').count(), 4);
    await page.locator('.dt-svg .dt-thickness[data-field="boards.pinThickness"][data-edge="bottom"] text').click();
    // The Boards tab, with the field focused and ready to type over
    assert.equal(await page.locator('.dt-tab[data-tab="boards"]').getAttribute('aria-selected'), 'true');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'dt-field-boards-pinThickness');
    await page.keyboard.type('15');
    assert.equal(await page.evaluate(() => window.dovetailDesigner.design.boards.pinThickness), 15);
    // ... and the drawing shows the new thickness; nothing was selected
    assert.match(await page.locator('.dt-svg .dt-thickness[data-field="boards.pinThickness"]').first().textContent(), /15\.0/);
    assert.equal(await page.evaluate(() => window.dovetailDesigner.selected), null);
    // Hidden with the other dimensions
    await page.evaluate(() => window.dovetailDesigner.buttons.dimensions.click());
    assert.equal(await page.locator('.dt-svg .dt-thickness').count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
});

// A stand-in for 3DconnexionJS's _3Dconnexion class: it plays the driver's
// part, connecting at once and keeping the navigation model (and what the
// application tells it) for the test to use
function fakeSpaceMouse() {
    window.localStorage.setItem('dovetail.spacemouse', 'on');
    class Fake {
        constructor(model) {
            this.model = model;
            this.updates = [];
            window.fakeSpaceMouse = this;
        }
        connect() {
            setTimeout(() => this.model.onConnect(), 0);
        }
        create3dmouse(element) {
            this.element = element;
            this._3dcontroller = {};
            setTimeout(() => this.model.on3dmouseCreated(), 0);
        }
        update3dcontroller(options) {
            this.updates.push(options);
        }
        delete3dmouse() {}
    }
    // (The commands' classes; their contents don't matter here)
    Fake.ActionTree = class { push(x) { return x; } };
    Fake.ActionSet = class { push(x) { return x; } };
    Fake.Category = class { push(x) { return x; } };
    Fake.Action = class {};
    window._3Dconnexion = Fake;
}

test('the 3D mouse pans and zooms the 2D view, as well as the 3D view (issue 18)', { skip }, async () => {
    // (The 3D mouse is only offered on Windows and macOS)
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0' });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => window.localStorage.setItem('dovetail.welcomed', '1'));
    await page.addInitScript(fakeSpaceMouse);
    await page.goto('http://localhost:' + PORT + '/');
    await page.waitForFunction(() => (window.fakeSpaceMouse !== undefined) && window.fakeSpaceMouse.model.connected);
    // It watches the application, not just one view
    assert.ok(await page.evaluate(() => (window.fakeSpaceMouse.element === window.dovetailDesigner.root)));
    // The 2D view: a camera looking straight at the drawing that can't turn
    const before = await page.evaluate(() => {
        const nav = window.fakeSpaceMouse.model;
        const view = window.dovetailDesigner.view2d;
        return { matrix: nav.getViewMatrix(), rotatable: nav.getViewRotatable(), perspective: nav.getPerspective(), cx: view.cx, cy: view.cy, scale: view.scale, extents: nav.getViewExtents(), model: nav.getModelExtents() };
    });
    assert.equal(before.rotatable, false);
    assert.equal(before.perspective, false);
    assert.equal(before.matrix[12], before.cx);
    assert.equal(before.matrix[13], -before.cy);
    // The drawing (y downwards) is turned the right way up: its top is the
    // world's largest y
    const bounds = await page.evaluate(() => window.dovetailDesigner.view2d.drawing.bounds);
    assert.equal(before.model[4], -bounds.minY);
    // Moving the camera right and up pans the view: the drawing's point
    // at the centre moves right and up (y smaller, in the drawing)
    const after = await page.evaluate(() => {
        const nav = window.fakeSpaceMouse.model;
        const view = window.dovetailDesigner.view2d;
        const m = nav.getViewMatrix();
        m[12] += 10;
        m[13] += 5;
        nav.setViewMatrix(m);
        nav.setTransaction(0);
        const panned = { cx: view.cx, cy: view.cy };
        // Halving the extents doubles the scale (zooms in)
        const e = nav.getViewExtents();
        nav.setViewExtents(e.map((v, i) => (((i === 2) || (i === 5)) ? v : (v / 2))));
        return { panned, scale: view.scale, fitted: view.fitted };
    });
    assert.ok(Math.abs(after.panned.cx - (before.cx + 10)) < 1e-9);
    assert.ok(Math.abs(after.panned.cy - (before.cy - 5)) < 1e-9);
    assert.ok(Math.abs(after.scale - (2 * before.scale)) < 1e-6);
    assert.equal(after.fitted, false);
    // The fit button (a command) refits it
    await page.evaluate(() => window.fakeSpaceMouse.model.setActiveCommand('fit'));
    assert.ok(Math.abs((await page.evaluate(() => window.dovetailDesigner.view2d.scale)) - before.scale) < 1e-6);
    // The focus anywhere in the application keeps the 3D mouse working
    await page.locator('.dt-tab[data-tab="boards"]').click();
    assert.deepEqual((await page.evaluate(() => window.fakeSpaceMouse.updates)).filter((u) => ('focus' in u)).at(-1), { focus: true });
    // The 3D view: its own camera, which can turn
    await page.evaluate(() => window.dovetailDesigner.setViewMode('3d'));
    assert.equal(await page.evaluate(() => window.fakeSpaceMouse.model.getViewRotatable()), true);
    const cx = await page.evaluate(() => window.dovetailDesigner.view2d.cx);
    await page.evaluate(() => {
        const nav = window.fakeSpaceMouse.model;
        const m = nav.getViewMatrix();
        m[12] += 10;
        nav.setViewMatrix(m);
    });
    // (... and the 2D view is left alone)
    assert.equal(await page.evaluate(() => window.dovetailDesigner.view2d.cx), cx);
    assert.deepEqual(errors, []);
    await page.close();
});

test('rounding the layout to the rule\'s marks: previewed, then applied (issue 21)', { skip }, async () => {
    const { page, errors } = await openPage(false);
    await page.evaluate(() => {
        const app = window.dovetailDesigner;
        app.change((d) => { d.boards.width = 101.3; d.layout.tails = 5; });
        app.history.endGroup();
    });
    await page.locator('.dt-tab[data-tab="layout"]').click();
    const ticks = () => page.locator('.dt-svg .dt-dim-text').allTextContents();
    const before = await ticks();
    assert.ok(before.includes('19.5'));
    // Pointing at the button previews it, without changing the design
    await page.locator('.dt-round button[data-step="1"]').hover();
    assert.match(await page.locator('.dt-chip-preview').textContent(), /1 mm mark.*0\.46 mm/);
    const previewed = await ticks();
    assert.ok(previewed.includes('19.0') && (!previewed.includes('19.5')));
    assert.equal(await page.evaluate(() => window.dovetailDesigner.design.layout.mode), 'equal');
    // ... and moving away goes back
    await page.mouse.move(5, 5);
    assert.equal(await page.locator('.dt-chip-preview').count(), 0);
    assert.deepEqual(await ticks(), before);
    // Clicking applies it: a custom layout on the marks, one step to undo
    await page.locator('.dt-round button[data-step="1"]').click();
    await page.mouse.move(5, 5);
    assert.equal(await page.evaluate(() => window.dovetailDesigner.design.layout.mode), 'custom');
    assert.deepEqual(await ticks(), previewed);
    // Now on the marks, both buttons are disabled (half millimetres too)
    assert.equal(await page.locator('.dt-round button[data-step="1"]').isDisabled(), true);
    assert.equal(await page.locator('.dt-round button[data-step="0.5"]').isDisabled(), true);
    await page.evaluate(() => window.dovetailDesigner.undo());
    assert.deepEqual(await ticks(), before);
    assert.deepEqual(errors, []);
    await page.close();
});

test('lengths in inches: the Units choice, fractions, the chisel\'s units and rounding (issue 38)', { skip }, async () => {
    const { page, errors } = await openPage(false);
    const boards = page.locator('.dt-panel[data-tab="boards"]');
    const units = boards.locator('.dt-field', { hasText: 'Units' });
    // Last on the Boards tab, in millimetres
    assert.equal(await boards.locator('.dt-field').last().textContent(), await units.textContent());
    assert.equal(await units.locator('button', { hasText: 'Millimetres' }).getAttribute('aria-pressed'), 'true');
    const width = page.locator('#dt-field-boards-width');
    // (A text box, which takes fractions and units)
    assert.equal(await width.getAttribute('type'), 'text');
    // In millimetres, a length typed in inches is turned into millimetres
    await width.fill('4 1/4"');
    await width.press('Tab');
    assert.equal((await design(page)).boards.width, 107.95);
    assert.equal(await width.inputValue(), '107.95');
    // Up and Down step it to the next whole millimetre
    await width.focus();
    await width.press('ArrowUp');
    assert.equal(await width.inputValue(), '108');
    assert.equal((await design(page)).boards.width, 108);
    await width.press('ArrowDown');
    await width.press('ArrowDown');
    assert.equal((await design(page)).boards.width, 106);
    // (Back to the default, so that inches give their defaults)
    await width.fill('120');
    await width.press('Tab');
    // Inches: the defaults become 5" wide, 1/2" thick, a 1/8" chisel
    await units.locator('button', { hasText: 'Inches' }).click();
    let d = await design(page);
    assert.equal(d.boards.units, 'in');
    assert.equal(d.boards.width, 127);
    assert.equal(d.boards.tailThickness, 12.7);
    assert.equal(d.layout.chisel, 3.175);
    assert.equal(d.layout.pinWidth, 3.96875);
    assert.equal(await width.inputValue(), '5');
    assert.equal(await width.getAttribute('type'), 'text');
    assert.equal(await boards.locator('.dt-field', { has: width }).locator('.dt-unit').textContent(), 'in');
    assert.equal(await page.locator('#dt-field-boards-tailThickness').inputValue(), '1/2');
    // Fractions can be typed
    await width.fill('4 1/2');
    await width.press('Tab');
    assert.equal((await design(page)).boards.width, 114.3);
    assert.equal(await width.inputValue(), '4 1/2');
    // ... and millimetres, turned into inches
    const thickness = page.locator('#dt-field-boards-tailThickness');
    await thickness.fill('6 mm');
    await thickness.press('Tab');
    assert.equal((await design(page)).boards.tailThickness, 6);
    assert.equal(await thickness.inputValue(), '0.236');
    await thickness.fill('1/2');
    await thickness.press('Tab');
    // The drawing's dimensions are in inches (the thicknesses: 1/2")
    assert.ok((await page.locator('.dt-dim-text').allTextContents()).includes('1/2'));
    // The chisel: its own mm / in switch, in inches now
    await page.locator('.dt-tab', { hasText: 'Layout' }).click();
    const chisel = page.locator('#dt-field-layout-chisel');
    const chiselRow = page.locator('.dt-field', { has: chisel });
    assert.equal(await chisel.inputValue(), '1/8');
    assert.equal(await chiselRow.locator('.dt-unit-switch button', { hasText: 'in' }).getAttribute('aria-pressed'), 'true');
    await chiselRow.locator('.dt-unit-switch button', { hasText: 'mm' }).click();
    assert.equal((await design(page)).layout.chiselUnits, 'mm');
    assert.equal(await chisel.inputValue(), '3.175');
    await chisel.fill('6');
    await chisel.press('Tab');
    assert.equal((await design(page)).layout.chisel, 6);
    assert.equal((await design(page)).boards.units, 'in');
    // Rounding: 1/16" and 1/32"
    const round = page.locator('.dt-round button');
    assert.deepEqual(await round.allTextContents(), ['1/16"', '1/32"']);
    await round.first().click();
    await page.waitForSelector('.dt-toast:not([hidden])');
    assert.match(await page.locator('.dt-toast').textContent(), /Rounded to 1\/16" marks/);
    // New goes back to millimetres
    await page.locator('.dt-toolbar .dt-btn[title^="New design"]').click();
    d = await design(page);
    assert.equal(d.boards.units, 'mm');
    assert.equal(d.layout.chiselUnits, 'mm');
    assert.equal(await width.inputValue(), '120');
    await page.locator('.dt-tab', { hasText: 'Layout' }).click();
    assert.deepEqual(await round.allTextContents(), ['Whole mm', 'Half mm']);
    assert.deepEqual(errors, []);
    await page.close();
});

test('Reset to defaults puts every setting back, keeping the name (issue 29)', { skip }, async () => {
    const { page, errors } = await openPage(false);
    const defaults = await page.evaluate(() => JSON.stringify(window.dovetailDesigner.design));
    await page.evaluate(() => {
        const app = window.dovetailDesigner;
        app.change((d) => {
            d.name = 'Tea caddy';
            d.boards.width = 90;
            d.layout.tails = 6;
            d.joint.style = 'lapped';
            // (issue 38) Back to millimetres too
            d.boards.units = 'in';
            d.layout.chiselUnits = 'in';
        });
        app.history.endGroup();
    });
    const changed = await page.evaluate(() => JSON.stringify(window.dovetailDesigner.design));
    // There from every tab, beside them
    for (const tab of ['Boards', 'Export']) {
        await page.locator('.dt-tab', { hasText: tab }).click();
        assert.equal(await page.locator('.dt-reset').isVisible(), true);
    }
    await page.locator('.dt-reset').click();
    // (It stays on the tab it was used from)
    assert.equal(await page.locator('.dt-tab[data-tab="export"]').getAttribute('aria-selected'), 'true');
    const reset = await design(page);
    assert.equal(reset.name, 'Tea caddy');
    assert.deepEqual({ ...reset, name: '' }, JSON.parse(defaults));
    await page.waitForSelector('.dt-toast:not([hidden])');
    assert.match(await page.locator('.dt-toast').textContent(), /back to its default/);
    // One step to undo
    await page.evaluate(() => window.dovetailDesigner.undo());
    assert.equal(await page.evaluate(() => JSON.stringify(window.dovetailDesigner.design)), changed);
    // New goes back to the Boards tab (issue 36)
    await page.locator('.dt-tab', { hasText: 'Layout' }).click();
    await page.locator('.dt-toolbar .dt-btn[title^="New design"]').click();
    assert.equal(await page.locator('.dt-tab[data-tab="boards"]').getAttribute('aria-selected'), 'true');
    assert.deepEqual(errors, []);
    await page.close();
});

test('presets change the layout but keep the boards', { skip }, async () => {
    const { page, errors } = await openPage(false);
    await page.locator('.dt-preset', { hasText: 'Tails at edges' }).click();
    const d = await design(page);
    assert.equal(d.layout.edges, 'tails');
    assert.equal(d.boards.width, 120);
    await page.locator('.dt-preset', { hasText: 'Fine pins' }).click();
    const fine = await design(page);
    assert.equal(fine.layout.mode, 'ends');
    // The fine pins are as narrow as the chisel allows, so no warning
    assert.ok(await page.locator('.dt-status').isHidden());
    // The thumbnails are always of a square, upright corner, and follow
    // every change that alters them, not only the boards' (issue 46: a box
    // splayed and then upright again left them splayed)
    const pictures = () => page.locator('.dt-preset-picture').evaluateAll((all) => all.map((p) => p.innerHTML));
    const before = await pictures();
    await page.evaluate(() => window.dovetailDesigner.change((d) => { d.box.splay = 'both'; }));
    assert.deepEqual(await pictures(), before);
    await page.evaluate(() => window.dovetailDesigner.change((d) => { d.layout.chisel = 12; }));
    assert.notDeepEqual(await pictures(), before);
    await page.evaluate(() => window.dovetailDesigner.change((d) => { d.layout.chisel = 6; d.box.splay = 'none'; }));
    assert.deepEqual(errors, []);
    await page.close();
});

test('designs are saved, opened and remembered', { skip }, async () => {
    const { page, errors } = await openPage(false);
    await page.locator('.dt-tab', { hasText: 'Boards' }).click();
    await page.locator('#dt-field-boards-name').fill('Tea caddy');
    await page.locator('#dt-field-boards-width').fill('90');
    await page.locator('#dt-field-boards-width').blur();
    // Save: a download named after the design
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('.dt-btn[title^="Save"]').click(),
    ]);
    assert.equal(download.suggestedFilename(), 'Tea caddy.dovetail.json');
    const file = path.join(output, 'saved.dovetail.json');
    await download.saveAs(file);
    const saved = JSON.parse(readFileSync(file, 'utf-8'));
    assert.equal(saved.format, 'dovetail-designer');
    assert.equal(saved.boards.width, 90);
    // Autosave: the design is still there after a reload
    await page.waitForTimeout(700);
    await page.reload();
    await page.waitForFunction(() => window.dovetailDesigner !== undefined);
    assert.equal((await design(page)).boards.width, 90);
    // New, then open the saved file
    await page.locator('.dt-btn[title^="New"]').click();
    assert.equal((await design(page)).boards.width, 120);
    await page.locator('.dt-file-input').setInputFiles(file);
    await page.waitForFunction(() => window.dovetailDesigner.design.boards.width === 90);
    assert.equal((await design(page)).name, 'Tea caddy');
    // Something that isn't a design file is refused, with a message
    await page.locator('.dt-file-input').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
    await page.waitForSelector('.dt-toast:not([hidden])');
    assert.match(await page.locator('.dt-toast').textContent(), /isn't a Dovetail Designer design file/);
    assert.equal((await design(page)).boards.width, 90);
    assert.deepEqual(errors, []);
    await page.close();
});

test('side by side when filling a wide window', { skip }, async () => {
    const { page, errors } = await openPage(false, { width: 1280, height: 800 });
    await page.locator('.dt-btn[title^="Fill the browser window"]').click();
    const view = await page.locator('.dt-view').boundingBox();
    const controls = await page.locator('.dt-controls').boundingBox();
    assert.ok(controls.x >= (view.x + view.width - 1));
    await page.screenshot({ path: path.join(output, 'full-window.png') });
    assert.deepEqual(errors, []);
    await page.close();
});

for (const dev of [false, true]) {
    const which = dev ? 'unbundled' : 'bundled';
    test(`the 3D view shows the boards (${which})`, { skip }, async () => {
        const { page, errors } = await openPage(dev);
        await page.locator('.dt-btn', { hasText: '3D' }).click();
        // manifold-3d is loaded, then the boards are built
        await page.waitForFunction(() => {
            const v = window.dovetailDesigner.mode3d.view;
            return v && (v.parts.length === 2);
        });
        assert.ok(await page.locator('.dt-svg').isHidden());
        assert.ok(await page.locator('.dt-canvas').isVisible());
        assert.ok(await page.locator('.dt-btn[title^="Show the positions"]').isHidden());
        // A change to the design rebuilds them
        await page.locator('.dt-tab', { hasText: 'Layout' }).click();
        await page.locator('#dt-field-layout-tails').fill('6');
        await page.waitForFunction(() => window.dovetailDesigner.mode3d.view.parts[0].mesh.geometry.getAttribute('position').count > 0);
        // The whole box: four boards
        await page.locator('.dt-btn[title^="Show the whole box"]').click();
        await page.waitForFunction(() => window.dovetailDesigner.mode3d.view.parts.length === 4);
        await page.waitForTimeout(500);
        if (!dev) {
            await page.screenshot({ path: path.join(output, 'view3d-box.png') });
        }
        await page.locator('.dt-btn[title^="Show the whole box"]').click();
        await page.waitForFunction(() => window.dovetailDesigner.mode3d.view.parts.length === 2);
        // Perspective to start with; the button switches to orthographic
        // and back (issue 53), its tooltip saying what a click does
        const projection = () => page.evaluate(() => window.dovetailDesigner.mode3d.view.projection);
        assert.equal(await projection(), 'perspective');
        await page.locator('.dt-btn[title^="Perspective view"]').click();
        assert.equal(await projection(), 'orthographic');
        assert.equal(await page.locator('.dt-btn[title^="Perspective view"]').count(), 0);
        await page.locator('.dt-btn[title^="Orthographic view"]').click();
        assert.equal(await projection(), 'perspective');
        // Apart: the tail board moves out along x
        await page.locator('.dt-btn[title^="Show the joint apart"]').click();
        const x = await page.evaluate(() => window.dovetailDesigner.mode3d.view.parts[0].group.position.x);
        assert.ok(x < 0);
        await page.waitForTimeout(500);
        if (!dev) {
            await page.screenshot({ path: path.join(output, 'view3d-apart.png') });
        }
        // Rotating with the mouse stops the view being refitted
        const box = await page.locator('.dt-canvas').boundingBox();
        await page.mouse.move(box.x + 300, box.y + 200);
        await page.mouse.down({ button: 'middle' });
        await page.mouse.move(box.x + 360, box.y + 220, { steps: 3 });
        await page.mouse.up({ button: 'middle' });
        assert.equal(await page.evaluate(() => window.dovetailDesigner.mode3d.view.fitted), false);
        await page.keyboard.press('f');
        assert.equal(await page.evaluate(() => window.dovetailDesigner.mode3d.view.fitted), true);
        // Back to 2D
        await page.locator('.dt-btn', { hasText: '2D' }).click();
        assert.ok(await page.locator('.dt-svg').isVisible());
        assert.ok(await page.locator('.dt-canvas').isHidden());
        // (The projection button is for the 3D view only)
        assert.ok(await page.locator('.dt-btn[title^="Perspective view"]').isHidden());
        assert.deepEqual(errors, []);
        await page.close();
    });
}

test('joint styles: lapped and secret joints', { skip }, async () => {
    const { page, errors } = await openPage(false);
    await page.locator('.dt-tab', { hasText: 'Joint' }).click();
    // The lap is only asked for when there is one
    assert.ok(await page.locator('#dt-field-joint-lap').isHidden());
    await page.locator('#dt-field-joint-style').selectOption('lapped');
    assert.ok(await page.locator('#dt-field-joint-lap').isVisible());
    // No tails on the pin board's face
    assert.equal(await page.locator('.dt-svg polygon[data-board="tail"][data-surface="end"]').count(), 0);
    await page.screenshot({ path: path.join(output, 'lapped-2d.png') });
    // A secret mitre is shown see-through in 3D
    await page.locator('#dt-field-joint-style').selectOption('secretMitre');
    await page.locator('.dt-btn', { hasText: '3D' }).click();
    await page.waitForFunction(() => {
        const v = window.dovetailDesigner.mode3d.view;
        return v && (v.parts.length === 2) && v.seeThrough;
    });
    assert.equal(await page.locator('.dt-btn[title^="See through"]').getAttribute('aria-pressed'), 'true');
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(output, 'secret-mitre-3d.png') });
    // The button turns it off
    await page.locator('.dt-btn[title^="See through"]').click();
    assert.equal(await page.evaluate(() => window.dovetailDesigner.mode3d.view.seeThrough), false);
    assert.deepEqual(errors, []);
    await page.close();
});

test('edges and lids', { skip }, async () => {
    const { page, errors } = await openPage(false);
    await page.locator('.dt-tab', { hasText: 'Edges' }).click();
    // A mitre at the bottom: the strip shows it, and the layout stops short of it
    await page.locator('.dt-segment', { hasText: 'Mitred' }).nth(1).click();
    assert.equal((await design(page)).edges.bottom.treatment, 'mitre');
    assert.equal(await page.locator('.dt-strip-mitre').count(), 1);
    // A lid: the saw cut is drawn
    await page.locator('label', { hasText: 'Saw off a lid' }).click();
    assert.equal((await design(page)).lid.enabled, true);
    assert.equal(await page.locator('.dt-svg .dt-saw').count(), 2);
    assert.equal(await page.locator('.dt-strip-cut').count(), 1);
    await page.screenshot({ path: path.join(output, 'edges-lid.png') });
    // The presets: offset edges, in 3D
    await page.locator('.dt-preset', { hasText: 'Offset edge' }).click();
    const d = await design(page);
    assert.equal(d.edges.top.treatment, 'offset');
    assert.equal(d.lid.enabled, false);
    await page.locator('.dt-btn', { hasText: '3D' }).click();
    await page.waitForFunction(() => {
        const v = window.dovetailDesigner.mode3d.view;
        return v && (v.parts.length === 2);
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(output, 'offset-3d.png') });
    assert.deepEqual(errors, []);
    await page.close();
});

test('houndstooth: pins with their own depth', { skip }, async () => {
    const { page, errors } = await openPage(false);
    await page.locator('.dt-preset', { hasText: 'Houndstooth' }).click();
    const d = await design(page);
    assert.equal(d.layout.mode, 'custom');
    assert.ok(d.layout.elements.some((e) => (e.depth !== undefined)));
    assert.ok((await page.locator('.dt-strip-short').count()) > 0);
    await page.screenshot({ path: path.join(output, 'houndstooth-2d.png') });
    // Select the first inner pin and make it shorter, square at the top
    await page.locator('.dt-strip-element').nth(2).click();
    await page.locator('.dt-strip-pin input').fill('4');
    await page.locator('.dt-strip-pin select').selectOption('top');
    const e = (await design(page)).layout.elements;
    assert.equal(e[2].depth, 4);
    assert.equal(e[2].square, 'top');
    // ... and its mirror image too
    assert.equal(e[e.length - 3].depth, 4);
    assert.equal(e[e.length - 3].square, 'bottom');
    await page.locator('.dt-btn', { hasText: '3D' }).click();
    await page.waitForFunction(() => {
        const v = window.dovetailDesigner.mode3d.view;
        return v && (v.parts.length === 2);
    });
    await page.locator('.dt-btn[title^="Show the joint apart"]').click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(output, 'houndstooth-3d.png') });
    assert.deepEqual(errors, []);
    await page.close();
});

test('the double dovetail preset: an inlay in 2D and in 3D', { skip }, async () => {
    const { page, errors } = await openPage(false);
    await page.locator('.dt-preset', { hasText: 'Double' }).click();
    const d = await design(page);
    assert.equal(d.double.enabled, true);
    // The inlay is drawn, and its thickness can be changed on the Joint tab
    assert.ok((await page.locator('polygon[data-board="inlay"]').count()) > 0);
    await page.locator('.dt-tab', { hasText: 'Joint' }).click();
    assert.equal(await page.locator('.dt-check', { hasText: 'Double (inlay)' }).locator('input').isChecked(), true);
    await page.screenshot({ path: path.join(output, 'double-2d.png') });
    await page.locator('.dt-btn', { hasText: '3D' }).click();
    await page.waitForFunction(() => {
        const v = window.dovetailDesigner.mode3d.view;
        return v && (v.parts.length === 3);
    });
    await page.locator('.dt-btn[title^="Show the joint apart"]').click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(output, 'double-3d.png') });
    // Turned off, the inlay goes
    await page.locator('.dt-btn', { hasText: '2D' }).click();
    await page.locator('.dt-check', { hasText: 'Double (inlay)' }).locator('input').uncheck();
    assert.equal((await design(page)).double.enabled, false);
    assert.equal(await page.locator('polygon[data-board="inlay"]').count(), 0);
    // The secret styles hide the joint, so the option is disabled (issue 43)
    const check = page.locator('.dt-check', { hasText: 'Double (inlay)' }).locator('input');
    assert.equal(await check.isDisabled(), false);
    await page.locator('#dt-field-joint-style').selectOption('secretMitre');
    assert.equal(await check.isDisabled(), true);
    await page.locator('#dt-field-joint-style').selectOption('lapped');
    assert.equal(await check.isDisabled(), false);
    assert.deepEqual(errors, []);
    await page.close();
});

test('angled boxes: the corner and splay, and the whole box', { skip }, async () => {
    const { page, errors } = await openPage(false);
    await page.locator('.dt-tab', { hasText: 'Joint' }).click();
    const corner = page.locator('.dt-field', { hasText: 'Corner' }).locator('select');
    await corner.selectOption('6');
    assert.equal((await design(page)).box.sides, 6);
    await page.locator('.dt-btn', { hasText: '3D' }).click();
    const whole = page.locator('.dt-btn[title^="Show the whole box"]');
    await whole.click();
    await page.waitForFunction(() => {
        const v = window.dovetailDesigner.mode3d.view;
        return v && (v.parts.length === 6);
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(output, 'hexagonal-3d.png') });
    // Five sides: only a corner
    await corner.selectOption('5');
    await page.waitForFunction(() => {
        const v = window.dovetailDesigner.mode3d.view;
        return v && (v.parts.length === 2);
    });
    assert.equal(await page.locator('.dt-btn[title^="A box with an odd number"]').isDisabled(), true);
    // Any angle, starting from the current one (108°)
    await corner.selectOption('angle');
    assert.equal((await design(page)).box.corner, 'angle');
    assert.equal((await design(page)).box.angle, 108);
    // Splayed
    await corner.selectOption('4');
    await page.locator('.dt-field', { hasText: 'Splay' }).locator('select').selectOption('both');
    assert.equal((await design(page)).box.splay, 'both');
    await page.locator('.dt-btn', { hasText: '2D' }).click();
    await page.screenshot({ path: path.join(output, 'hopper-2d.png') });
    assert.deepEqual(errors, []);
    await page.close();
});

test('the export window: the marking list, SVG and DXF', { skip }, async () => {
    const { page, errors } = await openPage(false);
    await page.locator('.dt-tab', { hasText: 'Boards' }).click();
    await page.locator('#dt-field-boards-name').fill('Tea caddy');
    await page.locator('#dt-field-boards-name').blur();
    // The toolbar's Export button opens the window, with the focus in it
    const exportButton = page.locator('.dt-toolbar .dt-btn[title^="Export"]');
    await exportButton.click();
    assert.equal(await page.locator('.dt-export-window').isVisible(), true);
    assert.equal(await exportButton.getAttribute('aria-pressed'), 'true');
    assert.ok(await page.evaluate(() => document.querySelector('.dt-export-window').contains(document.activeElement)));
    // (The same controls are on the Export tab: these are the window's)
    const win = page.locator('.dt-export-window');
    // The marking list as it stands, updated as the design changes
    const list = win.locator('.dt-marking-list');
    assert.match(await list.textContent(), /measured from the top edge/);
    await win.locator('.dt-field', { hasText: 'Measure from' }).locator('button', { hasText: 'Bottom' }).click();
    assert.equal((await design(page)).export.from, 'bottom');
    assert.match(await list.textContent(), /measured from the bottom edge/);
    await win.locator('.dt-field', { hasText: 'Positions along the baseline' }).locator('input').check();
    assert.match(await list.textContent(), /Along the tail board's baseline/);
    await page.screenshot({ path: path.join(output, 'export-tab.png') });
    // The downloads, named after the design
    const fetch = async (label, fileName) => {
        const [download] = await Promise.all([
            page.waitForEvent('download'),
            win.locator('button', { hasText: label }).click(),
        ]);
        assert.equal(download.suggestedFilename(), fileName);
        const file = path.join(output, fileName);
        await download.saveAs(file);
        return readFileSync(file, 'utf-8');
    };
    const text = await fetch('Download marking list', 'Tea caddy.txt');
    assert.match(text, /measured from the bottom edge/);
    const svg = await fetch('Download SVG', 'Tea caddy.svg');
    // (From the edge: single-row dimensions, one Nodus ordinate dimension)
    assert.match(svg, /id="layer-dimensions"/);
    assert.match(svg, /<g id="dimension-1" nodus:dimension='\{"measure":"ordinate"/);
    const dxfText = await fetch('Download DXF', 'Tea caddy.dxf');
    assert.match(dxfText, /AC1009/);
    // (issue 74) The PDF, whole: its end, and its length the stream's
    const pdfText = await fetch('Download PDF', 'Tea caddy.pdf');
    assert.ok(pdfText.startsWith('%PDF-1.4'));
    assert.ok(pdfText.endsWith('%%EOF\n'));
    assert.match(pdfText, /\(Dovetail Designer: Tea caddy\) Tj/);
    // The SVG is well-formed XML, and draws (the browser parses and shows it)
    const parsed = await page.evaluate((source) => {
        const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
        const error = doc.querySelector('parsererror');
        return {
            error: error ? error.textContent : null,
            root: doc.documentElement.localName,
            dimensions: doc.querySelectorAll('[*|dimension]').length,
        };
    }, svg);
    assert.equal(parsed.error, null);
    assert.equal(parsed.root, 'svg');
    // (From the edge, the dimensions are one Nodus ordinate dimension, its
    // group holding them as plain lines and text too; and the boards'
    // thicknesses, two on each edge view, issue 62)
    assert.equal(parsed.dimensions, 5);
    // STEP: the corner and the whole box (manifold-3d is loaded for it)
    const corner = await fetch('Download STEP: this corner', 'Tea caddy.step');
    assert.match(corner, /^ISO-10303-21;/);
    assert.equal((corner.match(/MANIFOLD_SOLID_BREP/g) || []).length, 2);
    const box = await fetch('Download STEP: whole box', 'Tea caddy.step');
    assert.equal((box.match(/MANIFOLD_SOLID_BREP/g) || []).length, 4);
    // Esc closes the window, and the focus goes back where it was
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.dt-export-window').isVisible(), false);
    assert.equal(await exportButton.getAttribute('aria-pressed'), 'false');
    // No whole box with five sides
    await page.locator('.dt-tab', { hasText: 'Joint' }).click();
    await page.locator('.dt-field', { hasText: 'Corner' }).locator('select').selectOption('5');
    await exportButton.click();
    assert.equal(await win.locator('button', { hasText: 'Download STEP: whole box' }).isDisabled(), true);
    // Copy: the clipboard needs permission (granted here)
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await win.locator('button', { hasText: 'Copy marking list' }).click();
    await page.waitForSelector('.dt-toast:not([hidden])');
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /Dovetail Designer: marking out/);
    // A click on the shaded background closes it too; E opens it again
    await page.locator('.dt-export-backdrop').click({ position: { x: 5, y: 5 } });
    assert.equal(await page.locator('.dt-export-window').isVisible(), false);
    await page.locator('.dt-svg').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('e');
    assert.equal(await page.locator('.dt-export-window').isVisible(), true);
    assert.deepEqual(errors, []);
    await page.close();
});

test('the SVG\'s page size and orientation, with the scale it will be drawn at (issue 37)', { skip }, async () => {
    const { page, errors } = await openPage(false);
    await page.locator('.dt-tab', { hasText: 'Export' }).click();
    const tab = page.locator('.dt-panel[data-tab="export"]');
    const select = tab.locator('#dt-field-export-page');
    const orientation = tab.locator('.dt-field', { hasText: 'Orientation' });
    const note = tab.locator('.dt-note');
    // A4 landscape, full size, by default; the sizes in order
    assert.equal(await select.inputValue(), 'A4');
    assert.deepEqual(await select.locator('option').allTextContents(),
        ['Fit drawing', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'US Letter']);
    assert.equal(await orientation.locator('button', { hasText: 'Landscape' }).getAttribute('aria-pressed'), 'true');
    assert.equal(await note.textContent(), 'The drawing is full size (1:1)');
    // Portrait: the default joint no longer fits across at full size
    await orientation.locator('button', { hasText: 'Portrait' }).click();
    assert.equal((await design(page)).export.orientation, 'portrait');
    assert.equal(await note.textContent(), 'The drawing is at 1:2 to fit the page');
    // The downloaded SVG is on that page, at that scale
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        tab.locator('button', { hasText: 'Download SVG' }).click(),
    ]);
    const svg = readFileSync(await download.path(), 'utf8');
    assert.match(svg, /width="210mm" height="297mm"/);
    assert.match(svg, /nodus:scale="2"/);
    assert.match(svg, />Scale 1:2</);
    // Fit drawing: no orientation, full size
    await select.selectOption('fit');
    assert.equal(await orientation.isVisible(), false);
    assert.equal(await note.textContent(), 'The drawing is full size (1:1)');
    // Too small for anything: a warning (a wide board, with many tails,
    // on A6)
    await page.locator('.dt-tab', { hasText: 'Boards' }).click();
    await page.locator('#dt-field-boards-width').fill('300');
    await page.locator('#dt-field-boards-width').blur();
    await page.locator('.dt-tab', { hasText: 'Layout' }).click();
    await page.locator('#dt-field-layout-tails').fill('9');
    await page.locator('#dt-field-layout-tails').blur();
    await page.locator('.dt-tab', { hasText: 'Export' }).click();
    await select.selectOption('A6');
    await orientation.locator('button', { hasText: 'Landscape' }).click();
    assert.match(await note.textContent(), /doesn't fit this page, even at 1:\d+/);
    assert.ok(await note.evaluate((e) => e.classList.contains('dt-warning')));
    assert.deepEqual(errors, []);
    await page.close();
});

test('the Export tab has the same settings and downloads as the window', { skip }, async () => {
    const { page, errors } = await openPage(false);
    await page.locator('.dt-tab', { hasText: 'Export' }).click();
    const tab = page.locator('.dt-panel[data-tab="export"]');
    assert.equal(await tab.isVisible(), true);
    assert.match(await tab.locator('.dt-marking-list').textContent(), /measured from the top edge/);
    // A setting changed on the tab shows in the window too (one design)
    await tab.locator('.dt-field', { hasText: 'Measure from' }).locator('button', { hasText: 'Bottom' }).click();
    assert.equal((await design(page)).export.from, 'bottom');
    await page.locator('.dt-toolbar .dt-btn[title^="Export"]').click();
    const win = page.locator('.dt-export-window');
    assert.match(await win.locator('.dt-marking-list').textContent(), /measured from the bottom edge/);
    assert.equal(await win.locator('.dt-field', { hasText: 'Measure from' }).locator('button', { hasText: 'Bottom' }).getAttribute('aria-pressed'), 'true');
    // Each label still belongs to its own box (the ids differ)
    const ids = await page.locator('[id^="dt-field-export-"]').evaluateAll((els) => els.map((e) => e.id));
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(ids.sort(), ['dt-field-export-customScale', 'dt-field-export-customScale-window', 'dt-field-export-dimensions', 'dt-field-export-dimensions-window',
        'dt-field-export-page', 'dt-field-export-page-window', 'dt-field-export-scale', 'dt-field-export-scale-window']);
    // (issue 75) The scale: a scale chosen that doesn't fit is warned of
    await win.locator('#dt-field-export-scale-window').selectOption('10:1');
    assert.equal((await design(page)).export.scale, '10:1');
    assert.match(await win.locator('.dt-note.dt-warning').textContent(), /doesn't fit this page at 10:1/);
    // ... or a ratio typed in: the box shows only for 'Other', and text
    // that isn't a ratio is marked and changes nothing
    const ratio = win.locator('#dt-field-export-customScale-window');
    assert.equal(await ratio.isVisible(), false);
    await win.locator('#dt-field-export-scale-window').selectOption('custom');
    assert.equal(await ratio.isVisible(), true);
    await ratio.fill('1:');
    assert.equal(await ratio.getAttribute('aria-invalid'), 'true');
    assert.equal((await design(page)).export.customScale, '3:1');
    await ratio.fill('1:2.5');
    assert.equal(await ratio.getAttribute('aria-invalid'), 'false');
    assert.equal((await design(page)).export.customScale, '1:2.5');
    assert.match(await win.locator('.dt-note').last().textContent(), /at 1:2\.5/);
    // The tab's downloads work as the window's do
    await page.keyboard.press('Escape');
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        tab.locator('button', { hasText: 'Download marking list' }).click(),
    ]);
    assert.match(download.suggestedFilename(), /\.txt$/);
    assert.deepEqual(errors, []);
    await page.close();
});

test('help: the welcome card on the first visit, and the help panel', { skip }, async () => {
    const { page, errors } = await openPage(false, { width: 1000, height: 800 }, false);
    // The welcome card, which leads to the help
    const card = page.locator('.dt-welcome');
    assert.equal(await card.isVisible(), true);
    await page.screenshot({ path: path.join(output, 'welcome.png') });
    await card.locator('button', { hasText: 'Read the help' }).click();
    assert.equal(await card.count(), 0);
    const panel = page.locator('.dt-help');
    assert.equal(await panel.isVisible(), true);
    assert.match(await panel.locator('.dt-help-body').textContent(), /opened out flat/);
    assert.equal(await page.locator('.dt-btn[title^="Help"]').getAttribute('aria-pressed'), 'true');
    // Each topic
    await panel.locator('.dt-help-topic', { hasText: 'Keys' }).click();
    assert.equal(await panel.locator('.dt-help-keys tr').count(), 12);
    await panel.locator('.dt-help-topic', { hasText: 'Exports' }).click();
    assert.match(await panel.locator('.dt-help-body').textContent(), /marking-out list/);
    await page.screenshot({ path: path.join(output, 'help.png') });
    // Esc closes it; ? opens it again (on the topic last shown)
    await page.keyboard.press('Escape');
    assert.equal(await panel.isVisible(), false);
    await page.locator('#dovetail').focus();
    await page.keyboard.press('?');
    assert.equal(await panel.isVisible(), true);
    assert.match(await panel.locator('.dt-help-body').textContent(), /marking-out list/);
    await page.locator('.dt-help-close').click();
    assert.equal(await panel.isVisible(), false);
    // The card isn't shown again
    await page.reload();
    await page.waitForFunction(() => window.dovetailDesigner !== undefined);
    assert.equal(await page.locator('.dt-welcome').count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
});

// A stylesheet like a website's own, of the kinds that have spoilt the
// application when it was put on a site's page (issue 15): every button's
// text coloured with !important, form controls without their native look,
// checkboxes hidden (for the site's own drawn ones), labels as bold blocks,
// tall full-width selects
const HOSTILE_CSS = `
button { color: #e0457b !important; height: 4em; line-height: 4em; padding: 0 3em; text-transform: uppercase; box-shadow: inset 0 0 0 2px #e0457b; }
input, select, textarea { -webkit-appearance: none; appearance: none; }
input[type="checkbox"] { display: block; float: left; opacity: 0; width: 1em; margin-right: -2em; z-index: -1; }
label { display: block; font-weight: 700; margin: 0 0 1em 0; }
select, input[type="text"] { display: block; width: 100%; height: 3em; }
`;

test('the application keeps its look on a page with its own styles', { skip }, async () => {
    const { page, errors } = await openPage(false);
    await page.addStyleTag({ content: HOSTILE_CSS });
    await page.locator('.dt-tab', { hasText: 'Edges' }).click();
    const style = (locator, names) => locator.evaluate((e, n) => {
        const s = getComputedStyle(e);
        return Object.fromEntries(n.map((k) => [k, s.getPropertyValue(k)]));
    }, names);
    // A selected segment: white text on the accent colour
    const on = page.locator('.dt-segment.dt-on').first();
    assert.equal((await style(on, ['color'])).color, 'rgb(255, 255, 255)');
    // Other buttons in the application's own colours, at their own size
    const tab = await style(page.locator('.dt-tab', { hasText: 'Edges' }), ['color', 'text-transform']);
    assert.notEqual(tab.color, 'rgb(224, 69, 123)');
    assert.equal(tab['text-transform'], 'none');
    assert.ok((await page.locator('.dt-btn[title^="Help"]').boundingBox()).height <= 32);
    // The checkbox can be seen and used
    const box = page.locator('.dt-field', { hasText: 'Saw off a lid' }).locator('input');
    assert.equal((await style(box, ['opacity'])).opacity, '1');
    await box.check();
    assert.equal((await design(page)).lid.enabled, true);
    // Sliders and selects look as the browser draws them
    const slider = page.locator('input.dt-slider').first();
    assert.notEqual((await style(slider, ['appearance'])).appearance, 'none');
    await page.locator('.dt-tab', { hasText: 'Joint' }).click();
    const select = page.locator('select.dt-select:visible').first();
    assert.notEqual((await style(select, ['appearance'])).appearance, 'none');
    assert.ok((await select.boundingBox()).height < 36);
    // Labels as before
    const label = await style(page.locator('.dt-field-label:visible').first(), ['font-weight', 'margin-bottom']);
    assert.equal(label['font-weight'], '400');
    assert.equal(label['margin-bottom'], '0px');
    // The file input stays hidden
    assert.equal(await page.locator('.dt-file-input').isVisible(), false);
    await page.screenshot({ path: path.join(output, 'hostile-styles.png') });
    assert.deepEqual(errors, []);
    await page.close();
});

test('the boards\' width is the stock\'s; a splayed box\'s height sets it (issue 69)', { skip }, async () => {
    const { page, errors } = await openPage(false);
    const note = page.locator('.dt-panel[data-tab="boards"] .dt-note');
    // A square-edged upright box: nothing to say
    assert.equal(await note.isVisible(), false);
    // Offset the top edge: the joint is narrower than the stock
    await page.locator('.dt-tab', { hasText: 'Edges' }).click();
    await page.locator('.dt-panel[data-tab="edges"] .dt-column').first().locator('button', { hasText: 'Offset' }).click();
    await page.locator('.dt-tab', { hasText: 'Boards' }).click();
    assert.match(await note.textContent(), /The joint is 112\.0 mm along the corner\..*The pin board needs only 112\.0 mm\./);
    // Splay the boards: the box's height is shown with the splay, and
    // typing one sets the stock's width
    await page.locator('.dt-tab', { hasText: 'Joint' }).click();
    const height = page.locator('#dt-field-box-height');
    assert.equal(await height.isVisible(), false);
    await page.locator('#dt-field-box-splay').selectOption('both');
    assert.equal(await height.isVisible(), true);
    await height.fill('100');
    await height.blur();
    const d = await design(page);
    assert.ok(d.boards.width > 100);
    assert.equal(await height.inputValue(), '100');
    assert.deepEqual(errors, []);
    await page.close();
});

test('the 2D view\'s dimensions are in ISO 129\'s style, as the exports and Nodus Draw draw them: the edge measured from circled, an arrowhead at each mark pointing away from it, barred (->|) as there are no extension lines', { skip }, async () => {
    const { page, errors } = await openPage(false);
    const set = page.locator('.dt-svg .dt-dimension-set[data-board="tail"]');
    // Each mark's arrowhead and the far edge's (where the line ends); one
    // circle at the edge measured from; no bars or ticks across the line
    const shape = () => set.evaluate((g) => {
        const line = g.querySelector('.dt-dim-line');
        const circle = g.querySelector('.dt-dim-origin');
        const arrows = [...g.querySelectorAll('.dt-dim-arrow')].map((p) => p.getAttribute('points').split(' ').map((xy) => xy.split(',').map(Number)));
        return {
            lines: g.querySelectorAll('line.dt-dim-line').length,
            bars: [...g.querySelectorAll('line.dt-dim-bar')].map((b) => Number(b.getAttribute('x1'))),
            circles: g.querySelectorAll('circle').length,
            cx: Number(circle.getAttribute('cx')),
            from: Number(line.getAttribute('x1')),
            to: Number(line.getAttribute('x2')),
            // Each arrowhead's tip and which way it points (1: right)
            arrows: arrows.map(([tip, back]) => ({ x: tip[0], way: Math.sign(tip[0] - back[0]) })),
            numbers: g.querySelectorAll('text').length,
        };
    });
    let s = await shape();
    assert.equal(s.lines, 1);
    assert.equal(s.circles, 1);
    assert.ok(Math.abs(s.cx - s.from) < 0.11);
    assert.equal(s.arrows.length, s.numbers + 1);
    // (No extension lines: a bar across each arrowhead's tip, ->|)
    assert.deepEqual(s.bars, s.arrows.map((a) => a.x));
    // Measured from the top (the drawing's left): the arrowheads point right
    assert.ok(s.to > s.from);
    assert.ok(s.arrows.every((a) => (a.way === 1)));
    // From the bottom: the circle at the right, the arrowheads pointing left
    await page.locator('.dt-tab', { hasText: 'Layout' }).click();
    await page.locator('.dt-panel:visible .dt-field', { hasText: 'Measure from' }).locator('button', { hasText: 'Bottom' }).click();
    s = await shape();
    assert.ok(s.to < s.from);
    assert.ok(Math.abs(s.cx - s.from) < 0.11);
    assert.ok(s.arrows.every((a) => (a.way === -1)));
    assert.deepEqual(errors, []);
    await page.close();
});
