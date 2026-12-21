import { useCallback, useEffect, useState } from "react";
import API from "../../services/api";

/**
 * Best-effort fetch of real chart data for staff dashboards.
 *
 * - /admin/dashboard/timeseries?range= returns a real revenue/order time series.
 * - /staff/targets returns per-employee sales rows for sales representatives.
 *
 * These endpoints use the same `reports.view` permission as /staff/dashboard.
 * If a call fails (e.g. permission 403), the returned chart stays empty rather
 * than inventing numbers — components fall back to the dashboard payload.
 */
export function useDashboardAnalytics({ employee, range = "monthly" }) {
  const [series, setSeries] = useState(null);
  const [targets, setTargets] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setErrors({});
    const results = await Promise.allSettled([
      API.get("/admin/dashboard/timeseries", { params: { range } }),
      API.get("/staff/targets"),
    ]);
    const [seriesRes, targetsRes] = results;
    const nextErrors = {};
    if (seriesRes.status === "rejected") {
      nextErrors.series = seriesRes.reason?.response?.status === 403 ? "forbidden" : "unavailable";
    } else {
      const payload = seriesRes.value.data?.data ?? seriesRes.value.data;
      setSeries(payload);
    }
    if (targetsRes.status === "rejected") {
      nextErrors.targets = targetsRes.reason?.response?.status === 403 ? "forbidden" : "unavailable";
    } else {
      const payload = targetsRes.value.data?.data ?? targetsRes.value.data;
      setTargets(payload);
    }
    setErrors(nextErrors);
    setLoading(false);
  }, [employee?.role, range]);

  useEffect(() => {
    load();
  }, [load]);

  return { series, targets, loading, errors, reload: load };
}

/**
 * Normalizes /admin/dashboard/timeseries rows into [{ label, value, gross, net, orders }].
 */
export const normalizeSeries = (payload, unit = "net") => {
  if (!payload) return [];
  const rows = Array.isArray(payload) ? payload : payload.rows || payload.timeSeries || [];
  return rows.map((row, i) => ({
    label: row._id ? String(row._id).slice(0, 10) : `Period ${i + 1}`,
    value: Number(row[unit] ?? row.net ?? row.revenue ?? row.total ?? 0),
    gross: Number(row.gross ?? row.subtotal ?? 0),
    net: Number(row.net ?? row.revenue ?? 0),
    orders: Number(row.orders ?? 0),
  }));
};

/**
 * Normalizes /staff/targets rows into a leaderboard.
 */
export const normalizeTargets = (payload) => {
  if (!payload) return [];
  const rows = Array.isArray(payload) ? payload : payload.rows || [];
  return rows
    .map((row) => ({
      name: row.name || row.rep?.name || "Unassigned",
      orders: Number(row.orders || 0),
      revenue: Number(row.revenue || 0),
    }))
    .sort((a, b) => b.revenue - a.revenue);
};

export default useDashboardAnalytics;