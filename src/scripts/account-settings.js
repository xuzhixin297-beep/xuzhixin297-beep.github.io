import { supabase, isSupabaseConfigured, getUserProfile, updateUserProfile, uploadAvatarToStorage } from "../lib/supabase.js";
import { goToLocale, localeFromPathname, normalizeLocale, persistLocalePreference } from "./locale-preference.js";

const displayNameInput = document.getElementById("display-name");
const languagePrefSelect = document.getElementById("language-preference");
const avatarUpload = document.getElementById("avatar-upload");
const avatarBtn = document.getElementById("avatar-btn");
const avatarPreview = document.getElementById("avatar-preview");
const avatarPlaceholder = document.getElementById("avatar-placeholder");
const saveBtn = document.getElementById("save-profile-btn");
const saveStatus = document.getElementById("save-status");
const nameError = document.getElementById("name-error");
const avatarError = document.getElementById("avatar-error");

let currentAvatarFile = null;
let originalProfile = null;

// Initialize: load user profile
async function initProfile() {
  if (!isSupabaseConfigured || !supabase) {
    displayNameInput.disabled = true;
    languagePrefSelect.disabled = true;
    avatarBtn.disabled = true;
    saveBtn.disabled = true;
    return;
  }

  let profile;
  try {
    profile = await getUserProfile();
  } catch (error) {
    displayNameInput.disabled = true;
    languagePrefSelect.disabled = true;
    avatarBtn.disabled = true;
    saveBtn.disabled = true;
    showSaveStatus('Unable to load account details. Please reload or sign in again. ' + error.message, 'error');
    return;
  }
  if (!profile) {
    displayNameInput.placeholder = "Not logged in";
    displayNameInput.disabled = true;
    languagePrefSelect.disabled = true;
    avatarBtn.disabled = true;
    saveBtn.disabled = true;
    return;
  }

  originalProfile = profile;
  displayNameInput.value = profile.display_name || "";
  languagePrefSelect.value = profile.language_preference || "en";

  if (profile.avatar_url) {
    avatarPreview.src = profile.avatar_url;
    avatarPreview.style.display = "block";
    avatarPlaceholder.style.display = "none";
  }
}

// File upload handler
avatarBtn.addEventListener("click", () => {
  avatarUpload.click();
});

avatarUpload.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    showAvatarError("Please select an image file");
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    showAvatarError("Image must be less than 5MB");
    return;
  }

  currentAvatarFile = file;
  hideAvatarError();

  const reader = new FileReader();
  reader.onload = (evt) => {
    avatarPreview.src = evt.target.result;
    avatarPreview.style.display = "block";
    avatarPlaceholder.style.display = "none";
    enableSaveBtn();
  };
  reader.readAsDataURL(file);
});

// Display name and language preference change listeners
displayNameInput.addEventListener("input", () => {
  hideNameError();
  enableSaveBtn();
});

languagePrefSelect.addEventListener("change", () => {
  enableSaveBtn();
});

// Save profile
saveBtn.addEventListener("click", async () => {
  nameError.textContent = "";
  avatarError.textContent = "";

  const newName = displayNameInput.value.trim();

  // Validate name
  if (newName && (newName.length < 1 || newName.length > 32)) {
    showNameError("Display name must be 1-32 characters");
    return;
  }

  saveBtn.disabled = true;
  showSaveStatus("Saving...", "info");

  try {
    const updates = {};

    // Update display_name if changed
    if (newName !== (originalProfile?.display_name || "")) {
      updates.display_name = newName || null;
    }

    // Update language_preference if changed
    const newLangPref = languagePrefSelect.value;
    if (newLangPref !== (originalProfile?.language_preference || "en")) {
      updates.language_preference = newLangPref;
    }

    // Upload avatar if changed
    if (currentAvatarFile) {
      const avatarUrl = await uploadAvatar(currentAvatarFile);
      if (!avatarUrl) {
        showSaveStatus("Avatar upload failed. Your changes have not been saved. Please retry.", "error");
        enableSaveBtn();
        return;
      }
      updates.avatar_url = avatarUrl;
    }

    // If nothing changed, skip update
    if (Object.keys(updates).length === 0) {
      showSaveStatus("No changes to save", "info");
      enableSaveBtn();
      return;
    }

    // Send update to Supabase
    const result = await updateUserProfile(updates);
    if (!result) {
      showSaveStatus("Failed to save profile", "error");
      enableSaveBtn();
      return;
    }

    // Update original profile
    originalProfile = { ...originalProfile, ...result };
    if (result.avatar_url) avatarPreview.src = result.avatar_url;
    currentAvatarFile = null;

    // The language is a site-wide preference, so moving to the matching
    // build of this page is part of saving it.
    const savedLanguage = normalizeLocale(result.language_preference || updates.language_preference);

    if (savedLanguage) {
      await persistLocalePreference(savedLanguage);

      if (savedLanguage !== localeFromPathname(window.location.pathname)) {
        goToLocale(savedLanguage);
        return;
      }
    }

    showSaveStatus("Profile saved successfully!", "success");
    setTimeout(() => {
      showSaveStatus("", "");
    }, 3000);
  } catch (err) {
    console.error("Save error:", err);
    showSaveStatus(err.message || "Unable to save account details. Please retry.", "error");
  }

  enableSaveBtn();
});

// Upload avatar to Supabase Storage
async function uploadAvatar(file) {
  if (!supabase) return null;

  try {
    // Get current user
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    // Upload to Supabase Storage
    const avatarUrl = await uploadAvatarToStorage(file, user.id);
    return avatarUrl;
  } catch (err) {
    console.error("uploadAvatar error:", err);
    showAvatarError("Failed to upload avatar");
    return null;
  }
}

function showNameError(msg) {
  nameError.textContent = msg;
  nameError.style.display = "block";
}

function hideNameError() {
  nameError.style.display = "none";
}

function showAvatarError(msg) {
  avatarError.textContent = msg;
  avatarError.style.display = "block";
}

function hideAvatarError() {
  avatarError.style.display = "none";
}

function showSaveStatus(msg, type) {
  saveStatus.textContent = msg;
  saveStatus.className = type ? `status-text status-${type}` : "status-text";
  saveStatus.style.display = msg ? "inline" : "none";
}

function enableSaveBtn() {
  saveBtn.disabled = false;
}

// Initialize on load
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initProfile);
} else {
  initProfile();
}
