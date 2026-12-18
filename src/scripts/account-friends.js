import { supabase } from "../lib/supabase.js";
import { isChinesePage, personName, readerUrl, t } from "../lib/forum-i18n.js";
import { chatLink, requestFriend } from "../lib/friend-request.js";

import {
    isMissingTable,
    MISSING_TABLES_MESSAGE,
    loadFriendships,
    removeFriendship,
    respondToRequest,
    searchPeople,
} from "../lib/community.js";

const zh = isChinesePage();

const gate = document.getElementById("friends-gate");
const tools = document.getElementById("friends-tools");
const searchInput = document.getElementById("friend-search");
const results = document.getElementById("friend-results");
const incomingList = document.getElementById("friends-incoming");
const incomingCard = document.getElementById("friends-incoming-card");
const outgoingList = document.getElementById("friends-outgoing");
const outgoingCard = document.getElementById("friends-outgoing-card");
const friendsList = document.getElementById("friends-list");
const friendsCard = document.getElementById("friends-list-card");
const friendsEmpty = document.getElementById("friends-empty");
const statusEl = document.getElementById("friends-status");

let searchTimer = null;
let searchToken = 0;

function setStatus(message, tone = "") {
    if (!statusEl) return;
    statusEl.textContent = message || "";
    statusEl.dataset.tone = tone;
}

// t() only maps whole strings, so templates keep a {name} slot that we fill
// after translating. English pages get the English sentence unchanged.
function fill(template, values) {
    return template.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);
}

function avatarElement(person) {
    if (person.avatar_url) {
        const img = document.createElement("img");
        img.className = "account-avatar";
        img.src = person.avatar_url;
        img.alt = "";
        return img;
    }
    const span = document.createElement("span");
    span.className = "account-avatar account-avatar-initials";
    span.textContent = (person.display_name || "?").slice(0, 1).toUpperCase();
    return span;
}

function personRow(person, actions) {
    const item = document.createElement("li");
    item.className = "account-person";

    const identity = document.createElement("a");
    identity.className = "account-person-identity";
    identity.href = `${readerUrl(person.userId)}&from=friends`;
    identity.append(avatarElement(person));

    const text = document.createElement("div");
    text.className = "account-person-text";
    const name = document.createElement("p");
    name.className = "account-person-name";
    name.textContent = personName(person.display_name);
    text.append(name);
    const identifier = document.createElement('small');
    identifier.textContent = `ID: ${person.userId}`;
    identifier.style.overflowWrap = 'anywhere';
    text.append(identifier);
    const bio = document.createElement("p");
    bio.className = "account-person-bio";
    bio.textContent = person.bio
        ? person.bio.length > 120
            ? `${person.bio.slice(0, 120)}…`
            : person.bio
        : t("No bio yet.");
    text.append(bio);
    if (person.status === "pending") {
        const note = document.createElement("p");
        note.className = "account-request-message";
        note.textContent = person.request_message
            ? (zh ? "申请留言：" : "Request message: ") + person.request_message
            : (zh ? "早期申请未附留言。" : "This older request has no message.");
        text.append(note);
    }
    identity.append(text);

    const controls = document.createElement("div");
    controls.className = "account-person-actions";
    if (person.status === "accepted") controls.append(chatLink(person.userId));
    for (const action of actions) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = action.primary ? "account-button" : "account-link-button";
        button.textContent = action.label;
        button.addEventListener("click", async () => {
            button.disabled = true;
            try {
                await action.run();
            } catch (error) {
                console.error(error);
                if (isMissingTable(error)) setStatus(t(MISSING_TABLES_MESSAGE), "error");
                else setStatus(error.message || t("That did not work. Please retry."), "error");
            } finally {
                button.disabled = false;
                if (button.isConnected && document.activeElement === document.body) button.focus();
            }
        });
        controls.append(button);
    }

    item.append(identity, controls);
    return item;
}

function setCount(card, count) {
    if (!card) return;
    const heading = card.querySelector('h2');
    if (!heading) return;
    let badge = heading.querySelector('.account-count');
    if (count <= 0) {
        badge?.remove();
        return;
    }
    if (!badge) {
        badge = document.createElement('span');
        badge.className = 'account-count';
        heading.append(badge);
    }
    badge.textContent = String(count);
}

