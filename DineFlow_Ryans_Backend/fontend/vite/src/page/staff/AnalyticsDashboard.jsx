import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import API from "../../services/api";
import {
  ArrowUpRight, ArrowDownRight, Minus, Clock, Eye,
} from "lucide-react";

const PERIODS = [
  { key: "today", label: "Today vs Yesterday" },
  { key: "week", label: "This Week vs Last Week" },
  { key: "month", label: "This Month vs Last Month" },
  { key: "quarter", label: "This Quarter vs Previous Quarter" },
  { key: "year", label: "This Year vs Previous Year" },
  { key: "custom", label: "Custom Date Range" },
];

const formatMoney = (v) => {
  const n = Number(v || 0);
  return new Intl.NumberFormat("en-BD", { style: "currency", currency: "BDT", maximumFractionDigits: 0 }).format(n);
};

const pct = (cur, prev) => {
  if (!Number.isFinite(cur) || !Number.isFinite(prev)) return 0;
  if (prev === 0) return cur > 0 ? 100 : cur < 0 ? -100 : 0;
  return ((cur - prev) / Math.abs(prev)) * 100;
};

const KPI = ({ label, value, prev, change, trend, subtitle }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="flex items-center justify-between mb-2">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{label}</p>
        <p className="text-xl font-bold text-slate-900">{value}</p>
        {subtitle && <p className="text-[10px] text-slate-400">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-1">
        {trend === "up" ? (
          <ArrowUpRight className="w-4 h-4 text-emerald-600" />
        ) : trend === "down" ? (
          <ArrowDownRight className="w-4 h-4 text-rose-600" />
        ) : (
          <Minus className="w-4 h-4 text-slate-400" />
        )}
        <span className={`text-xs font-semibold ${trend === "up" ? "text-emerald-600" : trend === "down" ? "text-rose-600" : "text-slate-400"}`}>
          {change >= 0 ? "+" : ""}{change.toFixed(1)}%
        </span>
        <span className="text-[10px] text-slate-400">vs prev</span>
      </div>
    </div>
  </div>
);

const LineChart = ({ data, width = 320, height = 160, color = "#10b981", label }) => {
  if (!data || data.length < 2) {
    return (
      <div className="h-[160px] flex items-center justify-center text-slate-400 text-sm">No data</div>
    );
  }
  const max = Math.max(...data.map((d) => d.value), 1);
  const min = Math.min(...data.map((d) => d.value), 0);
  const range = max - min || 1;
  const padding = 24;
  const plotW = width - padding * 2;
  const plotH = height - padding * 2;
  const step = plotW / (data.length - 1);

  const points = data.map((d, i) => {
    const x = padding + i * step;
    const y = padding + plotH - ((d.value - min) / range) * plotH;
    return `${x},${y}`;
  }).join(" ");

  const areaPoints = `${padding},${padding + plotH} ${points} ${padding + (data.length - 1) * step},${padding + plotH}`;
  const gradId = `grad-${(label || "chart").replace(/[^a-z0-9]/gi, "-")}`;

  return (
    <div className="w-full">
      <svg width={width} height={height} className="w-full h-full" role="img" aria-label={label || "Chart"}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.35" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padding + plotH - t * plotH;
          return <line key={t} x1={padding} x2={width - padding} y1={y} y2={y} stroke="#e2e8f0" strokeDasharray="4 4" />;
        })}
        <polygon points={areaPoints} fill={`url(#${gradId})`} />
        <polyline points={points} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {data.map((d, i) => (
          <circle key={i} cx={padding + i * step} cy={padding + plotH - ((d.value - min) / range) * plotH} r={3} fill={color} stroke="#fff" strokeWidth="1.5" />
        ))}
      </svg>
      <div className="mt-2 flex justify-between text-[10px] text-slate-400">
        <span>{data[0].label}</span>
        <span>{data[data.length - 1].label}</span>
      </div>
    </div>
  );
};

