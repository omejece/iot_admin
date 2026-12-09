import "../devices/device.css";
import "../blocks/blockList.css";
import "../blocks/blockDetail.css";
import "./consumption.css";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bar } from "react-chartjs-2";
import { Chart as ChartJS, BarElement, CategoryScale, LinearScale, Tooltip, Legend } from "chart.js";
import { useGetConsumptionReportQuery } from "./consumptionApiSlice";
import { useGetBlocksQuery } from "../blocks/blockApiSlice";
import {
    MONTHS, SOURCE_COLORS, isoDate, daysAgo, num, fmt,
    Kpi, Panel, Segmented, Empty, DonutChart,
} from "../devices/detailUi";

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend);

const PAGE_SIZE = 25;
const SOURCES = [
    ["Grid", "grid_consumption"],
    ["Generator", "gen_consumption"],
    ["Solar", "solar_consumption"],
    ["Battery", "battery_consumption"],
];

const PRESETS = [
    { value: "today", label: "Today" },
    { value: "7", label: "7D" },
    { value: "30", label: "30D" },
    { value: "month", label: "This month" },
    { value: "custom", label: "Custom" },
];

const presetRange = (preset) => {
    const today = isoDate(new Date());
    if (preset === "today") return { from: today, to: today };
    if (preset === "month") { const n = new Date(); return { from: isoDate(new Date(n.getFullYear(), n.getMonth(), 1)), to: today }; }
    const days = Number(preset) || 7;
    return { from: isoDate(daysAgo(days - 1)), to: today };
};

const dayKey = (r) => String(r?.date_taken || "").slice(0, 10);
const val = (r, key) => num(r?.data?.[key]) || 0;

// Every day from `from` to `to`, inclusive (YYYY-MM-DD strings).
const daysBetween = (from, to) => {
    const out = [];
    const [fy, fm, fd] = from.split("-").map(Number);
    const [ty, tm, td] = to.split("-").map(Number);
    const d = new Date(fy, fm - 1, fd);
    const end = new Date(ty, tm - 1, td);
    while (d <= end && out.length < 400) { out.push(isoDate(d)); d.setDate(d.getDate() + 1); }
    return out;
};

