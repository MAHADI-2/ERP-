import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Clipboard,
  Cpu,
  Download,
  HardDrive,
  LoaderCircle,
  Package,
  Plus,
  Printer,
  Share2,
  Trash2,
  Zap,
} from "lucide-react";
import API from "../services/api";
import { useAuth } from "../context/AuthContext";
import ProductImage from "../componant/product/ProductImage";

const pcSlots = [
  { key: "cpu", label: "Processor", required: true },
  { key: "motherboard", label: "Motherboard", required: true },
  { key: "ram", label: "Memory (RAM)", required: true },
  { key: "ssd", label: "Storage (SSD)" },
  { key: "hdd", label: "Hard drive (HDD)" },
  { key: "case", label: "PC case", required: true },
  { key: "keyboard", label: "Keyboard" },
  { key: "mouse", label: "Mouse" },
  { key: "monitor", label: "Monitor" },
  { key: "cooler", label: "CPU cooler" },
  { key: "gpu", label: "Graphics card" },
  { key: "psu", label: "Power supply", required: true },
  { key: "case-fan", label: "Case fan" },
  { key: "ups", label: "UPS" },
  { key: "optical-drive", label: "Optical device" },
  { key: "other", label: "Other component" },
];

const money = (amount = 0) =>
  new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);

const getErrorMessage = (error) =>
  error?.response?.data?.message || error?.message || "Something went wrong. Please try again.";

const getImageUrl = (url) => {
  if (typeof url !== "string" || !url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  const base = import.meta.env.VITE_API_BASE_URL || "";
  const origin = base.replace(/\/api\/v1\/?$/, "");
  return origin ? `${origin}${url.startsWith("/") ? "" : "/"}${url}` : url;
};

const downloadBuild = (filename, payload) => {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};

const safeFilename = (name) =>
  `${String(name || "system-build").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "system-build"}.json`;

const slotsToObject = (slots) =>
  Object.fromEntries(slots.map((slot) => [slot.key, ""]));

function Notice({ notice }) {
  if (!notice?.message) return null;
  const isError = notice.type === "error";
  return (
    <div
      role={isError ? "alert" : "status"}
      className={`mb-5 flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
        isError
          ? "border-rose-200 bg-rose-50 text-rose-800"
          : "border-emerald-200 bg-emerald-50 text-emerald-800"
      }`}
    >
      {isError ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
      <span>{notice.message}</span>
    </div>
  );
}

function BuilderTabs({ builderType }) {
  return (
    <div className="mb-6 flex w-fit gap-1 rounded-xl bg-slate-100 p-1" aria-label="Choose a system builder">
      <Link
        to="/system-builder/pc"
        aria-current={builderType === "pc" ? "page" : undefined}
        className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
          builderType === "pc" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
        }`}
      >
        PC Builder
      </Link>
      <Link
        to="/system-builder/cc"
        aria-current={builderType === "cc" ? "page" : undefined}
        className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
          builderType === "cc" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
        }`}
      >
        CC Camera Builder
      </Link>
    </div>
  );
}

function SummaryCard({ total, children, actions }) {
  return (
    <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-36">
      <h2 className="text-lg font-bold text-slate-900">Build summary</h2>
      <p className="mt-3 text-sm text-slate-500">Estimated total</p>
      <p className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">{money(total)}</p>
      {children}
      <div className="mt-5 grid gap-2">{actions}</div>
    </aside>
  );
}

