import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useWorkspace } from "../../context/WorkspaceContext";
import { MessageCircle, RefreshCw, Loader2, ArrowUpRight, Trash2, Edit2 } from "lucide-react";

export default function ProductQuestionsPage() {
  const { userInfo, token } = useAuth();
  const { permissions, employee } = useWorkspace();
  const navigate = useNavigate();

  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [filterStatus, setFilterStatus] = useState("pending");
  const [answering, setAnswering] = useState(null);
  const [answerText, setAnswerText] = useState("");
  const [submitMsg, setSubmitMsg] = useState(null);
  const [hiding, setHiding] = useState(null);

  const STAFF_ROLES = ["product-manager", "customer-support-agent", "sales-representative", "admin", "business-owner"];
  const canAnswer = permissions && permissions.includes("qa.answer");
  const canHide = permissions && permissions.includes("qa.moderate");

  const fetchQuestions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await API.get("/questions/admin/all", {
        params: { status: filterStatus, page, limit: 20 },
      });
      setQuestions(res.data.questions || []);
      setTotal(res.data.total || 0);
      setPages(res.data.pages || 1);
      setPendingCount(res.data.pendingCount || 0);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to load questions");
      setQuestions([]);
    } finally {
      setLoading(false);
    }
  }, [filterStatus, page]);

  useEffect(() => {
    if (canAnswer || canHide) fetchQuestions();
  }, [fetchQuestions, canAnswer, canHide]);

  const onAnswer = async (id) => {
    if (!token) return;
    if (!answerText.trim()) { setSubmitMsg({ type: "error", text: "Answer is required" }); return; }
    setAnswering(id);
    setSubmitMsg(null);
    try {
      await API.patch(`/questions/${id}/answer`, { answer: answerText.trim() });
      setSubmitMsg({ type: "success", text: "Answer posted" });
      setAnswerText("");
      setAnswering(null);
      fetchQuestions();
    } catch (err) {
      setSubmitMsg({ type: "error", text: err.response?.data?.message || err.message || "Failed to post answer" });
      setAnswering(null);
    }
  };

  const onHide = async (id) => {
    if (!token || !canHide) return;
    setHiding(id);
    try {
      await API.patch(`/questions/${id}/hide`);
      setSubmitMsg({ type: "success", text: "Question hidden" });
      fetchQuestions();
    } catch (err) {
      setSubmitMsg({ type: "error", text: err.response?.data?.message || err.message || "Failed to hide question" });
    } finally {
      setHiding(null);
    }
  };

  const statusLabel = (s) => ({ pending: "Pending", answered: "Answered", hidden: "Hidden" }[s] || s);
  const statusClass = (s) => ({
    pending: "bg-amber-50 text-amber-700 border-amber-100",
    answered: "bg-emerald-50 text-emerald-700 border-emerald-100",
    hidden: "bg-rose-50 text-rose-700 border-rose-100",
  }[s] || "bg-slate-50 text-slate-700 border-slate-100");

  if (!canAnswer && !canHide) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <p className="text-red-600">You do not have permission to manage product questions.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-6">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Product Questions</h1>
            <p className="text-slate-600 text-sm">Answer customer questions about products.</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold px-2 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
              {pendingCount} pending
            </span>
          </div>
        </div>

        {submitMsg && (
          <p className={`mb-4 text-sm ${submitMsg.type === "error" ? "text-red-600" : "text-emerald-600"}`}>
            {submitMsg.text}
          </p>
        )}

        {error && (
          <div className="mb-4 p-3 rounded bg-rose-50 text-rose-700 text-sm border border-rose-100">
            {error}
            <button onClick={fetchQuestions} className="ml-3 text-xs underline">Retry</button>
          </div>
        )}

        {/* Filters */}
        <div className="flex gap-2 mb-4">
          {["pending", "answered", "hidden"].map((s) => (
            <button
              key={s}
              onClick={() => { setFilterStatus(s); setPage(1); }}
              className={`px-3 py-1.5 rounded text-xs font-medium border transition ${
                filterStatus === s
                  ? "bg-emerald-600 text-white border-emerald-600"
                  : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
              }`}
            >
              {statusLabel(s)}
            </button>
          ))}
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-12">
            <Loader2 className="w-6 h-6 text-slate-400 animate-spin" />
            <p className="mt-3 text-sm text-slate-500">Loading questions…</p>
          </div>
        )}

        {!loading && questions.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <MessageCircle className="w-8 h-8 text-slate-300" />
            <p className="mt-2 text-sm text-slate-500">No {filterStatus} questions.</p>
          </div>
        )}

        {/* Question list */}
        {!loading && questions.length > 0 && (
          <div className="space-y-3">
            {questions.map((q) => {
              const productName = q.product && typeof q.product === "object" ? q.product.name : "Product";
              const productSlug = q.product && typeof q.product === "object" ? q.product.slug : "";
              const isAnsweringMe = answering === String(q._id);
              const isHidingMe = hiding === String(q._id);
              return (
                <div key={q._id} className="border border-slate-200 rounded-lg p-3 bg-white sm:p-4">
                  <div className="flex flex-wrap items-start gap-2 mb-2">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${statusClass(q.status)}`}>
                      {statusLabel(q.status)}
                    </span>
                    <span className="text-xs text-slate-500">{new Date(q.createdAt).toLocaleDateString()}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-800 whitespace-pre-line break-words">
                    {q.name}: {q.question}
                  </p>
                  {productSlug && (
                    <p className="text-xs text-slate-500 mt-1">
                      Product: <Link to={`/product/${productSlug}`} className="text-emerald-600 hover:underline">{productName}</Link>
                    </p>
                  )}
                  {q.answer && (
                    <div className="mt-2 pt-2 border-t border-slate-100">
                      <p className="text-xs font-bold text-emerald-600 uppercase mb-1">Answered by ECOM Support</p>
                      <p className="text-sm text-emerald-800 bg-emerald-50 rounded p-2 whitespace-pre-line break-words">
                        {q.answer}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-1">
                        Answered on {new Date(q.answeredAt || q.updatedAt).toLocaleDateString()}
                      </p>
                    </div>
                  )}
                  {q.status === "pending" && canAnswer && (
                    <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                      <textarea
                        value={answering === String(q._id) ? answerText : ""}
                        onChange={(e) => { if (answering === String(q._id)) setAnswerText(e.target.value); }}
                        placeholder="Type your answer…"
                        rows={2}
                        className="w-full border border-slate-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                      />
                      <div className="flex gap-2">
                        <button
                          onClick={() => onAnswer(q._id)}
                          disabled={isAnsweringMe || !answerText.trim()}
                          className="flex-1 bg-emerald-500 text-white py-2 rounded text-sm font-semibold hover:bg-emerald-600 disabled:opacity-50"
                        >
                          {isAnsweringMe ? <Loader2 className="w-4 h-4" /> : ""} Post
                        </button>
                        <button
                          onClick={() => setAnswering(null)}
                          className="px-3 py-2 text-slate-500 hover:text-slate-700 text-sm"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                  {q.status === "pending" && canHide && (
                    <button
                      onClick={() => onHide(q._id)}
                      disabled={isHidingMe}
                      className="text-xs text-rose-600 hover:underline font-medium mt-2"
                    >
                      {isHidingMe ? <Loader2 className="w-3 h-3 inline" /> : ""} Hide (spam)
                    </button>
                  )}
                  {q.status === "hidden" && canHide && (
                    <button
                      onClick={() => onAnswer(q._id)}
                      className="text-xs text-emerald-600 hover:underline font-medium mt-2"
                    >
                      Restore / Answer
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {!loading && pages > 1 && (
          <div className="mt-6 flex items-center justify-between text-sm text-slate-600">
            <span>Page {page} of {pages} ({total} questions)</span>
            <div className="flex gap-1">
              <button
                onClick={() => page > 1 && setPage(page - 1)}
                disabled={page === 1}
                className="px-2 py-1 rounded border border-slate-200 text-slate-600 disabled:opacity-50"
              >
                Prev
              </button>
              <button
                onClick={() => page < pages && setPage(page + 1)}
                disabled={page === pages}
                className="px-2 py-1 rounded border border-slate-200 text-slate-600 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
