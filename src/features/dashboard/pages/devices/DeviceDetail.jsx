import "./device.css";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import Swal from "sweetalert2";
import { Bar, Doughnut } from "react-chartjs-2";
import {
    Chart as ChartJS,
    ArcElement,
    BarElement,
    CategoryScale,
    LinearScale,
    Tooltip,
    Legend,
} from "chart.js";
import {
    useGetDeviceQuery,
    useGetDevicePageQuery,
    useGetAlarmsQuery,
} from "./deviceApiSlice";
import { useGetDeviceTypesQuery } from "./deviceTypeApiSlice";
import { useMeterPower } from "./useMeterPower";
import { commandMeta, getCommandStatus } from "./commandStatus";
import { PowerMix, normalizePowerMix } from "./detailUi";
import { getLastOnline, isOnlineAt, timeAgo, formatDateTime, getIccid, getSimPhone } from "./meterTime";
import {
    useGetImeiRangeConsumptionQuery,
    useGetYearlyImeiConsumptionQuery,
} from "../consumption/consumptionApiSlice";

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

/* ---------- helpers ---------- */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SOURCE_COLORS = { Grid: "#3b82f6", Generator: "#f5b301", Solar: "#22c55e", Battery: "#8b5cf6" };
const TARIFF_COLORS = ["#ef4444", "#f5b301", "#3b82f6", "#22c55e"];

const pad = (n) => String(n).padStart(2, "0");
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };

const num = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null;
};

