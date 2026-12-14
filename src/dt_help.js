// dt_help.js
//
// On-page help (docs/design.md, "Help"): a panel over the drawing, opened by
// the toolbar's ? button (or the ? key), with a few topics; and, on the
// first visit, a welcome card with the four steps of making a design,
// which leads to the panel.  All the text comes from the string tables.

import { element } from './dt_dom.js';
import { t } from './dt_i18n.js';
import { loadSetting, saveSetting } from './dt_storage.js';

// The topics: each a title and blocks of text, in order.  ['h', key] is a
// heading, ['p', key] a paragraph, ['keys', [[key, action], ...]] a table
// of keys and what they do.  (Literal keys, so that the strings test can
// find them.)
const TOPICS = [
    {
        name: 'start',
        titleKey: 'help.start',
        blocks: [
            ['p', 'help.start.p1'],
            ['h', 'help.start.h1'],
            ['p', 'help.start.p2'],
            ['h', 'help.start.h2'],
            ['p', 'help.start.p3'],
            ['h', 'help.start.h3'],
            ['p', 'help.start.p4'],
            ['h', 'help.start.h4'],
            ['p', 'help.start.p5'],
            ['h', 'help.start.h5'],
            ['p', 'help.start.p6'],
        ],
    },
    {
        name: 'layout',
        titleKey: 'help.layout',
        blocks: [
            ['p', 'help.layout.p1'],
            ['p', 'help.layout.p2'],
            ['p', 'help.layout.p3'],
            ['p', 'help.layout.p4'],
            ['p', 'help.layout.p5'],
        ],
    },
    {
        name: 'joints',
        titleKey: 'help.joints',
        blocks: [
            ['p', 'help.joints.p1'],
            ['p', 'help.joints.p2'],
            ['p', 'help.joints.p3'],
            ['p', 'help.joints.p4'],
            ['p', 'help.joints.p5'],
        ],
    },
    {
        name: 'view3d',
        titleKey: 'help.view3d',
        blocks: [
            ['p', 'help.view3d.p1'],
            ['p', 'help.view3d.p2'],
            ['p', 'help.view3d.p3'],
        ],
    },
    {
        name: 'exports',
        titleKey: 'help.exports',
        blocks: [
            ['p', 'help.exports.p1'],
            ['p', 'help.exports.p2'],
            ['p', 'help.exports.p3'],
            ['p', 'help.exports.p4'],
        ],
    },
    {
        name: 'keys',
        titleKey: 'help.keys',
        blocks: [
            ['keys', [
                ['help.keys.undo', 'help.keys.undoAction'],
                ['help.keys.redo', 'help.keys.redoAction'],
                ['help.keys.save', 'help.keys.saveAction'],
                ['help.keys.open', 'help.keys.openAction'],
                ['help.keys.export', 'help.keys.exportAction'],
                ['help.keys.help', 'help.keys.helpAction'],
                ['help.keys.escape', 'help.keys.escapeAction'],
                ['help.keys.select', 'help.keys.selectAction'],
                ['help.keys.tails', 'help.keys.tailsAction'],
                ['help.keys.arrows', 'help.keys.arrowsAction'],
                ['help.keys.zoom', 'help.keys.zoomAction'],
                ['help.keys.fit', 'help.keys.fitAction'],
            ]],
            ['p', 'help.keys.p1'],
        ],
    },
];

