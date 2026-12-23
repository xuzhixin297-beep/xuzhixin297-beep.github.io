from concurrent.futures import (
    ThreadPoolExecutor,
    as_completed,
)
from html.parser import HTMLParser
from pathlib import Path
import os
import re
import json
import html

try:
    from .translator import translate_text, validate_config
except ImportError:
    from translator import translate_text, validate_config


# =========================
# Configuration
# =========================

CACHE_PATH = Path("scripts/translation_cache.json")
OVERRIDE_PATH = Path("scripts/translation_overrides.json")

SOURCE_LANGUAGE = "en"
TARGET_LANGUAGE = "zh-CN"

# Bumping the namespace retranslates everything instead of reusing
# translations produced by a previous engine.
CACHE_NAMESPACE = os.environ.get(
    "ZH_CACHE_NAMESPACE", "deepseek-v1"
)

OVERRIDE_PREFIX = f"{SOURCE_LANGUAGE}|{TARGET_LANGUAGE}"
CACHE_PREFIX = (
    f"{CACHE_NAMESPACE}|{SOURCE_LANGUAGE}|{TARGET_LANGUAGE}"
)

DIST_DIRECTORY = Path("dist")
CHINESE_PREFIX = "/zh-cn"

# Per-run counters, printed at the end.
STATS = {
    "override": 0,
    "cache": 0,
    "api": 0,
}

IGNORED_TAGS = {
    "script", "style", "code", "pre", "svg",
}

VOID_TAGS = {
    "area", "base", "br", "col", "embed", "hr",
    "img", "input", "link", "meta", "param",
    "source", "track", "wbr",
}

TRANSLATABLE_ATTRIBUTES = {
    "placeholder",
    "aria-label",
    "title",
    "alt",
}


# =========================
# Cache and overrides
# =========================

def load_cache():
    if not CACHE_PATH.exists():
        return {}

    with CACHE_PATH.open("r", encoding="utf-8") as file:
        return json.load(file)


def load_overrides():
    if not OVERRIDE_PATH.exists():
        return {}

    with OVERRIDE_PATH.open("r", encoding="utf-8") as file:
        return json.load(file)


def save_cache(cache):
    with CACHE_PATH.open("w", encoding="utf-8") as file:
        json.dump(cache, file, ensure_ascii=False, indent=2)


def make_cache_key(text, tag, prefix=CACHE_PREFIX):
    return f"{prefix}|{tag}|{text}"


def get_cached_translation(cache, text, tag):
    # First: exact match for the current HTML tag.
    exact_key = make_cache_key(text, tag)

    if exact_key in cache:
        return cache[exact_key]

    # Second: reuse a generic text translation.
    generic_key = make_cache_key(text, "text")

    if generic_key in cache:
        return cache[generic_key]

    return None


def get_override(overrides, text, tag):

    # Manual overrides keep the stable, engine-independent key
    # format so they survive a cache namespace change.

    # 1. Exact tag-specific override
    exact_key = make_cache_key(
        text, tag, prefix=OVERRIDE_PREFIX
    )

    if exact_key in overrides:
        return overrides[exact_key]

    # 2. Universal text override
    generic_key = make_cache_key(
        text, "text", prefix=OVERRIDE_PREFIX
    )

    if generic_key in overrides:
        return overrides[generic_key]

    # 3. Legacy plain-text key
    if text in overrides:
        return overrides[text]

    return None


def store_translation(cache, text, tag, translated_text):
    cache[make_cache_key(text, tag)] = translated_text


def classify_text(text, tag):
    if not re.search(r"[A-Za-z]", text):
        return "PRESERVE"

    if re.match(r"^\d+\s*/\s*", text):
        return "REVIEW"

    return "TRANSLATE"

def translate_preserving_brand(text, context=None):
    brand_pattern = re.compile(
        r"Antemundane\s+(?:sprǣc|sprac)",
        re.IGNORECASE
    )

    protected_names = []

    def protect_brand(match):
        placeholder = f"ZXQBRANDTOKEN{len(protected_names)}QXZ"
        protected_names.append((placeholder, match.group(0)))
        return placeholder

    # Replace the brand name with a temporary token.
    protected_text = brand_pattern.sub(protect_brand, text)

    # Translate the remaining sentence with the configured provider.
    translated = translate_text(
        protected_text,
        context=context,
    )

    # Restore the original brand name.
    for placeholder, original_name in protected_names:
        translated = translated.replace(placeholder, original_name)

    return translated

