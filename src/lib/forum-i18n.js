/**
 * Minimal client-side dictionary for the parts of the forum that are rendered
 * by JavaScript. Chinese pages are produced by the post-build translator,
 * which only rewrites static HTML — strings created in the browser have to be
 * localised here.
 */

const ZH = {
    "Start a discussion": "发起讨论",
    "Sign in to post": "登录后发帖",
    "Loading discussions…": "正在加载讨论…",
    "No discussions yet.": "还没有讨论。",
    "Be the first to open a conversation here.": "成为第一个在这里发起讨论的人。",
    "Something went wrong. Please try again.": "出了点问题，请重试。",
    "The forum database has not been created yet. Run docs/supabase-forum.sql in the Supabase SQL editor, then refresh.":
        "论坛数据表还没有创建。请在 Supabase 的 SQL Editor 里执行 docs/supabase-forum.sql，然后刷新。",
    "Load more": "加载更多",
    "Save changes": "保存修改",
    "Saving...": "正在保存…",
    "Search titles and posts": "搜索标题与正文",
    "Search discussions": "搜索讨论",
    "No discussions match your search.": "没有匹配的讨论。",
    "Try a different phrase, or clear the search to see every discussion.": "换个关键词试试，或清空搜索以查看全部讨论。",
    "Your saved discussions": "我收藏的讨论",
    "Sign in to see the discussions you saved.": "登录后可以查看你收藏的讨论。",
    "You have not saved any discussions yet.": "你还没有收藏任何讨论。",
    "Tap Save on any discussion to keep it here.": "在任意讨论里点击「收藏」，它就会出现在这里。",
    "This discussion could not be found.": "找不到这篇讨论。",
    "Unable to load this discussion.": "无法加载这篇讨论。",
    "Unable to save your changes.": "保存修改失败。",
    "Edit": "编辑",
    "Includes a drawing": "含手绘图",
    drawing: "手绘图",
    Likes: "点赞",
    Member: "成员",
    Like: "点赞",
    Liked: "已赞",
    Newest: "最新发布",
    "Most liked": "最多点赞",
    "Most commented": "最多评论",
    "Most viewed": "最多浏览",
    "Recently edited": "最近编辑",
    Save: "收藏",
    Saved: "已收藏",
    "Copy link": "复制链接",
    Delete: "删除",
    Report: "举报",
    Comment: "评论",
    "Post comment": "发表评论",
    Reply: "回复",
    Cancel: "取消",
    Submit: "提交",
    "Send report": "提交举报",
    "Sign in": "登录",
    "Sign in to comment, react, or start your own discussion.": "登录后即可评论、点赞或发起讨论。",
    "You need an account to publish. Reading stays open to everyone.": "发布需要账号，阅读对所有人开放。",
    "Sign in before publishing.": "请先登录再发布。",
    "Give your discussion a title.": "请给讨论起一个标题。",
    "Write something, or attach a drawing.": "写点内容，或者附上一张手绘图。",
    "Publishing…": "发布中…",
    "Publish discussion": "发布讨论",
    "Unable to publish this discussion.": "发布失败，请重试。",
    "Unable to save your reaction.": "操作失败，请重试。",
    "Link copied to your clipboard.": "链接已复制到剪贴板。",
    "Copy this link:": "复制此链接：",
    "Delete this discussion? Comments and reactions will be removed too.":
        "删除这篇讨论？评论和点赞也会一并删除。",
    "Unable to delete this discussion.": "删除失败，请重试。",
    "Delete this comment?": "删除这条评论？",
    "Unable to delete this comment.": "删除失败，请重试。",
    "Unable to post your comment.": "评论发布失败，请重试。",
    "Discussion not found.": "找不到这篇讨论。",
    "It may have been deleted, or it belongs to another forum.":
        "它可能已被删除，或者属于另一个论坛。",
    "This link is missing a discussion id.": "链接里缺少讨论编号。",
    "Unable to load this discussion.": "无法加载这篇讨论。",
    "Please refresh and try again.": "请刷新后重试。",
    "Anything the moderators should know?": "还有什么需要告诉管理员的？",
    "Report this post": "举报此帖",
    "Report this comment": "举报此评论",
    "You have already reported this. Thank you.": "你已经举报过了，谢谢。",
    "Thank you. A moderator will review this.": "谢谢，管理员会处理这条举报。",
    "Sign in to reply.": "登录后回复。",
    "Write a comment…": "写下评论…",
    "Write a reply…": "写下回复…",
    "No comments yet.": "还没有评论。",
    "Be the first to comment.": "成为第一个评论的人。",
    "Comments": "评论",
    "Draft not published yet": "草稿，尚未发布",
    "Drawing attached": "已附上手绘图",
    forum: "论坛",
    "includes a drawing": "含手绘图",
    "Why are you reporting it?": "举报原因",
    "Details (optional)": "补充说明（可选）",
    "Unable to send this report.": "举报发送失败，请重试。",
    "Thank you. Your report has been sent to the moderators.": "谢谢，举报已提交给管理员。",
    "Add to the discussion…": "加入讨论…",
    "No comments yet. Add the first one.": "还没有评论，来写第一条吧。",
    "Machine translation": "机器翻译",
};

