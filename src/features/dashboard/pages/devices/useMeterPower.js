import Swal from "sweetalert2";
import { useEnableDeviceMutation, useDisableDeviceMutation, useLazyGetDeviceQuery } from "./deviceApiSlice";
import { commandProgressHtml, getCommandStatus } from "./commandStatus";

// Enable (PUT /admin/device/enable) or disable (PUT /admin/device/disable) a meter.
// This is the meter's admin state (data.disabled), not the supply On/Off reading
// (data.output), which the meter reports itself. For prepaid meters the backend also
// queues a relay command (enable -> ON, disable -> OFF); after sending, we follow that
// command through GET /device/detail (command_status) until the meter answers.

const POLL_EVERY_MS = 3000;
const POLL_TIMES = 20; // about a minute

const parseData = (v) => {
    if (typeof v !== "string") return v || {};
    try { return JSON.parse(v) || {}; } catch { return {}; }
};

// The API marks a disabled meter with data.disabled = 1.
export const isMeterDisabled = (device) => Number(parseData(device?.data).disabled) === 1;

const errorText = (err, imei) => {
    if (err?.status === 403) return "Your session has expired. Please sign in again.";
    if (err?.status === 401) return `No meter with IMEI ${imei} was found.`;
    if (err?.status === "FETCH_ERROR") return "Could not reach the server. Check your connection and try again.";
    const m = err?.data?.message;
    if (typeof m === "string" && m.trim()) return m;
    if (m && typeof m === "object") return m.message || m.original?.sqlMessage || "The server could not save the change (database error).";
    return "Please try again.";
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const useMeterPower = () => {
    const [enableDevice, { isLoading: enabling }] = useEnableDeviceMutation();
    const [disableDevice, { isLoading: disabling }] = useDisableDeviceMutation();
    const [fetchDetail] = useLazyGetDeviceQuery();

    // command_status from a fresh /device/detail, or undefined if it isn't available.
    const readCommands = async (imei) => {
        try {
            const resp = await fetchDetail({ imei }, false).unwrap();
            return getCommandStatus(resp);
        } catch {
            return undefined;
        }
    };

    // Show the command's progress until the meter answers, the user closes the dialog,
    // or about a minute passes.
    const watchCommand = async (imei, enable, previousId) => {
        const verb = enable ? "enabled" : "disabled";
        let closed = false;
        Swal.fire({
            title: `Meter ${verb}`,
            html: commandProgressHtml(null),
            showConfirmButton: true,
            confirmButtonText: "Hide",
            allowOutsideClick: false,
            willClose: () => { closed = true; },
        });

        let latest = null;
        for (let i = 0; i < POLL_TIMES && !closed; i++) {
            const status = await readCommands(imei);
            if (closed) return;
            if (status === undefined) {
                // No command tracking for this meter (or detail unavailable): nothing to follow.
                Swal.fire({
                    title: `Meter ${verb}`,
                    text: "Saved. The command was queued for the meter.",
                    icon: "success",
                    timer: 3500,
                });
                return;
            }
            const candidate = status?.latest;
            if (candidate && candidate.id !== previousId) {
                latest = candidate;
                if (!latest.in_progress) break; // acked, failed, expired, superseded
                Swal.update({ html: commandProgressHtml(latest) });
            }
            await sleep(POLL_EVERY_MS);
        }
        if (closed) return;

        if (latest && latest.status === "acked") {
            Swal.fire({
                title: `Meter turned ${latest.action}`,
                html: commandProgressHtml(latest, { waiting: false }),
                icon: "success",
            });
        } else if (latest && !latest.in_progress) {
            Swal.fire({
                title: `Turn ${latest.action} not completed`,
                html: commandProgressHtml(latest, { waiting: false }),
                icon: "error",
            });
        } else {
            Swal.fire({
                title: "Waiting for meter",
                html: `${commandProgressHtml(latest, { waiting: false })}
                       <p class="ow-cmd__note">The meter hasn't answered yet. It will get the command the next time it reports;
                       you can follow it under <b>Supply commands</b> on the meter page.</p>`,
                icon: "info",
            });
        }
    };

    // enable = true enables the meter, false disables it. Returns true if the change was saved.
    const setEnabled = async (imei, enable) => {
        const confirm = await Swal.fire({
            title: enable ? "Enable this meter?" : "Disable this meter?",
            html: `Meter <b>${imei}</b> will be ${enable ? "enabled" : "disabled"}.`,
            icon: "warning",
            showCancelButton: true,
            confirmButtonText: enable ? "Enable" : "Disable",
            cancelButtonText: "Cancel",
            confirmButtonColor: enable ? "#16a34a" : "#dc2626",
            reverseButtons: true,
        });
        if (!confirm.isConfirmed) return false;

        // Remember the newest command before sending, so we follow the new one, not an old one.
        const before = await readCommands(imei);
        const previousId = before?.latest?.id ?? null;

        try {
            const resp = enable
                ? await enableDevice({ imei }).unwrap()
                : await disableDevice({ imei }).unwrap();
            if (resp && resp.success === false) throw Object.assign(new Error(resp.message), { data: resp });
        } catch (err) {
            Swal.fire({
                title: enable ? "Could not enable meter" : "Could not disable meter",
                text: errorText(err, imei),
                icon: "error",
            });
            return false;
        }

        if (before === undefined) {
            Swal.fire({
                title: enable ? "Meter enabled" : "Meter disabled",
                text: "Saved. The command was queued for the meter.",
                icon: "success",
                timer: 3500,
            });
        } else {
            watchCommand(imei, enable, previousId); // runs on; the caller can refresh now
        }
        return true;
    };

    return { setEnabled, busy: enabling || disabling, enabling, disabling };
};
