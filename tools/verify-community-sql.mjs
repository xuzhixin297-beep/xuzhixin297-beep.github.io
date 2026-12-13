// Validates docs/supabase-community.sql against a real Postgres (PGlite):
// constraints, the pair uniqueness rule, moderator helpers and every policy.
// Run: node tools/verify-community-sql.mjs
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const sql = readFileSync("docs/supabase-community.sql", "utf8");

const prelude = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
grant usage on schema auth to anon, authenticated;

-- Deliberately sparse: a real project may only keep the columns it used, so
-- the community SQL has to add the rest itself.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade
);
alter table public.profiles enable row level security;
create policy "profiles_select_own" on public.profiles for select using (auth.uid() = id);
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
`;

await db.exec(prelude);
// Create a pre-migration table and pending row, then apply and reapply the migration.
await db.exec(sql.match(/create table if not exists public\.friendships\s*\([\s\S]*?\);/i)[0]);
await db.exec(`
  insert into auth.users (id) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
  insert into public.friendships (requester_id, addressee_id)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
`);
await db.exec(sql);
await db.exec(sql);
await db.exec(`
grant select, insert, update, delete on public.friendships to authenticated;
grant select, insert, update, delete on public.journal_submissions to authenticated;
grant execute on function public.is_moderator() to authenticated;
grant execute on function public.journal_submissions_touch() to authenticated;
`);

const owner = "11111111-1111-1111-1111-111111111111";
const member = "22222222-2222-2222-2222-222222222222";
const outsider = "33333333-3333-3333-3333-333333333333";

await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data) values
    ('${owner}', 'owner@example.com', '{"display_name":"The Editor","avatar_url":"data:image/webp;base64,AAA"}'),
    ('${member}', 'member@example.com', '{}'),
    ('${outsider}', 'outsider@example.com', '{}');
  insert into public.profiles (id, role, display_name) values
    ('${owner}', 'owner', null),
    ('${member}', 'member', 'Ada'),
    ('${outsider}', 'member', null);
`);

const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok, detail });

async function asRole(role, userId, fn) {
  await db.exec("begin");
  await db.exec(`set local role ${role}`);
  if (userId) await db.exec(`select set_config('request.jwt.claims', '{"sub":"${userId}"}', true)`);
  try {
    return await fn();
  } finally {
    await db.exec("commit");
  }
}

async function expectFailure(fn) {
  try {
    await fn();
    return false;
  } catch {
    return true;
  }
}

// 1. Public profile projection ------------------------------------------------
const projected = await asRole("authenticated", member, () =>
  db.query(`select display_name, avatar_url from public.public_profiles where id = '${owner}'`),
);
check(
  "public_profiles falls back to auth metadata",
  projected.rows[0]?.display_name === "The Editor" &&
    String(projected.rows[0]?.avatar_url).startsWith("data:image/webp"),
  JSON.stringify(projected.rows[0] ?? null),
);

const anonProfileDenied = await expectFailure(() =>
  asRole("anon", null, () => db.query(`select * from public.public_profiles limit 1`)),
);
check("anon cannot read public_profiles", anonProfileDenied);

// 2. Friendships --------------------------------------------------------------
const legacy = await asRole("authenticated", "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", () =>
  db.query(`update public.friendships set status = 'declined' returning status, request_message`),
);
check("legacy requests remain actionable without a message", legacy.rows[0]?.status === "declined" && legacy.rows[0].request_message === null);

for (const [name, message] of [["null", null], ["empty", ""], ["whitespace", " \t\n\u00a0\u3000\ufeff"], ["101 code points", "😀".repeat(101)]]) {
  check(`reject ${name} request message`, await expectFailure(() =>
    asRole("authenticated", owner, () => db.query(
      `insert into public.friendships (requester_id, addressee_id, request_message) values ('${owner}', '${member}', $1)`, [message],
    )),
  ));
}
const message = "😀".repeat(100);
const created = await asRole("authenticated", owner, () => db.query(
  `insert into public.friendships (id, requester_id, addressee_id, request_message, created_at, responded_at)
   values ('${owner}', '${owner}', '${member}', $1, '2000-01-01', now())
   returning id, request_message, created_at = now() as fresh, responded_at`, ["\t" + message + "\u3000"],
));
check("trim and retain 100 Unicode code points", created.rows[0].request_message === message);
check("server sets id and timestamps", created.rows[0].id !== owner && created.rows[0].fresh && created.rows[0].responded_at === null);

const respond = (user, assignment) => asRole("authenticated", user, () => db.query(
  `update public.friendships set ${assignment} where id = '${created.rows[0].id}'`,
));
for (const user of [owner, outsider]) {
  check(`${user === owner ? 'sender' : 'outsider'} cannot accept`, (await respond(user, "status = 'accepted'")).affectedRows === 0);
}
for (const assignment of [`id = '${member}'`, `requester_id = '${outsider}'`, `addressee_id = '${outsider}'`, "request_message = 'rewrite'", "request_message = null", "created_at = '2000-01-01'"]) {
  check(`recipient cannot alter ${assignment.split(' ')[0]}`, await expectFailure(() => respond(member, `status = 'accepted', ${assignment}`)));
}
check("recipient must accept or decline", await expectFailure(() => respond(member, "status = 'pending'")));

