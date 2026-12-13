import katex from 'katex';
import { supabase } from '../lib/supabase.js';
import { loadFriendships, getPublicProfile, respondToRequest } from '../lib/community.js';
import { href, readerUrl, personName, isChinesePage } from '../lib/forum-i18n.js';
import { requestFriend } from '../lib/friend-request.js';
import { subscribeMessages, refreshMessages, presenceVisible, setVisible, onlinePeers } from '../lib/messaging.js';

const zh = isChinesePage();
const t = (en, cn) => zh ? cn : en;
const $ = id => document.getElementById(`dm-${id}`);
const input = $('body'), list = $('list'), pane = $('scroll'), log = $('log');
const loading = t('Loading…', '加载中…');
const retry = t('Please refresh and try again.', '请刷新后重试。');
const prompt = t('Choose a friend to start chatting', '选择好友开始聊天');
const mobile = matchMedia('(max-width: 720px)');
const date = new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en', { month:'short', day:'numeric' });
const time = new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en', { hour:'2-digit', minute:'2-digit' });
const labels = {
    title: t('Messages', '消息'), connection: loading, refresh: t('Refresh', '刷新'),
    signin: t('Sign in to read your messages.', '登录后查看消息。'), login: t('Sign in', '登录'),
    find: t('Find friends →', '查找好友 →'), prompt, back: t('← Chats', '← 会话'),
    older: t('Load older messages', '加载更早的消息'), jump: t('New messages ↓', '有新消息 ↓'),
    send: t('Send', '发送'), help: t('Shift + Enter for a new line', 'Shift + Enter 换行'),
    sharing: t('Show friends when I’m online. Read receipts stay on even when hidden.', '向好友显示我的在线状态。隐身时仍会发送已读回执。'),
};
for (const [id, text] of Object.entries(labels)) $(id).textContent = text;
$('find').href = href('/account/friends/');
$('search').placeholder = t('Filter by name', '按昵称筛选');
input.placeholder = t('Write a message…  $…$ or $$…$$', '输入消息…  $…$ 或 $$…$$');
for (const field of [input, $('search')]) field.setAttribute('aria-label', field.placeholder);

function node(tag, cls, text = '') {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = text;
    return el;
}

function avatar(person) {
    const badge = node('span', 'dm-avatar', Array.from(personName(person?.display_name))[0]);
    badge.setAttribute('aria-hidden', 'true');
    if (/^(?:https:\/\/|data:image\/(?:png|jpeg|webp);base64,)/i.test(person?.avatar_url)) {
        const img = new Image();
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        img.onload = () => badge.replaceChildren(img);
        img.src = person.avatar_url;
    }
    return badge;
}

// No Markdown or HTML parser. Each expression has its own macro scope and budget.
function renderBody(body) {
    const el = node('div', 'dm-text');
    el.dir = 'auto';
    // Shares are plain URL messages. Never interpret user-provided markup.
    if (/^https?:\/\/\S+$/i.test(body)) {
        let url;
        try { url = new URL(body); } catch { /* Keep malformed URLs as text. */ }
        if (url && !url.username && !url.password && (url.origin === location.origin ||
            (url.protocol === 'https:' && ['anteimudane.com', 'www.anteimudane.com'].includes(url.host)))) {
            const link = node('a', 'dm-page-link', url.href);
            link.href = url.href;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            el.append(link);
            return el;
        }
    }
    let start = 0, count = 0;
    for (const match of body.matchAll(/(?<!\\)(\$\$|\$)((?:\\[\s\S]|[^$\\])+?)\1/g)) {
        if (++count > 32) break;
        el.append(body.slice(start, match.index));
        try {
            const math = node('span', 'dm-math');
            katex.render(match[2], math, { displayMode: match[1] === '$$', trust: false,
                strict: 'error', throwOnError: true, maxExpand: 150, maxSize: 10 });
            el.append(math);
        } catch { el.append(match[0]); }
        start = match.index + match[0].length;
    }
    el.append(body.slice(start));
    return el;
}

// Object identity fences late replies, including logout followed by the same login.
let session = null, chat = null, listTop = 0;
const inboxRow = peer => session.inbox.get(peer);
function relationship(peer) {
    if (session.error || !session.ready) return null;
    const person = session.people.get(peer);
    const row = inboxRow(peer);
    if (person?.status !== 'accepted' || (row && row.friendship_id !== person.id)) return null;
    return person.id;
}

