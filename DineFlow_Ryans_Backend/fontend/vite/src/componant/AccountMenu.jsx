import { Link } from "react-router-dom";
import { LayoutDashboard, LogOut, ShoppingBag, User } from "lucide-react";

const AccountMenu = ({ userInfo, onClose, onLogout }) => (
  <div className="absolute right-0 mt-2 w-48 bg-white border border-slate-200 rounded-xl shadow-lg py-2 text-slate-900 z-50">
    <Link
      to="/profile"
      onClick={onClose}
      className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
    >
      <User className="w-4 h-4 text-emerald-600" />
      My Profile
    </Link>
    <Link
      to="/orders"
      onClick={onClose}
      className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
    >
      <ShoppingBag className="w-4 h-4 text-emerald-600" />
      My Orders
    </Link>
    {userInfo?.role && userInfo.role !== "customer" && userInfo.role !== "user" && (
      <Link
        to="/staff/dashboard"
        onClick={onClose}
        className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
      >
        <LayoutDashboard className="w-4 h-4 text-emerald-600" />
        Staff Portal
      </Link>
    )}
    <Link
      to="/settings"
      onClick={onClose}
      className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
    >
      <span className="w-4 h-4 text-emerald-600">⚙</span>
      Settings
    </Link>
    <div className="h-px bg-slate-100 my-1"></div>
    <button
      type="button"
      onClick={onLogout}
      className="flex w-full items-center gap-2 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
    >
      <LogOut className="w-4 h-4 text-red-600" />
      Logout
    </button>
  </div>
);

export default AccountMenu;
