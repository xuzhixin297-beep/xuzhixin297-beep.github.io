// Editors may coexist on one page; only their owners know what has been saved.
const pages = new WeakMap();
export function guardLab(isDirty, win = globalThis.window) {
  if (!win?.document) return {confirmLeave: () => true, dispose() {}};
  if (!pages.has(win)) pages.set(win, watch(win));
  const page = pages.get(win);
  const check = () => isDirty();
  page.checks.add(check);
  return {confirmLeave: page.confirmLeave, dispose() {
    if (page.checks.delete(check) && !page.checks.size) page.stop();
  }};
}
function watch(win) {
  const doc = win.document, checks = new Set();
  let leaving = false, reset;
  function dirty() {
    for (const check of checks) if (check()) return true;
    return false;
  }
  function ask() {
    const zh = win.location.pathname.startsWith('/zh-cn/') || /^zh/i.test(doc.documentElement.lang);
    return win.confirm(zh ? '您的内容还未保存，确定要离开吗？' : 'Your changes have not been saved. Leave this page?');
  }
  function rearm() {
    leaving = false;
    win.clearTimeout(reset);
  }
  function unload(event) {
    if (leaving) { rearm(); return; }
    if (dirty()) { event.preventDefault(); event.returnValue = true; }
  }
  function linkClick(event) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const url = new URL(link.getAttribute('href'), doc.baseURI);
    if (!['http:', 'https:'].includes(url.protocol)) return;
    if (url.href.includes('#') && url.href.split('#')[0] === win.location.href.split('#')[0]) return;
    if (!dirty()) return;
    if (!ask()) { event.preventDefault(); event.stopImmediatePropagation(); return; }
    // Skip the duplicate native prompt only for an accepted document navigation.
    leaving = true;
    reset = win.setTimeout(rearm, 1000);
  }
  win.addEventListener('beforeunload', unload);
  doc.addEventListener('click', linkClick, true);
  win.addEventListener('pageshow', rearm);
  win.addEventListener('input', rearm, true);
  return {checks, confirmLeave: () => !dirty() || ask(), stop() {
    win.removeEventListener('beforeunload', unload);
    doc.removeEventListener('click', linkClick, true);
    win.removeEventListener('pageshow', rearm);
    win.removeEventListener('input', rearm, true);
    rearm();
    pages.delete(win);
  }};
}
