import {
    FORUM_SUBJECTS,
    getPost,
    listComments,
    addComment,
    deleteComment,
    deletePost,
    toggleReaction,
    isReacted,
    reportTarget,
    renderMarkdown,
    sanitizeSvg,
    formatDate,
    initials,
    REPORT_REASONS,
    ForumError,
} from "../lib/forum.js";
import { supabase, isSupabaseConfigured } from "../lib/supabase.js";

const root = document.querySelector("[data-forum-post]");
const article = root?.querySelector("[data-post-article]");
const commentsEl = root?.querySelector("[data-post-comments]");

if (root && article && commentsEl) {
    const subject = root.dataset.subject;
    const base = root.dataset.base || `/${subject}/forum/`;
    const config = FORUM_SUBJECTS[subject] ?? { label: subject };
    const postId = new URLSearchParams(location.search).get("id");

    const state = {
        post: null,
        comments: [],
        user: null,
        liked: false,
        hearted: false,
        replyTo: null,
        busy: false,
    };

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, (c) => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
        }[c]));
    }

    function signInLink() {
        const next = encodeURIComponent(location.pathname + location.search);
        return `/login/?next=${next}`;
    }

    function avatarMarkup(person, small = false) {
        const klass = small ? "forum-avatar forum-avatar--small" : "forum-avatar";
        if (person.author_avatar) {
            return `<img class="${klass}" src="${escapeHtml(person.author_avatar)}" alt="" loading="lazy" />`;
        }
        return `<span class="${klass}" aria-hidden="true">${escapeHtml(initials(person.author_name))}</span>`;
    }

    function notice(text, variant = "error") {
        const box = document.createElement("div");
        box.className = variant === "error" ? "forum-error" : "forum-notice";
        box.textContent = text;
        box.style.margin = "14px 0";
        article.before(box);
        setTimeout(() => box.remove(), 5200);
    }

    function renderPost() {
        const post = state.post;
        const bodyHtml = renderMarkdown(post.body);
        const drawing = post.drawing_svg ? sanitizeSvg(post.drawing_svg) : "";
        const isAuthor = state.user && state.user.id === post.author_id;

        article.innerHTML = `
            <header class="forum-post__header">
                <p class="eyebrow">${escapeHtml(config.label)} forum</p>
                <h1>${escapeHtml(post.title)}</h1>
                <div class="forum-post__byline">
                    ${avatarMarkup({ author_name: post.author_name, author_avatar: post.author_avatar }, true)}
                    <span>${escapeHtml(post.author_name || "Member")}</span>
                    <span aria-hidden="true">·</span>
                    <time datetime="${escapeHtml(post.created_at)}">${escapeHtml(formatDate(post.created_at))}</time>
                    ${post.drawing_svg ? '<span aria-hidden="true">·</span><span>includes a drawing</span>' : ""}
                </div>
            </header>

            ${bodyHtml.trim() ? `<div class="forum-post__body">${bodyHtml}</div>` : ""}
            ${drawing ? `<figure class="forum-post__drawing">${drawing}</figure>` : ""}

            <div class="forum-actions">
                <button type="button" class="forum-action" data-action="like" aria-pressed="${state.liked}">
                    ♥ <span data-like-label>${state.liked ? "Liked" : "Like"}</span>
                    <span data-like-count>${post.like_count ?? 0}</span>
                </button>

                <button type="button" class="forum-action" data-action="heart" aria-pressed="${state.hearted}">
                    ❤ <span data-heart-label>${state.hearted ? "Saved" : "Save"}</span>
                    <span data-heart-count>${post.heart_count ?? 0}</span>
                </button>

                <button type="button" class="forum-action" data-action="share">Copy link</button>

                ${
                    isAuthor
                        ? '<button type="button" class="forum-action forum-action--danger" data-action="delete">Delete</button>'
                        : '<button type="button" class="forum-action forum-action--danger" data-action="report">Report</button>'
                }
            </div>
        `;

        article.querySelector('[data-action="like"]')?.addEventListener("click", () => react("forum_likes"));
        article.querySelector('[data-action="heart"]')?.addEventListener("click", () => react("forum_hearts"));
        article.querySelector('[data-action="share"]')?.addEventListener("click", share);
        article.querySelector('[data-action="report"]')?.addEventListener("click", () => openReport("post", post.id));
        article.querySelector('[data-action="delete"]')?.addEventListener("click", removePost);
    }

    async function react(table) {
        if (!state.user) {
            location.href = signInLink();
            return;
        }
        if (state.busy) return;
        state.busy = true;

        try {
            const active = await toggleReaction(table, postId);
            if (table === "forum_likes") {
                state.liked = active;
                state.post.like_count = Math.max(0, (state.post.like_count ?? 0) + (active ? 1 : -1));
            } else {
                state.hearted = active;
                state.post.heart_count = Math.max(0, (state.post.heart_count ?? 0) + (active ? 1 : -1));
            }
            renderPost();
        } catch (error) {
            notice(error instanceof ForumError ? error.message : "Unable to save your reaction.");
        } finally {
            state.busy = false;
        }
    }

    async function share() {
        try {
            await navigator.clipboard.writeText(location.href);
            notice("Link copied to your clipboard.", "notice");
        } catch {
            window.prompt("Copy this link:", location.href);
        }
    }

    async function removePost() {
        if (!window.confirm("Delete this discussion? Comments and reactions will be removed too.")) return;
        try {
            await deletePost(postId);
            location.href = base;
        } catch (error) {
            notice(error instanceof ForumError ? error.message : "Unable to delete this discussion.");
        }
    }

    // ---------------------------------------------------------
    // Reports
    // ---------------------------------------------------------
    function openReport(targetType, targetId) {
        if (!state.user) {
            location.href = signInLink();
            return;
        }

        const dialog = document.createElement("dialog");
        dialog.className = "report-dialog";
        dialog.innerHTML = `
            <form method="dialog">
                <h2>Report this ${targetType}</h2>
                <div class="forum-field">
                    <span>Why are you reporting it?</span>
                    ${REPORT_REASONS.map(
                        (reason, index) => `
                        <label>
                            <input type="radio" name="reason" value="${escapeHtml(reason)}" ${index === 0 ? "checked" : ""} />
                            <span>${escapeHtml(reason)}</span>
                        </label>`
                    ).join("")}
                </div>
                <label class="forum-field">
                    <span>Details (optional)</span>
                    <textarea class="forum-textarea" name="details" maxlength="800" placeholder="Anything the moderators should know?"></textarea>
                </label>
                <div class="report-dialog__actions">
                    <button type="button" class="forum-button forum-button--ghost" data-cancel>Cancel</button>
                    <button type="submit" class="forum-button" value="submit">Send report</button>
                </div>
            </form>
        `;

        dialog.querySelector("[data-cancel]").addEventListener("click", () => dialog.close());
        dialog.querySelector("form").addEventListener("submit", async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const reason = form.querySelector('input[name="reason"]:checked')?.value || "";
            const details = form.querySelector('textarea[name="details"]').value.trim();
            const fullReason = details ? `${reason} — ${details}` : reason;

            try {
                await reportTarget({ targetType, targetId, reason: fullReason });
                dialog.close();
                notice("Thank you. Your report has been sent to the moderators.", "notice");
            } catch (error) {
                dialog.querySelector("form").insertAdjacentHTML(
                    "afterbegin",
                    `<div class="forum-error">${escapeHtml(error instanceof ForumError ? error.message : "Unable to send this report.")}</div>`
                );
            }
        });

        dialog.addEventListener("close", () => dialog.remove());
        document.body.append(dialog);
        dialog.showModal();
    }

    // ---------------------------------------------------------
    // Comments
    // ---------------------------------------------------------
    function commentMarkup(comment, isReply = false) {
        const mine = state.user && state.user.id === comment.author_id;
        return `
            <div class="comment ${isReply ? "comment--reply" : ""}" data-comment-id="${comment.id}">
                ${avatarMarkup(comment, true)}
                <div>
                    <div class="comment__head">
                        <span class="comment__name">${escapeHtml(comment.author_name || "Member")}</span>
                        <span class="comment__time">${escapeHtml(formatDate(comment.created_at))}</span>
                    </div>
                    <div class="comment__body">${renderMarkdown(comment.body)}</div>
                    <div class="comment__actions">
                        ${!isReply ? `<button type="button" data-reply="${comment.id}">Reply</button>` : ""}
                        ${mine ? `<button type="button" data-delete-comment="${comment.id}">Delete</button>` : ""}
                        <button type="button" data-report-comment="${comment.id}">Report</button>
                    </div>
                    <div data-reply-slot="${comment.id}"></div>
                </div>
            </div>
        `;
    }

    function renderComments() {
        const top = state.comments.filter((comment) => !comment.parent_id);
        const replies = state.comments.filter((comment) => comment.parent_id);

        commentsEl.innerHTML = `
            <h2>Comments (${state.comments.length})</h2>
            <div data-comment-list>
                ${
                    top.length === 0
                        ? '<p class="forum-hint">No comments yet. Add the first one.</p>'
                        : top
                              .map(
                                  (comment) =>
                                      commentMarkup(comment) +
                                      replies
                                          .filter((reply) => reply.parent_id === comment.id)
                                          .map((reply) => commentMarkup(reply, true))
                                          .join("")
                              )
                              .join("")
                }
            </div>

            ${
                state.user
                    ? `<form class="comment-composer" data-comment-form>
                           <textarea class="forum-textarea" name="body" rows="3" maxlength="5000" placeholder="Add to the discussion…"></textarea>
                           <div class="editor-actions">
                               <button type="submit" class="forum-button forum-button--small">Post comment</button>
                           </div>
                       </form>`
                    : `<div class="forum-signin-banner">
                           <p>Sign in to comment, react, or start your own discussion.</p>
                           <a class="forum-button forum-button--small" href="${signInLink()}">Sign in</a>
                       </div>`
            }
        `;

        commentsEl.querySelector("[data-comment-form]")?.addEventListener("submit", async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const body = form.querySelector('textarea[name="body"]').value;
            if (!body.trim()) return;

            const button = form.querySelector("button[type='submit']");
            button.disabled = true;

            try {
                const comment = await addComment({ postId, body });
                state.comments.push(comment);
                renderComments();
            } catch (error) {
                notice(error instanceof ForumError ? error.message : "Unable to post this comment.");
                button.disabled = false;
            }
        });

        commentsEl.querySelectorAll("[data-reply]").forEach((button) => {
            button.addEventListener("click", () => {
                if (!state.user) {
                    location.href = signInLink();
                    return;
                }
                const slot = commentsEl.querySelector(`[data-reply-slot="${button.dataset.reply}"]`);
                if (!slot || slot.firstChild) {
                    slot.innerHTML = "";
                    return;
                }

                const form = document.createElement("form");
                form.className = "reply-box";
                form.innerHTML = `
                    <textarea class="forum-textarea" rows="2" maxlength="5000" placeholder="Write a reply…"></textarea>
                    <div class="editor-actions">
                        <button type="submit" class="forum-button forum-button--small">Reply</button>
                    </div>
                `;
                form.addEventListener("submit", async (event) => {
                    event.preventDefault();
                    const text = form.querySelector("textarea").value;
                    if (!text.trim()) return;

                    try {
                        const comment = await addComment({ postId, body: text, parentId: button.dataset.reply });
                        state.comments.push(comment);
                        renderComments();
                    } catch (error) {
                        notice(error instanceof ForumError ? error.message : "Unable to post this reply.");
                    }
                });
                slot.append(form);
                form.querySelector("textarea").focus();
            });
        });

        commentsEl.querySelectorAll("[data-delete-comment]").forEach((button) => {
            button.addEventListener("click", async () => {
                if (!window.confirm("Delete this comment?")) return;
                try {
                    await deleteComment(button.dataset.deleteComment);
                    state.comments = state.comments.filter((comment) => comment.id !== button.dataset.deleteComment);
                    renderComments();
                } catch (error) {
                    notice(error instanceof ForumError ? error.message : "Unable to delete this comment.");
                }
            });
        });

        commentsEl.querySelectorAll("[data-report-comment]").forEach((button) => {
            button.addEventListener("click", () => openReport("comment", button.dataset.reportComment));
        });
    }

    // ---------------------------------------------------------
    // Boot
    // ---------------------------------------------------------
    async function refreshUser() {
        if (!isSupabaseConfigured || !supabase) return;
        const { data } = await supabase.auth.getUser();
        state.user = data?.user ?? null;
    }

    async function boot() {
        if (!postId) {
            article.innerHTML = '<div class="forum-empty"><strong>Discussion not found.</strong><p>This link is missing a discussion id.</p></div>';
            return;
        }

        try {
            await refreshUser();
            const post = await getPost(postId);

            if (!post || post.subject !== subject) {
                article.innerHTML = '<div class="forum-empty"><strong>Discussion not found.</strong><p>It may have been deleted, or it belongs to another forum.</p></div>';
                return;
            }

            state.post = post;

            if (state.user) {
                const [liked, hearted] = await Promise.all([
                    isReacted("forum_likes", postId),
                    isReacted("forum_hearts", postId),
                ]);
                state.liked = liked;
                state.hearted = hearted;
            }

            renderPost();

            state.comments = await listComments(postId);
            renderComments();
        } catch (error) {
            console.error(error);
            article.innerHTML = `<div class="forum-empty"><strong>Unable to load this discussion.</strong><p>${escapeHtml(
                error instanceof ForumError ? error.message : "Please refresh and try again."
            )}</p></div>`;
        }
    }

    boot();

    if (isSupabaseConfigured && supabase) {
        supabase.auth.onAuthStateChange(() => {
            // Defer: Supabase warns against touching the client inside the callback.
            setTimeout(async () => {
                await refreshUser();
                if (state.post) renderPost();
                renderComments();
            }, 0);
        });
    }
}
