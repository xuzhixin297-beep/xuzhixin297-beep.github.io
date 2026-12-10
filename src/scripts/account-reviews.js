import { supabase } from "../lib/supabase.js";
import { renderMarkdown } from "../lib/forum.js";
import {
    isMissingTable,
    isModerator,
    listPendingSubmissions,
    MISSING_TABLES_MESSAGE,
    reviewSubmission,
    sectionLabel,
} from "../lib/community.js";

const gate = document.getElementById("reviews-gate");
const statusEl = document.getElementById("reviews-status");
const pendingCard = document.getElementById("reviews-pending-card");
const pendingList = document.getElementById("reviews-pending");
const pendingEmpty = document.getElementById("reviews-pending-empty");
const historyCard = document.getElementById("reviews-history-card");
const historyList = document.getElementById("reviews-history");

function setStatus(message, tone = "") {
    if (!statusEl) return;
    statusEl.textContent = message || "";
    statusEl.dataset.tone = tone;
}

function decisionBadge(status) {
    const span = document.createElement("span");
    span.className = `review-badge review-badge-${status}`;
    span.textContent = status === "approved" ? "Published" : status === "rejected" ? "Declined" : "Pending";
    return span;
}

function reviewItem(row, { actionable }) {
    const item = document.createElement("li");
    item.className = "review-item";

    const meta = document.createElement("p");
    meta.className = "review-meta";
    meta.textContent = `${sectionLabel(row.section)} · ${row.author_name || "A reader"} · ${new Date(
        row.created_at
    ).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;

    const title = document.createElement("h3");
    title.className = "review-title";
    title.textContent = row.title;

    const abstract = document.createElement("p");
    abstract.className = "review-abstract";
    abstract.textContent = row.abstract;

    item.append(meta, title, abstract);

    const body = document.createElement("details");
    body.className = "review-body";
    const summary = document.createElement("summary");
    summary.textContent = "Read the full piece";
    const rendered = document.createElement("div");
    rendered.className = "review-body-content";
    try {
        rendered.innerHTML = renderMarkdown(row.body || "");
    } catch {
        rendered.textContent = row.body || "";
    }
    body.append(summary, rendered);
    item.append(body);

    if (!actionable) {
        const badge = decisionBadge(row.status);
        item.append(badge);
        if (row.review_note) {
            const note = document.createElement("p");
            note.className = "review-note";
            note.textContent = `Your note: ${row.review_note}`;
            item.append(note);
        }
        return item;
    }

    const noteField = document.createElement("textarea");
    noteField.rows = 2;
    noteField.className = "review-note-field";
    noteField.placeholder = "Optional note to the author (shown if declined)";

    const actions = document.createElement("div");
    actions.className = "review-actions";

    const approve = document.createElement("button");
    approve.type = "button";
    approve.className = "account-button";
    approve.textContent = "Approve and publish";

    const reject = document.createElement("button");
    reject.type = "button";
    reject.className = "account-link-button";
    reject.textContent = "Decline";

    approve.addEventListener("click", async () => {
        approve.disabled = true;
        reject.disabled = true;
        setStatus("Publishing…", "info");
        try {
            await reviewSubmission(row.id, "approve", noteField.value);
            setStatus(`Approved “${row.title}”. It appears after the next rebuild.`, "success");
            await refresh();
        } catch (error) {
            console.error(error);
            setStatus(isMissingTable(error) ? MISSING_TABLES_MESSAGE : error.message, "error");
            approve.disabled = false;
            reject.disabled = false;
        }
    });

    reject.addEventListener("click", async () => {
        approve.disabled = true;
        reject.disabled = true;
        setStatus("Declining…", "info");
        try {
            await reviewSubmission(row.id, "reject", noteField.value);
            setStatus(`Declined “${row.title}”.`, "success");
            await refresh();
        } catch (error) {
            console.error(error);
            setStatus(isMissingTable(error) ? MISSING_TABLES_MESSAGE : error.message, "error");
            approve.disabled = false;
            reject.disabled = false;
        }
    });

    actions.append(approve, reject);
    item.append(noteField, actions);
    return item;
}

async function refresh() {
    try {
        const rows = await listPendingSubmissions();
        const pending = rows.filter((row) => row.status === "pending").reverse();
        const decided = rows.filter((row) => row.status !== "pending").slice(-8).reverse();

        pendingCard.hidden = false;
        pendingList.replaceChildren();
        pendingEmpty.hidden = pending.length > 0;
        for (const row of pending) pendingList.append(reviewItem(row, { actionable: true }));

        historyCard.hidden = decided.length === 0;
        historyList.replaceChildren();
        for (const row of decided) historyList.append(reviewItem(row, { actionable: false }));
    } catch (error) {
        console.error(error);
        if (isMissingTable(error)) setStatus(MISSING_TABLES_MESSAGE, "error");
        else setStatus(error.message || "Submissions could not be loaded.", "error");
    }
}

async function boot() {
    if (!supabase) {
        setStatus("Accounts are not configured on this build.", "error");
        return;
    }
    const { data } = await supabase.auth.getUser();
    if (!data?.user) {
        gate.hidden = false;
        return;
    }
    if (!(await isModerator())) {
        setStatus("This page is only available to the site owner.", "error");
        return;
    }
    await refresh();
}

boot();
