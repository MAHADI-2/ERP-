import { useState } from "react";
import { Link } from "react-router-dom";
import { Barcode, Printer, X } from "lucide-react";
import API from "../../services/api";
import { code128Bars, qrCodeMatrix } from "../../utils/barcodeEncoding";

function Code128({ value }) {
  let encoded;
  try {
    encoded = code128Bars(value);
  } catch (error) {
    return <span role="alert" className="text-xs text-rose-700">Barcode unavailable: {error.message}</span>;
  }
  const { bars, width } = encoded;
  return (
    <svg aria-label={`Code 128 barcode ${value}`} className="h-8 w-full" viewBox={`-10 0 ${width + 20} 48`} preserveAspectRatio="none">
      {bars.map((bar, index) => <rect key={index} x={bar.x} y="0" width={bar.width} height="48" fill="currentColor" />)}
    </svg>
  );
}

function QRCode({ value }) {
  let matrix;
  try {
    matrix = qrCodeMatrix(value);
  } catch (error) {
    return <span role="status" className="max-w-20 text-[8px] leading-tight text-amber-800">QR unavailable: {error.message}</span>;
  }
  return (
    <svg aria-label={`QR code ${value}`} className="h-12 w-12 shrink-0" viewBox="-4 -4 33 33" shapeRendering="crispEdges">
      <rect x="-4" y="-4" width="33" height="33" fill="white" />
      {matrix.flatMap((row, y) => row.map((dark, x) => (
        dark ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="black" /> : null
      )))}
    </svg>
  );
}

