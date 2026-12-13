import { isMissingTable, MISSING_TABLES_MESSAGE, sendFriendRequest } from "./community.js";
import { href, isChinesePage, t } from "./forum-i18n.js";

export function chatLink(peerId) {
    const link = document.createElement("a");
    link.className = "account-button";
    link.href = `${href("/account/messages/")}?peer=${encodeURIComponent(peerId)}`;
    link.textContent = isChinesePage() ? "聊天" : "Chat";
    return link;
}

function requestError(error, zh) {
    if (isMissingTable(error) || error.code === "PGRST204") return t(MISSING_TABLES_MESSAGE);
    const known = {
        "You are already friends.": "你们已经是好友了。",
        "You already sent this person a request.": "你已经给对方发送了好友请求。",
        "This person already sent you a request. Accept it instead.": "对方已向你发送好友请求，请在好友页面接受。",
        "Sign in to add friends.": "请先登录再添加好友。",
    };
    if (Object.hasOwn(known, error.message)) return zh ? known[error.message] : error.message;
    return t("The request could not be sent.");
}

export async function requestFriend(peerId) {
    const zh = isChinesePage();
    const dialog = document.createElement("dialog");
    dialog.className = "friend-request-dialog";
    dialog.setAttribute("aria-labelledby", "friend-request-title");
    dialog.innerHTML = `
        <form novalidate>
            <h2 id="friend-request-title">${zh ? "发送好友请求" : "Send a friend request"}</h2>
            <div class="account-field">
                <label for="friend-message">${zh ? "申请留言（必填，1–100 个字符）" : "Message (required, 1–100 characters)"}</label>
                <textarea id="friend-message" rows="4" required autofocus aria-describedby="friend-count friend-error"></textarea>
                <output id="friend-count" for="friend-message">0 / 100</output>
                <p id="friend-error" role="alert"></p>
            </div>
            <div class="account-person-actions">
                <button type="button" class="account-button">${t("Cancel")}</button>
                <button type="submit" class="account-button">${zh ? "发送请求" : "Send request"}</button>
            </div>
        </form>`;
    const form = dialog.querySelector("form");
    const field = dialog.querySelector("textarea");
    const count = dialog.querySelector("output");
    const feedback = dialog.querySelector("[role=alert]");
    const [cancel, submit] = dialog.querySelectorAll("button");
    const sendLabel = submit.textContent;
    // maxlength counts UTF-16 units, unlike PostgreSQL char_length.
    field.addEventListener("input", () => {
        count.textContent = `${Array.from(field.value.trim()).length} / 100`;
        field.removeAttribute("aria-invalid");
        feedback.textContent = "";
    });
    cancel.addEventListener("click", () => dialog.close());
    dialog.addEventListener("cancel", (event) => {
        if (submit.disabled) event.preventDefault();
    });
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (submit.disabled) return;
        const message = field.value.trim();
        if (!message || Array.from(message).length > 100) {
            feedback.textContent = zh ? "请输入 1–100 个字符的非空留言。" : "Enter a nonblank message of 1–100 characters.";
            field.setAttribute("aria-invalid", "true");
            field.focus();
            return;
        }
        feedback.textContent = "";
        field.readOnly = cancel.disabled = submit.disabled = true;
        submit.textContent = zh ? "发送中…" : "Sending…";
        try {
            await sendFriendRequest(peerId, message);
            dialog.close("sent");
        } catch (error) {
            field.readOnly = cancel.disabled = submit.disabled = false;
            submit.textContent = sendLabel;
            feedback.textContent = requestError(error, zh);
            field.focus();
        }
    });
    document.body.append(dialog);
    try {
        const closed = new Promise((resolve) => dialog.addEventListener("close", resolve, { once: true }));
        dialog.showModal();
        await closed;
        return dialog.returnValue === "sent";
    } finally {
        dialog.remove();
    }
}