function SavedBuilds({ type, builds, loading, onLoad, onAddToCart, onDelete, onCopyShare }) {
  const isPc = type === "pc";
  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">My saved builds</h2>
          <p className="text-sm text-slate-500">Reload a saved setup, share it, or add it to your cart.</p>
        </div>
        {loading && <LoaderCircle className="h-5 w-5 animate-spin text-emerald-600" aria-label="Loading saved builds" />}
      </div>
      {!loading && builds.length === 0 && (
        <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">You have no saved builds yet.</p>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {builds.map((build) => (
          <article key={build._id} className="rounded-xl border border-slate-200 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-900">{build.name || (isPc ? "My PC Build" : "My CC Camera System")}</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {build.createdAt ? new Date(build.createdAt).toLocaleDateString() : "Saved build"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onDelete(build._id)}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                aria-label={`Delete ${build.name || "saved build"}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => onLoad(build)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                Load build
              </button>
              <button type="button" onClick={() => onAddToCart(build._id)} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700">
                Add to cart
              </button>
              {build.shareCode && (
                <button type="button" onClick={() => onCopyShare(build.shareCode)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <Clipboard className="h-3.5 w-3.5" />
                  Copy share link
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function useSavedBuilds(type, userInfo, setNotice) {
  const [builds, setBuilds] = useState([]);
  const [loading, setLoading] = useState(false);
  const base = type === "pc" ? "/pc-builder" : "/cc-builder";

  useEffect(() => {
    let active = true;
    if (!userInfo) {
      setBuilds([]);
      setLoading(false);
      return () => { active = false; };
    }

    setLoading(true);
    API.get(`${base}/my`)
      .then(({ data }) => {
        if (active) setBuilds(Array.isArray(data?.data) ? data.data : []);
      })
      .catch((error) => {
        if (active) setNotice({ type: "error", message: `Could not load saved builds: ${getErrorMessage(error)}` });
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [base, setNotice, userInfo]);

  return { builds, setBuilds, loading };
}

function PCBuilder() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [parts, setParts] = useState(() => slotsToObject(pcSlots));
  const [options, setOptions] = useState({});
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [checkResult, setCheckResult] = useState(null);
  const [checking, setChecking] = useState(false);
  const [buildName, setBuildName] = useState("My PC Build");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [checkError, setCheckError] = useState("");
  const checkSequence = useRef(0);
  const partsKey = pcSlots.map(({ key }) => parts[key] || "").join("|");
  const selectedParts = Object.fromEntries(Object.entries(parts).filter(([, productId]) => productId));
  const { builds, setBuilds, loading: loadingBuilds } = useSavedBuilds("pc", userInfo, setNotice);

  useEffect(() => {
    let active = true;
    setLoadingOptions(true);
    Promise.all(pcSlots.map(async ({ key }) => {
      const { data } = await API.post(`/pc-builder/options/${key}`, { parts });
      return [key, Array.isArray(data?.data) ? data.data : []];
    }))
      .then((entries) => {
        if (active) setOptions(Object.fromEntries(entries));
      })
      .catch((error) => {
        if (active) setNotice({ type: "error", message: `Could not load PC parts: ${getErrorMessage(error)}` });
      })
      .finally(() => {
        if (active) setLoadingOptions(false);
      });
    return () => { active = false; };
  }, [partsKey]);

  useEffect(() => {
    const sequence = ++checkSequence.current;
    setChecking(true);
    setCheckError("");
    API.post("/pc-builder/check", { parts })
      .then(({ data }) => {
        if (sequence === checkSequence.current) setCheckResult(data?.data || null);
      })
      .catch((error) => {
        if (sequence === checkSequence.current) setCheckError(`Compatibility check failed: ${getErrorMessage(error)}`);
      })
      .finally(() => {
        if (sequence === checkSequence.current) setChecking(false);
      });
  }, [partsKey]);

  const selectedCount = Object.values(parts).filter(Boolean).length;
  const total = checkResult?.totalPrice ?? 0;
  const updatePart = (slot, productId) => {
    setParts((current) => ({ ...current, [slot]: productId }));
    setNotice(null);
  };

  const persistBuild = async () => {
    if (!userInfo) {
      navigate("/login", { state: { from: location } });
      return null;
    }
    if (!selectedCount) {
      setNotice({ type: "error", message: "Choose at least one component before saving the build." });
      return null;
    }
    const { data } = await API.post("/pc-builder", { name: buildName, parts: selectedParts, isPublic: true });
    const build = data?.data?.build;
    if (!build?._id) throw new Error("The server did not return the saved PC build.");
    setBuilds((current) => [build, ...current.filter((item) => item._id !== build._id)]);
    setNotice({ type: "success", message: "PC build saved. You can reopen or share it below." });
    return build;
  };

  const saveBuild = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await persistBuild();
    } catch (error) {
      setNotice({ type: "error", message: `Could not save this build: ${getErrorMessage(error)}` });
    } finally {
      setSaving(false);
    }
  };

  const addBuildToCart = async (buildId) => {
    if (!userInfo) {
      navigate("/login", { state: { from: location } });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await API.post(`/pc-builder/${buildId}/add-to-cart`);
      navigate("/cart");
    } catch (error) {
      setNotice({ type: "error", message: `Could not add the PC build to cart: ${getErrorMessage(error)}` });
    } finally {
      setSaving(false);
    }
  };

  const addCurrentBuildToCart = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const build = await persistBuild();
      if (!build) return;
      await API.post(`/pc-builder/${build._id}/add-to-cart`);
      navigate("/cart");
    } catch (error) {
      setNotice({ type: "error", message: `Could not add this build to cart: ${getErrorMessage(error)}` });
    } finally {
      setSaving(false);
    }
  };

  const deleteBuild = async (buildId) => {
    try {
      await API.delete(`/pc-builder/${buildId}`);
      setBuilds((current) => current.filter((build) => build._id !== buildId));
      setNotice({ type: "success", message: "Saved build deleted." });
    } catch (error) {
      setNotice({ type: "error", message: `Could not delete the build: ${getErrorMessage(error)}` });
    }
  };

  const loadBuild = (build) => {
    setBuildName(build.name || "My PC Build");
    setParts(Object.fromEntries(pcSlots.map(({ key }) => [key, build.parts?.[key] ? String(build.parts[key]) : ""])));
    setNotice({ type: "success", message: `${build.name || "Saved build"} loaded.` });
  };

  const copyShareLink = async (code) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/system-builder/pc/share/${code}`);
      setNotice({ type: "success", message: "Public share link copied to clipboard." });
    } catch (error) {
      setNotice({ type: "error", message: `Could not copy the share link: ${getErrorMessage(error)}` });
    }
  };

  const shareCurrentBuild = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const build = await persistBuild();
      if (build) await copyShareLink(build.shareCode);
    } catch (error) {
      setNotice({ type: "error", message: `Could not share this build: ${getErrorMessage(error)}` });
    } finally {
      setSaving(false);
    }
  };

  const downloadCurrentBuild = () => {
    downloadBuild(safeFilename(buildName), {
      type: "pc",
      name: buildName,
      parts: selectedParts,
      compatibility: checkResult,
    });
  };

  return (
    <>
      <Notice notice={notice} />
      {checkError && <Notice notice={{ type: "error", message: checkError }} />}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(290px,0.75fr)]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Choose your PC components</h2>
              <p className="mt-1 text-sm text-slate-500">Select parts and check compatibility as you build.</p>
            </div>
            {loadingOptions && <LoaderCircle className="h-5 w-5 animate-spin text-emerald-600" aria-label="Loading PC components" />}
          </div>
          <div className="divide-y divide-slate-100">
            {pcSlots.map((slot, index) => {
              const selected = options[slot.key]?.find((product) => product._id === parts[slot.key]);
              return (
                <div key={slot.key} className="grid gap-3 py-4 sm:grid-cols-[2rem_minmax(8rem,0.7fr)_minmax(16rem,1.5fr)] sm:items-center">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-500">{String(index + 1).padStart(2, "0")}</span>
                  <label htmlFor={`pc-part-${slot.key}`} className="text-sm font-semibold text-slate-800">
                    {slot.label}{slot.required && <span className="ml-1 text-rose-500" aria-label="required">*</span>}
                  </label>
                  <div>
                    <select
                      id={`pc-part-${slot.key}`}
                      value={parts[slot.key]}
                      onChange={(event) => updatePart(slot.key, event.target.value)}
                      disabled={loadingOptions}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-50"
                    >
                      <option value="">{loadingOptions ? "Loading available parts…" : `Choose ${slot.label}`}</option>
                      {(options[slot.key] || []).map((product) => (
                        <option key={product._id} value={product._id} disabled={product.stock < 1}>
                          {product.brand ? `${product.brand} · ` : ""}{product.name} — {money(product.price)}{product.stock < 1 ? " · Out of stock" : ""}
                        </option>
                      ))}
                    </select>
                    {selected && <p className="mt-1.5 text-xs text-slate-500">{selected.stock} in stock · {money(selected.price)}</p>}
                    {!loadingOptions && !(options[slot.key] || []).length && (
                      <p className="mt-1.5 text-xs text-amber-700">No active products are assigned to this builder slot yet.</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <SummaryCard
          total={total}
          actions={
            <>
              <input
                value={buildName}
                onChange={(event) => setBuildName(event.target.value)}
                maxLength={80}
                aria-label="Build name"
                className="mb-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-500"
              />
              <button type="button" onClick={saveBuild} disabled={saving || !selectedCount} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                {saving ? "Working…" : "Save build"}
              </button>
              <button type="button" onClick={downloadCurrentBuild} disabled={!selectedCount} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                <Download className="h-4 w-4" /> Download build
              </button>
              <button type="button" onClick={() => window.print()} disabled={!selectedCount} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                <Printer className="h-4 w-4" /> Print build
              </button>
              <button type="button" onClick={shareCurrentBuild} disabled={saving || !selectedCount} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                <Share2 className="h-4 w-4" /> {saving ? "Working…" : "Share build"}
              </button>
              <button type="button" onClick={addCurrentBuildToCart} disabled={saving || !selectedCount} className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
                Save and add parts to cart
              </button>
            </>
          }
        >
          <div className="mt-4 flex items-center gap-2 text-sm text-slate-600">
            {checking ? <LoaderCircle className="h-4 w-4 animate-spin text-emerald-600" /> : checkResult?.compatible ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertCircle className="h-4 w-4 text-amber-600" />}
            <span>{checking ? "Checking compatibility…" : checkResult?.compatible ? "No compatibility conflicts found" : "Review compatibility notes"}</span>
          </div>
          <p className="mt-2 text-xs text-slate-500">{selectedCount} of {pcSlots.length} components selected</p>
          {!!checkResult?.estimatedWattage && (
            <p className="mt-2 flex items-center gap-2 text-xs text-slate-600">
              <Zap className="h-3.5 w-3.5 text-amber-500" />
              Estimated draw {checkResult.estimatedWattage}W · recommended PSU {checkResult.recommendedPsuWattage}W
            </p>
          )}
          {checkResult?.issues?.length > 0 && (
            <ul className="mt-4 space-y-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-800">
              {checkResult.issues.map((issue) => <li key={issue}>• {issue}</li>)}
            </ul>
          )}
          {checkResult?.warnings?.length > 0 && (
            <ul className="mt-3 space-y-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
              {checkResult.warnings.map((warning) => <li key={warning}>• {warning}</li>)}
            </ul>
          )}
        </SummaryCard>
      </div>
      {!userInfo && <p className="mt-4 text-sm text-slate-500">You can check compatibility without signing in. Sign in to save a build or add it to your cart.</p>}
      <SavedBuilds
        type="pc"
        builds={builds}
        loading={loadingBuilds}
        onLoad={loadBuild}
        onAddToCart={addBuildToCart}
        onDelete={deleteBuild}
        onCopyShare={copyShareLink}
      />
    </>
  );
}

function CCBuilder() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [slots, setSlots] = useState([]);
  const [items, setItems] = useState([]);
  const [options, setOptions] = useState({});
  const [types, setTypes] = useState({});
  const [pendingProducts, setPendingProducts] = useState({});
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [slotErrors, setSlotErrors] = useState({});
  const [checkResult, setCheckResult] = useState(null);
  const [checking, setChecking] = useState(false);
  const [buildName, setBuildName] = useState("My CC Camera System");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const checkSequence = useRef(0);
  const checkKey = JSON.stringify(items.map(({ slot, product, qty }) => ({ slot, product, qty })));
  const { builds, setBuilds, loading: loadingBuilds } = useSavedBuilds("cc", userInfo, setNotice);

  useEffect(() => {
    let active = true;
    const loadSlotsAndOptions = async () => {
      setLoadingSlots(true);
      try {
        const { data } = await API.get("/cc-builder/slots");
        const slotList = Array.isArray(data?.data) ? data.data : [];
        if (!active) return;
        setSlots(slotList);
        const initialTypes = Object.fromEntries(slotList.map((slot) => [slot.key, ""]));
        setTypes(initialTypes);
        const results = await Promise.all(slotList.map(async (slot) => {
          try {
            const response = await API.get(`/cc-builder/options/${slot.key}`);
            return { key: slot.key, products: Array.isArray(response.data?.data) ? response.data.data : [], error: "" };
          } catch (error) {
            return { key: slot.key, products: [], error: getErrorMessage(error) };
          }
        }));
        if (!active) return;
        setOptions(Object.fromEntries(results.map(({ key, products }) => [key, products])));
        setSlotErrors(Object.fromEntries(results.filter((result) => result.error).map(({ key, error }) => [key, error])));
      } catch (error) {
        if (active) setNotice({ type: "error", message: `Could not load camera-system components: ${getErrorMessage(error)}` });
      } finally {
        if (active) setLoadingSlots(false);
      }
    };
    loadSlotsAndOptions();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const sequence = ++checkSequence.current;
    setChecking(true);
    API.post("/cc-builder/check", { items })
      .then(({ data }) => {
        if (sequence === checkSequence.current) setCheckResult(data?.data || null);
      })
      .catch((error) => {
        if (sequence === checkSequence.current) setNotice({ type: "error", message: `Build check failed: ${getErrorMessage(error)}` });
      })
      .finally(() => {
        if (sequence === checkSequence.current) setChecking(false);
      });
  }, [checkKey]);

  const refreshSlotOptions = async (slotKey, type) => {
    setSlotErrors((current) => ({ ...current, [slotKey]: "" }));
    try {
      const { data } = await API.get(`/cc-builder/options/${slotKey}`, { params: type ? { type } : {} });
      setOptions((current) => ({ ...current, [slotKey]: Array.isArray(data?.data) ? data.data : [] }));
    } catch (error) {
      const message = getErrorMessage(error);
      setSlotErrors((current) => ({ ...current, [slotKey]: message }));
      setNotice({ type: "error", message: `Could not load ${slotKey} options: ${message}` });
    }
  };

  const chooseType = (slotKey, type) => {
    setTypes((current) => ({ ...current, [slotKey]: type }));
    setPendingProducts((current) => ({ ...current, [slotKey]: "" }));
    refreshSlotOptions(slotKey, type);
  };

  const addProduct = (slot) => {
    const productId = pendingProducts[slot.key];
    if (!productId) return;
    const product = (options[slot.key] || []).find((option) => option._id === productId);
    if (!product || product.stock < 1) return;
    setItems((current) => {
      if (!slot.multi) {
        return [...current.filter((item) => item.slot !== slot.key), { slot: slot.key, product: productId, qty: 1 }];
      }
      const existing = current.find((item) => item.slot === slot.key && item.product === productId);
      if (existing) {
        return current.map((item) => item === existing ? { ...item, qty: Math.min(item.qty + 1, product.stock) } : item);
      }
      return [...current, { slot: slot.key, product: productId, qty: 1 }];
    });
    setPendingProducts((current) => ({ ...current, [slot.key]: "" }));
    setNotice(null);
  };

  const updateQuantity = (target, qty) => {
    const quantity = Math.max(Number.parseInt(qty, 10) || 1, 1);
    setItems((current) => current.map((item, index) => index === target ? { ...item, qty } : item));
  };

  const removeItem = (target) => setItems((current) => current.filter((_, index) => index !== target));

  const persistBuild = async () => {
    if (!userInfo) {
      navigate("/login", { state: { from: location } });
      return null;
    }
    if (!items.length) {
      setNotice({ type: "error", message: "Add at least one component before saving the system." });
      return null;
    }
    const { data } = await API.post("/cc-builder", { name: buildName, items, isPublic: true });
    const build = data?.data?.build;
    if (!build?._id) throw new Error("The server did not return the saved camera-system build.");
    setBuilds((current) => [build, ...current.filter((item) => item._id !== build._id)]);
    setNotice({ type: "success", message: "Camera system saved. You can reopen or share it below." });
    return build;
  };

  const saveBuild = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await persistBuild();
    } catch (error) {
      setNotice({ type: "error", message: `Could not save this system: ${getErrorMessage(error)}` });
    } finally {
      setSaving(false);
    }
  };

  const addBuildToCart = async (buildId) => {
    if (!userInfo) {
      navigate("/login", { state: { from: location } });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await API.post(`/cc-builder/${buildId}/add-to-cart`);
      navigate("/cart");
    } catch (error) {
      setNotice({ type: "error", message: `Could not add the system to cart: ${getErrorMessage(error)}` });
    } finally {
      setSaving(false);
    }
  };

  const addCurrentBuildToCart = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const build = await persistBuild();
      if (!build) return;
      await API.post(`/cc-builder/${build._id}/add-to-cart`);
      navigate("/cart");
    } catch (error) {
      setNotice({ type: "error", message: `Could not add this system to cart: ${getErrorMessage(error)}` });
    } finally {
      setSaving(false);
    }
  };

  const deleteBuild = async (buildId) => {
    try {
      await API.delete(`/cc-builder/${buildId}`);
      setBuilds((current) => current.filter((build) => build._id !== buildId));
      setNotice({ type: "success", message: "Saved build deleted." });
    } catch (error) {
      setNotice({ type: "error", message: `Could not delete the build: ${getErrorMessage(error)}` });
    }
  };

  const loadBuild = (build) => {
    setBuildName(build.name || "My CC Camera System");
    setItems((build.items || []).map((item) => ({
      slot: item.slot,
      product: String(item.product),
      qty: item.qty || 1,
    })));
    setNotice({ type: "success", message: `${build.name || "Saved camera system"} loaded.` });
  };

  const copyShareLink = async (code) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/system-builder/cc/share/${code}`);
      setNotice({ type: "success", message: "Public share link copied to clipboard." });
    } catch (error) {
      setNotice({ type: "error", message: `Could not copy the share link: ${getErrorMessage(error)}` });
    }
  };

  const shareCurrentBuild = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const build = await persistBuild();
      if (build) await copyShareLink(build.shareCode);
    } catch (error) {
      setNotice({ type: "error", message: `Could not share this system: ${getErrorMessage(error)}` });
    } finally {
      setSaving(false);
    }
  };

  const downloadCurrentBuild = () => {
    downloadBuild(safeFilename(buildName), {
      type: "cc",
      name: buildName,
      items,
      summary: checkResult,
    });
  };

  const total = checkResult?.totalPrice ?? 0;
  const checkedItems = checkResult?.items || [];
  const checkedById = useMemo(() => new Map(checkedItems.map((item) => [String(item._id), item])), [checkResult]);

  return (
    <>
      <Notice notice={notice} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(290px,0.75fr)]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Build a camera security system</h2>
              <p className="mt-1 text-sm text-slate-500">Choose cameras, recording, storage, power and the required accessories.</p>
            </div>
            {loadingSlots && <LoaderCircle className="h-5 w-5 animate-spin text-emerald-600" aria-label="Loading system components" />}
          </div>
          {slots.length === 0 && !loadingSlots ? (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Builder component slots are not available. Please retry after checking the server.</p>
          ) : (
            <div className="space-y-4">
              {slots.map((slot, index) => {
                const selected = items.map((item, itemIndex) => ({ ...item, itemIndex })).filter((item) => item.slot === slot.key);
                return (
                  <article key={slot.key} className="rounded-xl border border-slate-200 p-4">
                    <div className="mb-3 flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-500">{String(index + 1).padStart(2, "0")}</span>
                      <h3 className="text-sm font-semibold text-slate-800">{slot.label}</h3>
                      {slot.multi && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">Multiple</span>}
                    </div>
                    {slot.types?.length > 0 && (
                      <label className="mb-2 block">
                        <span className="mb-1 block text-xs text-slate-500">Component type</span>
                        <select
                          value={types[slot.key] || ""}
                          onChange={(event) => chooseType(slot.key, event.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                        >
                          <option value="">All types</option>
                          {slot.types.map((type) => <option key={type} value={type}>{type.replaceAll("-", " ")}</option>)}
                        </select>
                      </label>
                    )}
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <select
                        value={pendingProducts[slot.key] || ""}
                        onChange={(event) => setPendingProducts((current) => ({ ...current, [slot.key]: event.target.value }))}
                        disabled={loadingSlots}
                        aria-label={`Choose ${slot.label}`}
                        className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"
                      >
                        <option value="">{loadingSlots ? "Loading products…" : `Choose ${slot.label}`}</option>
                        {(options[slot.key] || []).map((product) => (
                          <option key={product._id} value={product._id} disabled={product.stock < 1}>
                            {product.brand ? `${product.brand} · ` : ""}{product.name} — {money(product.price)}{product.stock < 1 ? " · Out of stock" : ""}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => addProduct(slot)}
                        disabled={!pendingProducts[slot.key]}
                        className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Plus className="h-4 w-4" /> Add
                      </button>
                    </div>
                    {slotErrors[slot.key] && <p className="mt-2 text-xs text-rose-700">Could not load options: {slotErrors[slot.key]}</p>}
                    {!slotErrors[slot.key] && !loadingSlots && !(options[slot.key] || []).length && <p className="mt-2 text-xs text-slate-500">No active products are available for this slot.</p>}
                    {selected.length > 0 && (
                      <ul className="mt-3 divide-y divide-slate-100 rounded-lg bg-slate-50 px-3">
                        {selected.map((item) => {
                          const detail = checkedById.get(String(item.product));
                          return (
                            <li key={`${item.product}-${item.itemIndex}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                              <span className="min-w-0 flex-1 truncate font-medium text-slate-700">{detail?.name || "Selected product"} · {money(detail?.unitPrice)}</span>
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  min="1"
                                  max={detail?.stock || 999}
                                  value={item.qty}
                                  aria-label={`Quantity for ${detail?.name || slot.label}`}
                                  onChange={(event) => updateQuantity(item.itemIndex, event.target.value)}
                                  className="w-16 rounded border border-slate-200 px-2 py-1 text-center text-xs"
                                />
                                <button type="button" onClick={() => removeItem(item.itemIndex)} aria-label={`Remove ${detail?.name || slot.label}`} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <SummaryCard
          total={total}
          actions={
            <>
              <input
                value={buildName}
                onChange={(event) => setBuildName(event.target.value)}
                maxLength={80}
                aria-label="Build name"
                className="mb-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-emerald-500"
              />
              <button type="button" onClick={saveBuild} disabled={saving || !items.length} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                {saving ? "Working…" : "Save system"}
              </button>
              <button type="button" onClick={downloadCurrentBuild} disabled={!items.length} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                <Download className="h-4 w-4" /> Download build
              </button>
              <button type="button" onClick={() => window.print()} disabled={!items.length} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                <Printer className="h-4 w-4" /> Print build
              </button>
              <button type="button" onClick={shareCurrentBuild} disabled={saving || !items.length} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                <Share2 className="h-4 w-4" /> {saving ? "Working…" : "Share build"}
              </button>
              <button type="button" onClick={addCurrentBuildToCart} disabled={saving || !items.length} className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
                Save and add to cart
              </button>
            </>
          }
        >
          <div className="mt-4 flex items-center gap-2 text-sm text-slate-600">
            {checking ? <LoaderCircle className="h-4 w-4 animate-spin text-emerald-600" /> : <Package className="h-4 w-4 text-slate-400" />}
            <span>{checking ? "Checking your component list…" : `${checkResult?.cameraCount || 0} camera${checkResult?.cameraCount === 1 ? "" : "s"} selected`}</span>
          </div>
          {checkResult?.warnings?.length > 0 && (
            <ul className="mt-4 space-y-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
              {checkResult.warnings.map((warning) => <li key={warning}>• {warning}</li>)}
            </ul>
          )}
        </SummaryCard>
      </div>
      {!userInfo && <p className="mt-4 text-sm text-slate-500">Sign in to save a system, share it, or add all selected components to your cart.</p>}
      <SavedBuilds
        type="cc"
        builds={builds}
        loading={loadingBuilds}
        onLoad={loadBuild}
        onAddToCart={addBuildToCart}
        onDelete={deleteBuild}
        onCopyShare={copyShareLink}
      />
    </>
  );
}

