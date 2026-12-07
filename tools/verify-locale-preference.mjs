/**
 * Regression check for the Settings language switch.
 *
 * The reported bug: signed in, switching the site language from 简体中文 to
 * English bounced back to /zh-cn/settings/ within a second. The account's
 * stored language_preference was still "zh-cn", so the page-load script
 * redirected straight back. These assertions replay that path.
 *
 * Run with: npm run verify:locale
 */
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const sourcePath = resolve("src/scripts/locale-preference.js");
const source = readFileSync(sourcePath, "utf8");

// The browser module imports the Supabase client (which needs Astro's
// import.meta.env) and self-runs on load. Keep only the declarations so the
// decision function can be exercised directly.
const head = source.split('if (typeof window !== "undefined") {')[0]
    .replace(
        'import { supabase, isSupabaseConfigured } from "../lib/supabase.js";',
        "const supabase = null;\nconst isSupabaseConfigured = false;",
    );

const tempPath = resolve("tools/.locale-preference.test.mjs");
writeFileSync(tempPath, head, "utf8");

function fakeStorage() {
    const map = new Map();

    return {
        getItem(key) {
            return map.has(key) ? map.get(key) : null;
        },
        setItem(key, value) {
            map.set(key, String(value));
        },
        removeItem(key) {
            map.delete(key);
        },
    };
}

function setupLocation(pathname) {
    const navigations = [];
    const window = {
        localStorage: fakeStorage(),
        location: {
            pathname,
            search: "",
            hash: "",
            replace(target) {
                navigations.push(target);
            },
        },
    };

    globalThis.window = window;
    return { window, navigations };
}
const module = await import(pathToFileURL(tempPath).href);
rmSync(tempPath, { force: true });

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

const zhUser = { user_metadata: { language_preference: "zh-cn" } };

check("path locale detection", () => {
    const { window } = setupLocation("/settings/");
    assert.equal(module.localeFromPathname("/settings/"), "en");
    assert.equal(module.localeFromPathname("/zh-cn/settings/"), "zh-cn");
    assert.equal(module.localeFromPathname("/zh-cn"), "zh-cn");
    assert.ok(window);
});

check("localizePath mirrors the English path", () => {
    setupLocation("/settings/");
    assert.equal(module.localizePath("/settings/", "zh-cn"), "/zh-cn/settings/");
    assert.equal(module.localizePath("/zh-cn/settings/", "en"), "/settings/");
    assert.equal(module.localizePath("/zh-cn/", "en"), "/");
    assert.equal(module.localizePath("/", "zh-cn"), "/zh-cn/");
});

check("account preference still redirects on a fresh browser", () => {
    const { navigations } = setupLocation("/settings/");
    const moved = module.applyUserPreference(zhUser);
    assert.equal(moved, true);
    assert.deepEqual(navigations, ["/zh-cn/settings/"]);
});

check("explicit English pick is not bounced back by the stale account value", () => {
    const { window, navigations } = setupLocation("/settings/");
    window.localStorage.setItem("antemundane:locale-explicit", "en");
    window.localStorage.setItem("antemundane:locale", "en");

    const moved = module.applyUserPreference(zhUser);

    assert.equal(moved, false, "must stay put, not navigate");
    assert.deepEqual(navigations, [], "no redirect may fire");
});

check("explicit English pick survives on a Chinese URL too", () => {
    const { window, navigations } = setupLocation("/zh-cn/settings/");
    window.localStorage.setItem("antemundane:locale-explicit", "en");
    window.localStorage.setItem("antemundane:locale", "en");

    module.applyUserPreference(zhUser);

    assert.deepEqual(navigations, ["/settings/"]);
});

check("matching explicit pick keeps the current page", () => {
    const { window, navigations } = setupLocation("/zh-cn/settings/");
    window.localStorage.setItem("antemundane:locale-explicit", "zh-cn");
    window.localStorage.setItem("antemundane:locale", "zh-cn");

    assert.equal(module.applyUserPreference(zhUser), false);
    assert.deepEqual(navigations, []);
});

check("markExplicitLocale records both keys", () => {
    const { window } = setupLocation("/settings/");
    module.markExplicitLocale("zh-cn");
    assert.equal(window.localStorage.getItem("antemundane:locale-explicit"), "zh-cn");
    assert.equal(window.localStorage.getItem("antemundane:locale"), "zh-cn");
    assert.equal(module.readExplicitLocale(), "zh-cn");
});

check("normalizeLocale accepts profile spellings", () => {
    setupLocation("/");
    for (const value of ["zh", "zh-CN", "Chinese", "zh-hans"]) {
        assert.equal(module.normalizeLocale(value), "zh-cn", value);
    }
    assert.equal(module.normalizeLocale("English"), "en");
    assert.equal(module.normalizeLocale("klingon"), null);
});

console.log(results.join("\n"));
console.log(`\n${results.filter((line) => line.startsWith("PASS")).length}/${results.length} checks passed`);
