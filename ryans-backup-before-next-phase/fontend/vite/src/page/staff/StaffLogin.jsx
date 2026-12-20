import { useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Mail, Lock, AlertCircle, ArrowRight, Building } from "lucide-react";
import { useAuth } from "../../context/AuthContext";

const StaffLogin = () => {
  const navigate = useNavigate();
  const { login, logout } = useAuth();
  const [contact, setContact] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = useCallback(async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await login({ email: contact, phone: contact }, password);
      const user = res?.data?.user || res?.user || {};
      if (!user || user.role === "user") {
        logout();
        throw new Error("Staff accounts only. Customer accounts cannot access the staff portal.");
      }
      const role = String(user.role || "").trim().toLowerCase().replace(/[_\s]+/g, "-");
      navigate(["admin", "super-admin"].includes(role) ? "/admin" : "/staff/dashboard", { replace: true });
    } catch (err) {
      logout();
      setError(err.message || "Login failed. Check your email/phone and password.");
    } finally {
      setLoading(false);
    }
  }, [contact, password, login, logout, navigate]);

  return (
    <div className="flex items-center justify-center min-h-screen bg-[#0b132b] px-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-slate-200 p-8 sm:p-12">
        <div className="flex items-center gap-2 mb-6">
          <Building className="w-7 h-7 text-emerald-600" />
          <span className="text-xl font-bold tracking-tight text-slate-900">RYANS<span className="text-emerald-600">ERP</span></span>
        </div>
        <h2 className="text-2xl font-bold text-slate-900 mb-2">Staff Sign In</h2>
        <p className="text-slate-600 mb-6">Employee access to the internal ERP portal. Customers cannot sign in here.</p>

        {error && (
          <div className="mb-6 rounded-lg bg-rose-50 border border-rose-200 p-4 text-sm text-rose-800">
            <AlertCircle className="w-4 h-4 mr-2" /> {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Email or mobile number</label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
              <input
                type="text"
                autoComplete="email"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                className="w-full pl-9 pr-4 h-10 border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
                placeholder="name@example.com or +8801XXXXXXXXX"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
            <div className="relative">
              <Lock className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-9 pr-4 h-10 border border-slate-300 rounded-lg text-slate-900 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full h-10 bg-[#0b132b] text-white rounded-lg font-medium disabled:opacity-60 hover:bg-[#111827] transition"
          >
            {loading ? <span className="flex items-center justify-center gap-2"><ArrowRight className="w-4 h-4 animate-spin" /> Signing in...</span> : "Sign in to portal"}
          </button>
        </form>

        <p className="mt-8 text-center text-sm text-slate-500">
          Not an employee? <Link to="/login" className="text-emerald-600 hover:underline font-medium">Shopper login</Link>
        </p>
      </div>
    </div>
  );
};

export default StaffLogin;
