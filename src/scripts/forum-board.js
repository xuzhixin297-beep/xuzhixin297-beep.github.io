import {
    FORUM_SUBJECTS,
    listPosts,
    getCurrentUser,
    plainExcerpt,
    formatDate,
    initials,
    ForumError,
} from "../lib/forum.js";
import { supabase, isSupabaseConfigured } from "../lib/supabase.js";

const board = document.querySelector("[data-forum-board]");
const listEl = board?.querySelector("[data-forum-list]");
const moreBtn = board?.querySelector("[data-forum-more]");
const messageEl = board?.querySelector("[data-forum-message]");
const guestBanner = board?.querySelector("[data-forum-guest]");
const signinLink = board?.querySelector("[data-forum-signin]");
const newLink = board?.querySelector("[data-forum-new]");

const PAGE_SIZE = 12;

if (board && listEl) {
    const subject = board.dataset.subject;
    const base = board.dataset.base || `/${subject}/forum/`;
    const config = FORUM_SUBJECTS[subject] ?? { label: subject, accent: "#a45d36" };

    const state = {
        sort: "new",
        offset: 0,
        total: 0,
        loading: false,
        user: null,
    };

    const ICONS = {
        like: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 1 0-7.8 7.8l1.1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8Z"/></svg>',
        heart: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 3h12a2 2 0 0 1 2 2v16l-8-5-8 5V5a2 2 0 0 1 2-2Z"/></svg>',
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
            return "The forum database has not been created yet. Run docs/supabase-forum.sql in the Supabase SQL editor, then refresh.";
        }
        return text || "Something went wrong. Please try again.";
    }

    function avatarMarkup(post, small = false) {
        const klass = small ? "forum-avatar forum-avatar--small" : "forum-avatar";
        if (post.author_avatar) {
            return `<img class="${klass}" src="${escapeHtml(post.author_avatar)}" alt="" loading="lazy" />`;
        }
        return `<span class="${klass}" aria-hidden="true">${escapeHtml(initials(post.author_name))}</span>`;
    }

    function cardMarkup(post) {
        const excerpt = plainExcerpt(post.body, 230);
        const href = `${base}post/?id=${encodeURIComponent(post.id)}`;
        const drawingChip = post.drawing_svg
            ? `<span class="forum-stat" title="Includes a drawing">${ICONS.drawing} drawing</span>`
            : "";

        return `
            <a class="forum-card" href="${href}">
                <div class="forum-card__vote">
                    ${avatarMarkup(post)}
                    <span title="Likes">${ICONS.like} ${post.like_count ?? 0}</span>
                </div>
                <div>
                    <h3 class="forum-card__title">${escapeHtml(post.title)}</h3>
                    ${excerpt ? `<p class="forum-card__excerpt">${escapeHtml(excerpt)}</p>` : ""}
                    <div class="forum-card__meta">
                        <span class="forum-card__author">${escapeHtml(post.author_name || "Member")}</span>
                        <span>${escapeHtml(formatDate(post.created_at))}</span>
                        <span class="forum-card__stats">
                            ${drawingChip}
                            <span class="forum-stat">${ICONS.heart} ${post.heart_count ?? 0}</span>
                            <span class="forum-stat">${ICONS.comment} ${post.comment_count ?? 0}</span>
                        </span>
                    </div>
                </div>
            </a>
        `;
    }

    function emptyMarkup() {
        return `
            <div class="forum-empty">
                <strong>No discussions yet.</strong>
                Be the first to open a ${escapeHtml(config.label.toLowerCase())} conversation.
            </div>
        `;
    }

    async function load({ append = false } = {}) {
        if (state.loading) return;
        state.loading = true;
        moreBtn?.setAttribute("disabled", "true");

        if (!append) {
            listEl.innerHTML = '<p class="forum-loading">Loading discussions…</p>';
        }

        try {
            const { posts, total } = await listPosts(subject, {
                sort: state.sort,
                limit: PAGE_SIZE,
                offset: state.offset,
            });

            state.total = total;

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
                moreBtn.textContent = `Load more (${state.total - state.offset} remaining)`;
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
        if (!guestBanner) return;
        const next = encodeURIComponent(`${base}new/`);
        guestBanner.hidden = Boolean(state.user);
        if (signinLink) signinLink.href = `/login/?next=${next}`;
        if (newLink) {
            newLink.href = state.user ? `${base}new/` : `/login/?next=${next}`;
            newLink.textContent = state.user ? "Start a discussion" : "Sign in to post";
        }
    }

    async function refreshUser() {
        state.user = await getCurrentUser();
        updateGuestUi();
    }

    moreBtn?.addEventListener("click", () => load({ append: true }));
    bindSort();
    refreshUser();
    load();

    if (isSupabaseConfigured && supabase) {
        supabase.auth.onAuthStateChange(() => {
            // Defer: Supabase warns against touching the client inside the callback.
            setTimeout(() => refreshUser(), 0);
        });
    }
}
