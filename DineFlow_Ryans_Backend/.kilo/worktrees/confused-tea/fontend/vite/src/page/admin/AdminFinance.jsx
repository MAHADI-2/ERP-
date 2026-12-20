import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  RefreshCw,
} from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";

const moneyFmt = (n) => Number(n || 0).toLocaleString("en-BD");
const pctFmt = (n) => Number(n || 0).toFixed(1) + "%";

const fetchPendingExpenses = async () => {
  const params = new URLSearchParams({ status: "pending-approval", limit: "200" });
  const firstResponse = await API.get(`/expenses?${params}`);
  const firstPage = firstResponse.data?.data ?? firstResponse.data;
  const items = Array.isArray(firstPage?.items) ? firstPage.items : [];
  const pages = Number(firstPage?.pages) || 1;
  if (pages <= 1) return items;

  const remainingPages = await Promise.all(
    Array.from({ length: pages - 1 }, (_, index) => {
      params.set("page", String(index + 2));
      return API.get(`/expenses?${params.toString()}`);
    })
  );
  return items.concat(remainingPages.flatMap((response) => {
    const data = response.data?.data ?? response.data;
    return Array.isArray(data?.items) ? data.items : [];
  }));
};

const PAYMENT_LABELS = {
  cash: "Cash",
  cod: "Cash on Delivery",
  "bank-transfer": "Bank Transfer",
  "mobile-banking": "Mobile Banking (bKash/Nagad)",
  check: "Check",
  other: "Other",
  sslcommerz: "SSLCommerz (Online)",
  emi: "EMI",
};

