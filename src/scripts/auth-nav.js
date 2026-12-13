import { supabase, isSupabaseConfigured } from "../lib/supabase.js";
import { localeFromPathname, localizePath } from "./locale-preference.js";

import { subscribeMessages } from '../lib/messaging.js';

const locale = localeFromPathname(location.pathname);
const messageLink = document.querySelector('[data-messages-link]');
const sidebar = document.querySelector('.account-nav [data-unread]')?.parentElement;
for (const link of [messageLink, sidebar]) {
    if (!link) continue;
    link.href = localizePath('/account/messages/', locale);
}
import { watchFeedback } from './feedback-alerts.js';
let dmUnread = 0, noticeUnread = 0;
if (messageLink) subscribeMessages(({ user, inbox }) => {
    dmUnread = user ? inbox.reduce((sum, row) => sum + Number(row.unread), 0) : 0;
    updateBadge();
});
if (isSupabaseConfigured && supabase) watchFeedback(count => {
    noticeUnread = count;
    if (messageLink) updateBadge();
});
function updateBadge() {
    const total = dmUnread + noticeUnread;
    const label = locale === 'zh-cn' ? `消息，${total} 条未读` : `Messages, ${total} unread`;
    messageLink.setAttribute('aria-label', label);
    messageLink.title = label;
    for (const badge of document.querySelectorAll('[data-unread]')) {
        badge.hidden = !total;
        badge.textContent = total > 99 ? '99+' : total ? String(total) : '';
    }
}

const anonEl = document.querySelector("[data-auth-anon]");
const userEl = document.querySelector("[data-auth-user]");
const avatarImg = document.querySelector("[data-auth-avatar]");
const nameSpan = document.querySelector("[data-auth-name]");
const userLink = document.querySelector("[data-auth-user-link]");
const logoutBtn = document.querySelector("[data-auth-logout]");

function render(user) {
    if (!anonEl || !userEl) return;

    if (user) {
        anonEl.hidden = true;
        userEl.hidden = false;
        
        // Load user profile (display_name, avatar_url)
        const profile = user.user_metadata || {};
        if (profile) {
            if (avatarImg) {
                if (profile.avatar_url) {
                    avatarImg.src = profile.avatar_url;
                    avatarImg.style.display = "block";
                } else {
                    avatarImg.style.display = "none";
                }
            }
            if (nameSpan) {
                nameSpan.textContent = profile.display_name || user.email || "User";
            }
        }
        
        // Make profile clickable - navigate to settings
        if (userLink) {
            userLink.href = localizePath("/account/friends/", localeFromPathname(window.location.pathname));
            userLink.style.cursor = "pointer";
        }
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
