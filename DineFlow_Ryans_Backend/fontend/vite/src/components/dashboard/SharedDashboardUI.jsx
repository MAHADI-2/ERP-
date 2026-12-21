import { useId, useState } from "react";

const TONES = {
  green: { card: "bg-emerald-50/70 border-emerald-100", tile: "bg-emerald-100 text-emerald-600", line: "#10b981", text: "text-emerald-700" },
  blue: { card: "bg-sky-50/70 border-sky-100", tile: "bg-sky-100 text-sky-600", line: "#0ea5e9", text: "text-sky-700" },
  purple: { card: "bg-purple-50/70 border-purple-100", tile: "bg-purple-100 text-purple-600", line: "#8b5cf6", text: "text-purple-700" },
  orange: { card: "bg-orange-50/70 border-orange-100", tile: "bg-orange-100 text-orange-600", line: "#f59e0b", text: "text-orange-700" },
};
const tone = (name) => TONES[name] || TONES.green;

const fmt = (n) => {
  const v = Number(n || 0);
  if (!Number.isFinite(v)) return "0";
  const abs = Math.abs(v);
  if (abs >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(v / 1e3).toFixed(1)}k`;
  return Math.round(v).toLocaleString();
};

export const EmptyState = ({ label = "No data available", height = 160 }) => (
  <div className="flex w-full items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 text-center" style={{ minHeight: height }}>
    <span className="text-xs font-medium text-slate-400">{label}</span>
  </div>
);

const Sparkline = ({ values, color = "#10b981", className = "" }) => {
  if (!Array.isArray(values) || values.filter((v) => Number(v) > 0).length < 2) {
    return <div className={`h-9 w-full ${className}`} aria-hidden="true" />;
  }
  const w = 120;
  const h = 36;
  const max = Math.max(...values.map((v) => Number(v) || 0), 1);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 1);
  const step = w / Math.max(1, values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - (((Number(v) || 0) - min) / span) * (h - 4) - 2).toFixed(1)}`);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={`h-9 w-full ${className}`} aria-hidden="true">
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

export const KpiCard = ({ label, value, icon: Icon, toneName = "green", spark, to }) => {
  const t = tone(toneName);
  const card = (
    <div className={`group relative overflow-hidden rounded-2xl border ${t.card} p-4 shadow-sm transition hover:shadow-md`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
          <p className="mt-1 text-2xl font-black tracking-tight text-slate-900">{value}</p>
        </div>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${t.tile}`}>
          {Icon && <Icon className="h-4 w-4" />}
        </span>
      </div>
      <div className="mt-2">
        <Sparkline values={spark} color={t.line} />
      </div>
      {to && (
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className={`text-[11px] font-medium ${t.text}`}>View details</span>
          <span className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-400">→</span>
        </div>
      )}
    </div>
  );
  return to ? <a href={to} className="block outline-none">{card}</a> : card;
};

const smoothPath = (pts) => {
  if (pts.length < 2) return "";
  const d = [`M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d.push(`C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`);
  }
  return d.join(" ");
};

export const TrendChart = ({ data = [], toneName = "green", height = 240, emptyLabel = "No data available for this period" }) => {
  const [hover, setHover] = useState(null);
  const id = useId().replace(/[:]/g, "");
  const color = tone(toneName).line;
  const points = (data || []).filter((d) => d && Number.isFinite(Number(d.value)));
  const hasData = points.length > 0 && points.some((d) => Number(d.value) > 0);
  if (!hasData) return <EmptyState label={emptyLabel} height={height} />;

  const w = 680;
  const pad = { top: 18, right: 18, bottom: 30, left: 52 };
  const innerW = w - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const values = points.map((d) => Number(d.value));
  const max = Math.max(...values);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 1);
  const coords = values.map((v, i) => ({
    x: pad.left + (points.length > 1 ? (i / (points.length - 1)) * innerW : innerW / 2),
    y: pad.top + innerH - ((v - min) / span) * innerH,
    v,
    label: points[i].label,
  }));
  const line = smoothPath(coords);
  const area = `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${(pad.top + innerH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(pad.top + innerH).toFixed(1)} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({ y: pad.top + innerH - t * innerH, v: max * t }));
  const labelEvery = Math.max(1, Math.ceil(coords.length / 6));

  return (
    <div className="relative">
      <div className="overflow-hidden rounded-xl">
        <svg viewBox={`0 0 ${w} ${height}`} className="h-auto w-full" role="img" aria-label="Trend chart">
          <defs>
            <linearGradient id={`area-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={pad.left} x2={w - pad.right} y1={t.y} y2={t.y} stroke="#e2e8f0" strokeDasharray="3 4" />
              <text x={pad.left - 8} y={t.y + 3} textAnchor="end" fontSize="9" fill="#94a3b8">{fmt(t.v)}</text>
            </g>
          ))}
          <path d={area} fill={`url(#area-${id})`} />
          <path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          {coords.map((c, i) => (
            <g key={i}>
              <circle
                cx={c.x}
                cy={c.y}
                r={hover === i ? 5 : 3}
                fill="#fff"
                stroke={color}
                strokeWidth="2"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                className="cursor-default"
              />
              <title>{`${c.label}: ${fmt(c.v)}`}</title>
              {(i % labelEvery === 0 || i === coords.length - 1) && (
                <text x={c.x} y={height - 10} textAnchor="middle" fontSize="9" fill="#64748b">{c.label}</text>
              )}
            </g>
          ))}
        </svg>
      </div>
      {hover !== null && coords[hover] && (
        <div className="pointer-events-none absolute right-1 top-1 rounded-lg bg-slate-900/95 px-2.5 py-1.5 text-xs font-medium text-white shadow-lg">
          <span className="text-slate-300">{coords[hover].label}</span> · {fmt(coords[hover].v)}
        </div>
      )}
    </div>
  );
};

