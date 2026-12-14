import {
    createPost,
    updatePost,
    getPost,
    getCurrentUser,
    renderMarkdown,
    sanitizeSvg,
    forumBase,
    ForumError,
} from "../lib/forum.js";
import { embedLabLinks } from "../lib/lab-embeds.js";
import { supabase, isSupabaseConfigured } from "../lib/supabase.js";
import { t, localizeTree, wordLabel, href } from "../lib/forum-i18n.js";

const page = document.querySelector("[data-forum-compose]");
const form = document.querySelector("[data-composer]");

if (page && form) {
    const subject = page.dataset.subject;
    const base = forumBase(subject);
    const mode = page.dataset.mode === "edit" ? "edit" : "create";
    const postId = new URLSearchParams(window.location.search).get("id");

    const titleInput = form.querySelector("[data-title]");
    localizeTree(form);

    const bodyInput = form.querySelector("[data-body]");
    const preview = form.querySelector("[data-preview]");
    const counter = form.querySelector("[data-counter]");
    const statusEl = form.querySelector("[data-composer-status]");
    const messageEl = form.querySelector("[data-composer-message]");
    const gate = form.querySelector("[data-composer-gate]");
    const gateLink = form.querySelector("[data-composer-signin]");
    const cancelLink = form.querySelector("[data-composer-cancel]");
    const submitBtn = form.querySelector("[data-submit]");
    const drawingPreview = form.querySelector("[data-drawing-preview]");
    const drawingClear = form.querySelector("[data-drawing-clear]");

    const state = {
        user: null,
        drawingSvg: "",
        drawingJson: "",
        submitting: false,
        mode,
        postId,
        loaded: mode !== "edit",
    };

    function setMessage(text, variant = "error") {
        if (!messageEl) return;
        messageEl.innerHTML = text
            ? `<div class="${variant === "error" ? "forum-error" : "forum-notice"}">${text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))}</div>`
            : "";
    }

    // ---------------------------------------------------------
    // Formatting helpers
    // ---------------------------------------------------------
    function wrapSelection(before, after = before) {
        const start = bodyInput.selectionStart;
        const end = bodyInput.selectionEnd;
        const selected = bodyInput.value.slice(start, end);

        bodyInput.setRangeText(before + selected + after, start, end, "select");

        if (start === end) {
            const caret = start + before.length;
            bodyInput.selectionStart = caret;
            bodyInput.selectionEnd = caret;
        }

        bodyInput.focus();
        bodyInput.dispatchEvent(new Event("input"));
    }

    function prefixLines(prefix) {
        const start = bodyInput.selectionStart;
        const end = bodyInput.selectionEnd;
        const value = bodyInput.value;

        const lineStart = value.lastIndexOf("\n", start - 1) + 1;
        const lineEndIndex = value.indexOf("\n", end);
        const lineEnd = lineEndIndex === -1 ? value.length : lineEndIndex;

        const block = value.slice(lineStart, lineEnd) || "";
        const updated = block
            .split("\n")
            .map((line) => (line.startsWith(prefix) ? line.slice(prefix.length) : `${prefix}${line}`))
            .join("\n");

        bodyInput.setRangeText(updated, lineStart, lineEnd, "end");
        bodyInput.focus();
        bodyInput.dispatchEvent(new Event("input"));
    }

    function insertSnippet(snippet, caretOffset = snippet.length) {
        const start = bodyInput.selectionStart;
        const end = bodyInput.selectionEnd;

        bodyInput.setRangeText(snippet, start, end, "end");

        const caret = start + caretOffset;
        bodyInput.selectionStart = caret;
        bodyInput.selectionEnd = caret;
        bodyInput.focus();
        bodyInput.dispatchEvent(new Event("input"));
    }

    function applyInlineStyle(style, tag = "span") {
        wrapSelection(`<${tag} style="${style}">`, `</${tag}>`);
    }

    const commands = {
        h1: () => prefixLines("# "),
        h2: () => prefixLines("## "),
        h3: () => prefixLines("### "),
        bold: () => wrapSelection("**"),
        italic: () => wrapSelection("*"),
        underline: () => wrapSelection("<u>", "</u>"),
        strike: () => wrapSelection("~~"),
        sup: () => wrapSelection("<sup>", "</sup>"),
        sub: () => wrapSelection("<sub>", "</sub>"),
        quote: () => prefixLines("> "),
        ul: () => prefixLines("- "),
        ol: () => prefixLines("1. "),
        code: () => wrapSelection("`"),
        codeblock: () => {
            const start = bodyInput.selectionStart;
            const end = bodyInput.selectionEnd;
            const selected = bodyInput.value.slice(start, end);
            insertSnippet(`\`\`\`\n${selected}\n\`\`\``, 4 + selected.length);
        },
        link: () => {
            const start = bodyInput.selectionStart;
            const end = bodyInput.selectionEnd;
            const selected = bodyInput.value.slice(start, end) || "link text";
            insertSnippet(`[${selected}](https://)`, end - start + 4);
        },
        table: () =>
            insertSnippet("| Column 1 | Column 2 |\n| --- | --- |\n|  |  |\n", 2),
        hr: () => insertSnippet("\n\n---\n\n"),
        formula: () => {
            const start = bodyInput.selectionStart;
            const end = bodyInput.selectionEnd;
            const selected = bodyInput.value.slice(start, end) || "E = mc^2";
            insertSnippet(`$${selected}$`, end - start + 1);
        },
        "formula-block": () => {
            const start = bodyInput.selectionStart;
            const end = bodyInput.selectionEnd;
            const selected = bodyInput.value.slice(start, end) || "\\int_0^1 x^2\\,dx = \\tfrac13";
            insertSnippet(`\n$$\n${selected}\n$$\n`, 4 + selected.length);
        },
        clear: () => {
            const start = bodyInput.selectionStart;
            const end = bodyInput.selectionEnd;
            if (start === end) return;

            const cleaned = bodyInput.value
                .slice(start, end)
                .replace(/<[^>]+>/g, "")
                .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
                .replace(/(\*\*|__|~~|`)/g, "");

            bodyInput.setRangeText(cleaned, start, end, "select");
            bodyInput.focus();
            bodyInput.dispatchEvent(new Event("input"));
        },
    };

    form.querySelectorAll("[data-cmd]").forEach((button) => {
        button.addEventListener("click", () => {
            const action = commands[button.dataset.cmd];
            if (action) action();
        });
    });

    form.querySelectorAll("[data-style]").forEach((select) => {
        select.addEventListener("change", () => {
            const value = select.value;
            select.value = "";
            if (!value) return;

            switch (select.dataset.style) {
                case "font":
                    applyInlineStyle(`font-family: ${value}`);
                    break;
                case "size":
                    applyInlineStyle(`font-size: ${value}`);
                    break;
                case "color":
                    applyInlineStyle(`color: ${value}`);
                    break;
                case "highlight":
                    applyInlineStyle(`background-color: ${value}`);
                    break;
                case "align":
                    applyInlineStyle(`display:block; text-align: ${value}`, "div");
                    break;
                default:
                    break;
            }
        });
    });

    // ---------------------------------------------------------
    // Counter + preview
    // ---------------------------------------------------------
    function updateCounter() {
        const text = bodyInput.value.trim();
        const cjk = (text.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
        const latin = (text.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, " ").match(/[A-Za-z0-9'’-]+/g) || []).length;
        const total = cjk + latin;
        counter.textContent = wordLabel(total, cjk ? text.length : 0);
    }

    let previewTimer = null;

    function refreshPreview() {
        clearTimeout(previewTimer);
        previewTimer = setTimeout(() => {
            preview.innerHTML = renderMarkdown(bodyInput.value);
            embedLabLinks(preview);
        }, 180);
    }

    // The preview is always visible next to the textarea, so it simply
    // re-renders on every keystroke (debounced).
    bodyInput.addEventListener("input", () => {
        updateCounter();
        refreshPreview();
        statusEl.textContent = t("Draft not published yet");
    });

    // ---------------------------------------------------------
    // Drawing integration
    // ---------------------------------------------------------
    function renderDrawing() {
        if (!drawingPreview) return;

        if (!state.drawingSvg) {
            drawingPreview.innerHTML = "";
            if (drawingClear) drawingClear.hidden = true;
            return;
        }

        drawingPreview.innerHTML = sanitizeSvg(state.drawingSvg);
        if (drawingClear) drawingClear.hidden = false;
    }

    window.addEventListener("forum:drawing-saved", (event) => {
        state.drawingSvg = event.detail?.svg || "";
        state.drawingJson = event.detail?.json || "";
        renderDrawing();
        statusEl.textContent = t("Drawing attached");
    });

    drawingClear?.addEventListener("click", () => {
        state.drawingSvg = "";
        state.drawingJson = "";
        renderDrawing();
        statusEl.textContent = "";
    });

    drawingPreview?.addEventListener("dblclick", () => {
        if (!state.drawingJson) return;
        window.dispatchEvent(new CustomEvent("forum:drawing-edit", { detail: { json: state.drawingJson } }));
    });

    // ---------------------------------------------------------
    // Auth gate + submit
    // ---------------------------------------------------------
    let userSeq = 0;
    async function refreshUser() {
        const seq = ++userSeq;
        const user = await getCurrentUser();
        if (seq !== userSeq) return;
        state.user = user;
        const signedIn = Boolean(state.user);

        if (gate) gate.hidden = signedIn;
        if (gateLink) gateLink.href = href(`/login/?next=${encodeURIComponent(location.pathname)}`);
        if (submitBtn) submitBtn.disabled = !signedIn || !state.loaded;
        if (cancelLink) cancelLink.href = base;
    }

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (state.submitting) return;

        if (!state.user) {
            setMessage(t("Sign in before publishing."));
            return;
        }

        const title = titleInput.value.trim();
        const body = bodyInput.value;

        if (!title) {
            setMessage(t("Give your discussion a title."));
            titleInput.focus();
            return;
        }

        if (!body.trim() && !state.drawingSvg) {
            setMessage(t("Write something, or attach a drawing."));
            bodyInput.focus();
            return;
        }

        state.submitting = true;
        submitBtn.disabled = true;
        submitBtn.textContent = state.mode === "edit" ? t("Saving...") : t("Publishing...");
        setMessage("");

        try {
            if (state.mode === "edit") {
                await updatePost(state.postId, {
                    title,
                    body,
                    drawingSvg: state.drawingSvg,
                });
                window.location.href = `${base}post/?id=${encodeURIComponent(state.postId)}`;
                return;
            }

            const id = await createPost({
                subject,
                title,
                body,
                drawingSvg: state.drawingSvg,
            });

            window.location.href = `${base}post/?id=${encodeURIComponent(id)}`;
        } catch (error) {
            console.error(error);
            const fallback = state.mode === "edit" ? "Unable to save your changes." : "Unable to publish this discussion.";
            setMessage(error instanceof ForumError ? error.message : t(fallback));
            state.submitting = false;
            submitBtn.disabled = false;
            submitBtn.textContent = state.mode === "edit" ? t("Save changes") : t("Publish discussion");
        }
    });

    async function loadForEdit() {
        if (state.mode !== "edit") return;

        if (!state.postId) {
            setMessage(t("This discussion could not be found."));
            submitBtn.disabled = true;
            return;
        }

        try {
            const post = await getPost(state.postId);
            if (!post) {
                setMessage(t("This discussion could not be found."));
                submitBtn.disabled = true;
                return;
            }

            titleInput.value = post.title || "";
            bodyInput.value = post.body || "";
            state.drawingSvg = post.drawing_svg || "";
            state.loaded = true;
            if (submitBtn) submitBtn.disabled = !state.user;

            updateCounter();
            refreshPreview();
            renderDrawing();
        } catch (error) {
            console.error(error);
            setMessage(error instanceof ForumError ? error.message : t("Unable to load this discussion."));
            submitBtn.disabled = true;
        }
    }

    updateCounter();
    refreshPreview();
    renderDrawing();
    loadForEdit();

    if (isSupabaseConfigured && supabase) {
        supabase.auth.onAuthStateChange(() => {
            // Defer: Supabase warns against touching the client inside the callback.
            setTimeout(() => refreshUser(), 0);
        });
    }

    refreshUser();
}