function renderList() {
    const query = $('search').value.toLocaleLowerCase().trim();
    const fragment = document.createDocumentFragment();
    const recent = [...session.inbox.values()].sort((a,b) => Date.parse(b.last_at) - Date.parse(a.last_at));
    const friends = [...session.people.values()].filter(p => p.status === 'accepted' && !inboxRow(p.userId));
    for (const group of [recent, friends]) {
        let first = true;
        for (const item of group) {
            const id = item.peer_id || item.userId;
            const person = session.people.get(id);
            const name = personName(person?.display_name);
            if (!name.toLocaleLowerCase().includes(query)) continue;
            if (first) fragment.append(node('h2','', item.peer_id ? t('Recent','最近会话') : prompt));
            first = false;
            const button = node('button','dm-peer');
            button.dataset.peer = id;
            if (id === chat?.peer) button.setAttribute('aria-current','true');
            button.append(avatar(person), node('strong','', name));
            if (item.peer_id) {
                const stamp = new Date(item.last_at);
                button.append(node('time','',stamp.toDateString() === new Date().toDateString() ? time.format(stamp) : date.format(stamp)),
                    node('span','dm-preview',item.last_body));
                if (+item.unread) {
                    const badge = node('span','dm-badge', item.unread > 99 ? '99+' : item.unread);
                    badge.setAttribute('aria-label', t(`${item.unread} unread`, `${item.unread} 条未读`));
                    button.append(badge);
                }
            }
            button.onclick = () => navigate(id);
            fragment.append(button);
        }
    }
    if (!fragment.childElementCount) fragment.append(node('p','', !session.ready ? loading : query ? t('No matches','没有匹配的昵称') : t('No friends yet','还没有好友')));
    const focus = document.activeElement?.dataset.peer;
    const top = list.scrollTop;
    list.replaceChildren(fragment);
    list.scrollTop = top;
    if (focus) list.querySelector(`[data-peer="${focus}"]`)?.focus({preventScroll:true});
}

async function directory(s) {
    if (s.updating) { s.again = true; return; }
    s.updating = true;
    try {
        const { user, friends, incoming, outgoing } = await loadFriendships();
        if (s !== session || user?.id !== s.id) return;
        const people = new Map([...friends,...incoming,...outgoing].map(p => [p.userId,p]));
        const ids = [...s.inbox.keys()].filter(id => !people.has(id));
        for (const id of ids) people.set(id, s.profiles.get(id));
        // An unavailable former profile must not block all the current friends.
        s.people = people;
        s.ready = true;
        render();
        for (const id of ids) {
            if (!s.profiles.has(id)) {
                const profile = await getPublicProfile(id).catch(() => null);
                if (session !== s) return;
                s.profiles.set(id, profile);
                people.set(id, profile);
            }
        }
        s.people = people;
        s.ready = true;
        s.directoryError = false;
    } catch {
        s.ready = false;
        s.directoryError = true;
    } finally {
        s.updating = false;
        if (session === s) {
            render();
            if (s.again) { s.again = false; directory(s); }
        }
    }
}

function navigate(peer) {
    const url = new URL(location.href);
    if (peer) url.searchParams.set('peer', peer);
    else url.searchParams.delete('peer');
    history.pushState(null, '', url);
    openChat();
    if (peer && mobile.matches) $('back').focus();
    else if (!peer) $('search').focus({preventScroll:true});
}

function openChat() {
    if (!session) return;
    const peer = new URLSearchParams(location.search).get('peer')?.toLowerCase();
    const valid = peer !== session.id && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/.test(peer);
    if (!chat || !mobile.matches) listTop = list.scrollTop;
    chat = valid ? { peer, rows: [], cursor: 0, viewed: new Set() } : null;
    $('shell').classList.toggle('dm-open', !!chat);
    $('chat').hidden = !chat;
    $('placeholder').hidden = !!chat;
    $('older').hidden = $('jump').hidden = true;
    $('alert').textContent = '';
    log.replaceChildren();
    input.value = session.drafts.get(peer)?.text || '';
    $('empty').textContent = loading;
    render();
    if (!chat) list.scrollTop = listTop;
    else sync(chat);
}

