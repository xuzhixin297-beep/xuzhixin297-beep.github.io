const tools = new Map([
  ['scientific', { factory:'ScientificCalculator', label:'Scientific', zh:'科学计算器', basic:true }],
  ['four', { factory:'FourFunctionCalculator', label:'Four-function', zh:'四则计算器', basic:true }],
  ['2d', { factory:'GraphingCalculator', label:'2D', zh:'二维' }],
  ['3d', { factory:'Calculator3D', label:'3D', zh:'三维', product:'graphing-3d' }],
  ['geometry', { factory:'Geometry', label:'Geometry', zh:'几何', product:'geometry-calculator' }]
]);
const version = '1.12';

function load(key, factory) {
  if (window.Desmos?.[factory]) return Promise.resolve(window.Desmos);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://www.desmos.com/api/v${version}/calculator.js?apiKey=${encodeURIComponent(key)}`;
    const timer = setTimeout(() => finish(false), 15000);
    function finish(ok) {
      clearTimeout(timer);
      script.onload = script.onerror = null;
      if (ok && window.Desmos?.[factory]) resolve(window.Desmos);
      else { script.remove(); reject(new Error('Desmos unavailable')); }
    }
    script.onload = () => finish(true);
    script.onerror = () => finish(false);
    document.head.append(script);
  });
}

function validate(s, product) {
  if (s?.graph?.product !== product) throw Error('Wrong tool');
  if (!Array.isArray(s?.expressions?.list) || !s.graph || typeof s.graph !== 'object' ||
      s.expressions.list.some(row=>!row || typeof row.type !== 'string')) throw Error('Invalid graph');
  return s;
}