const fmt = (v, digits = 1) => {
    const n = num(v);
    if (n === null) return "—";
    return n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

const sumBy = (rows, key) => rows.reduce((t, r) => t + (num(r?.data?.[key]) || 0), 0);

/* ---------- small presentational pieces ---------- */

const Kpi = ({ icon, tone, label, value, unit, hint }) => (
    <div className="dd-kpi">
        <span className={`dd-kpi__icon dd-tone-${tone}`}><i className={icon} /></span>
        <div className="dd-kpi__body">
            <div className="dd-kpi__label">{label}</div>
            <div className="dd-kpi__value">
                {value}{value !== "—" && unit ? <small> {unit}</small> : null}
            </div>
            {hint ? <div className="dd-kpi__hint">{hint}</div> : null}
        </div>
    </div>
);

const Panel = ({ title, subtitle, actions, children, className = "" }) => (
    <section className={`dd-panel ${className}`}>
        <header className="dd-panel__head">
            <div>
                <h2>{title}</h2>
                {subtitle ? <p>{subtitle}</p> : null}
            </div>
            {actions ? <div className="dd-panel__actions">{actions}</div> : null}
        </header>
        <div className="dd-panel__body">{children}</div>
    </section>
);

const Segmented = ({ value, options, onChange }) => (
    <div className="dd-seg" role="tablist">
        {options.map((o) => (
            <button
                key={o.value}
                type="button"
                role="tab"
                aria-selected={value === o.value}
                className={value === o.value ? "is-active" : ""}
                onClick={() => onChange(o.value)}
            >
                {o.label}
            </button>
        ))}
    </div>
);

const Empty = ({ icon = "far fa-chart-bar", children }) => (
    <div className="dd-empty"><i className={icon} /><span>{children}</span></div>
);

// Voltage bar: nominal 230 V, normal band 207–253 V (±10%)
const VoltageBar = ({ value }) => {
    const v = num(value);
    if (v === null) return <div className="dd-vbar dd-vbar--empty" />;
    const pct = Math.min(100, Math.max(0, ((v - 180) / (270 - 180)) * 100));
    const tone = v < 207 || v > 253 ? "danger" : "success";
    return (
        <div className="dd-vbar" title="Normal range 207–253 V">
            <span className="dd-vbar__band" />
            <span className={`dd-vbar__fill dd-vbar__fill--${tone}`} style={{ width: `${pct}%` }} />
        </div>
    );
};

/* ---------- page ---------- */

const DeviceDetail = () => {
    const { imei } = useParams();
    const navigate = useNavigate();
    const fallbackTypes = useSelector((state) => state.device.deviceTypes);

    const [rangeDays, setRangeDays] = useState(30);
    const [year, setYear] = useState(new Date().getFullYear());

    const today = isoDate(new Date());
    const rangeFrom = isoDate(daysAgo(rangeDays - 1));
    const monthStart = isoDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1));

    // live device record: every 30 s, or every 3 s while an ON/OFF command is on its way
    const [pollMs, setPollMs] = useState(30000);
    const {
        data: deviceResp,
        isLoading,
        isError,
        error,
        refetch,
        isFetching,
        fulfilledTimeStamp,
    } = useGetDeviceQuery({ imei }, { pollingInterval: pollMs });
    const commandStatus = getCommandStatus(deviceResp);
    const latestCommand = commandStatus?.latest || null;
    const commandInFlight = !!latestCommand?.in_progress;
    useEffect(() => { setPollMs(commandInFlight ? 3000 : 30000); }, [commandInFlight]);

    // Fallback: the backend's /device/detail currently fails (400) for IMEIs that don't start
    // with "250" (it reads myDevice.block.data from a raw, un-nested query). If it fails, use
    // the device from /device/search (IMEI match), which works, and take its block from the store.
    const blocks = useSelector((state) => state.block.blocks);
    const {
        data: listResp,
        isLoading: listLoading,
        isFetching: listFetching,
        refetch: refetchList,
    } = useGetDevicePageQuery({ q: imei, page: 1, limit: 50 }, { skip: !isError, pollingInterval: 30000 });

    const { data: typesResp } = useGetDeviceTypesQuery();
    const { data: rangeResp, isFetching: rangeLoading } = useGetImeiRangeConsumptionQuery(
        { imei, fromDate: rangeFrom, toDate: today }
    );
    const { data: monthResp } = useGetImeiRangeConsumptionQuery({ imei, fromDate: monthStart, toDate: today });
    const { data: yearResp, isFetching: yearLoading } = useGetYearlyImeiConsumptionQuery({ imei, year });
    const { data: alarmResp } = useGetAlarmsQuery({ from: isoDate(daysAgo(30)), to: today });

    const { setEnabled, busy: togglingEnabled } = useMeterPower();

    const device = useMemo(() => {
        if (deviceResp?.data) return deviceResp.data;
        const list = Array.isArray(listResp?.data) ? listResp.data : [];
        const found = list.find((x) => String(x.imei) === String(imei));
        if (!found) return null;
        const parse = (v) => (typeof v === "string" ? (() => { try { return JSON.parse(v); } catch { return {}; } })() : v);
        return {
            ...found,
            data: parse(found.data) || {},
            block: (blocks || []).find((b) => String(b.id) === String(found.block_id)) || null,
        };
    }, [deviceResp, listResp, blocks, imei]);
    const d = device?.data || {};
    const block = device?.block || {};
    const refreshAll = () => { refetch(); if (isError) refetchList(); };
    const refreshing = isFetching || listFetching;

    /* derived values */

    const typeName = useMemo(() => {
        const list = typesResp?.data;
        const found = Array.isArray(list) ? list.find((t) => String(t.id) === String(device?.device_type)) : null;
        return found?.name || fallbackTypes?.[device?.device_type] || (device ? `Type ${device.device_type}` : "");
    }, [typesResp, fallbackTypes, device]);

    const lastActive = getLastOnline(device);
    const isOnline = isOnlineAt(lastActive);
    const isOn = d.output !== undefined && d.output !== null ? Number(d.output) === 0 : null;
    const isDisabled = Number(d.disabled) === 1;

    const rangeRows = useMemo(() => (Array.isArray(rangeResp?.data) ? rangeResp.data : []), [rangeResp]);
    const monthRows = useMemo(() => (Array.isArray(monthResp?.data) ? monthResp.data : []), [monthResp]);
    const yearRows = useMemo(() => (Array.isArray(yearResp?.data) ? yearResp.data : []), [yearResp]);

    // Today's kWh: consToday from /device/detail (live, refreshed with the device).
    // Falls back to adding up today's consumption records when the backend doesn't send it.
    const consToday = num(device?.consToday);
    const todayFromRecords = useMemo(
        () => sumBy(monthRows.filter((r) => String(r.date_taken).slice(0, 10) === today), "total_consumption"),
        [monthRows, today]
    );
    const todayKwh = consToday !== null ? consToday : todayFromRecords;
    // This month = earlier days from the consumption records + today's live figure,
    // so it never shows less than today and today isn't counted twice.
    const monthKwh = useMemo(
        () => sumBy(monthRows.filter((r) => String(r.date_taken).slice(0, 10) !== today), "total_consumption") + (todayKwh || 0),
        [monthRows, today, todayKwh]
    );
    const rangeKwh = useMemo(() => sumBy(rangeRows, "total_consumption"), [rangeRows]);

    // The block's current power mix (percent per source), from /device/detail.
    // monitored: false means the block has no energy-source monitor (counted as grid).
    const powerMix = useMemo(() => normalizePowerMix(device?.blockPowerMix), [device]);

    const alarms = useMemo(() => {
        const rows = Array.isArray(alarmResp?.data) ? alarmResp.data : [];
        return rows
            .filter((a) => String(a.imei) === String(imei))
            .sort((a, b) => `${b.date_taken} ${b.time_taken}`.localeCompare(`${a.date_taken} ${a.time_taken}`))
            .slice(0, 8);
    }, [alarmResp, imei]);
    const activeAlarms = alarms.filter((a) => Number(a.status) === 1).length;

    /* charts */

    const dailyChart = useMemo(() => {
        const byDay = {};
        rangeRows.forEach((r) => {
            const k = String(r.date_taken).slice(0, 10);
            byDay[k] = (byDay[k] || 0) + (num(r?.data?.total_consumption) || 0);
        });
        const labels = [];
        const values = [];
        for (let i = rangeDays - 1; i >= 0; i--) {
            const dt = daysAgo(i);
            const key = isoDate(dt);
            labels.push(`${dt.getDate()} ${MONTHS[dt.getMonth()]}`);
            values.push(+(byDay[key] || 0).toFixed(2));
        }
        return {
            labels,
            datasets: [{
                label: "kWh",
                data: values,
                backgroundColor: "rgba(59, 130, 246, 0.85)",
                hoverBackgroundColor: "#3b82f6",
                borderRadius: 4,
                maxBarThickness: 22,
            }],
        };
    }, [rangeRows, rangeDays]);

    const monthlyChart = useMemo(() => {
        const sums = Array(12).fill(0);
        yearRows.forEach((r) => {
            const m = Number(r.month_taken) - 1;
            if (m >= 0 && m < 12) sums[m] += num(r?.data?.total_consumption) || 0;
        });
        return {
            labels: MONTHS,
            datasets: [{
                label: "kWh",
                data: sums.map((v) => +v.toFixed(2)),
                backgroundColor: "rgba(245, 179, 1, 0.9)",
                hoverBackgroundColor: "#f5b301",
                borderRadius: 6,
                maxBarThickness: 28,
            }],
        };
    }, [yearRows]);

    const sourceMix = useMemo(() => {
        const items = [
            ["Grid", sumBy(rangeRows, "grid_consumption")],
            ["Generator", sumBy(rangeRows, "gen_consumption")],
            ["Solar", sumBy(rangeRows, "solar_consumption")],
            ["Battery", sumBy(rangeRows, "battery_consumption")],
        ];
        const total = items.reduce((t, [, v]) => t + v, 0);
        return { items, total };
    }, [rangeRows]);

    const tariff = useMemo(() => {
        const items = [
            ["Peak", num(d.cummulative_peak_energy)],
            ["Top", num(d.cummulative_top_energy)],
            ["Flat", num(d.cummulative_flat_energy)],
            ["Valley", num(d.cummulative_bottom_energy)],
        ];
        const total = items.reduce((t, [, v]) => t + (v || 0), 0);
        return {
            total,
            items,
            chart: {
                labels: items.map(([k]) => k),
                datasets: [{
                    data: items.map(([, v]) => v || 0),
                    backgroundColor: TARIFF_COLORS,
                    borderWidth: 0,
                    hoverOffset: 6,
                }],
            },
        };
    }, [d]);

    const barOptions = useMemo(() => ({
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (ctx) => ` ${ctx.parsed.y.toLocaleString()} kWh` } },
        },
        scales: {
            x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 12 } },
            y: { beginAtZero: true, border: { display: false }, ticks: { maxTicksLimit: 5 } },
        },
    }), []);

    const doughnutOptions = useMemo(() => ({
        responsive: true,
        maintainAspectRatio: false,
        cutout: "72%",
        plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (ctx) => ` ${ctx.label}: ${ctx.parsed.toLocaleString()} kWh` } },
        },
    }), []);

    /* actions */

    // Enable / disable is the meter's admin state (data.disabled), separate from supply On/Off.
    const handleSetEnabled = async (enable) => {
        if (await setEnabled(device?.imei || imei, enable)) refreshAll();
    };

    /* states */

    if (isLoading || (isError && listLoading)) {
        return (
            <div className="dd">
                <div className="dd-skeleton dd-skeleton--hero" />
                <div className="dd-kpis">{[0, 1, 2, 3].map((i) => <div key={i} className="dd-skeleton dd-skeleton--kpi" />)}</div>
                <div className="dd-skeleton dd-skeleton--panel" />
            </div>
        );
    }

    if (!device) {
        return (
            <div className="dd">
                <div className="dd-panel dd-error">
                    <i className="fas fa-plug" />
                    <h2>Couldn't load meter {imei}</h2>
                    <p>{isError && listResp ? "No device with this IMEI was found." : (error?.data?.message || "The server could not be reached.")}</p>
                    <div className="dd-error__actions">
                        <button className="btn btn-secondary" onClick={() => navigate("/dashboard/devices")}>
                            <i className="fas fa-arrow-left" /> All devices
                        </button>
                        <button className="btn btn-primary" onClick={refreshAll}>
                            <i className="fas fa-redo" /> Try again
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    const phases = ["a", "b", "c"].map((p) => ({
        name: p.toUpperCase(),
        voltage: d[`voltage${p}`],
        current: d[`current${p}`],
        power: d[`activePower${p}`],
        pf: d[`powerfactor${p}`],
    }));
    const hasPhaseB = num(d.voltageb) > 0 || num(d.voltagec) > 0;
    const shownPhases = hasPhaseB ? phases : phases.slice(0, 1);

    return (
        <div className="dd">
            {/* ---------- hero ---------- */}
            <section className="dd-hero">
                <button className="dd-back" onClick={() => navigate("/dashboard/devices")} aria-label="Back to devices">
                    <i className="fas fa-arrow-left" />
                </button>

                <div className="dd-hero__icon"><i className="fas fa-tachometer-alt" /></div>

                <div className="dd-hero__id">
                    <div className="dd-hero__type">{typeName}</div>
                    <h1>{device.imei}</h1>
                    <div className="dd-hero__meta">
                        {block?.name ? <span><i className="fas fa-building" /> {block.name}</span> : null}
                        {block?.address ? <span><i className="fas fa-map-marker-alt" /> {block.address}</span> : null}
                        <span title={formatDateTime(lastActive)}><i className="far fa-clock" /> Last online {timeAgo(lastActive)}{lastActive ? ` · ${formatDateTime(lastActive)}` : ""}</span>
                    </div>
                </div>

                <div className="dd-hero__status">
                    <span className={`ow-pill ${isOnline ? "ow-pill--success" : "ow-pill--muted"}`}>
                        {isOnline ? "Online" : "Offline"}
                    </span>
                    {isOn !== null && (
                        <span className={`ow-pill ${isOn ? "ow-pill--success" : "ow-pill--danger"}`}>
                            Supply {isOn ? "on" : "off"}
                        </span>
                    )}
                    <span className={`ow-pill ${isDisabled ? "ow-pill--danger" : "ow-pill--success"}`}>{isDisabled ? "Disabled" : "Enabled"}</span>
                    {commandInFlight && (
                        <span className="ow-pill ow-pill--info" title={latestCommand.status_text}>
                            <i className="fas fa-circle-notch fa-spin" /> Turn {latestCommand.action}: {commandMeta(latestCommand.status).label.toLowerCase()}
                        </span>
                    )}
                    {activeAlarms > 0 && <span className="ow-pill ow-pill--warning">{activeAlarms} active alarm{activeAlarms > 1 ? "s" : ""}</span>}
                </div>

                <div className="dd-hero__actions">
                    <button className="btn btn-secondary" onClick={refreshAll} disabled={refreshing} title="Refresh now">
                        <i className={`fas fa-sync-alt ${refreshing ? "fa-spin" : ""}`} /> Refresh
                    </button>
                    {isDisabled ? (
                        <button className="btn btn-success" onClick={() => handleSetEnabled(true)} disabled={togglingEnabled}>
                            <i className={`fas ${togglingEnabled ? "fa-spinner fa-spin" : "fa-check-circle"}`} /> Enable
                        </button>
                    ) : (
                        <button className="btn btn-danger" onClick={() => handleSetEnabled(false)} disabled={togglingEnabled}>
                            <i className={`fas ${togglingEnabled ? "fa-spinner fa-spin" : "fa-ban"}`} /> Disable
                        </button>
                    )}
                </div>
            </section>

            {/* ---------- KPIs ---------- */}
            <div className="dd-kpis">
                <Kpi icon="fas fa-bolt" tone="blue" label="Lifetime energy" value={fmt(d.cummulative_total_energy, 2)} unit="kWh" hint="Meter register" />
                <Kpi icon="fas fa-plug" tone="amber" label="Current load" value={fmt(d.total_active_power, 3)} unit="kW" hint={`Updated ${timeAgo(lastActive)}`} />
                <Kpi
                    icon="far fa-sun"
                    tone="green"
                    label="Used today"
                    value={fmt(todayKwh, 2)}
                    unit="kWh"
                    hint={consToday !== null && fulfilledTimeStamp ? `${today} · updated ${timeAgo(new Date(fulfilledTimeStamp))}` : today}
                />
                <Kpi icon="far fa-calendar-alt" tone="violet" label="This month" value={fmt(monthKwh, 2)} unit="kWh" hint={`Since ${monthStart}`} />
            </div>

            {/* ---------- live readings + tariff ---------- */}
            <div className="dd-grid dd-grid--2-1">
                <Panel
                    title="Live readings"
                    subtitle={hasPhaseB ? "Three-phase supply" : "Single-phase supply"}
                    actions={<span className="dd-live"><span className="dd-live__dot" /> Auto-refresh 30 s</span>}
                >
                    <div className="dd-phases">
                        {shownPhases.map((p) => (
                            <div className="dd-phase" key={p.name}>
                                <div className="dd-phase__name">Phase {p.name}</div>
                                <div className="dd-phase__volt">
                                    <span className="dd-phase__big">{fmt(p.voltage, 1)}</span><span className="dd-unit">V</span>
                                </div>
                                <VoltageBar value={p.voltage} />
                                <dl className="dd-phase__stats">
                                    <div><dt>Current</dt><dd>{fmt(p.current, 2)} <span>A</span></dd></div>
                                    <div><dt>Power</dt><dd>{fmt(p.power, 3)} <span>kW</span></dd></div>
                                    <div><dt>Power factor</dt><dd>{fmt(p.pf, 2)}</dd></div>
                                </dl>
                            </div>
                        ))}
                    </div>
                    <div className="dd-strip">
                        <div><span>Frequency</span><strong>{fmt(d.frequency, 2)} Hz</strong></div>
                        <div><span>Total power factor</span><strong>{fmt(d.total_powerfactor, 2)}</strong></div>
                        <div><span>Total active power</span><strong>{fmt(d.total_active_power, 3)} kW</strong></div>
                    </div>
                </Panel>

                <Panel title="Energy by tariff" subtitle="Cumulative register">
                    {tariff.total > 0 ? (
                        <>
                            <div className="dd-donut">
                                <Doughnut data={tariff.chart} options={doughnutOptions} />
                                <div className="dd-donut__center">
                                    <strong>{fmt(tariff.total, 0)}</strong><span>kWh</span>
                                </div>
                            </div>
                            <ul className="dd-legend">
                                {tariff.items.map(([k, v], i) => (
                                    <li key={k}>
                                        <span className="dd-legend__dot" style={{ background: TARIFF_COLORS[i] }} />
                                        <span className="dd-legend__label">{k}</span>
                                        <span className="dd-legend__value">{fmt(v, 1)} kWh</span>
                                    </li>
                                ))}
                            </ul>
                        </>
                    ) : (
                        <Empty icon="fas fa-chart-pie">No tariff data reported yet</Empty>
                    )}
                </Panel>
            </div>

            {/* ---------- consumption charts ---------- */}
            <div className="dd-grid dd-grid--2-1">
                <Panel
                    title="Daily consumption"
                    subtitle={`${fmt(rangeKwh, 2)} kWh in the last ${rangeDays} days`}
                    actions={
                        <Segmented
                            value={rangeDays}
                            onChange={setRangeDays}
                            options={[{ value: 7, label: "7D" }, { value: 30, label: "30D" }, { value: 90, label: "90D" }]}
                        />
                    }
                >
                    <div className={`dd-chart ${rangeLoading ? "is-loading" : ""}`}>
                        {rangeRows.length ? <Bar data={dailyChart} options={barOptions} /> : <Empty>No consumption recorded in this period</Empty>}
                    </div>
                </Panel>

                <Panel title="Energy sources" subtitle={`Last ${rangeDays} days`}>
                    <PowerMix mix={powerMix} title={`Block supply now${block?.name ? ` · ${block.name}` : ""}`} />
                    {powerMix && <div className="dd-mix__sub">Consumption by source, last {rangeDays} days</div>}
                    {sourceMix.total > 0 ? (
                        <ul className="dd-sources">
                            {sourceMix.items.map(([k, v]) => {
                                const pct = sourceMix.total ? (v / sourceMix.total) * 100 : 0;
                                return (
                                    <li key={k}>
                                        <div className="dd-sources__row">
                                            <span><span className="dd-legend__dot" style={{ background: SOURCE_COLORS[k] }} />{k}</span>
                                            <span>{fmt(v, 1)} kWh · <strong>{pct.toFixed(0)}%</strong></span>
                                        </div>
                                        <div className="dd-sources__track">
                                            <span style={{ width: `${pct}%`, background: SOURCE_COLORS[k] }} />
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : (
                        <Empty icon="fas fa-solar-panel">No source breakdown in this period</Empty>
                    )}
                </Panel>
            </div>

            <div className="dd-grid dd-grid--2-1">
                <Panel
                    title="Monthly consumption"
                    subtitle={`${fmt(monthlyChart.datasets[0].data.reduce((a, b) => a + b, 0), 1)} kWh in ${year}`}
                    actions={
                        <div className="dd-year">
                            <button type="button" onClick={() => setYear((y) => y - 1)} aria-label="Previous year"><i className="fas fa-chevron-left" /></button>
                            <span>{year}</span>
                            <button type="button" onClick={() => setYear((y) => y + 1)} disabled={year >= new Date().getFullYear()} aria-label="Next year"><i className="fas fa-chevron-right" /></button>
                        </div>
                    }
                >
                    <div className={`dd-chart ${yearLoading ? "is-loading" : ""}`}>
                        {yearRows.length ? <Bar data={monthlyChart} options={barOptions} /> : <Empty>No consumption recorded in {year}</Empty>}
                    </div>
                </Panel>

                <Panel title="Recent alarms" subtitle="Last 30 days">
                    {alarms.length ? (
                        <ul className="dd-alarms">
                            {alarms.map((a) => (
                                <li key={a.id || `${a.date_taken}-${a.time_taken}-${a.type}`}>
                                    <span className={`dd-alarms__icon ${Number(a.status) === 1 ? "is-active" : ""}`}>
                                        <i className="fas fa-exclamation-triangle" />
                                    </span>
                                    <div>
                                        <div className="dd-alarms__title">
                                            {(typeof a.data === "string" && a.data && !a.data.startsWith("{")) ? a.data : `Alarm type ${a.type}`}
                                        </div>
                                        <div className="dd-alarms__time">{a.date_taken} · {a.time_taken}</div>
                                    </div>
                                    <span className={`ow-pill ${Number(a.status) === 1 ? "ow-pill--danger" : "ow-pill--muted"}`}>
                                        {Number(a.status) === 1 ? "Active" : "Cleared"}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <Empty icon="far fa-bell">No alarms in the last 30 days</Empty>
                    )}
                </Panel>
            </div>

            {/* ---------- supply (relay) commands, prepaid meters only ---------- */}
            {commandStatus !== undefined && (
                <Panel
                    title="Supply commands"
                    subtitle="Turn ON / OFF commands sent to the meter, newest first"
                    actions={commandInFlight ? <span className="dd-muted"><i className="fas fa-circle-notch fa-spin" /> Updating every 3 s</span> : null}
                >
                    {commandStatus === null ? (
                        <Empty icon="fas fa-exclamation-circle">Could not read the meter's commands</Empty>
                    ) : commandStatus.recent?.length ? (
                        <ul className="dd-cmds">
                            {commandStatus.recent.map((c) => {
                                const meta = commandMeta(c.status);
                                const created = c.created_at ? new Date(c.created_at) : null;
                                const acked = c.acked_at ? new Date(c.acked_at) : null;
                                return (
                                    <li key={c.id}>
                                        <span className={`dd-cmds__action is-${String(c.action).toLowerCase()}`}>{c.action}</span>
                                        <div className="dd-cmds__body">
                                            <div className="dd-cmds__title">
                                                Turn {c.action}
                                                <span className="dd-muted"> · {c.status_text || c.status}</span>
                                            </div>
                                            <div className="dd-cmds__time">
                                                Requested {created ? `${timeAgo(created)} · ${formatDateTime(created)}` : "—"}
                                                {acked ? ` · confirmed ${timeAgo(acked)}` : ""}
                                                {c.attempts ? ` · ${c.attempts} attempt${c.attempts > 1 ? "s" : ""}` : ""}
                                                {c.source ? ` · via ${c.source}` : ""}
                                            </div>
                                            {c.error ? <div className="dd-cmds__error">{c.error}</div> : null}
                                        </div>
                                        <span className={`ow-pill ow-pill--${meta.tone}`}>
                                            {c.in_progress ? <i className="fas fa-circle-notch fa-spin" /> : <i className={meta.icon} />} {meta.label}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : (
                        <Empty icon="fas fa-power-off">No ON/OFF commands sent to this meter yet</Empty>
                    )}
                </Panel>
            )}

            {/* ---------- device info ---------- */}
            <Panel title="Device information">
                <dl className="dd-info">
                    <div><dt>IMEI</dt><dd className="dd-mono">{device.imei}</dd></div>
                    <div><dt>Device type</dt><dd>{typeName}</dd></div>
                    <div><dt>Block</dt><dd>{block?.name || "—"}{block?.reference ? <span className="dd-muted"> · {block.reference}</span> : null}</dd></div>
                    <div><dt>Address</dt><dd>{block?.address || "—"}</dd></div>
                    <div><dt>SIM ICCID</dt><dd className="dd-mono">{getIccid(device) || "—"}</dd></div>
                    <div><dt>SIM phone number</dt><dd className="dd-mono">{getSimPhone(device) || "—"}</dd></div>
                    <div><dt>Linked device</dt><dd className="dd-mono">{device.device_link_imei || "—"}</dd></div>
                    <div><dt>Correction factor</dt><dd>{device.errorCorrectionFactor ?? "—"}</dd></div>
                    <div><dt>Last online</dt><dd>{formatDateTime(lastActive)}{lastActive ? ` (${timeAgo(lastActive)})` : ""}</dd></div>
                    <div><dt>Added</dt><dd>{device.createdAt ? new Date(device.createdAt).toLocaleDateString() : "—"}</dd></div>
                </dl>
                <div className="dd-foot">
                    Page data refreshed {fulfilledTimeStamp ? timeAgo(new Date(fulfilledTimeStamp)) : "—"}
                </div>
            </Panel>
        </div>
    );
};

export default DeviceDetail;