export default function BarcodeLabels() {
  const [value, setValue] = useState("");
  const [items, setItems] = useState([]);
  const [unknown, setUnknown] = useState("");
  const [size, setSize] = useState("a4");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const lookup = async (event) => {
    event.preventDefault();
    const scanned = value.trim();
    if (!scanned) return;
    setLoading(true);
    setError("");
    setUnknown("");
    try {
      const { data } = await API.get(`/products/barcode-lookup?value=${encodeURIComponent(scanned)}`);
      const result = data.data;
      if (!result?.found) {
        setUnknown(result?.value || scanned);
        setValue("");
        return;
      }
      setItems((current) => {
        const key = `${result.type}:${result.item.sku || result.item._id}`;
        const existing = current.find((item) => item.key === key);
        if (existing) return current.map((item) => item.key === key ? { ...item, quantity: item.quantity + 1 } : item);
        return [...current, {
          key,
          type: result.type,
          product: result.product,
          item: result.item,
          barcode: result.item.barcode,
          quantity: 1,
        }];
      });
      setValue("");
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to look up this barcode.");
    } finally {
      setLoading(false);
    }
  };

  const assignBarcode = async (entry) => {
    setError("");
    try {
      const body = entry.type === "variant" ? { variantSku: entry.item.sku } : {};
      const { data } = await API.post(`/products/${entry.product._id}/barcode`, body);
      setItems((current) => current.map((item) => item.key === entry.key
        ? { ...item, barcode: data.data.barcode, item: { ...item.item, barcode: data.data.barcode } }
        : item));
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to assign a barcode.");
    }
  };

  const removeItem = (key) => setItems((current) => current.filter((item) => item.key !== key));

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="no-print mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><Barcode className="h-6 w-6" /> Barcode & QR labels</h1>
        <p className="mt-1 text-sm text-slate-600">Scan or type a product/variant barcode or SKU, then print single or bulk labels.</p>
        <form className="mt-4 flex flex-col gap-2 sm:flex-row" onSubmit={lookup}>
          <input
            autoFocus
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2"
            placeholder="Scan barcode or enter SKU"
            aria-label="Scan barcode or enter SKU"
          />
          <button disabled={loading} className="rounded-lg bg-emerald-700 px-5 py-2 font-semibold text-white disabled:opacity-60">
            {loading ? "Looking up..." : "Add label"}
          </button>
        </form>
        {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        {unknown && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            No product or variant matches <strong>{unknown}</strong>.{" "}
            <Link className="font-semibold underline" to={`/staff/products?barcode=${encodeURIComponent(unknown)}`}>
              Create a product with this barcode
            </Link>
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="text-sm font-medium text-slate-700" htmlFor="label-size">Print layout</label>
          <select id="label-size" value={size} onChange={(event) => setSize(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="a4">A4 label sheet</option>
            <option value="small">40 × 25 mm labels</option>
          </select>
          <button type="button" onClick={() => window.print()} disabled={!items.length} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            <Printer className="h-4 w-4" /> Print {items.reduce((count, item) => count + item.quantity, 0)} labels
          </button>
        </div>
      </div>

      <section className={`barcode-print-area ${size === "small" ? "label-40x25" : "label-a4"}`} aria-label="Labels to print">
        {items.length === 0 ? (
          <p className="no-print rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">Scan a barcode or SKU to add labels. Scanning the same item again increases its print quantity.</p>
        ) : items.map((entry) => Array.from({ length: entry.quantity }, (_, index) => (
          <article className="barcode-label" key={`${entry.key}-${index}`}>
            <div className="label-heading">
              <strong>{entry.item.name || entry.product.name}</strong>
              <button type="button" className="no-print" onClick={() => removeItem(entry.key)} aria-label={`Remove ${entry.item.name || entry.product.name}`}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="label-content">
              {entry.barcode ? (
                <div className="barcode-graphic">
                  <Code128 value={entry.barcode} />
                  <span>{entry.barcode}</span>
                </div>
              ) : (
                <button type="button" onClick={() => assignBarcode(entry)} className="no-print rounded border border-amber-300 px-2 py-1 text-xs text-amber-900">
                  Generate and save barcode
                </button>
              )}
              <QRCode value={entry.barcode || entry.item.sku || entry.item._id} />
            </div>
            <small>{entry.item.sku || entry.product.sku || ""}</small>
          </article>
        )))}
      </section>

      <style>{`
        .barcode-print-area { display: grid; gap: 3mm; }
        .barcode-label { box-sizing: border-box; overflow: hidden; border: 1px solid #cbd5e1; border-radius: 2mm; padding: 2mm; background: white; color: #0f172a; }
        .label-heading { display: flex; justify-content: space-between; gap: 2mm; font-size: 9pt; line-height: 1.15; }
        .label-heading strong { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
        .label-content { display: flex; align-items: center; justify-content: space-between; gap: 2mm; margin-top: 1mm; }
        .barcode-graphic { min-width: 0; flex: 1; text-align: center; }
        .barcode-graphic span { font-family: monospace; font-size: 7pt; letter-spacing: .3mm; }
        .barcode-label small { display: block; overflow: hidden; margin-top: .5mm; font-family: monospace; font-size: 6pt; text-overflow: ellipsis; white-space: nowrap; }
        .label-a4 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        .label-a4 .barcode-label { width: 62mm; height: 35mm; }
        .label-40x25 { grid-template-columns: 40mm; gap: 0; page: label; }
        .label-40x25 .barcode-label { width: 40mm; height: 25mm; border-radius: 0; padding: 1mm; }
        .label-40x25 .label-heading { font-size: 6pt; }
        .label-40x25 .barcode-label .label-content { margin-top: .5mm; gap: 1mm; }
        .label-40x25 .barcode-label svg[aria-label^="QR"] { width: 10mm; height: 10mm; }
        .label-40x25 .barcode-graphic span { font-size: 5pt; }
        @media print {
          @page { size: A4; margin: 5mm; }
          @page label { size: 40mm 25mm; margin: 0; }
          body * { visibility: hidden !important; }
          .barcode-print-area, .barcode-print-area * { visibility: visible !important; }
          .barcode-print-area { position: absolute; left: 0; top: 0; width: 200mm; }
          .barcode-print-area .barcode-label { border-color: #94a3b8; break-inside: avoid; page-break-inside: avoid; }
          .barcode-print-area .no-print { display: none !important; }
          .label-40x25 { width: 40mm !important; grid-template-columns: 40mm !important; }
          .label-40x25 .barcode-label { width: 40mm !important; height: 25mm !important; }
          .label-40x25 .barcode-label { page-break-after: always; }
        }
      `}</style>
    </main>
  );
}
