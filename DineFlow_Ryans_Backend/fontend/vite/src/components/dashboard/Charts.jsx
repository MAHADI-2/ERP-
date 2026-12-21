import { useId } from "react";

const palette = {
  emerald: "#10b981",
  "emerald-600": "#059669",
  sky: "#0ea5e9",
  "sky-600": "#0284c7",
  indigo: "#6366f1",
  "indigo-600": "#4f46e5",
  violet: "#8b5cf6",
  amber: "#f59e0b",
  "amber-600": "#d97706",
  rose: "#f43f5e",
  slate: "#64748b",
};

const tone = (name) => palette[name] || palette.emerald;

const toPoints = (values, width, height, pad) => {
  const max = Math.max(...values.map((v) => Math.abs(v)), 1);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 1);
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  return values.map((v, i) => {
    const x = pad.left + (values.length > 1 ? (i / (values.length - 1)) * innerW : innerW / 2);
    const y = pad.top + innerH - ((v - min) / span) * innerH;
    return { x, y, v };
  });
};

const fmt = (n, digits = 0) => {
  const value = Number(n || 0);
  if (!Number.isFinite(value)) return "0";
  return value.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: 0 });
};

const compact = (n) => {
  const value = Number(n || 0);
  if (!Number.isFinite(value)) return "0";
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}k`;
  return fmt(value);
};

export const EmptyChart = ({ label = "No data available", height = 180 }) => (
  <div
    className="flex w-full items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 text-center"
    style={{ minHeight: height }}
    role="img"
    aria-label={label}
  >
    <span className="px-4 text-xs font-medium text-slate-400">{label}</span>
  </div>
);

const Axis = ({ width, height, pad, max, min, tickCount = 4, format }) => {
  const innerH = height - pad.top - pad.bottom;
  const span = Math.max(max - min, 1);
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => min + (i / tickCount) * span);
  return (
    <g aria-hidden="true">
      {ticks.map((tick, i) => {
        const y = pad.top + innerH - ((tick - min) / span) * innerH;
        return (
          <g key={i}>
            <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="#e2e8f0" strokeDasharray="3 4" strokeWidth="1" />
            <text x={pad.left - 8} y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8">{format ? format(tick) : fmt(tick)}</text>
          </g>
        );
      })}
      <line x1={pad.left} x2={width - pad.right} y1={pad.top + innerH} y2={pad.top + innerH} stroke="#cbd5e1" strokeWidth="1" />
      <rect x={0} y={0} width={width} height={height} fill="none" />
      <text x={pad.left - 8} y={pad.top - 6} textAnchor="start" fontSize="9" fontWeight="600" fill="#64748b">{max >= 1000 ? compact(max) : fmt(max)}</text>
    </g>
  );
};

export const AreaTrend = ({ data = [], color = "emerald", labels, unit = "", height = 240, showDots = true, fillOpacity = 0.25 }) => {
  const id = useId().replace(/[:]/g, "");
  const colorHex = tone(color);
  if (!data || data.length === 0 || !data.some((d) => Number(d.value) > 0)) {
    return <EmptyChart label={labels?.[0] ? "No activity in this period" : "No data available"} height={height} />;
  }
  const width = 680;
  const pad = { top: 16, right: 16, bottom: 28, left: 48 };
  const values = data.map((d) => Number(d.value) || 0);
  const points = toPoints(values, width, height, pad);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const area = `${line} L ${points[points.length - 1].x.toFixed(1)} ${(height - pad.bottom).toFixed(1)} L ${points[0].x.toFixed(1)} ${(height - pad.bottom).toFixed(1)} Z`;
  const max = Math.max(...values);
  const min = Math.min(...values, 0);
  const labelEvery = Math.max(1, Math.ceil(points.length / 6));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Area trend chart">
      <defs>
        <linearGradient id={`area-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={colorHex} stopOpacity={fillOpacity} />
          <stop offset="100%" stopColor={colorHex} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`line-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={colorHex} />
          <stop offset="100%" stopColor={colorHex} stopOpacity="0.55" />
        </linearGradient>
      </defs>
      <Axis width={width} height={height} pad={pad} values={values} max={max} min={min} tickCount={4} format={(v) => compact(v)} />
      <path d={area} fill={`url(#area-${id})`} />
      <path d={line} fill="none" stroke={`url(#line-${id})`} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {showDots && points.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r="3" fill="#fff" stroke={colorHex} strokeWidth="2" />
          <title>{`${labels?.[i] || ""}: ${unit}${fmt(p.v)}`}</title>
          {(i % labelEvery === 0 || i === points.length - 1) && (
            <text x={p.x} y={height - 8} textAnchor="middle" fontSize="9" fill="#64748b">{labels?.[i] || ""}</text>
          )}
        </g>
      ))}
    </svg>
  );
};

