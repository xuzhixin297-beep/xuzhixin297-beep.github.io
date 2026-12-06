// Validates docs/supabase-forum.sql against a real Postgres (PGlite),
// including the RLS policies and counter triggers. Run: node tools/verify-forum-sql.mjs
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const sql = readFileSync("docs/supabase-forum.sql", "utf8");

const prelude = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb
);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
`;

await db.exec(prelude);
await db.exec(sql);

const u1 = "11111111-1111-1111-1111-111111111111";
const u2 = "22222222-2222-2222-2222-222222222222";

await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data) values
    ('${u1}', 'ada@example.com', '{"display_name":"Ada Lovelace","avatar_url":"data:image/webp;base64,AAA"}'),
    ('${u2}', 'alan@example.com', '{"display_name":"Alan Turing"}');
`);

const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok, detail });

async function asUser(userId, fn) {
  await db.exec("begin");
  await db.exec(`set local role authenticated`);
  await db.exec(`select set_config('request.jwt.claims', '{"sub":"${userId}"}', true)`);
  try {
    return await fn();
  } finally {
    await db.exec("commit");
  }
}

// 1. create post as u1, author snapshot + counters
const postId = await asUser(u1, async () => {
  const r = await db.query(
    `insert into public.forum_posts (subject, author_id, title, body)
     values ('physics', '${u1}', 'Why is entropy monotonic?', 'Body text') returning id`,
  );
  return r.rows[0].id;
});
const post = (await db.query(`select * from public.forum_posts where id = '${postId}'`)).rows[0];
check("post insert", Boolean(postId));
check("author name snapshot", post.author_name === "Ada Lovelace", post.author_name);
check("author avatar snapshot", String(post.author_avatar).startsWith("data:image"), post.author_avatar);
check("counters start at 0", post.like_count === 0 && post.heart_count === 0 && post.comment_count === 0);

// 2. like from u2 increments, duplicate rejected
await asUser(u2, () =>
  db.query(`insert into public.forum_likes (post_id, user_id) values ('${postId}', '${u2}')`),
);
check("like increments", (await db.query(`select like_count from public.forum_posts where id='${postId}'`)).rows[0].like_count === 1);

let duplicateRejected = false;
try {
  await asUser(u2, () =>
    db.query(`insert into public.forum_likes (post_id, user_id) values ('${postId}', '${u2}')`),
  );
} catch (error) {
  duplicateRejected = /duplicate key|unique/i.test(error.message);
}
check("duplicate like rejected", duplicateRejected);

// 3. comment + reply, counts
const commentId = await asUser(u2, async () => {
  const r = await db.query(
    `insert into public.forum_comments (post_id, author_id, body) values ('${postId}', '${u2}', 'Because microstates.') returning id`,
  );
  return r.rows[0].id;
});
await asUser(u1, () =>
  db.query(`insert into public.forum_comments (post_id, parent_id, author_id, body) values ('${postId}', '${commentId}', '${u1}', 'Nice.')`),
);
check("comment count", (await db.query(`select comment_count from public.forum_posts where id='${postId}'`)).rows[0].comment_count === 2);

// 4. anon can read, cannot write
await db.exec("begin");
await db.exec("set local role anon");
const anonRead = await db.query(`select count(*)::int as n from public.forum_posts`);
await db.exec("commit");
check("anon can read", anonRead.rows[0].n === 1);

let anonBlocked = false;
let anonError = "";
try {
  await db.exec("begin");
  await db.exec("set local role anon");
  await db.query(
    `insert into public.forum_posts (subject, author_id, title, body) values ('physics', '${u2}', 'nope', 'nope')`,
  );
  await db.exec("commit");
} catch (error) {
  anonError = error.message;
  anonBlocked = /row-level security|violates|permission denied/i.test(error.message);
  await db.exec("rollback").catch(() => {});
}
check("anon cannot post", anonBlocked, anonError);

// 5. other user cannot delete someone else's post
await asUser(u2, () => db.query(`delete from public.forum_posts where id = '${postId}'`));
check(
  "non-author delete blocked",
  (await db.query(`select count(*)::int as n from public.forum_posts`)).rows[0].n === 1,
);

// 6. report + duplicate report
await asUser(u2, () =>
  db.query(`insert into public.forum_reports (target_type, target_id, reporter_id, reason) values ('post', '${postId}', '${u2}', 'Spam')`),
);
let dupReport = false;
try {
  await asUser(u2, () =>
    db.query(`insert into public.forum_reports (target_type, target_id, reporter_id, reason) values ('post', '${postId}', '${u2}', 'Spam again')`),
  );
} catch (error) {
  dupReport = /duplicate key|unique/i.test(error.message);
}
check("duplicate report rejected", dupReport);

// 7. author hides post; anon list excludes it
await asUser(u1, () => db.query(`update public.forum_posts set is_hidden = true where id = '${postId}'`));
await db.exec("begin");
await db.exec("set local role anon");
const hiddenVisible = await db.query(`select count(*)::int as n from public.forum_posts`);
await db.exec("commit");
check("hidden post filtered for anon", hiddenVisible.rows[0].n === 0);

// 8. deleting a comment keeps counts consistent
await asUser(u2, () => db.query(`delete from public.forum_comments where id = '${commentId}'`));
check(
  "cascade count after parent delete",
  (await db.query(`select comment_count from public.forum_posts where id='${postId}'`)).rows[0].comment_count === 0,
);

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `  (${r.detail})` : ""}`);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
await db.close();
process.exit(failed.length ? 1 : 0);
