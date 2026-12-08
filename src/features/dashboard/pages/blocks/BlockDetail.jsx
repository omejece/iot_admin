import "../devices/device.css";
import "./blockDetail.css";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { Bar } from "react-chartjs-2";
import { Chart as ChartJS, BarElement, CategoryScale, LinearScale, Tooltip, Legend } from "chart.js";
import { useGetBlockQuery, useBlockDevicesQuery } from "./blockApiSlice";
import { useGetDeviceTypesQuery } from "../devices/deviceTypeApiSlice";
import { getLastOnline, isOnlineAt, timeAgo, formatDateTime } from "../devices/meterTime";
import {
    useGetBlockRangeConsumptionQuery,
    useGetYearlyBlockConsumptionQuery,
} from "../consumption/consumptionApiSlice";
import {
    MONTHS, isoDate, daysAgo, num, fmt, sumBy,
    Kpi, Panel, Segmented, Empty, YearPicker, SourceBars, barOptions,
    PowerMix, powerMixFromBlock,
} from "../devices/detailUi";

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend);

const PAGE_SIZE = 20;

const parseData = (v) => {
    if (typeof v !== "string") return v || {};
    try { return JSON.parse(v) || {}; } catch { return {}; }
};

// A usable map point: both numbers, and not the 0,0 placeholder.
const coords = (block) => {
    const lat = num(block?.latitude);
    const lng = num(block?.longitude);
    if (lat === null || lng === null || (lat === 0 && lng === 0)) return null;
    return { lat, lng };
};

