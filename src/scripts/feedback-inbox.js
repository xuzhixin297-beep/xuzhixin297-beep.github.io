import { supabase } from '../lib/supabase.js';

const size = 10;
const zh = location.pathname.startsWith('/zh-cn/');
const categories = zh
    ? { typo: '文章勘误 / 公式错误', translation: '翻译', display: '显示', link: '链接', other: '其他' }
    : { typo: 'Typo', translation: 'Translation', display: 'Display', link: 'Link', other: 'Other' };
const dates = new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en', { dateStyle: 'medium', timeStyle: 'short' });
const element = name => document.getElementById(`feedback-${name}`);
const status = element('status');
const list = element('list');
const pages = element('pages');
const login = element('login');
const retry = element('retry');
const prev = element('prev');
const next = element('next');
let page = 0;
let revision = 0;

function reviewUrl(path, id) {
    if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || /[\\#\u0000-\u001f]/.test(path)) return null;
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return null;
    try {
        const url = new URL(path, location.origin);
        if (url.origin !== location.origin) return null;
        url.hash = `feedback=${id}`;
        return url.href;
    } catch { return null; }
}

function report(row) {
    const card = element('report').content.firstElementChild.cloneNode(true);
    const field = selector => card.querySelector(selector);
    field('strong').textContent = Object.hasOwn(categories, row.category) ? categories[row.category] : categories.other;
    const state = field('span');
    const resolve = field('button');
    const details = field('details');
    const current = revision;
    const pending = zh ? '已查看 · 待处理' : 'Viewed · Pending';
    state.textContent = row.resolved_at ? (zh ? '已解决' : 'Resolved') : row.viewed_at ? pending : (zh ? '未查看' : 'Unread');
    state.classList.toggle('unseen', !row.viewed_at);
    resolve.hidden = !!row.resolved_at;
    resolve.textContent = zh ? '标记为已解决' : 'Mark as resolved';
    async function review(done) {
        resolve.disabled = true;
        try {
            const {data, error} = await supabase.rpc('feedback_review', {p_id:row.id, p_resolve:done});
            if (error || !data) throw new Error();
            window.dispatchEvent(new Event('feedback-changed'));
            if (revision !== current) return;
            if (done) return load(page, true);
            row.viewed_at = true;
            state.classList.remove('unseen');
            state.textContent = pending;
        } catch {
            if (revision === current) status.textContent = zh ? '状态未能确认，请重试。' : 'Could not confirm status. Please retry.';
        } finally { resolve.disabled = false; }
    }
    details.ontoggle = () => {
        if (details.open && !row.viewed_at && !resolve.disabled) void review(false);
    };
    resolve.onclick = () => review(true);
    const time = field('time');
    time.dateTime = row.created_at;
    time.textContent = dates.format(new Date(row.created_at));
    field('code').textContent = row.page_path;
    field('blockquote').hidden = !row.quote;
    field('blockquote').textContent = row.quote;
    field('p').textContent = row.details;
    field('bdi').textContent = row.reporter_id || (zh ? '未知' : 'Unknown');
    const href = reviewUrl(row.page_path, row.id);
    if (href) field('a').href = href;
    else field('a').replaceWith(zh ? '页面地址无效' : 'Invalid page address');
    return card;
}

function clear() {
    revision++;
    list.replaceChildren();
    login.hidden = retry.hidden = pages.hidden = true;
    status.textContent = '';
}

async function load(index, focus = false) {
    clear();
    const current = revision;
    page = index;
    status.textContent = zh ? '正在加载反馈…' : 'Loading reports…';
    if (focus) status.focus();
    try {
        const owner = await supabase.rpc('is_feedback_owner');
        if (current !== revision) return;
        if (owner.error) throw owner.error;
        if (owner.data !== true) {
            status.textContent = zh ? '仅站点所有者可查看反馈。' : 'Only the site owner can read feedback.';
            return;
        }
        element('filters').hidden = false;
        const start = index * size;
        const query = supabase.from('page_feedback')
            .select('id,created_at,reporter_id,page_path,category,details,quote,viewed_at,resolved_at', { count: 'exact' });
        const { data, count, error } = await (archive ? query.not('resolved_at','is',null) : query.is('resolved_at',null))
            .order('created_at', { ascending: false }).order('id', { ascending: false })
            .range(start, start + size - 1);
        if (current !== revision) return;
        if (error) throw error;
        if (!data.length && index) return load(index - 1, focus);
        if (!data.length) {
            status.textContent = archive ? (zh ? '暂无已解决的反馈。' : 'No resolved reports yet.')
                : (zh ? '没有待处理的反馈。' : 'No pending reports.');
            return;
        }
        list.replaceChildren(...data.map(report));
        const end = start + data.length;
        status.textContent = zh ? `第 ${start + 1}–${end} 条，共 ${count} 条反馈` : `Reports ${start + 1}–${end} of ${count}`;
        prev.disabled = index === 0;
        next.disabled = end >= count;
        pages.hidden = count <= size;
    } catch {
        if (current !== revision) return;
        status.textContent = zh ? '无法加载反馈，请稍后重试。' : 'Could not load feedback. Please try again.';
        retry.hidden = false;
    }
}

let archive = false;
const pendingButton = element('pending');
const resolvedButton = element('resolved');
pendingButton.textContent = zh ? '待处理' : 'Pending';
resolvedButton.textContent = zh ? '已解决' : 'Resolved';
for (const button of [pendingButton, resolvedButton]) {
    button.onclick = () => {
        archive = button === resolvedButton;
        pendingButton.setAttribute('aria-pressed', String(!archive));
        resolvedButton.setAttribute('aria-pressed', String(archive));
        load(0,true);
    };
}
prev.onclick = () => load(page - 1, true);
next.onclick = () => load(page + 1, true);
retry.onclick = () => load(page, true);

if (!supabase) {
    status.textContent = zh ? '反馈服务暂不可用。' : 'Feedback is unavailable.';
} else {
    let userId;
    supabase.auth.onAuthStateChange((event, session) => {
        const id = session?.user?.id ?? null;
        // Supabase also emits SIGNED_IN when the same user refocuses the tab.
        if (id === userId && event === 'SIGNED_IN') return;
        const index = id === userId ? page : 0;
        userId = id;
        element('filters').hidden = true;
        clear();
        if (!id) {
            status.textContent = zh ? '请使用站点所有者账号登录。' : 'Sign in with the site owner account.';
            login.hidden = false;
            return;
        }
        const current = revision;
        setTimeout(() => { if (current === revision) load(index); }, 0);
    });
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
}