const BarChart = ({ data, width = 320, height = 160, color = "#3b82f6", label }) => {
  if (!data || data.length === 0) return <div className="h-[160px] flex items-center justify-center text-slate-400 text-sm">No data</div>;
  const max = Math.max(...data.map((d) => d.value), 1);
  const padding = 32;
  const plotW = width - padding;
  const plotH = height - 30;
  const gap = 8;
  const barW = (plotW - gap * (data.length - 1)) / data.length;

  return (
    <div className="w-full">
      <svg width={width} height={height} className="w-full h-full" role="img" aria-label={label || "Chart"}>
        {data.map((d, i) => {
          const h = ((d.value / max) * plotH);
          const x = padding + i * (barW + gap);
          const y = plotH - h;
          return (
            <g key={i}>
              <rect x={x} y={y} width={barW} height={h} rx={3} fill={color} />
              <text x={x + barW / 2} y={height - 6} textAnchor="middle" fontSize="9" fill="#64748b">{d.label}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

const Card = ({ title, children, value }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="flex items-center justify-between mb-3">
      <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
      {value && <span className="text-xs font-bold text-slate-900">{value}</span>}
    </div>
    {children}
  </div>
);

export default function AnalyticsDashboard() {
  const navigate = useNavigate();
  const [period, setPeriod] = useState("month");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [metrics, setMetrics] = useState({});
  const [activeTab, setActiveTab] = useState("overview");

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ type: period });
      if (period === "custom") {
        if (customFrom) params.set("from", customFrom);
        if (customTo) params.set("to", customTo);
      }
      const res = await API.get(`/analytics/comparison?${params.toString()}`);
      setData(res.data.data);
    } catch (e) {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [period, customFrom, customTo]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const periodLabel = PERIODS.find((p) => p.key === period)?.label || period;
  const m = data?.metrics || {};
  const cur = (k) => m[k]?.current ?? 0;
  const prev = (k) => m[k]?.previous ?? 0;
  const ch = (k) => m[k]?.percentageChange ?? 0;
  const tr = (k) => m[k]?.trend || "neutral";

  const role = localStorage.getItem("role") || "";
  const canViewFinance = role === "admin" || role === "accountant" || role === "business-owner";

  const kpiDefinitions = [
    ["revenue", "Net sales", "Delivered sales revenue"],
    ["orders", "Orders", "Delivered orders"],
    ["cogs", "Cost of goods", "Cost of goods sold"],
    ["grossProfit", "Gross profit", "Sales less cost of goods"],
    ["netProfit", "Net profit", "After operating expenses"],
    ["expenses", "Operating expenses", "Recorded operating expenses"],
    ["collectedPayments", "Collected payments", "Payments collected"],
    ["pendingCOD", "Pending COD", "Awaiting collection"],
  ];
  const kpis = kpiDefinitions.filter(([key]) => m[key]).map(([key, label, subtitle]) => ({
    label,
    value: key === "orders" ? String(Math.round(cur(key))) : formatMoney(cur(key)),
    change: ch(key),
    trend: tr(key),
    subtitle,
  }));

  return (
    <div className="min-h-screen bg-[#f8fafc] p-4 sm:p-6 lg:p-8">
      <header className="mb-6 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Analytics Dashboard</h1>
          <p className="text-sm text-slate-500">Business performance and financial comparison.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <span className="font-medium">Period:</span>
            <select
              value={period}
              onChange={(e) => { setPeriod(e.target.value); if (e.target.value !== "custom") { setCustomFrom(""); setCustomTo(""); } }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {PERIODS.map((p) => (period === "custom" ? <option key={p.key} value={p.key}>{p.label}</option> : <option key={p.key} value={p.key}>{p.label}</option>))}
            </select>
          </div>
          {period === "custom" && (
            <>
              <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm" />
              <span className="text-xs text-slate-400">to</span>
              <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm" />
            </>
          )}
          <button onClick={fetchData} disabled={loading} className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white hover:bg-slate-800 disabled:opacity-50">
            {loading ? <Clock className="w-4 h-4 mr-2 animate-spin" /> : "Refresh"} Apply
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* KPI row */}
        <div className="lg:col-span-12 grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          {kpis.map((k, i) => (
            <div key={i} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{k.label}</p>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-lg font-bold text-slate-900">{k.value}</span>
                <span className={`text-xs font-semibold ${k.trend === "up" ? "text-emerald-600" : k.trend === "down" ? "text-rose-600" : "text-slate-400"}`}>
                  {k.change >= 0 ? "+" : ""}{k.change.toFixed(1)}%
                </span>
              </div>
              <p className="text-[10px] text-slate-400 mt-1">{k.subtitle}</p>
            </div>
          ))}
        </div>

        {/* The comparison endpoint supplies current and previous period aggregates, not a bucketed time series. */}
        <div className="space-y-4 lg:col-span-8">
          <Card title="Sales performance" value={periodLabel}>
            <p className="mb-2 text-xs text-slate-500">Net sales · current period compared with the previous period</p>
            <BarChart data={[{ label: "Previous", value: prev("revenue") }, { label: "Current", value: cur("revenue") }]} color="#059669" label="Net sales current and previous period" />
          </Card>
          <Card title="Income & operating expenses" value={periodLabel}>
            <BarChart data={[{ label: "Net sales", value: cur("revenue") }, { label: "Expenses", value: cur("expenses") }]} color="#4f46e5" label="Net sales and recorded operating expenses" />
          </Card>
          <Card title="Profit comparison" value={periodLabel}>
            <div className="grid gap-4 md:grid-cols-2">
              <div><p className="mb-2 text-xs font-medium text-slate-500">Gross profit · current vs previous</p><BarChart data={[{ label: "Previous", value: prev("grossProfit") }, { label: "Current", value: cur("grossProfit") }]} color="#0ea5e9" label="Gross profit comparison" /></div>
              <div><p className="mb-2 text-xs font-medium text-slate-500">Net profit · current vs previous</p><BarChart data={[{ label: "Previous", value: prev("netProfit") }, { label: "Current", value: cur("netProfit") }]} color="#8b5cf6" label="Net profit comparison" /></div>
            </div>
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-4">
          <Card title="Order volume" value={periodLabel}>
            <BarChart data={[{ label: "Previous", value: prev("orders") }, { label: "Current", value: cur("orders") }]} color="#0ea5e9" label="Order count current and previous period" />
          </Card>
          <Card title="Payment collection" value={periodLabel}>
            <BarChart data={[{ label: "Previous", value: prev("collectedPayments") }, { label: "Current", value: cur("collectedPayments") }]} color="#8b5cf6" label="Collected payment current and previous period" />
          </Card>
          <Card title="Pending COD" value={periodLabel}>
            <BarChart data={[{ label: "Previous", value: prev("pendingCOD") }, { label: "Current", value: cur("pendingCOD") }]} color="#d97706" label="Pending COD current and previous period" />
          </Card>
        </div>
      </div>

      {/* Role-restricted financial section */}
      {canViewFinance && (
        <section className="mt-8 grid grid-cols-1 lg:grid-cols-4 gap-4">
          <Card title="Financial comparisons">
            <p className="text-sm leading-6 text-slate-600">The comparison service provides period totals for revenue, cost of goods, expenses, collected payments and profit. Aging buckets, supplier balances and a ledger breakdown are not included in this dashboard response.</p>
          </Card>
        </section>
      )}

      {!canViewFinance && (
        <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-6 text-center">
          <Eye className="w-8 h-8 mx-auto mb-2 text-slate-400" />
          <p className="text-sm text-slate-600">Financial widgets require <code className="text-slate-800">finance.view</code> permission.</p>
        </div>
      )}
    </div>
  );
}
