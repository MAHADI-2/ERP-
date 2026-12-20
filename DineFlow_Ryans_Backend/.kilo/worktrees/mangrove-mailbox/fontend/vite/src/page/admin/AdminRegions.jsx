import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Building2, Home, RefreshCw, Shield, Store } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";

const regionIcon = {
  division: Shield,
  district: Home,
  upazila: Building2,
  warehouse: Store,
};

const regionLabel = {
  division: "Division",
  district: "District",
  upazila: "Upazila",
  warehouse: "Warehouse",
};

export default function AdminRegions() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [type, setType] = useState("division");
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const regionTypes = [
    { key: "division", label: "Divisions", icon: Shield },
    { key: "district", label: "Districts", icon: Home },
    { key: "upazila", label: "Upazilas", icon: Building2 },
    { key: "warehouse", label: "Warehouses", icon: Store },
  ];

  const load = async (t) => {
    setLoading(true);
    setError("");
    try {
      let url = `/regions/${t}s`;
      if (t === "warehouse") url = "/regions/warehouses";
      const { data: response } = await API.get(url);
      const payload = response?.data ?? response;
      setData(
        Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.items)
            ? payload.items
            : Array.isArray(payload?.data)
              ? payload.data
              : []
      );
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load regions");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const role = String(userInfo?.role || "").toLowerCase();
    if (!userInfo || role === "user" || role === "customer") {
      navigate(role === "user" || role === "customer" ? "/" : "/login");
      return;
    }
    load(type);
  }, [userInfo, navigate, type]);

  const goDetail = (t, id) => navigate(`/staff/regions/${t}/${id}`);

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading regions...</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/staff/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Regional Management</h1>
            <p className="mt-1 text-sm text-slate-500">Manage Bangladesh divisions, districts, upazilas and warehouses.</p>
          </div>
          <div className="flex gap-2 w-full sm:w-auto">
            {regionTypes.map((rt) => (
              <button
                key={rt.key}
                onClick={() => { setType(rt.key); load(rt.key); }}
                className={`rounded-xl px-4 py-2 text-sm font-medium transition ${type === rt.key ? "bg-emerald-600 text-white" : "bg-white border border-slate-300 text-slate-600 hover:border-emerald-300"}`}
              >
                <rt.icon className="h-4 w-4 mr-1" /> {rt.label}
              </button>
            ))}
            <Link
              to={type === "warehouse"
                ? "/staff/warehouses"
                : `/staff/regions/${type === "division" ? "divisions" : type === "district" ? "districts" : "upazilas"}`}
              className="rounded-xl px-4 py-2 text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700"
            >
              Add {regionLabel[type]}
            </Link>
          </div>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
            <h2 className="text-lg font-bold text-slate-900">{regionLabel[type]} Management</h2>
          </div>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100">
                <th className="px-5 py-3 text-slate-500 font-semibold">Name</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Code</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.length === 0 ? (
                <tr><td colSpan={3} className="px-5 py-10 text-center text-slate-500">No {regionLabel[type].toLowerCase()}s found.</td></tr>
              ) : (
                data.map((item) => {
                  const parent = item.district ? (item.district.name || "") : (item.division ? (item.division.name || "") : "");
                  return (
                    <tr key={item._id} className="group hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        {parent && <div className="text-xs text-slate-500">{parent}</div>}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-600">{item.code || "—"}</td>
                      <td className="px-5 py-3 text-right">
                        <button onClick={() => goDetail(type, item._id)} className="text-xs text-emerald-600 hover:underline font-medium">Open Dashboard</button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
