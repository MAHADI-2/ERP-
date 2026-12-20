export default function SpecsTab({ specs, specifications = [] }) {
  const entriesByLabel = new Map();
  if (Array.isArray(specifications)) {
    specifications.forEach((item) => {
      if (item?.label) entriesByLabel.set(item.label, item.value || "—");
    });
  }
  if (specs && typeof specs === "object") {
    Object.entries(specs).forEach(([label, value]) => {
      if (!entriesByLabel.has(label)) entriesByLabel.set(label, value);
    });
  }
  const entries = [...entriesByLabel.entries()];
  if (!entries.length) {
    return <p className="text-slate-500 text-sm py-4">No specifications available.</p>;
  }
  return (
    <div className="overflow-x-auto border border-slate-200 rounded-lg">
      <table className="w-full text-left text-sm border-collapse">
        <thead>
          <tr className="bg-slate-50">
            <th className="px-4 py-3 font-semibold text-slate-900 border-b border-slate-200">Attribute</th>
            <th className="px-4 py-3 font-semibold text-slate-900 border-b border-slate-200">Value</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(([key, value]) => (
            <tr key={key} className="border-b border-slate-100">
              <td className="px-4 py-3 font-medium text-slate-700">{key}</td>
              <td className="px-4 py-3 text-slate-600">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