const reverseDuplicate = await expectFailure(() =>
  asRole("authenticated", member, () =>
    db.query(`insert into public.friendships (requester_id, addressee_id, request_message) values ('${member}', '${owner}', 'a')`),
  ),
);
check("one relationship per pair, either direction", reverseDuplicate);

const selfRequest = await expectFailure(() =>
  asRole("authenticated", outsider, () =>
    db.query(`insert into public.friendships (requester_id, addressee_id, request_message) values ('${outsider}', '${outsider}', 'a')`),
  ),
);
check("cannot befriend yourself", selfRequest);

const forgedRequest = await expectFailure(() =>
  asRole("authenticated", outsider, () =>
    db.query(`insert into public.friendships (requester_id, addressee_id, request_message) values ('${owner}', '${outsider}', 'a')`),
  ),
);
check("cannot send a request on someone else's behalf", forgedRequest);

const outsiderSees = await asRole("authenticated", outsider, () =>
  db.query(`select count(*)::int as n from public.friendships`),
);
check("unrelated reader sees no friendships", outsiderSees.rows[0].n === 0);

const accepted = await asRole("authenticated", member, () =>
  db.query(
    `update public.friendships set status = 'accepted', responded_at = '2000-01-01'
     where addressee_id = '${member}' returning status, responded_at = now() as stamped, request_message`,
  ),
);
check("addressee can accept", accepted.rows[0]?.status === "accepted");
check("acceptance timestamp set by server and message preserved", accepted.rows[0]?.stamped && accepted.rows[0].request_message === message);
check("decision is final", (await respond(member, "status = 'declined'")).affectedRows === 0);

// 3. Journal submissions ------------------------------------------------------
const shortTitle = await expectFailure(() =>
  asRole("authenticated", member, () =>
    db.query(
      `insert into public.journal_submissions (author_id, author_name, title, abstract, body)
       values ('${member}', 'Ada', 'Hi', '${"a".repeat(60)}', '${"b".repeat(300)}')`,
    ),
  ),
);
check("title length constraint enforced", shortTitle);

const shortBody = await expectFailure(() =>
  asRole("authenticated", member, () =>
    db.query(
      `insert into public.journal_submissions (author_id, author_name, title, abstract, body)
       values ('${member}', 'Ada', 'A proper title', '${"a".repeat(60)}', 'short')`,
    ),
  ),
);
check("body length constraint enforced", shortBody);

const pending = await asRole("authenticated", member, () =>
  db.query(
    `insert into public.journal_submissions (author_id, author_name, title, abstract, body)
     values ('${member}', 'Ada', 'Notes on the limits of formal proof', '${"a".repeat(80)}', '${"b".repeat(400)}')
     returning id, status`,
  ),
);
const submissionId = pending.rows[0]?.id;
check("member submits a pending piece", pending.rows[0]?.status === "pending");

const approvedFirst = await expectFailure(() =>
  asRole("authenticated", member, () =>
    db.query(
      `insert into public.journal_submissions (author_id, author_name, status, title, abstract, body)
       values ('${member}', 'Ada', 'approved', 'Sneaky approval', '${"a".repeat(60)}', '${"b".repeat(300)}')`,
    ),
  ),
);
check("cannot insert an already-approved piece", approvedFirst);

const outsiderEdit = await asRole("authenticated", outsider, () =>
  db.query(`update public.journal_submissions set title = 'Hijacked title' where id = '${submissionId}'`),
);
check("non-author cannot edit a submission", outsiderEdit.affectedRows === 0);

const moderatorSees = await asRole("authenticated", owner, () =>
  db.query(`select count(*)::int as n from public.journal_submissions where status = 'pending'`),
);
check("moderator sees the queue", moderatorSees.rows[0].n === 1);

const memberQueue = await asRole("authenticated", member, () =>
  db.query(`select count(*)::int as n from public.journal_submissions`),
);
check("author sees only their own submissions", memberQueue.rows[0].n === 1);

const isMod = await asRole("authenticated", owner, () => db.query(`select public.is_moderator() as ok`));
const isNotMod = await asRole("authenticated", member, () => db.query(`select public.is_moderator() as ok`));
check("is_moderator recognises the owner", isMod.rows[0].ok === true && isNotMod.rows[0].ok === false);

const decision = await asRole("authenticated", owner, () =>
  db.query(
    `update public.journal_submissions
     set status = 'approved', review_note = 'Gladly.', reviewed_at = now(), reviewed_by = '${owner}'
     where id = '${submissionId}' returning status, reviewed_at is not null as stamped`,
  ),
);
check(
  "moderator approves with a stamp",
  decision.rows[0]?.status === "approved" && decision.rows[0]?.stamped === true,
);

const authorAfterDecision = await asRole("authenticated", member, () =>
  db.query(`update public.journal_submissions set body = '${"c".repeat(400)}' where id = '${submissionId}'`),
);
check("author cannot edit once decided", authorAfterDecision.affectedRows === 0);

