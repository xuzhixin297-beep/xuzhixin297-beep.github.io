"""Translate forum discussions into Simplified Chinese.

Posts and comments live in Supabase, so the static-HTML translator never
sees them. This script pulls the public rows through the Supabase REST
API, translates titles, bodies and comments, and writes a small JSON
file that the forum pages fetch at runtime (`/forum-translations.json`).

Only new or edited text is sent to the provider: every translated string
is cached in `scripts/forum_translation_cache.json` under the SHA-256 of
its source text.

Usage:

    python scripts/forum_translator.py

Environment:

    SUPABASE_URL / PUBLIC_SUPABASE_URL        project URL
    SUPABASE_ANON_KEY / PUBLIC_SUPABASE_ANON_KEY  anon key
    ZH_API_BASE / ZH_API_KEY / ZH_MODEL       translation provider
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from translator import translate_text, validate_config

CACHE_PATH = Path("scripts/forum_translation_cache.json")
OUTPUT_PATH = Path("public/forum-translations.json")

MAX_POSTS = 200
MAX_COMMENTS = 500
REQUEST_TIMEOUT = 45

# Translating a long body one request at a time is fine, but a runaway
# thread could burn a lot of quota. Very long posts are truncated to keep
# the pipeline predictable.
MAX_BODY_CHARS = 6000


PUBLIC_CLIENT_PATH = Path("src/lib/supabase.js")

PUBLIC_URL_PATTERN = re.compile(r"https://[a-z0-9]+\.supabase\.co")
# The publishable key is shipped to every browser already; it is public.
PUBLIC_KEY_PATTERN = re.compile(r"sb_publishable_[A-Za-z0-9_\-]+")


def supabase_config():
    url = (
        os.environ.get("SUPABASE_URL")
        or os.environ.get("PUBLIC_SUPABASE_URL")
        or ""
    ).strip().rstrip("/")
    key = (
        os.environ.get("SUPABASE_ANON_KEY")
        or os.environ.get("PUBLIC_SUPABASE_ANON_KEY")
        or ""
    ).strip()

    # The Astro client carries public fallbacks, so a repository that does not
    # define the secrets still builds and still reads the forum. Mirror that.
    if (not url or not key) and PUBLIC_CLIENT_PATH.exists():
        source = PUBLIC_CLIENT_PATH.read_text(encoding="utf-8")
        url = url or (PUBLIC_URL_PATTERN.search(source) or [""])[0]
        key = key or (PUBLIC_KEY_PATTERN.search(source) or [""])[0]

    return url.rstrip("/"), key


def fetch_rows(path):
    url, key = supabase_config()

    request = urllib.request.Request(
        f"{url}/rest/v1/{path}",
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Accept": "application/json",
        },
    )

    with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT) as response:
        return json.loads(response.read().decode("utf-8"))


def load_cache():
    if not CACHE_PATH.exists():
        return {}

    with CACHE_PATH.open("r", encoding="utf-8") as file:
        return json.load(file)


def save_cache(cache):
    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)

    with CACHE_PATH.open("w", encoding="utf-8") as file:
        json.dump(cache, file, ensure_ascii=False, indent=2, sort_keys=True)


def cache_key(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def needs_translation(text):
    """Skip empty text and text that is already Chinese-only."""

    if not text or not text.strip():
        return False

    return any("a" <= character.lower() <= "z" for character in text)


def translate_cached(cache, text, context):
    key = cache_key(text)

    if key in cache:
        return cache[key]

    source, store = protect(text[:MAX_BODY_CHARS])
    translated = translate_text(source, context=context)
    translated = restore((translated or "").strip(), store)

    if translated:
        cache[key] = translated

    return translated


# Code, maths and inline HTML must survive translation untouched. They are
# swapped for opaque tokens, which the translator prompt is told to keep
# verbatim, and put back afterwards.
PROTECTED_PATTERN = re.compile(
    r"```.*?```" r"|`[^`\n]+`" r"|\$\$.*?\$\$" r"|\$[^$\n]+\$" r"|<[^>\n]{1,400}>",
    re.S,
)


def protect(text):
    store = []

    def replace(match):
        store.append(match.group(0))
        return f"ZXQ{len(store)}QXZ"

    return PROTECTED_PATTERN.sub(replace, text), store


def restore(text, store):
    for index, value in enumerate(store, 1):
        text = text.replace(f"ZXQ{index}QXZ", value)

    return text


def main():
    url, key = supabase_config()

    if not url or not key:
        print("[SKIP] SUPABASE_URL/PUBLIC_SUPABASE_URL is not configured.")
        return 0

    try:
        posts = fetch_rows(
            "forum_posts"
            "?select=id,title,body,updated_at"
            "&is_hidden=eq.false"
            "&order=created_at.desc"
            f"&limit={MAX_POSTS}"
        )
        comments = fetch_rows(
            "forum_comments"
            "?select=id,body"
            "&order=created_at.desc"
            f"&limit={MAX_COMMENTS}"
        )
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8", "replace")
        print(f"[SKIP] Supabase returned {error.code}: {body[:400]}")
        return 0
    except (urllib.error.URLError, TimeoutError) as error:
        print(f"[SKIP] Supabase is unreachable: {error}")
        return 0

    if not posts and not comments:
        print("[INFO] No forum content yet; writing an empty translation file.")
        write_output({}, {}, datetime.now(timezone.utc))
        return 0

    validate_config()

    cache = load_cache()
    before = len(cache)
    failed = 0

    posts_out = {}

    for post in posts:
        try:
            title = (
                translate_cached(cache, post.get("title") or "", "forum post title")
                if needs_translation(post.get("title"))
                else ""
            )
            body = (
                translate_cached(cache, post.get("body") or "", "forum post body in Markdown")
                if needs_translation(post.get("body"))
                else ""
            )
        except Exception as error:  # noqa: BLE001 - one bad row must not stop the run
            failed += 1
            print(f"[WARN] Could not translate post {post.get('id')}: {error}")
            continue

        if title or body:
            posts_out[post["id"]] = {
                "title": title,
                "body": body,
                "updated_at": post.get("updated_at"),
            }

    comments_out = {}

    for comment in comments:
        try:
            body = (
                translate_cached(cache, comment.get("body") or "", "forum comment")
                if needs_translation(comment.get("body"))
                else ""
            )
        except Exception as error:  # noqa: BLE001
            failed += 1
            print(f"[WARN] Could not translate comment {comment.get('id')}: {error}")
            continue

        if body:
            comments_out[comment["id"]] = {"body": body}

    save_cache(cache)
    write_output(posts_out, comments_out, datetime.now(timezone.utc))

    print(
        f"[DONE] {len(posts_out)} posts, {len(comments_out)} comments; "
        f"{len(cache) - before} new translations cached, {failed} failed."
    )

    return 0


def write_output(posts, comments, generated_at):
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)

    payload = {
        "generated_at": generated_at.isoformat(timespec="seconds"),
        "posts": posts,
        "comments": comments,
    }

    with OUTPUT_PATH.open("w", encoding="utf-8") as file:
        json.dump(payload, file, ensure_ascii=False, indent=1, sort_keys=True)
        file.write("\n")


if __name__ == "__main__":
    sys.exit(main())
