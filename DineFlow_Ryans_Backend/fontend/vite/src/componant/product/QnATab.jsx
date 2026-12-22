import { useState, useCallback } from "react";
import { MessageCircle, Plus, Clock, ShieldAlert, EyeOff, RefreshCw, ThumbsUp, Loader2 } from "lucide-react";

const STATUS_BADGE = {
  pending: "bg-amber-50 text-amber-700 border-amber-100",
  answered: "bg-emerald-50 text-emerald-700 border-emerald-100",
  hidden: "bg-rose-50 text-rose-700 border-rose-100",
};
const STATUS_LABEL = { pending: "Waiting for answer", answered: "Answered", hidden: "Hidden" };

export default function QnATab({
  productId,
  questions = [],
  questionsLoading,
  questionsError,
  questionSubmitMsg,
  questionForm,
  onChangeQuestionForm,
  onSubmitQuestion,
  onAnswer,
  onHide,
  onToggleHelpful,
  answerForm = { answer: "" },
  onChangeAnswerForm,
  answerSubmitMsg,
  user,
  isStaff,
  tabCount = 0,
  onRetry,
}) {
  const [replyingTo, setReplyingTo] = useState(null); // question id being answered
  const [helpfulVoted, setHelpfulVoted] = useState({}); // questionId -> true

  const handleRetry = useCallback(() => { if (onRetry) onRetry(); }, [onRetry]);

  if (questionsLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-12">
        <Loader2 className="w-6 h-6 text-slate-400 animate-spin" />
        <p className="mt-3 text-sm text-slate-500">Loading questions…</p>
      </div>
    );
  }

  if (questionsError) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <ShieldAlert className="w-8 h-8 text-red-500" />
        <p className="mt-3 text-sm text-slate-600">{questionsError}</p>
        <button
          onClick={handleRetry}
          className="mt-4 px-4 py-2 bg-emerald-500 text-white rounded text-sm font-medium hover:bg-emerald-600"
        >
          Retry
        </button>
      </div>
    );
  }

  const answeredCount = questions.filter((q) => q.status === "answered").length;
  const hasQuestions = questions.length > 0;

  const isAsker = (q) => user && q.user && String(q.user) === String(user._id);
  const userVotedHelpful = (q) => helpfulVoted[String(q._id)] === true;

  return (
    <div className="space-y-4">
      {/* Question list */}
      <div className="space-y-3">
        {hasQuestions ? (
          questions.map((q) => {
            const askerBadge = isAsker(q) && q.status === "pending";
            const isAnswered = q.status === "answered";
            const isHidden = q.status === "hidden";
            const showAnswerForm = isStaff && !isAnswered && !isHidden && replyingTo === String(q._id);
            return (
              <div key={q._id} className="border border-slate-200 rounded-lg p-3 bg-white sm:p-4">
                <div className="flex flex-wrap items-start gap-2 mb-1">
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${STATUS_BADGE[q.status] || STATUS_BADGE.pending}`}>
                    {STATUS_LABEL[q.status] || q.status}
                  </span>
                  {askerBadge && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border-blue-100">
                      Your question
                    </span>
                  )}
                  {isHidden && isStaff && (
                    <button
                      onClick={() => onHide && onHide(q._id)}
                      className="text-[10px] text-rose-600 hover:underline font-medium ml-auto"
                    >
                      Unhide
                    </button>
                  )}
                </div>
                <p className="text-sm text-slate-800 whitespace-pre-line break-words">{q.question}</p>
                <p className="text-xs text-slate-500 mt-1">
                  {q.name}{" "}
                  <span className="text-slate-400">•</span>{" "}
                  {new Date(q.createdAt).toLocaleDateString()}
                </p>

                {/* Answer area */}
                {isAnswered ? (
                  <div className="mt-2 pt-2 border-t border-slate-100">
                    <p className="text-xs font-bold text-emerald-600 uppercase mb-1">Answered by ECOM Support</p>
                    <p className="text-sm text-emerald-800 bg-emerald-50 rounded p-2 whitespace-pre-line break-words">
                      {q.answer}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-1">
                      Answered on {new Date(q.answeredAt || q.updatedAt).toLocaleDateString()}
                    </p>
                    <button
                      onClick={() => onToggleHelpful && onToggleHelpful(q._id)}
                      disabled={userVotedHelpful(q)}
                      className="flex items-center gap-1 mt-2 px-3 py-1.5 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded hover:bg-emerald-50 hover:text-emerald-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <ThumbsUp className="w-3 h-3" />
                      <span>Helpful {q.helpfulCount || 0}</span>
                    </button>
                  </div>
                ) : (
                  <>
                    {askerBadge && (
                      <p className="mt-2 text-xs text-slate-500">Your question is waiting for an answer.</p>
                    )}
                    {showAnswerForm && (
                      <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                        <p className="text-xs font-bold text-slate-700 uppercase">Answer this question</p>
                        <textarea
                          value={answerForm.answer || ""}
                          onChange={(e) => onChangeAnswerForm && onChangeAnswerForm("answer", e.target.value)}
                          placeholder="Type your answer…"
                          rows={3}
                          className="w-full border border-slate-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                        />
                        <button
                          onClick={() => onAnswer && onAnswer(q._id)}
                          disabled={!answerForm.answer || !answerForm.answer.trim()}
                          className="w-full bg-emerald-500 text-white py-2 rounded text-sm font-semibold hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          Post Answer
                        </button>
                        {answerSubmitMsg && (
                          <p className={`text-xs mt-1 ${answerSubmitMsg.type === "error" ? "text-red-600" : "text-emerald-600"}`}>
                            {answerSubmitMsg.text}
                          </p>
                        )}
                      </div>
                    )}
                    {!isStaff && !isAnswered && !askerBadge && (
                      <p className="mt-2 text-xs text-slate-400">Waiting for the team to answer.</p>
                    )}
                  </>
                )}
                {isStaff && isHidden && (
                  <p className="mt-2 text-xs text-rose-600">This question has been hidden (spam).</p>
                )}
              </div>
            );
          })
        ) : (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <MessageCircle className="w-8 h-8 text-slate-300" />
            <p className="mt-2 text-sm text-slate-500">No questions yet, be the first to ask</p>
          </div>
        )}
      </div>

      {/* Ask a Question form */}
      <div className="border-t pt-4 space-y-3">
        <h4 className="text-sm font-bold text-slate-900 mb-1">Ask a Question</h4>
        {!user ? (
          <div className="flex flex-col items-center justify-center py-4 text-center sm:py-6">
            <p className="text-sm text-slate-600 mb-3">Log in to ask a question.</p>
            <button
              onClick={() => {
                const url = `/login?returnTo=/product/${productId}`;
                window.location.href = url;
              }}
              className="w-full sm:w-auto px-5 py-2 bg-[#0b132b] text-white rounded-xl text-sm font-medium hover:bg-[#111827]"
            >
              Log in
            </button>
          </div>
        ) : (
          <form onSubmit={onSubmitQuestion} className="space-y-2">
            <textarea
              placeholder="Type your question here (10–500 characters)"
              value={questionForm.question || ""}
              onChange={(e) => onChangeQuestionForm("question", e.target.value)}
              rows={3}
              maxLength={500}
              className="w-full border border-slate-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
            />
            <div className="flex justify-between items-center">
              <span className="text-xs text-slate-500">
                {questionForm.question ? questionForm.question.length : 0}/500
              </span>
              <p className="text-xs text-slate-400 ml-auto">
                No links or symbols (&amp;, &lt;, &gt;, $, #)
              </p>
            </div>
            <button
              type="submit"
              disabled={questionsLoading}
              className="w-full bg-emerald-500 text-white py-2.5 rounded-xl text-sm font-semibold hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {questionsLoading ? <Loader2 className="w-4 h-4 mr-2" /> : "Submit Question"}
            </button>
          </form>
        )}
        {questionSubmitMsg && (
          <p className={`text-sm mt-2 ${questionSubmitMsg.type === "error" ? "text-red-600" : "text-emerald-600"}`}>
            {questionSubmitMsg.text}
          </p>
        )}
      </div>
    </div>
  );
}
