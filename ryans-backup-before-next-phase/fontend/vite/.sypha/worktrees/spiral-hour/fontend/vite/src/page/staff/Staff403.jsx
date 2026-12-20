import { ShieldAlert } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";

const Staff403 = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const from = location.state?.from?.pathname || "/staff/dashboard";

  const handleBackToDashboard = () => navigate(from, { replace: true });

  return (
    <div className="flex items-center justify-center min-h-screen bg-[#0b132b] px-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-slate-200 p-8 sm:p-12 text-center">
        <ShieldAlert className="mx-auto h-12 w-12 text-rose-500 mb-4" />
        <h2 className="text-xl font-bold text-slate-900 mb-2">Forbidden (403)</h2>
        <p className="text-slate-600 mb-6">
          You don&rsquo;t have permission to open <code className="font-mono text-sm">{from}</code>.
          Your role does not grant access to this page, or it is outside your branch/warehouse scope.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button onClick={handleBackToDashboard} className="px-4 py-2 bg-[#0b132b] text-white rounded-xl text-sm font-medium hover:bg-[#111827]">
            Back to dashboard
          </button>
          <button onClick={() => { logout(); navigate("/staff/login", { replace: true }); }} className="px-4 py-2 border border-slate-300 rounded-xl text-sm text-slate-700 hover:bg-slate-50">
            Sign in as another employee
          </button>
        </div>
      </div>
    </div>
  );
};

export default Staff403;
