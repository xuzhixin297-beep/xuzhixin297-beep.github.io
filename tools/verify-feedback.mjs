// node tools/verify-feedback.mjs — isolated Postgres, no Supabase credentials.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const sql = (name) => readFileSync(new URL(`../docs/supabase-${name}.sql`, import.meta.url), "utf8");
const owner = randomUUID(), member = randomUUID(), admin = randomUUID();
const page = `/zh/文章/%E6%B5%8B%20test/?id=${randomUUID()}`;
const submit = (path = page, category = "typo", details = "", quote = "", start = null) =>
    db.query(`insert into public.page_feedback (page_path, category, details, quote, quote_start)
              values ($1, $2, $3, $4, $5)`, [path, category, details, quote, start]);
const read = async () => (await db.query("select * from public.page_feedback")).rows;
const rpc = async () => (await db.query("select public.is_feedback_owner() as allowed")).rows[0].allowed;
const denied = (promise) => assert.rejects(promise, { code: "42501" });

async function login(id) {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id ?? ""]);
    await db.exec(id ? "set role authenticated" : "set role anon");
}

async function privateToOwner(id) {
    await login(id);
    assert.equal(await rpc(), false);
    assert.deepEqual(await read(), []);
}

try {
    await db.exec(`
        create role anon;
        create role authenticated;
        create schema auth;
        create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
        create function auth.uid() returns uuid language sql stable as $$
            select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
        $$;
        grant usage on schema auth to authenticated;
        alter default privileges in schema public grant all on tables to anon, authenticated;
    `);
    await db.exec(sql("setup"));
    await db.exec(sql("roles"));
    await db.exec(sql("feedback"));
    await db.query(`insert into auth.users values ($1, 'xuzhixin297@gmail.com', null),
        ($2, 'member@example.org', now()), ($3, 'admin@example.org', now())`, [owner, member, admin]);
    await db.query("update public.profiles set role = 'admin' where id = $1", [admin]);

    await login(member);
    await submit(page, "translation", "字".repeat(2000), "文".repeat(500), 0);
    await db.query("insert into public.page_feedback (page_path, category) values ('/', 'typo')");
    await submit("/en/about/", "display");
    await submit("/ja/", "link");
    await submit("/", "other", "说明");
    await denied(db.query("insert into public.page_feedback (page_path, category) values ('/', 'link') returning *"));
    for (const col of ["id", "created_at", "reporter_id"]) {
        await denied(db.query(`insert into public.page_feedback (page_path, category, ${col}) values ('/', 'link', $1)`,
            [col === "created_at" ? new Date().toISOString() : owner]));
    }
    for (const path of ["", "relative", "https://example.org", "//example.org", "/\\evil", "/a\\b", "/a#hash",
        "/\n", "/a\tb", "/%2Fevil", "/%5Cevil", "/%0a", "/%xx", "/?other=x", "/?id=123", `${page}&x=1`, `${page}#x`]) {
        await assert.rejects(submit(path), { code: "23514" }, JSON.stringify(path));
    }
    for (const args of [["unknown"], ["other"], ["other", " \n\t　\u00a0"], ["typo", "x".repeat(2001)],
        ["display", "", "x".repeat(501)], ["link", "", "", -1]]) {
        await assert.rejects(submit("/", ...args), { code: "23514" });
    }
    await privateToOwner(member);
    await db.exec("reset role");
    await db.exec(sql("feedback")); // Replay with existing data and grants.
    await login(null);
    await denied(submit());
    await denied(read());
    await denied(rpc());
    await privateToOwner(member);
    await privateToOwner(admin);
    await privateToOwner(owner); // Correct email and role, unconfirmed.
    await db.exec("reset role");
    await db.query("update auth.users set email_confirmed_at = now(), email = 'changed@example.org' where id = $1", [owner]);
    await privateToOwner(owner); // Stale profile email must not authorize.
    await db.exec("reset role");
    await db.query("update auth.users set email = 'xuzhixin297@gmail.com' where id = $1", [owner]);
    await db.query("update public.profiles set role = 'admin' where id = $1", [owner]);
    await privateToOwner(owner);
    await db.exec("reset role");
    await db.query("update public.profiles set role = 'owner' where id = $1", [owner]);
    await login(owner);
    assert.equal(await rpc(), true);
    const rows = await read();
    assert.equal(rows.length, 5);
    assert.equal(new Set(rows.map((r) => r.id)).size, 5);
    assert.ok(rows.every((r) => r.reporter_id === member && r.created_at && r.id));
    const typo = rows.find((r) => r.category === "typo");
    assert.deepEqual([typo.details, typo.quote, typo.quote_start], ["", "", null]);
    assert.equal(rows.find((r) => r.page_path === page).quote_start, 0);
    await denied(db.query("update public.page_feedback set details = 'changed'"));
    await denied(db.query("delete from public.page_feedback"));
    const call = async (expr) => (await db.query(`select public.feedback_${expr} as result`)).rows[0].result;
    const badges = () => call('badges()');
    const review = resolve => call(`review('${typo.id}', ${resolve})`);
    const ack = () => call(`ack('${typo.id}')`);
    const notices = async () => (await db.query('select * from public.feedback_notices()')).rows;
    assert.deepEqual(await badges(), {unseen:5, unread:0});
    assert.equal(await review(false), true);
    assert.equal((await badges()).unseen, 4);
    await login(member);
    assert.deepEqual(await notices(), []);
    assert.equal(await ack(), false);
    assert.equal(await review(true), false);
    await login(owner);
    await review(true);
    await login(member);
    const first = await notices();
    assert.equal(first.length, 1);
    assert.deepEqual(Object.keys(first[0]), ['id','page_path','created_at','resolved_at','notice_read_at']);
    await login(owner);
    await review(true);
    await review(false);
    assert.equal((await read()).filter(r => !r.resolved_at).length, 4);
    await login(admin);
    assert.deepEqual(await notices(), []);
    assert.equal(await ack(), false);
    assert.equal(await review(true), false);
    await login(member);
    assert.deepEqual(await notices(), first);
    assert.deepEqual(await badges(), {unseen:0, unread:1});
    assert.equal(await ack(), true);
    assert.equal((await badges()).unread, 0);
    await login(null);
    await denied(notices());
    await denied(badges());
    await denied(review(true));
    await denied(ack());
    console.log('Feedback OK: replay, privacy, per-report views, idempotent resolution and private notices');
} finally {
    await db.close();
}