const REASONS_ZH = {
    "Spam or advertising": "垃圾信息或广告",
    "Harassment or hate speech": "骚扰或仇恨言论",
    "Misinformation": "错误信息",
    "Off-topic": "与主题无关",
    "Plagiarism": "抄袭",
    "Something else": "其他",
};

export function isChinesePage() {
    return (
        typeof window !== "undefined" &&
        /^\/zh-cn(\/|$)/.test(window.location.pathname)
    );
}

/**
 * Prefixes a site path with /zh-cn when the reader is on the Chinese build.
 * JavaScript-authored links bypass the post-build HTML translator, so they
 * have to be localised here.
 */
export function href(path) {
    if (!path || !path.startsWith("/")) return path;

    return isChinesePage() ? `/zh-cn${path}` : path;
}

export function t(text) {
    if (!isChinesePage()) return text;
    return ZH[text] ?? text;
}

export function reasonLabel(reason) {
    if (!isChinesePage()) return reason;
    return REASONS_ZH[reason] ?? reason;
}

export function moreLabel(remaining) {
    if (!isChinesePage()) {
        return `Load more (${remaining} remaining)`;
    }
    return `加载更多（还有 ${remaining} 篇）`;
}

export function emptyBoard(label) {
    if (isChinesePage()) {
        return {
            title: "还没有讨论。",
            body: `成为第一个在这里发起${label}讨论的人。`,
        };
    }
    return {
        title: "No discussions yet.",
        body: `Be the first to open a ${label.toLowerCase()} conversation.`,
    };
}

export function wordLabel(total, characters) {
    if (isChinesePage()) {
        return `${total} 个词${characters ? ` · ${characters} 个字符` : ""}`;
    }
    return `${total} ${total === 1 ? "word" : "words"}${characters ? ` · ${characters} characters` : ""}`;
}

/**
 * Translate markup that was authored in English but rendered inside the
 * browser (toolbars, option lists, dialog labels). Elements opt in with
 * data-i18n (text content) or data-i18n-title (title + aria-label).
 */
export function localizeTree(root) {
    if (!root || !isChinesePage()) return;

    root.querySelectorAll("[data-i18n]").forEach((element) => {
        const key = element.dataset.i18n;
        if (!key) return;
        element.textContent = t(key);
    });

    root.querySelectorAll("[data-i18n-title]").forEach((element) => {
        const key = element.dataset.i18nTitle;
        if (!key) return;
        const label = t(key);
        element.title = label;
        if (element.hasAttribute("aria-label")) {
            element.setAttribute("aria-label", label);
        }
    });

    root.querySelectorAll("[data-i18n-placeholder]").forEach((element) => {
        const key = element.dataset.i18nPlaceholder;
        if (!key) return;
        element.placeholder = t(key);
    });
}