function SharedBuild({ type, code }) {
  const [build, setBuild] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const base = type === "pc" ? "/pc-builder" : "/cc-builder";
    API.get(`${base}/share/${code}`)
      .then(({ data }) => {
        if (active) setBuild(data?.data || null);
      })
      .catch((requestError) => {
        if (active) setError(`Could not load this shared build: ${getErrorMessage(requestError)}`);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [code, type]);

  if (loading) return <div className="flex items-center gap-2 rounded-xl bg-white p-5 text-sm text-slate-600"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading shared build…</div>;
  if (error || !build) return <Notice notice={{ type: "error", message: error || "This shared build is unavailable." }} />;

  const lines = type === "pc"
    ? Object.entries(build.parts || {}).map(([slot, part]) => ({ slot, ...part, qty: 1, linePrice: part.price }))
    : (build.items || []).map((item) => ({ ...item, linePrice: item.price }));
  const warnings = build.warnings || [];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Shared {type === "pc" ? "PC build" : "camera system"}</p>
          <h2 className="mt-1 text-2xl font-bold text-slate-900">{build.name}</h2>
          {build.builder && <p className="mt-1 text-sm text-slate-500">Created by {build.builder}</p>}
        </div>
        <Link to={`/system-builder/${type}`} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700">Create your own</Link>
      </div>
      {lines.length === 0 ? (
        <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">This build does not contain any components.</p>
      ) : (
        <div className="mt-5 divide-y divide-slate-100">
          {lines.map((item, index) => (
            <div key={`${item.slot}-${item._id || index}`} className="flex items-center gap-3 py-3">
              {item.image && <ProductImage src={getImageUrl(item.image)} alt="" width="48" height="48" lazy={false} />}
              <div className="min-w-0 flex-1">
                <p className="text-xs uppercase text-slate-400">{item.slot}</p>
                <p className="truncate text-sm font-semibold text-slate-800">{item.name}</p>
              </div>
              <p className="text-right text-sm font-semibold text-slate-800">{item.qty > 1 ? `${item.qty} × ` : ""}{money(item.linePrice ?? item.price)}</p>
            </div>
          ))}
        </div>
      )}
      <div className="mt-4 flex justify-between border-t border-slate-200 pt-4 font-bold text-slate-900">
        <span>Estimated total</span><span>{money(build.totalPrice)}</span>
      </div>
      {warnings.length > 0 && <ul className="mt-4 space-y-1 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">{warnings.map((warning) => <li key={warning}>• {warning}</li>)}</ul>}
    </section>
  );
}

export default function SystemBuilder() {
  const { builderType, code } = useParams();
  if (!["pc", "cc"].includes(builderType)) return <Navigate to="/system-builder/pc" replace />;
  const title = builderType === "pc" ? "PC Builder" : "CC Camera System Builder";
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex items-start gap-3">
        <div className="rounded-xl bg-emerald-50 p-3 text-emerald-700">
          {builderType === "pc" ? <Cpu className="h-6 w-6" /> : <HardDrive className="h-6 w-6" />}
        </div>
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">{code ? "Shared build" : title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            {builderType === "pc"
              ? "Choose PC components, check compatibility and power requirements, then save or add your parts to cart."
              : "Assemble a camera security system with cameras, recorder, storage and accessories."}
          </p>
        </div>
      </div>
      {!code && <BuilderTabs builderType={builderType} />}
      {code
        ? <SharedBuild type={builderType} code={code} />
        : builderType === "pc" ? <PCBuilder /> : <CCBuilder />}
    </div>
  );
}
