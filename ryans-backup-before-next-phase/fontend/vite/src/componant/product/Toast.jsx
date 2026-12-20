export default function Toast({ message, type = "success" }) {
  if (!message) return null;
  const bg = type === "error" ? "bg-red-600" : "bg-emerald-500";
  return (
    <div className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-lg text-white text-sm font-medium shadow-xl border border-white/20 ${bg}`}>
      {message}
    </div>
  );
}
