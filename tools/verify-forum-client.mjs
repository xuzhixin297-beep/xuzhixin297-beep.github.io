import fs from "node:fs";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

const CASES = [
    {
        name: "physics board renders posts",
        html: "dist/physics/forum/index.html",
        script: "/src/scripts/forum-board.js",
        url: "https://anteimudane.com/physics/forum/",
        assert: (document) => {
            const cards = document.querySelectorAll("[data-forum-list] .forum-card");
            if (!cards.length) return "no .forum-card rendered";
            if (document.querySelector("[data-forum-list] .forum-loading")) return "loading placeholder still present";
            return null;
        },
    },
    {
        name: "chinese board links authors under /zh-cn",
        html: "dist/physics/forum/index.html",
        script: "/src/scripts/forum-board.js",
        url: "https://anteimudane.com/zh-cn/physics/forum/",
        assert: (document) => {
            const link = document.querySelector(".forum-card__author");
            if (!link) return "no author link rendered";
            const target = link.getAttribute("href") || "";
            return target.startsWith("/zh-cn/people/?id=") ? null : `author link was ${target}`;
        },
    },
    {
        name: "saved page loads without crashing",        html: "dist/physics/forum/saved/index.html",
        script: "/src/scripts/forum-saved.js",
        url: "https://anteimudane.com/physics/forum/saved/",
        assert: (document) => (document.querySelector("[data-forum-posts] .forum-loading") ? "still loading" : null),
    },
    {
        name: "post page renders a discussion",
        html: "dist/physics/forum/post/index.html",
        script: "/src/scripts/forum-post.js",
        url: "https://anteimudane.com/physics/forum/post/?id=5fced01e-2983-426e-8c8d-63f8770a5006",
        assert: (document) => {
            const title = document.querySelector(".forum-post__header h1");
            if (!title || !title.textContent.trim()) return "post title not rendered";
            if (document.querySelector(".forum-loading")) return "loading placeholder still present";
            return null;
        },
    },
    {
        name: "composer page boots",
        html: "dist/physics/forum/new/index.html",
        script: "/src/scripts/forum-composer.js",
        url: "https://anteimudane.com/physics/forum/new/",
        assert: (document) =>
            document.querySelector("[data-forum-compose]")?.querySelector("textarea") ? null : "composer textarea missing",
    },
];

const nativeFetch = globalThis.fetch;
globalThis.fetch = (...args) => nativeFetch(...args);

let failures = 0;

for (const testCase of CASES) {
    if (!fs.existsSync(testCase.html)) {
        console.log(`SKIP  ${testCase.name} (missing ${testCase.html})`);
        continue;
    }
    const dom = new JSDOM(fs.readFileSync(testCase.html, "utf8"), {
        url: testCase.url,
        pretendToBeVisual: true,
        runScripts: "outside-only",
    });
    const { window } = dom;
    const errors = [];
    window.addEventListener("error", (event) => errors.push(String(event.error?.stack || event.message)));
    window.addEventListener("unhandledrejection", (event) => errors.push(String(event.reason?.stack || event.reason)));

    for (const key of ["window", "document", "navigator", "localStorage", "location", "history", "HTMLElement", "Node", "Event", "CustomEvent", "FormData", "requestAnimationFrame", "getComputedStyle", "sessionStorage"]) {
        try {
            globalThis[key] = window[key];
        } catch {}
    }

    const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
    let importError = null;
    try {
        await server.ssrLoadModule(testCase.script);
    } catch (error) {
        importError = error?.stack || String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
    await server.close();

    const problem = importError || errors[0] || testCase.assert(window.document);
    if (problem) {
        failures += 1;
        console.log(`FAIL  ${testCase.name}\n        ${String(problem).split("\n")[0]}`);
    } else {
        console.log(`PASS  ${testCase.name}`);
    }
    window.close();
}

if (failures) {
    console.log(`\n${failures} forum client check(s) failed`);
    process.exit(1);
}
console.log("\nAll forum client checks passed");
process.exit(0);
