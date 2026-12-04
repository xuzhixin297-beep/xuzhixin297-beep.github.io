import { supabase, isSupabaseConfigured } from "../lib/supabase.js";

const anonEl = document.querySelector("[data-auth-anon]");
const userEl = document.querySelector("[data-auth-user]");
const emailEl = document.querySelector("[data-auth-user-email]");
const logoutBtn = document.querySelector("[data-auth-logout]");

function render(user) {
    if (!anonEl || !userEl) return;

    if (user) {
        anonEl.hidden = true;
        userEl.hidden = false;
        if (emailEl) emailEl.textContent = user.email || "";
    } else {
        anonEl.hidden = false;
        userEl.hidden = true;
    }
}

if (isSupabaseConfigured && supabase) {
    // 登录状态变化时实时切换导航栏
    supabase.auth.onAuthStateChange((_event, session) => {
        render(session?.user ?? null);
    });

    // 初始状态：恢复会话（刷新页面不掉登录）
    supabase.auth.getUser().then(({ data }) => {
        render(data?.user ?? null);
    });
} else {
    render(null);
}

if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
        await supabase?.auth.signOut();
        window.location.href = "/";
    });
}
