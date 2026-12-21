import { useState, useCallback } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  LockKeyhole,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  UserRound,
  User,
  Shield,
  Truck,
  Building,
  Boxes,
  Package,
  CreditCard,
  Users,
  Timer,
  FileText,
  Megaphone,
  CalendarClock,
  Lock,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import AuthLayout from "../componant/auth/AuthLayout";
import { getLoginContactError } from "../utils/authValidation";
import { staffLoginCredentials } from "../utils/staffLoginCredentials";

const inputClassName = "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10";
const iconInputClassName = `${inputClassName} pl-11`;
const countryCodes = [
  { label: "Bangladesh (+880)", value: "+880" },
  { label: "India (+91)", value: "+91" },
  { label: "United States (+1)", value: "+1" },
  { label: "United Arab Emirates (+971)", value: "+971" },
];

const STAFF_DEMO_ROLES = [
  { role: "admin", label: "Admin", icon: User },
  { role: "business-owner", label: "Business Owner", icon: Shield },
  { role: "branch-manager", label: "Branch Manager", icon: Building },
  { role: "operations-manager", label: "Operations Manager", icon: Truck },
  { role: "warehouse-manager", label: "Warehouse Manager", icon: Boxes },
  { role: "warehouse-operator", label: "Warehouse Operator", icon: Package },
  { role: "delivery-coordinator", label: "Delivery Coordinator", icon: Truck },
  { role: "accountant", label: "Accountant", icon: CreditCard },
  { role: "customer-support-agent", label: "Customer Support", icon: Users },
  { role: "procurement-manager", label: "Procurement Manager", icon: FileText },
  { role: "product-manager", label: "Product Manager", icon: Megaphone },
  { role: "marketing-manager", label: "Marketing Manager", icon: CalendarClock },
  { role: "sales-representative", label: "Sales Representative", icon: Users },
];

const demoMode = import.meta.env.VITE_DEMO_MODE === "true";
const demoPassword = import.meta.env.VITE_DEMO_PASSWORD || "";

