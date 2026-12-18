import { supabase } from "./supabase.js";

/**
 * Client access to the community tables (friendships and journal submissions).
 *
 * Every function surfaces Supabase errors instead of swallowing them, because
 * the pages need to tell the reader the difference between "nothing here yet"
 * and "the tables from docs/supabase-community.sql have not been created".
 */

function requireClient() {
    if (!supabase) throw new Error("Supabase is not configured on this build.");
    return supabase;
}

async function currentUser() {
    const client = requireClient();
    const { data, error } = await client.auth.getUser();
    if (error) throw error;
    return data?.user ?? null;
}

export function isMissingTable(error) {
    if (!error) return false;
    const code = error.code || "";
    const message = error.message || "";
    return code === "42P01" || code === "PGRST205" || /Could not find the table|does not exist/i.test(message);
}

export const MISSING_TABLES_MESSAGE =
    "The community tables do not exist yet. Run docs/supabase-community.sql in the Supabase SQL editor, then reload this page.";

/* ------------------------------------------------------------------ people */

// Cards can include account metadata missing from the public directory.
function personDetails(person, card) {
    return {
        display_name: card?.display_name || person.display_name,
        avatar_url: card?.avatar_url || person.avatar_url,
        bio: card?.bio || "",
    };
}

export async function searchPeople(query, limit = 8) {
    const client = requireClient();
    const user = await currentUser();
    const normalized = String(query || "").trim();
    if (!user || normalized.length < 2) return [];

    const { data, error } = await client
        .from("public_profiles")
        .select("id,display_name,avatar_url")
        .ilike("display_name", `%${normalized}%`)
        .order("display_name", { ascending: true })
        .limit(limit);
    if (error) throw error;

    const people = (data || []).filter((person) => person.id !== user.id);
    const cards = await getProfileCards(people.map((person) => person.id)).catch(() => new Map());
    return people.map((person) => ({
        ...person,
        userId: person.id,
        status: cards.get(person.id)?.relationship === "friend" ? "accepted" : null,
        ...personDetails(person, cards.get(person.id)),
    }));
}

export async function getProfileCard(userId) {
    const client = requireClient();
    const { data, error } = await client.rpc("profile_card", { target: userId });
    if (error) throw error;
    return data || null;
}

export async function getProfileCards(ids) {
    const client = requireClient();
    const unique = [...new Set((ids || []).filter(Boolean))];
    if (!unique.length) return new Map();
    const { data, error } = await client.rpc("profile_cards", { targets: unique });
    if (error) throw error;
    return new Map((data || []).map((row) => [row.id, row.card]));
}

const DEFAULT_VISIBILITY = {
    bio: "everyone",
    joined: "everyone",
    activity: "friends",
};

export async function loadProfileVisibility() {
    const client = requireClient();
    const user = await currentUser();
    if (!user) return null;
    const { data, error } = await client
        .from("profiles")
        .select("profile_visibility")
        .eq("id", user.id)
        .maybeSingle();
    if (error) throw error;
    return { ...DEFAULT_VISIBILITY, ...(data?.profile_visibility || {}) };
}

export async function saveProfileVisibility(visibility) {
    const client = requireClient();
    const user = await currentUser();
    if (!user) throw new Error("Sign in to change your visibility.");
    const { error } = await client
        .from("profiles")
        .update({ profile_visibility: { ...DEFAULT_VISIBILITY, ...visibility } })
        .eq("id", user.id);
    if (error) throw error;
}

export async function getPublicProfile(userId) {
    const client = requireClient();
    const { data, error } = await client
        .from("public_profiles")
        .select("id,display_name,avatar_url")
        .eq("id", userId)
        .maybeSingle();
    if (error) throw error;
    return data || null;
}

/* -------------------------------------------------------------- friendships */

export async function loadFriendships() {
    const client = requireClient();
    const user = await currentUser();
    if (!user) return { user: null, friends: [], incoming: [], outgoing: [] };

    const { data, error } = await client
        .from("friendships")
        .select("id,requester_id,addressee_id,status,request_message,created_at,responded_at")
        .order("created_at", { ascending: false });
    if (error) throw error;

    const rows = data || [];
    const otherIds = rows.map((row) =>
        row.requester_id === user.id ? row.addressee_id : row.requester_id
    );
    const people = new Map();
    if (otherIds.length) {
        const { data: profiles, error: profileError } = await client
            .from("public_profiles")
            .select("id,display_name,avatar_url")
            .in("id", otherIds);
        if (profileError) throw profileError;
        for (const profile of profiles || []) people.set(profile.id, profile);
        const cards = await getProfileCards(otherIds).catch(() => new Map());
        for (const [id, card] of cards) {
            people.set(id, personDetails(people.get(id) || {}, card));
        }
    }

    const decorate = (row) => {
        const otherId = row.requester_id === user.id ? row.addressee_id : row.requester_id;
        const person = people.get(otherId) || {};
        return {
            id: row.id,
            status: row.status,
            request_message: row.request_message,
            direction: row.requester_id === user.id ? "outgoing" : "incoming",
            created_at: row.created_at,
            userId: otherId,
            display_name: person.display_name || "",
            avatar_url: person.avatar_url || null,
            bio: person.bio || "",
        };
    };

    const decorated = rows.map(decorate);
    return {
        user,
        friends: decorated.filter((row) => row.status === "accepted"),
        incoming: decorated.filter((row) => row.status === "pending" && row.direction === "incoming"),
        outgoing: decorated.filter((row) => row.status === "pending" && row.direction === "outgoing"),
    };
}