def translate_cached(cache, overrides, text, tag, context=None):
    # Manual override has highest priority.
    overridden = get_override(overrides, text, tag)

    if overridden is not None:
        print(f"[OVERRIDE] {text}")
        STATS["override"] += 1
        return overridden

    # Reuse previous translations.
    cached = get_cached_translation(cache, text, tag)

    if cached is not None:
        print(f"[CACHE] {text}")
        STATS["cache"] += 1
        return cached

    # Only genuinely new text reaches the translation API.
    print(f"[API] {text}")
    STATS["api"] += 1

    translated = translate_preserving_brand(
        text,
        context=context,
    )

    store_translation(cache, text, tag, translated)
    save_cache(cache)

    return translated

def is_math_element(tag, attributes):
    classes = set((attributes.get("class") or "").split())

    return (
        tag == "math"
        or bool(classes.intersection({"katex", "katex-display"}))
    )


# =========================
# Block-level translation units
# =========================

# A paragraph, list item, heading or table cell is translated as one
# unit, so the model sees the whole sentence even when inline markup
# splits it into several text nodes.
BLOCK_TAGS = {
    "p", "li", "h1", "h2", "h3", "h4", "h5", "h6",
    "blockquote", "dd", "dt", "td", "th", "figcaption",
    "summary", "caption", "legend",
}

# Inline elements whose text belongs to the sentence: only their tags
# are hidden from the model, the text between them stays translatable.
TRANSPARENT_TAGS = {
    "a", "em", "strong", "b", "i", "span", "sup", "sub",
    "small", "mark", "abbr", "cite", "q", "u", "s", "del",
    "ins", "time", "kbd", "var", "samp", "dfn", "ruby", "rt",
}

# Elements whose content must never reach the translator: the model
# receives one opaque token for the whole element.
OPAQUE_TAGS = {
    "code", "pre", "math", "img", "br", "hr", "svg", "iframe",
    "video", "audio", "input", "button", "textarea",
    "script", "style",
}

# Blocks containing these elements are left to the per-text-node
# pass: their mixed content cannot be translated as one unit safely.
BLOCK_UNSAFE_TAGS = {
    "code", "pre", "script", "style", "textarea",
    "svg", "iframe", "video", "audio", "select",
}

TAG_RE = re.compile(
    r"<(?P<close>/)?(?P<name>[A-Za-z][A-Za-z0-9:-]*)"
    r"(?P<attrs>(?:[^>\"']|\"[^\"]*\"|'[^']*')*?)(?P<self_close>/)?>",
    re.S,
)

UNIT_TOKEN_RE = re.compile(r"ZXQ(\d+)QXZ")


def element_end(inner, match):
    """
    Return the offset just past the element opened by `match`.

    Same-name nesting is counted, so a KaTeX span containing more
    spans still ends at its own closing tag.
    """

    name = match.group("name").lower()
    depth = 0
    position = match.end()

    while True:
        found = TAG_RE.search(inner, position)

        if not found:
            return None

        current = found.group("name").lower()

        if current == name:
            if found.group("close"):
                if depth == 0:
                    return found.end()
                depth -= 1
            elif not found.group("self_close"):
                depth += 1

        position = found.end()


def get_block_spans(source):
    """
    Return innermost block-level spans (innerHTML offsets) of a page.

    A span is dropped when it contains another block element: the
    inner block is translated instead and the outer one keeps its
    surrounding markup untouched.
    """

    parser = TextScanner(source)
    parser.feed(source)
    parser.close()

    spans = [
        span for span in parser.block_spans
        if span["end"] > span["start"]
    ]

    innermost = []
    seen = set()

    for span in spans:

        key = (span["start"], span["end"])

        if key in seen:
            continue

        contains_nested = any(
            other is not span
            and span["start"] <= other["start"]
            and other["end"] <= span["end"]
            and (other["start"], other["end"])
            != (span["start"], span["end"])
            for other in spans
        )

        if contains_nested:
            continue

        seen.add(key)
        innermost.append(span)

    return innermost