function render() {
    $('connection').textContent = session.error || session.directoryError ? t('Sync failed. Refresh to retry.', '同步失败，请刷新重试。') :
        !session.connected ? t('Reconnecting…', '正在重连…') : !session.ready ? loading : '';
    renderList();
    if (!chat) return;
    const {peer} = chat;
    const person = session.people.get(peer);
    const friend = relationship(peer);
    $('person').href = readerUrl(peer);
    $('person').replaceChildren(avatar(person), node('strong','',personName(person?.display_name)));
    $('online').textContent = friend && session.connected && onlinePeers().has(peer) ? t('Online', '在线') : '';
    const relation = $('relation');
    relation.replaceChildren();
    if (!friend) {
        const row = inboxRow(peer);
        if (!session.ready || session.error || row?.friendship_id || person?.status === 'accepted') {
            relation.textContent = t('Waiting for friendship confirmation…', '正在确认好友关系…');
        } else {
            relation.append(row ? t('You’re no longer friends. Your history is still available.', '你们已不是好友，聊天记录仍可查看。') : t('Only friends can send messages.', '仅好友可以发送消息。'));
            if (person?.status === 'pending' && person.request_message) relation.append(node('p','dm-request',person.request_message));
            if (person?.direction === 'outgoing') relation.append(' ', t('Request pending', '等待对方接受'));
            else if (person?.direction === 'incoming') {
                relation.append(action(t('Accept','接受'), () => respondToRequest(person.id,true)),
                    action(t('Decline','拒绝'), () => respondToRequest(person.id,false)));
            } else if (row) relation.append(action(t('Add again','重新添加'), () => requestFriend(peer)));
        }
    }
    controls();
    for (const message of chat.rows) updateReceipt(message);
    chat.cursor = Math.max(chat.cursor, Number(inboxRow(peer)?.read_id || 0));
    scheduleRead();
}

function action(label, run) {
    const button = node('button','',label);
    button.disabled = !!chat.acting;
    button.onclick = async () => {
        const target = chat;
        target.acting = true;
        render();
        try {
            if (await run() !== false && chat === target) await refreshMessages();
        } catch { if (chat === target) $('alert').textContent = retry; }
        finally {
            target.acting = false;
            if (chat === target) { directory(session); render(); }
        }
    };
    return button;
}

const PAGE = 30;
function historyQuery(peer) {
    const me = session.id;
    return supabase.from('dm_messages').select('id,sender_id,body,request_id,created_at,friendship_id')
        .or(`and(sender_id.eq.${me},recipient_id.eq.${peer}),and(sender_id.eq.${peer},recipient_id.eq.${me})`);
}
async function page(query, ascending) {
    const {data,error} = await query.order('id',{ascending}).limit(PAGE);
    if (error) throw error;
    return ascending ? data : data.reverse();
}
function updateReceipt(row) {
    if (!row.receipt) return;
    const friend = relationship(chat.peer);
    const seen = friend && friend === row.friendship_id && row.id <= +inboxRow(chat.peer)?.seen_id;
    row.receipt.textContent = seen ? t('Read','已读') : t('Sent','已发送');
}
function message(row) {
    const mine = row.sender_id === session.id;
    const article = node('article', mine ? 'dm-message dm-mine' : 'dm-message');
    const stamp = new Date(row.created_at);
    const meta = node('small','',`${date.format(stamp)} · ${time.format(stamp)} `);
    meta.title = stamp.toLocaleString(zh ? 'zh-CN' : 'en');
    if (mine) {
        row.receipt = node('span','');
        updateReceipt(row);
        meta.append(row.receipt);
        if (session.drafts.get(chat.peer)?.request === row.request_id) clearDraft(chat.peer);
    }
    article.append(renderBody(row.body), meta);
    row.element = article;
    return article;
}
function bottom() {
    pane.scrollTop = pane.scrollHeight;
    $('jump').hidden = true;
    scheduleRead();
}
function nearEnd() { return pane.scrollHeight - pane.clientHeight - pane.scrollTop < 28; }

