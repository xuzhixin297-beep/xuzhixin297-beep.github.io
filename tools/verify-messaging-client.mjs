// Local mock of Supabase transport. No network or real sessions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { setTimeout as wait } from 'node:timers/promises';
const { window } = new JSDOM(`<a data-messages-link><span data-unread></span></a><nav class="account-nav"><a><span data-unread></span></a></nav>`, {url:'https://example.org/zh-cn/account/messages/'});
const { document, location } = window;
const source = path => readFileSync(new URL('../src/'+path, import.meta.url),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
let auth, status, event, channels = 0, unread = 1, delayed;
const client = {
    auth: {onAuthStateChange(cb) { auth = cb; return {data:{subscription:{unsubscribe(){}}}}; }},
    channel() {
        channels++;
        return {on(_,filter,fn){ if(filter.column !== 'reader_id') event = fn; return this; }, subscribe(fn){ status = fn; }};
    },
    removeChannel(){ channels--; },
    async rpc(name){
        if(name === 'dm_inbox') return delayed || {data:[{unread}]};
        return {data:name === 'dm_online' ? [] : false};
    },
};
const init = new Function('window','document','location','supabase','isSupabaseConfigured','localeFromPathname','localizePath',
    source('lib/messaging.js')+'\n'+source('scripts/auth-nav.js')+'\nreturn {subscribeMessages,refreshMessages}');
const api = init(window,document,location,client,false,()=> 'zh-cn',p=>'/zh-cn'+p);
let current;
api.subscribeMessages(value => current=value);
const check = text => {for(const badge of document.querySelectorAll('[data-unread]')) {assert.equal(badge.textContent,text);assert.equal(badge.hidden,!text);}};
auth('SIGNED_IN',{user:{id:'first'}});
await wait(10);
assert.equal(channels,1); check('1');
unread=120; event(); await wait(0); check('99+');
status('CHANNEL_ERROR'); assert.equal(current.connected,false);
unread=0; status('SUBSCRIBED'); await wait(0); check('');
let release;
delayed=new Promise(resolve=>release=resolve);
const pending=api.refreshMessages();
auth('SIGNED_OUT',null); assert.equal(channels,0);
delayed=null; unread=3; auth('SIGNED_IN',{user:{id:'second'}}); await wait(10);
release({data:[{unread:42}]}); await pending; check('3');
auth('SIGNED_OUT',null); check(''); assert.equal(current.inbox.length,0);
console.log('PASS shared subscription, unread badges, reconnect, late response after account change, sign-out');
window.close();
process.exit(0);