def build_block_unit(source, span):
    """
    Turn one block's innerHTML into a single translatable string.

    Inline tags become numbered tokens, opaque elements (KaTeX,
    images, code) become one token each, and the text between them
    stays as plain text. Returns None when the block cannot be
    handled safely, in which case the per-text-node pass owns it.
    """

    inner = source[span["start"]:span["end"]]

    if "<" not in inner:
        return None

    protected_pattern = re.compile(
        r"<(" + "|".join(sorted(BLOCK_UNSAFE_TAGS)) + r")\b",
        re.I,
    )

    if protected_pattern.search(inner):
        return None

    restore = []
    pieces = []
    stack = []
    position = 0

    while True:
        match = TAG_RE.search(inner, position)

        if not match:
            tail = inner[position:]
            if tail:
                pieces.append(("text", tail))
            break

        if match.start() > position:
            pieces.append(("text", inner[position:match.start()]))

        name = match.group("name").lower()
        raw = match.group(0)

        if match.group("close"):
            if not stack or stack[-1] != name:
                return None
            stack.pop()
            restore.append(raw)
            pieces.append(("token", len(restore) - 1))
            position = match.end()
            continue

        if name in VOID_TAGS or match.group("self_close"):
            restore.append(raw)
            pieces.append(("token", len(restore) - 1))
            position = match.end()
            continue

        opaque = (
            name not in TRANSPARENT_TAGS
            or "katex" in raw
            or 'translate="no"' in raw
            or "translate='no'" in raw
        )

        if opaque:
            end = element_end(inner, match)
            if end is None:
                return None
            restore.append(inner[match.start():end])
            pieces.append(("token", len(restore) - 1))
            position = end
            continue

        restore.append(raw)
        pieces.append(("token", len(restore) - 1))
        stack.append(name)
        position = match.end()

    if stack:
        return None

    if not any(kind == "token" for kind, _ in pieces):
        return None

    text_bits = []
    glued_before = set()
    glued_after = set()

    for position, (kind, value) in enumerate(pieces):
        if kind == "text":
            text_bits.append(html.unescape(value))
            continue

        previous_char = text_bits[-1][-1:] if text_bits else ""
        following_char = ""

        if position + 1 < len(pieces) and pieces[position + 1][0] == "text":
            following_char = html.unescape(pieces[position + 1][1])[:1]

        token = f"ZXQ{value}QXZ"

        # A token glued to a word confuses the model (it treats the
        # token as part of the word and drops it). Separate them for
        # the translation; restore_block_unit removes the added
        # spaces again.
        if previous_char.isalnum():
            glued_before.add(value)
            token = " " + token

        if following_char.isalnum():
            glued_after.add(value)
            token = token + " "

        text_bits.append(token)

    text = "".join(text_bits)

    # A block that is nothing but formulas and punctuation has no
    # prose to translate; the per-node pass keeps it as it is.
    plain_text = UNIT_TOKEN_RE.sub("", text)

    if not re.search(r"[A-Za-z]", plain_text):
        return None

    return {
        "start": span["start"],
        "end": span["end"],
        "tag": "block:" + span["tag"],
        "text": text,
        "restore": restore,
        "glued_before": glued_before,
        "glued_after": glued_after,
    }


def restore_block_unit(unit, translated):
    """
    Put the original markup back into a translated block.

    Raises ValueError when the model lost, duplicated or invented a
    token, so the caller can fall back to per-node translation
    instead of writing a corrupted page.
    """

    restore = unit["restore"]
    glued_before = unit.get("glued_before", set())
    glued_after = unit.get("glued_after", set())
    seen = set()
    output = []
    position = 0
    strip_leading = False

    for match in UNIT_TOKEN_RE.finditer(translated):

        segment = translated[position:match.start()]

        if strip_leading:
            segment = segment.lstrip()
            strip_leading = False

        index = int(match.group(1))

        if index >= len(restore) or index in seen:
            raise ValueError(
                f"block placeholder {index} mismatched"
            )

        if index in glued_before:
            segment = segment.rstrip()

        output.append(html.escape(segment, quote=False))
        seen.add(index)
        output.append(restore[index])
        position = match.end()
        strip_leading = index in glued_after

    if len(seen) != len(restore):
        raise ValueError("block placeholders lost")

    tail = translated[position:]

    if strip_leading:
        tail = tail.lstrip()

    output.append(
        html.escape(tail, quote=False)
    )

    return "".join(output)


SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")


def translate_block_in_sentences(unit, cache, overrides, context=""):
    """
    Translate a block one sentence at a time.

    Used only when the whole block loses a token: shorter inputs with
    fewer tokens are far more reliable, and the restored markup still
    keeps formulas and links inside complete sentences.
    """

    pieces = SENTENCE_SPLIT_RE.split(unit["text"])

    if len(pieces) < 2:
        return None

    translated_parts = []

    for piece in pieces:
        piece = piece.strip()

        if not piece:
            continue

        try:
            translated_parts.append(
                translate_cached(
                    cache,
                    overrides,
                    piece,
                    unit["tag"],
                    context=context,
                )
            )
        except RuntimeError:
            return None

    if not translated_parts:
        return None

    try:
        return restore_block_unit(unit, " ".join(translated_parts))
    except ValueError:
        return None


# =========================
# HTML text scanner
# =========================


class TextScanner(HTMLParser):

    def __init__(self, source):
        super().__init__(convert_charrefs=False)

        self.source = source
        self.text_nodes = []
        self.attribute_nodes = []
        self.comment_spans = []
        self.tag_stack = []
        self.block_spans = []
        self.block_stack = []
        self.ignore_depth = 0

        # Convert line/column positions into source offsets.
        self.line_offsets = [0]

        for match in re.finditer(r"\n", source):
            self.line_offsets.append(match.end())

    def get_offset(self):
        line, column = self.getpos()
        return self.line_offsets[line - 1] + column

    def scan_attributes(self, tag, raw_tag, start_offset, ignored):
        if ignored or self.ignore_depth > 0:
            return

        # Start scanning immediately after the tag name.
        tag_match = re.match(r"<\s*[^\s/>]+", raw_tag)

        if not tag_match:
            return

        position = tag_match.end()

        while position < len(raw_tag):

            # Skip whitespace between attributes.
            while position < len(raw_tag) and raw_tag[position].isspace():
                position += 1

            # End of tag.
            if position >= len(raw_tag) or raw_tag[position] in "/>":
                break

            # Read the attribute name.
            name_match = re.match(
                r"[^\s=/>]+",
                raw_tag[position:]
            )

            if not name_match:
                position += 1
                continue

            attribute_name = name_match.group(0).lower()
            position += name_match.end()

            # Skip whitespace before '='.
            while position < len(raw_tag) and raw_tag[position].isspace():
                position += 1

            # Attributes without values are not translatable.
            if position >= len(raw_tag) or raw_tag[position] != "=":
                continue

            position += 1

            # Skip whitespace after '='.
            while position < len(raw_tag) and raw_tag[position].isspace():
                position += 1

            # Only translate quoted attribute values.
            if position >= len(raw_tag) or raw_tag[position] not in "\"'":
                # Skip an unquoted value safely.
                while position < len(raw_tag) and not raw_tag[position].isspace() and raw_tag[position] != ">":
                    position += 1
                continue

            quote = raw_tag[position]
            position += 1

            value_start = position

            # Find the closing quote.
            value_end = raw_tag.find(quote, value_start)

            if value_end == -1:
                break

            raw_value = raw_tag[value_start:value_end]

            # Only translate user-facing attributes.
            if attribute_name in TRANSLATABLE_ATTRIBUTES and raw_value.strip():

                self.attribute_nodes.append({
                    "start": start_offset + value_start,
                    "end": start_offset + value_end,
                    "raw": raw_value,
                    "tag": attribute_name,
                    "attribute": True,
                })

            # Continue after the closing quote.
            position = value_end + 1

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)

        ignored = (
          tag in IGNORED_TAGS
          or attributes.get("translate") == "no"
          or is_math_element(tag, attributes)
        )

        raw_tag = self.get_starttag_text() or ""
        start_offset = self.get_offset()

        # Scan attributes before handling void tags.
        self.scan_attributes(
            tag,
            raw_tag,
            start_offset,
            ignored
        )

        if tag in VOID_TAGS:
            return

        if tag in BLOCK_TAGS and not ignored:
            inner_start = start_offset + len(raw_tag)

            self.block_stack.append({
                "tag": tag,
                "start": inner_start,
            })

        self.tag_stack.append({
            "tag": tag,
            "ignored": ignored,
        })

        if ignored:
            self.ignore_depth += 1

    def handle_startendtag(self, tag, attrs):
        attributes = dict(attrs)

        ignored = (
          tag in IGNORED_TAGS
          or attributes.get("translate") == "no"
          or is_math_element(tag, attributes)
        )

        raw_tag = self.get_starttag_text() or ""
        start_offset = self.get_offset()

        self.scan_attributes(
            tag,
            raw_tag,
            start_offset,
            ignored
        )

    def handle_comment(self, data):
        """
        Comments are author notes, never page text.

        Record their exact source span so the replacement pass can prove
        that nothing rewrote or removed them.
        """

        start = self.get_offset()

        if not self.source.startswith("<!--", start):
            return

        closing = self.source.find("-->", start + 4)

        if closing == -1:
            return

        self.comment_spans.append((start, closing + 3))

    def handle_endtag(self, tag):
        for index in range(len(self.block_stack) - 1, -1, -1):

            if self.block_stack[index]["tag"] == tag:

                entry = self.block_stack[index]

                self.block_spans.append({
                    "tag": entry["tag"],
                    "start": entry["start"],
                    "end": self.get_offset(),
                })

                del self.block_stack[index:]
                break

        for index in range(len(self.tag_stack) - 1, -1, -1):

            if self.tag_stack[index]["tag"] == tag:

                removed = self.tag_stack[index:]

                for item in removed:
                    if item["ignored"]:
                        self.ignore_depth -= 1

                self.tag_stack = self.tag_stack[:index]
                break

    def handle_data(self, data):
        if self.ignore_depth > 0:
            return

        if not data.strip():
            return

        # Record exact source positions instead of reconstructing HTML.
        start = self.get_offset()
        end = start + len(data)

        tag = (
            self.tag_stack[-1]["tag"]
            if self.tag_stack
            else "text"
        )

        self.text_nodes.append({
            "start": start,
            "end": end,
            "raw": data,
            "tag": tag,
            "attribute": False,
        })



