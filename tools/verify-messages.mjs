// node tools/verify-messages.mjs — isolated, in-memory database only.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const migration = name => readFileSync(new URL(`../docs/supabase-${name}.sql`, import.meta.url), 'utf8');
const [a, b, admin, phone] = Array.from({ length: 4 }, () => randomUUID());
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
const login = async (user, device = user) => {
    await db.exec(`reset role; set role ${user ? 'authenticated' : 'anon'}`);
    await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: user, session_id: device })]);
};
const send = async (peer, body, request = randomUUID()) =>
    (await rows('select * from dm_send($1,$2,$3)', [peer, body, request]))[0];
const read = async (peer, id) => (await rows('select dm_read($1,$2) as cursor', [peer, id]))[0].cursor;
const inbox = async () => (await rows('select * from dm_inbox()'))[0];
const presence = async (visible = null) => (await rows('select dm_presence($1) as visible', [visible]))[0].visible;
const online = () => rows('select * from dm_online()');
const denied = promise => assert.rejects(promise, { code: '42501' });
const requestFriend = async (from, to) => {
    await login(from);
    await rows(`insert into friendships(requester_id,addressee_id,request_message) values ($1,$2,'hello')`, [from, to]);
};
const accept = async (from, to) => {
    await login(to);
    return (await rows(`update friendships set status='accepted' where requester_id=$1 and addressee_id=$2 returning id`, [from, to]))[0].id;
};

