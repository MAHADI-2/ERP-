import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Headphones, MessageCircle, PhoneCall, Send, X } from "lucide-react";
import API from "../services/api";
import { useAuth } from "../context/AuthContext";
import CustomerVoiceCall from "./CustomerVoiceCall";
import ProductImage from "./product/ProductImage";

const getGreeting = () => {
  const hour = Number(new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    hour: "numeric",
    hourCycle: "h23",
  }).format(new Date()));
  const greeting = hour < 12 ? "শুভ সকাল" : hour < 17 ? "শুভ দুপুর" : hour < 20 ? "শুভ সন্ধ্যা" : "শুভ রাত্রি";
  return `${greeting}! আমি ECOM-এর কাস্টমার কেয়ার সহকারী। আপনি কী খুঁজছেন বলুন—কোন কাজে ব্যবহার করবেন, আপনার বাজেট কত, বা নিজের অর্ডারের নম্বর দিলে অর্ডারের অবস্থা দেখে বলব।`;
};

const formatPrice = (price) => `৳${Number(price || 0).toLocaleString("en-BD")}`;
const activeTicketStatuses = ["open", "in-progress", "waiting-customer", "reopened"];
const ticketStatusLabels = {
  open: "নতুন অনুরোধ",
  "in-progress": "কর্মী কাজ করছেন",
  "waiting-customer": "কর্মীর উত্তর পাঠানো হয়েছে",
  resolved: "সমাধান হয়েছে",
  closed: "বন্ধ",
  reopened: "আবার খোলা হয়েছে",
};

