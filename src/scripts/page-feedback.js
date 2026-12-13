import { supabase } from '../lib/supabase.js';
import { href, isChinesePage } from '../lib/forum-i18n.js';

const t = (en, zh) => isChinesePage() ? zh : en;
const el = name => document.getElementById('fb-' + name);
const open = document.getElementById('feedback-open');
const dialog = document.getElementById('feedback-dialog');
const form = el('form'), link = el('link'), kind = el('kind'), note = el('note');
const status = el('status'), submit = el('submit'), pick = el('selection');
const categories = {
    typo: t('Correction or formula error','文章勘误 / 公式错误'),
    translation: t('Translation','翻译问题'), display: t('Layout or image','排版 / 图片异常'),
    link: t('Broken link','链接失效'), other: t('Other (describe below)','其他（请填写说明）'),
};
for (const [value, label] of Object.entries(categories)) kind.add(new Option(label,value));
open.querySelector('span').textContent = t('Report','反馈');
open.title = t('Report a problem','汇报问题');
el('close').setAttribute('aria-label', t('Close','关闭'));
el('link-label').textContent = t('Page on this site','站内页面链接');
el('kind-label').textContent = t('Issue','问题类型');
el('note-label').textContent = t('Comment for the site owner','给站长的批注');
el('login').textContent = t('Sign in to submit','登录后提交');
submit.textContent = t('Send to site owner','提交给站长');
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
function pathFor(value) {
    if (!/^(?:https?:\/\/|\/(?!\/))/i.test(value) || /[\\\s]|%5c/i.test(value)) return null;
    let url;
    try { url = new URL(value,location.origin); } catch { return null; }
    if (url.username || url.password || ![location.origin,'https://anteimudane.com','https://www.anteimudane.com'].includes(url.origin)
        || /^\/(?:\/|%2f)/i.test(url.pathname)) return null;
    const id = url.searchParams.get('id');
    return url.pathname + (/\/(people|forum\/post|forum\/edit)\/?$/.test(url.pathname) && uuid.test(id) ? '?id='+id : '');
}
const page = () => pathFor(location.href);
const main = document.querySelector('body > main');
const canQuote = !/^\/(zh-cn\/)?(account|login|register|people)(\/|$)/.test(location.pathname);
let selected, snapshot, observer, review = false, epoch = 0, choosing = false;
function capture() {
    const selection = window.getSelection();
    if (!canQuote || !selection?.rangeCount || selection.isCollapsed) return null;
    const range = selection.getRangeAt(0);
    if (!main.contains(range.commonAncestorContainer)) return null;
    const before = document.createRange();
    before.selectNodeContents(main);
    before.setEnd(range.startContainer,range.startOffset);
    const quote = range.toString();
    if (!quote.trim() || Array.from(quote).length > 500) return null;
    return {range,quote,start:before.toString().length};
}
function highlight(range) {
    if (window.CSS?.highlights && window.Highlight) CSS.highlights.set('page-correction',new Highlight(range));
    const rect = range.getBoundingClientRect?.();
    if (rect && innerWidth > 760 && rect.right > innerWidth - 410 && rect.left > 395) dialog.style.inset = '0 auto 0 2vw';
}
function attach(value) {
    selected = value;
    window.CSS?.highlights?.delete('page-correction');
    dialog.style.inset = '';
    el('quote').hidden = !value;
    el('quote').textContent = value?.quote || '';
    pick.textContent = value ? t('Remove excerpt','移除摘录') : t('Select text on this page','回到页面选取原文');
    if (value?.range) highlight(value.range);
}
function locate(row) {
    const content = main.textContent;
    let start = row.quote_start;
    if (start == null || !content.startsWith(row.quote,start)) {
        start = content.indexOf(row.quote);
        if (start < 0 || content.lastIndexOf(row.quote) !== start) return false;
    }
    const walker = document.createTreeWalker(main,NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let offset = 0, found = false;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const end = offset+n.length;
        if (!found && start < end) { range.setStart(n,start-offset); found=true; }
        if (found && start+row.quote.length <= end) {
            range.setEnd(n,start+row.quote.length-offset);
            if (range.toString() !== row.quote) return false;
            range.startContainer.parentElement.closest('details')?.setAttribute('open','');
            const rect = range.getBoundingClientRect();
            window.scrollBy(0,rect.top-innerHeight*.24);
            highlight(range);
            return true;
        }
        offset=end;
    }
    return false;
}
function reset() {
    epoch++;
    observer?.disconnect();
    attach(null);
    form.reset();
    status.textContent = '';
    review = choosing = false;
    open.querySelector('span').textContent = t('Report','反馈');
}
el('close').onclick = () => dialog.close();
dialog.onclose = () => { if (!choosing && !dialog.open) reset(); };
function mode(readonly) {
    review = readonly;
    el('title').textContent = readonly ? t('Private feedback','私密批注') : open.title;
    kind.disabled = link.readOnly = note.readOnly = readonly;
    submit.hidden = readonly;
    submit.disabled = false;
    el('login').hidden = true;
    pick.hidden = readonly || !canQuote;
}
// On mobile, expanding the collapsed rail may clear the selection before Report is tapped.
const toggle = document.getElementById('tools-toggle');
toggle.addEventListener('pointerdown', () => { snapshot = capture(); });
document.addEventListener('pointerdown', e => {
    if (!e.target.closest('#page-tools')) snapshot = null;
}, true);
open.addEventListener('pointerdown', () => { snapshot = capture() || snapshot; });
open.onclick = async () => {
    const token = ++epoch;
    const quote = snapshot || capture();
    snapshot = null;
    choosing = false;
    mode(false);
    link.value = location.origin + page();
    attach(quote);
    status.textContent = canQuote && !quote ? t('Select up to 500 characters before reporting.','可先选中最多 500 字原文，再点反馈。') : t('Private · only the site owner can review this.','私密反馈，仅站长可查阅。');
    dialog.showModal();
    const session = await supabase?.auth.getSession();
    if (token !== epoch || !dialog.open) return;
    if (!session?.data.session) {
        submit.hidden = true;
        el('login').hidden = false;
        el('login').href = href('/login/')+'?next='+encodeURIComponent(page());
    }
};
el('login').onclick = () => dialog.close();
pick.onclick = () => {
    if (selected) return attach(null);
    choosing = true;
    open.querySelector('span').textContent = t('Attach','附选文');
    dialog.close();
};
link.oninput = () => {
    link.setCustomValidity('');
    if (pathFor(link.value.trim()) !== page()) attach(null);
};
kind.onchange = () => { note.required = kind.value === 'other'; };
form.onsubmit = async event => {
    event.preventDefault();
    if (review || submit.disabled || submit.hidden) return;
    const path = pathFor(link.value.trim());
    if (!path) {
        link.setCustomValidity(t('Use a link on this site.','请填写本站链接。'));
        link.reportValidity(); return;
    }
    if (kind.value === 'other' && !note.value.trim()) {
        status.textContent = t('Describe the issue first.','请填写具体问题。'); note.focus(); return;
    }
    const token = epoch;
    const excerpt = path === page() ? selected : null;
    submit.disabled = true;
    status.textContent = t('Sending…','正在提交…');
    try {
        const {error} = await supabase.from('page_feedback').insert({page_path:path,category:kind.value,
            details:note.value.trim(),quote:excerpt?.quote || '',quote_start:excerpt?.start ?? null});
        if (error) throw error;
        if (token !== epoch) return;
        mode(true);
        el('title').textContent = t('Feedback sent','反馈已提交');
        status.textContent = t('Thank you. Only the site owner can review this.','谢谢，站长可以在反馈箱中查看。');
    } catch {
        if (token !== epoch) return;
        submit.disabled = false;
        status.textContent = t('Submission not confirmed. Check your connection and login.','未确认提交成功，请检查网络和登录状态。');
    }
};
async function showReview() {
    const id = location.hash.slice('#feedback='.length);
    if (!location.hash.startsWith('#feedback=') || !uuid.test(id) || !supabase) return;
    const token = ++epoch;
    const {data:row,error} = await supabase.from('page_feedback').select('page_path,category,details,quote,quote_start,viewed_at').eq('id',id).maybeSingle();
    if (token !== epoch || error || !row || row.page_path !== page() || dialog.open) return;
    mode(true);
    link.value = location.origin+row.page_path;
    kind.value = row.category;
    note.value = row.details;
    attach(row.quote ? row : null);
    dialog.showModal();
    if (!row.viewed_at) {
        supabase.rpc('feedback_review',{p_id:id}).then(({data}) => {
            if (data) window.dispatchEvent(new Event('feedback-changed'));
        }, () => {});
    }
    if (row.quote && !locate(row)) {
        status.textContent = t('Original location unavailable. See the excerpt above.','原文位置暂无法确定，请参考摘录。');
        observer = new MutationObserver(() => {
            if (locate(row)) { observer.disconnect(); status.textContent=''; }
        });
        observer.observe(main,{subtree:true,childList:true,characterData:true});
        const active = observer;
        setTimeout(() => active.disconnect(),10000);
    }
}
let account;
function clearPrivateView() {
    dialog.close(); reset(); snapshot = null;
}
supabase?.auth.onAuthStateChange((event, session) => {
    const next = session?.user?.id ?? null;
    if (event === 'SIGNED_OUT' || (account !== undefined && next !== account)) clearPrivateView();
    account = next;
});
window.addEventListener('pagehide', clearPrivateView);
void showReview();
