import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { RefreshCw, Save, Building } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";

const TEAM_SLA_SETTINGS = [
  ["orderProcessingHours", "team.sla.order-processing-hours", "Order processing (hours)", 24],
  ["pickNotStartedHours", "team.sla.pick-not-started-hours", "Pick not started (hours)", 4],
  ["packedNotDispatchedHours", "team.sla.packed-not-dispatched-hours", "Packed, not dispatched (hours)", 24],
  ["purchaseRequestPendingHours", "team.sla.purchase-request-pending-hours", "Purchase request pending approval (hours)", 48],
  ["ticketOpenHours", "team.sla.ticket-open-hours", "Ticket open (hours)", 24],
  ["returnInspectionHours", "team.sla.return-inspection-hours", "Return awaiting inspection (hours)", 48],
  ["grnPendingHours", "team.sla.grn-pending-hours", "GRN pending (hours)", 24],
];

export default function AdminSettings() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    companyId: "",
    companyName: "",
    currency: "BDT",
    expenseL1Max: "25000",
    purchaseL1Max: "100000",
    refundL1Max: "50000",
    ...Object.fromEntries(TEAM_SLA_SETTINGS.map(([field, , , fallback]) => [field, String(fallback)])),
  });

  useEffect(() => {
    const role = String(userInfo?.role || "").toLowerCase().replace(/_/g, "-");
    if (!userInfo || role === "user" || role === "customer") {
      navigate(role === "user" || role === "customer" ? "/" : "/login");
      return;
    }
    const loadSettings = async () => {
      try {
        const defaultsRes = await API.get("/settings/defaults");
        const defaultsData = defaultsRes.data?.data ?? defaultsRes.data;
        const defaults = Array.isArray(defaultsData) ? defaultsData : [];
        let companyRef = userInfo.company;
        let companyId = typeof companyRef === "object" ? companyRef?._id || companyRef?.id : companyRef;
        let companyName = typeof companyRef === "object" ? companyRef?.name || "" : "";

        if (!companyId && ["admin", "super-admin"].includes(role)) {
          const companiesRes = await API.get("/companies?limit=100");
          const companiesData = companiesRes.data?.data;
          const companies = Array.isArray(companiesData?.items) ? companiesData.items : Array.isArray(companiesData) ? companiesData : [];
          companyRef = companies[0];
          companyId = companyRef?._id;
          companyName = companyRef?.name || "";
        }
        if (!companyId) {
          const workspaceRes = await API.get("/me/workspace");
          const workspace = workspaceRes.data?.data ?? workspaceRes.data;
          companyRef = workspace?.employee?.company;
          companyId = typeof companyRef === "object" ? companyRef?._id || companyRef?.id : companyRef;
          companyName = typeof companyRef === "object" ? companyRef?.name || "" : "";
        }
        if (!companyId) {
          setError("No company is assigned to your account. Ask an administrator to configure company access.");
          return;
        }

        const settingsRes = await API.get(`/settings?company=${companyId}&limit=100`);
        const settingsData = settingsRes.data?.data;
        const settings = Array.isArray(settingsData?.items) ? settingsData.items : Array.isArray(settingsData) ? settingsData : [];
        const getValue = (key, fallbackKey, fallback) => {
          const setting = settings.find((item) => item.key === key);
          const defaultValue = defaults.find((item) => item?.key === fallbackKey)?.defaultValue;
          return String(setting?.value ?? defaultValue ?? fallback);
        };
        const companyNameSetting = settings.find((item) => item.key === "company_name");
        const currencySetting = settings.find((item) => item.key === "currency");
        setForm({
          companyId,
          companyName: companyNameSetting?.value || companyName,
          currency: currencySetting?.value || defaults.find((item) => item?.key === "currency")?.defaultValue || "BDT",
          expenseL1Max: getValue("approval.expense.L1_MAX", "approval.expense.L1_MAX", 25000),
          purchaseL1Max: getValue("approval.purchase.L1_MAX", "approval.purchase.L1_MAX", 100000),
          refundL1Max: getValue("approval.refund.L1_MAX", "approval.refund.L1_MAX", 50000),
          ...Object.fromEntries(TEAM_SLA_SETTINGS.map(([field, key, , fallback]) => [
            field,
            getValue(key, key, fallback),
          ])),
        });
      } catch (requestError) {
        setError(requestError.response?.data?.message || requestError.message || "Unable to load settings.");
      } finally {
        setLoading(false);
      }
    };
    loadSettings();
  }, [userInfo, navigate]);

  const handleChange = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));

  const saveSettings = async (e) => {
    e.preventDefault();
    if (!form.companyId) {
      setError("Create a company before saving system settings.");
      return;
    }
    const limits = [
      ["approval.expense.L1_MAX", form.expenseL1Max, "Expense L1 approval limit"],
      ["approval.purchase.L1_MAX", form.purchaseL1Max, "Purchase L1 approval limit"],
      ["approval.refund.L1_MAX", form.refundL1Max, "Refund L1 approval limit"],
    ];
    const teamSlaLimits = TEAM_SLA_SETTINGS.map(([field, key, label]) => [key, form[field], label]);
    if (limits.some(([, value]) => !Number.isFinite(Number(value)) || Number(value) < 0)
      || teamSlaLimits.some(([, value]) => !Number.isFinite(Number(value)) || Number(value) <= 0)) {
      setSaveError("Approval limits must be non-negative and SLA thresholds must be greater than zero.");
      return;
    }
    setSaving(true);
    setSaveError("");
    setSaveSuccess("");
    try {
      const settingsRes = await API.get(`/settings?company=${form.companyId}&limit=100`);
      const settingsData = settingsRes.data?.data;
      const settings = Array.isArray(settingsData?.items) ? settingsData.items : Array.isArray(settingsData) ? settingsData : [];
      const role = String(userInfo?.role || "").toLowerCase().replace(/_/g, "-");
      const canManageCompany = ["admin", "super-admin"].includes(role);
      if (canManageCompany) {
        await API.put(`/companies/${form.companyId}`, { name: form.companyName });
      }
      const settingsToSave = [...limits, ...teamSlaLimits].map(([key, value, description]) => ({
        key,
        value: Number(value),
        type: "number",
        category: key.startsWith("team.sla.") ? "team-sla" : "approval",
        description,
        isEditable: true,
        isActive: true,
      }));
      if (canManageCompany) {
        settingsToSave.push(
          { key: "company_name", value: form.companyName },
          { key: "currency", value: form.currency },
        );
      }
      for (const setting of settingsToSave) {
        const existing = settings.find((item) => item.key === setting.key);
        if (existing) await API.put(`/settings/${existing._id}`, setting);
        else await API.post("/settings", {
          company: form.companyId,
          ...setting,
          category: setting.category || "general",
          type: setting.type || "string",
        });
      }
      setSaveSuccess("Settings saved successfully.");
    } catch (err) {
      setSaveError(err.response?.data?.message || err.message || "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-slate-600">Loading settings...</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <Building className="mx-auto mb-3 h-8 w-8 text-rose-400" />
        <p className="text-sm text-slate-500">{error}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900 mb-1">System Settings</h1>
          <p className="text-sm text-slate-500">Configure company and system-wide settings.</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 sm:p-8">
          <form onSubmit={saveSettings} className="space-y-5">
            {saveError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{saveError}</p>}
            {saveSuccess && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{saveSuccess}</p>}
            {["admin", "super-admin"].includes(String(userInfo?.role || "").toLowerCase().replace(/_/g, "-")) && (
              <>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Company Name <span className="text-rose-500">*</span></label>
              <input
                type="text"
                value={form.companyName}
                onChange={handleChange("companyName")}
                className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                placeholder="e.g. DineFlow Restaurant"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Currency <span className="text-rose-500">*</span></label>
              <select
                value={form.currency}
                onChange={handleChange("currency")}
                className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
              >
                <option value="BDT">BDT (Bangladeshi Taka)</option>
                <option value="USD">USD (US Dollar)</option>
                <option value="EUR">EUR (Euro)</option>
                <option value="GBP">GBP (British Pound)</option>
              </select>
            </div>
              </>
            )}
            <section className="space-y-4 border-t border-slate-200 pt-5">
              <div>
                <h2 className="text-base font-bold text-slate-900">Approval Limits</h2>
                <p className="mt-1 text-sm text-slate-500">Set the maximum amount that first-level approvers may approve. Expenses above their limit require a Business Owner.</p>
              </div>
              {[
                ["expenseL1Max", "approval.expense.L1_MAX", "Expense L1 Limit (BDT)"],
                ["purchaseL1Max", "approval.purchase.L1_MAX", "Purchase L1 Limit (BDT)"],
                ["refundL1Max", "approval.refund.L1_MAX", "Refund L1 Limit (BDT)"],
              ].map(([field, key, label]) => (
                <label key={key} className="block text-xs font-semibold text-slate-600">
                  {label}
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={form[field]}
                    onChange={handleChange(field)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                  />
                </label>
              ))}
            </section>
            <section className="space-y-4 border-t border-slate-200 pt-5">
              <div>
                <h2 className="text-base font-bold text-slate-900">Team &amp; Work Monitor SLAs</h2>
                <p className="mt-1 text-sm text-slate-500">A work item is marked stuck when it has spent longer than this threshold in its current state. Only Owners and Super Admins can edit these values.</p>
              </div>
              {TEAM_SLA_SETTINGS.map(([field, key, label]) => (
                <label key={key} className="block text-xs font-semibold text-slate-600">
                  {label}
                  <input
                    type="number"
                    min="0.1"
                    step="0.1"
                    required
                    value={form[field]}
                    onChange={handleChange(field)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                  />
                </label>
              ))}
            </section>
            <div className="pt-4 flex justify-end gap-2">
              <button type="button" onClick={() => { setSaveError(""); setSaveSuccess(""); }} className="px-4 py-2.5 rounded-lg text-sm text-slate-600 hover:bg-slate-100">Clear message</button>
              <button type="submit" disabled={saving} className="px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 flex items-center gap-2">
                <Save className="w-4 h-4" /> {saving ? "Saving…" : "Save Settings"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
