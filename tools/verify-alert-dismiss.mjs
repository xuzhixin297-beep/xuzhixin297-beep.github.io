import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const source = readFileSync(new URL('../src/scripts/feedback-alerts.js', import.meta.url), 'utf8')
    .replace("import { supabase } from '../lib/supabase.js';", '')
    .replace('export function watchFeedback', 'function watchFeedback');
const storage = new Map();
const timestamp = '2026-01-01T00:00:00Z';
const rows = ['one','two','three'].map(id => ({ id, page_path:`/${id}/`, created_at:timestamp,
    resolved_at:timestamp, notice_read_at:id === 'two' ? timestamp : null }));
const acknowledgements = [];
let fail = true;
const flush = () => new Promise(resolve => setImmediate(resolve));

function open(path) {
    const { window } = new JSDOM('<section id="feedback-notices"><h2></h2><div role="status"></div><div data-notices></div></section>',
        { url:`https://example.test${path}`, pretendToBeVisual:true, runScripts:'outside-only' });
    let auth, count;
    window.setInterval = () => {};
    const watch = window.Function('supabase', 'localStorage', 'setTimeout', `${source}\nreturn watchFeedback;`)({
        auth:{ onAuthStateChange(fn) { auth = fn; } },
        async rpc(name, args) {
            if (name === 'feedback_badges') return {data:{unseen:0, unread:rows.filter(row => !row.notice_read_at).length}};
            if (name === 'feedback_notices') return {data:structuredClone(rows)};
            acknowledgements.push([name, args.p_id]);
            if (fail) return {data:false};
            rows.find(row => row.id === args.p_id).notice_read_at = timestamp;
            return {data:true};
        },
    }, {getItem:key => storage.get(key), setItem:(key,value) => storage.set(key,value)}, queueMicrotask);
    watch(n => { count = n; });
    const panel = window.document.querySelector('section');
    return { panel, count:() => count, login(id) { auth('SIGNED_IN',{user:{id}}); return flush(); },
        links:() => [...panel.querySelectorAll('a')].map(a => a.textContent),
        close:() => window.close(), dismiss:() => panel.querySelector('button[aria-label]') };
}

let page = open('/zh-cn/account/messages/');
await page.login('A');
assert.equal(page.count(), 2);
assert.match(page.dismiss().title, /隐藏/);
page.dismiss().click();
await flush();
assert.equal(storage.size, 0);
assert.equal(page.count(), 2);
assert.match(page.dismiss().textContent, /重试/);
fail = false;
page.dismiss().click();
await flush();
assert.equal(page.count(), 1);
assert.deepEqual(page.links(), ['/two/', '/three/']);
page.dismiss().click();
assert.deepEqual(page.links(), ['/three/']);
page.panel.querySelector('button').click(); // Mark as read keeps the notice visible.
await flush();
assert.equal(page.count(), 0);
assert.deepEqual(page.links(), ['/three/']);
page.close();

page = open('/account/messages/');
await page.login('A');
assert.deepEqual(page.links(), ['/three/']);
assert.match(page.dismiss().getAttribute('aria-label'), /Dismiss/);
page.dismiss().click();
assert.equal(page.panel.hidden, true);
await page.login('B');
assert.deepEqual(page.links(), ['/one/', '/two/', '/three/']);
await page.login('A');
assert.equal(page.panel.hidden, true);
assert.deepEqual(page.links(), []);
assert.deepEqual(acknowledgements, ['one','one','three'].map(id => ['feedback_ack',id]));
page.close();
console.log('PASS: bilingual dismiss, retry, unread badges, read-only action, reload, account isolation, empty panel');