export async function sendFriendRequest(targetId, message) {
    const trimmed = typeof message === "string" ? message.trim() : "";
    if (!trimmed || Array.from(trimmed).length > 100) {
        throw new Error("Enter a message of 1–100 characters.");
    }
    const client = requireClient();
    const user = await currentUser();
    if (!user) throw new Error("Sign in to add friends.");
    if (targetId === user.id) throw new Error("You cannot add yourself.");

    const { data: existing, error: lookupError } = await client
        .from("friendships")
        .select("id,status,requester_id")
        .or(
            `and(requester_id.eq.${user.id},addressee_id.eq.${targetId}),and(requester_id.eq.${targetId},addressee_id.eq.${user.id})`
        )
        .maybeSingle();
    if (lookupError) throw lookupError;

    if (existing) {
        if (existing.status === "accepted") throw new Error("You are already friends.");
        if (existing.status === "pending" && existing.requester_id === targetId) {
            throw new Error("This person already sent you a request. Accept it instead.");
        }
        if (existing.status === "declined") {
            // The pair is unique, so a fresh request replaces the declined row.
            const { error: deleteError } = await client
                .from("friendships")
                .delete()
                .eq("id", existing.id);
            if (deleteError) throw deleteError;
        } else {
            throw new Error("You already sent this person a request.");
        }
    }

    const { error } = await client.from("friendships").insert({
        requester_id: user.id,
        addressee_id: targetId,
        request_message: trimmed,
        status: "pending",
    });
    if (error) throw error;
}

export async function respondToRequest(friendshipId, accept) {
    const client = requireClient();
    const { error } = await client
        .from("friendships")
        .update({ status: accept ? "accepted" : "declined" })
        .eq("id", friendshipId)
        .select("id")
        .single();
    if (error) throw error;
}

export async function removeFriendship(friendshipId) {
    const client = requireClient();
    const { error } = await client.from("friendships").delete().eq("id", friendshipId);
    if (error) throw error;
}

/* ------------------------------------------------------------------- journal */

const SECTION_LABELS = {
    essay: "Essay",
    question: "Question",
    reflection: "Reflection",
};

export function sectionLabel(section) {
    return SECTION_LABELS[section] || "Essay";
}

export async function submitJournal({ section, title, abstract, body }) {
    const client = requireClient();
    const user = await currentUser();
    if (!user) throw new Error("Sign in to submit a piece.");

    const profile = user.user_metadata || {};
    const { error } = await client.from("journal_submissions").insert({
        author_id: user.id,
        author_name: profile.display_name || null,
        author_avatar: profile.avatar_url || null,
        section,
        title: title.trim(),
        abstract: abstract.trim(),
        body: body.trim(),
        status: "pending",
    });
    if (error) throw error;
}

export async function listMySubmissions() {
    const client = requireClient();
    const user = await currentUser();
    if (!user) return [];
    const { data, error } = await client
        .from("journal_submissions")
        .select("id,section,title,abstract,status,review_note,created_at,reviewed_at")
        .eq("author_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50);
    if (error) throw error;
    return data || [];
}

export async function withdrawSubmission(id) {
    const client = requireClient();
    const { error } = await client.from("journal_submissions").delete().eq("id", id);
    if (error) throw error;
}

export async function listPendingSubmissions() {
    const client = requireClient();
    const { data, error } = await client
        .from("journal_submissions")
        .select("id,section,title,abstract,body,author_name,author_avatar,status,created_at,author_id,review_note")
        .in("status", ["pending", "approved", "rejected"])
        .order("created_at", { ascending: true })
        .limit(100);
    if (error) throw error;
    return data || [];
}

export async function reviewSubmission(id, decision, note) {    const client = requireClient();
    const user = await currentUser();
    if (!user) throw new Error("Sign in first.");
    const { error } = await client
        .from("journal_submissions")
        .update({
            status: decision === "approve" ? "approved" : "rejected",
            review_note: note ? note.trim() : null,
            reviewed_at: new Date().toISOString(),
            reviewed_by: user.id,
        })
        .eq("id", id);
    if (error) throw error;
}

export async function isModerator() {
    const client = requireClient();
    const user = await currentUser();
    if (!user) return false;
    const { data, error } = await client
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();
    if (error) return false;
    return data?.role === "owner" || data?.role === "admin";
}