function renderIncoming(rows) {
    if (!incomingCard) return;
    setCount(incomingCard, rows.length);
    incomingCard.hidden = rows.length === 0;
    incomingList.replaceChildren();
    for (const row of rows) {
        incomingList.append(
            personRow(row, [
                {
                    label: t("Accept"),
                    primary: true,
                    run: async () => {
                        await respondToRequest(row.id, true);
                        setStatus(fill(t("You are now friends with {name}."), { name: row.display_name }), "success");
                        await refresh();
                    },
                },
                {
                    label: t("Decline"),
                    run: async () => {
                        await respondToRequest(row.id, false);
                        setStatus(t("Request declined."));
                        await refresh();
                    },
                },
            ])
        );
    }
}

function renderOutgoing(rows) {
    if (!outgoingCard) return;
    setCount(outgoingCard, rows.length);
    outgoingCard.hidden = rows.length === 0;
    outgoingList.replaceChildren();
    for (const row of rows) {
        outgoingList.append(
            personRow(row, [
                {
                    label: t("Cancel"),
                    run: async () => {
                        await removeFriendship(row.id);
                        setStatus(t("Request withdrawn."));
                        await refresh();
                    },
                },
            ])
        );
    }
}

function renderFriends(rows) {
    if (!friendsCard) return;
    setCount(friendsCard, rows.length);
    friendsCard.hidden = false;
    friendsList.replaceChildren();
    friendsEmpty.hidden = rows.length > 0;

    for (const row of rows) {
        friendsList.append(
            personRow(row, [
                {
                    label: t("Remove"),
                    run: async () => {
                        const prompt = fill(t("Remove {name} from your friends?"), { name: row.display_name });
                        const note = zh ? "聊天记录会保留。" : "Your chat history will be retained.";
                        if (!window.confirm(prompt + "\n" + note)) return;
                        await removeFriendship(row.id);
                        setStatus(t("Friend removed."));
                        await refresh();
                    },
                },
            ])
        );
    }
}

function renderSearchResults(rows) {
    if (!results) return;
    results.replaceChildren();

    if (!rows.length) {
        const empty = document.createElement("li");
        empty.className = "account-empty";
        empty.textContent = t("No reader matches that name.");
        results.append(empty);
        return;
    }

    for (const person of rows) {
        results.append(
            personRow(person, person.status === "accepted" ? [] : [
                {
                    label: t("Add friend"),
                    primary: true,
                    run: async () => {
                        if (!(await requestFriend(person.id))) return;
                        setStatus(fill(t("Request sent to {name}."), { name: person.display_name }), "success");
                        results.replaceChildren();
                        await refresh();
                    },
                },
            ])
        );
    }
}

async function refresh() {
    try {
        const { user, friends, incoming, outgoing } = await loadFriendships();
        if (!user) {
            if (gate) gate.hidden = false;
            return;
        }
        if (tools) tools.hidden = false;
        renderIncoming(incoming);
        renderOutgoing(outgoing);
        renderFriends(friends);
    } catch (error) {
        console.error(error);
        if (isMissingTable(error)) {
            setStatus(t(MISSING_TABLES_MESSAGE), "error");
            if (tools) tools.hidden = false;
        }
    }
}

if (searchInput) {
    searchInput.addEventListener("input", () => {
        window.clearTimeout(searchTimer);
        const query = searchInput.value.trim();
        if (query.length < 2) {
            results.replaceChildren();
            return;
        }
        searchTimer = window.setTimeout(async () => {
            const token = ++searchToken;
            try {
                const people = await searchPeople(query);
                if (token !== searchToken) return; // a newer keystroke won
                renderSearchResults(people);
            } catch (error) {
                console.error(error);
                if (isMissingTable(error)) setStatus(t(MISSING_TABLES_MESSAGE), "error");
            }
        }, 250);
    });
}

async function boot() {
    if (!supabase) {
        setStatus(t("Accounts are not configured on this build."), "error");
        return;
    }
    const { data } = await supabase.auth.getUser();
    if (!data?.user) {
        if (gate) gate.hidden = false;
        return;
    }
    await refresh();
}

boot();
