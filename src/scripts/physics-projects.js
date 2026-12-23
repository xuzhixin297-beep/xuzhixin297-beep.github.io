import { guardLab } from './lab-leave.js';
import { supabase } from '../lib/supabase.js';

const prefix = 'physiilab:projects:v1:';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const cloudFields = 'id,name,scene,updated_at,share_token';
const maxBytes = 2 * 1024 * 1024;
const cloudMaxBytes = 256 * 1024;
const cloudScenes = new Set(['free','rigid','rotation','tracks','fall','swing','collision','spring','incline','program','space','waves']);

export function projects(host, t, {snapshot, restore, blank, canSave = () => true, supabaseClient = import.meta.env?.PUBLIC_PHYSICS_CLOUD === 'true' ? supabase : null}) {
    const doc = host.ownerDocument, win = doc.defaultView, client = supabaseClient;
    const untitled = t('Untitled', '未命名作品');
    const invalid = t('Cannot open this snapshot. Check its format and version.', '无法打开快照，请检查格式和版本。');
    const unavailable = t('Local storage unavailable or full. Export a file instead.', '本地存储不可用或已满，请导出文件备份。');
    const conflict = t('This project changed or was deleted. Reopen it or use Save as.', '作品已更改或删除。请重新打开或另存为。');
    let current = null, cloudCurrent = null, cloudBusy = false, cloudGeneration = 0, cloudAccount;
    const cloudFailure = t('Cloud operation failed. Check your connection and sign in.', '云端操作失败，请检查网络并登录。');
    const cloudSignIn = t('Sign in to use cloud projects. Local saving and export remain available.', '登录后才能使用云作品集，本地保存和导出仍可用。');
    const cloudConflict = t('This cloud project changed or was deleted. Reopen it or save as a new project.', '云端作品已更改或删除，请重新打开或另存为新作品。');
    host.replaceChildren();
    host.classList.add('physics-projects');
    function add(parent, tag, text = '') {
        const node = doc.createElement(tag);
        node.textContent = text;
        parent.append(node);
        return node;
    }
    function button(parent, label, action) {
        const node = add(parent, 'button', label);
        node.type = 'button';
        node.onclick = action;
        return node;
    }
    const bar = add(host, 'div');
    const title = add(bar, 'input');
    // Wave playback advances time even when no initial condition changes.
    function fingerprint(data = snapshot()) {
        return JSON.stringify(data?.scene === 'waves' ? {...data, config:{...data.config, time:0}} : data);
    }
    let baseline = fingerprint(), savedName = title.value, revision = 0;
    const guard = guardLab(() => !canSave() || title.value !== savedName || fingerprint() !== baseline, win);
    const replace = () => guard.confirmLeave();
    title.maxLength = 80;
    title.placeholder = untitled;
    title.setAttribute('aria-label', t('Project name', '作品名称'));
    button(bar, t('Save locally', '保存到本机'), () => save(false));
    const cloudSave = client ? button(bar, t('Save to cloud', '保存到云端'), () => cloudPersist(false)) : null;
    const toggle = button(bar, t('Portfolio', '作品集'), () => {
        panel.hidden = !panel.hidden;
        toggle.setAttribute('aria-expanded', String(!panel.hidden));
        if (!panel.hidden) render();
    });
    toggle.setAttribute('aria-expanded', 'false');
    const status = add(host, 'div');
    status.setAttribute('role', 'status');
    const tell = text => { status.textContent = text; };
    const panel = add(host, 'section');
    panel.hidden = true;
    add(panel, 'p', t('Projects save initial conditions only, not recorded data. Clearing this browser’s site data removes local projects. Export files for backup.', '作品仅保存初始条件，不含记录数据。清除当前浏览器的站点数据会丢失本地作品，请导出文件备份。'));
    const actions = add(panel, 'div');
    button(actions, t('New', '新建'), () => {
        if (!replace()) return;
        blank();
        bind(null, '', t('New scene · not saved', '新场景 · 尚未保存'));
    });
    button(actions, t('Save as', '另存为'), () => save(true));
    const cloudSaveAs = client ? button(actions, t('Save cloud as', '云端另存为'), () => cloudPersist(true)) : null;
    const file = add(panel, 'input');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.hidden = true;
    button(actions, t('Import JSON', '导入 JSON'), () => file.click());
    button(actions, t('Export JSON', '导出 JSON'), download);
    const offline = win.location.protocol === 'file:';
    const share = offline ? null : button(actions, t('Copy snapshot link', '复制快照链接'), copyLink);

    const cloudList = client ? add(panel, 'ul') : null;
    if (cloudList) cloudList.setAttribute('aria-label', t('Cloud projects', '云端作品集'));
    const cloudRefresh = client ? button(actions, t('Refresh cloud', '刷新云端'), () => refreshCloud()) : null;
    const cloudShare = client && !offline ? button(actions, t('Save and share cloud link', '保存并分享云链接'), () => cloudPersist(false, true)) : null;
    const link = add(panel, 'input');
    link.hidden = link.readOnly = true;
    link.setAttribute('aria-label', t('Snapshot link', '快照链接'));
    link.onclick = () => link.select();
    add(panel, 'p', offline
        ? t('Offline edition: export JSON to share a snapshot. Shared copies cannot be revoked.', '离线版请导出 JSON 文件分享快照。分享后无法撤销。')
        : t('Anyone with the link can open this snapshot. Shared copies cannot be revoked or updated.', '获得链接的人都能打开快照。分享后无法撤销，也不会同步后续修改。'));
    const list = add(panel, 'ul');
    list.setAttribute('aria-label', t('Local projects', '本地作品集'));

    function bind(record, name, message, keepHash = false) {
        current = record; cloudCurrent = null;
        title.value = name;
        savedName = title.value;
        baseline = fingerprint();
        revision++;
        link.hidden = true;
        link.value = '';
        if (!keepHash && win.location.hash.startsWith('#physics=')) {
            win.history.replaceState(win.history.state, '', win.location.pathname + win.location.search);
        }
        tell(message);
        if (!panel.hidden) render();
    }
    function copyName(name) {
        const suffix = t(' (copy)', '（副本）');
        return name.slice(0, 80 - suffix.length) + suffix;
    }
    function ready() {
        if (canSave()) return true;
        link.hidden = true;
        tell(t('Correct the expressions or reset before saving, exporting or sharing.', '请先修正表达式或复位，再保存、导出或分享。'));
        return false;
    }
    function save(asNew) {
        if (!ready()) return;
        const name = title.value.trim() || untitled;
        const label = asNew && current?.name === name ? copyName(name) : name;
        try {
            const record = write(asNew ? null : current, label, snapshot());
            if (record) bind(record, label, t('Saved locally: ', '已保存到本机：') + label);
        } catch { tell(unavailable); }
    }
    // One key per project: adding a copy never rewrites unrelated or unreadable entries.
    function write(previous, name, data) {
        const key = previous?.key ?? prefix + win.crypto.getRandomValues(new Uint32Array(4)).join('-');
        const storage = win.localStorage;
        if (storage.getItem(key) !== (previous?.raw ?? null)) {
            tell(conflict);
            render();
            return;
        }
        const time = Date.now();
        const raw = JSON.stringify({name, time, data});
        storage.setItem(key, raw);
        return {key, raw, name, time};
    }
    function render() {
        list.replaceChildren();
        const rows = [];
        let damaged = false;
        try {
            const storage = win.localStorage;
            for (let i = 0; i < storage.length; i++) {
                const key = storage.key(i);
                if (!key?.startsWith(prefix)) continue;
                const raw = storage.getItem(key);
                try {
                    const {name, time, data} = JSON.parse(raw);
                    if (typeof name !== 'string' || !Number.isFinite(time) || !data) throw Error();
                    rows.push({key, raw, name, time, data});
                } catch { damaged = true; }
            }
        } catch { add(list, 'li', unavailable); return; }
        if (damaged) add(list, 'li', t('Unreadable entries were left untouched.', '无法读取的条目已保留。'));
        if (!rows.length && !damaged) add(list, 'li', t('No local projects yet.', '还没有本地作品。'));
        for (const record of rows.sort((a,b) => b.time - a.time)) {
            const {key, raw, name, time, data} = record;
            const row = add(list, 'li');
            const info = add(row, 'span', name);
            if (current?.key === key) info.append(t(' · Current', ' · 当前'));
            add(info, 'small', new Date(time).toLocaleString(t('en', 'zh-CN')));
            button(row, t('Open', '打开'), () => open(data, name, record));
            button(row, t('Duplicate', '复制'), () => {
                try {
                    if (write(null, copyName(name), data)) {
                        render();
                        tell(t('Duplicated the saved version.', '已复制保存的版本。'));
                    }
                } catch { tell(unavailable); }
            });
            button(row, t('Delete', '删除'), () => {
                if (!win.confirm(t(`Delete “${name}” from this browser? This cannot be undone.`, `从当前浏览器删除“${name}”？此操作无法撤销。`))) return;
                try {
                    if (win.localStorage.getItem(key) !== raw) { tell(conflict); render(); return; }
                    win.localStorage.removeItem(key);
                    if (current?.key === key) current = null;
                    render();
                    tell(t('Deleted locally: ', '已从本机删除：') + name);
                } catch { tell(unavailable); }
            });
        }
    }
    function open(data, name, record = null, initial = false) {
        if (!initial && !replace()) return;
        try {
            if (!restore(data)) return tell(invalid);
        } catch { return tell(invalid); }
        bind(record, name, record ? t('Opened: ', '已打开：') + name : t('Snapshot opened · save to keep a local copy.', '已打开快照 · 保存后才会加入本地作品集。'), initial);
    }
    file.onchange = async () => {
        const selected = file.files[0];
        file.value = '';
        if (!selected) return;
        if (selected.size > maxBytes) return tell(t('File exceeds 2 MiB.', '文件超过 2 MiB。'));
        try {
            const data = JSON.parse(await selected.text());
            open(data, selected.name.replace(/\.json$/i, '').slice(0,80));
        } catch { tell(invalid); }
    };
    function download() {
        if (!ready()) return;
        const blob = new win.Blob([JSON.stringify(snapshot())], {type:'application/json'});
        if (blob.size > maxBytes) return tell(t('Snapshot exceeds 2 MiB.', '快照超过 2 MiB。'));
        const a = doc.createElement('a');
        a.href = win.URL.createObjectURL(blob);
        a.download = (title.value.trim() || untitled).replace(/[\\/:*?"<>|]/g, '_') + '.json';
        a.click();
        win.setTimeout(() => win.URL.revokeObjectURL(a.href), 1000);
        tell(t('Download requested: ', '已请求下载：') + a.download);
    }
    async function copyLink() {
        if (!ready()) return;
        const url = win.location.origin + win.location.pathname + '#physics=' + encodeURIComponent(JSON.stringify(snapshot()));
        link.hidden = true;
        if (url.length > 65536) return tell(t('Link too long. Export a file instead.', '链接过长，请改用文件导出。'));
        link.value = url;
        share.disabled = true;
        try {
            await win.navigator.clipboard.writeText(url);
            if (link.value === url) tell(t('Snapshot link copied. It cannot be revoked.', '快照链接已复制，分享后无法撤销。'));
        } catch {
            if (link.value !== url) return;
            link.hidden = false;
            link.focus();
            link.select();
            tell(t('Copy the selected link manually.', '请手动复制选中的链接。'));
        } finally { share.disabled = false; }
    }
    async function cloudResult(request, first=false) {
        const {data,error} = await request;
        if (error) throw error;
        return first && Array.isArray(data) ? data[0] : data;
    }
    function cloudMatch(request, row) {
        return request.eq('id', row.id).eq('updated_at', row.updated_at);
    }
    async function cloudRun(action, anonymous=false) {
        if (!client || cloudBusy) return;
        cloudBusy = true;
        const epoch = cloudGeneration;
        try {
            if (!anonymous) {
                const {data:{session}} = await client.auth.getSession();
                if (epoch !== cloudGeneration) return;
                if (!session?.user) return tell(cloudSignIn);
                cloudAccount = session.user.id;
            }
            await action(() => { if (epoch !== cloudGeneration) throw Error('session'); });
        } catch (error) {
            if (epoch === cloudGeneration) tell(error?.code === 'PGRST116' ? cloudConflict : error?.message === 'invalid' ? invalid : cloudFailure);
        } finally { cloudBusy = false; }
    }
    async function refreshCloudUnlocked(check) {
        const rows = await cloudResult(client.from('physics_projects').select(cloudFields).order('updated_at',{ascending:false}).limit(50));
        check(); cloudList.replaceChildren();
        if (!rows.length) add(cloudList,'li',t('No cloud projects yet.','暂无云端作品。'));
        for (const row of rows) {
            const item=add(cloudList,'li'), info=add(item,'span',row.name);
            add(info,'small',`${row.scene} · ${new Date(row.updated_at).toLocaleString(t('en','zh-CN'))}`);
            button(item,t('Open','打开'),()=>cloudOpen(row)); button(item,t('Duplicate','复制'),()=>cloudCopy(row));
            button(item,t('Rename','重命名'),()=>cloudRename(row)); button(item,t('Delete','删除'),()=>cloudDelete(row));
            button(item,row.share_token?t('Revoke link','撤销链接'):t('Share','分享'),()=>cloudShareToggle(row));
        }
    }
    async function refreshCloud() { if (!cloudList) return; await cloudRun(check => refreshCloudUnlocked(check)); }
    async function cloudOpen(row, shared=false) {
        const started = revision;
        await cloudRun(async check => {
            if (started !== revision) return;
            const data = await cloudResult(shared ? client.rpc('read_physics_project',{token:row}) : client.from('physics_projects').select('name,snapshot,updated_at,id,scene').eq('id',row.id).single(), shared);
            check();
            let parsed;
            try { parsed = JSON.parse(data?.snapshot); } catch { throw Error('invalid'); }
            if (started !== revision || !replace()) return;
            if (!data || !restore(parsed)) throw Error('invalid');
            bind(null, data.name, shared?t('Read-only cloud project. Save as to keep changes.','云端作品只读，请另存为保留修改。'):t('Opened cloud project: ','已打开云端作品：')+data.name);
            cloudCurrent = shared ? null : data;
        }, shared);
    }
    function cloudPersist(asNew=false, publish=false) {
        if (!ready() || !client) return;
        const started = revision, submittedName = title.value;
        const currentSnapshot = snapshot(), name=title.value.trim()||untitled, text=JSON.stringify(currentSnapshot), scene=currentSnapshot?.scene;
        if (!cloudScenes.has(scene) || new TextEncoder().encode(text).byteLength > cloudMaxBytes) { tell(t('Cloud snapshot is invalid or exceeds 256 KiB.', '云端快照无效或超过 256 KiB。')); return; }
        cloudRun(async check => {
            if (started !== revision) return;
            const payload={name:name.slice(0,80),snapshot:text,scene};
            const req=!asNew&&cloudCurrent ? cloudMatch(client.from('physics_projects').update(payload),cloudCurrent) : client.from('physics_projects').insert(payload);
            const saved=await cloudResult(req.select(cloudFields).single()); check();
            if (started !== revision) return;
            cloudCurrent=saved;
            baseline=fingerprint(currentSnapshot);
            if (title.value === submittedName) title.value=saved.name;
            savedName=saved.name;
            tell(t('Saved to cloud: ','已保存到云端：')+saved.name);
            if (publish) {
                const token=await cloudResult(client.rpc('set_physics_project_share',{project_id:saved.id,enabled:true}));
                check(); saved.share_token=token;
                await showCloudLink(token,check);
            }
            await refreshCloudUnlocked(check);
        });
    }
    async function cloudCopy(row) {
        await cloudRun(async check=>{const data=await cloudResult(client.from('physics_projects').select('snapshot,scene').eq('id',row.id).single());check();await cloudResult(client.from('physics_projects').insert({name:copyName(row.name),snapshot:data.snapshot,scene:data.scene}));await refreshCloudUnlocked(check)});
    }
    async function cloudRename(row) { const name=win.prompt(t('Project name','作品名称'),row.name)?.trim(); if (!name) return; await cloudRun(async check=>{await cloudResult(cloudMatch(client.from('physics_projects').update({name:name.slice(0,80)}),row).select('id').single());check();await refreshCloudUnlocked(check)}) }
    async function cloudDelete(row) { if (!win.confirm(t(`Delete “${row.name}” from the cloud?`,`从云端删除“${row.name}”？`))) return; await cloudRun(async check=>{await cloudResult(cloudMatch(client.from('physics_projects').delete(),row).select('id').single());check();if(cloudCurrent?.id===row.id)cloudCurrent=null;await refreshCloudUnlocked(check)}) }
    async function showCloudLink(token,check) {
        if(!uuid.test(token)) throw Error('invalid');
        const value=win.location.origin+win.location.pathname+'?shared='+token;
        link.value=value; link.hidden=false;
        let copied=false;
        try { await win.navigator.clipboard.writeText(value); copied=true; } catch {}
        check();
        if(link.value!==value)return;
        if(!copied){link.focus();link.select()}
        tell(copied?t('Cloud link copied.','云端分享链接已复制。'):t('Copy the selected cloud link.','请复制选中的云端链接。'));
    }
    async function cloudShareToggle(row) {
        await cloudRun(async check=>{
            const token=await cloudResult(client.rpc('set_physics_project_share',{project_id:row.id,enabled:!row.share_token}));
            check();
            if(row.share_token){link.hidden=true;link.value='';tell(t('Cloud link revoked.','云端链接已撤销。'))}
            else await showCloudLink(token,check);
            await refreshCloudUnlocked(check);
        });
    }
    client?.auth.onAuthStateChange((_,session)=>{const id=session?.user?.id??null;if(cloudAccount!==undefined&&id!==cloudAccount){cloudGeneration++;cloudCurrent=null;cloudList?.replaceChildren();}cloudAccount=id});

    const hash = win.location.hash;
    const query = new URLSearchParams(win.location.search);
    if (!client && (query.has('shared') || query.has('project'))) tell(t('Cloud projects are not enabled. Ask for a snapshot link or JSON file.', '云端作品尚未启用，请向作者索取快照链接或 JSON 文件。'));
    else if (uuid.test(query.get('project'))) cloudOpen({id:query.get('project')});
    else if (uuid.test(query.get('shared'))) cloudOpen(query.get('shared'), true);
    if (hash.startsWith('#physics=')) {
        try {
            if (hash.length > 65536) throw Error();
            open(JSON.parse(decodeURIComponent(hash.slice(9))), t('Shared snapshot', '分享快照'), null, true);
        } catch { tell(invalid); }
    }
    return {
        confirmLeave: replace,
        switchScene(load) {
            if (!replace()) return false;
            load();
            bind(null, '', '');
            return true;
        },
        dispose: guard.dispose
    };
}
