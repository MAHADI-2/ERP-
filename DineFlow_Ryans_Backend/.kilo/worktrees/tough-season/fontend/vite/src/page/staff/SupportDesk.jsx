import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Bell, Clock3, Headphones, MessageCircle, PhoneCall, RefreshCw, Send } from "lucide-react";
import API from "../../services/api";
import { useWorkspace } from "../../context/WorkspaceContext";
import { useAuth } from "../../context/AuthContext";
import StaffVoiceCall from "../../componant/StaffVoiceCall";

const activeStatuses = ["open", "in-progress", "waiting-customer", "reopened"];
const statusLabels = {
  open: "নতুন",
  "in-progress": "কাজ চলছে",
  "waiting-customer": "কাস্টমারের উত্তরের অপেক্ষায়",
  resolved: "সমাধান হয়েছে",
  closed: "বন্ধ",
  reopened: "আবার খোলা",
};

const formatTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("bn-BD", { dateStyle: "medium", timeStyle: "short" });
};

export default function SupportDesk() {
  const { permissions } = useWorkspace();
  const { userInfo } = useAuth();
  const [tickets, setTickets] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [available, setAvailable] = useState(false);
  const [presenceLoaded, setPresenceLoaded] = useState(false);
  const [incomingCalls, setIncomingCalls] = useState([]);
  const [activeCall, setActiveCall] = useState(null);
  const [unresumedCallId, setUnresumedCallId] = useState("");
  const [presenceSaving, setPresenceSaving] = useState(false);
  const [contacting, setContacting] = useState("");
  const [contactStatus, setContactStatus] = useState("");
  const [humanRequestNotifications, setHumanRequestNotifications] = useState([]);

  const applyTickets = useCallback((rows) => {
    setTickets(rows);
    setSelectedId((current) => current && rows.some((ticket) => ticket._id === current)
      ? current
      : rows.find((ticket) => activeStatuses.includes(ticket.status))?._id || rows[0]?._id || "");
    setError("");
  }, []);

  const loadHumanRequestNotifications = useCallback(async () => {
    try {
      const response = await API.get("/notifications?isRead=false&limit=20");
      const notifications = Array.isArray(response.data?.data?.items) ? response.data.data.items : [];
      setHumanRequestNotifications(notifications.filter((notification) => notification.title === "নতুন Human Support অনুরোধ"));
    } catch {
      setHumanRequestNotifications([]);
    }
  }, []);

  useEffect(() => {
    loadHumanRequestNotifications();
    const timer = window.setInterval(loadHumanRequestNotifications, 5000);
    return () => window.clearInterval(timer);
  }, [loadHumanRequestNotifications]);

  const loadTickets = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const response = await API.get("/support-tickets?limit=100");
      applyTickets(response.data?.data?.items || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "টিকিট লোড করা যায়নি।");
    } finally {
      setLoading(false);
    }
  }, [applyTickets]);

  useEffect(() => {
    let active = true;
    API.get("/support-tickets?limit=100")
      .then((response) => {
        if (active) applyTickets(response.data?.data?.items || []);
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || requestError.message || "টিকিট লোড করা যায়নি।");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    const timer = window.setInterval(() => loadTickets(true), 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [applyTickets, loadTickets]);

  const refreshPresence = useCallback(async () => {
    try {
      const response = await API.get("/staff/support-calls/presence");
      const presence = response.data?.data || {};
      setAvailable(Boolean(presence.isAvailable));
      setUnresumedCallId(presence.activeCall ? String(presence.activeCall) : "");
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "কলের availability লোড করা যায়নি।");
    }
  }, []);

  useEffect(() => {
    let active = true;
    API.get("/staff/support-calls/presence")
      .then((response) => {
        if (!active) return;
        const presence = response.data?.data || {};
        setAvailable(Boolean(presence.isAvailable));
        setUnresumedCallId(presence.activeCall ? String(presence.activeCall) : "");
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || requestError.message || "কলের availability লোড করা যায়নি।");
      })
      .finally(() => {
        if (active) setPresenceLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!available && !activeCall?._id) return undefined;
    const timer = window.setInterval(async () => {
      try {
        await API.put("/staff/support-calls/presence", { isAvailable: available });
      } catch (requestError) {
        setError(requestError.response?.data?.message || requestError.message || "কল availability heartbeat পাঠানো যায়নি।");
      }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [available, activeCall?._id]);

  const loadIncomingCalls = useCallback(async () => {
    try {
      const response = await API.get("/staff/support-calls/incoming");
      setIncomingCalls(Array.isArray(response.data?.data) ? response.data.data : []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "ইনকামিং কল লোড করা যায়নি।");
    }
  }, []);

  useEffect(() => {
    if (!available || activeCall?._id || unresumedCallId) return undefined;
    const initialTimer = window.setTimeout(loadIncomingCalls, 0);
    const timer = window.setInterval(loadIncomingCalls, 2000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
    };
  }, [available, activeCall?._id, unresumedCallId, loadIncomingCalls]);

  const toggleAvailability = async () => {
    setPresenceSaving(true);
    setError("");
    try {
      const response = await API.put("/staff/support-calls/presence", { isAvailable: !available });
      setAvailable(Boolean(response.data?.data?.isAvailable));
      setPresenceLoaded(true);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "কল availability পরিবর্তন করা যায়নি।");
    } finally {
      setPresenceSaving(false);
    }
  };

  const acceptCall = async (callId) => {
    setError("");
    try {
      const response = await API.patch(`/staff/support-calls/${callId}/accept`);
      setActiveCall(response.data?.data || { _id: callId });
      setIncomingCalls([]);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "কলটি গ্রহণ করা যায়নি।");
      loadIncomingCalls();
    }
  };

  const handleCallEnded = useCallback(() => {
    setActiveCall(null);
    refreshPresence();
    loadTickets(true);
  }, [loadTickets, refreshPresence]);

  const endUnresumedCall = async () => {
    try {
      await API.patch(`/staff/support-calls/${unresumedCallId}/end`);
      setUnresumedCallId("");
      refreshPresence();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "আগের কলটি শেষ করা যায়নি।");
    }
  };

  const selectedTicket = useMemo(
    () => tickets.find((ticket) => ticket._id === selectedId) || null,
    [tickets, selectedId],
  );
  const openCount = tickets.filter((ticket) => activeStatuses.includes(ticket.status)).length;
  const unassignedCount = tickets.filter((ticket) => activeStatuses.includes(ticket.status) && !ticket.assignedTo).length;
  const ownId = userInfo?._id || userInfo?.id;
  const assignedToMe = !selectedTicket?.assignedTo
    || String(selectedTicket.assignedTo._id || selectedTicket.assignedTo) === String(ownId);
  const canReply = permissions.includes("ticket.view") && assignedToMe && activeStatuses.includes(selectedTicket?.status);

  const openHumanRequest = async (notification) => {
    if (notification.relatedId) setSelectedId(String(notification.relatedId));
    try {
      await API.patch(`/notifications/${notification._id}/read`);
      setHumanRequestNotifications((current) => current.filter((item) => item._id !== notification._id));
    } catch {
      // The ticket selection remains useful even if notification read status fails.
    }
  };

  const reply = async (event) => {
    event.preventDefault();
    const note = message.trim();
    if (!note || !selectedTicket || sending) return;
    setSending(true);
    setError("");
    try {
      await API.post(`/support-tickets/${selectedTicket._id}/customer-notes`, { note });
      setMessage("");
      await loadTickets(true);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "উত্তর পাঠানো যায়নি।");
    } finally {
      setSending(false);
    }
  };

  const contactCustomer = async (channel) => {
    if (!selectedTicket || contacting) return;
    setContacting(channel);
    setError("");
    setContactStatus("");
    try {
      const response = await API.post(`/support-tickets/${selectedTicket._id}/contact`, { channel });
      const result = response.data?.data;
      if (channel === "phone" && result?.contactUrl) {
        setContactStatus(`Phone dialer opened: ${result.phone}`);
        window.location.href = result.contactUrl;
      } else if (channel === "whatsapp" && result?.contactUrl) {
        setContactStatus(result.sent ? "WhatsApp message sent and chat opened." : "WhatsApp chat opened. Cloud text delivery is not configured.");
        window.open(result.contactUrl, "_blank", "noopener,noreferrer");
      } else if (channel === "sms") {
        setContactStatus(`SMS sent to ${result.phone}.`);
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "কাস্টমারের সাথে যোগাযোগ করা যায়নি।");
    } finally {
      setContacting("");
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center text-slate-600"><RefreshCw className="mx-auto mb-3 h-7 w-7 animate-spin text-emerald-600" />টিকিট লোড হচ্ছে…</div>;
  }

  return (
    <main className="mx-auto w-full max-w-[1500px] px-3 py-5 sm:px-5">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><Headphones className="h-6 w-6 text-emerald-700" />Customer Support Desk</h1>
          <p className="mt-1 text-sm text-slate-600">ওয়েবসাইটের কাস্টমার চ্যাট থেকে আসা অনুরোধ দেখুন, দায়িত্ব নিন এবং customer-visible উত্তর দিন।</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={toggleAvailability} disabled={!presenceLoaded || presenceSaving} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-white disabled:opacity-50 ${available ? "bg-emerald-700 hover:bg-emerald-800" : "bg-slate-600 hover:bg-slate-700"}`}>
            <PhoneCall className="h-4 w-4" />{presenceSaving ? "আপডেট হচ্ছে…" : available ? "কলের জন্য অনলাইন" : "কলের জন্য অফলাইন"}
          </button>
          <button type="button" onClick={() => loadTickets()} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <RefreshCw className="h-4 w-4" /> রিফ্রেশ
          </button>
        </div>
      </header>

      {humanRequestNotifications.length > 0 && <section className="mb-4 space-y-2">
        {humanRequestNotifications.slice(0, 3).map((notification) => <button key={notification._id} type="button" onClick={() => openHumanRequest(notification)} className="flex w-full items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-left shadow-sm hover:bg-amber-100">
          <Bell className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="text-sm font-semibold text-amber-950">{notification.title}</p>
            <p className="mt-0.5 text-xs text-amber-800">{notification.message}</p>
          </div>
        </button>)}
      </section>}

      {activeCall?._id && <div className="mb-4"><StaffVoiceCall callId={activeCall._id} onEnded={handleCallEnded} /></div>}

      {unresumedCallId && <section className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
        <div>
          <h2 className="font-semibold text-amber-950">একটি আগের কল এখনো সক্রিয়</h2>
          <p className="mt-1 text-xs text-amber-800">কলটি অন্য ট্যাবে চলছে অথবা পেজ রিলোড হয়েছে। সংযোগ পুনরায় চালু করা যাবে না; কাস্টমার অপেক্ষায় থাকলে কলটি শেষ করুন।</p>
        </div>
        <button type="button" onClick={endUnresumedCall} className="rounded-lg bg-amber-700 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-800">আগের কল শেষ করুন</button>
      </section>}

      {available && !activeCall?._id && !unresumedCallId && <section className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-emerald-950">ইনকামিং ওয়েব কল <span className="text-sm font-normal">({incomingCalls.length})</span></h2>
            <p className="mt-1 text-xs text-emerald-800">কাস্টমারের কল এলে এখানে গ্রহণ করুন। উত্তর না পেলে ৩০ সেকেন্ড পর সম্মতিসাপেক্ষে AI কল নেবে।</p>
          </div>
          <button type="button" onClick={loadIncomingCalls} className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800">কল রিফ্রেশ</button>
        </div>
        {incomingCalls.length === 0 ? <p className="mt-3 text-sm text-emerald-800">এখন কোনো কল অপেক্ষায় নেই। এই পেজ খোলা রাখুন।</p> : <div className="mt-3 space-y-2">
          {incomingCalls.map((call) => <article key={call._id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-white p-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">{call.customer?.name || "কাস্টমার"}</p>
              <p className="text-xs text-slate-500">ওয়েবসাইট থেকে কল করছেন · {formatTime(call.createdAt)}</p>
            </div>
            <button type="button" onClick={() => acceptCall(call._id)} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800">কল ধরুন</button>
          </article>)}
        </div>}
      </section>}

      <section className="mb-4 grid grid-cols-2 gap-3 sm:max-w-lg">
        <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
          <p className="text-sm text-emerald-800">খোলা কেস</p><p className="mt-1 text-2xl font-bold text-emerald-950">{openCount}</p>
        </div>
        <div className="rounded-xl border border-amber-100 bg-amber-50 p-4">
          <p className="text-sm text-amber-800">দায়িত্বহীন</p><p className="mt-1 text-2xl font-bold text-amber-950">{unassignedCount}</p>
        </div>
      </section>

      {error && <p role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
      {contactStatus && <p role="status" className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{contactStatus}</p>}

      <section className="grid min-h-[560px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.5fr)]">
        <aside className="border-b border-slate-200 lg:border-b-0 lg:border-r">
          <div className="border-b border-slate-100 px-4 py-3">
            <h2 className="font-semibold text-slate-900">কাস্টমার কেস <span className="text-sm font-normal text-slate-500">({tickets.length})</span></h2>
          </div>
          <div className="max-h-[650px] overflow-y-auto">
            {tickets.length === 0 && <p className="p-5 text-sm text-slate-500">এখনও কোনো support ticket আসেনি। নতুন অনুরোধ এলে এখানে দেখা যাবে।</p>}
            {tickets.map((ticket) => (
              <button key={ticket._id} type="button" onClick={() => setSelectedId(ticket._id)} className={`block w-full border-b border-slate-100 px-4 py-3 text-left hover:bg-emerald-50 ${ticket._id === selectedId ? "bg-emerald-50" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">{ticket.subject}</span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{statusLabels[ticket.status] || ticket.status}</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">{ticket.customerName || ticket.customer?.name || "কাস্টমার"} · {ticket.ticketNumber}</p>
                <p className="mt-1 line-clamp-2 text-xs text-slate-600">{ticket.description}</p>
                <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-400"><Clock3 className="h-3 w-3" />{formatTime(ticket.updatedAt)}</p>
              </button>
            ))}
          </div>
        </aside>

        <div className="flex min-h-[560px] flex-col">
          {!selectedTicket ? (
            <div className="m-auto max-w-sm px-6 text-center text-slate-500">
              <AlertCircle className="mx-auto mb-3 h-8 w-8 text-slate-300" />
              <p className="font-medium text-slate-700">দেখার জন্য একটি customer case বেছে নিন</p>
              <p className="mt-1 text-sm">নতুন customer handoff এখানে queue-তে আসবে।</p>
            </div>
          ) : <>
            <header className="border-b border-slate-100 px-4 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-bold text-slate-900">{selectedTicket.subject}</h2>
                  <p className="mt-1 text-xs text-slate-500">{selectedTicket.customerName || selectedTicket.customer?.name} · {selectedTicket.ticketNumber}{selectedTicket.orderNumber ? ` · অর্ডার ${selectedTicket.orderNumber}` : ""}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => contactCustomer("phone")} disabled={Boolean(contacting)} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50">
                    <PhoneCall className="h-3.5 w-3.5" />ফোন
                  </button>
                  <button type="button" onClick={() => contactCustomer("whatsapp")} disabled={Boolean(contacting)} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50">
                    <MessageCircle className="h-3.5 w-3.5" />WhatsApp
                  </button>
                  <button type="button" onClick={() => contactCustomer("sms")} disabled={Boolean(contacting)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                    <Send className="h-3.5 w-3.5" />SMS
                  </button>
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">{statusLabels[selectedTicket.status] || selectedTicket.status}</span>
                </div>
              </div>
              <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">চ্যাটের প্রেক্ষাপট</p>
                <p className="whitespace-pre-wrap">{selectedTicket.description}</p>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {selectedTicket.assignedToName || selectedTicket.assignedTo?.name
                  ? `দায়িত্বে: ${selectedTicket.assignedToName || selectedTicket.assignedTo?.name}`
                  : "এখনও কেউ দায়িত্ব নেননি — প্রথম উত্তর পাঠালে ticket আপনার নামে assign হবে।"}
              </p>
            </header>
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {(selectedTicket.customerNotes || []).filter((entry) => entry.isVisibleToCustomer !== false).map((entry, index) => {
                const fromCustomer = String(entry.addedBy?._id || entry.addedBy) === String(selectedTicket.customer?._id || selectedTicket.customer);
                return <article key={`${entry._id || index}`} className={`max-w-[90%] rounded-xl px-3 py-2 ${fromCustomer ? "bg-slate-100 text-slate-800" : "ml-auto bg-emerald-100 text-emerald-950"}`}>
                  <p className="mb-1 text-[11px] font-semibold">{fromCustomer ? "কাস্টমার" : "Support"}</p>
                  <p className="whitespace-pre-wrap text-sm">{entry.note}</p>
                  <p className="mt-1 text-right text-[10px] opacity-60">{formatTime(entry.addedAt)}</p>
                </article>;
              })}
            </div>
            {canReply ? (
              <form onSubmit={reply} className="flex gap-2 border-t border-slate-100 p-3">
                <textarea value={message} onChange={(event) => setMessage(event.target.value)} maxLength={1000} rows={2} placeholder="কাস্টমারকে উত্তর লিখুন…" className="min-w-0 flex-1 resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500" />
                <button type="submit" disabled={!message.trim() || sending} className="self-end rounded-lg bg-emerald-600 p-2.5 text-white disabled:opacity-50" aria-label="কাস্টমারকে উত্তর পাঠান">
                  {sending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </button>
              </form>
            ) : <p className="border-t border-slate-100 p-3 text-center text-xs text-slate-500">
              {selectedTicket.assignedTo && !assignedToMe
                ? "এই টিকিট অন্য support কর্মীর দায়িত্বে আছে।"
                : "এই কেসে এখন উত্তর পাঠানো যাচ্ছে না।"}
            </p>}
          </>}
        </div>
      </section>
      <p className="mt-3 text-xs text-slate-500">টিকিটের আপডেট স্বয়ংক্রিয়ভাবে প্রতি ৮ সেকেন্ডে রিফ্রেশ হয়।</p>
    </main>
  );
}
