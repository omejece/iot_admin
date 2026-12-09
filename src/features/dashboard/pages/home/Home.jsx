import "../devices/device.css";
import "../blocks/blockList.css";
import "../blocks/blockDetail.css";
import "./home.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bar } from "react-chartjs-2";
import { Chart as ChartJS, BarElement, CategoryScale, LinearScale, Tooltip, Legend } from "chart.js";
import { useGetBlocksQuery } from "../blocks/blockApiSlice";
import { useGetMerchantsQuery } from "../merchants/merchantApiSlice";
import { useGetDevicePageQuery, useGetAlarmsQuery } from "../devices/deviceApiSlice";
import { useGetDeviceTypesQuery } from "../devices/deviceTypeApiSlice";
import { useGetConsumptionReportQuery, useGetYearlyConsumptionQuery } from "../consumption/consumptionApiSlice";
import { selectCurrentUser } from "../../../auth/authSlice";
import {
    MONTHS, SOURCE_COLORS, isoDate, daysAgo, num, fmt,
    Kpi, Panel, Segmented, Empty, YearPicker, DonutChart, powerMixFromBlock,
} from "../devices/detailUi";

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend);

const SOURCES = [
    ["Grid", "grid_consumption"],
    ["Generator", "gen_consumption"],
    ["Solar", "solar_consumption"],
    ["Battery", "battery_consumption"],
];
const TYPE_COLORS = ["#3b82f6", "#22c55e", "#f5b301", "#8b5cf6", "#ef4444", "#06b6d4", "#ec4899", "#64748b"];

const val = (r, key) => num(r?.data?.[key]) || 0;
const dayKey = (r) => String(r?.date_taken || "").slice(0, 10);
const rowsOf = (resp) => (Array.isArray(resp?.data) ? resp.data : []);
const parseData = (v) => {
    if (typeof v !== "string") return v || {};
    try { return JSON.parse(v) || {}; } catch { return {}; }
};

const greeting = () => {
    const h = new Date().getHours();
    return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};

// Percent change, or null when there is nothing to compare with.
const change = (now, before) => (before > 0 ? ((now - before) / before) * 100 : null);

const stackedOptions = (stacked) => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false },
    plugins: {
        legend: { display: stacked, position: "bottom", labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true } },
        tooltip: {
            callbacks: {
                label: (ctx) => ` ${ctx.dataset.label}: ${ctx.parsed.y.toLocaleString(undefined, { maximumFractionDigits: 2 })} kWh`,
                footer: (items) => items.length > 1
                    ? `Total: ${items.reduce((t, i) => t + i.parsed.y, 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} kWh`
                    : "",
            },
        },
    },
    scales: {
        x: { stacked, grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 12 } },
        y: { stacked, beginAtZero: true, border: { display: false }, ticks: { maxTicksLimit: 5 } },
    },
});

// Bars per label, stacked by source when the records carry a source breakdown.
const buildChart = (keys, labels, groups, hasSources, color) => ({
    labels,
    datasets: hasSources
        ? SOURCES.map(([label]) => ({
            label,
            data: keys.map((k) => +((groups[k]?.[label]) || 0).toFixed(2)),
            backgroundColor: SOURCE_COLORS[label],
            borderRadius: 3,
            maxBarThickness: 28,
            stack: "kwh",
        }))
        : [{
            label: "Total",
            data: keys.map((k) => +((groups[k]?.total) || 0).toFixed(2)),
            backgroundColor: color,
            borderRadius: 4,
            maxBarThickness: 28,
        }],
});

const groupRows = (rows, keyOf) => {
    const g = {};
    rows.forEach((r) => {
        const k = keyOf(r);
        if (!g[k]) g[k] = { total: 0 };
        SOURCES.forEach(([label, key]) => { g[k][label] = (g[k][label] || 0) + val(r, key); });
        g[k].total += val(r, "total_consumption");
    });
    return g;
};

// Meters of one type: asks the device list for 1 row and reads the total from its pagination.
// Renders nothing; reports the count to the page so all types can share one chart.
const TypeCountProbe = ({ typeId, onCount }) => {
    const { data, isSuccess } = useGetDevicePageQuery({ page: 1, limit: 1, device_type: typeId });
    const count = Number(data?.pagination?.total ?? (Array.isArray(data?.data) ? data.data.length : 0)) || 0;
    useEffect(() => { if (isSuccess) onCount(typeId, count); }, [isSuccess, count, typeId, onCount]);
    return null;
};

