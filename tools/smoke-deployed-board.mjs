import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { pathToFileURL } from "node:url";

const BASE = "https://anteimudane.com";
const OUT = path.join(".tmp-deploy-chunks");
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const nativeFetch = globalThis.fetch;

async function download(name) {
    const file = path.join(OUT, name);
    if (fs.existsSync(file)) return;
    const res = await nativeFetch(`${BASE}/_astro/${name}?t=${Date.now()}`);
    const text = await res.text();
    fs.writeFileSync(file, text);
    const deps = [...text.matchAll(/from"\.\/([A-Za-z0-9_.-]+\.js)"/g)].map((m) => m[1]);
    for (const dep of deps) await download(dep);
}

const page = await nativeFetch(`${BASE}/physics/forum/?t=${Date.now()}`).then((r) => r.text());
const chunk = page.match(/\/_astro\/(ForumBoard[^"'\\]+\.js)/)[1];
await download(chunk);
console.log("downloaded", chunk, "and", fs.readdirSync(OUT).length - 1, "deps");

const dom = new JSDOM(page, { url: `${BASE}/physics/forum/`, pretendToBeVisual: true, runScripts: "outside-only" });
const { window } = dom;
const errors = [];
window.addEventListener("error", (e) => errors.push(String(e.error?.stack || e.message)));
for (const key of ["window", "document", "navigator", "localStorage", "location", "history", "HTMLElement", "Node", "Event", "CustomEvent", "FormData", "requestAnimationFrame", "getComputedStyle", "sessionStorage"]) {
    try { globalThis[key] = window[key]; } catch {}
}
globalThis.fetch = (...args) => nativeFetch(...args);

try {
    await import(pathToFileURL(path.resolve(OUT, chunk)).href);
} catch (error) {
    console.log("IMPORT ERROR:", String(error?.stack || error).split("\n").slice(0, 3).join(" | "));
}
await new Promise((r) => setTimeout(r, 6000));
const document = window.document;
console.log("cards:", document.querySelectorAll("[data-forum-list] .forum-card").length);
console.log("loading placeholder:", Boolean(document.querySelector("[data-forum-list] .forum-loading")));
console.log("message:", (document.querySelector("[data-forum-message]")?.textContent || "").trim().slice(0, 120));
console.log("runtime errors:", errors.length ? errors[0].split("\n")[0] : "none");
process.exit(0);
