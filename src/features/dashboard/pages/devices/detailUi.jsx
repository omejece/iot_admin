// Building blocks shared by the meter detail and block detail pages (styles in device.css).

import { Doughnut } from "react-chartjs-2";
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from "chart.js";

ChartJS.register(ArcElement, Tooltip, Legend);

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const SOURCE_COLORS = { Grid: "#3b82f6", Generator: "#f5b301", Solar: "#22c55e", Battery: "#8b5cf6" };

const pad = (n) => String(n).padStart(2, "0");
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };

export const num = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null;
};

export const fmt = (v, digits = 1) => {
    const n = num(v);
    if (n === null) return "—";
    return n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

export const sumBy = (rows, key) => rows.reduce((t, r) => t + (num(r?.data?.[key]) || 0), 0);

export const Kpi = ({ icon, tone, label, value, unit, hint }) => (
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

export const Panel = ({ title, subtitle, actions, children, className = "" }) => (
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

export const Segmented = ({ value, options, onChange }) => (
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

export const Empty = ({ icon = "far fa-chart-bar", children }) => (
    <div className="dd-empty"><i className={icon} /><span>{children}</span></div>
);

export const YearPicker = ({ year, onChange }) => (
    <div className="dd-year">
        <button type="button" onClick={() => onChange(year - 1)} aria-label="Previous year"><i className="fas fa-chevron-left" /></button>
        <span>{year}</span>
        <button type="button" onClick={() => onChange(year + 1)} disabled={year >= new Date().getFullYear()} aria-label="Next year"><i className="fas fa-chevron-right" /></button>
    </div>
);

export const SourceBars = ({ items, total }) => (
    <ul className="dd-sources">
        {items.map(([k, v]) => {
            const pct = total ? (v / total) * 100 : 0;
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
);

export const barOptions = {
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
};

/* ---------- block power mix ---------- */

const MIX_KEYS = [["Grid", "grid"], ["Solar", "solar"], ["Generator", "generator"], ["Battery", "battery"]];

// { grid, solar, generator, battery, monitored } -> { monitored, items: [[label, pct]], total }.
// A block with no energy-source monitor runs on grid, so no data counts as 100% grid.
export const normalizePowerMix = (m) => {
    if (!m || typeof m !== "object") return null;
    let items = MIX_KEYS.map(([label, key]) => [label, num(m[key]) || 0]);
    let total = items.reduce((t, [, v]) => t + v, 0);
    const monitored = m.monitored !== false;
    if (total <= 0 && !monitored) {
        items = MIX_KEYS.map(([label]) => [label, label === "Grid" ? 100 : 0]);
        total = 100;
    }
    return { monitored, items, total };
};

// From a block record: its powerMix if the API sends one, otherwise the monitor's
// *_perc_power values in block.data. No such keys means the block has no monitor.
export const powerMixFromBlock = (block, data) => {
    if (block?.powerMix) return normalizePowerMix(block.powerMix);
    const d = data || {};
    const keys = ["grid_perc_power", "solar_perc_power", "gen_perc_power", "battery_perc_power"];
    const monitored = keys.some((k) => d[k] !== undefined && d[k] !== null && d[k] !== "");
    return normalizePowerMix({
        grid: d.grid_perc_power,
        solar: d.solar_perc_power,
        generator: d.gen_perc_power,
        battery: d.battery_perc_power,
        monitored,
    });
};

export const PowerMix = ({ mix, title = "Block supply now" }) => {
    if (!mix) return null;
    return (
        <div className="dd-mix">
            <div className="dd-mix__head">
                <span>{title}</span>
                {mix.monitored
                    ? <span className="dd-live"><span className="dd-live__dot" /> Live</span>
                    : <span className="dd-mix__tag">No monitor</span>}
            </div>
            {mix.total > 0 ? (
                <>
                    <div className="dd-mix__bar" role="img" aria-label={mix.items.map(([k, v]) => `${k} ${v}%`).join(", ")}>
                        {mix.items.filter(([, v]) => v > 0).map(([k, v]) => (
                            <span key={k} title={`${k} ${v}%`} style={{ width: `${(v / mix.total) * 100}%`, background: SOURCE_COLORS[k] }} />
                        ))}
                    </div>
                    <ul className="dd-mix__legend">
                        {mix.items.map(([k, v]) => (
                            <li key={k} className={v > 0 ? "" : "is-zero"}>
                                <span className="dd-legend__dot" style={{ background: SOURCE_COLORS[k] }} />
                                {k} <strong>{fmt(v, 0)}%</strong>
                            </li>
                        ))}
                    </ul>
                    {!mix.monitored && (
                        <div className="dd-mix__note">This block has no energy-source monitor, so its supply is counted as grid.</div>
                    )}
                </>
            ) : (
                <div className="dd-mix__none">No supply reported for this block right now</div>
            )}
        </div>
    );
};

/* ---------- doughnut with a total in the middle and a legend underneath ---------- */

// items: [[label, value, color]]. Values of 0 stay in the legend but not in the ring.
export const DonutChart = ({ items, unit = "", centerValue, centerLabel, digits = 1, height = 190 }) => {
    const total = items.reduce((t, [, v]) => t + (Number(v) || 0), 0);
    const shown = items.filter(([, v]) => Number(v) > 0);
    const data = {
        labels: shown.map(([l]) => l),
        datasets: [{
            data: shown.map(([, v]) => +Number(v).toFixed(3)),
            backgroundColor: shown.map(([, , c]) => c),
            borderWidth: 2,
            borderColor: "rgba(0,0,0,0)",
            hoverOffset: 6,
        }],
    };
    const options = {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "70%",
        plugins: {
            legend: { display: false },
            tooltip: {
                callbacks: {
                    label: (ctx) => ` ${ctx.label}: ${ctx.parsed.toLocaleString(undefined, { maximumFractionDigits: digits })}${unit ? ` ${unit}` : ""} (${total ? ((ctx.parsed / total) * 100).toFixed(1) : 0}%)`,
                },
            },
        },
    };
    return (
        <div className="dd-donut-wrap">
            <div className="dd-donut" style={{ height }}>
                <Doughnut data={data} options={options} />
                <div className="dd-donut__center">
                    <strong>{centerValue ?? fmt(total, 0)}</strong>
                    <span>{centerLabel ?? unit}</span>
                </div>
            </div>
            <ul className="dd-legend">
                {items.map(([label, value, color]) => (
                    <li key={label} className={Number(value) > 0 ? "" : "is-zero"}>
                        <span className="dd-legend__dot" style={{ background: color }} />
                        <span className="dd-legend__label">{label}</span>
                        <span className="dd-legend__value">
                            {fmt(value, digits)}{unit ? ` ${unit}` : ""} · <strong>{total ? ((Number(value) / total) * 100).toFixed(0) : 0}%</strong>
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
};