# =========================
# HTML processing
# =========================


def iter_translatable_nodes(source, skip_spans=None):
    """
    Yield (tag, text) for every text or attribute node worth translating.

    This mirrors translate_html's extraction exactly so the
    warm-up pass and the page pass agree on what needs translating.
    Nodes inside a translated block are skipped: that block is
    translated as a whole and its inner markup is restored later.
    """

    parser = TextScanner(source)
    parser.feed(source)
    parser.close()

    nodes = sorted(
        parser.text_nodes + parser.attribute_nodes,
        key=lambda node: node["start"],
    )

    for node in nodes:

        if skip_spans and any(
            start <= node["start"] and node["end"] <= end
            for start, end in skip_spans
        ):
            continue

        raw = node["raw"]

        leading = re.match(r"^\s*", raw).group()
        trailing = re.search(r"\s*$", raw).group()

        core = raw[
            len(leading):
            len(raw) - len(trailing) if trailing else len(raw)
        ]

        if not core:
            continue

        yield node["tag"], html.unescape(core)


def collect_pending_translations(cache, overrides):
    """
    Find every string that still needs an API translation.

    Returns a dict: cache key -> (text, context).
    """

    pending = {}

    for english_file in find_english_html_files():

        source = english_file.read_text(encoding="utf-8")

        page_context = extract_page_context(
            source,
            english_file,
        )

        block_units = []

        for span in get_block_spans(source):

            unit = build_block_unit(source, span)

            if unit is not None:
                block_units.append(unit)

        for unit in block_units:

            text = unit["text"]
            tag = unit["tag"]

            if classify_text(text, tag) != "TRANSLATE":
                continue

            if get_cached_translation(cache, text, tag) is not None:
                continue

            key = make_cache_key(text, tag)

            if key in pending:
                continue

            pending[key] = (
                text,
                f"{page_context}; HTML element <{tag}>",
            )

        skip_spans = [
            (unit["start"], unit["end"])
            for unit in block_units
        ]

        for tag, text in iter_translatable_nodes(
            source,
            skip_spans,
        ):

            if get_override(overrides, text, tag) is not None:
                continue

            if classify_text(text, tag) != "TRANSLATE":
                continue

            if get_cached_translation(cache, text, tag) is not None:
                continue

            key = make_cache_key(text, tag)

            if key in pending:
                continue

            pending[key] = (
                text,
                f"{page_context}; HTML element <{tag}>",
            )

    return pending