const BlockDetail = () => {
    const { reference } = useParams();
    const navigate = useNavigate();
    const energySource = useSelector((state) => state.energySource.sources);
    const fallbackTypes = useSelector((state) => state.device.deviceTypes);

    const [rangeDays, setRangeDays] = useState(30);
    const [year, setYear] = useState(new Date().getFullYear());
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");
    const [page, setPage] = useState(1);

    const today = isoDate(new Date());
    const thisYear = new Date().getFullYear();
    const rangeFrom = isoDate(daysAgo(rangeDays - 1));
    const monthStart = isoDate(new Date(thisYear, new Date().getMonth(), 1));

    const {
        data: blockResp, isLoading, isError, error, refetch: refetchBlock, isFetching: blockFetching,
    } = useGetBlockQuery({ reference }, { pollingInterval: 30000 });
    const {
        data: devicesResp, isLoading: devicesLoading, isError: devicesError, refetch: refetchDevices, isFetching: devicesFetching,
    } = useBlockDevicesQuery({ reference }, { pollingInterval: 30000 });
    const { data: typesResp } = useGetDeviceTypesQuery();

    const block = blockResp?.data || null;
    const blockId = block?.id;
    const skip = !blockId;

    const { data: rangeResp, isFetching: rangeLoading } = useGetBlockRangeConsumptionQuery(
        { block_id: blockId, fromDate: rangeFrom, toDate: today }, { skip }
    );
    const { data: monthResp, refetch: refetchMonth } = useGetBlockRangeConsumptionQuery(
        { block_id: blockId, fromDate: monthStart, toDate: today }, { skip, pollingInterval: 60000 }
    );
    const { data: yearResp, isFetching: yearLoading } = useGetYearlyBlockConsumptionQuery({ block_id: blockId, year }, { skip });
    const { data: thisYearResp } = useGetYearlyBlockConsumptionQuery({ block_id: blockId, year: thisYear }, { skip });

    useEffect(() => { setPage(1); }, [search, statusFilter]);

    const refreshAll = () => {
        refetchBlock();
        refetchDevices();
        if (!skip) refetchMonth();
    };
    const refreshing = blockFetching || devicesFetching;

    /* ---------- derived ---------- */

    const typeName = (id) => {
        const list = typesResp?.data;
        const found = Array.isArray(list) ? list.find((t) => String(t.id) === String(id)) : null;
        return found?.name || fallbackTypes?.[id] || `Type ${id}`;
    };

    const rows = (resp) => (Array.isArray(resp?.data) ? resp.data : []);
    const rangeRows = useMemo(() => rows(rangeResp), [rangeResp]);
    const monthRows = useMemo(() => rows(monthResp), [monthResp]);
    const yearRows = useMemo(() => rows(yearResp), [yearResp]);
    const thisYearRows = useMemo(() => rows(thisYearResp), [thisYearResp]);

    const isToday = (r) => String(r.date_taken).slice(0, 10) === today;
    const todayKwh = useMemo(() => sumBy(monthRows.filter(isToday), "total_consumption"), [monthRows, today]); // eslint-disable-line react-hooks/exhaustive-deps
    const monthKwh = useMemo(() => sumBy(monthRows, "total_consumption"), [monthRows]);
    const yearKwh = useMemo(() => sumBy(thisYearRows, "total_consumption"), [thisYearRows]);
    const rangeKwh = useMemo(() => sumBy(rangeRows, "total_consumption"), [rangeRows]);

    // kWh this month per meter, for the device table
    const monthByImei = useMemo(() => {
        const m = {};
        monthRows.forEach((r) => { m[r.imei] = (m[r.imei] || 0) + (num(r?.data?.total_consumption) || 0); });
        return m;
    }, [monthRows]);

    const devices = useMemo(() => rows(devicesResp).map((x) => {
        const data = parseData(x.data);
        const lastOnline = getLastOnline({ ...x, data });
        return {
            ...x,
            data,
            lastOnline,
            online: isOnlineAt(lastOnline),
            supplyOn: data.output !== undefined && data.output !== null ? Number(data.output) === 0 : null,
            disabled: Number(data.disabled) === 1,
        };
    }), [devicesResp]);

    const counts = useMemo(() => ({
        total: devices.length,
        online: devices.filter((x) => x.online).length,
        supplyOff: devices.filter((x) => x.supplyOn === false).length,
        disabled: devices.filter((x) => x.disabled).length,
    }), [devices]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return devices.filter((x) => {
            if (q && !String(x.imei).toLowerCase().includes(q)) return false;
            if (statusFilter === "online") return x.online;
            if (statusFilter === "offline") return !x.online;
            if (statusFilter === "disabled") return x.disabled;
            return true;
        });
    }, [devices, search, statusFilter]);

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    /* ---------- charts ---------- */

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
            labels.push(`${dt.getDate()} ${MONTHS[dt.getMonth()]}`);
            values.push(+(byDay[isoDate(dt)] || 0).toFixed(2));
        }
        return {
            labels,
            datasets: [{
                label: "kWh", data: values,
                backgroundColor: "rgba(59, 130, 246, 0.85)", hoverBackgroundColor: "#3b82f6",
                borderRadius: 4, maxBarThickness: 22,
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
                label: "kWh", data: sums.map((v) => +v.toFixed(2)),
                backgroundColor: "rgba(245, 179, 1, 0.9)", hoverBackgroundColor: "#f5b301",
                borderRadius: 6, maxBarThickness: 28,
            }],
        };
    }, [yearRows]);
    const yearTotal = monthlyChart.datasets[0].data.reduce((a, b) => a + b, 0);

    const sourceMix = useMemo(() => {
        const items = [
            ["Grid", sumBy(rangeRows, "grid_consumption")],
            ["Generator", sumBy(rangeRows, "gen_consumption")],
            ["Solar", sumBy(rangeRows, "solar_consumption")],
            ["Battery", sumBy(rangeRows, "battery_consumption")],
        ];
        return { items, total: items.reduce((t, [, v]) => t + v, 0) };
    }, [rangeRows]);

    /* ---------- states ---------- */

    if (isLoading) {
        return (
            <div className="dd">
                <div className="dd-skeleton dd-skeleton--hero" />
                <div className="dd-kpis">{[0, 1, 2, 3].map((i) => <div key={i} className="dd-skeleton dd-skeleton--kpi" />)}</div>
                <div className="dd-skeleton dd-skeleton--panel" />
            </div>
        );
    }

    if (!block) {
        return (
            <div className="dd">
                <div className="dd-panel dd-error">
                    <i className="fas fa-building" />
                    <h2>Couldn't load block {reference}</h2>
                    <p>{isError ? (error?.data?.message || "The server could not be reached.") : "No block with this reference was found."}</p>
                    <div className="dd-error__actions">
                        <button className="btn btn-secondary" onClick={() => navigate("/dashboard/blocks")}>
                            <i className="fas fa-arrow-left" /> All blocks
                        </button>
                        <button className="btn btn-primary" onClick={refreshAll}>
                            <i className="fas fa-redo" /> Try again
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    const blockData = parseData(block.data);
    // source is what the block's energy-source monitor last saw: 1 grid, 2 generator, 0 no supply.
    // A block without a monitor has no source and runs on grid.
    const powerMix = powerMixFromBlock(block, blockData);
    const SOURCE_LABELS = { 0: "No supply", 1: "Grid", 2: "Generator", 3: "Solar", 4: "Battery" };
    const hasSource = blockData?.source !== undefined && blockData?.source !== null && blockData?.source !== "";
    const sourceName = hasSource
        ? (SOURCE_LABELS[Number(blockData.source)] || energySource?.[blockData.source] || "")
        : (powerMix && !powerMix.monitored ? "Grid (no monitor)" : "");
    const point = coords(block);
    const mapsLink = point ? `https://www.google.com/maps?q=${point.lat},${point.lng}` : null;

    return (
        <div className="dd">
            {/* ---------- hero ---------- */}
            <section className="dd-hero">
                <button className="dd-back" onClick={() => navigate("/dashboard/blocks")} aria-label="Back to blocks">
                    <i className="fas fa-arrow-left" />
                </button>
                <div className="dd-hero__icon"><i className="fas fa-building" /></div>
                <div className="dd-hero__id">
                    <div className="dd-hero__type">Block{block.merchant?.name ? ` · ${block.merchant.name}` : ""}</div>
                    <h1>{block.name || block.reference}</h1>
                    <div className="dd-hero__meta">
                        <span className="dd-mono"><i className="fas fa-hashtag" /> {block.reference}</span>
                        {block.address ? <span><i className="fas fa-map-marker-alt" /> {block.address}</span> : null}
                    </div>
                </div>
                <div className="dd-hero__status">
                    <span className={`ow-pill ${sourceName ? "ow-pill--info" : "ow-pill--muted"}`}>
                        <i className="fas fa-bolt" /> {sourceName || "No power source"}
                    </span>
                    <span className="ow-pill ow-pill--success">{counts.online} online</span>
                    {counts.total - counts.online > 0 && <span className="ow-pill ow-pill--muted">{counts.total - counts.online} offline</span>}
                    {counts.disabled > 0 && <span className="ow-pill ow-pill--danger">{counts.disabled} disabled</span>}
                </div>
                <div className="dd-hero__actions">
                    <button className="btn btn-secondary" onClick={refreshAll} disabled={refreshing} title="Refresh now">
                        <i className={`fas fa-sync-alt ${refreshing ? "fa-spin" : ""}`} /> Refresh
                    </button>
                </div>
            </section>

            {/* ---------- KPIs ---------- */}
            <div className="dd-kpis">
                <Kpi
                    icon="fas fa-tachometer-alt" tone="blue" label="Meters"
                    value={devicesLoading ? "—" : String(counts.total)}
                    hint={devicesLoading ? "Loading…" : `${counts.online} online · ${counts.supplyOff} supply off`}
                />
                <Kpi icon="far fa-sun" tone="green" label="Used today" value={fmt(todayKwh, 2)} unit="kWh" hint={today} />
                <Kpi icon="far fa-calendar-alt" tone="violet" label="This month" value={fmt(monthKwh, 2)} unit="kWh" hint={`Since ${monthStart}`} />
                <Kpi icon="fas fa-chart-line" tone="amber" label={`${thisYear} so far`} value={fmt(yearKwh, 1)} unit="kWh" hint={block.capacity ? `Capacity ${block.capacity}` : "All meters in this block"} />
            </div>

            {/* ---------- consumption ---------- */}
            <div className="dd-grid dd-grid--2-1">
                <Panel
                    title="Daily consumption"
                    subtitle={`${fmt(rangeKwh, 2)} kWh in the last ${rangeDays} days, all meters`}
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
                <Panel title="Energy sources" subtitle="Live supply and consumption by source">
                    <PowerMix mix={powerMix} />
                    <div className="dd-mix__sub">Consumption by source, last {rangeDays} days</div>
                    {sourceMix.total > 0
                        ? <SourceBars items={sourceMix.items} total={sourceMix.total} />
                        : <Empty icon="fas fa-solar-panel">No source breakdown in this period</Empty>}
                </Panel>
            </div>

            <div className="dd-grid dd-grid--2-1">
                <Panel
                    className="bd-fill"
                    title="Monthly consumption"
                    subtitle={`${fmt(yearTotal, 1)} kWh in ${year}`}
                    actions={<YearPicker year={year} onChange={setYear} />}
                >
                    <div className={`dd-chart ${yearLoading ? "is-loading" : ""}`}>
                        {yearRows.length ? <Bar data={monthlyChart} options={barOptions} /> : <Empty>No consumption recorded in {year}</Empty>}
                    </div>
                </Panel>

                <Panel
                    title="Block info"
                    actions={mapsLink
                        ? <a className="btn btn-sm btn-secondary" href={mapsLink} target="_blank" rel="noreferrer"><i className="fas fa-external-link-alt" /> Open map</a>
                        : null}
                >
                    <dl className="bd-info">
                        <div><dt>Name</dt><dd>{block.name || "—"}</dd></div>
                        <div><dt>Reference</dt><dd className="dd-mono">{block.reference}</dd></div>
                        <div><dt>Merchant</dt><dd>{block.merchant?.name || "—"}</dd></div>
                        <div><dt>Power source</dt><dd>{sourceName || "—"}</dd></div>
                        <div><dt>Capacity</dt><dd>{block.capacity || "—"}</dd></div>
                        <div><dt>Address</dt><dd>{block.address || "—"}</dd></div>
                        <div>
                            <dt>Location</dt>
                            <dd className={point ? "dd-mono" : ""}>{point ? `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : "Not set"}</dd>
                        </div>
                    </dl>
                    {point ? (
                        <iframe
                            title="Block location"
                            className="bd-map"
                            src={`https://maps.google.com/maps?q=${point.lat},${point.lng}&z=15&output=embed`}
                            loading="lazy"
                            referrerPolicy="no-referrer-when-downgrade"
                        />
                    ) : null}
                </Panel>
            </div>

            {/* ---------- meters in the block ---------- */}
            <Panel
                className="bd-devices"
                title="Meters in this block"
                subtitle={devicesLoading ? "Loading…" : `${counts.total} meter${counts.total === 1 ? "" : "s"}`}
                actions={
                    <div className="bd-filters">
                        <Segmented
                            value={statusFilter}
                            onChange={setStatusFilter}
                            options={[
                                { value: "all", label: "All" },
                                { value: "online", label: "Online" },
                                { value: "offline", label: "Offline" },
                                { value: "disabled", label: "Disabled" },
                            ]}
                        />
                        <div className="bd-search">
                            <i className="fas fa-search" />
                            <input
                                className="form-control form-control-sm"
                                type="search"
                                placeholder="Search IMEI"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                            />
                        </div>
                    </div>
                }
            >
                <div className="bd-table-wrap">
                    <table className="table bd-table">
                        <thead>
                            <tr>
                                <th>IMEI</th>
                                <th>Type</th>
                                <th>Last online</th>
                                <th>Supply</th>
                                <th>Status</th>
                                <th className="text-end">This month</th>
                                <th aria-label="Open" />
                            </tr>
                        </thead>
                        <tbody>
                            {devicesLoading ? (
                                <tr><td colSpan={7} className="ow-table-empty">Loading meters…</td></tr>
                            ) : devicesError ? (
                                <tr><td colSpan={7} className="ow-table-empty">Could not load meters. <button className="btn btn-link p-0" onClick={refetchDevices}>Try again</button></td></tr>
                            ) : !pageRows.length ? (
                                <tr><td colSpan={7} className="ow-table-empty">{devices.length ? "No meters match these filters." : "No meters in this block yet."}</td></tr>
                            ) : pageRows.map((x) => (
                                <tr key={x.imei} className="bd-row" onClick={() => navigate(`/dashboard/device_detail/${x.imei}`)}>
                                    <td>
                                        <Link to={`/dashboard/device_detail/${x.imei}`} className="dd-mono" onClick={(e) => e.stopPropagation()}>{x.imei}</Link>
                                    </td>
                                    <td>{typeName(x.device_type)}</td>
                                    <td title={formatDateTime(x.lastOnline)}>
                                        <span className={`ow-dot ${x.online ? "ow-dot--online" : ""}`} /> {timeAgo(x.lastOnline)}
                                    </td>
                                    <td>
                                        {x.supplyOn === null ? <span className="dd-muted">—</span>
                                            : x.supplyOn ? <span className="ow-pill ow-pill--success">On</span>
                                            : <span className="ow-pill ow-pill--danger">Off</span>}
                                    </td>
                                    <td>
                                        {x.disabled ? <span className="ow-pill ow-pill--danger">Disabled</span> : <span className="ow-pill ow-pill--success">Enabled</span>}
                                    </td>
                                    <td className="text-end bd-num">{monthByImei[x.imei] !== undefined ? `${fmt(monthByImei[x.imei], 2)} kWh` : <span className="dd-muted">—</span>}</td>
                                    <td className="text-end"><i className="fas fa-chevron-right dd-muted" /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {filtered.length > PAGE_SIZE && (
                    <div className="bd-pager">
                        <span>
                            {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} of <b>{filtered.length}</b>
                        </span>
                        <div>
                            <button className="btn btn-sm btn-secondary" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} aria-label="Previous page">
                                <i className="fas fa-chevron-left" />
                            </button>
                            <span className="bd-pager__page">Page {currentPage} of {totalPages}</span>
                            <button className="btn btn-sm btn-secondary" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)} aria-label="Next page">
                                <i className="fas fa-chevron-right" />
                            </button>
                        </div>
                    </div>
                )}
            </Panel>
        </div>
    );
};

export default BlockDetail;