export default function CustomerAssistantWidget() {
  const navigate = useNavigate();
  const { userInfo } = useAuth();
  const messageEndRef = useRef(null);
  const containerRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState([]);
  const [supportTicket, setSupportTicket] = useState(null);
  const [sending, setSending] = useState(false);
  const [handoffLoading, setHandoffLoading] = useState(false);
  const [loginRequired, setLoginRequired] = useState(false);
  const [voiceCallOpen, setVoiceCallOpen] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [messages, supportTicket, sending, error]);

  const refreshSupportTicket = useCallback(async (ticketId = null) => {
    try {
      if (ticketId) {
        const response = await API.get(`/customer-support/tickets/${ticketId}`);
        setSupportTicket(response.data?.data || null);
      } else {
        const response = await API.get("/customer-support/tickets");
        const tickets = Array.isArray(response.data?.data) ? response.data.data : [];
        setSupportTicket(tickets.find((ticket) => activeTicketStatuses.includes(ticket.status)) || null);
      }
    } catch (requestError) {
      if (requestError.response?.status !== 401 && requestError.response?.status !== 403) {
        setError(requestError.response?.data?.message || requestError.message || "Support ticket আপডেট দেখা যায়নি।");
      }
    }
  }, []);

  const activeSupportTicket = Boolean(supportTicket && activeTicketStatuses.includes(supportTicket.status));

  useEffect(() => {
    if (!open || !supportTicket?._id || !activeSupportTicket) return undefined;
    const timer = window.setInterval(() => refreshSupportTicket(supportTicket._id), 5000);
    return () => window.clearInterval(timer);
  }, [open, supportTicket?._id, activeSupportTicket, refreshSupportTicket]);

  const sendSupportMessage = async (text) => {
    const cleanText = String(text || "").trim();
    if (!cleanText || sending || !supportTicket?._id) return;
    setMessage("");
    setSending(true);
    setError("");
    try {
      const response = await API.post(`/customer-support/tickets/${supportTicket._id}/messages`, { message: cleanText });
      setSupportTicket(response.data?.data || supportTicket);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "বার্তাটি পাঠানো যায়নি। আবার চেষ্টা করুন।");
    } finally {
      setSending(false);
    }
  };

  const ask = async (text) => {
    const cleanText = String(text || "").trim();
    if (!cleanText || sending) return;
    if (/human|real person|human support|agent|representative|কর্মী|মানব|সাপোর্ট.*কথা|কথা.*সাপোর্ট/i.test(cleanText)) {
      setMessages((current) => [...current, { role: "user", text: cleanText }]);
      setMessage("");
      await requestHumanSupport(cleanText, "মানব সাপোর্ট অনুরোধ");
      return;
    }
    if (activeSupportTicket) {
      setMessages((current) => [...current, { role: "user", text: cleanText }]);
      await sendSupportMessage(cleanText);
      return;
    }
    const history = messages
      .filter((entry) => entry.role === "user")
      .slice(-5)
      .map(({ role, text: userText }) => ({ role, text: userText }));
    setMessages((current) => [...current, { role: "user", text: cleanText }]);
    setMessage("");
    setSending(true);
    setError("");
    try {
      const response = await API.post("/customer-assistant/chat", { message: cleanText, history });
      const result = response.data?.data || {};
      setMessages((current) => [...current, {
        role: "assistant",
        text: result.answer || "দুঃখিত, উত্তরটি তৈরি করা যায়নি। আরেকভাবে বলবেন?",
        products: Array.isArray(result.products) ? result.products : [],
        orders: Array.isArray(result.facts?.orders) ? result.facts.orders : [],
        actions: Array.isArray(result.actions) ? result.actions : [],
      }]);
      if (result.facts?.intent === "human-support" || result.facts?.intent === "human-order-assistance") {
        await requestHumanSupport(cleanText, result.facts?.intent === "human-order-assistance" ? "মানব সহায়তায় অর্ডার কনফার্মেশন" : "মানব সাপোর্ট অনুরোধ");
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "বার্তাটি পাঠানো যায়নি। আবার চেষ্টা করুন।");
    } finally {
      setSending(false);
    }
  };

  const send = (event) => {
    event.preventDefault();
    ask(message);
  };

  const goTo = (path) => {
    navigate(path);
    setOpen(false);
  };

  const startVoiceCall = () => {
    if (!userInfo?.token) {
      setLoginRequired(true);
      setError("ওয়েব কলে কথা বলতে লগইন করুন।");
      return;
    }
    setError("");
    setLoginRequired(false);
    setVoiceCallOpen(true);
  };

  const requestHumanSupport = async (latestOverride = null, subjectOverride = null) => {
    const latestCustomerMessage = latestOverride || [...messages].reverse().find((entry) => entry.role === "user")?.text;
    if (!latestCustomerMessage || handoffLoading || sending) return;
    if (!userInfo?.token) {
      setLoginRequired(true);
      return;
    }
    const descriptionEntries = messages.slice(-12).map((entry) => (
      `${entry.role === "user" ? "কাস্টমার" : "সহকারী"}: ${entry.text}`
    ));
    if (latestOverride) descriptionEntries.push(`কাস্টমার: ${latestOverride}`);
    const description = [...new Set(descriptionEntries)].join("\n").slice(0, 4000);
    const lowerMessage = latestCustomerMessage.toLowerCase();
    const category = /delivery|shipment|ডেলিভারি|পার্সেল/.test(lowerMessage) ? "delivery"
      : /refund|ফেরত|রিফান্ড/.test(lowerMessage) ? "refund"
        : /warranty|ওয়ারেন্টি/.test(lowerMessage) ? "warranty"
          : /return|রিটার্ন/.test(lowerMessage) ? "return"
          : /payment|bill|পেমেন্ট|বিল/.test(lowerMessage) ? "billing"
            : /product|পণ্য|প্রোডাক্ট/.test(lowerMessage) ? "product"
              : "general";
    const relatedOrderNumber = [...messages].reverse().find((entry) => entry.orders?.length)?.orders[0].orderNumber;
    setHandoffLoading(true);
    setError("");
    setLoginRequired(false);
    try {
      const response = await API.post("/customer-support/tickets", {
        subject: String(subjectOverride || latestCustomerMessage).slice(0, 120),
        message: latestCustomerMessage,
        description,
        category,
        orderNumber: relatedOrderNumber,
      });
      setSupportTicket(response.data?.data || null);
    } catch (requestError) {
      if (requestError.response?.status === 401) setLoginRequired(true);
      setError(requestError.response?.data?.message || requestError.message || "কর্মীর কাছে অনুরোধ পাঠানো যায়নি। আবার চেষ্টা করুন।");
    } finally {
      setHandoffLoading(false);
    }
  };

  const toggleOpen = () => {
    if (!open && messages.length === 0) {
      setMessages([{ role: "assistant", text: getGreeting() }]);
      if (userInfo?.token) refreshSupportTicket();
    }
    setOpen((value) => !value);
  };

  return (
    <div className="fixed bottom-5 right-5 z-60">
      {open && <section role="dialog" aria-label="ECOM customer care" className="mb-3 flex h-[calc(100dvh-100px)] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-2xl mx-auto">
        <header className="flex items-center justify-between bg-emerald-700 px-4 py-3 text-white">
          <div>
            <h2 className="text-sm font-semibold">ECOM কাস্টমার সহায়তা</h2>
            <p className="text-xs text-emerald-100">পণ্য পরামর্শ · অর্ডার আপডেট · মানব সহায়তা</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={startVoiceCall} aria-label="ওয়েব কলে কথা বলুন" title="ওয়েব কলে কথা বলুন" className="rounded-full p-2 hover:bg-emerald-600">
              <PhoneCall className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => setOpen(false)} aria-label="চ্যাট বন্ধ করুন" className="rounded-full p-1 hover:bg-emerald-600">
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>
        <div ref={containerRef} className="flex-1 space-y-3 overflow-y-auto p-3">
          {messages.map((entry, index) => <div key={`${index}-${entry.role}`} className={entry.role === "user" ? "ml-auto max-w-[92%]" : "max-w-[96%]"}>
            <p className={`whitespace-pre-wrap rounded-xl px-3 py-2 text-sm ${entry.role === "user" ? "ml-auto bg-emerald-600 text-white" : "bg-emerald-50 text-slate-800"}`}>
              {entry.text}
            </p>
            {entry.products?.length > 0 && <div className="mt-2 space-y-2">
              {entry.products.map((product) => <article key={product.id} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-2.5">
                {product.image && <ProductImage src={product.image} alt={product.name} width="64" height="64" lazy={false} />}
                <div className="min-w-0 flex-1">
                  <h3 className="line-clamp-2 text-xs font-semibold text-slate-900">{product.name}</h3>
                  {product.variant && <p className="mt-0.5 text-[11px] text-slate-500">{product.variant}</p>}
                  <p className="mt-1 text-sm font-bold text-emerald-700">{formatPrice(product.price)}</p>
                  {!product.inStock && <p className="mt-0.5 text-[11px] font-semibold text-amber-700">এই মুহূর্তে stock নেই</p>}
                  {product.specifications?.length > 0 && <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">{product.specifications.join(" · ")}</p>}
                  {product.warrantyMonths > 0 && <p className="text-[11px] text-slate-500">{product.warrantyMonths} মাস warranty</p>}
                  <button type="button" onClick={() => goTo(`/product/${product.slug}`)} className="mt-1 text-xs font-semibold text-emerald-700 hover:underline">পণ্যটি দেখুন</button>
                </div>
              </article>)}
            </div>}
            {entry.orders?.length > 0 && <div className="mt-2 space-y-2">
              {entry.orders.map((order) => <article key={order.orderNumber} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                <p className="font-semibold text-slate-900">অর্ডার {order.orderNumber}</p>
                <p className="mt-1 text-emerald-700">{order.orderStatusLabel}</p>
                {order.shipmentStatusLabel && <p className="mt-1 text-slate-600">{order.shipmentStatusLabel}</p>}
                {order.trackingNumber && <p className="mt-1 font-mono text-slate-500">Tracking: {order.trackingNumber}</p>}
                {order.lastRecordedLocation && <p className="mt-1 text-slate-500">সর্বশেষ অবস্থান: {order.lastRecordedLocation}</p>}
              </article>)}
            </div>}
            {entry.actions?.length > 0 && <div className="mt-2 flex flex-wrap gap-2">
              {entry.actions.map((action) => <button key={`${action.to || "handoff"}-${action.label}`} type="button" onClick={() => action.handoff ? requestHumanSupport() : goTo(action.to)} className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">{action.label}</button>)}
            </div>}
          </div>)}
          {messages.length === 1 && <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => ask("আমি একটি পণ্য কিনতে চাই, কী সাজেস্ট করবেন?")} className="rounded-full border border-emerald-200 px-3 py-1.5 text-xs text-emerald-800 hover:bg-emerald-50">পণ্য সাজেস্ট করুন</button>
            <button type="button" onClick={() => ask("আমার অর্ডারের অবস্থা জানতে চাই")} className="rounded-full border border-emerald-200 px-3 py-1.5 text-xs text-emerald-800 hover:bg-emerald-50">অর্ডার কোথায়?</button>
          </div>}
          {supportTicket && <section className="rounded-xl border border-emerald-200 bg-white p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-emerald-900">মানব সহায়তা · {supportTicket.ticketNumber}</p>
                <p className="mt-1 text-[11px] text-slate-600">{ticketStatusLabels[supportTicket.status] || supportTicket.status}</p>
              </div>
              <span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] text-emerald-800">আপডেট স্বয়ংক্রিয়</span>
            </div>
            <div className="mt-3 space-y-2">
              {(supportTicket.customerNotes || []).map((entry, index) => <p key={`${entry.addedAt}-${index}`} className={`whitespace-pre-wrap rounded-lg px-2.5 py-2 text-xs ${entry.from === "customer" ? "ml-5 bg-emerald-600 text-white" : "mr-5 bg-slate-100 text-slate-800"}`}>
                {entry.note}
              </p>)}
            </div>
            {activeSupportTicket && <p className="mt-3 text-[11px] text-slate-500">আপনার বার্তা Customer Support Desk-এ যাবে। কর্মীর উত্তর এলে এখানে দেখা যাবে।</p>}
          </section>}
          {!activeSupportTicket && messages.some((entry) => entry.role === "user") && <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={requestHumanSupport} disabled={handoffLoading || sending} className="inline-flex items-center gap-2 rounded-full bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
              {handoffLoading ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <Headphones className="h-3.5 w-3.5" />}
              কর্মীর সাথে কথা বলুন
            </button>
          </div>}
          {sending && <p className="text-xs text-slate-500">আপনার কথাটি বুঝে তথ্য খুঁজছি…</p>}
          {error && <p role="alert" className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{error}</p>}
          {loginRequired && <button type="button" onClick={() => goTo("/login")} className="text-left text-xs font-semibold text-emerald-800 underline">লগইন করুন</button>}
          <div ref={messageEndRef} />
        </div>
        <form onSubmit={send} className="flex gap-2 border-t border-slate-100 p-3">
          <input value={message} onChange={(event) => setMessage(event.target.value)} maxLength={500} placeholder={activeSupportTicket ? "Customer Support-কে বার্তা লিখুন…" : "আপনার প্রয়োজন বা অর্ডার নম্বর লিখুন…"} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500" />
          <button type="submit" disabled={!message.trim() || sending || (activeSupportTicket && !supportTicket?._id)} aria-label="বার্তা পাঠান" className="rounded-lg bg-emerald-600 p-2 text-white disabled:opacity-50">
            <Send className="h-4 w-4" />
          </button>
        </form>
      </section>}
      {voiceCallOpen && <CustomerVoiceCall
        onClose={() => setVoiceCallOpen(false)}
        onTicketCreated={(ticket) => {
          setSupportTicket(ticket);
          if (ticket?._id) refreshSupportTicket(ticket._id);
        }}
      />}
      <button type="button" onClick={toggleOpen} aria-label={open ? "কাস্টমার চ্যাট বন্ধ করুন" : "কাস্টমার সহায়তা খুলুন"} className={`ml-auto flex h-11 w-11 md:h-12 md:w-12 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg transition hover:bg-emerald-700 pb-[env(safe-area-inset-bottom)] ${open ? "hidden" : ""}`}>
        <MessageCircle className="h-5 w-5" />
      </button>
    </div>
  );
}
