import StarPicker, { StarRating } from "./StarPicker";

export default function ReviewsTab({
  product,
  reviews,
  reviewsLoading,
  reviewsError,
  reviewSubmitMsg,
  reviewForm,
  onChangeReviewForm,
  onSetRating,
  onSubmitReview,
  token,
}) {
  const avg = product?.ratingAvg || 0;
  const count = product?.ratingCount || 0;

  if (reviewsLoading) return <p className="text-center py-6 text-slate-500">Loading reviews...</p>;
  if (reviewsError) return <p className="text-center py-6 text-red-600">{reviewsError}</p>;

  return (
    <div className="space-y-4">
      {/* Header / distribution */}
      <div className="border border-slate-200 rounded-lg p-4 bg-white">
        <div className="flex items-baseline gap-2 mb-3">
          <span className="text-2xl font-bold text-slate-900">{avg.toFixed(1)}</span>
          <span className="text-sm text-slate-500">({count} reviews)</span>
        </div>
        <div className="flex items-center gap-1 mb-3">
          <StarRating rating={avg} className="text-yellow-400" />
        </div>
        <div className="grid grid-cols-5 gap-1 text-xs">
          {[5, 4, 3, 2, 1].map((star) => {
            const dist = product?.ratingDistribution;
            return (
              <div key={star} className="flex flex-col items-center">
                <span className="text-slate-500">{star}</span>
                <div className="w-full bg-slate-200 rounded h-1.5 mt-0.5">
                  <div
                    className="bg-emerald-500 h-full rounded"
                    style={{ width: dist ? Math.min((dist[star] / Math.max(count, 1)) * 100, 100) : 0 }}
                  />
                </div>
                <span className="text-[10px] text-slate-400 mt-0.5">{dist ? dist[star] : 0}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Reviews list */}
      {reviews.length ? (
        <div className="space-y-3">
          {reviews.map((r) => (
            <div key={r._id} className="border border-slate-200 rounded-lg p-3 bg-white">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-800">{r.user?.name || r.name || "Anonymous"}</p>
                  <div className="flex items-center gap-1 mt-0.5">
                    <StarRating rating={r.rating} className="text-yellow-400" />
                    {r.isVerifiedPurchase && (
                      <span className="text-[10px] bg-emerald-100 text-emerald-700 rounded px-1.5 py-0.5 font-bold">
                        Verified Purchase
                      </span>
                    )}
                  </div>
                </div>
                {r.title && <p className="text-sm font-bold text-slate-700">{r.title}</p>}
              </div>
              {r.comment && <p className="mt-1.5 text-sm text-slate-700 whitespace-pre-line">{r.comment}</p>}
              <p className="mt-2 text-xs text-slate-400">
                {new Date(r.createdAt).toLocaleDateString()}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-center py-6 text-slate-500">No reviews given yet.</p>
      )}

      {/* Review form */}
      {!token ? (
        <p className="text-center py-6 text-red-600">Please login first to submit a review.</p>
      ) : (
        <div className="border-t pt-4">
          <h4 className="text-sm font-bold text-slate-900 mb-3">Write a Review</h4>
          <form onSubmit={onSubmitReview} className="space-y-2">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Your Rating</label>
              <StarPicker value={reviewForm.rating} onChange={onSetRating} />
            </div>
            <input
              type="text"
              placeholder="Review title"
              value={reviewForm.title}
              onChange={(e) => onChangeReviewForm("title", e.target.value)}
              className="w-full border border-slate-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
            />
            <textarea
              placeholder="Write your review"
              value={reviewForm.comment}
              onChange={(e) => onChangeReviewForm("comment", e.target.value)}
              rows={3}
              className="w-full border border-slate-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={reviewForm.rating < 1 || reviewsLoading}
              className="w-full bg-emerald-500 text-white py-2 rounded font-semibold hover:bg-emerald-600 disabled:opacity-70"
            >
              Submit Review
            </button>
          </form>
          {reviewSubmitMsg && (
            <p className={`text-sm mt-2 ${reviewSubmitMsg.type === "error" ? "text-red-600" : "text-emerald-600"}`}>
              {reviewSubmitMsg.text}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
