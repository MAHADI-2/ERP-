import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import API from "../services/api";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const LETTER_COLORS = [
  "border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-100 text-emerald-800 hover:border-emerald-400 hover:from-emerald-100 hover:to-teal-200",
  "border-sky-200 bg-gradient-to-br from-sky-50 to-cyan-100 text-sky-800 hover:border-sky-400 hover:from-sky-100 hover:to-cyan-200",
  "border-violet-200 bg-gradient-to-br from-violet-50 to-fuchsia-100 text-violet-800 hover:border-violet-400 hover:from-violet-100 hover:to-fuchsia-200",
  "border-amber-200 bg-gradient-to-br from-amber-50 to-orange-100 text-amber-800 hover:border-amber-400 hover:from-amber-100 hover:to-orange-200",
  "border-rose-200 bg-gradient-to-br from-rose-50 to-pink-100 text-rose-800 hover:border-rose-400 hover:from-rose-100 hover:to-pink-200",
  "border-indigo-200 bg-gradient-to-br from-indigo-50 to-blue-100 text-indigo-800 hover:border-indigo-400 hover:from-indigo-100 hover:to-blue-200",
];

export default function BrandsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [allBrands, setAllBrands] = useState([]);
  const [topBrands, setTopBrands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [activeLetter, setActiveLetter] = useState("");

  useEffect(() => {
    let active = true;
    const fetchBrands = async () => {
      setLoading(true);
      setError("");
      try {
        const firstPage = await API.get("/brands", {
          params: { limit: 200, page: 1 },
        });
        const pages = firstPage.data.pages || 1;
        const remainingPages = await Promise.all(
          Array.from({ length: Math.max(0, pages - 1) }, (_, index) =>
            API.get("/brands", {
              params: { limit: 200, page: index + 2 },
            })
          )
        );
        const results = [
          ...(firstPage.data.brands || []),
          ...remainingPages.flatMap((page) => page.data.brands || []),
        ].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        if (active) setAllBrands(results);
      } catch (fetchError) {
        if (active) setError(fetchError.response?.data?.message || fetchError.message || "Could not load brands.");
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchBrands();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    API.get("/brands/top")
      .then((response) => setTopBrands(Array.isArray(response.data?.data) ? response.data.data : []))
      .catch((fetchError) => console.error("Could not load top brands:", fetchError));
  }, []);

  const updateSearch = (value) => {
    setSearch(value);
    setActiveLetter("");
    const params = new URLSearchParams(searchParams);
    if (value) params.set("search", value);
    else params.delete("search");
    setSearchParams(params);
  };

  const normalizedSearch = search.trim().toLocaleLowerCase();
  const brands = normalizedSearch
    ? allBrands.filter((brand) => (brand.name || "").toLocaleLowerCase().includes(normalizedSearch))
    : allBrands;

  const grouped = {};
  for (const brand of brands) {
    const initial = (brand.name || "").trim().charAt(0).toUpperCase();
    const letter = LETTERS.includes(initial) ? initial : "#";
    if (!grouped[letter]) grouped[letter] = [];
    grouped[letter].push(brand);
  }

  const jumpTo = (letter) => {
    if (!grouped[letter]?.length) return;
    setActiveLetter(letter);
    document.getElementById(`brand-${letter}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="min-h-screen bg-slate-100 py-5">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <nav className="mb-3 border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
          <Link to="/" className="hover:text-emerald-700">Home</Link>
          <span className="mx-2">&gt;</span>
          <span className="font-medium text-slate-800">Brands</span>
        </nav>

        <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-sm font-bold text-slate-900 sm:text-base">Browse Brands A–Z</h1>
              <p className="mt-0.5 text-xs text-slate-500">Choose a letter to jump to matching brands</p>
            </div>
            {activeLetter && (
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                Showing: {activeLetter}
              </span>
            )}
          </div>

          <div className="mb-4 -mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
            {[...LETTERS, "#"].map((letter, index) => {
              const hasBrands = Boolean(grouped[letter]?.length);
              const selected = activeLetter === letter;
              return (
                <button
                  key={letter}
                  type="button"
                  disabled={!hasBrands}
                  aria-label={`${letter}${hasBrands ? `, ${grouped[letter].length} brands` : ", no brands"}`}
                  aria-pressed={selected}
                  title={hasBrands ? `${grouped[letter].length} brand${grouped[letter].length === 1 ? "" : "s"} starting with ${letter}` : `No brands starting with ${letter}`}
                  onClick={() => jumpTo(letter)}
                  className={`flex h-9 w-9 flex-none items-center justify-center rounded-full border text-sm font-bold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 ${
                    selected
                      ? "scale-110 border-emerald-700 bg-emerald-700 text-white shadow-lg"
                      : hasBrands
                        ? `${LETTER_COLORS[index % LETTER_COLORS.length]} shadow-sm hover:-translate-y-0.5 hover:shadow-md`
                        : "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-300"
                  }`}
                >
                  {letter}
                </button>
              );
            })}
          </div>
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500" />
              Brands available
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-slate-200" />
              No brands
            </span>
            <span className="text-slate-400">Swipe letters sideways on smaller screens</span>
          </div>

          <div className="relative w-full">
            <input
              type="search"
              placeholder="Search Brand"
              value={search}
              onChange={(event) => updateSearch(event.target.value)}
              className="w-full border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear brand search"
                onClick={() => updateSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-lg text-slate-400 hover:text-emerald-700"
              >
                ×
              </button>
            )}
          </div>
        </div>

        {!search && topBrands.length > 0 && (
          <section className="mb-3 border border-slate-200 bg-white p-3">
            <h2 className="mb-2 border-b border-slate-100 pb-2 text-sm font-bold text-slate-800">Top Brands</h2>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
              {topBrands.map((brand) => (
                <Link key={brand._id} to={`/brand/${brand.slug}`} className="text-xs text-slate-700 hover:text-emerald-700 hover:underline">
                  {brand.name}
                </Link>
              ))}
            </div>
          </section>
        )}

        {error ? (
          <div role="alert" className="border border-red-200 bg-white p-6 text-center text-sm text-red-700">{error}</div>
        ) : loading ? (
          <div className="border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">Loading brands...</div>
        ) : brands.length === 0 ? (
          <div className="border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
            No brands found{search ? ` matching "${search}"` : ""}.
          </div>
        ) : (
          <div className="space-y-3">
            {LETTERS.map((letter) => {
              const items = grouped[letter] || [];
              if (!items.length) return null;
              return (
                <section
                  key={letter}
                  id={`brand-${letter}`}
                  className={`scroll-mt-28 rounded-xl border bg-white p-4 shadow-sm transition-all duration-300 ${
                    activeLetter === letter ? "border-emerald-400 ring-2 ring-emerald-100" : "border-slate-200"
                  }`}
                >
                  <h3 className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2 text-sm font-bold text-slate-800">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-sm text-white">{letter}</span>
                    <span className="text-xs font-medium text-slate-400">{items.length} {items.length === 1 ? "brand" : "brands"}</span>
                  </h3>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
                    {items.map((brand) => (
                      <Link key={brand._id} to={`/brand/${brand.slug}`} className="rounded px-1 py-0.5 text-xs text-slate-700 hover:bg-emerald-50 hover:text-emerald-700">
                        {brand.name}
                      </Link>
                    ))}
                  </div>
                </section>
              );
            })}
            {grouped["#"]?.length > 0 && (
              <section id="brand-#" className={`scroll-mt-28 rounded-xl border bg-white p-4 shadow-sm ${activeLetter === "#" ? "border-emerald-400 ring-2 ring-emerald-100" : "border-slate-200"}`}>
                <h3 className="mb-2 border-b border-slate-100 pb-1 text-sm font-bold text-slate-800">#</h3>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
                  {grouped["#"].map((brand) => (
                    <Link key={brand._id} to={`/brand/${brand.slug}`} className="text-xs text-slate-700 hover:text-emerald-700 hover:underline">
                      {brand.name}
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