export function mount(panel, key, project=null, onReady=null) {
  const tool = project ? project.tool : new URLSearchParams(location.search).get('tool') || '2d';
  const spec = tools.get(tool);
  if (!spec || (project && spec.basic)) throw Error('Unsupported Desmos tool');
  const draftKey = `math-lab:desmos:${tool}:v1`;
  if (project) {
    if (project.version!==2 || project.engine!=='desmos' || project.sdkVersion!==version) throw Error('Invalid project');
    validate(project.state, spec.product);
    document.documentElement.classList.add('desmos-editor');
  }
  const cn = panel.dataset.cn === 'true';
  const t = (en, zh) => cn ? zh : en;
  const el = selector => panel.querySelector(selector);
  const graph = el('.graph'), status = el('output'), retry = el('[data-retry]');
  const save = el('[data-save]'), restore = el('[data-restore]'), download = el('[data-export]');
  const label = 'Desmos ' + t(spec.label, spec.zh);
  panel.setAttribute('aria-label', label);
  el('nav strong').textContent = label;
  el('[data-native]').hidden = !!spec.basic;
  el('[data-native]').href = '?tool=' + tool;
  let calculator, baseline, draft, disposed = false;
  try { draft = localStorage.getItem(draftKey); } catch { /* Allow drawing without storage. */ }
  download.hidden = !draft;
  const state = () => JSON.stringify(calculator.getState());
  // Both basic calculators share the same SDK state shape. Tag portable files explicitly.
  const encode = text => spec.basic ? JSON.stringify({tool, state:JSON.parse(text)}) : text;
  function decode(data) {
    if (!spec.basic) return validate(data, spec.product);
    const s = data?.state;
    if (data?.tool !== tool || !Array.isArray(s?.expressions?.list) || !s.settings ||
        s.expressions.list.some(row=>typeof row?.latex !== 'string')) throw Error('Invalid calculation');
    return s;
  }
  const dirty = () => calculator && state() !== baseline;
  async function start() {
    if (!key?.trim()) {
      status.textContent = t('Desmos is not configured yet. Return to Math Lab.', 'Desmos 尚未配置，请返回数学实验室。');
      return;
    }
    retry.hidden = true;
    status.textContent = t('Loading Desmos…', '正在加载 Desmos…');
    try {
      const sdk = await load(key.trim(), spec.factory);
      if (disposed) return;
      calculator = sdk[spec.factory](graph, { language: cn ? 'zh-CN' : 'en' });
      if (project) calculator.setState(project.state);
      baseline = state();
      save.disabled = false;
      download.hidden = false;
      download.textContent = t('Export graph', '导出图形');
      restore.hidden = !draft;
      if (spec.basic) {
        panel.classList.add('ready');
        download.textContent = t('Export JSON','导出 JSON');
        el('[data-import]').hidden = false;
        status.textContent = t('Local drafts only. Export JSON to move calculations.', '仅保存本机草稿，可导出 JSON 转移计算记录。');
        return;
      }
      const editor = {
        blankPath:location.pathname+'?tool='+tool+'&engine=desmos',
        snapshot:()=>JSON.stringify({version:2,engine:'desmos',tool,sdkVersion:version,state:calculator.getState()}),
        saved:text=>{ if (JSON.stringify(JSON.parse(text).state)===state()) baseline=state(); },
        thumbnail:()=>new Promise(resolve=>{
          const timer=setTimeout(()=>resolve(''),3000);
          calculator.asyncScreenshot({width:320,height:180},png=>{clearTimeout(timer);resolve(png)});
        })
      };
      if (!document.documentElement.classList.contains('lab-embed')) {
        const cloud=el('.cloud');
        for (const id of ['project-name','cloud-save','share','portfolio','receipt','share-url','math-projects']) {
          const node=document.getElementById(id);
          if (cn && node.dataset.cn) node.textContent=node.dataset.cn;
          cloud.append(node);
        }
        const title=document.getElementById('project-name');
        title.setAttribute('aria-label',t('Project name','作品名称'));
        if (!project) title.value=label;
        await onReady?.(editor);
        cloud.hidden=false;
      }
      panel.classList.add('ready');
      el('[data-import]').hidden=el('[data-png]').hidden=false;
      status.textContent = t('Local draft and cloud project are separate.', '本机草稿与云作品分别保存。');
      return editor;
    } catch {
      calculator?.destroy?.(); calculator = null;
      save.disabled=true;
      graph.replaceChildren();
      status.textContent = t('Could not start Desmos. Retry or return to Math Lab.', 'Desmos 加载失败，请重试或返回数学实验室。');
      retry.hidden = false;
    }
  }
  retry.onclick = project ? ()=>location.reload() : start;
  const file=el('input[type=file]');
  el('[data-import]').onclick=()=>file.click();
  file.onchange=async()=>{
    const item=file.files[0]; file.value='';
    if (!item) return;
    const before=state();
    try {
      if (item.size>4194304) throw Error('size');
      const next=decode(JSON.parse(await item.text()));
      if (before!==state() || !confirm(t('Replace current work with the file? This does not save it.', '用文件替换当前内容？不会自动保存。'))) return;
      try { calculator.setState(next); } catch (error) { calculator.setState(JSON.parse(before)); throw error; }
      status.textContent=t('Imported. Save to keep it.', '已导入，请保存。');
    } catch { status.textContent=t('Wrong tool, invalid Desmos JSON or larger than 4 MiB.', '工具不匹配、Desmos JSON 无效或超过 4 MiB。'); }
  };
  el('[data-png]').onclick=()=>{
    try {
      calculator.asyncScreenshot({width:1200,height:800},png=>{
        const a=document.createElement('a');a.href=png;a.download=`desmos-${tool}.png`;a.click();
      });
    } catch { status.textContent=t('PNG export failed.', 'PNG 导出失败。'); }
  };
  save.onclick = () => {
    try {
      const previous = localStorage.getItem(draftKey);
      if (previous !== draft) {
        status.textContent = t('Draft changed elsewhere. Export this graph before reloading.', '其他页面修改了草稿，请导出当前图形后刷新。');
        return;
      }
      if (draft && !confirm(t('Replace this browser’s saved draft?', '替换此浏览器已保存的草稿？'))) return;
      const text = encode(state());
      localStorage.setItem(draftKey, text);
      draft = text; baseline = state();
      download.hidden = restore.hidden = false;
      status.textContent = t('Saved in this browser only.', '已保存到此浏览器，未上传。');
    } catch { status.textContent = t('Save failed. Export instead.', '本机保存失败，请导出。'); }
  };
  restore.onclick = () => {
    if (dirty() && !confirm(t('Discard unsaved changes?', '放弃未保存的修改？'))) return;
    const before = calculator.getState();
    try {
      const saved = decode(JSON.parse(draft));

      calculator.setState(saved);
      baseline = state();
      status.textContent = t('Draft restored.', '已恢复本机草稿。');
    } catch {
      status.textContent = t('Restore failed. Original draft retained.', '恢复失败，原草稿仍保留。');
      calculator.setState(before);
    }
  };
  download.onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([calculator ? encode(state()) : draft], {type:'application/json'}));
    link.download = `desmos-${tool}.json`; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  const full = el('[data-full]');
  function expand(on) {
    panel.classList.toggle('expanded', on);
    full.textContent = on ? t('Exit full screen', '退出全屏') : t('Full screen', '全屏');
    calculator?.resize();
  }
  full.onclick = () => expand(!panel.classList.contains('expanded'));
  window.addEventListener('keydown', e => { if (e.key === 'Escape') expand(false); });
  window.addEventListener('beforeunload', e => { if (dirty()) { e.preventDefault(); e.returnValue = true; } });
  window.addEventListener('pagehide', e => {
    if (!e.persisted) { disposed = true; calculator?.destroy(); }
  });
  return start();
}
