import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { JSDOM } from 'jsdom';

// Run the actual roster and renderer offline; only the Supabase boundary is fake.
const clientUrl = new URL('../src/lib/supabase.js', import.meta.url).href;
registerHooks({
    load(url, context, next) {
        if (url !== clientUrl) return next(url, context);
        return { shortCircuit: true, format: 'module', source: 'export const supabase = globalThis.fakeClient;' };
    },
});
const rows = [
    { id: 1, requester_id: 'me', addressee_id: 'alice', status: 'accepted' },
    { id: 2, requester_id: 'bob', addressee_id: 'me', status: 'pending' },
    { id: 3, requester_id: 'me', addressee_id: 'carol', status: 'pending' },
];
const directory = [
    { id: 'alice', display_name: 'Member', avatar_url: null },
    { id: 'bob', display_name: 'Bob', avatar_url: '/bob.png' },
];
let rpcError = null;
globalThis.fakeClient = {
    auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) },
    from(table) {
        if (table === 'friendships') return { select: () => ({ order: () => ({ data: rows }) }) };
        assert.equal(table, 'public_profiles');
        return { select: () => ({
            in: () => ({ data: directory }),
            ilike: () => ({ order: () => ({ limit: () => ({ data: directory.slice(0, 1) }) }) }),
        }) };
    },
    async rpc(name, { targets }) {
        assert.equal(name, 'profile_cards');
        return { error: rpcError, data: [
            { id: 'carol', card: { display_name: 'Carol', avatar_url: '/carol.png' } },
            { id: 'bob', card: { bio: null } },
            { id: 'alice', card: { display_name: '小艾', avatar_url: '/alice.png', bio: 'hello' } },
        ].filter(row => targets.includes(row.id)) };
    },
};
const dom = new JSDOM(['list', 'incoming', 'outgoing'].map(section =>
    `<section id="friends-${section}-card"><ul id="friends-${section}"></ul></section>`
).join('') + '<div id="friends-empty"></div>', { url: 'https://example.org/zh-cn/account/friends/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
await import('../src/scripts/account-friends.js');
await new Promise(resolve => setImmediate(resolve));
for (const [section, name, avatar, id] of [
    ['list', '小艾', '/alice.png', 'alice'],
    ['incoming', 'Bob', '/bob.png', 'bob'],
    ['outgoing', 'Carol', '/carol.png', 'carol'],
]) {
    const identity = document.querySelector(`#friends-${section} .account-person-identity`);
    assert.equal(identity.querySelector('.account-person-name').textContent, name);
    assert.equal(identity.querySelector('img').getAttribute('src'), avatar);
    assert.equal(new URL(identity.href).searchParams.get('id'), id);
    assert.equal(new URL(identity.href).searchParams.get('from'), 'friends');
    assert.equal(identity.querySelector('small').textContent, `ID: ${id}`);
}
assert.equal(document.querySelector('#friends-list .account-person-bio').textContent, 'hello');
rpcError = new Error('cards unavailable');
const { loadFriendships } = await import('../src/lib/community.js');
const { incoming, outgoing } = await loadFriendships();
assert.equal(incoming[0].display_name, 'Bob');
assert.equal(incoming[0].avatar_url, '/bob.png');
assert.equal(outgoing[0].display_name, '');
assert.equal(outgoing[0].avatar_url, null);
dom.window.close();
console.log('Friend display verified: roster, requests, profile fallback and peer IDs.');
