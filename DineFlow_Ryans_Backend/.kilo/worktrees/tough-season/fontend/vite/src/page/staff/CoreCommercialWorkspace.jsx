import { useEffect, useState } from "react";
import API from "../../services/api";

const emptyDocument = {
  documentType: "quotation",
  customerSnapshot: { name: "", phone: "", email: "" },
  items: [{ product: "", quantity: 1, unitPrice: 0, discount: 0, taxAmount: 0 }],
  validUntil: "",
  notes: "",
};

export default function CoreCommercialWorkspace() {
  const [tab, setTab] = useState("documents");
  const [documents, setDocuments] = useState([]);
  const [serializedItems, setSerializedItems] = useState([]);
  const [document, setDocument] = useState(emptyDocument);
  const [serialForm, setSerialForm] = useState({ product: "", warehouse: "", serialNumbers: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    setError("");
    try {
      const [documentsResponse, serializedResponse] = await Promise.all([
        API.get("/commercial-documents"),
        API.get("/serialized-items"),
      ]);
      setDocuments(documentsResponse.data?.data || []);
      setSerializedItems(serializedResponse.data?.data || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to load core commercial data.");
    }
  };

  useEffect(() => { load(); }, []);

  const createDocument = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      await API.post("/commercial-documents", {
        ...document,
        customerSnapshot: document.customerSnapshot,
        validUntil: document.validUntil || undefined,
      });
      setMessage("Commercial document created.");
      setDocument(emptyDocument);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to create commercial document.");
    }
  };

  const registerSerials = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      await API.post("/serialized-items", {
        product: serialForm.product,
        warehouse: serialForm.warehouse,
        serialNumbers: serialForm.serialNumbers.split(/[\n,]/).map((value) => value.trim()).filter(Boolean),
      });
      setMessage("Serialized items registered.");
      setSerialForm({ product: "", warehouse: "", serialNumbers: "" });
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to register serialized items.");
    }
  };

  return (
    <div className="p-4 space-y-4">
      <h1 className="text-xl font-bold">POS & Commercial Core</h1>
      <div className="flex gap-2">
        <button type="button" onClick={() => setTab("documents")} className="rounded border px-3 py-2">Quotations / Direct Billing</button>
        <button type="button" onClick={() => setTab("serial")} className="rounded border px-3 py-2">Serial / IMEI</button>
      </div>
      {message && <p className="text-sm text-emerald-700">{message}</p>}
      {error && <p className="text-sm text-rose-700">{error}</p>}

      {tab === "documents" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <form onSubmit={createDocument} className="space-y-2 rounded border p-3">
            <select value={document.documentType} onChange={(event) => setDocument({ ...document, documentType: event.target.value })} className="w-full border p-2">
              <option value="quotation">Quotation</option>
              <option value="direct-invoice">Direct Invoice</option>
            </select>
            <input required placeholder="Customer name" value={document.customerSnapshot.name} onChange={(event) => setDocument({ ...document, customerSnapshot: { ...document.customerSnapshot, name: event.target.value } })} className="w-full border p-2" />
            <input placeholder="Phone" value={document.customerSnapshot.phone} onChange={(event) => setDocument({ ...document, customerSnapshot: { ...document.customerSnapshot, phone: event.target.value } })} className="w-full border p-2" />
            <input required placeholder="Product ID" value={document.items[0].product} onChange={(event) => setDocument({ ...document, items: [{ ...document.items[0], product: event.target.value }] })} className="w-full border p-2" />
            <input type="number" min="1" required placeholder="Quantity" value={document.items[0].quantity} onChange={(event) => setDocument({ ...document, items: [{ ...document.items[0], quantity: Number(event.target.value) }] })} className="w-full border p-2" />
            <input type="number" min="0" required placeholder="Unit price" value={document.items[0].unitPrice} onChange={(event) => setDocument({ ...document, items: [{ ...document.items[0], unitPrice: Number(event.target.value) }] })} className="w-full border p-2" />
            {document.documentType === "quotation" && <input type="date" value={document.validUntil} onChange={(event) => setDocument({ ...document, validUntil: event.target.value })} className="w-full border p-2" />}
            <textarea placeholder="Notes" value={document.notes} onChange={(event) => setDocument({ ...document, notes: event.target.value })} className="w-full border p-2" />
            <button className="rounded bg-emerald-700 px-3 py-2 text-white">Create</button>
          </form>
          <div className="rounded border p-3">
            <h2 className="font-semibold">Recent documents</h2>
            {documents.map((item) => <div key={item._id} className="border-b py-2 text-sm">{item.documentNumber} · {item.documentType} · {item.status} · {item.total}</div>)}
          </div>
        </div>
      )}

      {tab === "serial" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <form onSubmit={registerSerials} className="space-y-2 rounded border p-3">
            <input required placeholder="Product ID" value={serialForm.product} onChange={(event) => setSerialForm({ ...serialForm, product: event.target.value })} className="w-full border p-2" />
            <input required placeholder="Warehouse ID" value={serialForm.warehouse} onChange={(event) => setSerialForm({ ...serialForm, warehouse: event.target.value })} className="w-full border p-2" />
            <textarea required placeholder="Serial / IMEI values, comma or line separated" value={serialForm.serialNumbers} onChange={(event) => setSerialForm({ ...serialForm, serialNumbers: event.target.value })} className="h-28 w-full border p-2" />
            <button className="rounded bg-emerald-700 px-3 py-2 text-white">Register</button>
          </form>
          <div className="rounded border p-3">
            <h2 className="font-semibold">Serialized items</h2>
            {serializedItems.map((item) => <div key={item._id} className="border-b py-2 text-sm">{item.serialNumber} · {item.status}</div>)}
          </div>
        </div>
      )}
    </div>
  );
}