const Home = () => {
    const navigate = useNavigate();
    const user = selectCurrentUser();
    const name = user?.name || user?.fullname || user?.first_name || user?.firstname || "";

    const [trendDays, setTrendDays] = useState(30);
    const [year, setYear] = useState(new Date().getFullYear());

    const today = isoDate(new Date());
    const yesterday = isoDate(daysAgo(1));
    const from = isoDate(daysAgo(Math.max(trendDays, 14) - 1)); // at least 2 weeks, for "vs last week"

    const { data: devicesResp, isLoading: devicesLoading, refetch: refetchDevices } = useGetDevicePageQuery({ page: 1, limit: 1 });
    const { data: blocksResp, isLoading: blocksLoading, refetch: refetchBlocks } = useGetBlocksQuery();
    const { data: merchantsResp, isLoading: merchantsLoading, refetch: refetchMerchants } = useGetMerchantsQuery();
    const { data: typesResp } = useGetDeviceTypesQuery();
    const { data: rangeResp, isLoading: rangeLoading, isFetching: rangeFetching, refetch: refetchRange } =
        useGetConsumptionReportQuery({ fromDate: from, toDate: today }, { pollingInterval: 5 * 60000 });
    const { data: yearResp, isFetching: yearFetching, refetch: refetchYear } = useGetYearlyConsumptionQuery({ year });
    const { data: alarmResp, isLoading: alarmsLoading, refetch: refetchAlarms } = useGetAlarmsQuery({ from: isoDate(daysAgo(7)), to: today });

    const refreshing = rangeFetching || yearFetching;
    const refreshAll = () => { refetchDevices(); refetchBlocks(); refetchMerchants(); refetchRange(); refetchYear(); refetchAlarms(); };

    /* ---------- counts ---------- */

    const totalMeters = Number(devicesResp?.pagination?.total) || 0;
    const blocks = useMemo(() => rowsOf(blocksResp), [blocksResp]);
    const merchants = useMemo(() => rowsOf(merchantsResp), [merchantsResp]);
    const types = useMemo(() => rowsOf(typesResp), [typesResp]);
    const [typeCounts, setTypeCounts] = useState({});
    const onTypeCount = useCallback((id, n) => setTypeCounts((c) => (c[id] === n ? c : { ...c, [id]: n })), []);
    const typesLoaded = types.length > 0 && types.every((t) => typeCounts[t.id] !== undefined);

    const blockStats = useMemo(() => {
        const supply = { Grid: 0, Generator: 0, "No supply": 0 };
        let monitored = 0;
        let empty = 0;
        blocks.forEach((b) => {
            const data = parseData(b.data);
            const mix = powerMixFromBlock(b, data);
            if (mix?.monitored) monitored += 1;
            if (Number(b.device_count) === 0) empty += 1;
            const src = Number(data?.source);
            if (data?.source === undefined || data?.source === null || data?.source === "" || src === 1) supply.Grid += 1;
            else if (src === 2) supply.Generator += 1;
            else if (src === 0) supply["No supply"] += 1;
        });
        return { supply, monitored, empty };
    }, [blocks]);

    const blockName = useMemo(() => {
        const m = {};
        blocks.forEach((b) => { m[String(b.id)] = b.name; });
        return m;
    }, [blocks]);

    /* ---------- consumption ---------- */

    const allRange = useMemo(() => rowsOf(rangeResp), [rangeResp]);
    const trendFrom = isoDate(daysAgo(trendDays - 1));
    const trendRows = useMemo(() => allRange.filter((r) => dayKey(r) >= trendFrom), [allRange, trendFrom]);

    const sumDays = (fromK, toK) => allRange
        .filter((r) => { const k = dayKey(r); return k >= fromK && k <= toK; })
        .reduce((t, r) => t + val(r, "total_consumption"), 0);
    const todayKwh = sumDays(today, today);
    const yesterdayKwh = sumDays(yesterday, yesterday);
    const week = sumDays(isoDate(daysAgo(6)), today);
    const lastWeek = sumDays(isoDate(daysAgo(13)), isoDate(daysAgo(7)));
    const weekChange = change(week, lastWeek);
    const metersReporting = useMemo(() => new Set(allRange.filter((r) => dayKey(r) >= yesterday).map((r) => r.imei)).size, [allRange, yesterday]);

    const trend = useMemo(() => {
        const keys = [];
        for (let i = trendDays - 1; i >= 0; i--) keys.push(isoDate(daysAgo(i)));
        const labels = keys.map((k) => { const [, m, d] = k.split("-").map(Number); return `${d} ${MONTHS[m - 1]}`; });
        const groups = groupRows(trendRows, dayKey);
        const bySource = SOURCES.map(([label, key]) => [label, trendRows.reduce((t, r) => t + val(r, key), 0)]);
        const sourceTotal = bySource.reduce((t, [, v]) => t + v, 0);
        const total = trendRows.reduce((t, r) => t + val(r, "total_consumption"), 0);
        return { chart: buildChart(keys, labels, groups, sourceTotal > 0, "rgba(59, 130, 246, 0.85)"), bySource, sourceTotal, total, hasSources: sourceTotal > 0 };
    }, [trendRows, trendDays]);

    const topMeters = useMemo(() => {
        const m = {};
        trendRows.forEach((r) => {
            const k = String(r.imei);
            if (!m[k]) m[k] = { imei: r.imei, block: blockName[String(r.block_id ?? "")] || "", total: 0 };
            m[k].total += val(r, "total_consumption");
        });
        return Object.values(m).sort((a, b) => b.total - a.total).slice(0, 8);
    }, [trendRows, blockName]);

    const yearRows = useMemo(() => rowsOf(yearResp), [yearResp]);
    const monthly = useMemo(() => {
        const keys = MONTHS.map((_, i) => String(i + 1));
        const groups = groupRows(yearRows, (r) => String(Number(r.month_taken)));
        const hasSources = yearRows.some((r) => SOURCES.some(([, key]) => val(r, key) > 0));
        const total = yearRows.reduce((t, r) => t + val(r, "total_consumption"), 0);
        return { chart: buildChart(keys, MONTHS, groups, hasSources, "rgba(245, 179, 1, 0.9)"), total, hasSources };
    }, [yearRows]);

    /* ---------- alarms ---------- */

    const alarms = useMemo(() => rowsOf(alarmResp)
        .slice()
        .sort((a, b) => `${b.date_taken} ${b.time_taken}`.localeCompare(`${a.date_taken} ${a.time_taken}`)), [alarmResp]);
    const activeAlarms = alarms.filter((a) => Number(a.status) === 1).length;

    const loadingCounts = devicesLoading || blocksLoading || merchantsLoading;
    const metersInBlocks = blocks.reduce((t, b) => t + (Number(b.device_count) || 0), 0);
    const nowText = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

    return (
        <div className="dd hm">
            {/* ---------- welcome ---------- */}
            <section className="hm-hero">
                <div>
                    <div className="hm-hero__date">{nowText}</div>
                    <h1>{greeting()}{name ? `, ${String(name).split(" ")[0]}` : ""}</h1>
                    <p>
                        {rangeLoading ? "Loading today's figures…" : <>
                            Your network has used <strong>{fmt(todayKwh, 1)} kWh</strong> today
                            {yesterdayKwh > 0 ? <> against <strong>{fmt(yesterdayKwh, 1)} kWh</strong> yesterday</> : null}
                            {activeAlarms ? <>, and there {activeAlarms === 1 ? "is" : "are"} <strong>{activeAlarms} active alarm{activeAlarms === 1 ? "" : "s"}</strong></> : null}.
                        </>}
                    </p>
                </div>
                <div className="hm-hero__actions">
                    <button className="btn btn-secondary" onClick={refreshAll} disabled={refreshing}>
                        <i className={`fas fa-sync-alt ${refreshing ? "fa-spin" : ""}`} /> Refresh
                    </button>
                    <Link className="btn btn-primary" to="/dashboard/consumptions"><i className="fas fa-chart-bar" /> Consumption report</Link>
                </div>
            </section>

            {/* ---------- KPIs ---------- */}
            <div className="dd-kpis hm-kpis">
                <Kpi icon="fas fa-bolt" tone="blue" label="Energy today" value={rangeLoading ? "—" : fmt(todayKwh, 1)} unit="kWh"
                    hint={rangeLoading ? "Loading…" : yesterdayKwh > 0 ? `${fmt(yesterdayKwh, 1)} kWh yesterday` : "No readings yesterday"} />
                <Kpi icon="fas fa-chart-line" tone="green" label="Last 7 days" value={rangeLoading ? "—" : fmt(week, 0)} unit="kWh"
                    hint={weekChange === null ? "Nothing to compare yet" : `${weekChange >= 0 ? "▲" : "▼"} ${Math.abs(weekChange).toFixed(1)}% vs the week before`} />
                <Kpi icon="fas fa-tachometer-alt" tone="violet" label="Meters" value={devicesLoading ? "—" : totalMeters.toLocaleString()}
                    hint={rangeLoading ? "Loading…" : `${metersReporting.toLocaleString()} reported since yesterday`} />
                <Kpi icon="fas fa-building" tone="amber" label="Blocks" value={blocksLoading ? "—" : blocks.length.toLocaleString()}
                    hint={merchantsLoading ? "Loading…" : `${merchants.length.toLocaleString()} merchant${merchants.length === 1 ? "" : "s"} · ${blockStats.empty} empty`} />
            </div>

            {/* ---------- consumption trend + sources ---------- */}
            <div className="dd-grid dd-grid--2-1">
                <Panel
                    title="Network consumption"
                    subtitle={`${fmt(trend.total, 1)} kWh in the last ${trendDays} days${trend.hasSources ? ", by energy source" : ""}`}
                    actions={<Segmented value={trendDays} onChange={setTrendDays} options={[{ value: 7, label: "7D" }, { value: 14, label: "14D" }, { value: 30, label: "30D" }]} />}
                >
                    <div className={`dd-chart hm-chart ${rangeFetching ? "is-loading" : ""}`}>
                        {rangeLoading ? <Empty icon="fas fa-circle-notch fa-spin">Loading consumption…</Empty>
                            : trendRows.length ? <Bar data={trend.chart} options={stackedOptions(trend.hasSources)} />
                            : <Empty>No consumption recorded in the last {trendDays} days</Empty>}
                    </div>
                </Panel>
                <Panel title="Energy sources" subtitle={`Share of consumption, last ${trendDays} days`}>
                    {trend.sourceTotal > 0
                        ? <DonutChart items={trend.bySource.map(([l, v]) => [l, v, SOURCE_COLORS[l]])} unit="kWh" digits={1} centerValue={fmt(trend.sourceTotal, 0)} centerLabel="kWh" />
                        : <Empty icon="fas fa-solar-panel">{rangeLoading ? "Loading…" : "No source breakdown in this period"}</Empty>}
                </Panel>
            </div>

            {/* ---------- monthly + meter types ---------- */}
            <div className="dd-grid dd-grid--2-1">
                <Panel
                    title="Monthly consumption"
                    subtitle={`${fmt(monthly.total, 0)} kWh in ${year}`}
                    actions={<YearPicker year={year} onChange={setYear} />}
                >
                    <div className={`dd-chart hm-chart ${yearFetching ? "is-loading" : ""}`}>
                        {yearRows.length ? <Bar data={monthly.chart} options={stackedOptions(monthly.hasSources)} />
                            : <Empty>{yearFetching ? "Loading…" : `No consumption recorded in ${year}`}</Empty>}
                    </div>
                </Panel>
                <Panel title="Meters by type" subtitle={devicesLoading ? "Loading…" : `${totalMeters.toLocaleString()} meters · ${metersInBlocks.toLocaleString()} in blocks`}
                    actions={<Link className="btn btn-sm btn-secondary" to="/dashboard/devices">All meters</Link>}>
                    {types.map((t) => <TypeCountProbe key={t.id} typeId={t.id} onCount={onTypeCount} />)}
                    {!types.length ? <Empty icon="fas fa-microchip">No device types</Empty>
                        : !typesLoaded ? <Empty icon="fas fa-circle-notch fa-spin">Counting meters…</Empty>
                        : <DonutChart
                            items={types.map((t, i) => [t.name, typeCounts[t.id] || 0, TYPE_COLORS[i % TYPE_COLORS.length]])}
                            digits={0}
                            centerValue={totalMeters.toLocaleString()}
                            centerLabel="meters"
                          />}
                </Panel>
            </div>

            {/* ---------- top meters + alarms ---------- */}
            <div className="dd-grid dd-grid--2-1">
                <Panel
                    className="cs-table-panel hm-top"
                    title="Top consumers"
                    subtitle={`Highest use in the last ${trendDays} days`}
                    actions={<Link className="btn btn-sm btn-secondary" to="/dashboard/consumptions">Full report</Link>}
                >
                    <div className="bd-table-wrap">
                        <table className="table bl-table">
                            <thead>
                                <tr><th>#</th><th>Meter</th><th>Block</th><th className="text-end">kWh</th><th className="hm-share-col">Share</th></tr>
                            </thead>
                            <tbody>
                                {rangeLoading ? [0, 1, 2, 3].map((i) => <tr key={i} className="bl-skel"><td colSpan={5}><span /></td></tr>)
                                    : !topMeters.length ? <tr><td colSpan={5} className="ow-table-empty">No consumption recorded in this period.</td></tr>
                                    : topMeters.map((m, i) => (
                                        <tr key={m.imei} className="bl-row" onClick={() => navigate(`/dashboard/device_detail/${m.imei}`)}>
                                            <td className="ow-muted">{i + 1}</td>
                                            <td className="ow-mono">{m.imei}</td>
                                            <td>{m.block || <span className="ow-muted">—</span>}</td>
                                            <td className="text-end hm-num"><strong>{fmt(m.total, 1)}</strong></td>
                                            <td className="hm-share-col">
                                                <div className="hm-share"><span style={{ width: `${topMeters[0].total ? (m.total / topMeters[0].total) * 100 : 0}%` }} /></div>
                                                <small>{trend.total ? ((m.total / trend.total) * 100).toFixed(1) : "0.0"}% of network</small>
                                            </td>
                                        </tr>
                                    ))}
                            </tbody>
                        </table>
                    </div>
                </Panel>

                <div className="hm-stack">
                <Panel title="Block supply now" subtitle={`${blockStats.monitored} of ${blocks.length} blocks have a power monitor`}>
                    {blocksLoading ? <Empty icon="fas fa-circle-notch fa-spin">Loading blocks…</Empty>
                        : blocks.length ? <DonutChart
                            height={160}
                            digits={0}
                            centerValue={blocks.length.toLocaleString()}
                            centerLabel="blocks"
                            items={[
                                ["On grid", blockStats.supply.Grid, SOURCE_COLORS.Grid],
                                ["On generator", blockStats.supply.Generator, SOURCE_COLORS.Generator],
                                ["No supply", blockStats.supply["No supply"], "#94a3b8"],
                            ]}
                          />
                        : <Empty icon="fas fa-building">No blocks yet</Empty>}
                    <div className="hm-supply__note">Blocks without a power monitor are counted as on grid.</div>
                </Panel>
                <Panel title="Recent alarms" subtitle={`Last 7 days${activeAlarms ? ` · ${activeAlarms} active` : ""}`}>
                    {alarmsLoading ? <Empty icon="fas fa-circle-notch fa-spin">Loading alarms…</Empty>
                        : alarms.length ? (
                            <ul className="dd-alarms">
                                {alarms.slice(0, 7).map((a) => (
                                    <li key={a.id || `${a.imei}-${a.date_taken}-${a.time_taken}-${a.type}`} className="hm-alarm" onClick={() => a.imei && navigate(`/dashboard/device_detail/${a.imei}`)}>
                                        <span className={`dd-alarms__icon ${Number(a.status) === 1 ? "is-active" : ""}`}><i className="fas fa-exclamation-triangle" /></span>
                                        <div>
                                            <div className="dd-alarms__title">
                                                {(typeof a.data === "string" && a.data && !a.data.startsWith("{")) ? a.data : `Alarm type ${a.type}`}
                                            </div>
                                            <div className="dd-alarms__time">{a.imei ? <span className="ow-mono">{a.imei}</span> : null} · {a.date_taken} {a.time_taken}</div>
                                        </div>
                                        <span className={`ow-pill ${Number(a.status) === 1 ? "ow-pill--danger" : "ow-pill--muted"}`}>{Number(a.status) === 1 ? "Active" : "Cleared"}</span>
                                    </li>
                                ))}
                            </ul>
                        ) : <Empty icon="far fa-bell">No alarms in the last 7 days</Empty>}
                </Panel>
                </div>
            </div>
        </div>
    );
};

export default Home;
