import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Barcode, Box, ClipboardList, RefreshCw } from "lucide-react";
import API from "../../services/api";

export default function BarcodeWorkflow({ initialPhase = "pick" }) {
  const [phase, setPhase] = useState(initialPhase);
  const [instructions, setInstructions] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [instruction, setInstruction] = useState(null);
  const [value, setValue] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const instructionItems = Array.isArray(instruction?.items)
    ? instruction.items.filter((item) => item && typeof item === "object")
    : [];

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await API.get("/picking-instructions");
      const items = Array.isArray(data.data?.items) ? data.data.items : [];
      setInstructions(items);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load picking instructions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const selectInstruction = async (id) => {
    setSelectedId(id);
    setInstruction(null);
    setFeedback("");
    setError("");
    if (!id) return;
    try {
      const { data } = await API.get(`/picking-instructions/${id}`);
      setInstruction(data.data);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to open this picking instruction.");
    }
  };

  const scanItem = async (event) => {
    event.preventDefault();
    if (!selectedId || !value.trim()) return;
    setSaving(true);
    setError("");
    setFeedback("");
    try {
      const { data } = await API.post(`/picking-instructions/${selectedId}/scan`, {
        value: value.trim(),
        phase,
      });
      setInstruction(data.data);
      setValue("");
      setFeedback(`Barcode scanned successfully for ${phase}.`);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to process the scanned barcode.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-20 text-center">
        <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-slate-600">Loading picking instructions...</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
          {phase === "pack" ? <Box className="h-6 w-6" /> : <ClipboardList className="h-6 w-6" />}
          Scan {phase === "pack" ? "packing" : "pick"}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Scan barcode/SKU values for the assigned warehouse and record one unit at a time.
        </p>
      </div>

      <div className="mb-5 inline-flex rounded-lg border border-slate-200 bg-white p-1">
        {["pick", "pack"].map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => { setPhase(tab); setFeedback(""); setError(""); }}
            className={`rounded-md px-4 py-2 text-sm font-semibold capitalize ${phase === tab ? "bg-emerald-700 text-white" : "text-slate-600 hover:bg-slate-50"}`}
          >
            {tab}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}
      {feedback && <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{feedback}</p>}

      {instructions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <p className="font-semibold text-slate-700">No picking instructions for your assigned warehouses.</p>
          <button type="button" onClick={load} className="mt-3 text-sm font-semibold text-emerald-700">Refresh</button>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-slate-200 bg-white p-3">
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500" htmlFor="picking-instruction">
              Picking instruction
            </label>
            <select
              id="picking-instruction"
              value={selectedId}
              onChange={(event) => selectInstruction(event.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
            >
              <option value="">Select an instruction</option>
              {instructions.map((item) => (
                <option key={item._id} value={item._id}>
                  {item.orderNumber || item.order?.orderNumber || item._id} — {item.warehouseName || item.warehouse?.name || "Warehouse"}
                </option>
              ))}
            </select>
          </aside>

          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
            {!instruction ? (
              <p className="py-10 text-center text-sm text-slate-500">Select a picking instruction to start scanning.</p>
            ) : (
              <>
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-slate-900">{instruction.orderNumber || instruction.order?.orderNumber || "Picking instruction"}</h2>
                    <p className="text-sm text-slate-500">Status: <span className="font-semibold capitalize">{instruction.status}</span></p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{instruction.warehouseName || instruction.warehouse?.name || "Assigned warehouse"}</span>
                </div>

                {phase === "pack" && instructionItems.some((item) => Number(item.quantityPicked || 0) < Number(item.quantityOrdered)) && (
                  <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                    All units must be picked before packing.
                  </div>
                )}

                <form onSubmit={scanItem} className="mb-5 flex flex-col gap-2 sm:flex-row">
                  <input
                    autoFocus
                    aria-label={`Scan item barcode for ${phase}`}
                    placeholder="Scan barcode or enter SKU and press Enter"
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                    disabled={saving}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5"
                  />
                  <button type="submit" disabled={saving || !value.trim()} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                    <Barcode className="h-4 w-4" /> {saving ? "Scanning..." : `Record ${phase}`}
                  </button>
                </form>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Item</th>
                        <th className="px-4 py-3 text-right">Ordered</th>
                        <th className="px-4 py-3 text-right">Picked</th>
                        <th className="px-4 py-3 text-right">Packed</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {instructionItems.map((item) => (
                        <tr key={`${item.product}-${item.productVariant || "base"}`} className="text-slate-700">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{item.name || item.sku || "Product"}</p>
                            <p className="text-xs text-slate-500">{item.sku || "No SKU"}</p>
                          </td>
                          <td className="px-4 py-3 text-right">{item.quantityOrdered}</td>
                          <td className="px-4 py-3 text-right">{item.quantityPicked}</td>
                          <td className="px-4 py-3 text-right">{item.quantityPacked}</td>
                          <td className="px-4 py-3 capitalize">{item.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
