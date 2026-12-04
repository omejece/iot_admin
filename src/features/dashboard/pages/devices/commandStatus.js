// Relay (ON/OFF) command status for prepaid meters.
//
// GET /admin/device/detail returns data.command_status = { latest, recent } for prepaid meters,
// where each command looks like:
//   { id, command: "relay", action: "ON" | "OFF", status, status_text, done, in_progress,
//     attempts, source, error, created_at, last_sent_at, acked_at, expires_at }
// status: pending -> sent -> acked, or superseded / expired / failed.

export const COMMAND_STATUS = {
    pending: { label: "Queued", tone: "warning", icon: "fas fa-hourglass-half" },
    sent: { label: "Sent", tone: "info", icon: "fas fa-paper-plane" },
    acked: { label: "Confirmed", tone: "success", icon: "fas fa-check-circle" },
    superseded: { label: "Replaced", tone: "muted", icon: "fas fa-random" },
    expired: { label: "Expired", tone: "danger", icon: "fas fa-clock" },
    failed: { label: "Failed", tone: "danger", icon: "fas fa-times-circle" },
};

export const commandMeta = (status) =>
    COMMAND_STATUS[status] || { label: status || "Unknown", tone: "muted", icon: "fas fa-question-circle" };

// The detail response's command_status, or undefined when the meter has none (not a prepaid meter).
export const getCommandStatus = (detailResp) => detailResp?.data?.command_status;

const escapeHtml = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const STEPS = [
    { key: "pending", label: "Queued" },
    { key: "sent", label: "Sent to meter" },
    { key: "acked", label: "Meter confirmed" },
];

// HTML for the "waiting for the meter" dialog: a three-step tracker plus the server's status text.
export const commandProgressHtml = (cmd, { waiting = true } = {}) => {
    if (!cmd) {
        return `<div class="ow-cmd"><div class="ow-cmd__text"><span class="ow-cmd__spin"></span>Waiting for the command to be queued…</div></div>`;
    }
    const failed = ["superseded", "expired", "failed"].includes(cmd.status);
    const reached = cmd.status === "acked" ? 2 : cmd.status === "sent" ? 1 : 0;
    const steps = STEPS.map((s, i) => {
        let state = i < reached ? "done" : i === reached ? (cmd.status === "acked" ? "done" : failed ? "failed" : "active") : "todo";
        if (failed && i > reached) state = "todo";
        return `<li class="ow-cmd__step is-${state}"><span></span>${s.label}</li>`;
    }).join("");
    const meta = commandMeta(cmd.status);
    const attempts = cmd.attempts ? ` · ${cmd.attempts} attempt${cmd.attempts > 1 ? "s" : ""}` : "";
    return `
        <div class="ow-cmd">
            <div class="ow-cmd__action">Turn <b>${escapeHtml(cmd.action)}</b> command</div>
            <ol class="ow-cmd__steps">${steps}</ol>
            <div class="ow-cmd__text ow-cmd__text--${meta.tone}">
                ${cmd.in_progress && waiting ? '<span class="ow-cmd__spin"></span>' : `<i class="${meta.icon}"></i>`}
                ${escapeHtml(meta.label)}: ${escapeHtml(cmd.status_text || cmd.status)}${attempts}
            </div>
            ${cmd.error ? `<div class="ow-cmd__error">${escapeHtml(cmd.error)}</div>` : ""}
        </div>`;
};
