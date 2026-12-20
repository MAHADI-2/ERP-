export default function DetailsTab({ name, shortDescription, description }) {
  const text = shortDescription || description || "";
  if (!text) {
    return <p className="text-slate-500 text-sm py-4">No details available.</p>;
  }
  return (
    <div className="prose prose-sm max-w-none text-slate-700 leading-relaxed">
      <h3 className="text-lg font-bold text-slate-900 mb-2">Features of {name}</h3>
      {text.split("\n").map((line, i) => (
        <p key={i} className="mb-2 whitespace-pre-line">
          {line}
        </p>
      ))}
    </div>
  );
}
