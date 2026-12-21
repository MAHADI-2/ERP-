import { lazy, Suspense, useRef } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Check, MailCheck, ShieldCheck, ShoppingBag, Sparkles } from "lucide-react";

const LockScene = lazy(() => import("./LockScene"));

const AuthLayout = ({ eyebrow, title, description, verificationStep = false, children }) => {
  const panelRef = useRef(null);

  return (
    <section className="bg-slate-50 px-3 py-5 sm:px-5 sm:py-8 lg:px-6 lg:py-6">
      <div className="mx-auto grid max-w-3xl gap-2 overflow-hidden rounded-3xl bg-white shadow-[0_24px_80px_-28px_rgba(15,23,42,0.25)] ring-1 ring-slate-200/80 lg:min-h-[440px] lg:grid-cols-[0.9fr_1.1fr] lg:gap-6">
        <aside ref={panelRef} className="relative isolate flex min-h-44 flex-col justify-between overflow-hidden bg-[#0b132b] p-6 text-white sm:p-9 lg:min-h-full lg:p-7">
        <div className="absolute -right-20 -top-20 -z-10 h-64 w-64 rounded-full bg-emerald-400/20 blur-2xl" />
        <div className="absolute -bottom-28 -left-20 -z-10 h-72 w-72 rounded-full bg-cyan-400/15 blur-3xl" />
        <Suspense fallback={null}>
          <LockScene targetRef={panelRef} />
        </Suspense>

          <div className="relative z-10">
          <Link to="/" className="inline-flex items-center gap-2 text-xl font-black tracking-wide lg:text-lg">
            <span className="rounded-md bg-emerald-400 px-2 py-1 text-[#0b132b]">ECOM</span>
          </Link>
          <div className="mt-5 hidden xl:block max-w-sm">
            <p className="text-xs sm:text-sm font-semibold text-emerald-300">
              {verificationStep ? "নিরাপদ ইমেইল যাচাই" : "আপনার পছন্দের প্রযুক্তি, এক জায়গায়"}
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold leading-tight tracking-tight lg:text-3xl xl:text-4xl">
              {verificationStep
                ? "আপনার অ্যাকাউন্ট সুরক্ষায় আর মাত্র একটি ধাপ।"
                : "কেনাকাটার অভিজ্ঞতা হোক আরও সহজ ও আনন্দের।"}
            </h2>
            <p className="mt-3 text-[11px] sm:text-sm leading-6 text-slate-300">
              {verificationStep
                ? "ইমেইলে পাঠানো একবার ব্যবহারযোগ্য কোড দিয়ে আপনার ঠিকানাটি নিশ্চিত করুন।"
                : "অ্যাকাউন্ট তৈরি করুন, পছন্দের পণ্য খুঁজুন এবং আপনার কেনাকাটা উপভোগ করুন।"}
            </p>
          </div>
        </div>

        <div className="relative z-10 mt-5 sm:mt-8 flex items-center justify-between gap-4 lg:mt-6">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white/10 text-emerald-300 ring-1 ring-white/10">
              {verificationStep ? <MailCheck className="h-5 w-5" /> : <ShoppingBag className="h-5 w-5" />}
            </span>
            <div className="hidden sm:block">
              <p className="text-xs sm:text-sm font-semibold">
                {verificationStep ? "ইমেইল ঠিকানা যাচাই" : "বিশ্বস্ত অনলাইন স্টোর"}
              </p>
              <p className="mt-0.5 text-[10px] sm:text-xs text-slate-400">
                {verificationStep ? "আপনার অ্যাকাউন্টের নিরাপত্তায়" : "নিরাপদ ও সহজ অ্যাকাউন্ট"}
              </p>
            </div>
          </div>
          <div className="flex -space-x-2" aria-label="সুরক্ষিত অ্যাকাউন্ট">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-emerald-400 text-[#0b132b] ring-2 ring-[#0b132b]">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <span className="grid h-9 w-9 place-items-center rounded-full bg-white/15 text-emerald-200 ring-2 ring-[#0b132b]">
              <Sparkles className="h-4 w-4" />
            </span>
          </div>
        </div>
        </aside>

        <div className="flex flex-col justify-center p-4 sm:p-7 lg:p-7">
        <div className="mb-7 lg:mb-5">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-600">{eyebrow}</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl lg:text-2xl">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">{description}</p>
        </div>
        {children}
        <Link
          to="/"
          className="mt-8 inline-flex min-h-11 items-center gap-1 self-start text-sm font-medium text-slate-500 transition hover:text-emerald-700 lg:mt-5"
        >
          <ArrowUpRight className="h-4 w-4" />
          মূল পাতায় ফিরে যান
        </Link>
        </div>
      </div>
      <div className="mx-auto mt-4 flex max-w-3xl items-center justify-center gap-2 text-xs text-slate-400">
        <Check className="h-3.5 w-3.5 text-emerald-600" />
        আপনার তথ্য নিরাপদে সংরক্ষণ করা হয়
      </div>
    </section>
  );
};

export default AuthLayout;
