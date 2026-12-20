import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useState } from 'react';
import { ArrowLeft, LockKeyhole, Mail, Phone, ShieldCheck, UserRound } from "lucide-react";
import AuthLayout from "../componant/auth/AuthLayout";

const inputClassName = "w-full rounded-xl border border-slate-200 bg-white py-3 pl-11 pr-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10";

const Register = () => {
    const { registration, verifyOtp } = useAuth();
  const [step, setStep] = useState(1);
  const [error, setError] = useState(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();


 


  const registrationHandler = async (e) => {
    e.preventDefault();
    if(loading)return;
    setError(null);
    setLoading(true);
    try {
      const response = await registration(name, email, password, phone);
      if (response.status === 'failed'){
        setError(response.message);
      } else if (response.status === 'success') {
        setError(null);
        setStep(2);
      }

    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  const verifyOtpHandler = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setLoading(true);
    try{
        const response = await verifyOtp({ email }, otp);
        if (response.status === 'success'){
            navigate("/login", { state: { email: email } });
        } else {
            setError(response.message || 'OTP verification failed.');
        }
    }catch(error){
        setError(error.response?.data?.message || error.message);
    } finally {
        setLoading(false);
    }
   
  }

    return (
      <AuthLayout
        eyebrow={step === 1 ? "নতুন অ্যাকাউন্ট" : "ইমেইল যাচাই"}
        title={step === 1 ? "আপনার অ্যাকাউন্ট তৈরি করুন" : "ইমেইলে পাঠানো কোডটি দিন"}
        description={step === 1
          ? "কয়েকটি তথ্য দিলেই আপনার কেনাকাটার যাত্রা শুরু হবে।"
          : `নিবন্ধন সম্পন্ন করতে ${email} ঠিকানায় পাঠানো কোডটি লিখুন।`}
        verificationStep={step === 2}
      >
        {step === 1 ? (
          <form onSubmit={registrationHandler} className="space-y-4">
            {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
            <div>
              <label htmlFor="register-name" className="mb-2 block text-sm font-semibold text-slate-700">আপনার নাম</label>
              <div className="relative">
                <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input className={inputClassName} type="text" id="register-name" autoComplete="name" placeholder="আপনার পূর্ণ নাম" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
            </div>
            <div>
              <label htmlFor="register-email" className="mb-2 block text-sm font-semibold text-slate-700">ইমেইল ঠিকানা</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input className={inputClassName} type="email" id="register-email" autoComplete="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="register-password" className="mb-2 block text-sm font-semibold text-slate-700">পাসওয়ার্ড</label>
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input className={inputClassName} type="password" id="register-password" autoComplete="new-password" placeholder="পাসওয়ার্ড" value={password} onChange={(e) => setPassword(e.target.value)} required />
                </div>
              </div>
              <div>
                <label htmlFor="register-phone" className="mb-2 block text-sm font-semibold text-slate-700">ফোন নম্বর</label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input className={inputClassName} type="tel" id="register-phone" autoComplete="tel" placeholder="01XXXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} required />
                </div>
              </div>
            </div>
            <button
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:cursor-not-allowed disabled:opacity-60"
              type="submit"
              disabled={loading}
            >
              {loading ? "কোড পাঠানো হচ্ছে..." : "অ্যাকাউন্ট তৈরি করুন"}
            </button>
            <p className="text-center text-sm text-slate-500">
              আগে থেকেই অ্যাকাউন্ট আছে?{" "}
              <Link to="/login" className="font-bold text-emerald-700 hover:text-emerald-800">লগইন করুন</Link>
            </p>
          </form>
        ) : (
          <form onSubmit={verifyOtpHandler} className="space-y-5">
            <div className="space-y-2" aria-label="নিবন্ধনের ধাপ ২, মোট ২টি ধাপ">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-emerald-700">ধাপ ২ / ২</span>
                <span className="text-slate-400">ইমেইল যাচাই</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full w-full rounded-full bg-emerald-500" />
              </div>
            </div>
            {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
            <div className="flex items-start gap-3 rounded-xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-4">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
              <p className="text-sm leading-6 text-emerald-900">ইমেইল ইনবক্সে পাওয়া কোডটি এখানে লিখুন। আপনার নিরাপত্তার জন্য কোডটি কারও সঙ্গে শেয়ার করবেন না।</p>
            </div>
            <div>
              <label htmlFor="verify-email" className="mb-2 block text-sm font-semibold text-slate-700">ইমেইল ঠিকানা</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input className={inputClassName} type="email" id="verify-email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
            </div>
            <div>
              <label htmlFor="otp" className="mb-2 block text-sm font-semibold text-slate-700">৬ সংখ্যার OTP</label>
              <input
                className="w-full rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 px-4 py-4 text-center font-mono text-2xl font-bold tracking-[0.55em] text-slate-900 outline-none transition placeholder:text-slate-300 focus:border-solid focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/10"
                type="text"
                id="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                placeholder="••••••"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                required
              />
              <p className="mt-2 text-xs leading-5 text-slate-500">কোড খুঁজে না পেলে আপনার ইমেইলের স্প্যাম ফোল্ডারটিও দেখুন।</p>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "যাচাই করা হচ্ছে..." : "ইমেইল যাচাই করুন"}
            </button>
            <button
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50"
              type="button"
              onClick={() => { setError(null); setOtp(""); setStep(1); }}
            >
              <ArrowLeft className="h-4 w-4" />
              তথ্য পরিবর্তন করুন
            </button>
          </form>
        )}
      </AuthLayout>
    );
};

export default Register;