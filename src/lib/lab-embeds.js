// Only upgrade standalone share links after Markdown rendering and sanitization.
// The lab remains responsible for validating and restoring the experiment itself.
const paths = ["/mathematics/math-lab/", "/zh-cn/mathematics/math-lab/"];
const maxEmbeds = 3;

function shareTarget(value, origin) {
    if (!value || value.length > 48000) return null;
    const relative = value.startsWith(origin + "/") ? value.slice(origin.length) : value;
    const live = paths.find(path => relative.startsWith(path + '?shared='));
    if (live && /^\?shared=[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(relative.slice(live.length))) {
        return {path:live,hash:relative.slice(live.length)};
    }
    const path = paths.find((path) => relative.startsWith(path + "#lab="));
    if (!path) return null;
    const hash = relative.slice(path.length);
    if (!/^#lab=(?:[\w.!~*'()-]|%[\da-fA-F]{2})+$/.test(hash)) return null;
    try {
        const text = decodeURIComponent(hash.slice(5));
        if (text.length > 16000) return null;
        const state = JSON.parse(text);
        if (state?.version !== 1 || !Array.isArray(state.drafts) || state.drafts.length !== 2) return null;
        return { path, hash };
    } catch {
        return null;
    }
}

export function embedLabLinks(root) {
    if (!root) return;
    const doc = root.ownerDocument;
    const chinese = doc.location.pathname.startsWith("/zh-cn/");
    let count = root.querySelectorAll(":scope > figure.lab-embed").length;
    for (const paragraph of root.querySelectorAll(":scope > p")) {
        if (count >= maxEmbeds) break;
        const nodes = Array.from(paragraph.childNodes).filter(node => node.nodeType !== 3 || node.textContent.trim());
        if (nodes.length !== 1) continue;
        const node = nodes[0];
        const value = node.nodeType === 3 ? node.textContent.trim() : node.matches?.("a[href]") && node.getAttribute("href");
        const target = shareTarget(value, doc.location.origin);
        if (!target) continue;

        const figure = doc.createElement("figure");
        figure.className = "lab-embed";
        const caption = doc.createElement("figcaption");
        const open = doc.createElement("a");
        open.href = target.path + target.hash;
        open.target = "_blank";
        open.rel = "noopener noreferrer";
        open.textContent = chinese ? "在新标签页打开数学实验室 ↗" : "Open Math Lab in a new tab ↗";
        caption.append(open);
        const frame = doc.createElement("iframe");
        frame.title = chinese ? "数学实验室互动实验" : "Interactive Math Lab experiment";
        frame.setAttribute("loading", "lazy");
        frame.src = target.path + "?embed=1" + target.hash.replace(/^\?/, "&");
        figure.append(caption, frame);
        paragraph.replaceWith(figure);
        count++;
    }
}
