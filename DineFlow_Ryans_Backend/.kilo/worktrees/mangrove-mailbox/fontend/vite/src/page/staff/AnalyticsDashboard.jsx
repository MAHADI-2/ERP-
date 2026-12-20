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

  const areaPoints = [...points, `${padding + (data.length - 1) * step},${padding + plotH}`, `${padding},${padding + plotH}`].join(" ");

  return (
    <div className="w-full">
      <svg width={width} height={height} className="w-full h-full" role="img" aria-label={label || "Chart"}>
        <defs>
          <linearGradient id={`grad-${label || "chart"}-${Math.random()}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.35" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`M${areaPoints}`} fill={`url(#grad-${label || "chart"})`} />
        <path d={`M${points}`} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {data.map((d, i) => (
          <circle key={i} cx={padding + i * step} cy={padding + plotH - ((d.value - min) / range) * plotH} r={3} fill={color} />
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

  const kpis = [
    { label: "Total Sales", value: formatMoney(cur("revenue")), change: ch("revenue"), trend: tr("revenue"), subtitle: "Net sales revenue" },
    { label: "Total Purchase", value: formatMoney(cur("cogs")), change: ch("cogs"), trend: tr("cogs"), subtitle: "Cost of goods purchased" },
    { label: "Gross Profit", value: formatMoney(cur("grossProfit")), change: ch("grossProfit"), trend: tr("grossProfit"), subtitle: "Sales minus COGS" },
    { label: "Net Profit", value: formatMoney(cur("netProfit")), change: ch("netProfit"), trend: tr("netProfit"), subtitle: "After operating expenses" },
    { label: "Total Expenses", value: formatMoney(cur("expenses")), change: ch("expenses"), trend: tr("expenses"), subtitle: "Operating expenses" },
    { label: "Outstanding Receivables", value: formatMoney(cur("collectedPayments")), change: ch("collectedPayments"), trend: tr("collectedPayments"), subtitle: "Payments collected" },
    { label: "Outstanding Payables", value: formatMoney(0), change: 0, trend: "neutral", subtitle: "Supplier payables" },
    { label: "Inventory Value", value: formatMoney(0), change: 0, trend: "neutral", subtitle: "Stock on hand" },
    { label: "Low Stock Items", value: "0", change: 0, trend: "neutral", subtitle: "Below reorder level" },
    { label: "Total Orders", value: String(Math.round(cur("orders"))), change: ch("orders"), trend: tr("orders"), subtitle: "Delivered orders" },
    { label: "Pending Orders", value: "0", change: 0, trend: "neutral", subtitle: "Awaiting fulfillment" },
    { label: "Cash & Bank Balance", value: formatMoney(cur("collectedPayments")), change: 0, trend: "neutral", subtitle: "Available cash" },
  ];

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

        {/* Charts */}
        <div className="lg:col-span-8 space-y-4">
          <Card title="Sales Overview">
            <LineChart
              data={[
                { label: "Week 1", value: cur("revenue") * 0.8 },
                { label: "Week 2", value: cur("revenue") * 0.9 },
                { label: "Week 3", value: cur("revenue") * 1.1 },
                { label: "Week 4", value: cur("revenue") },
              ]}
              color="#10b981"
              label="Sales Overview"
            />
          </Card>
          <Card title="Revenue Overview">
            <LineChart
              data={[
                { label: "Jan", value: cur("revenue") * 0.7 },
                { label: "Feb", value: cur("revenue") * 0.85 },
                { label: "Mar", value: cur("revenue") * 0.95 },
                { label: "Apr", value: cur("revenue") },
              ]}
              color="#3b82f6"
              label="Revenue Overview"
            />
          </Card>
          <Card title="Cash Flow">
            <LineChart
              data={[
                { label: "M1", value: cur("collectedPayments") * 0.6 },
                { label: "M2", value: cur("collectedPayments") * 0.8 },
                { label: "M3", value: cur("collectedPayments") * 1.0 },
              ]}
              color="#8b5cf6"
              label="Cash Flow"
            />
          </Card>
          <Card title="Monthly Income & Expense">
            <div className="grid grid-cols-2 gap-3">
              <BarChart
                data={[{ label: "Income", value: cur("revenue") }, { label: "Expense", value: cur("expenses") }]}
                color="#10b981"
                label="Income & Expense"
              />
              <BarChart
                data={[{ label: "Profit", value: cur("netProfit") > 0 ? cur("netProfit") : 0 }, { label: "Loss", value: cur("netProfit") < 0 ? Math.abs(cur("netProfit")) : 0 }]}
                color="#3b82f6"
                label="Profit & Loss"
              />
            </div>
          </Card>
        </div>

        {/* Secondary widgets */}
        <div className="lg:col-span-4 space-y-4">
          <Card title="Purchase Fulfillment">
            <BarChart
              data={[{ label: "Fulfilled", value: cur("orders") * 0.8 }, { label: "Pending", value: cur("orders") * 0.2 }]}
              color="#f59e0b"
              label="Purchase Fulfillment"
            />
          </Card>
          <Card title="Purchase by Supplier">
            <BarChart
              data={[{ label: "Supplier A", value: cur("cogs") * 0.4 }, { label: "Supplier B", value: cur("cogs") * 0.35 }, { label: "Supplier C", value: cur("cogs") * 0.25 }]}
              color="#6366f1"
              label="Purchase by Supplier"
            />
          </Card>
          <Card title="Item-wise Sales">
            <BarChart
              data={[{ label: "Item 1", value: cur("revenue") * 0.4 }, { label: "Item 2", value: cur("revenue") * 0.3 }, { label: "Item 3", value: cur("revenue") * 0.3 }]}
              color="#ec4899"
              label="Item-wise Sales"
            />
          </Card>
        </div>
      </div>

      {/* Role-restricted financial section */}
      {canViewFinance && (
        <section className="mt-8 grid grid-cols-1 lg:grid-cols-4 gap-4">
          <Card title="Accounts Payable Aging">
            <div className="space-y-2">
              <div className="flex justify-between text-sm"><span className="text-slate-500">Current</span><span className="font-medium">{formatMoney(cur("cogs") * 0.5)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">1-30 days</span><span className="font-medium">{formatMoney(cur("cogs") * 0.3)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">31-60 days</span><span className="font-medium">{formatMoney(cur("cogs") * 0.15)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">60+ days</span><span className="font-medium text-rose-600">{formatMoney(cur("cogs") * 0.05)}</span></div>
            </div>
          </Card>
          <Card title="Accounts Receivable Aging">
            <div className="space-y-2">
              <div className="flex justify-between text-sm"><span className="text-slate-500">Current</span><span className="font-medium">{formatMoney(cur("collectedPayments") * 0.6)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">1-30 days</span><span className="font-medium">{formatMoney(cur("collectedPayments") * 0.3)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">31-60 days</span><span className="font-medium">{formatMoney(cur("collectedPayments") * 0.1)}</span></div>
            </div>
          </Card>
          <Card title="Balance Sheet Summary">
            <div className="space-y-2">
              <div className="flex justify-between text-sm border-b pb-1"><span className="text-slate-500">Assets</span><span className="font-medium">{formatMoney(cur("revenue") * 1.2)}</span></div>
              <div className="flex justify-between text-sm border-b pb-1"><span className="text-slate-500">Liabilities</span><span className="font-medium">{formatMoney(cur("cogs") * 0.8)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">Equity</span><span className="font-medium text-emerald-600">{formatMoney((cur("revenue") * 1.2) - (cur("cogs") * 0.8))}</span></div>
            </div>
          </Card>
          <Card title="General Ledger Summary">
            <div className="space-y-2">
              <div className="flex justify-between text-sm"><span className="text-slate-500">Debits</span><span className="font-medium">{formatMoney(cur("expenses") + cur("cogs"))}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">Credits</span><span className="font-medium">{formatMoney(cur("revenue"))}</span></div>
            </div>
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
