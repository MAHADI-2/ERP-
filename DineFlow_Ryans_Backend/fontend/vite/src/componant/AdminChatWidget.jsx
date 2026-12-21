import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { MessageCircle, Send, X, Clock, Info } from "lucide-react";
import API from "../services/api";
import { useAuth } from "../context/AuthContext";

export default function AdminChatWidget({ sidebarOpen = false }) {
  const navigate = useNavigate();
  const { userInfo } = useAuth();
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [briefingStarted, setBriefingStarted] = useState(false);

  const role = userInfo?.role || "";
  const roleLabelMap = {
    admin: "Admin",
    "business-owner": "Business Owner",
    "operations-manager": "Operations Manager",
    accountant: "Accountant",
  };
  const roleLabel = roleLabelMap[role] || "Staff";

  const ask = async (question, showQuestion = true) => {
    if (!question || sending) return;
    if (showQuestion) setMessages((current) => [...current, { role: "user", text: question }]);
    setPrompt("");
    setSending(true);
    setError("");
    try {
      const response = await API.post("/assistant/chat", { prompt: question });
      const data = response.data?.data || {};
      setMessages((current) => [...current, {
        role: "assistant",
        text: data.answer || "No answer returned.",
        actions: data.actions || [],
        dateRange: data.facts?.dateRange || null,
      }]);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Assistant request failed.");
      if (!showQuestion) setBriefingStarted(false);
    } finally {
      setSending(false);
    }
  };

  const toggleOpen = () => {
    const shouldOpen = !open;
    setOpen(shouldOpen);
    if (shouldOpen && !briefingStarted) {
      setBriefingStarted(true);
      ask("What should I prioritize today?", false);
    }
  };

  const send = (event) => {
    event.preventDefault();
    ask(prompt.trim());
  };

  const formatDateRange = (range) => {
    if (!range) return "";
    const labels = { today: "আজ / today", yesterday: "গতকাল / yesterday", "this month": "এই মাস / this month" };
    return labels[range] || range;
  };

  return (
    <div className="fixed bottom-5 right-5 left-5 z-40">
      {open && <section className="mb-3 flex h-[calc(100dvh-100px)] w-full max-w-[min(26rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl mx-auto">
        <header className="flex items-center justify-between bg-slate-900 px-4 py-3 text-white"><div className="flex items-center gap-2"><MessageCircle className="h-4 w-4" /><div><h2 className="text-sm font-semibold">ERP Assistant</h2><p className="text-xs text-slate-300">{roleLabel} scope · read-only ERP data</p></div></div><button type="button" onClick={() => setOpen(false)} aria-label="Close assistant"><X className="h-4 w-4" /></button></header>
        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          {!messages.length && !sending && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
            Ask about sales, profit, orders, stock, COD, expenses, dues in Bangla, English or Banglish. Example: "আজকের বিক্রি কত?", "yesterday profit", "monthly stock".
          </p>}
          {messages.map((message, index) => <div key={`${index}-${message.role}`} className={`max-w-[95%] ${message.role === "user" ? "ml-auto" : ""}`}>
            <p className={`whitespace-pre-wrap rounded-xl px-3 py-2 text-sm ${message.role === "user" ? "ml-auto bg-emerald-600 text-white" : "bg-slate-100 text-slate-800"}`}>{message.text}</p>
            {message.dateRange && message.role !== "user" && <p className="text-[10px] text-slate-400 mt-1">{formatDateRange(message.dateRange)}</p>}
            {message.actions?.length > 0 && <div className="mt-2 flex flex-wrap gap-2">
              {message.actions.map((action) => <button key={action.to} type="button" onClick={() => { navigate(action.to); setOpen(false); }} className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">{action.label}</button>)}
            </div>}
          </div>)}
          {sending && <p className="text-xs text-slate-500">Checking ERP records…</p>}
          {error && <p role="alert" className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{error}</p>}
        </div>
        <form onSubmit={send} className="flex gap-2 border-t border-slate-100 p-3">
          <input value={prompt} onChange={(event) => setPrompt(event.target.value)} maxLength={500} placeholder="Ask a business question…" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500" />
          <button type="submit" disabled={!prompt.trim() || sending} aria-label="Send message" className="rounded-lg bg-emerald-600 p-2 text-white disabled:opacity-50"><Send className="h-4 w-4" /></button>
        </form>
      </section>}
      <button type="button" onClick={toggleOpen} aria-label={open ? "Close assistant" : "Open assistant"} className={`ml-auto flex h-11 w-11 md:h-12 md:w-12 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg hover:bg-emerald-700 pb-[env(safe-area-inset-bottom)] ${open || sidebarOpen ? "hidden" : ""}`}>
        <MessageCircle className="h-5 w-5" />
      </button>
    </div>
  );
}
