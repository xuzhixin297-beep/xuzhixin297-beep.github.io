import {
    supabase,
    getUserProfile,
    updateUserProfile,
    uploadAvatarToStorage,
} from "../lib/supabase.js";

const gate = document.getElementById("profile-gate");
const form = document.getElementById("profile-form");
const nameInput = document.getElementById("profile-name");
const bioInput = document.getElementById("profile-bio");
const emailInput = document.getElementById("profile-email");
const avatarImage = document.getElementById("profile-avatar");
const avatarFallback = document.getElementById("profile-avatar-fallback");
const avatarInput = document.getElementById("profile-avatar-input");
const avatarButton = document.getElementById("profile-avatar-button");
const saveButton = document.getElementById("profile-save");
const statusEl = document.getElementById("profile-status");

let currentUser = null;
let pendingAvatarFile = null;

function setStatus(message, tone = "") {
    if (!statusEl) return;
    statusEl.textContent = message || "";
    statusEl.dataset.tone = tone;
}

function showAvatar(url, name) {
    if (url) {
        avatarImage.src = url;
        avatarImage.hidden = false;
        avatarFallback.hidden = true;
    } else {
        avatarImage.hidden = true;
        avatarFallback.hidden = false;
        avatarFallback.textContent = (name || "?").slice(0, 1).toUpperCase();
    }
}

async function loadProfile() {
    const profile = await getUserProfile();
    if (!profile) return null;

    nameInput.value = profile.display_name || "";
    emailInput.value = profile.email || "";
    showAvatar(profile.avatar_url, profile.display_name);

    // Bio lives in the profiles table; the table may predate the community SQL.
    const { data, error } = await supabase
        .from("profiles")
        .select("bio")
        .eq("id", currentUser.id)
        .maybeSingle();
    if (error) {
        console.warn("Bio is unavailable until docs/supabase-community.sql runs:", error.message);
    } else if (data?.bio) {
        bioInput.value = data.bio;
    }

    return profile;
}

avatarButton.addEventListener("click", () => avatarInput.click());

avatarInput.addEventListener("change", () => {
    const file = avatarInput.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
        setStatus("Please choose an image file.", "error");
        return;
    }
    pendingAvatarFile = file;
    const reader = new FileReader();
    reader.onload = () => showAvatar(String(reader.result), nameInput.value);
    reader.readAsDataURL(file);
    setStatus("New picture ready — save to keep it.", "info");
});

nameInput.addEventListener("input", () => {
    if (avatarImage.hidden) avatarFallback.textContent = (nameInput.value || "?").slice(0, 1).toUpperCase();
});

form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const name = nameInput.value.trim();
    const bio = bioInput.value.trim();

    if (!name) {
        setStatus("A display name is required.", "error");
        return;
    }
    if (name.length > 32) {
        setStatus("The display name must be 32 characters or fewer.", "error");
        return;
    }

    saveButton.disabled = true;
    setStatus("Saving…", "info");

    try {
        const updates = { display_name: name };

        if (pendingAvatarFile) {
            const avatarUrl = await uploadAvatarToStorage(pendingAvatarFile, currentUser.id);
            updates.avatar_url = avatarUrl;
        }

        await updateUserProfile(updates);

        // Keep the public projection in step. A missing bio column simply means
        // the community SQL has not been run yet.
        const { error: profileError } = await supabase
            .from("profiles")
            .update({ bio: bio || null })
            .eq("id", currentUser.id);
        if (profileError) {
            console.warn("Bio was not saved:", profileError.message);
        }

        pendingAvatarFile = null;
        showAvatar(updates.avatar_url || avatarImage.src, name);
        setStatus("Profile saved.", "success");
        setTimeout(() => setStatus(""), 3000);
    } catch (error) {
        console.error(error);
        setStatus(error.message || "The profile could not be saved.", "error");
    } finally {
        saveButton.disabled = false;
    }
});

async function boot() {
    if (!supabase) {
        setStatus("Accounts are not configured on this build.", "error");
        return;
    }
    const { data } = await supabase.auth.getUser();
    currentUser = data?.user ?? null;
    if (!currentUser) {
        gate.hidden = false;
        return;
    }
    form.hidden = false;
    try {
        await loadProfile();
    } catch (error) {
        console.error(error);
        setStatus(error.message || "Unable to load your profile.", "error");
    }
}

boot();
