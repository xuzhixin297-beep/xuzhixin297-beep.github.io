// After astro build: exercise rendered templates against a mock transport.
import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const now = new Date().toISOString();
const row = {id:'11111111-1111-1111-1111-111111111111',created_at:now,page_path:'/physics/',category:'link',details:'test'};
const script = name => readFileSync(`src/scripts/${name}.js`,'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
for (const page of ['feedback','messages']) {
    const owner = page === 'feedback';
    const {window:w} = new JSDOM(readFileSync(`dist/account/${page}/index.html`,'utf8'),{url:`https://example.org/zh-cn/account/${page}/`,runScripts:'outside-only',pretendToBeVisual:true});
    const $ = selector => w.document.querySelector(selector);
    const listeners = [];
    w.supabase = {
        auth:{onAuthStateChange(cb){listeners.push(cb)}},
        async rpc(name,args){
            if(name==='feedback_badges') return {data:{unseen:+!row.viewed_at,unread:+(!owner&&!row.notice_read_at)}};
            if(name==='feedback_review'){row.viewed_at=now;if(args.p_resolve)row.resolved_at=now;}
            if(name==='feedback_notices') return {data:[row]};
            if(name==='feedback_ack') row.notice_read_at=now;
            return {data:true};
        },
        from(){return {select(){return this},is(){return this},not(){this.archive=true;return this},order(){return this},range(){const data=!!this.archive===!!row.resolved_at?[{...row}]:[];return {data,count:data.length}}}}
    };
    w.eval(script('feedback-alerts')+'\nwatchFeedback(n=>window.count=n)');
    if(owner) w.eval(script('feedback-inbox'));
    listeners.forEach(cb=>cb('INITIAL_SESSION',{user:{id:page}}));
    await wait(25);
    if(owner){
        assert($('[data-feedback-owner][data-unseen]'));
        assert($('#feedback-list .unseen'));
        assert(!$('#feedback-list button').closest('details'));
        assert.equal($('#feedback-list button').textContent,'标记为已解决');
        $('#feedback-list summary').click();await wait(15);
        assert.equal($('#feedback-list span').textContent,'已查看 · 待处理');
        $('#feedback-pending').click();await wait(10);
        assert.equal($('#feedback-list span').textContent,'已查看 · 待处理');
        assert(!row.resolved_at && row.viewed_at);
        assert(!$('[data-feedback-owner][data-unseen]'));
        $('#feedback-list button').click();await wait(10);
        assert(!$('#feedback-list article'));
        $('#feedback-resolved').click();await wait(10);
        assert.equal($('#feedback-list span').textContent,'已解决');
        assert($('#feedback-list button').hidden);
    }else{
        assert.equal(w.count,1);
        assert.match($('[data-notices]').textContent,/问题已解决/);
        $('[data-notices] button').click();await wait(10);
        assert.equal(w.count,0);
        listeners.forEach(cb=>cb('SIGNED_OUT',null));
        assert.equal($('[data-notices]').textContent,'');
    }
    w.close();
}
console.log('PASS owner dots, expand, resolve, archive, reporter notice, ack and sign-out');