export const LineTrend = ({ data = [], color = "sky", labels, height = 220, strokeWidth = 2 }) => {
  const id = useId().replace(/[:]/g, "");
  const colorHex = tone(color);
  if (!data || data.length === 0 || !data.some((d) => Number(d.value) > 0)) {
    return <EmptyChart label="No data available" height={height} />;
  }
  const width = 680;
  const pad = { top: 16, right: 16, bottom: 28, left: 48 };
  const values = data.map((d) => Number(d.value) || 0);
  const points = toPoints(values, width, height, pad);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const max = Math.max(...values);
  const min = Math.min(...values, 0);
  const labelEvery = Math.max(1, Math.ceil(points.length / 6));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Line trend chart">
      <defs>
        <linearGradient id={`line-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={colorHex} />
          <stop offset="100%" stopColor={colorHex} stopOpacity="0.5" />
        </linearGradient>
      </defs>
      <Axis width={width} height={height} pad={pad} values={values} max={max} min={min} tickCount={4} format={(v) => compact(v)} />
      <path d={line} fill="none" stroke={`url(#line-${id})`} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r="3.5" fill="#fff" stroke={colorHex} strokeWidth="2" />
          <title>{`${labels?.[i] || ""}: ${fmt(p.v)}`}</title>
          {(i % labelEvery === 0 || i === points.length - 1) && (
            <text x={p.x} y={height - 8} textAnchor="middle" fontSize="9" fill="#64748b">{labels?.[i] || ""}</text>
          )}
        </g>
      ))}
    </svg>
  );
};

export const BarCompare = ({ data = [], color = "indigo", height = 220, horizontal = false, unit = "" }) => {
  const colorHex = tone(color);
  if (!data || data.length === 0 || !data.some((d) => Number(d.value) > 0)) {
    return <EmptyChart label="No data available" height={height} />;
  }
  if (horizontal) {
    const width = 680;
    const rowH = Math.max(22, Math.min(40, (height - 40) / Math.max(data.length, 1)));
    const pad = { top: 8, bottom: 8, left: 150, right: 70 };
    const innerW = width - pad.left - pad.right;
    const max = Math.max(...data.map((d) => Number(d.value) || 0));
    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Horizontal bar chart">
        {data.map((d, i) => {
          const value = Number(d.value) || 0;
          const w = (value / Math.max(max, 1)) * innerW;
          const y = pad.top + i * rowH + 4;
          return (
            <g key={i}>
              <text x={pad.left - 10} y={y + rowH / 2} textAnchor="end" fontSize="10" fill="#475569">{d.label}</text>
              <rect x={pad.left} y={y} width={Math.max(w, value > 0 ? 4 : 0)} height={rowH - 8} rx="6" fill={colorHex} opacity="0.9">
                <title>{`${d.label}: ${unit}${fmt(value)}`}</title>
              </rect>
              <text x={pad.left + w + 8} y={y + rowH / 2} fontSize="10" fill="#475569">{compact(value)}</text>
            </g>
          );
        })}
      </svg>
    );
  }
  const width = 680;
  const pad = { top: 16, right: 16, bottom: 40, left: 48 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(...data.map((d) => Number(d.value) || 0));
  const barW = Math.min(46, innerW / data.length * 0.6);
  const gap = innerW / data.length;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Bar comparison chart">
      <Axis width={width} height={height} pad={pad} values={data.map((d) => Number(d.value) || 0)} max={max} min={0} tickCount={4} format={(v) => compact(v)} />
      {data.map((d, i) => {
        const value = Number(d.value) || 0;
        const h = (value / Math.max(max, 1)) * innerH;
        const x = pad.left + i * gap + (gap - barW) / 2;
        const y = pad.top + innerH - h;
        return (
          <g key={i}>
            <rect x={x} y={y} width={barW} height={Math.max(h, value > 0 ? 3 : 0)} rx="6" fill={colorHex} opacity="0.9">
              <title>{`${d.label}: ${unit}${fmt(value)}`}</title>
            </rect>
            <text x={x + barW / 2} y={pad.top + innerH + 16} textAnchor="middle" fontSize="9" fill="#64748b">{d.label}</text>
          </g>
        );
      })}
    </svg>
  );
};

