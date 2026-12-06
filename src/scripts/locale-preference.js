/**
 * Keeps the site on the language the reader picked.
 *
 * The Chinese build lives under /zh-cn, so "staying Chinese" means
 * rewriting every navigation into that prefix. Two sources are trusted,
 * in this order:
 *
 *   1. the signed-in account's `language_preference` (the global choice
 *      that should win on every login),
 *   2. the last locale this browser used (so a choice made while logged in
 *      still holds for the rest of the session, and guests who pick a
 *      language keep it).
 *
 * Changing the language in Settings writes both, then reloads the
 * matching page.
 */

import { supabase, isSupabaseConfigured } from "../lib/supabase.js";

export const LOCALE_STORAGE_KEY = "antemundane:locale";
export const SUPPORTED_LOCALES = ["en", "zh-cn"];

const CHINESE_PREFIX = "/zh-cn";

export function localeFromPathname(pathname) {
    const path = pathname || "/";

    return path === CHINESE_PREFIX || path.startsWith(`${CHINESE_PREFIX}/`)
        ? "zh-cn"
        : "en";
}

export function localizePath(pathname, locale) {
    const path = pathname || "/";
    const bare =
        localeFromPathname(path) === "zh-cn"
            ? path.slice(CHINESE_PREFIX.length) || "/"
            : path;

    if (locale !== "zh-cn") {
        return bare || "/";
    }

    return bare === "/" ? `${CHINESE_PREFIX}/` : `${CHINESE_PREFIX}${bare}`;
}

export function readStoredLocale() {
    try {
        const value = window.localStorage.getItem(LOCALE_STORAGE_KEY);

        return SUPPORTED_LOCALES.includes(value) ? value : null;
    } catch (error) {
        return null;
    }
}

export function storeLocale(locale) {
    if (!SUPPORTED_LOCALES.includes(locale)) return;

    try {
        window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch (error) {
        /* Private mode: the preference still lives in the account. */
    }
}

/** Normalises anything a profile may hold into a supported locale. */
export function normalizeLocale(value) {
    const raw = String(value || "").trim().toLowerCase();

    if (
        raw === "zh" ||
        raw === "cn" ||
        raw === "zh-cn" ||
        raw === "zh-hans" ||
        raw === "chinese" ||
        raw === "simplified chinese"
    ) {
        return "zh-cn";
    }

    if (raw === "en" || raw === "en-us" || raw === "en-gb" || raw === "english") {
        return "en";
    }

    return null;
}

export function goToLocale(locale) {
    if (typeof window === "undefined") return false;

    const target = `${localizePath(window.location.pathname, locale)}${window.location.search}${window.location.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;

    if (target === current) return false;

    window.location.replace(target);

    return true;
}

function applyUserPreference(user) {
    const preferred = normalizeLocale(user?.user_metadata?.language_preference);

    if (preferred) {
        storeLocale(preferred);

        return goToLocale(preferred);
    }

    const stored = readStoredLocale();

    if (stored) {
        return goToLocale(stored);
    }

    const pageLocale = localeFromPathname(window.location.pathname);
    storeLocale(pageLocale);

    return false;
}

function syncGuest() {
    const stored = readStoredLocale();

    if (stored) {
        goToLocale(stored);
    }
}

if (typeof window !== "undefined") {
    const pageLocale = localeFromPathname(window.location.pathname);

    // A guest who lands on a language page keeps that language.
    if (!readStoredLocale()) {
        storeLocale(pageLocale);
    }

    if (isSupabaseConfigured && supabase) {
        supabase.auth
            .getSession()
            .then(({ data }) => {
                if (data?.session?.user) {
                    applyUserPreference(data.session.user);
                } else {
                    syncGuest();
                }
            })
            .catch(() => {
                syncGuest();
            });

        supabase.auth.onAuthStateChange((event, session) => {
            if (session?.user) {
                applyUserPreference(session.user);
            }
        });
    } else {
        syncGuest();
    }
}
