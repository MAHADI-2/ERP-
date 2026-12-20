import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { LockKeyhole, UserRound } from "lucide-react";
import API from "../services/api";

export default function AcceptInvite() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get("token") || "";
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const accept = async (event) => {
    event.preventDefault();
    setError("");
    if (!token) {
      setError("Invitation link is missing or invalid.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    setSaving(true);
    try {
      await API.post("/employees/invite/accept", { token, name: name.trim(), password });
      navigate("/login");
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to accept invitation.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">Accept employee invite</h1>
        <p className="mt-2 text-sm text-slate-500">Set your name and password to activate your employee account.</p>
        <form onSubmit={accept} className="mt-6 space-y-4">
          {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Full Name</label>
            <div className="relative">
              <UserRound className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input required value={name} onChange={(event) => setName(event.target.value)} className="h-10 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Password</label>
            <div className="relative">
              <LockKeyhole className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input required type="password" minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} className="h-10 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm" />
            </div>
          </div>
          <button type="submit" disabled={saving} className="h-11 w-full rounded-lg bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
            {saving ? "Activating..." : "Accept invitation"}
          </button>
        </form>
      </div>
    </div>
  );
}
