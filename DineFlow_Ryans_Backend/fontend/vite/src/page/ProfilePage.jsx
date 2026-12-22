import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import API from "../services/api";
import { useAuth } from "../context/AuthContext";
import { User, UserCircle, RefreshCw, Upload, Mail, Phone, Trash2, MapPin, Building2, MessageCircle, Clock } from "lucide-react";
import Toast from "../componant/product/Toast";

const resolveImage = (url) => {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  const base = import.meta.env.VITE_API_BASE_URL;
  const origin = base ? base.replace(/\/api\/v1.*$/, "") : "";
  return origin ? `${origin}${url}` : url;
};

const addressFromUser = (user) => {
  const address = user?.addresses?.find((item) => item.isDefault) || user?.addresses?.[0] || {};
  return {
    id: address._id || "",
    label: address.label === "Office" ? "Office" : "Home",
    division: address.division || address.area || "",
    district: address.district || address.city || "",
    address: address.address || "",
  };
};

export default function ProfilePage() {
  const { userInfo, logout, updateUser } = useAuth();
  const navigate = useNavigate();
  const authToken = userInfo?.token;
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState({ id: "", label: "Home", division: "", district: "", address: "" });

  const [myQuestions, setMyQuestions] = useState([]);
  const [myQuestionsLoading, setMyQuestionsLoading] = useState(false);

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const applyUser = useCallback((nextUser) => {
    setUser(nextUser);
    setName(nextUser.name || "");
    setPhone(nextUser.phone || "");
    setAddress(addressFromUser(nextUser));
    updateUser(nextUser);
  }, [updateUser]);

  const fetchMe = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await API.get("/auth/me");
      applyUser(res.data.data || {});
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to load profile");
    } finally {
      setLoading(false);
    }
  }, [applyUser]);

  const fetchMyQuestions = useCallback(async () => {
    if (!authToken) return;
    setMyQuestionsLoading(true);
    try {
      const res = await API.get("/questions/my");
      setMyQuestions(res.data.questions || []);
    } catch {
      setMyQuestions([]);
    } finally {
      setMyQuestionsLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    if (!authToken) {
      navigate("/login");
      return;
    }
    fetchMe();
    fetchMyQuestions();
  }, [authToken, navigate, fetchMe, fetchMyQuestions]);

  const handleUpdate = async (event) => {
    event.preventDefault();
    setError("");
    const hasAddress = address.division.trim() || address.district.trim() || address.address.trim();
    if (hasAddress && (!address.division.trim() || !address.district.trim() || !address.address.trim())) {
      setError("Complete the division, district, and detailed address to save your profile address.");
      return;
    }
    setSaving(true);
    try {
      const profileResponse = await API.put("/auth/me", { name, phone });
      let updatedUser = profileResponse.data.data || {};
      if (hasAddress) {
        const addressPayload = {
          label: address.label,
          division: address.division.trim(),
          district: address.district.trim(),
          city: address.district.trim(),
          address: address.address.trim(),
          isDefault: true,
        };
        const saved = address.id
          ? await API.put(`/auth/addresses/${address.id}`, addressPayload)
          : await API.post("/auth/addresses", addressPayload);
        updatedUser = { ...updatedUser, addresses: saved.data.data || [] };
      }
      applyUser(updatedUser);
      showToast("Profile updated");
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to update profile");
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (event) => {
    setError("");
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("avatar", file);
      const res = await API.post("/auth/me/avatar", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      applyUser(res.data.data || {});
      showToast("Profile picture updated");
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to upload avatar");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-slate-600">Loading profile...</p>
      </div>
    );
  }

  if (error && !user) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <UserCircle className="mx-auto mb-3 h-8 w-8 text-rose-500" />
        <p className="text-slate-600">{error || "Profile not available"}</p>
        <button onClick={fetchMe} className="mt-4 rounded-lg bg-emerald-600 px-5 py-2 text-white hover:bg-emerald-700">Try again</button>
      </div>
    );
  }

  const avatarUrl = resolveImage(user?.avatar);
  const inputClass = "mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100";

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-4xl">
        {toast && <Toast message={toast.msg} type={toast.type} />}
        <div className="mb-6">
          <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Account</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">My Profile</h1>
          <p className="mt-2 text-sm text-slate-500">Manage your personal information and preferred delivery address.</p>
        </div>

        <form onSubmit={handleUpdate} className="space-y-6">
          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="mb-7 flex flex-col items-center text-center">
              <div className="relative mb-3 h-28 w-28">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Profile" className="h-full w-full rounded-full border-4 border-emerald-100 bg-slate-100 object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center rounded-full border-4 border-emerald-100 bg-slate-100">
                    <UserCircle className="h-14 w-14 text-slate-400" />
                  </div>
                )}
                <label className="absolute bottom-0 right-0 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-white shadow transition hover:bg-emerald-700" aria-label="Upload profile picture">
                  <Upload className="h-4 w-4" />
                  <input type="file" accept="image/*" className="sr-only" onChange={handleAvatarUpload} disabled={uploading} />
                </label>
              </div>
              <p className="text-sm font-semibold text-slate-800">{uploading ? "Uploading picture..." : "Profile picture"}</p>
              <p className="mt-1 text-xs text-slate-500">JPG, PNG or WEBP · max 5 MB</p>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block text-sm font-medium text-slate-700">
                Full name
                <span className="relative mt-1.5 block">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input className={`${inputClass} pl-10`} value={name} onChange={(event) => setName(event.target.value)} required autoComplete="name" />
                </span>
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Email address
                <span className="relative mt-1.5 block">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input className={`${inputClass} cursor-not-allowed bg-slate-50 pl-10 text-slate-500`} type="email" value={user?.email || ""} readOnly aria-readonly="true" />
                </span>
              </label>
              <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
                Phone number
                <span className="relative mt-1.5 block">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input className={`${inputClass} pl-10`} type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" />
                </span>
              </label>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="mb-5">
              <h2 className="text-lg font-bold text-slate-900">Preferred delivery address</h2>
              <p className="mt-1 text-sm text-slate-500">Save an address to fill checkout details in one click.</p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block text-sm font-medium text-slate-700">
                Address type
                <select className={inputClass} value={address.label} onChange={(event) => setAddress((current) => ({ ...current, label: event.target.value }))}>
                  <option>Home</option>
                  <option>Office</option>
                </select>
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Division
                <span className="relative mt-1.5 block">
                  <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input className={`${inputClass} pl-10`} value={address.division} onChange={(event) => setAddress((current) => ({ ...current, division: event.target.value }))} autoComplete="address-level1" />
                </span>
              </label>
              <label className="block text-sm font-medium text-slate-700">
                District
                <span className="relative mt-1.5 block">
                  <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input className={`${inputClass} pl-10`} value={address.district} onChange={(event) => setAddress((current) => ({ ...current, district: event.target.value }))} autoComplete="address-level2" />
                </span>
              </label>
              <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
                Detailed address
                <textarea className={inputClass} rows={3} value={address.address} onChange={(event) => setAddress((current) => ({ ...current, address: event.target.value }))} autoComplete="street-address" />
              </label>
            </div>
          </section>

          <button type="submit" disabled={saving || uploading} className="w-full rounded-xl bg-emerald-600 px-5 py-3.5 font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? "Saving changes..." : "Save changes"}
          </button>
        </form>

        <section className="mt-6 flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <User className="h-5 w-5 text-emerald-600" />
            <div>
              <p className="font-semibold text-slate-900">{user?.isVerified ? "Verified account" : "Account"}</p>
              <p className="text-sm text-slate-500">Keep your contact details up to date.</p>
            </div>
          </div>
          <button onClick={() => { logout(); navigate("/login"); }} className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-600 transition hover:bg-rose-50">
            <Trash2 className="h-4 w-4" /> Sign out
          </button>
        </section>

        {/* My Questions */}
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5 text-emerald-600" />
              <h2 className="text-lg font-bold text-slate-900">My Questions</h2>
            </div>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-100`}>
              {myQuestions.length}
            </span>
          </div>
          {myQuestionsLoading && (
            <p className="text-center py-6 text-sm text-slate-500">
              <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> Loading your questions…
            </p>
          )}
          {!myQuestionsLoading && myQuestions.length === 0 && (
            <p className="text-center py-6 text-sm text-slate-500">You haven't asked any questions yet.</p>
          )}
          {!myQuestionsLoading && myQuestions.length > 0 && (
            <div className="space-y-3">
              {myQuestions.map((q) => {
                const statusLabel = { pending: "Pending", answered: "Answered", hidden: "Hidden" }[q.status] || q.status;
                return (
                  <div key={q._id} className="border border-slate-200 rounded-lg p-3 bg-white">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <div>
                        <p className="text-sm font-semibold text-slate-800 whitespace-pre-line break-words">{q.question}</p>
                        <p className="text-xs text-slate-500 mt-1">
                          {q.product && typeof q.product === "object" ? q.product.name : "Product"}{" "}
                          <span className="text-slate-400">•</span>{" "}
                          {new Date(q.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                        q.status === "answered" ? "bg-emerald-50 text-emerald-700 border-emerald-100" :
                        q.status === "hidden" ? "bg-rose-50 text-rose-700 border-rose-100" :
                        "bg-amber-50 text-amber-700 border-amber-100"
                      }`}>
                        {statusLabel}
                      </span>
                    </div>
                    {q.answer && (
                      <div className="mt-2 pt-2 border-t border-slate-100">
                        <p className="text-xs font-bold text-emerald-600 uppercase mb-1">Answered by ECOM Support</p>
                        <p className="text-sm text-emerald-800 bg-emerald-50 rounded p-2 whitespace-pre-line break-words">{q.answer}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