export const Donut = ({ data = [], size = 220, thickness = 22, centerLabel, centerValue, unit = "" }) => {
  if (!data || data.length === 0 || data.every((d) => Number(d.value) <= 0)) {
    return <EmptyChart label="No data available" height={180} />;
  }
  const total = data.reduce((sum, d) => sum + Math.max(0, Number(d.value) || 0), 0);
  const radius = size / 2 - thickness / 2;
  const circumference = 2 * Math.PI * radius;
  const colors = [tone("emerald"), tone("sky"), tone("indigo"), tone("violet"), tone("amber"), tone("rose"), tone("slate")];
  const segments = data.map((d, i) => {
    const value = Math.max(0, Number(d.value) || 0);
    const angle = (value / total) * circumference;
    const offset = data.slice(0, i).reduce((sum, s) => sum + Math.max(0, Number(s.value) || 0) / total * circumference, 0);
    return { ...d, value, angle, offset, color: colors[i % colors.length] };
  });
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <svg viewBox={`0 0 ${size} ${size}`} className="h-auto w-full max-w-[220px]" role="img" aria-label="Donut chart">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#e2e8f0" strokeWidth={thickness} />
        {segments.map((d, i) => {
          const seg = (
            <circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={d.color}
              strokeWidth={thickness}
              strokeDasharray={`${d.angle} ${circumference - d.angle}`}
              strokeDashoffset={-d.offset}
              strokeLinecap="butt"
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            >
              <title>{`${d.label}: ${unit}${fmt(d.value)} (${((d.value / total) * 100).toFixed(1)}%)`}</title>
            </circle>
          );
          return seg;
        })}
      </svg>
      <div className="flex-1 space-y-1.5">
        {data.map((d, i) => (
          <div key={i} className="flex items-center justify-between gap-3 text-xs">
            <span className="flex items-center gap-2 text-slate-600">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colors[i % colors.length] }} />
              <span className="truncate">{d.label}</span>
            </span>
            <span className="font-semibold text-slate-800">{compact(d.value)}</span>
          </div>
        ))}
        {centerValue !== undefined && centerLabel && (
          <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-center">
            <p className="text-lg font-black text-slate-900">{centerValue}</p>
            <p className="text-[10px] uppercase tracking-wide text-slate-500">{centerLabel}</p>
          </div>
        )}
      </div>
    </div>
  );
};

export const Progress = ({ value = 0, target = 0, label, sub, color = "emerald", height = 10 }) => {
  const pct = target > 0 ? Math.min(100, Math.max(0, (Number(value) / Number(target)) * 100)) : 0;
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-slate-800">{label}</span>
        <span className="text-xs font-medium text-slate-500">{compact(value)} / {compact(target)}</span>
      </div>
      <div className="w-full overflow-hidden rounded-full bg-slate-100" style={{ height }}>
        <div
          className="h-full rounded-full bg-gradient-to-r transition-all duration-500"
          style={{ width: `${pct}%`, backgroundColor: tone(color) }}
        />
      </div>
      {sub && <p className="mt-1 text-[11px] text-slate-500">{sub}</p>}
    </div>
  );
};

export const StackedBars = ({ segments = [], height = 120, unit = "" }) => {
  const total = segments.reduce((sum, s) => sum + Math.max(0, Number(s.value) || 0), 0);
  if (!segments || total <= 0) return <EmptyChart label="No data available" height={height} />;
  const colorKeys = ["emerald", "sky", "indigo", "violet", "amber", "rose", "slate"];
  return (
    <div className="space-y-2">
      <div className="flex w-full overflow-hidden rounded-full" style={{ height }} role="img" aria-label="Stacked bar">
        {segments.map((s, i) => {
          const w = (Math.max(0, Number(s.value) || 0) / total) * 100;
          return (
            <div
              key={i}
              style={{ width: `${w}%`, backgroundColor: tone(colorKeys[i % colorKeys.length]) }}
              title={`${s.label}: ${unit}${fmt(s.value)}`}
            />
          );
        })}
      </div>
      <div className="flex flex-wrap gap-3 text-[11px] text-slate-600">
        {segments.map((s, i) => (
          <span key={i} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: tone(colorKeys[i % colorKeys.length]) }} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
};

export const MetricSparkline = ({ data = [], color = "emerald", height = 56 }) => {
  if (!data || data.length === 0 || !data.some((d) => Number(d.value) > 0)) {
    return <div className="flex h-14 items-center text-[11px] text-slate-400">No recent trend</div>;
  }
  const colorHex = tone(color);
  const values = data.map((d) => Number(d.value) || 0);
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 1);
  const step = 100 / Math.max(1, values.length - 1);
  const coords = values.map((v, i) => `${(i * step).toFixed(1)},${(100 - ((v - min) / span) * 90 - 5).toFixed(1)}`);
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-auto w-full" style={{ height }} aria-hidden="true">
      <polyline points={coords.join(" ")} fill="none" stroke={colorHex} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {values.map((v, i) => (
        <circle key={i} cx={i * step} cy={100 - ((v - min) / span) * 90 - 5} r="1.8" fill={colorHex} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
};

