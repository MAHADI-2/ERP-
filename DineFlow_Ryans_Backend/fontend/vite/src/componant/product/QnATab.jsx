export default function QnATab({
  _productId,
  questions,
  questionsLoading,
  questionsError,
  questionSubmitMsg,
  questionForm,
  onChangeQuestionForm,
  onSubmitQuestion,
  token,
}) {
  if (questionsLoading) return <p className="text-center py-6 text-slate-500">Loading questions...</p>;
  if (questionsError) return <p className="text-center py-6 text-red-600">{questionsError}</p>;

  return (
    <div className="space-y-4">
      {questions.length ? (
        <div className="space-y-3">
          {questions.map((q) => (
            <div key={q._id} className="border border-slate-200 rounded-lg p-3 bg-white">
              <p className="text-sm font-semibold text-slate-800 whitespace-pre-line">{q.question}</p>
              {q.answer ? (
                <p className="mt-1.5 text-sm text-emerald-700 bg-emerald-50 rounded p-2 whitespace-pre-line">
                  <span className="font-bold text-xs text-emerald-600 uppercase">Answer:</span>{" "}
                  {q.answer}
                </p>
              ) : null}
              {q.answeredAt && (
                <p className="mt-1.5 text-xs text-slate-400">
                  Answered on {new Date(q.answeredAt).toLocaleDateString()}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-center py-6 text-slate-500">No questions added yet.</p>
      )}

      <div className="border-t pt-4">
        <h4 className="text-sm font-bold text-slate-900 mb-3">Ask a Question</h4>
        <form onSubmit={onSubmitQuestion} className="space-y-2">
          <input
            type="text"
            placeholder="Your name"
            value={questionForm.name}
            onChange={(e) => onChangeQuestionForm("name", e.target.value)}
            className="w-full border border-slate-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
          />
          <textarea
            placeholder="Type your question here"
            value={questionForm.question}
            onChange={(e) => onChangeQuestionForm("question", e.target.value)}
            rows={3}
            className="w-full border border-slate-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
          />
          <p className="text-xs text-slate-500">
            Please don&rsquo;t use any links, &amp;, &lt;, &gt;, $, # symbols
          </p>
          <button
            type="submit"
            disabled={questionsLoading}
            className="w-full bg-emerald-500 text-white py-2 rounded font-semibold hover:bg-emerald-600 disabled:opacity-70"
          >
            {questionLoading ? "Submitting..." : "Submit Question"}
          </button>
          {!token && (
            <p className="text-xs text-red-600 mt-1">Please login first to submit a question.</p>
          )}
        </form>
        {questionSubmitMsg && (
          <p className={`text-sm mt-2 ${questionSubmitMsg.type === "error" ? "text-red-600" : "text-emerald-600"}`}>
            {questionSubmitMsg.text}
          </p>
        )}
        {!token && questions.length === 0 && null}
      </div>
    </div>
  );
}
