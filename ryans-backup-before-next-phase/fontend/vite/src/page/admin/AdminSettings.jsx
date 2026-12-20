import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { RefreshCw, Save, Building } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";

export default function AdminSettings() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    companyId: "",
    companyName: "",
    currency: "BDT",
  });

  useEffect(() => {
    const role = String(userInfo?.role || "").toLowerCase();
    if (!userInfo || role === "user" || role === "customer") {
      navigate(role === "user" || role === "customer" ? "/" : "/login");
      return;
    }
    Promise.all([
      API.get("/companies?limit=100"),
      API.get("/settings/defaults"),
    ])
      .then(async ([companiesRes, defaultsRes]) => {
        const companiesData = companiesRes.data?.data;
        const companies = Array.isArray(companiesData)
          ? companiesData
          : Array.isArray(companiesData?.items)
            ? companiesData.items
            : Array.isArray(companiesRes.data)
              ? companiesRes.data
              : [];
        const defaults = defaultsRes.data?.data ?? defaultsRes.data ?? [];
        const currencyDefault = defaults.find((item) => item?.key === "currency");
        const company = companies[0];
        if (!company) {
          setError("Create a company before configuring system settings.");
          return;
        }
        setForm((current) => ({
          ...current,
          companyId: company._id,
          companyName: company.name || "",
          currency: currencyDefault?.value || "BDT",
        }));
        const settingsRes = await API.get(`/settings?company=${company._id}&limit=100`);
        const settingsData = settingsRes.data?.data;
        const settings = Array.isArray(settingsData?.items) ? settingsData.items : Array.isArray(settingsData) ? settingsData : [];
        const currency = settings.find((item) => item.key === "currency");
        if (currency) setForm((current) => ({ ...current, currency: currency.value || "BDT" }));
      })
      .catch((requestError) => {
        setError(requestError.response?.data?.message || requestError.message || "Unable to load settings.");
      })
      .finally(() => setLoading(false));
  }, [userInfo, navigate]);

  const handleChange = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));

  const saveSettings = async (e) => {
    e.preventDefault();
    if (!form.companyId) {
      setError("Create a company before saving system settings.");
      return;
    }
    setSaving(true);
    try {
      await API.put(`/companies/${form.companyId}`, { name: form.companyName });
      const settingsRes = await API.get(`/settings?company=${form.companyId}&limit=100`);
      const settingsData = settingsRes.data?.data;
      const settings = Array.isArray(settingsData?.items) ? settingsData.items : Array.isArray(settingsData) ? settingsData : [];
      for (const setting of [
        { key: "company_name", value: form.companyName },
        { key: "currency", value: form.currency },
      ]) {
        const existing = settings.find((item) => item.key === setting.key);
        if (existing) await API.put(`/settings/${existing._id}`, setting);
        else await API.post("/settings", { company: form.companyId, ...setting });
      }
      setError("");
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to save settings.");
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
            <div className="pt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setForm({ companyName: "", currency: "BDT" })} className="px-4 py-2.5 rounded-lg text-sm text-slate-600 hover:bg-slate-100">Reset</button>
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
