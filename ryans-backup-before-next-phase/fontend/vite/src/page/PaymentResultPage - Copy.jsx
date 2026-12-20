import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, CircleOff, XCircle } from "lucide-react";

const states = {
  success: {
    Icon: CheckCircle2,
    title: "Payment confirmed",
    description: "Thank you. Your online payment has been received and your order is being processed.",
    iconClass: "text-emerald-600",
    panelClass: "border-emerald-200 bg-emerald-50",
  },
  fail: {
    Icon: XCircle,
    title: "Payment unsuccessful",
    description: "We could not confirm your payment. You can return to your cart and try again.",
    iconClass: "text-rose-600",
    panelClass: "border-rose-200 bg-rose-50",
  },
  cancel: {
    Icon: CircleOff,
    title: "Payment cancelled",
    description: "The payment was cancelled. No payment was recorded for this order.",
    iconClass: "text-amber-600",
    panelClass: "border-amber-200 bg-amber-50",
  },
};

export default function PaymentResultPage({ status = "fail" }) {
  const [searchParams] = useSearchParams();
  const { Icon, title, description, iconClass, panelClass } = states[status] || states.fail;
  const tranId = searchParams.get("tranId");

  return (
    <main className="flex min-h-[65vh] items-center justify-center bg-slate-50 px-4 py-12">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-10">
        <Icon className={`mx-auto h-16 w-16 ${iconClass}`} strokeWidth={1.7} />
        <h1 className="mt-5 text-2xl font-bold text-slate-900">{title}</h1>
        <p className="mt-3 text-slate-600">{description}</p>
        {status === "success" && tranId && (
          <div className={`mt-6 rounded-xl border p-4 text-left ${panelClass}`}>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Transaction ID</p>
            <p className="mt-1 break-all font-mono text-sm font-semibold text-slate-900">{tranId}</p>
          </div>
        )}
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link to="/" className="rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700">
            Continue shopping
          </Link>
          {status !== "success" && (
            <Link to="/cart" className="rounded-xl border border-slate-300 px-5 py-3 font-semibold text-slate-700 hover:bg-slate-50">
              Return to cart
            </Link>
          )}
        </div>
      </section>
    </main>
  );
}
