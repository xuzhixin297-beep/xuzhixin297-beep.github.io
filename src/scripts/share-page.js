import { supabase } from '../lib/supabase.js';
import { loadFriendships } from '../lib/community.js';
import { href, isChinesePage, personName } from '../lib/forum-i18n.js';

const text = (en, cn) => isChinesePage() ? cn : en;
const byId = id => document.getElementById(id);
const tools = byId('page-tools'), toggle = byId('tools-toggle'), open = byId('share-open');
const dialog = byId('share-dialog'), close = byId('share-close'), copy = byId('share-copy');
const url = byId('share-url'), feedback = byId('share-feedback'), result = byId('share-result');
const search = byId('share-search'), people = byId('share-people'), send = byId('share-send');
const key = 'antemundane:tools-collapsed';
function collapse(value) {
    open.hidden = byId('feedback-open').hidden = value;
    toggle.setAttribute('aria-expanded', String(!value));
    toggle.title = value ? text('Show tools', '展开工具栏') : text('Hide tools', '收起工具栏');
    toggle.setAttribute('aria-label', toggle.title);
}
let collapsed = matchMedia('(max-width: 720px)').matches;
try { collapsed = (localStorage.getItem(key) ?? String(collapsed)) === 'true'; } catch {}
collapse(collapsed);
toggle.onclick = () => {
    collapse(!open.hidden);
    try { localStorage.setItem(key, String(open.hidden)); } catch {}
};
tools.setAttribute('aria-label', text('Page tools','页面工具'));
open.querySelector('span').textContent = text('Share','分享');
open.title = text('Share and copy link','分享并复制链接');
byId('share-title').textContent = text('Share with friends','分享给好友');
close.setAttribute('aria-label', text('Close','关闭'));
copy.textContent = text('Copy link','复制链接');
url.setAttribute('aria-label',text('Page link','页面链接'));
search.placeholder = text('Find friends by name','搜索好友昵称');
search.setAttribute('aria-label', search.placeholder);
tools.hidden = false;

// Never forward authentication fragments, private conversation IDs or redirects.
function pageLink() {
    const current = new URL(location.href);
    const link = new URL(current.origin);
    link.pathname = current.pathname.replace(/\/forum\/edit\/?$/, '/forum/post/');
    const id = current.searchParams.get('id');
    if (/\/(forum\/post|people)\/?$/.test(link.pathname) && /^[\da-f-]{36}$/i.test(id)) link.searchParams.set('id',id);
    return link.href;
}
let current;
async function copyLink(s) {
    try {
        await navigator.clipboard.writeText(s.link);
        if (current === s) feedback.textContent = text('Link copied','链接已复制');
    } catch {
        if (current !== s) return;
        feedback.textContent = text('Select the link and copy it manually.','请选中上方链接手动复制。');
        if (document.activeElement !== search) url.select();
    }
}
copy.onclick = () => copyLink(current);
url.onclick = () => url.select();
close.onclick = () => dialog.close();
dialog.onclose = () => {
    if (dialog.open) return;
    current = null;
    people.replaceChildren();
    search.value = '';
};
function update(s) {
    const count = s.rows.filter(row => row.box.checked).length;
    send.disabled = !count || s.busy;
    send.textContent = s.busy ? text('Sending…','发送中…') : text(`Send (${count})`,`发送（${count}）`);
}
function linkAction(label, path) {
    const a = document.createElement('a');
    a.textContent = label;
    a.href = href(path);
    a.onclick = () => dialog.close();
    people.append(a);
}
async function load(s) {
    people.textContent = text('Loading friends…','正在加载好友…');
    try {
        const {user, friends} = await loadFriendships();
        if (s !== current) return;
        people.replaceChildren();
        if (!user) {
            linkAction(text('Sign in to share with friends','登录后分享给好友'), '/login/?next=' + encodeURIComponent(new URL(s.link).pathname + new URL(s.link).search));
            return;
        }
        s.user = user.id;
        if (!friends.length) return linkAction(text('No friends yet · Find friends','暂时没有好友 · 查找好友'), '/account/friends/');
        for (const friend of friends) {
            const name = personName(friend.display_name);
            const label = document.createElement('label');
            const box = document.createElement('input');
            box.type = 'checkbox';
            box.onchange = () => update(s);
            const initial = document.createElement('b');
            initial.textContent = Array.from(name)[0];
            initial.setAttribute('aria-hidden','true');
            label.append(initial, name, box);
            if (/^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(friend.avatar_url)) {
                const img = new Image();
                img.alt = '';
                img.referrerPolicy = 'no-referrer';
                img.onload = () => initial.replaceWith(img);
                img.src = friend.avatar_url;
            }
            people.append(label);
            s.rows.push({name, box, label, peer:friend.userId});
        }
        search.hidden = send.hidden = false;
        update(s);
    } catch {
        if (s !== current) return;
        people.textContent = text('Could not load friends. ','好友加载失败。');
        const retry = document.createElement('button');
        retry.textContent = text('Retry','重试');
        retry.style.cssText = 'color:inherit;background:none;border:none;text-decoration:underline;cursor:pointer';
        retry.onclick = () => load(s);
        people.append(retry);
    }
}
search.oninput = () => {
    for (const row of current.rows) row.label.hidden = !row.name.toLowerCase().includes(search.value.trim().toLowerCase());
};
open.onclick = () => {
    const s = current = { link:pageLink(), rows:[], busy:false };
    url.value = s.link;
    search.value = feedback.textContent = result.textContent = '';
    search.hidden = send.hidden = true;
    dialog.showModal();
    void copyLink(s);
    void load(s);
};
supabase?.auth.onAuthStateChange((event, session) => {
    if (dialog.open && (event === 'SIGNED_OUT' || (current?.user && session?.user.id !== current.user))) dialog.close();
});
send.onclick = async () => {
    const s = current;
    if (!s || s.busy || send.disabled) return;
    s.busy = true;
    const pending = s.rows.filter(row => row.box.checked);
    for (const row of s.rows) row.box.disabled = true;
    update(s);
    result.textContent = '';
    let sent = 0;
    for (const row of pending) {
        if (s !== current || !dialog.open) return;
        try {
            row.request ||= crypto.randomUUID();
            const {error, data} = await supabase.rpc('dm_send', {p_peer:row.peer, p_body:s.link, p_request:row.request})
                .abortSignal(AbortSignal.timeout(15000));
            if (error || !data) continue;
            row.sent = true;
            row.box.checked = false;
            row.label.append(text(' · Sent',' · 已发送'));
            sent++;
        } catch { /* Keep the original request ID for a safe retry. */ }
    }
    if (s !== current) return;
    s.busy = false;
    for (const row of s.rows) row.box.disabled = !!row.sent;
    search.value = '';
    search.oninput();
    result.textContent = sent === pending.length ? text(`Sent to ${sent}`,`已发送给 ${sent} 位好友`) :
        text(`${sent} sent. Retry remaining selections.`,`已发送 ${sent} 位，剩余 ${pending.length-sent} 位未确认，请重试。`);
    update(s);
};
