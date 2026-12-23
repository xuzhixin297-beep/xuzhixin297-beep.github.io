export function mountHub(root, client, physics) {
    const cn = root.dataset.cn === 'true';
    const $ = selector => root.querySelector(selector);
    const search = $('input'), list = $('.cards'), status = $('[role=status]');
    const filters = [...root.querySelectorAll('[data-kind]')];
    const kinds = physics ? ['math','physics'] : ['math'];
    const label = kind => $(`[data-kind=${kind}]`).textContent;
    const format = new Intl.DateTimeFormat(cn ? 'zh-CN' : 'en', {dateStyle:'medium',timeStyle:'short'});
    let owner, version = 0, kind = 'all', rows = [], failed = [], ready = false;

    function render() {
        for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.kind === kind));
        if (!ready) return;
        const query = search.value.trim().toLowerCase();
        const matches = rows.filter(row => (kind === 'all' || kind === row.kind) && row.name.toLowerCase().includes(query));
        list.replaceChildren();
        for (const row of matches) {
            const card = $('template').content.firstElementChild.cloneNode(true);
            card.dataset.subject = row.kind;
            card.href = $(`[data-lab=${row.kind}]`).href + '?project=' + encodeURIComponent(row.id);
            card.querySelector('small').textContent = `${label(row.kind)} · ${format.format(new Date(row.updated_at))}`;
            card.querySelector('strong').textContent = row.name;
            list.append(card);
        }
        const issues = failed.filter(k => kind === 'all' || kind === k).map(label);
        if (!physics && kind !== 'math') issues.push(cn ? '物理云端未启用' : 'Physics cloud is disabled');
        const count = matches.length;
        status.textContent = issues.length ? `${issues.join(' / ')} — ${cn?'无法显示全部作品，请稍后刷新。':'Some projects are unavailable. Try refreshing later.'}`
            : count ? (cn ? `${count} 件作品` : `${count} project${count===1?'':'s'}`)
            : query ? (cn?'没有匹配的作品，请更换关键词。':'No matches. Try another name.') : (cn?'暂无云端作品。':'No cloud projects yet.');
    }
    async function load(id, epoch) {
        const results = await Promise.allSettled(kinds.map(async subject => {
            const items = [];
            for (let offset = 0; epoch === version; offset += 100) {
                const {data,error} = await client.from(`${subject}_projects`).select('id,name,updated_at')
                    .eq('owner_id',id).order('updated_at',{ascending:false}).order('id').range(offset,offset+99);
                if (error) throw error;
                items.push(...data.map(row => ({...row,kind:subject})));
                if (data.length < 100) break;
            }
            return items;
        }));
        if (epoch !== version) return;
        failed = kinds.filter((_,i) => results[i].status === 'rejected');
        rows = results.flatMap(result => result.value || []).sort((a,b) => Date.parse(b.updated_at)-Date.parse(a.updated_at));
        ready = true;
        render();
    }
    function reset(id, force = false) {
        if (!force && owner === id) return;
        if (owner !== id) search.value = '';
        owner = id;
        const epoch = ++version;
        rows = [];
        ready = false;
        list.replaceChildren();
        $('[data-login]').hidden = !!id;
        status.textContent = id ? (cn?'正在读取作品…':'Loading projects…') : (cn?'请登录查看云端作品。':'Sign in to view cloud projects.');
        // Start requests after the Supabase auth callback releases its lock.
        if (id) setTimeout(() => { if (epoch === version) load(id,epoch); },0);
    }
    for (const button of filters) button.onclick = () => { kind = button.dataset.kind; render(); };
    search.oninput = render;
    if (!client) {
        status.textContent = cn?'云端服务未配置。':'Cloud service is not configured.';
        $('[data-refresh]').disabled = true;
        return;
    }
    $('[data-refresh]').onclick = () => reset(owner ?? null,true);
    client.auth.onAuthStateChange((_,session) => reset(session?.user.id ?? null));
}
