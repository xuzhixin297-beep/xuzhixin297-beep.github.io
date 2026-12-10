/**
 * Build-time reader for approved journal submissions.
 *
 * The public site is static, so approved pieces are baked into the build from
 * the `public_journal` view. The hourly deploy job rebuilds the site, which is
 * what makes a newly approved submission appear without a manual deploy.
 *
 * Any failure (missing table, offline build) degrades to "no community pieces"
 * instead of breaking the build.
 */

const SUPABASE_URL =
    import.meta.env?.PUBLIC_SUPABASE_URL || "https://semhucbyrqvtljmqfyxd.supabase.co";
const SUPABASE_ANON_KEY =
    import.meta.env?.PUBLIC_SUPABASE_ANON_KEY ||
    "sb_publishable_3vwq3MqylGke5M8BuyZ0Pw_O0ZcZBem";

const FIELDS = "id,section,title,abstract,author_id,author_name,author_avatar,published_at";

function headers() {
    return {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        Accept: "application/json",
    };
}

export async function fetchPublishedSubmissions(limit = 60) {
    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/public_journal?select=${FIELDS}&order=published_at.desc&limit=${limit}`,
            { headers: headers() }
        );
        if (!response.ok) return [];
        const rows = await response.json();
        return Array.isArray(rows) ? rows : [];
    } catch {
        return [];
    }
}

export async function fetchPublishedSubmission(id) {
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
    try {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/public_journal?select=${FIELDS},body&id=eq.${encodeURIComponent(id)}&limit=1`,
            { headers: headers() }
        );
        if (!response.ok) return null;
        const rows = await response.json();
        return Array.isArray(rows) && rows.length ? rows[0] : null;
    } catch {
        return null;
    }
}
