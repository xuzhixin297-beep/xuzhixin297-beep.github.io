import { marked } from "marked";
import DOMPurify from "dompurify";
import katex from "katex";
import { supabase, isSupabaseConfigured } from "./supabase.js";

// One shared forum engine, three isolated boards.
export const FORUM_SUBJECTS = {
    physics: {
        label: "Physics",
        href: "/physics/forum/",
        accent: "#5b8dd6",
    },
    mathematics: {
        label: "Mathematics",
        href: "/mathematics/forum/",
        accent: "#a45d36",
    },
    philosophy: {
        label: "Philosophy",
        href: "/philosophy/forum/",
        accent: "#7c9a6a",
    },
};

export class ForumError extends Error {}

function client() {
    if (!isSupabaseConfigured || !supabase) {
        throw new ForumError(
            "The forum is not connected yet. Supabase is not configured for this site."
        );
    }
    return supabase;
}

function wrap(error, fallback) {
    if (error instanceof ForumError) return error;
    const message = error?.message || fallback;
    return new ForumError(message);
}

export async function getCurrentUser() {
    if (!isSupabaseConfigured || !supabase) return null;
    const { data } = await supabase.auth.getUser();
    return data?.user ?? null;
}

// ---------------------------------------------------------------
// Posts
// ---------------------------------------------------------------
export async function listPosts(subject, { sort = "new", limit = 12, offset = 0 } = {}) {
    const order =
        sort === "liked"
            ? [{ column: "like_count", ascending: false }, { column: "created_at", ascending: false }]
            : [{ column: "created_at", ascending: false }];

    let query = client()
        .from("forum_posts")
        .select(
            "id,subject,author_id,author_name,author_avatar,title,body,drawing_svg,like_count,heart_count,comment_count,created_at",
            { count: "exact" }
        )
        .eq("subject", subject)
        .eq("is_hidden", false);

    for (const rule of order) {
        query = query.order(rule.column, { ascending: rule.ascending });
    }

    const { data, error, count } = await query.range(offset, offset + limit - 1);
    if (error) throw wrap(error, "Unable to load discussions.");
    return { posts: data ?? [], total: count ?? 0 };
}

export async function getPost(postId) {
    const { data, error } = await client()
        .from("forum_posts")
        .select("*")
        .eq("id", postId)
        .maybeSingle();
    if (error) throw wrap(error, "Unable to load this discussion.");
    return data;
}

export async function createPost({ subject, title, body, drawingSvg = null }) {
    const user = await getCurrentUser();
    if (!user) throw new ForumError("Sign in to start a discussion.");

    const payload = {
        subject,
        author_id: user.id,
        title: String(title || "").trim(),
        body: String(body || ""),
        drawing_svg: drawingSvg || null,
    };

    if (!payload.title) throw new ForumError("Give your discussion a title.");
    if (!payload.body.trim() && !payload.drawing_svg) {
        throw new ForumError("Write something, or attach a drawing.");
    }

    const { data, error } = await client()
        .from("forum_posts")
        .insert(payload)
        .select("id")
        .single();
    if (error) throw wrap(error, "Unable to publish this discussion.");
    return data.id;
}

export async function deletePost(postId) {
    const { error } = await client().from("forum_posts").delete().eq("id", postId);
    if (error) throw wrap(error, "Unable to delete this discussion.");
}

// ---------------------------------------------------------------
// Comments
// ---------------------------------------------------------------
export async function listComments(postId) {
    const { data, error } = await client()
        .from("forum_comments")
        .select("id,post_id,parent_id,author_id,author_name,author_avatar,body,created_at")
        .eq("post_id", postId)
        .order("created_at", { ascending: true });
    if (error) throw wrap(error, "Unable to load comments.");
    return data ?? [];
}

export async function addComment({ postId, body, parentId = null }) {
    const user = await getCurrentUser();
    if (!user) throw new ForumError("Sign in to join the discussion.");

    const text = String(body || "").trim();
    if (!text) throw new ForumError("Write a comment first.");
    if (text.length > 5000) throw new ForumError("Comments are limited to 5000 characters.");

    const { data, error } = await client()
        .from("forum_comments")
        .insert({
            post_id: postId,
            parent_id: parentId,
            author_id: user.id,
            body: text,
        })
        .select("id,parent_id,author_id,author_name,author_avatar,body,created_at")
        .single();
    if (error) throw wrap(error, "Unable to post this comment.");
    return data;
}

export async function deleteComment(commentId) {
    const { error } = await client().from("forum_comments").delete().eq("id", commentId);
    if (error) throw wrap(error, "Unable to delete this comment.");
}