const csvCell = (v) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const Consumption = () => {
    const navigate = useNavigate();
    const { data: blocksResp } = useGetBlocksQuery();
    const blocks = useMemo(() => (Array.isArray(blocksResp?.data) ? blocksResp.data : []), [blocksResp]);

    const [preset, setPreset] = useState("7");
    const [range, setRange] = useState(presetRange("7"));
    const [blockId, setBlockId] = useState("");
    const [search, setSearch] = useState("");
    const [view, setView] = useState("meters");
    const [page, setPage] = useState(1);

    const choosePreset = (p) => {
        setPreset(p);
        if (p !== "custom") setRange(presetRange(p));
    };
    const setFrom = (v) => { setPreset("custom"); setRange((r) => ({ from: v, to: v > r.to ? v : r.to })); };
    const setTo = (v) => { setPreset("custom"); setRange((r) => ({ from: v < r.from ? v : r.from, to: v })); };

    const validRange = !!range.from && !!range.to && range.from <= range.to;
    const { data: resp, isLoading, isFetching, isError, refetch } = useGetConsumptionReportQuery(
        { fromDate: range.from, toDate: range.to, block_id: blockId },
        { skip: !validRange }
    );

    useEffect(() => { setPage(1); }, [range, blockId, search, view]);

    const blockById = useMemo(() => {
        const m = {};
        blocks.forEach((b) => { m[String(b.id)] = b; });
        return m;
    }, [blocks]);
    const blockLabel = (r) => {
        const id = r?.block_id ?? r?.block?.id ?? (blockId || null);
        return (id !== null && blockById[String(id)]?.name) || r?.block?.name || "";
    };

    const allRows = useMemo(() => (Array.isArray(resp?.data) ? resp.data : []), [resp]);
    const rows = useMemo(() => {
        const q = search.trim().toLowerCase();
        return q ? allRows.filter((r) => String(r.imei || "").toLowerCase().includes(q)) : allRows;
    }, [allRows, search]);

    /* ---------- totals ---------- */

    const totals = useMemo(() => {
        const bySource = SOURCES.map(([label, key]) => [label, rows.reduce((t, r) => t + val(r, key), 0)]);
        const total = rows.reduce((t, r) => t + val(r, "total_consumption"), 0);
        const meters = new Set(rows.map((r) => r.imei)).size;
        return { bySource, sourceTotal: bySource.reduce((t, [, v]) => t + v, 0), total, meters };
    }, [rows]);
    const days = validRange ? daysBetween(range.from, range.to) : [];
    const avgPerDay = days.length ? totals.total / days.length : 0;
    const topSource = totals.sourceTotal > 0 ? [...totals.bySource].sort((a, b) => b[1] - a[1])[0] : null;

    /* ---------- chart: daily kWh stacked by source ---------- */

    const dailyChart = useMemo(() => {
        const byDay = {};
        rows.forEach((r) => {
            const k = dayKey(r);
            if (!byDay[k]) byDay[k] = { total: 0 };
            SOURCES.forEach(([label, key]) => { byDay[k][label] = (byDay[k][label] || 0) + val(r, key); });
            byDay[k].total += val(r, "total_consumption");
        });
        const labels = days.map((k) => { const [, m, d] = k.split("-").map(Number); return `${d} ${MONTHS[m - 1]}`; });
        // Stack the sources when the meters report them; otherwise one bar of the total.
        const hasSources = totals.sourceTotal > 0;
        const datasets = hasSources
            ? SOURCES.map(([label]) => ({
                label,
                data: days.map((k) => +((byDay[k]?.[label]) || 0).toFixed(2)),
                backgroundColor: SOURCE_COLORS[label],
                borderRadius: 3,
                maxBarThickness: 26,
                stack: "kwh",
            }))
            : [{
                label: "Total",
                data: days.map((k) => +((byDay[k]?.total) || 0).toFixed(2)),
                backgroundColor: "rgba(59, 130, 246, 0.85)",
                borderRadius: 4,
                maxBarThickness: 26,
            }];
        return { labels, datasets, hasSources };
    }, [rows, days.join(","), totals.sourceTotal]); // eslint-disable-line react-hooks/exhaustive-deps

    const chartOptions = useMemo(() => ({
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
            legend: { display: dailyChart.hasSources, position: "bottom", labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true } },
            tooltip: {
                callbacks: {
                    label: (ctx) => ` ${ctx.dataset.label}: ${ctx.parsed.y.toLocaleString()} kWh`,
                    footer: (items) => items.length > 1 ? `Total: ${items.reduce((t, i) => t + i.parsed.y, 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} kWh` : "",
                },
            },
        },
        scales: {
            x: { stacked: true, grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 12 } },
            y: { stacked: true, beginAtZero: true, border: { display: false }, ticks: { maxTicksLimit: 5 } },
        },
    }), [dailyChart.hasSources]);

    /* ---------- table ---------- */

    const meterRows = useMemo(() => {
        const m = {};
        rows.forEach((r) => {
            const k = String(r.imei);
            if (!m[k]) m[k] = { imei: r.imei, block: blockLabel(r), days: new Set(), total: 0, sources: {} };
            m[k].days.add(dayKey(r));
            m[k].total += val(r, "total_consumption");
            SOURCES.forEach(([label, key]) => { m[k].sources[label] = (m[k].sources[label] || 0) + val(r, key); });
            if (!m[k].block) m[k].block = blockLabel(r);
        });
        return Object.values(m).map((x) => ({ ...x, days: x.days.size })).sort((a, b) => b.total - a.total);
    }, [rows, blockById]); // eslint-disable-line react-hooks/exhaustive-deps

    const dailyRows = useMemo(
        () => [...rows].sort((a, b) => dayKey(b).localeCompare(dayKey(a)) || val(b, "total_consumption") - val(a, "total_consumption")),
        [rows]
    );

    const tableRows = view === "meters" ? meterRows : dailyRows;
    const totalPages = Math.max(1, Math.ceil(tableRows.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const pageRows = tableRows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
    const maxMeterTotal = meterRows[0]?.total || 0;

    const exportCsv = () => {
        const header = view === "meters"
            ? ["IMEI", "Block", "Days reported", ...SOURCES.map(([l]) => `${l} kWh`), "Total kWh"]
            : ["Date", "IMEI", "Block", ...SOURCES.map(([l]) => `${l} kWh`), "Total kWh"];
        const body = view === "meters"
            ? meterRows.map((m) => [m.imei, m.block, m.days, ...SOURCES.map(([l]) => m.sources[l].toFixed(3)), m.total.toFixed(3)])
            : dailyRows.map((r) => [dayKey(r), r.imei, blockLabel(r), ...SOURCES.map(([, k]) => val(r, k).toFixed(3)), val(r, "total_consumption").toFixed(3)]);
        const csv = [header, ...body].map((row) => row.map(csvCell).join(",")).join("\n");
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = `consumption_${view}_${range.from}_to_${range.to}${blockId ? `_${(blockById[blockId]?.name || blockId).replace(/\W+/g, "-")}` : ""}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const rangeText = range.from === range.to ? range.from : `${range.from} to ${range.to}`;
    const scopeText = blockId ? (blockById[blockId]?.name || "this block") : "all blocks";
    const loading = isLoading || (isFetching && !allRows.length);
    const sourceCols = SOURCES.map(([label]) => label);

    return (
        <div className="dd cs">
            {/* ---------- header + filters ---------- */}
            <section className="dd-panel cs-head">
                <div className="cs-head__top">
                    <div>
                        <h1>Consumption</h1>
                        <p>{rangeText} · {scopeText}{search ? ` · IMEI contains "${search}"` : ""}</p>
                    </div>
                    <div className="cs-head__actions">
                        <button className="btn btn-secondary" onClick={refetch} disabled={isFetching || !validRange} title="Refresh" aria-label="Refresh">
                            <i className={`fas fa-sync-alt ${isFetching ? "fa-spin" : ""}`} />
                        </button>
                        <button className="btn btn-secondary" onClick={exportCsv} disabled={!tableRows.length}>
                            <i className="fas fa-download" /> Export CSV
                        </button>
                    </div>
                </div>
                <div className="cs-filters">
                    <Segmented value={preset} onChange={choosePreset} options={PRESETS} />
                    <div className="cs-dates">
                        <input className="form-control" type="date" value={range.from} max={isoDate(new Date())} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
                        <span>to</span>
                        <input className="form-control" type="date" value={range.to} max={isoDate(new Date())} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
                    </div>
                    <select className="form-control cs-block" value={blockId} onChange={(e) => setBlockId(e.target.value)} aria-label="Block">
                        <option value="">All blocks</option>
                        {[...blocks].sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""))).map((b) => (
                            <option key={b.id} value={b.id}>{b.name}</option>
                        ))}
                    </select>
                    <div className="bl-search cs-search">
                        <i className="fas fa-search" />
                        <input className="form-control" type="search" placeholder="Filter by IMEI" value={search} onChange={(e) => setSearch(e.target.value)} />
                    </div>
                </div>
            </section>

            {/* ---------- KPIs ---------- */}
            <div className="dd-kpis">
                <Kpi icon="fas fa-bolt" tone="blue" label="Total consumption" value={loading ? "—" : fmt(totals.total, 2)} unit="kWh" hint={`${days.length} day${days.length === 1 ? "" : "s"}`} />
                <Kpi icon="far fa-calendar-alt" tone="green" label="Average per day" value={loading ? "—" : fmt(avgPerDay, 2)} unit="kWh" hint={scopeText} />
                <Kpi icon="fas fa-tachometer-alt" tone="violet" label="Meters reporting" value={loading ? "—" : totals.meters.toLocaleString()}
                    hint={totals.meters ? `${fmt(totals.total / totals.meters, 2)} kWh per meter` : "No readings"} />
                <Kpi icon="fas fa-solar-panel" tone="amber" label="Main source" value={loading || !topSource ? "—" : topSource[0]}
                    hint={topSource ? `${((topSource[1] / totals.sourceTotal) * 100).toFixed(0)}% of energy` : "No source breakdown"} />
            </div>

            {/* ---------- charts ---------- */}
            <div className="dd-grid dd-grid--2-1">
                <Panel title="Daily consumption" subtitle={dailyChart.hasSources ? "kWh per day, by energy source" : "kWh per day"}>
                    <div className={`dd-chart cs-chart ${isFetching ? "is-loading" : ""}`}>
                        {isError ? <Empty icon="fas fa-exclamation-triangle">Couldn't load consumption. <button className="btn btn-link p-0" onClick={refetch}>Try again</button></Empty>
                            : !validRange ? <Empty icon="far fa-calendar-times">Pick a valid date range</Empty>
                            : loading ? <Empty icon="fas fa-circle-notch fa-spin">Loading consumption…</Empty>
                            : rows.length ? <Bar data={dailyChart} options={chartOptions} />
                            : <Empty>No consumption recorded for {scopeText} in this period</Empty>}
                    </div>
                </Panel>
                <Panel title="Energy sources" subtitle={rangeText}>
                    {totals.sourceTotal > 0
                        ? <DonutChart items={totals.bySource.map(([l, v]) => [l, v, SOURCE_COLORS[l]])} unit="kWh" digits={1} centerValue={fmt(totals.sourceTotal, 0)} centerLabel="kWh" />
                        : <Empty icon="fas fa-solar-panel">{loading ? "Loading…" : "No source breakdown in this period"}</Empty>}
                </Panel>
            </div>

            {/* ---------- table ---------- */}
            <Panel
                className="cs-table-panel"
                title={view === "meters" ? "Consumption by meter" : "Daily records"}
                subtitle={loading ? "Loading…" : view === "meters"
                    ? `${meterRows.length} meter${meterRows.length === 1 ? "" : "s"}, highest first`
                    : `${dailyRows.length.toLocaleString()} record${dailyRows.length === 1 ? "" : "s"}, newest first`}
                actions={<Segmented value={view} onChange={setView} options={[{ value: "meters", label: "By meter" }, { value: "daily", label: "Daily records" }]} />}
            >
                <div className="bd-table-wrap cs-table-wrap">
                    <table className="table bl-table cs-table">
                        <thead>
                            {view === "meters" ? (
                                <tr>
                                    <th>Meter</th><th>Block</th><th className="text-end">Days</th>
                                    {sourceCols.map((l) => <th key={l} className="text-end">{l}</th>)}
                                    <th className="text-end">Total kWh</th><th className="cs-share-col">Share</th>
                                </tr>
                            ) : (
                                <tr>
                                    <th>Date</th><th>Meter</th><th>Block</th>
                                    {sourceCols.map((l) => <th key={l} className="text-end">{l}</th>)}
                                    <th className="text-end">Total kWh</th>
                                </tr>
                            )}
                        </thead>
                        <tbody>
                            {loading ? (
                                [0, 1, 2, 3, 4].map((i) => <tr key={i} className="bl-skel"><td colSpan={10}><span /></td></tr>)
                            ) : !pageRows.length ? (
                                <tr><td colSpan={10} className="ow-table-empty">
                                    {isError ? "Couldn't load consumption." : search ? "No meters match this IMEI." : "No consumption recorded in this period."}
                                </td></tr>
                            ) : view === "meters" ? pageRows.map((m) => (
                                <tr key={m.imei} className="bl-row" onClick={() => navigate(`/dashboard/device_detail/${m.imei}`)}>
                                    <td className="ow-mono">{m.imei}</td>
                                    <td>{m.block || <span className="ow-muted">—</span>}</td>
                                    <td className="text-end cs-num">{m.days}</td>
                                    {sourceCols.map((l) => <td key={l} className="text-end cs-num">{m.sources[l] ? fmt(m.sources[l], 2) : <span className="ow-muted">0</span>}</td>)}
                                    <td className="text-end cs-num cs-total">{fmt(m.total, 2)}</td>
                                    <td className="cs-share-col">
                                        <div className="cs-share" title={`${totals.total ? ((m.total / totals.total) * 100).toFixed(1) : 0}% of total`}>
                                            <span style={{ width: `${maxMeterTotal ? (m.total / maxMeterTotal) * 100 : 0}%` }} />
                                        </div>
                                        <small>{totals.total ? ((m.total / totals.total) * 100).toFixed(1) : "0.0"}%</small>
                                    </td>
                                </tr>
                            )) : pageRows.map((r, i) => (
                                <tr key={`${r.imei}-${dayKey(r)}-${i}`} className="bl-row" onClick={() => navigate(`/dashboard/device_detail/${r.imei}`)}>
                                    <td className="cs-nowrap">{dayKey(r)}</td>
                                    <td className="ow-mono">{r.imei}</td>
                                    <td>{blockLabel(r) || <span className="ow-muted">—</span>}</td>
                                    {SOURCES.map(([l, k]) => <td key={l} className="text-end cs-num">{val(r, k) ? fmt(val(r, k), 2) : <span className="ow-muted">0</span>}</td>)}
                                    <td className="text-end cs-num cs-total">{fmt(val(r, "total_consumption"), 2)}</td>
                                </tr>
                            ))}
                        </tbody>
                        {!loading && pageRows.length > 0 && (
                            <tfoot>
                                <tr>
                                    <td colSpan={view === "meters" ? 3 : 3}><b>Total</b> <span className="ow-muted">({tableRows.length.toLocaleString()} {view === "meters" ? "meters" : "records"})</span></td>
                                    {totals.bySource.map(([l, v]) => <td key={l} className="text-end cs-num">{fmt(v, 2)}</td>)}
                                    <td className="text-end cs-num cs-total">{fmt(totals.total, 2)}</td>
                                    {view === "meters" && <td />}
                                </tr>
                            </tfoot>
                        )}
                    </table>
                </div>
                {tableRows.length > PAGE_SIZE && (
                    <div className="bd-pager">
                        <span>{(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, tableRows.length)} of <b>{tableRows.length.toLocaleString()}</b></span>
                        <div>
                            <button className="btn btn-sm btn-secondary" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} aria-label="Previous page"><i className="fas fa-chevron-left" /></button>
                            <span className="bd-pager__page">Page {currentPage} of {totalPages}</span>
                            <button className="btn btn-sm btn-secondary" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)} aria-label="Next page"><i className="fas fa-chevron-right" /></button>
                        </div>
                    </div>
                )}
            </Panel>
        </div>
    );
};

export default Consumption;
