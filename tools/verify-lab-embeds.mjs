// Offline: node tools/verify-lab-embeds.mjs (no dist, backend, or lab page needed).
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { embedLabLinks } from "../src/lib/lab-embeds.js";

const origin = "https://anteimudane.com";
const path = "/mathematics/math-lab/";
const hashFor = text => "#lab=" + encodeURIComponent(JSON.stringify({version: 1, drafts: [{rows: [{text}]}, {}]}));
const hash = hashFor("sin(x)*a+π");
const link = origin + path + hash;
const { window } = new JSDOM(`<!doctype html>
    <div class="markdown-content"><p>${link}</p></div>
    <div class="article-content"><p><a href="/zh-cn${path}${hash}">Example</a></p></div>
    <aside><p>${link}</p></aside>
    <div data-forum-compose data-subject="mathematics"><form data-composer>
        <textarea data-body></textarea><span data-counter></span><span data-composer-status></span><div data-preview></div>
    </form></div>
    <div data-forum-post data-subject="mathematics"><article data-post-article></article><section data-post-comments></section></div>`,
    { url: origin + "/journal/essays/example/?id=example" });
for (const key of ["window", "document", "location", "Node", "HTMLElement"]) globalThis[key] = window[key];
const $ = selector => document.querySelector(selector);
function checkFrame(root, prefix = "", label = /Math Lab/) {
    assert.equal(root.querySelectorAll("iframe").length, 1);
    const frame = root.querySelector("iframe");
    assert.equal(frame.src, origin + prefix + path + "?embed=1" + hash);
    assert.equal(frame.getAttribute("loading"), "lazy");
    assert.match(frame.title, label);
    const open = root.querySelector("figcaption a");
    assert.equal(open.href, origin + prefix + path + hash);
    assert.match(open.textContent, label);
    assert.equal(open.target, "_blank");
    assert.ok(open.relList.contains("noopener"));
}
await import("../src/scripts/article-labs.js");
checkFrame($(".markdown-content"));
checkFrame($(".article-content"), "/zh-cn");
assert.equal($("aside iframe"), null);
console.log("PASS article and essay: text and linked URLs, both paths, lazy frame and full-page link");

const root = document.createElement("div");
for (const value of ["https://other.test" + path + hash, "//anteimudane.com" + path + hash,
    origin + ":8080" + path + hash, "/elsewhere/" + hash, path + "?x=1" + hash, path + "#lab=%EE",
    path + "#lab=", path + "#lab=%7B%7D", path + hash + "#more", path + hashFor("a".repeat(16000)),
    path + hashFor("中".repeat(6000))]) {
    root.innerHTML = "<p><a>Example</a></p>";
    root.querySelector("a").setAttribute("href", value);
    const before = root.innerHTML;
    embedLabLinks(root);
    assert.equal(root.innerHTML, before);
}
root.innerHTML = `<p>See <a href="${link}">Example</a></p><p><code>${link}</code></p><pre>${link}</pre>`;
const before = root.innerHTML;
embedLabLinks(root);
assert.equal(root.innerHTML, before);
root.innerHTML = `<p>${link}</p>`.repeat(4);
embedLabLinks(root);
embedLabLinks(root);
assert.equal(root.querySelectorAll("iframe").length, 3);
assert.equal(root.querySelector("p").textContent, link);
console.log("PASS rejected addresses, encoded and decoded length, malformed data, inline/code preservation and cap");

window.history.replaceState(null, "", "/zh-cn/mathematics/forum/post/?id=example");
const body = `**Example**\n\n${link}\n\n<iframe src="https://other.test/"></iframe>`;
// Substitute only data access; use real forum Markdown, sanitization and page scripts.
globalThis.fetch = async () => { throw new Error("Unexpected network request in offline test"); };
const server = await createServer({
    server: { middlewareMode: true }, appType: "custom", logLevel: "error",
    plugins: [{
        name: "offline-forum-data",
        enforce: "pre",
        resolveId(id) {
            if (id === "../lib/forum.js") return "\0fixture-forum";
            if (id.endsWith("/supabase.js")) return "\0fixture-client";
        },
        load(id) {
            if (id === "\0fixture-client") return "export const supabase = null, isSupabaseConfigured = false;";
            if (id === "\0fixture-forum") return `export * from '/src/lib/forum.js';
                export const getPost = async () => ({title: 'Example', subject: 'mathematics', body: ${JSON.stringify(body)}, created_at: '2026-01-01'});
                export const loadForumTranslations = async () => null, listComments = async () => [];`;
        },
    }],
});
try {
    await server.ssrLoadModule("/src/scripts/forum-composer.js");
    $("[data-body]").value = body;
    $("[data-body]").dispatchEvent(new window.Event("input"));
    await server.ssrLoadModule("/src/scripts/forum-post.js");
    await new Promise(resolve => setTimeout(resolve, 250));
    for (const selector of ["[data-preview]", ".forum-post__body"]) {
        assert.ok($(selector), `${selector}: ${$("[data-post-article]").textContent}`);
        checkFrame($(selector), "", /数学实验室/);
        assert.equal($(selector + " strong").textContent, "Example");
    }
    assert.equal($("[data-body]").value, body);
    console.log("PASS real composer input and post render with offline data: Chinese labels, sanitized Markdown, original draft preserved");
} finally {
    await server.close();
    window.close();
}