// ---------------------------------------------------------------
// Reactions: like + heart (bookmark). One row per member.
// ---------------------------------------------------------------
export async function listMyReactions(postIds) {
    const user = await getCurrentUser();
    if (!user || postIds.length === 0) {
        return { likes: new Set(), hearts: new Set() };
    }

    const [likes, hearts] = await Promise.all([
        client().from("forum_likes").select("post_id").eq("user_id", user.id).in("post_id", postIds),
        client().from("forum_hearts").select("post_id").eq("user_id", user.id).in("post_id", postIds),
    ]);

    return {
        likes: new Set((likes.data ?? []).map((row) => row.post_id)),
        hearts: new Set((hearts.data ?? []).map((row) => row.post_id)),
    };
}

export async function isReacted(table, postId) {
    const user = await getCurrentUser();
    if (!user) return false;
    const { data } = await client()
        .from(table)
        .select("post_id")
        .eq("post_id", postId)
        .eq("user_id", user.id)
        .maybeSingle();
    return Boolean(data);
}

export async function toggleReaction(table, postId) {
    if (table !== "forum_likes" && table !== "forum_hearts") {
        throw new ForumError("Unknown reaction.");
    }

    const user = await getCurrentUser();
    if (!user) throw new ForumError("Sign in to react to discussions.");

    const existing = await isReacted(table, postId);
    const query = client().from(table);

    const { error } = existing
        ? await query.delete().eq("post_id", postId).eq("user_id", user.id)
        : await query.insert({ post_id: postId, user_id: user.id });

    if (error) throw wrap(error, "Unable to save your reaction.");
    return !existing;
}

// ---------------------------------------------------------------
// Reports
// ---------------------------------------------------------------
export const REPORT_REASONS = [
    "Spam or advertising",
    "Harassment or personal attack",
    "Hate speech",
    "Misinformation presented as fact",
    "Off-topic content",
    "Other",
];

export async function reportTarget({ targetType, targetId, reason }) {
    const user = await getCurrentUser();
    if (!user) throw new ForumError("Sign in to report content.");

    const text = String(reason || "").trim();
    if (text.length < 3) throw new ForumError("Tell us what is wrong with this content.");

    const { error } = await client().from("forum_reports").insert({
        target_type: targetType,
        target_id: targetId,
        reporter_id: user.id,
        reason: text,
    });

    if (error) {
        if (error.code === "23505") {
            throw new ForumError("You have already reported this. Thank you.");
        }
        throw wrap(error, "Unable to send this report.");
    }
}

// ---------------------------------------------------------------
// Rendering: Markdown + LaTeX, sanitised.
// ---------------------------------------------------------------
const MATH_PATTERN = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<![\\$])\$(?!\$)[^$\n]+?\$)/g;

export function renderMarkdown(source) {
    const text = String(source ?? "");
    const math = [];

    const protectedText = text.replace(MATH_PATTERN, (expression) => {
        math.push(expression);
        return `@@ANTEMATH${math.length - 1}@@`;
    });

    let html = marked.parse(protectedText, { breaks: true, gfm: true });
    html = DOMPurify.sanitize(html, { ADD_ATTR: ["target", "rel"] });

    html = html.replace(/@@ANTEMATH(\d+)@@/g, (_match, index) => {
        const raw = math[Number(index)] ?? "";
        const display = raw.startsWith("$$") || raw.startsWith("\\[");
        const expression = raw.startsWith("$$") || raw.startsWith("\\[")
            ? raw.slice(2, -2)
            : raw.startsWith("$")
              ? raw.slice(1, -1)
              : raw.startsWith("\\(")
                ? raw.slice(2, -2)
                : raw;

        try {
            return katex.renderToString(expression, {
                displayMode: display,
                throwOnError: false,
                strict: "ignore",
                trust: false,
            });
        } catch {
            return escapeHtml(raw);
        }
    });

    return html;
}

export function sanitizeSvg(svg) {
    if (!svg) return "";
    return DOMPurify.sanitize(String(svg), {
        USE_PROFILES: { svg: true, svgFilters: true },
    });
}

export function plainExcerpt(source, limit = 220) {
    const text = String(source ?? "")
        .replace(MATH_PATTERN, " ")
        .replace(/```[\s\S]*?```/g, " ")
        .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
        .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/[#>*_~`|]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    if (text.length <= limit) return text;
    return `${text.slice(0, limit).trimEnd()}…`;
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => {
        switch (character) {
            case "&": return "&amp;";
            case "<": return "&lt;";
            case ">": return "&gt;";
            case '"': return "&quot;";
            default: return "&#39;";
        }
    });
}

export function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

export function initials(name) {
    const text = String(name || "?").trim();
    return text.slice(0, 1).toUpperCase() || "?";
}