export const DonutCard = ({ data = [], centerLabel = "", centerValue = "", size = 200, thickness = 22, emptyLabel = "No data available" }) => {
  const items = (data || []).filter((d) => d && Number(d.value) > 0);
  const total = items.reduce((sum, d) => sum + Number(d.value), 0);
  if (!total) return <EmptyState label={emptyLabel} height={180} />;
  const palette = ["#10b981", "#0ea5e9", "#8b5cf6", "#f59e0b", "#f43f5e", "#64748b"];
  const radius = size / 2 - thickness / 2;
  const circumference = 2 * Math.PI * radius;
  const segments = items.map((d, i) => ({
    ...d,
    offset: items.slice(0, i).reduce((sum, s) => sum + (Number(s.value) / total) * circumference, 0),
    color: palette[i % palette.length],
  }));
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <svg viewBox={`0 0 ${size} ${size}`} className="h-auto w-full max-w-[220px]" role="img" aria-label="Distribution">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#e2e8f0" strokeWidth={thickness} />
        {segments.map((d, i) => {
          const angle = (Number(d.value) / total) * circumference;
          return (
            <circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={d.color}
              strokeWidth={thickness}
              strokeDasharray={`${angle} ${circumference - angle}`}
              strokeDashoffset={-d.offset}
              strokeLinecap="butt"
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            >
              <title>{`${d.label}: ${fmt(d.value)} (${((Number(d.value) / total) * 100).toFixed(1)}%)`}</title>
            </circle>
          );
        })}
        <text x={size / 2} y={size / 2 - 2} textAnchor="middle" fontSize="22" fontWeight="900" fill="#0f172a">{centerValue}</text>
        {centerLabel && <text x={size / 2} y={size / 2 + 16} textAnchor="middle" fontSize="10" fill="#64748b">{centerLabel}</text>}
      </svg>
      <div className="flex-1 space-y-1.5">
        {items.map((d, i) => (
          <div key={i} className="flex items-center justify-between gap-3 text-xs">
            <span className="flex items-center gap-2 text-slate-600">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: palette[i % palette.length] }} />
              <span className="truncate">{d.label}</span>
            </span>
            <span className="font-semibold text-slate-800">{fmt(d.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

