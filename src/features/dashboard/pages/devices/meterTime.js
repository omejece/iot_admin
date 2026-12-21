// Helpers for when a meter last reported ("last online").

export const ONLINE_WINDOW_MIN = 15; // a meter that reported within this many minutes counts as online

// Meter timestamps look like "2026-12-4 9:5:3" (server local time, no zero padding).
export const parseMeterTime = (s) => {
    if (!s || typeof s !== "string") return null;
    const p = s.trim().split(/[-\s:T]/).map(Number);
    if (p.length < 3 || p.some((x) => Number.isNaN(x))) return null;
    const d = new Date(p[0], p[1] - 1, p[2], p[3] || 0, p[4] || 0, p[5] || 0);
    return Number.isNaN(d.getTime()) ? null : d;
};

export const timeAgo = (d) => {
    if (!d) return "never";
    const sec = Math.max(0, Math.round((Date.now() - d.getTime()) / 1000));
    if (sec < 60) return "just now";
    const min = Math.round(sec / 60);
    if (min < 60) return `${min} min ago`;
    const hr = Math.round(min / 60);
    if (hr < 48) return `${hr} h ago`;
    return `${Math.round(hr / 24)} days ago`;
};

export const formatDateTime = (d) =>
    d ? d.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

const parseData = (v) => {
    if (typeof v !== "string") return v || {};
    try { return JSON.parse(v) || {}; } catch { return {}; }
};

// Any timestamp the backend may send: epoch seconds or ms, an ISO string with a zone,
// or the meter's own "2026-12-4 9:5:3" (server local time).
export const parseAnyTime = (v) => {
    if (v === undefined || v === null || v === "") return null;
    if (typeof v === "number" || /^\d{10,13}$/.test(String(v))) {
        const n = Number(v);
        const d = new Date(n < 1e12 ? n * 1000 : n);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    if (typeof v === "string" && /(Z|[+-]\d{2}:?\d{2})$/.test(v.trim())) {
        const d = new Date(v);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    return parseMeterTime(String(v));
};

// When the meter last reported. data.last_online is the backend's online marker;
// older records without it fall back to data.last_active, then the row's updatedAt.
export const getLastOnline = (device) => {
    if (!device) return null;
    const data = parseData(device.data);
    return parseAnyTime(data.last_online)
        || parseAnyTime(data.last_active)
        || (device.updatedAt ? new Date(device.updatedAt) : null);
};

// SIM card ICCID from data.simcard_iccd. The meter sends trailing junk after the number
// (e.g. "89234010004813456778\u0018"), so keep only the run of digits starting at "89".
export const getIccid = (device) => {
    if (!device) return '';
    const raw = String(parseData(device.data).simcard_iccd ?? '');
    const m = raw.match(/89\d+/) || raw.match(/\d{10,}/);
    return m ? m[0] : '';
};

// SIM card phone number, entered on the device list and saved in data.simcard_phone.
export const getSimPhone = (device) => (device ? String(parseData(device.data).simcard_phone ?? '').trim() : '');

export const isOnlineAt = (date) =>
    date ? (Date.now() - date.getTime()) / 60000 <= ONLINE_WINDOW_MIN : false;
