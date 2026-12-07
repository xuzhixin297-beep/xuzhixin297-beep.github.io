/**
 * Checks the sign-up prompt rules:
 *  - it opens by itself once, and never again after the visitor closes it;
 *  - "Sign in to ..." links still open it on demand;
 *  - only same-site `?next=` targets are honoured.
 *
 * Run with: npm run verify:auth-prompt
 */
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";

const sourcePath = resolve("src/scripts/auth-modal.js");
const source = readFileSync(sourcePath, "utf8");

// The real module talks to Supabase. Swap in a stub that reports "no session"
// so the modal renders without network access.
const stubSource = source
    .replace(
        'import { registerAccount } from "../lib/signup.js";',
        "const registerAccount = async () => ({});",
    )
    .replace(
        'import { supabase, isSupabaseConfigured } from "../lib/supabase.js";',
        `const supabase = {
            auth: {
                onAuthStateChange() {},
                async getUser() {
                    return { data: { user: null }, error: null };
                },
                async signInWithPassword() {
                    return { data: { user: null }, error: null };
                },
            },
        };
        const isSupabaseConfigured = true;`,
    );

const tempPath = resolve("tools/.auth-modal.test.mjs");
writeFileSync(tempPath, stubSource, "utf8");

// jsdom gives every window its own storage; a real browser shares it across
// pages, which is exactly what this rule relies on.
const sharedStorage = (() => {
    const map = new Map();

    return {
        getItem: (key) => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => map.set(key, String(value)),
        removeItem: (key) => map.delete(key),
        clear: () => map.clear(),
    };
})();

function setupDom(url = "https://www.anteimudane.com/physics/forum/") {
    const dom = new JSDOM("<!doctype html><html><body></body></html>", { url });

    Object.defineProperty(dom.window, "localStorage", {
        value: sharedStorage,
        configurable: true,
    });

    globalThis.window = dom.window;
    globalThis.document = dom.window.document;
    globalThis.Element = dom.window.Element;
    globalThis.Event = dom.window.Event;
    globalThis.MouseEvent = dom.window.MouseEvent;
    globalThis.URL = dom.window.URL;

    return dom;
}

let version = 0;
async function loadModule() {
    version += 1;

    return import(`${pathToFileURL(tempPath).href}?v=${version}`);
}

const modal = () => document.getElementById("auth-modal-overlay");
const results = [];

function check(name, fn) {
    try {
        fn();
        results.push(`PASS  ${name}`);
    } catch (error) {
        results.push(`FAIL  ${name}: ${error.message}`);
        process.exitCode = 1;
    }
}

async function waitTick() {
    await new Promise((resolve) => setTimeout(resolve, 30));
}

// A first-time visitor gets the prompt.
{
    const dom = setupDom();

    await loadModule();
    await waitTick();

    assert.ok(modal(), "modal should open on first visit");

    // The close button marks the prompt as dismissed.
    const close = document.querySelector(".auth-modal-close");

    close.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
}

check("closing the prompt records the dismissal", () => {
    assert.equal(window.localStorage.getItem("antemundane:auth-prompt-dismissed"), "1");
});

// A later page load must stay quiet even though the visitor is still a guest.
{
    setupDom("https://www.anteimudane.com/mathematics/forum/");

    await loadModule();
    await waitTick();
}

check("dismissed visitors do not get the prompt again", () => {
    assert.equal(modal(), null);
});

// Gated links carry ?next=, and clicking one must open the prompt instead of
// navigating away.
{
    const dom = setupDom();
    const module = await loadModule();

    module.markAuthPromptDismissed();

    const link = document.createElement("a");

    link.href = "/login/?next=%2Fphysics%2Fforum%2Fnew%2F";
    link.textContent = "Sign in to post";
    document.body.append(link);

    const event = new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });

    link.dispatchEvent(event);
    await waitTick();

    check("gated link opens the prompt", () => {
        assert.equal(event.defaultPrevented, true);
        assert.ok(modal(), "modal should be open");
    });
}

// Plain "Sign in" links (no next) keep the dedicated page.
{
    const dom = setupDom();
    const module = await loadModule();

    module.markAuthPromptDismissed();
    modal()?.remove();

    const link = document.createElement("a");

    link.href = "/login/";
    document.body.append(link);

    const event = new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });

    link.dispatchEvent(event);

    check("plain sign-in link is left alone", () => {
        assert.equal(event.defaultPrevented, false);
    });
}

// An off-site ?next= must not be followed.
{
    const dom = setupDom();
    const module = await loadModule();

    module.markAuthPromptDismissed();
    modal()?.remove();

    const link = document.createElement("a");

    link.href = "/login/?next=%2F%2Fevil.example%2Fsteal";
    document.body.append(link);

    const event = new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });

    link.dispatchEvent(event);

    check("off-site next target is ignored", () => {
        assert.equal(event.defaultPrevented, false);
    });
}

rmSync(tempPath, { force: true });
console.log(results.join("\n"));
console.log(`\n${results.filter((line) => line.startsWith("PASS")).length}/${results.length} checks passed`);
