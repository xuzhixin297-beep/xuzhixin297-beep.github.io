import { supabase } from './supabase.js';

// One Realtime channel per signed-in page, shared by navigation and inbox.
const listeners = new Set();
const inChat = /\/account\/messages\/?$/.test(location.pathname);
let state = { user: null, inbox: [], connected: false, error: null };
let channel, auth, timer, active, ready = false;
let generation = 0, presenceVersion = 0, visible = false, peers = new Set();

export const onlinePeers = () => peers;
export const presenceVisible = () => visible;
function publish(patch) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener(state);
}

export async function setVisible(value) {
    if (!state.user) throw new Error('Sign in required');
    const version = ++presenceVersion;
    const { data, error } = await supabase.rpc('dm_presence', { p_visible: value });
    if (error) throw error;
    if (version === presenceVersion) {
        visible = data === true;
        publish({});
    }
    return visible;
}

async function heartbeat() {
    if (!state.user || document.hidden) return;
    const version = presenceVersion;
    const { data, error } = await supabase.rpc('dm_presence', { p_visible: null });
    if (!error && version === presenceVersion && visible !== data) {
        visible = data === true;
        publish({});
    }
}

// Coalesce concurrent refreshes, but always re-query if an event arrived mid-flight.
export async function refreshMessages() {
    if (!state.user) return;
    if (active) { active.again = true; return active.promise; }
    const run = active = {};
    run.promise = (async () => {
        do {
            run.again = false;
            try {
                const [result, online] = await Promise.all([
                    supabase.rpc('dm_inbox'), inChat ? supabase.rpc('dm_online') : null,
                ]);
                if (run !== active) return;
                if (result.error) throw result.error;
                peers = new Set(online?.data?.map(row => row.peer_id) || []);
                publish({ inbox: result.data || [], error: null });
            } catch (error) {
                if (run !== active) return;
                peers = new Set();
                publish({ error });
            }
        } while (run === active && run.again);
    })().finally(() => { if (run === active) active = null; });
    return run.promise;
}

function connect(user) {
    if (ready && state.user?.id === user?.id) return;
    ready = true;
    const epoch = ++generation;
    presenceVersion++;
    active = null;
    visible = false;
    peers = new Set();
    clearTimeout(timer);
    if (channel) void supabase.removeChannel(channel);
    channel = null;
    publish({ user, inbox: [], connected: false, error: null });
    if (!user) return;
    // Run API calls outside the Supabase auth callback lock.
    timer = setTimeout(() => {
        if (epoch !== generation) return;
        void heartbeat();
        void refreshMessages();
        const changed = () => {
            if (epoch === generation) void refreshMessages();
        };
        channel = supabase.channel(`dm:${user.id}:${epoch}`);
        for (const [table, column, event] of [
            ['dm_messages', 'recipient_id', 'INSERT'], ['dm_messages', 'sender_id', 'INSERT'],
            ['dm_reads', 'reader_id', 'INSERT'], ['dm_reads', 'reader_id', 'UPDATE'],
        ]) {
            channel.on('postgres_changes', { schema: 'public', table, event, filter: `${column}=eq.${user.id}` }, changed);
        }
        channel.subscribe(status => {
            if (epoch !== generation) return;
            const connected = status === 'SUBSCRIBED';
            publish({ connected });
            if (connected) changed();
        });
    }, 0);
}

function resume() {
    if (document.hidden) return;
    void refreshMessages();
    void heartbeat();
}
function poll() {
    // Peer read cursors are private. Only dm_inbox may expose shared receipts.
    if (!document.hidden && (inChat || !state.connected || state.error)) void refreshMessages();
}
let beat, sync;
export function subscribeMessages(listener) {
    listeners.add(listener);
    if (ready || !supabase) listener(state);
    if (listeners.size === 1 && supabase) {
        auth = supabase.auth.onAuthStateChange((_, session) => connect(session?.user ?? null)).data.subscription;
        document.addEventListener('visibilitychange', resume);
        window.addEventListener('online', resume);
        beat = setInterval(heartbeat, 60000);
        sync = setInterval(poll, inChat ? 15000 : 60000);
    }
    return () => {
        listeners.delete(listener);
        if (listeners.size) return;
        auth?.unsubscribe();
        clearInterval(beat);
        clearInterval(sync);
        document.removeEventListener('visibilitychange', resume);
        window.removeEventListener('online', resume);
        connect(null);
        ready = false;
    };
}