def warm_cache(cache, overrides, workers=4):
    """
    Translate all pending strings concurrently before writing pages.

    The page pass then reads everything from the cache, which keeps
    the output deterministic even though requests run in parallel.
    """

    pending = collect_pending_translations(cache, overrides)

    print(
        f"[INFO] New strings to translate: {len(pending)}"
    )

    if not pending:
        return

    completed = 0

    with ThreadPoolExecutor(max_workers=workers) as pool:

        futures = {
            pool.submit(
                translate_preserving_brand,
                text,
                context,
            ): key
            for key, (text, context) in pending.items()
        }

        for future in as_completed(futures):

            key = futures[future]
            text = pending[key][0]

            try:
                translated = future.result()
            except RuntimeError as error:
                # One stubborn string must not break the whole deploy:
                # the page pass falls back to translating its nodes.
                print(
                    f"[WARN] Skipped a block during warm-up "
                    f"({error}); it will fall back per node."
                )
                continue

            cache[key] = translated

            completed += 1
            STATS["api"] += 1

            if completed % 25 == 0:
                save_cache(cache)

                print(
                    f"[INFO] Translated "
                    f"{completed}/{len(pending)}"
                )

    save_cache(cache)

    print(
        f"[INFO] Warm-up complete: {completed} translations"
    )


