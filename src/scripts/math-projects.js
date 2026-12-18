import { supabase } from '../lib/supabase.js';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const fields = 'id,name,updated_at,share_token';
const pageSize = 12;
async function result(request) {
    const { data, error } = await request;
    if (error) throw error;
    return data;
}

export async function setupProjects({ t, snapshot, restore, thumbnail, editor, browse }) {
    const $ = id => document.getElementById(id);
    const dialog = $('math-projects'), list = $('projects-list'), login = $('projects-login');
    const name = $('project-name'), save = $('cloud-save'), share = $('share'), portfolio = browse || $('portfolio');
    const url = $('share-url'), params = new URLSearchParams(location.search);
    const shared = !browse && params.has('shared'), opening = shared || (!browse && params.has('project'));
    const path = browse ? new URL(browse.href).pathname : location.pathname;
    const projectPath = id => `${path}?project=${id}`;
    const tools = {
        '2d': t('2D Graph','二维绘图'), '3d': t('3D Graph','三维绘图'), geometry: t('Geometry','几何'),
        stats: t('Statistics','统计'), matrix: t('Matrix','矩阵'), experiments: t('Experiments','主题实验'),
    };
    const unavailable = t('Could not open this work. Check the link and account, or open another project.',
        '无法打开作品，请检查链接和登录账号，或从作品集打开其他作品。');
    const signIn = t('Sign in to use cloud projects. You can still save locally.', '登录后可使用云作品集，访客仍可保存到本机。');
    const conflict = t('This project changed or was removed. Reopen it or save as a new project.', '作品已变更或被删除。请重新打开或另存为新作品。');
    const failure = t('Cloud operation failed. Check your connection and refresh the portfolio.', '云操作失败，请检查网络并刷新作品集。');
    let current = null, busy = false, blocked = opening, readOnly = shared, account, generation = 0;
    const saveLabel = save?.textContent;
    if (browse) $('project-as').hidden = true;
    else name.maxLength = 80;
    portfolio.setAttribute('aria-haspopup','dialog');
    function status(text) {
        $(browse || dialog.open ? 'projects-status' : 'receipt').textContent = text;
    }
    function controls() {
        for (const button of dialog.querySelectorAll('button[type=button]')) button.disabled = busy;
        if (browse) return;
        name.disabled = save.disabled = busy || blocked;
        share.disabled = busy || blocked || (readOnly);
        portfolio.disabled = busy;
        $('project-as').disabled = busy || blocked;
        save.textContent = readOnly ? t('Save a copy','另存副本') : saveLabel;
    }
    function clearLink() {
        if (browse) return;
        url.hidden = true;
        url.value = '';
    }
    // Serialize writes. A failed restore never binds the editor to a writable project ID.
    async function run(action, loading = false) {
        if (busy) return;
        busy = true;
        controls();
        const epoch = generation;
        const check = () => { if (epoch !== generation) throw Error('session'); };
        status(t('Working…','处理中…'));
        try {
            if (!supabase) throw Error('configuration');
            if (!(loading && shared)) {
                const { session } = await result(supabase.auth.getSession());
                check();
                if (!session?.user) {
                    if (!loading && !dialog.open) dialog.showModal();
                    login.hidden = false;
                    status(signIn);
                    return;
                }
                account = session.user.id;
            }
            await action(check);
        } catch (error) {
            if (epoch === generation) status(loading ? unavailable : error.code === 'PGRST116' ? conflict : failure);
        } finally {
            busy = false;
            controls();
        }
    }
    supabase?.auth.onAuthStateChange((_, session) => {
        const id = session?.user.id ?? null;
        if (account !== undefined && account !== id) {
            generation++;
            list.replaceChildren();
            $('projects-more').hidden = true;
            clearLink();
            if (current) { current = null; blocked = true; }
            status(t('Account changed. Refresh the portfolio or reload the page.', '账号已变更，请刷新作品集或重新加载页面。'));
            controls();
        }
        account = id;
        login.hidden = !!id;
    });
    const table = () => supabase.from('math_projects');
    const match = (request, row) => request.eq('id',row.id).eq('updated_at',row.updated_at);
    function ask(initial) {
        const value = window.prompt(t('Project name (1–80 characters)','作品名称（1–80 字）'),initial)?.trim();
        if (!value || [...value].length > 80) return null;
        return value;
    }
    function showRow(row) {
        const card = $('project-card').content.firstElementChild.cloneNode(true);
        card.querySelector('h3').textContent = row.name;
        const date = new Date(row.updated_at).toLocaleString(t('en','zh-CN'),{dateStyle:'medium',timeStyle:'short'});
        const access = row.share_token ? t('Shared','已分享') : t('Private','私有');
        card.querySelector('small').textContent = `${tools[row.tool]} · ${date} · ${access}`;
        const img = card.querySelector('img');
        if (row.thumbnail) { img.src = row.thumbnail; img.hidden = false; }
        const open = card.querySelector('a');
        open.href = projectPath(row.id);
        open.onclick = event => {
            if (busy || !browse && !window.confirm(t('Open this project? Unsaved changes will be lost.', '打开此作品？未保存的更改将丢失。'))) event.preventDefault();
        };
        for (const button of card.querySelectorAll('[data-act]')) {
            const act = button.dataset.act;
            if (act === 'revoke') button.hidden = !row.share_token;
            button.onclick = () => change(act,row);
        }
        list.append(card);
    }
    async function refresh(check, more = false) {
        const start = more ? list.childElementCount : 0;
        const rows = await result(table().select(`${fields},tool,thumbnail`).order('updated_at',{ascending:false})
            .order('id').range(start,start + pageSize));
        check();
        if (!more) list.replaceChildren();
        rows.slice(0,pageSize).forEach(showRow);
        $('projects-more').hidden = rows.length <= pageSize;
        status(list.childElementCount ? '' : browse ? t('No cloud projects yet.', '暂无云作品。') : t('No cloud projects yet. Save your first one above.', '暂无云作品，可在上方另存当前作品。'));
    }
    function change(act,row) {
        const active = current?.id === row.id;
        const title = act === 'rename' ? ask(row.name) : null;
        if (act === 'rename' && !title) return;
        if (act === 'delete' && !window.confirm(t(`Permanently delete “${row.name}” and its link?`, `永久删除“${row.name}”及其分享链接？`))) return;
        if (act === 'revoke' && !window.confirm(t('Disable this link for everyone?', '让所有人的旧链接失效？'))) return;
        return run(async check => {
            if (act === 'copy') {
                const data = await result(match(table().select('snapshot,thumbnail'),row).single());
                check();
                const prefix = t('Copy of ','副本 · ');
                await result(table().insert({ ...data, name:[...prefix + row.name].slice(0,80).join('') }));
            } else if (act === 'rename') {
                const updated = await result(match(table().update({name:title}),row).select(fields).single());
                check();
                if (active && current.updated_at === row.updated_at) { current = updated; name.value = title; }
            } else if (act === 'delete') {
                await result(match(table().delete(),row).select('id').single());
                check();
                if (active) {
                    current = null;
                    clearLink();
                    history.replaceState(history.state,'',editor?.blankPath ?? `${location.pathname}?tool=${row.tool}`);
                }
            } else if (act === 'revoke') {
                await result(supabase.rpc('set_math_project_share',{project_id:row.id, enabled:false}));
                check();
                if (active) { current.share_token = null; clearLink(); }
            }
            check();
            await refresh(check);
        });
    }
    function persist(asNew, publish = false) {
        if (busy || blocked || (readOnly && !asNew)) return;
        const initial = name.value.trim() || t('Untitled','未命名');
        const title = asNew ? ask(initial) : initial;
        if (!title) return;
        if (publish && !window.confirm(t('Save and share? Anyone with this link can view and copy the latest save, including future saves. Revoke it in your portfolio.',
            '保存并分享？持链接者可查看和复制最新保存的版本，包括未来的保存。可在作品集中撤销。'))) return;
        clearLink();
        return run(async check => {
            const text = editor ? editor.snapshot() : snapshot();
            if (new TextEncoder().encode(text).length > 262144) {
                status(t('Project exceeds 256 KiB. Export locally or reduce its size.', '作品超过 256 KiB，请导出到本机或精简内容。'));
                return;
            }
            let image = '';
            try { image = await (editor ? editor.thumbnail() : thumbnail()); } catch { /* Saving the work takes priority. */ }
            check();
            const payload = { name:title, snapshot:text, thumbnail:image && image.length <= 131072 ? image : '' };
            const request = !asNew && current ? match(table().update(payload),current) : table().insert(payload);
            const saved = await result(request.select(fields).single());
            check();
            current = saved;
            editor?.saved(text);
            readOnly = false;
            name.value = saved.name;
            history.replaceState(history.state,'',projectPath(saved.id));
            if (dialog.open) dialog.close();
            status(saved.share_token ? t('Saved. The shared link is up to date.','已保存，分享链接已同步。') : t('Saved privately.','已私密保存。'));
            if (!publish) return;
            try {
                const token = await result(supabase.rpc('set_math_project_share',{project_id:saved.id,enabled:true}));
                check();
                if (!uuid.test(token)) throw Error('token');
                saved.share_token = token;
                url.value = `${location.origin}${location.pathname}?shared=${token}`;
            } catch {
                check();
                status(t('Saved. Could not verify sharing; refresh your portfolio.', '已保存，无法确认分享状态，请刷新作品集。'));
                return;
            }
            try {
                await navigator.clipboard.writeText(url.value);
                check();
                status(t('Read-only link copied. Revoke it in your portfolio.', '已复制只读链接，可在作品集中撤销。'));
            } catch {
                check();
                url.hidden = false;
                url.select();
                status(t('Copy the selected read-only link.','请复制选中的只读链接。'));
            }
        });
    }
    if (!browse) {
        save.onclick = () => persist(readOnly);
        share.onclick = () => persist(false,true);
        $('project-as').onclick = () => persist(true);
    }
    $('projects-refresh').onclick = () => run(refresh);
    $('projects-more').onclick = () => run(check => refresh(check,true));
    portfolio.onclick = event => {
        if (event?.ctrlKey || event?.metaKey || event?.shiftKey || event?.altKey) return;
        event?.preventDefault();
        dialog.showModal();
        return run(refresh);
    };
    controls();
    if (opening) {
        const id = params.get(shared ? 'shared' : 'project');
        if (!uuid.test(id) || (shared && params.has('project'))) return status(unavailable);
        await run(async check => {
            const row = await result(shared ? supabase.rpc('read_math_project',{token:id}).single()
                : table().select(`${fields},snapshot`).eq('id',id).single());
            check();
            const restored = await restore(row.snapshot);
            check();
            if (!restored) throw Error('invalid');
            if (typeof restored === 'object') editor = restored;
            current = shared ? null : row;
            name.value = row.name;
            blocked = false;
            status(shared ? t('Read-only original. Save a copy to keep changes.', '原作只读。另存副本以保留更改。') :
                row.share_token ? t('Shared project. Saving updates the link.', '作品已分享，保存将更新链接内容。') : t('Private project opened.', '已打开私有作品。'));
        },true);
    } else if (params.get('projects') === '1') await portfolio.onclick();
}
