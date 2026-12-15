/**
 * Rehearses the whole docs/supabase-*.sql chain against an in-memory Postgres.
 *
 * The migration workflow replays every file on each SQL push, so the files must
 * be safe to run out of order-of-authorship and more than once. This runs the
 * chain twice on PGlite and reports the first statement that breaks.
 */
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pathToFileURL } from "node:url";

export const FILES = [
    "docs/supabase-setup.sql",
    "docs/supabase-roles.sql",
    "docs/supabase-profiles-extend.sql",
    "docs/supabase-forum.sql",
    "docs/supabase-forum-views.sql",
    "docs/supabase-community.sql",
    "docs/supabase-profile-visibility.sql",
    "docs/supabase-messages.sql",
    "docs/supabase-feedback.sql",
    "docs/supabase-math-projects.sql",
];

const PRELUDE = `
    create role anon nologin;
    create role authenticated nologin;
    create schema if not exists auth;
    create table auth.users (
        id uuid primary key,
        email text,
        email_confirmed_at timestamptz,
        raw_user_meta_data jsonb default '{}'::jsonb,
        created_at timestamptz default now()
    );
`;

export async function rehearse({ rounds = 2, log = () => {} } = {}) {
    const db = new PGlite();
    try {
        await db.exec(PRELUDE);
        await db.exec(
            "create or replace function auth.uid() returns uuid language sql stable as $fn$ " +
                "select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $fn$;",
        );
        for (let round = 1; round <= rounds; round += 1) {
            for (const file of FILES) {
                try {
                    await db.exec(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"));
                } catch (error) {
                    throw new Error(`round ${round}, ${file}: ${String(error.message).split("\n")[0]}`);
                }
                log(`ok   round ${round} ${file}`);
            }
        }
    } finally {
        await db.close();
    }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    rehearse({ log: console.log })
        .then(() => {
            console.log("\nAll SQL files replay cleanly");
        })
        .catch((error) => {
            console.error(`FAIL  ${error.message}`);
            process.exit(1);
        });
}