const authorDelete = await asRole("authenticated", member, () =>
  db.query(`delete from public.journal_submissions where id = '${submissionId}'`),
);
check("author cannot withdraw a published piece", authorDelete.affectedRows === 0);

// 4. Published view -----------------------------------------------------------
const publishedForAnon = await asRole("anon", null, () =>
  db.query(`select title, author_name from public.public_journal`),
);
check(
  "anon reads approved pieces only",
  publishedForAnon.rows.length === 1 && publishedForAnon.rows[0].author_name === "Ada",
);

const second = await asRole("authenticated", outsider, () =>
  db.query(
    `insert into public.journal_submissions (author_id, title, abstract, body)
     values ('${outsider}', 'Still under review', '${"a".repeat(60)}', '${"b".repeat(300)}') returning id`,
  ),
);
const afterSecond = await asRole("anon", null, () =>
  db.query(`select count(*)::int as n from public.public_journal`),
);
check("pending pieces never surface publicly", afterSecond.rows[0].n === 1);

const withdraw = await asRole("authenticated", outsider, () =>
  db.query(`delete from public.journal_submissions where id = '${second.rows[0].id}'`),
);
check("author can withdraw a pending piece", withdraw.affectedRows === 1);

// 5. Profile visibility -------------------------------------------------------
// Stub the forum tables the way the live project has them: posts carry
// is_hidden (soft hide), comments do not (they are hard-deleted). profile_card
// used to count comments with `is_hidden = false`, which only failed once a
// real forum_comments table existed — the exact production regression.
await db.exec(`
  create table public.forum_posts (
    id uuid primary key default gen_random_uuid(),
    author_id uuid not null references auth.users (id) on delete cascade,
    is_hidden boolean not null default false
  );
  create table public.forum_comments (
    id uuid primary key default gen_random_uuid(),
    author_id uuid not null references auth.users (id) on delete cascade
  );
  insert into public.forum_posts (author_id, is_hidden) values
    ('${member}', false),
    ('${member}', false),
    ('${member}', true);
  insert into public.forum_comments (author_id) values
    ('${member}'),
    ('${member}'),
    ('${member}');
`);

await db.exec(readFileSync("docs/supabase-profile-visibility.sql", "utf8"));

await db.exec(`update public.profiles set bio = 'I write about symmetry.' where id = '${member}'`);

const strangerCard = JSON.parse(
  (
    await asRole("authenticated", outsider, () =>
      db.query(`select public.profile_card('${member}')::text as card`),
    )
  ).rows[0].card,
);
check("stranger sees the card itself", strangerCard.id === member);
check("bio is public by default", strangerCard.bio === "I write about symmetry." && strangerCard.hidden.bio === false);
check("stranger sees the relationship", strangerCard.relationship === "stranger");

await db.exec(`update public.profiles set profile_visibility = '{"bio":"friends","joined":"friends","activity":"only_me"}' where id = '${member}'`);

const openCard = JSON.parse(
  (
    await asRole("authenticated", outsider, () =>
      db.query(`select public.profile_card('${member}')::text as card`),
    )
  ).rows[0].card,
);
check("bio can be limited to friends", openCard.bio === null && openCard.hidden.bio === true);
check("join date stays for friends", openCard.joined_at === null && openCard.hidden.joined === true);
check("activity hidden from strangers", openCard.stats === null && openCard.hidden.activity === true);

const selfCard = JSON.parse(
  (
    await asRole("authenticated", member, () =>
      db.query(`select public.profile_card('${member}')::text as card`),
    )
  ).rows[0].card,
);
check("self sees everything", selfCard.relationship === "self" && selfCard.stats !== null);
check(
    "activity counts posts (minus hidden) and every comment",
    selfCard.stats?.posts === 2 && selfCard.stats?.comments === 3,
);

const missing = await asRole("authenticated", outsider, () =>
  db.query(`select public.profile_card('00000000-0000-4000-8000-000000000000')::text as card`),
);
check("unknown profile returns null", missing.rows[0].card === null || missing.rows[0].card === "null");

const guestCard = JSON.parse(
  (
    await asRole("anon", null, () => db.query(`select public.profile_card('${member}')::text as card`))
  ).rows[0].card,
);
check("guests get the public part only", guestCard.bio === null && guestCard.hidden.bio === true && guestCard.stats === null);

const roleEscalation = await expectFailure(() =>
  asRole("authenticated", outsider, () =>
    db.query(`update public.profiles set role = 'owner' where id = '${outsider}'`),
  ),
);
check("members cannot promote themselves", roleEscalation);

const ownVisibility = await asRole("authenticated", outsider, () =>
  db.query(`update public.profiles set profile_visibility = '{"bio":"only_me"}' where id = '${outsider}'`),
);
check("members may edit their own visibility", ownVisibility.affectedRows === 1);

const batch = await asRole("authenticated", outsider, () =>
  db.query(`select * from public.profile_cards(array['${member}'::uuid, '${owner}'::uuid])`),
);
check("batch variant returns one row per id", batch.rows.length === 2);
const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `  (${r.detail})` : ""}`);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
await db.close();
process.exit(failed.length ? 1 : 0);
