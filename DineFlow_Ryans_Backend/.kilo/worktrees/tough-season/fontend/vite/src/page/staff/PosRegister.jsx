import { useState } from "react";
import API from "../../services/api";

export default function PosRegister() {
  const [session, setSession] = useState(null);
  const [registerId, setRegisterId] = useState("REG-1");
  const [warehouse, setWarehouse] = useState("");
  const [openingFloat, setOpeningFloat] = useState(0);
  const [items, setItems] = useState([]);
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [closingCounts, setClosingCounts] = useState([
    { denomination: 1000, quantity: 0 }, { denomination: 500, quantity: 0 },
    { denomination: 100, quantity: 0 }, { denomination: 50, quantity: 0 },
    { denomination: 20, quantity: 0 }, { denomination: 10, quantity: 0 },
    { denomination: 5, quantity: 0 }, { denomination: 2, quantity: 0 },
    { denomination: 1, quantity: 0 },
  ]);
  const [lastSale, setLastSale] = useState(null);
  const [customer, setCustomer] = useState({ name: "", phone: "", address: "", city: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const openSession = async () => {
    setError("");
    try {
      const response = await API.post("/pos/sessions/open", { registerId, warehouse, openingFloat: Number(openingFloat) });
      setSession(response.data?.data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to open POS session.");
    }
  };

  const addItem = () => setItems((current) => [...current, { product: "", qty: 1, price: 0 }]);
  const updateItem = (index, field, value) => setItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: field === "qty" || field === "price" ? Number(value) : value } : item));
  const total = items.reduce((sum, item) => sum + Number(item.qty || 0) * Number(item.price || 0), 0);

  const submitSale = async () => {
    setError("");
    setMessage("");
    if (!session?._id) return setError("Open a POS session first.");
    try {
      const response = await API.post("/pos/sales", {
        posSession: session._id,
        posPaymentMethod: paymentMethod,
        items: items.map((item) => ({ product: item.product, qty: item.qty, price: item.price })),
        shippingAddress: { name: customer.name, phone: customer.phone, address: customer.address, city: customer.city || "Dhaka", district: customer.city || "Dhaka", division: "Dhaka" },
      });
      setMessage(`Sale completed: ${response.data?.data?.orderNumber || ""}`);
      setLastSale(response.data?.data);
      setItems([]);
      window.setTimeout(() => window.print(), 100);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to complete POS sale.");
    }
  };

  const closeSession = async () => {
    if (!session?._id) return;
    try {
      const response = await API.post("/pos/sessions/close", {
        sessionId: session._id,
        closingCounts,
        note: "Closed from POS register",
      });
      setMessage(`Session closed. Difference: ${response.data?.data?.closingDifference || 0}`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to close POS session.");
    }
  };

  return (
    <div className="p-4 space-y-4">
      <h1 className="text-xl font-bold">POS Register</h1>
      {message && <p className="text-emerald-700">{message}</p>}
      {error && <p className="text-rose-700">{error}</p>}
      {!session ? (
        <div className="max-w-md space-y-2 rounded border p-3">
          <input placeholder="Register ID" value={registerId} onChange={(event) => setRegisterId(event.target.value)} className="w-full border p-2" />
          <input placeholder="Warehouse ID" value={warehouse} onChange={(event) => setWarehouse(event.target.value)} className="w-full border p-2" />
          <input type="number" min="0" placeholder="Opening float" value={openingFloat} onChange={(event) => setOpeningFloat(event.target.value)} className="w-full border p-2" />
          <button type="button" onClick={openSession} className="rounded bg-emerald-700 px-3 py-2 text-white">Open session</button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="text-sm">Register {session.registerId} · Session {session._id}</div>
          <div className="grid gap-2 md:grid-cols-2">
            <input placeholder="Customer name" value={customer.name} onChange={(event) => setCustomer({ ...customer, name: event.target.value })} className="border p-2" />
            <input placeholder="Customer phone" value={customer.phone} onChange={(event) => setCustomer({ ...customer, phone: event.target.value })} className="border p-2" />
            <input placeholder="Address" value={customer.address} onChange={(event) => setCustomer({ ...customer, address: event.target.value })} className="border p-2" />
            <input placeholder="City" value={customer.city} onChange={(event) => setCustomer({ ...customer, city: event.target.value })} className="border p-2" />
          </div>
          <button type="button" onClick={addItem} className="rounded border px-3 py-2">Add item</button>
          {items.map((item, index) => (
            <div key={index} className="grid gap-2 md:grid-cols-3">
              <input placeholder="Product ID" value={item.product} onChange={(event) => updateItem(index, "product", event.target.value)} className="border p-2" />
              <input type="number" min="1" value={item.qty} onChange={(event) => updateItem(index, "qty", event.target.value)} className="border p-2" />
              <input type="number" min="0" value={item.price} onChange={(event) => updateItem(index, "price", event.target.value)} className="border p-2" />
            </div>
          ))}
          <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} className="border p-2">
            <option>CASH</option><option>CARD</option><option>BKASH</option><option>NAGAD</option>
          </select>
          <div className="font-semibold">Total: {total}</div>
          <button type="button" onClick={submitSale} className="rounded bg-emerald-700 px-3 py-2 text-white">Complete sale & print</button>
          <div className="mt-3 max-w-sm rounded border p-3">
            <label className="block text-sm font-semibold">Cash counted in drawer</label>
            {closingCounts.map((line, index) => (
              <div key={line.denomination} className="mt-1 grid grid-cols-2 gap-2 text-sm">
                <span>{line.denomination} x</span>
                <input type="number" min="0" value={line.quantity} onChange={(event) => setClosingCounts((current) => current.map((count, countIndex) => countIndex === index ? { ...count, quantity: Number(event.target.value) } : count))} className="border p-1" />
              </div>
            ))}
            <button type="button" onClick={closeSession} className="mt-2 rounded border px-3 py-2">Close session</button>
          </div>
        </div>
      )}
      {lastSale && (
        <section className="pos-thermal-print hidden">
          <div>ECOM ERP</div>
          <div>POS RECEIPT</div>
          <div>{lastSale.orderNumber}</div>
          <hr />
          {(lastSale.items || []).map((item, index) => <div key={index}>{item.name || item.product} x{item.qty} = {Number(item.price || 0) * Number(item.qty || 0)}</div>)}
          <hr />
          <div>Total: {lastSale.total}</div>
          <div>Thank you</div>
        </section>
      )}
      <style>{`@media print { body * { visibility: hidden !important; } .pos-thermal-print, .pos-thermal-print * { visibility: visible !important; } .pos-thermal-print { display:block !important; position:absolute; left:0; top:0; width:80mm; font-family:monospace; font-size:12px; } }`}</style>
    </div>
  );
}