// Keep a contiguous window. A send RPC response may skip other committed rows.
async function sync(c) {
    if (!session.inboxReady || session.error) return;
    if (c.syncing) { c.again = true; return; }
    c.syncing = true;
    try {
        if (!c.loaded) {
            const {data,error} = await historyQuery(c.peer).eq('sender_id',c.peer).gt('id',c.cursor)
                .order('id').limit(1);
            if (c !== chat) return;
            if (error) throw error;
            const first = data[0]?.id;
            const query = historyQuery(c.peer);
            const rows = await page(first ? query.gte('id', first) : query, !!first);
            if (c !== chat) return;
            c.rows = rows;
            log.append(...rows.map(message));
            $('older').disabled = false;
            $('older').hidden = !first && rows.length < PAGE;
            $('empty').textContent = rows.length ? '' : t('No messages yet','暂无消息');
            c.loaded = true;
            if (first) pane.scrollTop = log.offsetTop;
            else bottom();
            if (rows.length < PAGE || !first) return;
        }
        let rows;
        do {
            rows = await page(historyQuery(c.peer).gt('id', c.rows.at(-1)?.id || 0), true);
            if (c !== chat || !rows.length) return;
            const pinned = nearEnd();
            $('empty').textContent = '';
            c.rows.push(...rows);
            log.append(...rows.map(message));
            if (pinned) bottom();
            else $('jump').hidden = false;
        } while (rows.length === PAGE);
    } catch {
        if (c === chat) {
            $('empty').textContent = '';
            $('alert').textContent = t('Couldn’t load messages. ', '消息加载失败。') + retry;
        }
    } finally {
        c.syncing = false;
        if (c === chat) {
            scheduleRead();
            if (c.again) { c.again = false; sync(c); }
        }
    }
}
$('older').onclick = async () => {
    const c = chat;
    $('older').disabled = true;
    try {
        const rows = await page(historyQuery(c.peer).lt('id', c.rows[0].id),false);
        if (chat !== c) return;
        const height = pane.scrollHeight;
        c.rows.unshift(...rows);
        log.prepend(...rows.map(message));
        $('older').hidden = rows.length < PAGE;
        pane.scrollTop += pane.scrollHeight - height;
        if ($('older').hidden) pane.focus({preventScroll:true});
    } catch { if (chat === c) $('alert').textContent = retry; }
    finally { if (chat === c) $('older').disabled = false; }
};

// Remember visible messages across a jump, without crossing unseen incoming rows.
let frame;
function scheduleRead() {
    if (!frame) frame = requestAnimationFrame(() => { frame = null; markVisible(); });
}
async function markVisible() {
    const c = chat;
    if (!c?.loaded || document.visibilityState !== 'visible' || !document.hasFocus() || session.error) return;
    const bounds = pane.getBoundingClientRect();
    const top = Math.max(0,bounds.top), bottom = Math.min(innerHeight,bounds.bottom);
    if (bottom <= top) return;
    let id = c.cursor, gap = false;
    for (const row of c.rows) {
        if (row.id <= c.cursor || row.sender_id !== c.peer) continue;
        const rect = row.element.getBoundingClientRect();
        if (rect.bottom > top && rect.top < bottom && rect.width > 0) c.viewed.add(row.id);
        if (!c.viewed.has(row.id)) gap = true;
        if (!gap) id = row.id;
    }
    if (id <= c.cursor || c.reading) return;
    c.reading = true;
    try {
        const {error} = await supabase.rpc('dm_read',{p_peer:c.peer,p_id:id});
        if (error) throw error;
        if (chat !== c) return;
        c.cursor = Math.max(c.cursor,id);
        for (const seen of c.viewed) if (seen <= c.cursor) c.viewed.delete(seen);
        scheduleRead();
        refreshMessages();
    } catch { if (chat === c) $('alert').textContent = t('Read status couldn’t sync. ', '已读状态同步失败。') + retry; }
    finally { c.reading = false; }
}
function controls() {
    const draft = session.drafts.get(chat.peer);
    const friend = relationship(chat.peer);
    const length = Array.from(input.value).length;
    $('compose').hidden = !friend && !input.value;
    input.readOnly = !friend || !!draft?.sending;
    $('count').textContent = `${length} / 2000`;
    input.setAttribute('aria-invalid', String(length > 2000));
    $('send').disabled = input.readOnly || length > 2000 || !input.value.trim();
    $('send').textContent = draft?.sending ? t('Sending…','发送中…') : draft?.failed ? t('Retry','重试') : labels.send;
    $('help').textContent = !friend ? t('Draft · copy only','草稿 · 仅可复制') : draft?.failed ? t('Delivery unconfirmed','未确认送达') : labels.help;
}
function clearDraft(peer) {
    session.drafts.delete(peer);
    if (peer === chat?.peer) {
        input.value = '';
        controls();
        $('alert').textContent = t('Sent','已发送');
    }
}
input.oninput = () => {
    session.drafts.set(chat.peer,{text:input.value});
    $('alert').textContent = '';
    controls();
};
input.onkeydown = e => {
    if (e.key === 'Enter' && !mobile.matches && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        if (!$('send').disabled) $('compose').requestSubmit();
    }
};
$('compose').onsubmit = async e => {
    e.preventDefault();
    const s = session, peer = chat.peer, draft = s.drafts.get(peer);
    if (!draft || $('send').disabled || !relationship(peer) || draft.sending) return;
    draft.request ||= crypto.randomUUID();
    draft.sending = true;
    controls();
    $('alert').textContent = $('send').textContent;
    let confirmed = false;
    try {
        const {data,error} = await supabase.rpc('dm_send',{p_peer:peer,p_body:draft.text,p_request:draft.request})
            .abortSignal(AbortSignal.timeout(15000));
        confirmed = !error && !!data;
    } catch { /* Check the persisted request before allowing retry. */ }
    if (s !== session) return;
    if (!confirmed) {
        try {
            const {data} = await supabase.from('dm_messages').select('id').eq('sender_id',s.id)
                .eq('recipient_id',peer).eq('request_id',draft.request).abortSignal(AbortSignal.timeout(10000)).maybeSingle();
            confirmed = !!data;
        } catch { /* Keep the same UUID for manual retry. */ }
    }
    if (s !== session) return;
    if (s.drafts.get(peer) === draft) {
        if (confirmed) clearDraft(peer);
        else {
            draft.sending = false;
            draft.failed = true;
            if (chat?.peer === peer) {
                $('alert').textContent = t('Delivery unconfirmed. Retry when connected.', '未确认送达，请在连接恢复后重试。');
                controls();
            }
        }
    }
    if (chat?.peer === peer) sync(chat);
    refreshMessages();
};

