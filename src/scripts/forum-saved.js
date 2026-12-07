import {
    listSavedPosts,
    getCurrentUser,
    plainExcerpt,
    loadForumTranslations,
    localizedPost,
    formatDate,
    initials,
    forumBase,
    toggleReaction,
    ForumError,
} from "../lib/forum.js";
import { t, href } from "../lib/forum-i18n.js";
import { supabase, isSupabaseConfigured } from "../lib/supabase.js";

const page = document.querySelector("[data-forum-saved-page]");
const listEl = page?.querySelector("[data-saved-list]");
const messageEl = page?.querySelector("[data-saved-message]");
const gate = page?.querySelector("[data-saved-gate]");
const signinLink = page?.querySelector("[data-saved-signin]");

if (page && listEl) {
    const subject = page.dataset.subject;
    const base = forumBase(subject);

    const state = { user: null, translations: null, loaded: false };

    const ICONS = {
        like: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 10.5v10h10.2a2.2 2.2 0 0 0 2.1-1.6l1.6-6.1a2.2 2.2 0 0 0-2.1-2.8H13l1.1-3.6A2.2 2.2 0 0 0 12 3.8L7 10.5Z"/><path d="M3.5 10.5h3.5v10H3.5z"/></svg>',
        heart: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 1 0-7.8 7.8l1.1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8Z"/></svg>',
        comment: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M21 12a8 8 0 0 1-8 8H7l-4 3v-6.5A8 8 0 1 1 21 12Z"/></svg>',
        remove: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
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

    function cardMarkup(rawPost) {
        const post = localizedPost(rawPost, state.translations);
        const excerpt = plainExcerpt(post.body, 200);
        const initialsMarkup = post.author_avatar
            ? `<img class="forum-avatar" src="${escapeHtml(post.author_avatar)}" alt="" loading="lazy" />`
            : `<span class="forum-avatar" aria-hidden="true">${escapeHtml(initials(post.author_name))}</span>`;

        return `
            <article class="forum-saved-card">
                <a class="forum-card" href="${base}post/?id=${encodeURIComponent(post.id)}">
                    <div class="forum-card__vote">
                        ${initialsMarkup}
                        <span title="${t("Likes")}">${ICONS.like} ${post.like_count ?? 0}</span>
                    </div>
                    <div>
                        <h3 class="forum-card__title">${escapeHtml(post.title)}</h3>
                        ${excerpt ? `<p class="forum-card__excerpt">${escapeHtml(excerpt)}</p>` : ""}
                        <div class="forum-card__meta">
                            <span class="forum-card__author">${escapeHtml(post.author_name || t("Member"))}</span>
                            <span>${escapeHtml(formatDate(post.created_at))}</span>
                            <span class="forum-card__stats">
                                <span class="forum-stat">${ICONS.heart} ${post.heart_count ?? 0}</span>
                                <span class="forum-stat">${ICONS.comment} ${post.comment_count ?? 0}</span>
                            </span>
                        </div>
                    </div>
                </a>
                <button
                    type="button"
                    class="forum-saved-card__remove"
                    data-remove-saved="${escapeHtml(post.id)}"
                    title="${escapeHtml(t("Remove from saved"))}"
                    aria-label="${escapeHtml(t("Remove from saved"))}"
                >${ICONS.remove}</button>
            </article>
        `;
    }

    function notice(text) {
        if (!messageEl) return;
        messageEl.innerHTML = text ? `<div class="forum-error">${escapeHtml(text)}</div>` : "";
    }

    function emptyMarkup() {
        return `
            <div class="forum-empty">
                <strong>${escapeHtml(t("You have not saved any discussions yet."))}</strong>
                ${escapeHtml(t("Tap Save on any discussion to keep it here."))}
            </div>
        `;
    }

    async function removeSaved(button) {
        const id = button?.dataset?.removeSaved;

        if (!id || button.disabled) return;

        button.disabled = true;

        try {
            await toggleReaction("forum_hearts", id);
            button.closest(".forum-saved-card")?.remove();
            notice("");

            if (!listEl.querySelector(".forum-saved-card")) {
                listEl.innerHTML = emptyMarkup();
            }
        } catch (error) {
            console.error(error);
            button.disabled = false;
            notice(error instanceof ForumError ? error.message : t("Something went wrong. Please try again."));
        }
    }

    listEl.addEventListener("click", (event) => {
        const button = event.target.closest("[data-remove-saved]");

        if (!button) return;

        event.preventDefault();
        removeSaved(button);
    });

    async function load() {
        if (!state.user) {
            if (gate) gate.hidden = false;
            listEl.innerHTML = "";
            return;
        }

        if (gate) gate.hidden = true;

        if (!state.loaded) {
            listEl.innerHTML = `<p class="forum-loading">${t("Loading discussions...")}</p>`;
        }

        try {
            const { posts } = await listSavedPosts(subject);
            state.translations = await loadForumTranslations();
            state.loaded = true;

            if (posts.length === 0) {
                listEl.innerHTML = emptyMarkup();
                return;
            }

            listEl.innerHTML = posts.map(cardMarkup).join("");
            notice("");
        } catch (error) {
            console.error(error);
            listEl.innerHTML = "";
            notice(error instanceof ForumError ? error.message : t("Something went wrong. Please try again."));
        }
    }

    let userSeq = 0;
    async function refreshUser() {
        const seq = ++userSeq;
        const user = await getCurrentUser();
        if (seq !== userSeq) return;

        const changed = user?.id !== state.user?.id;
        state.user = user;
        if (signinLink) signinLink.href = href(`/login/?next=${encodeURIComponent(window.location.pathname)}`);
        if (changed) load();
    }

    if (isSupabaseConfigured && supabase) {
        supabase.auth.onAuthStateChange(() => {
            setTimeout(() => refreshUser(), 0);
        });
    }

    refreshUser();
}
