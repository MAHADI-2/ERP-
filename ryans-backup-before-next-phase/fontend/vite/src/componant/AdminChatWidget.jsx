import { useState } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import API from "../services/api";

export default function AdminChatWidget() {
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const send = async (event) => {
    event.preventDefault();
    const question = prompt.trim();
    if (!question || sending) return;
    setMessages((current) => [...current, { role: "user", text: question }]);
    setPrompt("");
    setSending(true);
    setError("");
    try {
      const response = await API.post("/assistant/chat", { prompt: question });
      setMessages((current) => [...current, { role: "assistant", text: response.data?.data?.answer || "No answer returned." }]);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Assistant request failed.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {open && <section className="mb-3 flex h-[min(32rem,75vh)] w-[min(23rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <header className="flex items-center justify-between bg-slate-900 px-4 py-3 text-white"><div><h2 className="text-sm font-semibold">DineFlow Assistant</h2><p className="text-xs text-slate-300">Answers from approved business stats</p></div><button type="button" onClick={() => setOpen(false)} aria-label="Close assistant"><X className="h-4 w-4" /></button></header>
        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          {!messages.length && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">Ask about today’s paid sales or another supported business statistic.</p>}
          {messages.map((message, index) => <p key={`${index}-${message.role}`} className={`max-w-[90%] whitespace-pre-wrap rounded-xl px-3 py-2 text-sm ${message.role === "user" ? "ml-auto bg-emerald-600 text-white" : "bg-slate-100 text-slate-800"}`}>{message.text}</p>)}
          {sending && <p className="text-xs text-slate-500">Checking today’s stats…</p>}
          {error && <p role="alert" className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{error}</p>}
        </div>
        <form onSubmit={send} className="flex gap-2 border-t border-slate-100 p-3">
          <input value={prompt} onChange={(event) => setPrompt(event.target.value)} maxLength={500} placeholder="Ask a business question…" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-500" />
          <button type="submit" disabled={!prompt.trim() || sending} aria-label="Send message" className="rounded-lg bg-emerald-600 p-2 text-white disabled:opacity-50"><Send className="h-4 w-4" /></button>
        </form>
      </section>}
      <button type="button" onClick={() => setOpen((value) => !value)} aria-label={open ? "Close assistant" : "Open assistant"} className="ml-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg hover:bg-emerald-700"><MessageCircle className="h-5 w-5" /></button>
    </div>
  );
}