def translate_html(source, cache, overrides, page_context=""):
    parser = TextScanner(source)
    parser.feed(source)
    parser.close()

    replacements = []

    # Author notes inside HTML comments are never page text.
    comment_spans = parser.comment_spans

    covered_spans = []

    # Translate whole blocks first: this is what makes a paragraph
    # survive inline markup (links, emphasis, KaTeX) intact.
    for span in get_block_spans(source):

        unit = build_block_unit(source, span)

        if unit is None:
            continue

        text = unit["text"]
        tag = unit["tag"]

        if classify_text(text, tag) != "TRANSLATE":
            continue

        context = (
            f"{page_context}; HTML element <{span['tag']}>"
            if page_context
            else f"HTML element <{span['tag']}>"
        )

        overridden = get_override(overrides, text, tag)

        translated_html = None

        if overridden is not None:
            print(f"[OVERRIDE] {text}")

            try:
                translated_html = restore_block_unit(unit, overridden)
            except ValueError as error:
                print(
                    f"[WARN] Block rejected ({error}): "
                    f"{text[:60]!r}"
                )
                continue

        else:
            try:
                translated = translate_cached(
                    cache,
                    overrides,
                    text,
                    tag,
                    context=context,
                )

                translated_html = restore_block_unit(
                    unit,
                    translated,
                )
            except (RuntimeError, ValueError) as error:
                # One long block can lose a token. Sentences with
                # fewer tokens are far more reliable, so try those
                # before giving up on the paragraph.
                translated_html = translate_block_in_sentences(
                    unit,
                    cache,
                    overrides,
                    context=context,
                )

                if translated_html is None:
                    print(
                        f"[WARN] Block translation failed ({error}); "
                        f"falling back to per-node translation."
                    )
                    continue

        replacements.append((
            unit["start"],
            unit["end"],
            translated_html,
        ))

        covered_spans.append((unit["start"], unit["end"]))

    # Both collections now exist and have valid source positions.
    all_nodes = sorted(
    parser.text_nodes + parser.attribute_nodes,
    key=lambda node: node["start"]
    )

    for index, node in enumerate(all_nodes, start=1):

        raw = node["raw"]
        tag = node["tag"]

        # A node inside a translated block is already handled.
        if any(
            start <= node["start"] and node["end"] <= end
            for start, end in covered_spans
        ):
            continue

        # Preserve whitespace surrounding the text.
        leading = re.match(r"^\s*", raw).group()
        trailing = re.search(r"\s*$", raw).group()

        core = raw[len(leading):len(raw) - len(trailing) if trailing else len(raw)]

        if not core:
            continue

        # Never let a replacement span reach into an author comment.
        if any(
            node["start"] < span_end and node["end"] > span_start
            for span_start, span_end in comment_spans
        ):
            print(
                f"[WARN] Skipped text overlapping an HTML comment: "
                f"{core[:60]!r}"
            )
            continue

        # Decode HTML entities before translation.
        text = html.unescape(core)

        # Give the model enough context to translate fragments well.
        context = page_context

        if context:
            context = f"{context}; HTML element <{tag}>"
        else:
            context = f"HTML element <{tag}>"

        if "Previous" in text or "Next" in text:
            print(
            f"[PAGINATION DEBUG] "
            f"tag={tag!r}, "
            f"text={text!r}, "
            f"key={make_cache_key(text, tag)!r}, "
            f"override={get_override(overrides, text, tag)!r}, "
            f"cache={get_cached_translation(cache, text, tag)!r}"
            )

        # Manual overrides always have the highest priority.
        overridden = get_override(overrides, text, tag)

        if overridden is not None:
            translated = overridden
            print(f"[OVERRIDE] {text}")

        else:
            category = classify_text(text, tag)

            if category != "TRANSLATE":
                translated = text
                print(f"[{category}] {text}")

            else:
                try:
                    translated = translate_cached(
                        cache,
                        overrides,
                        text,
                        tag,
                        context=context,
                    )
                except RuntimeError as error:
                    # Keep the English text rather than failing the
                    # whole site build over one string.
                    print(
                        f"[WARN] Translation failed ({error}); "
                        f"keeping the original text."
                    )
                    translated = text

        # Escape quotation marks in attributes, but not ordinary text.
        translated_html = html.escape(
            translated,
            quote=node.get("attribute", False)
        )

        replacements.append((
            node["start"],
            node["end"],
            leading + translated_html + trailing,
        ))

    # Apply replacements from right to left so earlier offsets remain valid.
    result = source

    # Apply replacements from right to left using original source positions.
    replacements.sort(key=lambda item: item[0], reverse=True)

    for start, end, replacement in replacements:
      result = result[:start] + replacement + result[end:]

    verify_comments_preserved(source, result, comment_spans)

    return result


def verify_comments_preserved(source, result, comment_spans):
    """
    Prove that every author comment survived translation byte for byte.

    Silently mangling a comment can leak its text into the rendered page,
    so this fails loudly instead of writing a corrupted page.
    """

    for span_start, span_end in comment_spans:

        raw_comment = source[span_start:span_end]

        if raw_comment not in result:
            raise RuntimeError(
                "An HTML comment was modified during translation; "
                "refusing to write the page. Comment: "
                f"{raw_comment[:80]!r}"
            )



# =========================
# Internal link conversion
# =========================

def convert_internal_links(source):
    """
    Redirect links to our own pages into the Chinese site.

    External URLs, anchors, downloads and assets remain unchanged.
    """

    def replace_href(match):
        quote = match.group(1)
        url = match.group(2)

        # Only root-relative internal website links.
        if not url.startswith("/") or url.startswith("//"):
            return match.group(0)

        # Leave anchors, query-only links and existing Chinese links alone.
        if url.startswith(("#", "/zh-cn/", "/assets/")):
            return match.group(0)

        # Avoid translating file/download links.
        if re.search(r"\.(pdf|zip|png|jpg|jpeg|gif|svg|webp|mp4|mp3|css|js)$", url, re.I):
            return match.group(0)

        chinese_url = CHINESE_PREFIX + url

        return f'href={quote}{chinese_url}{quote}'

    return re.sub(
        r'href=(["\'])(/[^"\']*)\1',
        replace_href,
        source
    )


# =========================
# Route generation
# =========================

def get_chinese_output_path(english_file):
    relative = english_file.relative_to(DIST_DIRECTORY)

    return DIST_DIRECTORY / "zh-cn" / relative


