import {
    FORUM_SUBJECTS,
    listPosts,
    getCurrentUser,
    plainExcerpt,
    loadForumTranslations,
    localizedPost,
    formatDate,
    initials,
    forumBase,
    hasViewCounter,
    ForumError,
} from "../lib/forum.js";
import { t, moreLabel, emptyBoard, href, localizeTree } from "../lib/forum-i18n.js";
import { supabase, isSupabaseConfigured } from "../lib/supabase.js";

const board = document.querySelector("[data-forum-board]");
const listEl = board?.querySelector("[data-forum-list]");
const moreBtn = board?.querySelector("[data-forum-more]");
const messageEl = board?.querySelector("[data-forum-message]");
const guestBanner = board?.querySelector("[data-forum-guest]");
const signinLink = board?.querySelector("[data-forum-signin]");
const newLink = board?.querySelector("[data-forum-new]");
const savedLink = board?.querySelector("[data-forum-saved]");
const searchForm = board?.querySelector("[data-forum-search]");
const searchInput = board?.querySelector("[data-forum-search] input");

const PAGE_SIZE = 12;

if (board && listEl) {
    const subject = board.dataset.subject;
    const base = forumBase(subject);
    const config = FORUM_SUBJECTS[subject] ?? { label: subject, accent: "#a45d36" };

    const state = {
        sort: "new",
        offset: 0,
        total: 0,
        loading: false,
        user: null,
        translations: null,
        search: new URLSearchParams(window.location.search).get("q") || "",
    };

    const ICONS = {
        like: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 10.5v10h10.2a2.2 2.2 0 0 0 2.1-1.6l1.6-6.1a2.2 2.2 0 0 0-2.1-2.8H13l1.1-3.6A2.2 2.2 0 0 0 12 3.8L7 10.5Z"/><path d="M3.5 10.5h3.5v10H3.5z"/></svg>',
        heart: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 1 0-7.8 7.8l1.1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8Z"/></svg>',
        comment: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M21 12a8 8 0 0 1-8 8H7l-4 3v-6.5A8 8 0 1 1 21 12Z"/></svg>',
        drawing: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m3 21 4-1 11-11a2.1 2.1 0 0 0-3-3L4 17l-1 4Z"/></svg>',
    };

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, (character) => {
            switch (character) {
                case "&": return "&amp;";
                case "<": return "&lt;";
                case ">": return "&gt;";
                case '"': return "&quot;";
                default: return "&#39;";
            }
        });
    }

    function showMessage(text, variant = "error") {
        if (!messageEl) return;
        messageEl.innerHTML = text
            ? `<div class="${variant === "error" ? "forum-error" : "forum-notice"}">${escapeHtml(text)}</div>`
            : "";
    }

    function describeError(error) {
        if (error instanceof ForumError) return error.message;
        const text = error?.message || "";
        if (error?.code === "42P01" || /does not exist|schema cache/i.test(text)) {
            return t("The forum database has not been created yet. Run docs/supabase-forum.sql in the Supabase SQL editor, then refresh.");
        }
        return text || t("Something went wrong. Please try again.");
    }

    function avatarMarkup(post, small = false) {
        const klass = small ? "forum-avatar forum-avatar--small" : "forum-avatar";
        if (post.author_avatar) {
            return `<img class="${klass}" src="${escapeHtml(post.author_avatar)}" alt="" loading="lazy" />`;
        }
        return `<span class="${klass}" aria-hidden="true">${escapeHtml(initials(post.author_name))}</span>`;
    }

    function cardMarkup(rawPost) {
        const post = localizedPost(rawPost, state.translations);
        const excerpt = plainExcerpt(post.body, 230);
        const href = `${base}post/?id=${encodeURIComponent(post.id)}`;
        const drawingChip = post.drawing_svg
            ? `<span class="forum-stat" title="${t("Includes a drawing")}">${ICONS.drawing} ${t("drawing")}</span>`
            : "";

        return `
            <article class="forum-card">
                <div class="forum-card__vote">
                    ${avatarMarkup(post)}
                    <span title="${t("Likes")}">${ICONS.like} ${post.like_count ?? 0}</span>
                </div>
                <div>
                    <h3 class="forum-card__title">
                        <a class="forum-card__link" href="${href}">${escapeHtml(post.title)}</a>
                    </h3>
                    ${excerpt ? `<p class="forum-card__excerpt">${escapeHtml(excerpt)}</p>` : ""}
                    <div class="forum-card__meta">
                        <a class="forum-card__author" href="/people/?id=${encodeURIComponent(post.author_id)}">${escapeHtml(post.author_name || t("Member"))}</a>
                        <span>${escapeHtml(formatDate(post.created_at))}</span>
                        <span class="forum-card__stats">
                            ${drawingChip}
                            <span class="forum-stat">${ICONS.heart} ${post.heart_count ?? 0}</span>
                            <span class="forum-stat">${ICONS.comment} ${post.comment_count ?? 0}</span>
                        </span>
                    </div>
                </div>
            </article>
        `;
    }

    function emptyMarkup() {
        if (state.search) {
            return `
                <div class="forum-empty">
                    <strong>${escapeHtml(t("No discussions match your search."))}</strong>
                    ${escapeHtml(t("Try a different phrase, or clear the search to see every discussion."))}
                </div>
            `;
        }
        const empty = emptyBoard(config.label);
        return `
            <div class="forum-empty">
                <strong>${escapeHtml(empty.title)}</strong>
                ${escapeHtml(empty.body)}
            </div>
        `;
    }

    async function load({ append = false } = {}) {
        if (state.loading) return;
        state.loading = true;
        moreBtn?.setAttribute("disabled", "true");

        if (!append) {
            listEl.innerHTML = `<p class="forum-loading">${t("Loading discussions…")}</p>`;
        }

        try {
            const { posts, total } = await listPosts(subject, {
                sort: state.sort,
                limit: PAGE_SIZE,
                offset: state.offset,
                search: state.search,
            });

            state.total = total;
            state.translations = await loadForumTranslations();

            if (!append) listEl.innerHTML = "";

            if (posts.length === 0 && state.offset === 0) {
                listEl.innerHTML = emptyMarkup();
            } else {
                listEl.insertAdjacentHTML("beforeend", posts.map(cardMarkup).join(""));
            }

            state.offset += posts.length;

            if (moreBtn) {
                const hasMore = state.offset < state.total;
                moreBtn.hidden = !hasMore;
                moreBtn.textContent = moreLabel(state.total - state.offset);
            }

            showMessage("");
        } catch (error) {
            console.error(error);
            if (!append) listEl.innerHTML = "";
            showMessage(describeError(error));
        } finally {
            state.loading = false;
            moreBtn?.removeAttribute("disabled");
        }
    }

    function bindSort() {
        board.querySelectorAll("[data-sort]").forEach((button) => {
            button.addEventListener("click", () => {
                if (button.dataset.sort === state.sort) return;
                state.sort = button.dataset.sort;
                state.offset = 0;
                board.querySelectorAll("[data-sort]").forEach((other) => {
                    other.setAttribute("aria-pressed", String(other === button));
                });
                load();
            });
        });
    }

    function updateGuestUi() {
        // Only guests see the sign-in banner; signed-in members get the
        // normal "Start a discussion" button.
        if (guestBanner) guestBanner.hidden = Boolean(state.user);

        const next = encodeURIComponent(`${base}new/`);
        if (signinLink) signinLink.href = href(`/login/?next=${next}`);
        if (savedLink) savedLink.href = `${base}saved/`;
        if (newLink) {
            newLink.hidden = !state.user;
            newLink.href = state.user ? `${base}new/` : href(`/login/?next=${next}`);
            newLink.textContent = t("Start a discussion");
        }
    }

    let userSeq = 0;
    async function refreshUser() {
        const seq = ++userSeq;
        const user = await getCurrentUser();
        // A later check may have finished first; never let a stale result
        // overwrite it (this is what left the guest banner visible after
        // signing in).
        if (seq !== userSeq) return;
        state.user = user;
        updateGuestUi();
    }

    function applySearch(term, { push = false } = {}) {
        state.search = term;
        state.offset = 0;

        const params = new URLSearchParams(window.location.search);
        if (term) params.set("q", term);
        else params.delete("q");
        const next = `${window.location.pathname}${params.toString() ? `?${params}` : ""}`;
        window.history[push ? "pushState" : "replaceState"]({}, "", next);

        load();
    }

    function bindSearch() {
        if (!searchForm || !searchInput) return;

        searchInput.value = state.search;
        let timer = 0;

        searchInput.addEventListener("input", () => {
            clearTimeout(timer);
            const term = searchInput.value.trim();
            timer = setTimeout(() => applySearch(term), 320);
        });

        searchForm.addEventListener("submit", (event) => {
            event.preventDefault();
            clearTimeout(timer);
            applySearch(searchInput.value.trim(), { push: true });
        });
    }

    moreBtn?.addEventListener("click", () => load({ append: true }));
    localizeTree(board);
    // The view counter lives behind an optional migration; hide its sort
    // until the first list call proves the column exists.
    if (hasViewCounter() === false) {
        const viewsButton = board.querySelector('[data-sort="views"]');
        if (viewsButton) viewsButton.hidden = true;
    }
    bindSort();
    bindSearch();

    if (isSupabaseConfigured && supabase) {
        supabase.auth.onAuthStateChange(() => {
            // Defer: Supabase warns against touching the client inside the callback.
            setTimeout(() => refreshUser(), 0);
        });
    }

    refreshUser();
    load().then(() => {
        const views = board.querySelector('[data-sort="views"]');
        if (views && hasViewCounter() === false) views.hidden = true;
    });
}