const CustomerLogin = () => {
  const { login, registration, verifyOtp, verifyLoginOtp, sendLoginOtp, resendOtp } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const returnTo = searchParams.get("returnTo") || "/";
  const [channel, setChannel] = useState("mobile");
  const [mode, setMode] = useState("password");
  const [countryCode, setCountryCode] = useState("+880");
  const [contact, setContact] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [captcha, setCaptcha] = useState(() => String(Math.floor(1000 + Math.random() * 9000)));
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [otp, setOtp] = useState("");
  const [verification, setVerification] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const contactPayload = () => {
    if (channel === "email") return { email: contact.trim() };
    let digits = contact.replace(/\D/g, "");
    const dialDigits = countryCode.slice(1);
    if (digits.startsWith(dialDigits)) digits = digits.slice(dialDigits.length);
    if (digits.startsWith("0")) digits = digits.slice(1);
    return { phone: `${countryCode}${digits}` };
  };

  const resetLogin = () => {
    setContact("");
    setPassword("");
    setError("");
  };

  const resetRegistration = () => {
    setContact("");
    setName("");
    setPassword("");
    setCaptchaAnswer("");
    setCaptcha(String(Math.floor(1000 + Math.random() * 9000)));
    setError("");
  };

  const selectChannel = (nextChannel) => {
    setChannel(nextChannel);
    setContact("");
    setPassword("");
    setError("");
  };

  const startLoginOtp = async (event) => {
    event.preventDefault();
    setError("");
    const contactError = getLoginContactError(channel, contact, countryCode);
    if (contactError) {
      setError(contactError);
      return;
    }
    setLoading(true);
    const destination = contactPayload();
    try {
      await sendLoginOtp(destination);
      setVerification({ contact: destination, flow: "login", locationKey: location.key });
      setOtp("");
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to send OTP.");
    } finally {
      setLoading(false);
    }
  };

  const goToPostLoginRoute = (user) => {
    const role = String(user?.role || "").toLowerCase();
    const isCustomer = role === "customer" || role === "user";
    if (isCustomer) {
      navigate("/");
      return;
    }
    window.location.href = "/staff/dashboard";
  };

  const submitLogin = async (event) => {
    event.preventDefault();
    setError("");
    const contactError = getLoginContactError(channel, contact, countryCode);
    if (contactError) {
      setError(contactError);
      return;
    }
    setLoading(true);
    try {
      const response = await login({ ...contactPayload(), password });
      goToPostLoginRoute(response?.data?.user);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Login failed.");
    } finally {
      setLoading(false);
    }
  };

  const submitRegistration = async (event) => {
    event.preventDefault();
    setError("");
    if (captchaAnswer.trim() !== captcha) {
      setError("The captcha code does not match. Please try again.");
      return;
    }
    setLoading(true);
    const destination = contactPayload();
    try {
      await registration({ ...destination, name: name.trim(), password });
      setVerification({ contact: destination, flow: "register", locationKey: location.key });
      setOtp("");
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to create your account.");
    } finally {
      setLoading(false);
    }
  };

  const submitOtp = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    const verificationFlow = verification?.flow;
    const pendingContact = verification?.contact;
    try {
      if (verificationFlow === "register") await verifyOtp(pendingContact, otp);
      else {
        const response = await verifyLoginOtp(pendingContact, otp);
        goToPostLoginRoute(response?.data?.user);
        return;
      }
      navigate(returnTo);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "OTP verification failed.");
    } finally {
      setLoading(false);
    }
  };

  const requestAnotherOtp = async () => {
    setError("");
    setLoading(true);
    const verificationFlow = verification?.flow;
    const pendingContact = verification?.contact;
    try {
      if (verificationFlow === "register") await resendOtp(pendingContact);
      else await sendLoginOtp(pendingContact);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to resend OTP.");
    } finally {
      setLoading(false);
    }
  };

  const backFromOtp = () => {
    setOtp("");
    setError("");
    setVerification(null);
  };

  const isVerifying = verification?.locationKey === location.key;
  const verificationFlow = verification?.flow;
  const otpDestination = verification?.contact?.email || verification?.contact?.phone || "";
  const isRegistering = !isVerifying && location.pathname === "/register";

  const fillDemoCustomer = () => {
    setChannel("email");
    setMode("password");
    setContact("customer@demo.com");
    setPassword(demoPassword);
    setError("");
  };

  return (
    <>
      {isVerifying ? (
        <form onSubmit={submitOtp} className="space-y-5">
          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
          <div className="flex items-start gap-3 rounded-xl border border-emerald-100 bg-emerald-50 p-4">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <p className="text-sm leading-6 text-emerald-900">Your one-time code expires in 10 minutes. Never share it with anyone.</p>
          </div>
          <div>
            <label htmlFor="auth-otp" className="mb-2 block text-sm font-semibold text-slate-700">6-digit verification code</label>
            <input
              id="auth-otp"
              className={`${inputClassName} border-2 border-dashed bg-slate-50 py-4 text-center font-mono text-2xl font-bold tracking-[0.55em] focus:bg-white`}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              placeholder="••••••"
              value={otp}
              onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
              required
            />
          </div>
          <button type="submit" disabled={loading} className="min-h-12 w-full rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60">
            {loading ? "Verifying..." : verificationFlow === "register" ? "Verify & create account" : "Verify & sign in"}
          </button>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <button type="button" onClick={requestAnotherOtp} disabled={loading} className="font-semibold text-emerald-700 hover:text-emerald-800 disabled:opacity-50">
              Resend code
            </button>
            <button type="button" onClick={backFromOtp} className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900">
              <ArrowLeft className="h-4 w-4" /> Change details
            </button>
          </div>
        </form>
      ) : isRegistering ? (
        <form onSubmit={submitRegistration} className="space-y-4">
          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
          <div>
            <label htmlFor="register-name" className="mb-2 block text-sm font-semibold text-slate-700">Full name</label>
            <div className="relative">
              <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input id="register-name" className={iconInputClassName} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your full name" required />
            </div>
          </div>
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Choose registration method">
            <button type="button" role="tab" aria-selected={channel === "mobile"} onClick={() => selectChannel("mobile")} className={`min-h-11 rounded-lg px-3 text-sm font-bold transition ${channel === "mobile" ? "bg-[#0b132b] text-white shadow" : "text-slate-600 hover:text-slate-900"}`}>Register with Mobile</button>
            <button type="button" role="tab" aria-selected={channel === "email"} onClick={() => selectChannel("email")} className={`min-h-11 rounded-lg px-3 text-sm font-bold transition ${channel === "email" ? "bg-[#0b132b] text-white shadow" : "text-slate-600 hover:text-slate-900"}`}>Register with Email</button>
          </div>
          <ContactField
            channel={channel}
            contact={contact}
            countryCode={countryCode}
            onContactChange={setContact}
            onCountryCodeChange={setCountryCode}
            id="register-contact"
          />
          <div>
            <label htmlFor="register-password" className="mb-2 block text-sm font-semibold text-slate-700">Password</label>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input id="register-password" className={iconInputClassName} type="password" autoComplete="new-password" minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 6 characters" required />
            </div>
          </div>
          <div>
            <label htmlFor="captcha-answer" className="mb-2 block text-sm font-semibold text-slate-700">Number captcha</label>
            <div className="flex gap-2">
              <span aria-label={`Captcha code ${captcha}`} className="grid min-h-12 min-w-28 place-items-center rounded-xl border border-slate-200 bg-slate-100 px-4 font-mono text-lg font-bold tracking-[0.25em] text-slate-700">{captcha}</span>
              <button type="button" onClick={() => setCaptcha(String(Math.floor(1000 + Math.random() * 9000)))} aria-label="Refresh captcha code" className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50">
                <RefreshCw className="h-4 w-4" />
              </button>
              <input id="captcha-answer" className={`${inputClassName} min-w-0`} inputMode="numeric" value={captchaAnswer} onChange={(event) => setCaptchaAnswer(event.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="Enter code" required />
            </div>
          </div>
          <button type="submit" disabled={loading} className="min-h-12 w-full rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60">
            {loading ? "Sending verification code..." : "Sign up"}
          </button>
          <div className="flex items-center justify-between gap-3 text-sm">
            <button type="button" onClick={resetRegistration} className="font-semibold text-slate-500 hover:text-slate-800">Reset</button>
            <button type="button" onClick={() => navigate("/login")} className="font-semibold text-slate-500 hover:text-slate-800">Cancel</button>
          </div>
          <p className="text-center text-sm text-slate-500">
            Already a customer?{" "}
            <Link to="/login" className="font-bold text-emerald-700 hover:text-emerald-800">Sign in</Link>
          </p>
        </form>
      ) : (
        <div>
          <div className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Choose sign-in method">
            <button type="button" role="tab" aria-selected={channel === "mobile"} onClick={() => selectChannel("mobile")} className={`min-h-11 rounded-lg px-3 text-sm font-bold transition ${channel === "mobile" ? "bg-[#0b132b] text-white shadow" : "text-slate-600 hover:text-slate-900"}`}>Login with mobile</button>
            <button type="button" role="tab" aria-selected={channel === "email"} onClick={() => selectChannel("email")} className={`min-h-11 rounded-lg px-3 text-sm font-bold transition ${channel === "email" ? "bg-[#0b132b] text-white shadow" : "text-slate-600 hover:text-slate-900"}`}>Login with Email</button>
          </div>
          <div className="mb-5 flex gap-5 border-b border-slate-200" role="tablist" aria-label="Choose password or OTP">
            {["password", "otp"].map((item) => (
              <button key={item} type="button" role="tab" aria-selected={mode === item} onClick={() => { setMode(item); setError(""); setPassword(""); }} className={`-mb-px min-h-10 border-b-2 px-1 text-sm font-semibold capitalize transition ${mode === item ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
                {item === "otp" ? "One-time password (OTP)" : "Password"}
              </button>
            ))}
          </div>
          <form noValidate onSubmit={mode === "otp" ? startLoginOtp : submitLogin} className="space-y-4">
            {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
            <ContactField
              channel={channel}
              contact={contact}
              countryCode={countryCode}
              onContactChange={setContact}
              onCountryCodeChange={setCountryCode}
              id="login-contact"
            />
            {mode === "password" && (
              <div>
                <label htmlFor="login-password" className="mb-2 block text-sm font-semibold text-slate-700">Password</label>
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input id="login-password" className={iconInputClassName} type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" required />
                </div>
              </div>
            )}
            <button type="submit" disabled={loading} className="min-h-12 w-full rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60">
              {loading ? (mode === "otp" ? "Sending code..." : "Signing in...") : mode === "otp" ? "Send OTP" : "Sign in"}
            </button>
            <button type="button" onClick={resetLogin} className="w-full py-1 text-sm font-semibold text-slate-500 hover:text-slate-800">Reset</button>
            <p className="text-center text-sm text-slate-500">
              New Customer?{" "}
              <Link to="/register" className="font-bold text-emerald-700 hover:text-emerald-800">Sign Up Here</Link>
            </p>
          </form>
        </div>
      )}

      {demoMode && (
        <div className="mt-8 pt-6 border-t border-slate-200">
          <h3 className="text-sm font-semibold text-slate-700 mb-3">Demo login</h3>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={fillDemoCustomer}
              className="flex flex-col items-center gap-1 px-2 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 transition hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-700"
              title="Customer"
            >
              <User className="h-4 w-4" aria-hidden="true" />
              <span className="leading-tight">Customer</span>
            </button>
          </div>
          <p className="mt-3 text-[10px] text-slate-400 text-center">Password: {demoPassword}</p>
        </div>
      )}
    </>
  );
};

const ContactField = ({ channel, contact, countryCode, onContactChange, onCountryCodeChange, id }) => (
  <div>
    <label htmlFor={id} className="mb-2 block text-sm font-semibold text-slate-700">
      {channel === "mobile" ? "Phone number" : "Email address"}
    </label>
    <div className="flex gap-2">
      {channel === "mobile" && (
        <select aria-label="Country calling code" value={countryCode} onChange={(event) => onCountryCodeChange(event.target.value)} className="max-w-40 rounded-xl border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10 sm:px-3 sm:text-sm">
          {countryCodes.map((country) => <option key={country.value} value={country.value}>{country.label}</option>)}
        </select>
      )}
      <div className="relative min-w-0 flex-1">
        {channel === "mobile"
          ? <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          : <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />}
        <input
          id={id}
          className={iconInputClassName}
          type={channel === "mobile" ? "tel" : "email"}
          inputMode={channel === "mobile" ? "tel" : "email"}
          autoComplete={channel === "mobile" ? "tel" : "email"}
          value={contact}
          onChange={(event) => onContactChange(event.target.value)}
          placeholder={channel === "mobile" ? "01XXXXXXXXX" : "name@example.com"}
          required
        />
      </div>
    </div>
  </div>
);

const StaffLoginTab = () => {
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
      const res = await login(staffLoginCredentials(contact, password));
      const user = res?.data?.user || res?.user || {};
      if (!user || user.role === "user") {
        logout();
        throw new Error("Staff accounts only. Customer accounts cannot access the staff portal.");
      }
      navigate("/staff/dashboard", { replace: true });
    } catch (err) {
      logout();
      setError(err.message || "Login failed. Check your email/phone and password.");
    } finally {
      setLoading(false);
    }
  }, [contact, password, login, logout, navigate]);

  const fillDemo = (role) => {
    setContact(`${role}@demo.com`);
    setPassword(demoPassword);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 mb-2">
        <Building className="w-5 h-5 text-emerald-600" />
        <span className="text-lg font-bold tracking-tight text-slate-900">ECOM<span className="text-emerald-600">ERP</span> Staff</span>
      </div>
      <p className="text-xs sm:text-sm text-slate-600 mb-3">Employee access to the internal ERP portal. Customers cannot sign in here.</p>

      {error && (
        <div className="mb-3 rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800">
          <AlertCircle className="w-3.5 h-3.5 mr-2" /> {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1">Email or mobile number</label>
          <div className="relative">
            <Mail className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
            <input
              type="text"
              autoComplete="email"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              className="w-full pl-9 pr-4 h-9 sm:h-10 border border-slate-300 rounded-lg text-slate-900 text-xs sm:text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
              placeholder="name@example.com or +8801XXXXXXXXX"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1">Password</label>
          <div className="relative">
            <Lock className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full pl-9 pr-4 h-9 sm:h-10 border border-slate-300 rounded-lg text-slate-900 text-xs sm:text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full h-10 bg-[#0b132b] text-white rounded-lg font-medium text-xs sm:text-sm disabled:opacity-60 hover:bg-[#111827] transition"
        >
          {loading ? <span className="flex items-center justify-center gap-2"><ArrowRight className="w-4 h-4 animate-spin" /> Signing in...</span> : "Sign in to portal"}
        </button>
      </form>

      {demoMode && (
        <div className="mt-4 pt-4 border-t border-slate-200">
          <h3 className="text-xs sm:text-sm font-semibold text-slate-700 mb-2">Demo login</h3>
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
            {STAFF_DEMO_ROLES.map(({ role, label, icon: Icon }) => (
              <button
                key={role}
                type="button"
                onClick={() => fillDemo(role)}
                disabled={loading}
                className="flex flex-col items-center gap-0.5 px-1.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-[10px] sm:text-xs font-medium text-slate-600 transition hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-700 disabled:opacity-50"
                title={label}
              >
                <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                <span className="leading-tight">{label}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[9px] sm:text-[10px] text-slate-400 text-center">Password: {demoPassword}</p>
        </div>
      )}

      <p className="mt-4 text-center text-xs sm:text-sm text-slate-500">
        Not an employee?{" "}
        <Link to="/login?tab=customer" className="text-emerald-600 hover:underline font-medium">Customer login</Link>
      </p>
    </div>
  );
};

const LoginPage = () => {
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState(searchParams.get("tab") || "customer");
  const navigate = useNavigate();

  const switchTab = (nextTab) => {
    setTab(nextTab);
    navigate(`/login?tab=${nextTab}`, { replace: true });
  };

  return (
    <AuthLayout
      eyebrow="Welcome back"
      title="Sign in to your account"
      description="Sign in to continue shopping at ECOM."
    >
      <div className="flex flex-col space-y-3 sm:space-y-4">
        <div className="flex border-b border-slate-200">
          <button
            onClick={() => switchTab("customer")}
            className={`flex-1 py-2.5 sm:py-3 border-b-2 font-medium text-sm transition ${tab === "customer" ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}
          >
            Customer
          </button>
          <button
            onClick={() => switchTab("staff")}
            className={`flex-1 py-2.5 sm:py-3 border-b-2 font-medium text-sm transition ${tab === "staff" ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}
          >
            Staff
          </button>
        </div>
        {tab === "customer" ? <CustomerLogin /> : <StaffLoginTab />}
      </div>
    </AuthLayout>
  );
};

export default LoginPage;