try {
    await db.exec(`
        create role anon nologin;
        create role authenticated nologin;
        create schema auth;
        create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, created_at timestamptz default now());
        create function auth.uid() returns uuid language sql stable as $$
            select (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')::uuid
        $$;
        grant usage on schema auth, public to anon, authenticated;
        create table profiles(id uuid primary key references auth.users);
        grant select on profiles to authenticated;
        create publication supabase_realtime;
        alter default privileges in schema public grant all on tables to anon, authenticated;
        alter default privileges in schema public grant all on sequences to anon, authenticated;
    `);
    await db.exec(migration('community'));
    await db.exec(migration('messages'));
    await db.exec(`insert into auth.users(id) values ('${a}'),('${b}'),('${admin}');
        insert into profiles(id,role) values ('${admin}','owner')`);
    assert.deepEqual(await rows(`select tablename from pg_publication_tables where pubname='supabase_realtime' order by 1`),
        [{ tablename: 'dm_messages' }, { tablename: 'dm_reads' }]);
    await login();
    for (const sql of ['select * from dm_messages', 'select * from dm_reads', 'select dm_inbox()',
        'select dm_online()', 'select dm_presence()', 'select dm_read(null,null)', 'select dm_send(null,null,null)']) {
        await denied(rows(sql));
    }
    await login(a);
    assert.equal(await presence(), false);
    await denied(send(b, 'unrelated'));
    await denied(send(a, 'self'));
    await requestFriend(a, b);
    await denied(send(b, 'pending'));
    const first = await accept(a, b);
    assert.equal(await inbox(), undefined);
    for (const text of ['', ' \t\r\n\u00a0\u3000\ufeff', '😀'.repeat(2001)]) {
        await assert.rejects(send(a, text), { code: '23514' });
    }
    const request = randomUUID();
    const body = '😀'.repeat(2000);
    const msg = await send(a, body, request);
    assert.equal(msg.sender_id, b);
    assert.equal(msg.friendship_id, first);
    assert.deepEqual(await send(a, body, request), msg);
    await assert.rejects(send(a, 'changed', request), { code: '22023' });
    const next = await send(a, '你好 $x$');
    assert.equal((await inbox()).unread, 0);
    await login(a);
    assert.deepEqual(await inbox(), { peer_id: b, last_body: next.body, last_at: next.created_at,
        unread: 2, read_id: 0, seen_id: 0, friendship_id: first });
    assert.equal(await read(b, msg.id), msg.id);
    assert.equal((await inbox()).unread, 1);
    await login(a, phone);
    assert.equal(await read(b, next.id), next.id);
    assert.equal(await read(b, msg.id), next.id);
    assert.equal((await inbox()).unread, 0);
    await assert.rejects(read(b, next.id + 1000), { code: '22023' });
    await assert.rejects(read(admin, msg.id), { code: '22023' });
    const reply = await send(b, 'reply', request);
    assert.ok(reply.id > next.id);
    for (const sql of ['insert into dm_messages default values', 'update dm_messages set body=null',
        'delete from dm_messages', 'insert into dm_reads default values', 'update dm_reads set read_id=0',
        'delete from dm_reads', 'select * from dm_visibility', 'select * from dm_leases',
        `select nextval('dm_messages_id_seq')`]) await denied(rows(sql));
    await login(admin);
    assert.deepEqual(await rows('select * from dm_messages'), []);
    assert.deepEqual(await rows('select * from dm_reads'), []);
    assert.equal(await inbox(), undefined);
    await denied(send(a, 'outsider'));
    await assert.rejects(read(b, msg.id), { code: '22023' });
    console.log('ok  grants, RLS, retries, Unicode, bidirectional history, monotone cursors');

    await login(b);
    assert.equal((await inbox()).seen_id, next.id);
    assert.deepEqual(await rows('select * from dm_reads'), []);
    assert.equal(await presence(true), true);
    await login(b, phone);
    assert.equal(await presence(), true);
    await login(admin);
    assert.deepEqual(await online(), []);
    await login(a);
    assert.deepEqual(await online(), [{ peer_id: b }]);
    await db.exec('reset role');
    assert.equal((await rows('select * from dm_leases')).length, 2);
    await db.exec(`update dm_leases set heartbeat = now() - interval '151 seconds'`);
    await login(a);
    assert.deepEqual(await online(), []);
    await login(b);
    assert.equal(await presence(), true);
    assert.equal(await presence(false), false);
    await login(b, phone);
    assert.equal(await presence(), false);
    await login(a);
    assert.deepEqual(await online(), []);
    await login(b);
    assert.equal(await presence(true), true);
    await rows('delete from friendships where id=$1', [first]);
    assert.equal(await read(a, reply.id), reply.id);
    assert.equal((await inbox()).seen_id, 0);
    await denied(send(a, 'removed'));
    await login(a);
    assert.deepEqual(await online(), []);
    assert.equal((await inbox()).friendship_id, null);
    assert.equal((await inbox()).seen_id, 0);
    assert.equal((await rows('select * from dm_messages')).length, 3);
    await requestFriend(b, a);
    await denied(send(a, 'pending again'));
    const second = await accept(b, a);
    assert.notEqual(second, first);
    assert.deepEqual(await online(), []);
    assert.equal((await inbox()).seen_id, 0);
    await login(b);
    assert.equal((await inbox()).seen_id, 0);
    assert.equal(await read(a, reply.id), reply.id);
    assert.equal(await presence(), true);
    await login(a);
    assert.deepEqual(await online(), [{ peer_id: b }]);
    assert.equal((await inbox()).seen_id, 0);
    const fresh = await send(b, 'new friendship');
    assert.equal(fresh.friendship_id, second);
    await login(b);
    assert.equal((await inbox()).unread, 1);
    await read(a, fresh.id);
    await db.exec('reset role');
    await db.exec(migration('messages'));
    await login(a);
    assert.equal((await inbox()).seen_id, fresh.id);
    assert.equal((await rows('select * from dm_messages')).length, 4);
    await denied(rows('delete from dm_messages'));
    await requestFriend(a, admin);
    await accept(a, admin);
    await login(a);
    await assert.rejects(send(admin, 'reply', request), { code: '22023' });
    console.log('ok  per-session leases, invisibility, removal, reverse re-add, receipt isolation, replay');
} finally {
    await db.close();
}