$('search').oninput = renderList;
$('back').onclick = () => navigate(null);
$('jump').onclick = bottom;
pane.onscroll = () => {
    if (nearEnd()) $('jump').hidden = true;
    scheduleRead();
};
window.addEventListener('popstate',openChat);
for (const event of ['scroll','resize','focus']) window.addEventListener(event,scheduleRead);
document.addEventListener('visibilitychange',scheduleRead);
$('refresh').onclick = async () => {
    $('note').textContent = $('alert').textContent = '';
    $('refresh').disabled = true;
    try { await refreshMessages(); }
    catch { $('note').textContent = retry; }
    finally { $('refresh').disabled = false; }
};
$('visible').onchange = async () => {
    const s = session;
    $('visible').disabled = true;
    $('note').textContent = '';
    try {
        await setVisible($('visible').checked);
    } catch { if (session === s) $('note').textContent = retry; }
    finally {
        if (session === s) {
            $('visible').checked = presenceVisible();
            $('visible').disabled = false;
        }
    }
};

subscribeMessages(({user,inbox,error,connected}) => {
    $('visible').checked = presenceVisible();
    $('shell').hidden = !user;
    $('gate').hidden = !!user;
    $('refresh').hidden = !user && !error;
    const changed = user?.id !== session?.id;
    if (changed || !user) {
        chat = session = null;
        listTop = 0;
        input.value = $('search').value = '';
        $('visible').disabled = false;
        for (const el of [list,log,$('person'),$('relation'),$('online'),$('note'),$('alert')]) el.replaceChildren();
        $('person').removeAttribute('href');
        if (!user) {
            $('login').href = `${href('/login/')}?next=${encodeURIComponent(location.pathname + location.search)}`;
            $('connection').textContent = error ? retry : '';
            return;
        }
        session = {id:user.id, drafts:new Map(), people:new Map(), profiles:new Map()};
    }
    const fresh = session.source !== inbox || session.error !== error || (!session.connected && connected);
    if (inbox.length || (!changed && session.source !== inbox && !error)) session.inboxReady = true;
    Object.assign(session,{source:inbox, inbox:new Map(inbox.map(row => [row.peer_id,row])), error, connected});
    if (changed) openChat();
    else {
        render();
        if (fresh && chat) sync(chat);
    }
    if (fresh && session.inboxReady) directory(session);
    if (changed && !session.inboxReady) {
        const current = session;
        setTimeout(() => { if (session === current && !current.inboxReady) refreshMessages(); }, 0);
    }
});
