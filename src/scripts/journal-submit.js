import { supabase } from "../lib/supabase.js";
import { renderMarkdown } from "../lib/forum.js";
import {
    isMissingTable,
    MISSING_TABLES_MESSAGE,
    listMySubmissions,
    submitJournal,
    withdrawSubmission,
} from "../lib/community.js";

const gate = document.getElementById("submit-gate");
const form = document.getElementById("journal-submit-form");
const history = document.getElementById("submission-history");
const list = document.getElementById("submission-list");
const statusEl = document.getElementById("submission-status");
const submitButton = document.getElementById("submission-submit");
const bodyInput = document.getElementById("submission-body");
const previewBody = document.getElementById("submission-preview-body");
const DRAFT_KEY = "antemundane:journal-draft";

let previewTimer = null;
let currentUser = null;

function setStatus(message, tone = "") {
    if (!statusEl) return;
    statusEl.textContent = message || "";
    statusEl.dataset.tone = tone;
}

function saveDraft() {
    try {
        localStorage.setItem(
            DRAFT_KEY,
            JSON.stringify({
                section: document.getElementById("submission-section").value,
                title: document.getElementById("submission-title").value,
                abstract: document.getElementById("submission-abstract").value,
                body: bodyInput.value,
            })
        );
    } catch {
        /* storage full or blocked; drafts are a convenience only */
    }
}

function restoreDraft() {
    try {
        const raw = localStorage.getItem(DRAFT_KEY);
        if (!raw) return;
        const draft = JSON.parse(raw);
        if (draft.section) document.getElementById("submission-section").value = draft.section;
        if (draft.title) document.getElementById("submission-title").value = draft.title;
        if (draft.abstract) document.getElementById("submission-abstract").value = draft.abstract;
        if (draft.body) bodyInput.value = draft.body;
        renderPreview();
    } catch {
        /* ignore malformed drafts */
    }
}

function renderPreview() {
    if (!previewBody) return;
    const source = bodyInput.value.trim();
    if (!source) {
        previewBody.innerHTML =
            '<p class="journal-submit-hint">Your formatted piece appears here.</p>';
        return;
    }
    try {
        previewBody.innerHTML = renderMarkdown(source);
    } catch (error) {
        console.error("Preview failed:", error);
        previewBody.textContent = "The preview could not be rendered.";
    }
}

function schedulePreview() {
    window.clearTimeout(previewTimer);
    previewTimer = window.setTimeout(renderPreview, 180);
}

const STATUS_TEXT = {
    pending: "Waiting for the editor",
    approved: "Published",
    rejected: "Not accepted",
};

function renderHistory(rows) {
    if (!history || !list) return;
    history.hidden = false;
    list.replaceChildren();

    if (!rows.length) {
        const empty = document.createElement("li");
        empty.className = "journal-submit-empty";
        empty.textContent = "You have not submitted anything yet.";
        list.append(empty);
        return;
    }

    for (const row of rows) {
        const item = document.createElement("li");
        item.className = "journal-submit-item";

        const meta = document.createElement("p");
        meta.className = "journal-submit-meta";
        meta.textContent = `${STATUS_TEXT[row.status] || row.status} · ${new Date(
            row.created_at
        ).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;

        const title = document.createElement("h3");
        title.textContent = row.title;

        item.append(meta, title);

        if (row.review_note) {
            const note = document.createElement("p");
            note.className = "journal-submit-note";
            note.textContent = `Editor's note: ${row.review_note}`;
            item.append(note);
        }

        if (row.status === "approved") {
            const link = document.createElement("a");
            link.href = `/journal/community/${row.id}/`;
            link.className = "journal-submit-link";
            link.textContent = "Read it in the Journal →";
            item.append(link);
        }

        if (row.status === "pending") {
            const withdraw = document.createElement("button");
            withdraw.type = "button";
            withdraw.className = "account-link-button";
            withdraw.textContent = "Withdraw";
            withdraw.addEventListener("click", async () => {
                if (!window.confirm("Withdraw this submission? It will be deleted.")) return;
                withdraw.disabled = true;
                try {
                    await withdrawSubmission(row.id);
                    await refreshHistory();
                } catch (error) {
                    console.error(error);
                    setStatus("Unable to withdraw that submission.", "error");
                    withdraw.disabled = false;
                }
            });
            item.append(withdraw);
        }

        list.append(item);
    }
}

async function refreshHistory() {
    try {
        const rows = await listMySubmissions();
        renderHistory(rows);
    } catch (error) {
        console.error(error);
        if (isMissingTable(error)) setStatus(MISSING_TABLES_MESSAGE, "error");
    }
}

async function boot() {
    if (!supabase) {
        setStatus("Accounts are not configured on this build.", "error");
        return;
    }

    const { data } = await supabase.auth.getUser();
    currentUser = data?.user ?? null;

    if (!currentUser) {
        if (gate) gate.hidden = false;
        return;
    }

    if (form) form.hidden = false;
    restoreDraft();
    await refreshHistory();
}

if (form) {
    form.addEventListener("input", () => {
        saveDraft();
        schedulePreview();
    });

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        const section = document.getElementById("submission-section").value;
        const title = document.getElementById("submission-title").value.trim();
        const abstract = document.getElementById("submission-abstract").value.trim();
        const body = bodyInput.value.trim();

        if (title.length < 5 || title.length > 200) {
            setStatus("The title needs 5–200 characters.", "error");
            return;
        }
        if (abstract.length < 40 || abstract.length > 800) {
            setStatus("The abstract needs 40–800 characters.", "error");
            return;
        }
        if (body.length < 200) {
            setStatus("The body needs at least 200 characters.", "error");
            return;
        }

        submitButton.disabled = true;
        setStatus("Sending…", "info");

        try {
            await submitJournal({ section, title, abstract, body });
            localStorage.removeItem(DRAFT_KEY);
            form.reset();
            previewBody.innerHTML =
                '<p class="journal-submit-hint">Your formatted piece appears here.</p>';
            setStatus("Sent. The editor will read it soon.", "success");
            await refreshHistory();
        } catch (error) {
            console.error(error);
            if (isMissingTable(error)) {
                setStatus(MISSING_TABLES_MESSAGE, "error");
            } else {
                setStatus(error.message || "The submission could not be sent. Please retry.", "error");
            }
        } finally {
            submitButton.disabled = false;
        }
    });
}

boot();
