import { supabase, isSupabaseConfigured, getUserProfile, updateUserProfile } from "../lib/supabase.js";

const displayNameInput = document.getElementById("display-name");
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
    avatarBtn.disabled = true;
    saveBtn.disabled = true;
    return;
  }

  const profile = await getUserProfile();
  if (!profile) {
    displayNameInput.placeholder = "Not logged in";
    displayNameInput.disabled = true;
    avatarBtn.disabled = true;
    saveBtn.disabled = true;
    return;
  }

  originalProfile = profile;
  displayNameInput.value = profile.display_name || "";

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

// Display name change listener
displayNameInput.addEventListener("input", () => {
  hideNameError();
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

    // Upload avatar if changed
    if (currentAvatarFile) {
      const avatarUrl = await uploadAvatar(currentAvatarFile);
      if (!avatarUrl) {
        showSaveStatus("", "");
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
    originalProfile = { ...originalProfile, ...updates };
    currentAvatarFile = null;

    showSaveStatus("Profile saved successfully!", "success");
    setTimeout(() => {
      showSaveStatus("", "");
    }, 3000);
  } catch (err) {
    console.error("Save error:", err);
    showSaveStatus("An error occurred", "error");
  }

  enableSaveBtn();
});

// Upload avatar to public/images/avatars/
async function uploadAvatar(file) {
  if (!supabase) return null;

  const fileName = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}.webp`;
  const filePath = `avatars/${fileName}`;

  // Note: This requires a server endpoint to handle avatar upload
  // For now, convert to data URL and store in profile
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      // Store the data URL for now (note: in production, upload to storage)
      resolve(e.target.result);
    };
    reader.readAsDataURL(file);
  });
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
