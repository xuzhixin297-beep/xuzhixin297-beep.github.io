import { supabase } from '../lib/supabase.js';

const zh = location.pathname.startsWith('/zh-cn/');
const panel = document.querySelector('#feedback-notices');
const dates = new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en', {dateStyle:'medium', timeStyle:'short'});

function notice(row, user) {
    const key = `antemundane:feedback-dismissed:${user}:${row.id}`;
    try {
        if (localStorage.getItem(key) === '1') return null;
    } catch { /* Storage blocked: still show notifications. */ }
    const item = document.createElement('p');
    const when = dates.format(new Date(row.created_at));
    const solved = dates.format(new Date(row.resolved_at));
    item.textContent = zh ? `你于 ${when} 提交的问题已解决（${solved}） · ` : `Your report from ${when} was resolved on ${solved} · `;
    const link = document.createElement('a');
    link.textContent = row.page_path;
    const url = new URL(row.page_path, location.origin);
    if (url.origin === location.origin) link.href = url.href;
    item.append(link);
    const read = document.createElement('button');
    const dismiss = document.createElement('button');
    read.type = dismiss.type = 'button';
    read.className = dismiss.className = 'account-button';
    read.textContent = zh ? '标为已读' : 'Mark as read';
    dismiss.textContent = '×';
    dismiss.title = zh ? '在此浏览器隐藏这条通知' : 'Dismiss this notification in this browser';
    dismiss.setAttribute('aria-label', dismiss.title);
    if (!row.notice_read_at) item.append(' ', read);
    item.append(' ', dismiss);

    async function act(hide) {
        const unread = item.contains(read);
        if (unread) {
            read.disabled = dismiss.disabled = true;
            try {
                const {data,error} = await supabase.rpc('feedback_ack',{p_id:row.id});
                if (error || !data) throw new Error();
                read.remove();
            } catch {
                read.textContent = zh ? '重试标为已读' : 'Retry marking as read';
                if (hide) dismiss.textContent = zh ? '重试隐藏 ×' : 'Retry dismiss ×';
                return;
            } finally {
                read.disabled = dismiss.disabled = false;
            }
        }
        if (hide) {
            try {
                localStorage.setItem(key, '1');
                item.remove();
                panel.hidden = !panel.querySelector('[data-notices] p');
            } catch {
                dismiss.textContent = zh ? '无法保存，请允许本地存储后重试' : 'Allow browser storage and retry';
            }
        }
        if (unread) window.dispatchEvent(new Event('feedback-changed'));
    }
    read.onclick = () => act(false);
    dismiss.onclick = () => act(true);
    return item;
}

export function watchFeedback(setUnread) {
    let user, version = 0, lastCount;
    function badges({unseen,unread}) {
        setUnread(unread);
        for (const el of document.querySelectorAll('[data-feedback-owner],[data-auth-user-link]')) {
            el.toggleAttribute('data-unseen', unseen > 0);
            if (unseen) el.title = zh ? `${unseen} 条未查看的反馈` : `${unseen} unread reports`;
            else el.removeAttribute('title');
        }
    }
    async function refresh() {
        if (!user || document.hidden) return;
        const current = ++version;
        try {
            const {data,error} = await supabase.rpc('feedback_badges');
            if (current !== version) return;
            if (error) throw error;
            badges(data);
            if (!panel || lastCount === data.unread) return;
            const result = await supabase.rpc('feedback_notices');
            if (current !== version) return;
            if (result.error) throw result.error;
            const items = result.data.map(row => notice(row, user)).filter(Boolean);
            panel.querySelector('[data-notices]').replaceChildren(...items);
            panel.querySelector('[role=status]').textContent = '';
            panel.hidden = !items.length;
            lastCount = data.unread;
        } catch {
            if (panel && current === version) {
                lastCount = undefined;
                panel.hidden = false;
                panel.querySelector('[role=status]').textContent = zh ? '通知加载失败，稍后自动重试。' : 'Notifications unavailable. Retrying shortly.';
            }
        }
    }
    if (panel) panel.querySelector('h2').textContent = zh ? '问题反馈通知' : 'Feedback notifications';
    supabase.auth.onAuthStateChange((_,session) => {
        const id = session?.user?.id;
        if (id === user) return;
        user = id;
        version++;
        lastCount = undefined;
        badges({unseen:0,unread:0});
        if (panel) {
            panel.hidden = true;
            panel.querySelector('[data-notices]').replaceChildren();
        }
        if (id) setTimeout(refresh,0);
    });
    window.addEventListener('feedback-changed',refresh);
    document.addEventListener('visibilitychange',refresh);
    window.setInterval(refresh,30000);
}