def find_english_html_files():
    """
    Scan all HTML pages in dist, excluding the Chinese output directory.
    """

    files = []

    for file in DIST_DIRECTORY.rglob("*.html"):

        relative = file.relative_to(DIST_DIRECTORY)

        # Do not scan our own generated Chinese pages.
        if relative.parts and relative.parts[0] == "zh-cn":
            continue

        files.append(file)

    return sorted(files)


def extract_page_context(source, english_file):
    """
    Describe the page so the translator understands each fragment.
    """

    relative = english_file.relative_to(DIST_DIRECTORY).as_posix()

    title_match = re.search(
        r"<title>(.*?)</title>",
        source,
        re.IGNORECASE | re.DOTALL,
    )

    page_title = ""

    if title_match:
        page_title = html.unescape(
            title_match.group(1)
        ).strip()

    if not page_title:
        heading_match = re.search(
            r"<h1[^>]*>(.*?)</h1>",
            source,
            re.IGNORECASE | re.DOTALL,
        )

        if heading_match:
            page_title = re.sub(
                r"<[^>]+>", "", heading_match.group(1)
            ).strip()

    parts = [f"Page: /{relative}"]

    if page_title:
        parts.append(f"Title: {page_title}")

    return "; ".join(parts)


def process_page(english_file, cache, overrides):

    print("\n" + "=" * 60)
    print(f"Processing: {english_file}")
    print("=" * 60)

    # Both labs ship localized HTML and a JS locale flag. Rebuilding it
    # from English would also copy data-cn="false" into the Chinese workspace.
    if english_file.relative_to(DIST_DIRECTORY).as_posix() in {
        'account/projects/index.html',
        'mathematics/games/index.html',
        'physics/games/index.html',
        'mathematics/math-lab/index.html',
        'physics/experiments/index.html',
        'physics/experiments/studio/index.html',
    }:
        output = get_chinese_output_path(english_file)
        native = output.read_text(encoding='utf-8')
        if not re.search(r'<html\b[^>]*\blang="zh-cn"', native, re.I) or 'data-cn="true"' not in native:
            raise ValueError(f'Invalid Chinese lab build: {output}')
        output.write_text(convert_internal_links(native), encoding='utf-8')
        print(f'[NATIVE] {output}')
        return

    source = english_file.read_text(encoding="utf-8")

    page_context = extract_page_context(
        source,
        english_file,
    )

    translated = translate_html(
        source,
        cache,
        overrides,
        page_context=page_context,
    )

    translated = convert_internal_links(translated)

    output_file = get_chinese_output_path(english_file)

    output_file.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    output_file.write_text(
        translated,
        encoding="utf-8"
    )

    print(f"[GENERATED] {output_file}")


# =========================
# Main
# =========================

def main():

    if not DIST_DIRECTORY.exists():
        raise FileNotFoundError(
            "dist directory does not exist. Run the Astro build first."
        )

    validate_config()

    cache = load_cache()

    print(f"[INFO] Loaded {len(cache)} cached translations")
    print(f"[INFO] Cache namespace: {CACHE_NAMESPACE}")
    print(f"[INFO] Cache file: {CACHE_PATH.resolve()}")

    overrides = load_overrides()

    print(f"[INFO] Loaded {len(overrides)} manual overrides")
    print(f"[INFO] Override file: {OVERRIDE_PATH.resolve()}")

    english_pages = find_english_html_files()

    print("\n===== ENTIRE SITE SCAN =====")
    print(f"English HTML pages found: {len(english_pages)}")

    for page in english_pages:
        print(f" - {page}")

    print("\n===== TRANSLATING SITE =====")

    warm_cache(cache, overrides)

    for page in english_pages:
        process_page(
            page,
            cache,
            overrides
        )

    save_cache(cache)

    print("\n===== TRANSLATION COMPLETE =====")
    print(f"Pages scanned: {len(english_pages)}")
    print(f"Cache entries: {len(cache)}")
    print(
        "This run: "
        f"{STATS['override']} overrides, "
        f"{STATS['cache']} cache hits, "
        f"{STATS['api']} API translations"
    )
    print(f"Chinese output directory: {DIST_DIRECTORY / 'zh-cn'}")


if __name__ == "__main__":
    main()