export class Help {
    // parent: the drawing area, which the panel and card go over;
    // onChange(): called when the panel is opened or closed (to show the
    // toolbar button's state)
    constructor(parent, onChange) {
        this.onChange = onChange;
        this.topic = TOPICS[0].name;

        // ---- The panel ----
        this.panel = element('div', 'dt-help', parent);
        this.panel.setAttribute('role', 'dialog');
        this.panel.setAttribute('aria-label', t('help.title'));
        this.panel.hidden = true;
        const head = element('div', 'dt-help-head', this.panel);
        element('span', 'dt-help-title', head).textContent = t('help.title');
        const close = element('button', 'dt-help-close', head);
        close.type = 'button';
        close.textContent = '×';
        close.title = t('help.close');
        close.setAttribute('aria-label', t('help.close'));
        close.addEventListener('click', () => this.close());
        // The topics, as a row of buttons
        const tabs = element('div', 'dt-help-topics', this.panel);
        tabs.setAttribute('role', 'tablist');
        this.topicButtons = new Map();
        for (const topic of TOPICS) {
            const b = element('button', 'dt-help-topic', tabs);
            b.type = 'button';
            b.textContent = t(topic.titleKey);
            b.setAttribute('role', 'tab');
            b.dataset.topic = topic.name;
            b.addEventListener('click', () => this.show(topic.name));
            this.topicButtons.set(topic.name, b);
        }
        this.body = element('div', 'dt-help-body', this.panel);
        this.body.setAttribute('role', 'tabpanel');
        this.body.tabIndex = 0;
        // Esc closes the panel (the application's own Esc only sees keys
        // sent to it, not to the panel's buttons)
        this.panel.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.close();
                e.preventDefault();
                e.stopPropagation();
            }
        });

        // ---- The welcome card, until it has been dismissed once ----
        this.card = null;
        if (loadSetting('welcomed') === null) {
            this.buildCard(parent);
        }
    }

    get isOpen() {
        return !this.panel.hidden;
    }

    open(topic = null) {
        this.dismissCard();
        this.show((topic !== null) ? topic : this.topic);
        this.panel.hidden = false;
        this.onChange();
    }

    close() {
        if (this.isOpen) {
            this.panel.hidden = true;
            this.onChange();
        }
    }

    toggle() {
        if (this.isOpen) {
            this.close();
        }
        else {
            this.open();
        }
    }

    // Shows a topic in the panel
    show(name) {
        const topic = TOPICS.find((x) => (x.name === name)) || TOPICS[0];
        this.topic = topic.name;
        for (const [n, b] of this.topicButtons) {
            const on = (n === topic.name);
            b.classList.toggle('dt-on', on);
            b.setAttribute('aria-selected', String(on));
        }
        this.body.innerHTML = '';
        for (const [kind, content] of topic.blocks) {
            if (kind === 'h') {
                element('h4', '', this.body).textContent = t(content);
            }
            else if (kind === 'p') {
                element('p', '', this.body).textContent = t(content);
            }
            else {
                const table = element('table', 'dt-help-keys', this.body);
                for (const [keyKey, actionKey] of content) {
                    const row = element('tr', '', table);
                    element('th', '', row).textContent = t(keyKey);
                    element('td', '', row).textContent = t(actionKey);
                }
            }
        }
        this.body.scrollTop = 0;
    }

    // The welcome card: the four steps, with buttons to read the help or
    // to start
    buildCard(parent) {
        this.card = element('div', 'dt-welcome', parent);
        this.card.setAttribute('role', 'dialog');
        this.card.setAttribute('aria-label', t('welcome.title'));
        element('div', 'dt-welcome-title', this.card).textContent = t('welcome.title');
        const steps = element('ol', '', this.card);
        for (const key of ['welcome.step1', 'welcome.step2', 'welcome.step3', 'welcome.step4']) {
            element('li', '', steps).textContent = t(key);
        }
        const row = element('div', 'dt-welcome-buttons', this.card);
        const help = element('button', 'dt-text-btn', row);
        help.type = 'button';
        help.textContent = t('welcome.help');
        help.addEventListener('click', () => this.open('start'));
        const start = element('button', 'dt-text-btn dt-primary', row);
        start.type = 'button';
        start.textContent = t('welcome.start');
        start.addEventListener('click', () => this.dismissCard());
    }

    // Removes the welcome card, for good
    dismissCard() {
        if (this.card !== null) {
            this.card.remove();
            this.card = null;
            saveSetting('welcomed', '1');
        }
    }
}

export const HELP_CSS = `
.dt-help {
    position: absolute; top: 8px; right: 8px; bottom: 8px; width: 380px; max-width: calc(100% - 16px);
    display: flex; flex-direction: column; background: #fff; border: 1px solid var(--dt-border); border-radius: 8px;
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.18); z-index: 20; pointer-events: auto;
}
.dt-help[hidden] { display: none; }
.dt-help-head { display: flex; align-items: center; justify-content: space-between; padding: 8px 10px 8px 14px; border-bottom: 1px solid #dde2e8; }
.dt-help-title { font-weight: 600; }
.dt-root button.dt-help-close { all: unset; width: 28px; height: 28px; text-align: center; line-height: 28px; font-size: 20px; border-radius: 5px; cursor: pointer; --dt-fg: var(--dt-muted); }
.dt-root button.dt-help-close:hover { background: #eef1f5; }
.dt-root button.dt-help-close:focus-visible { outline: 2px solid var(--dt-accent); }
.dt-help-topics { display: flex; flex-wrap: wrap; gap: 4px; padding: 6px 10px; border-bottom: 1px solid #eef0f3; }
.dt-root button.dt-help-topic { all: unset; padding: 3px 10px; border-radius: 12px; --dt-fg: var(--dt-muted); cursor: pointer; font-size: 13px; }
.dt-root button.dt-help-topic:hover { background: #eef1f5; }
.dt-root button.dt-help-topic.dt-on { background: var(--dt-accent); --dt-fg: #fff; }
.dt-root button.dt-help-topic:focus-visible { outline: 2px solid var(--dt-accent); outline-offset: 1px; }
.dt-help-body { padding: 6px 16px 12px; overflow: auto; line-height: 1.45; }
.dt-help-body:focus-visible { outline: 2px solid var(--dt-accent); outline-offset: -2px; }
.dt-help-body h4 { margin: 12px 0 2px; font-size: 1em; }
.dt-help-body p { margin: 4px 0 8px; }
.dt-help-keys { border-collapse: collapse; margin: 6px 0 8px; font-size: 13px; }
.dt-help-keys th { text-align: left; white-space: nowrap; padding: 3px 12px 3px 0; vertical-align: top; font-weight: 600; }
.dt-help-keys td { padding: 3px 0; }
.dt-welcome {
    position: absolute; left: 50%; top: 40px; transform: translateX(-50%); width: 500px; max-width: calc(100% - 24px);
    box-sizing: border-box; background: #fff; border: 1px solid var(--dt-border); border-radius: 10px;
    box-shadow: 0 8px 30px rgba(0, 0, 0, 0.2); padding: 14px 18px; z-index: 20; pointer-events: auto; line-height: 1.5;
}
.dt-welcome-title { font-weight: 600; font-size: 1.1em; }
.dt-welcome ol { margin: 6px 0 10px 0; padding-left: 20px; }
.dt-welcome-buttons { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
.dt-root button.dt-text-btn.dt-primary { background: var(--dt-accent); --dt-fg: #fff; }
.dt-root button.dt-text-btn.dt-primary:hover { background: #2a62b8; }
`;
