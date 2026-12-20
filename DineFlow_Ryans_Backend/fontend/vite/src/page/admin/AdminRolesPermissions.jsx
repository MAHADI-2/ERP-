import { useEffect, useState } from "react";
import { RefreshCw, Shield, KeyRound } from "lucide-react";
import API from "../../services/api";

export default function AdminRolesPermissions() {
  const [tab, setTab] = useState("roles");
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      API.get("/granular-roles"),
      API.get("/permissions"),
    ]).then(([roleRes, permissionRes]) => {
      if (!active) return;
      const rolePayload = roleRes.data?.data ?? roleRes.data;
      const permissionPayload = permissionRes.data?.data ?? permissionRes.data;
      setRoles(Array.isArray(rolePayload) ? rolePayload : []);
      setPermissions(Array.isArray(permissionPayload) ? permissionPayload : []);
    }).catch((err) => {
      if (active) setError(err.response?.data?.message || err.message || "Unable to load roles and permissions");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-slate-600">Loading roles and permissions...</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Roles & Permissions</h1>
        <p className="mt-1 text-sm text-slate-500">View system roles and available permission codes.</p>
      </div>

      {error && <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      <div className="mb-4 flex gap-2">
        <button onClick={() => setTab("roles")} className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === "roles" ? "bg-emerald-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>
          <Shield className="mr-2 inline h-4 w-4" />Roles ({roles.length})
        </button>
        <button onClick={() => setTab("permissions")} className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === "permissions" ? "bg-emerald-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>
          <KeyRound className="mr-2 inline h-4 w-4" />Permissions ({permissions.length})
        </button>
      </div>

      {tab === "roles" ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {roles.map((role) => (
            <div key={role._id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-bold text-slate-900">{role.name}</h2>
                <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">{role.code}</span>
              </div>
              <p className="mb-3 text-xs text-slate-500">{role.description || "System role"}</p>
              <div className="flex flex-wrap gap-1">
                {(role.permissions || []).slice(0, 12).map((permission) => (
                  <span key={permission._id || permission} className="rounded bg-emerald-50 px-2 py-1 text-[11px] text-emerald-700">
                    {permission.name || permission}
                  </span>
                ))}
                {(role.permissions || []).length > 12 && <span className="text-xs text-slate-500">+{role.permissions.length - 12} more</span>}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <th className="px-4 py-3 text-xs font-semibold uppercase text-slate-500">Permission</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase text-slate-500">Display Name</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase text-slate-500">Category</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {permissions.map((permission) => (
                <tr key={permission._id}>
                  <td className="px-4 py-3 font-mono text-xs text-slate-700">{permission.name}</td>
                  <td className="px-4 py-3 text-slate-700">{permission.displayName}</td>
                  <td className="px-4 py-3 text-slate-500">{permission.category}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