export default function AdminFinance() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [report, setReport] = useState(null);
  const [salesReport, setSalesReport] = useState(null);
  const [balances, setBalances] = useState(null);
  const [warehousePerf, setWarehousePerf] = useState([]);
  const [pendingExpenses, setPendingExpenses] = useState([]);
  const [expenseActionError, setExpenseActionError] = useState("");
  const [expenseAction, setExpenseAction] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [range, setRange] = useState("monthly");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const role = String(userInfo?.role || "").toLowerCase().replace(/_/g, "-");
  const canReviewExpenses = ["admin", "super-admin", "business-owner", "accountant", "branch-manager"].includes(role);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ range });
      if (from) params.set("from", from);
      if (to) params.set("to", to);

      const requests = [
        API.get(`/finance/comprehensive?${params}`),
        API.get(`/finance/sales?${params}`),
        API.get("/finance/outstanding-balances"),
        API.get(`/finance/warehouse-performance?${params}`),
      ];
      if (canReviewExpenses) requests.push(fetchPendingExpenses());
      const [compRes, salesRes, balRes, whRes, expensesRes] = await Promise.all(requests);

      setReport(compRes.data?.data || compRes.data || null);
      setSalesReport(salesRes.data?.data || salesRes.data || null);
      setBalances(balRes.data?.data || balRes.data || null);
      setWarehousePerf(Array.isArray(whRes.data?.data) ? whRes.data.data : []);
      setPendingExpenses(Array.isArray(expensesRes) ? expensesRes : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load financial reports");
    } finally {
      setLoading(false);
    }
  }, [range, from, to, canReviewExpenses]);

  const handleExpenseDecision = async (expenseId, decision) => {
    const reason = decision === "reject"
      ? window.prompt("Reason for rejecting this expense (optional):")
      : undefined;
    if (decision === "reject" && reason === null) return;
    setExpenseAction(`${expenseId}:${decision}`);
    setExpenseActionError("");
    try {
      await API.post(`/expenses/${expenseId}/${decision}`, decision === "reject" ? { reason } : {});
      setPendingExpenses(await fetchPendingExpenses());
    } catch (err) {
      setExpenseActionError(err.response?.data?.message || err.message || `Unable to ${decision} expense.`);
    } finally {
      setExpenseAction("");
    }
  };

  useEffect(() => {
    const role = String(userInfo?.role || "").toLowerCase();
    if (!userInfo || role === "user" || role === "customer") {
      navigate(role === "user" || role === "customer" ? "/" : "/login");
      return;
    }
    loadAll();
  }, [userInfo, navigate, loadAll]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-slate-600">Loading financial reports...</p>
      </div>
    );
  }

  const s = report?.summary || {};
  const ts = Array.isArray(report?.timeSeries) ? report.timeSeries : [];
  const pm = Array.isArray(report?.paymentMethodBreakdown) ? report.paymentMethodBreakdown : [];
  const sup = Array.isArray(balances?.supplierBalances) ? balances.supplierBalances : [];
  const cust = Array.isArray(balances?.customerBalances) ? balances.customerBalances : [];
  const cour = Array.isArray(balances?.courierBalances) ? balances.courierBalances : [];
  const totals = balances?.totals || {};
  const topProd = Array.isArray(report?.topProducts) ? report.topProducts : [];
  const salesRows = Array.isArray(salesReport?.rows) ? salesReport.rows : [];
  const salesTotals = salesReport?.totals || {};

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Business Finance & Accounting</h1>
            <p className="mt-1 text-sm text-slate-500">Real financial ledger — all figures derived from source documents.</p>
          </div>
          <div className="flex gap-2 w-full sm:w-auto">
            {["weekly", "monthly", "yearly"].map((rng) => (
              <button
                key={rng}
                onClick={() => setRange(rng)}
                className={`rounded-xl px-3 py-1.5 text-sm font-medium transition ${range === rng ? "bg-emerald-600 text-white" : "bg-white border border-slate-300 text-slate-600 hover:border-emerald-300"}`}
              >
                {rng.charAt(0).toUpperCase() + rng.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-6 flex gap-4">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-slate-500 mb-1">From</label>
            <input
              type="date"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div className="flex-1">
            <label className="block text-xs font-semibold text-slate-500 mb-1">To</label>
            <input
              type="date"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          <button
            onClick={loadAll}
            className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 flex items-center gap-2"
          >
            <RefreshCw className="h-4 w-4" /> Apply
          </button>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
        {s.costWarning && <div role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{s.costWarning}</div>}

        {canReviewExpenses && (
          <section className="mb-6 overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-sm">
            <div className="border-b border-amber-100 bg-amber-50 px-5 py-4">
              <h2 className="text-lg font-bold text-slate-900">Pending Expense Approvals</h2>
              <p className="mt-1 text-sm text-slate-600">Review expenses submitted by employees in your company.</p>
            </div>
            {expenseActionError && <p role="alert" className="m-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{expenseActionError}</p>}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-5 py-3 font-semibold text-slate-500">Date</th>
                    <th className="px-5 py-3 font-semibold text-slate-500">Category</th>
                    <th className="px-5 py-3 text-right font-semibold text-slate-500">Amount</th>
                    <th className="px-5 py-3 font-semibold text-slate-500">Requested By</th>
                    <th className="px-5 py-3 text-right font-semibold text-slate-500">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingExpenses.length === 0 ? (
                    <tr><td colSpan={5} className="px-5 py-8 text-center text-slate-500">No pending expenses to approve.</td></tr>
                  ) : pendingExpenses.map((expense) => {
                    const requester = expense.authorizedBy;
                    const busy = expenseAction.startsWith(`${expense._id}:`);
                    return (
                      <tr key={expense._id}>
                        <td className="px-5 py-3 text-slate-600">{expense.date ? new Date(expense.date).toLocaleDateString() : "—"}</td>
                        <td className="px-5 py-3 font-medium text-slate-900">{expense.category || "—"}</td>
                        <td className="px-5 py-3 text-right font-semibold text-slate-900">৳ {moneyFmt(expense.amount)}</td>
                        <td className="px-5 py-3 text-slate-600">{requester?.name || expense.authorizedByName || "—"}</td>
                        <td className="px-5 py-3">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              disabled={busy || Boolean(expenseAction)}
                              onClick={() => handleExpenseDecision(expense._id, "approve")}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              {expenseAction === `${expense._id}:approve` ? "Approving…" : "Approve"}
                            </button>
                            <button
                              type="button"
                              disabled={busy || Boolean(expenseAction)}
                              onClick={() => handleExpenseDecision(expense._id, "reject")}
                              className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                            >
                              {expenseAction === `${expense._id}:reject` ? "Rejecting…" : "Reject"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Summary Cards */}
        <div className="grid gap-5 mb-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Gross Sales</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">৳ {moneyFmt(s.grossSales || 0)}</p>
            <p className="mt-1 text-xs text-slate-500">{s.orderCount || 0} orders</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Net Sales</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">৳ {moneyFmt(s.netSales || 0)}</p>
            <p className="mt-1 text-xs text-slate-500">Gross − Discounts − Refunds</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Gross Profit</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{s.grossProfit == null ? "Cost missing" : `৳ ${moneyFmt(s.grossProfit)}`}</p>
            <p className="mt-1 text-xs text-slate-500">Net Sales − COGS</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Net Profit</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{s.netProfit == null ? "Cost missing" : `৳ ${moneyFmt(s.netProfit)}`}</p>
            <p className="mt-1 text-xs text-slate-500">Gross Profit − OpEx</p>
          </div>
        </div>

        {/* P&L Detail */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm mb-6 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
            <h2 className="text-lg font-bold text-slate-900">Profit & Loss Statement</h2>
          </div>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Line Item</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Amount (৳)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="group hover:bg-slate-50">
                <td className="px-5 py-3 text-slate-700">Gross Sales</td>
                <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {moneyFmt(s.grossSales)}</td>
              </tr>
              <tr className="group hover:bg-slate-50">
                <td className="px-5 py-3 text-slate-700">Less: Discounts</td>
                <td className="px-5 py-3 text-right text-slate-600">(৳ {moneyFmt(s.discounts)})</td>
              </tr>
              <tr className="group hover:bg-slate-50">
                <td className="px-5 py-3 text-slate-700">Less: Refunds</td>
                <td className="px-5 py-3 text-right text-slate-600">(৳ {moneyFmt(s.refunds)})</td>
              </tr>
              <tr className="group hover:bg-slate-50 font-bold bg-slate-50">
                <td className="px-5 py-3 text-slate-900">Net Sales</td>
                <td className="px-5 py-3 text-right font-bold text-slate-900">৳ {moneyFmt(s.netSales)}</td>
              </tr>
              <tr className="group hover:bg-slate-50">
                <td className="px-5 py-3 text-slate-700">Less: Cost of Goods Sold (COGS)</td>
                <td className="px-5 py-3 text-right text-slate-600">
                  {s.costMissingCount > 0 ? "Cost missing" : `(৳ ${moneyFmt(s.cogs)})`}
                </td>
              </tr>
              <tr className="group hover:bg-slate-50 font-bold bg-slate-50">
                <td className="px-5 py-3 text-slate-900">Gross Profit</td>
                <td className="px-5 py-3 text-right font-bold text-slate-900">{s.grossProfit == null ? "Cost missing" : `৳ ${moneyFmt(s.grossProfit)}`}</td>
              </tr>
              <tr className="group hover:bg-slate-50">
                <td className="px-5 py-3 text-slate-700">Less: Operating Expenses</td>
                <td className="px-5 py-3 text-right text-slate-600">(৳ {moneyFmt(s.operatingExpenses)})</td>
              </tr>
              <tr className="group hover:bg-slate-50 font-bold">
                <td className="px-5 py-3 text-slate-900">Net Profit</td>
                <td className="px-5 py-3 text-right font-bold text-slate-900">{s.netProfit == null ? "Cost missing" : `৳ ${moneyFmt(s.netProfit)}`}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Time Series */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm mb-6 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
            <h2 className="text-lg font-bold text-slate-900">Sales Trend ({range.charAt(0).toUpperCase() + range.slice(1)})</h2>
          </div>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Period</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Gross</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Net</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">COGS</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Orders</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ts.length === 0 ? (
                <tr><td colSpan={5} className="px-5 py-10 text-center text-slate-500">No sales data for this period.</td></tr>
              ) : (
                ts.map((row) => (
                  <tr key={row._id} className="group hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-slate-900">{row._id}</td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {moneyFmt(row.gross || 0)}</td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {moneyFmt(row.net || 0)}</td>
                    <td className="px-5 py-3 text-right text-slate-600">
                      {row.costMissingCount > 0 ? "Cost missing" : `৳ ${moneyFmt(row.cogs || 0)}`}
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">{row.orders || 0}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Payment Method Breakdown */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm mb-6 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
            <h2 className="text-lg font-bold text-slate-900">Payment Method Breakdown</h2>
          </div>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Method</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Collected (৳)</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Transactions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pm.length === 0 ? (
                <tr><td colSpan={3} className="px-5 py-10 text-center text-slate-500">No payment data.</td></tr>
              ) : (
                pm.map((m) => (
                  <tr key={m._id} className="group hover:bg-slate-50">
                    <td className="px-5 py-3 text-slate-700 capitalize">{PAYMENT_LABELS[m._id] || m._id}</td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {moneyFmt(m.total || 0)}</td>
                    <td className="px-5 py-3 text-right text-slate-600">{m.count || 0}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Outstanding Balances */}
        <div className="grid gap-6 mb-6">
          {/* Supplier Balances */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Supplier Outstanding Balances</h2>
              <span className="text-xs font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded">৳ {moneyFmt(totals.supplierOutstanding || 0)}</span>
            </div>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="px-5 py-3 text-slate-500 font-semibold">Supplier</th>
                  <th className="px-5 py-3 text-slate-500 font-semibold text-right">Purchased</th>
                  <th className="px-5 py-3 text-slate-500 font-semibold text-right">Paid</th>
                  <th className="px-5 py-3 text-slate-500 font-semibold text-right">Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sup.length === 0 ? (
                  <tr><td colSpan={4} className="px-5 py-10 text-center text-slate-500">No outstanding supplier balances.</td></tr>
                ) : (
                  sup.map((b) => (
                    <tr key={b._id} className="group hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{b.name}</td>
                      <td className="px-5 py-3 text-right text-slate-600">৳ {moneyFmt(b.totalPurchased || 0)}</td>
                      <td className="px-5 py-3 text-right text-slate-600">৳ {moneyFmt(b.totalPaid || 0)}</td>
                      <td className="px-5 py-3 text-right font-medium text-rose-600">৳ {moneyFmt(b.outstanding || 0)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Customer & Courier Balances */}
          <div className="grid gap-6 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">Customer Outstanding (COD)</h2>
                <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded">৳ {moneyFmt(totals.customerOutstanding || 0)}</span>
              </div>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="px-5 py-3 text-slate-500 font-semibold">Customer</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold text-right">Outstanding</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold text-right">Orders</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cust.length === 0 ? (
                    <tr><td colSpan={3} className="px-5 py-10 text-center text-slate-500">No outstanding customer balances.</td></tr>
                  ) : (
                    cust.map((b) => (
                      <tr key={b.customerId} className="group hover:bg-slate-50">
                        <td className="px-5 py-3 font-medium text-slate-900">{b.customerName || "—"}</td>
                        <td className="px-5 py-3 text-right font-medium text-amber-600">৳ {moneyFmt(b.totalOutstanding || 0)}</td>
                        <td className="px-5 py-3 text-right text-slate-600">{b.orderCount || 0}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">Courier COD Outstanding</h2>
                <span className="text-xs font-bold text-orange-600 bg-orange-50 px-2 py-0.5 rounded">৳ {moneyFmt(totals.courierOutstanding || 0)}</span>
              </div>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="px-5 py-3 text-slate-500 font-semibold">Courier</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold text-right">Expected</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold text-right">Collected</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cour.length === 0 ? (
                    <tr><td colSpan={4} className="px-5 py-10 text-center text-slate-500">No outstanding courier balances.</td></tr>
                  ) : (
                    cour.map((b) => (
                      <tr key={b.courierId} className="group hover:bg-slate-50">
                        <td className="px-5 py-3 font-medium text-slate-900">{b.courierName || "—"}</td>
                        <td className="px-5 py-3 text-right text-slate-600">৳ {moneyFmt(b.totalExpected || 0)}</td>
                        <td className="px-5 py-3 text-right text-slate-600">৳ {moneyFmt(b.totalCollected || 0)}</td>
                        <td className="px-5 py-3 text-right font-medium text-orange-600">৳ {moneyFmt(b.outstanding || 0)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Warehouse Performance */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm mb-6 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
            <h2 className="text-lg font-bold text-slate-900">Warehouse Performance</h2>
            <p className="mt-1 text-xs text-slate-500">Revenue follows P&amp;L Net Sales: order subtotal less discounts and refunds; shipping charges are excluded.</p>
          </div>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Warehouse</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Revenue</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Orders</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">COGS</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Gross Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {warehousePerf.length === 0 ? (
                <tr><td colSpan={5} className="px-5 py-10 text-center text-slate-500">No warehouse data.</td></tr>
              ) : (
                warehousePerf.map((w) => (
                  <tr key={w.warehouseId} className="group hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-slate-900">{w.warehouseName || "—"}</td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {moneyFmt(w.revenue || 0)}</td>
                    <td className="px-5 py-3 text-right text-slate-600">{w.orders || 0}</td>
                    <td className="px-5 py-3 text-right text-slate-600">{w.costMissingCount > 0 ? "Cost missing" : `৳ ${moneyFmt(w.cogs || 0)}`}</td>
                    <td className="px-5 py-3 text-right font-medium text-emerald-600">{w.grossProfit == null ? "Cost missing" : `৳ ${moneyFmt(w.grossProfit)}`}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Top Products */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
            <h2 className="text-lg font-bold text-slate-900">Top Products by Revenue</h2>
            <p className="mt-1 text-xs text-slate-500">Revenue uses the same net-sales allocation as the P&amp;L, including discounts and refunds.</p>
          </div>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Product</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Qty Sold</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Revenue</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Gross Profit</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {topProd.length === 0 ? (
                <tr><td colSpan={5} className="px-5 py-10 text-center text-slate-500">No product data.</td></tr>
              ) : (
                topProd.map((p) => (
                  <tr key={p._id} className="group hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-slate-900">{p.name || "—"}</td>
                    <td className="px-5 py-3 text-right text-slate-600">{p.qtySold || 0}</td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {moneyFmt(p.revenue || 0)}</td>
                    <td className="px-5 py-3 text-right font-medium text-emerald-600">{p.grossProfit == null ? "Cost missing" : `৳ ${moneyFmt(p.grossProfit)}`}</td>
                    <td className="px-5 py-3 text-right text-slate-600">{p.margin == null ? "Cost missing" : pctFmt(p.margin)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
