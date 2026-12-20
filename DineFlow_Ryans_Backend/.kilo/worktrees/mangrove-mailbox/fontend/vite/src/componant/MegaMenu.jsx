import { useState, useRef, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import MegaMenuFlyout from "./MegaMenuFlyout";

const buildRows = (node) => {
  const rows = [];
  if (node.brands?.length) {
    rows.push({ type: "brand-heading", name: "Brands" });
    for (const brand of node.brands) {
      rows.push({ type: "brand", brand, categorySlug: node.slug });
    }
  }
  for (const child of node.children || []) {
    rows.push({ type: "heading", child });
    if (child.children && child.children.length) {
      for (const gc of child.children) rows.push({ type: "grandchild", grandchild: gc });
    } else if (child.brands && child.brands.length) {
      for (const brand of child.brands) rows.push({ type: "brand", brand, categorySlug: child.slug });
    }
  }
  return rows;
};

export default function MegaMenu({ node, topSlug, onClose }) {
  const [flyout, setFlyout] = useState(null);
  const panelRef = useRef(null);
  const timerRef = useRef(null);

  const rows = buildRows(node);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const closeFlyout = useCallback(() => {
    timerRef.current = setTimeout(() => setFlyout(null), 100);
  }, []);

  const openFlyout = useCallback(
    (e, grandchild) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const panel = panelRef.current;
      const target = e.currentTarget;
      if (!panel || !target) {
        setFlyout(null);
        return;
      }
      const pr = panel.getBoundingClientRect();
      const tr = target.getBoundingClientRect();
      const flyoutWidth = 208;
      const availableRight = Math.min(pr.right, window.innerWidth - 16);
      const fitsRight = tr.right + 10 + flyoutWidth <= availableRight;
      const left = fitsRight
        ? tr.right - pr.left + 10
        : Math.max(0, tr.left - pr.left - flyoutWidth - 10);
      setFlyout({ grandchild, left, top: tr.top - pr.top });
    },
    []
  );

  const headingLink = (child) =>
    child.name.startsWith("All ") ? `/category/${topSlug}` : `/category/${child.slug}`;

  return (
    <div className="absolute left-0 right-0 top-full z-50 max-h-[calc(100dvh-8rem)] overflow-y-auto overscroll-contain bg-gray-200 text-gray-800 shadow-lg">
      <div ref={panelRef} className="relative mx-auto max-w-7xl columns-2 gap-x-4 px-2 py-4 sm:columns-3 sm:px-4 sm:gap-x-6 xl:columns-4 xl:gap-x-8">
        {rows.map((row, i) => {
          if (row.type === "brand-heading") {
            return (
              <div key="brand-heading" className="break-inside-avoid break-after-avoid mb-1">
                <p className="px-2 pt-2 pb-1 text-xs font-bold uppercase tracking-wide text-slate-500">{row.name}</p>
              </div>
            );
          }
          if (row.type === "heading") {
            const { child } = row;
            return (
              <div key={`h-${i}`} className="break-inside-avoid break-after-avoid mb-1">
                <Link
                  to={headingLink(child)}
                  onClick={onClose}
                  className="block px-2 py-1.5 font-bold text-black hover:text-emerald-600 hover:underline rounded"
                >
                  {child.name}
                </Link>
              </div>
            );
          }
          if (row.type === "brand") {
            const { brand } = row;
            return (
              <div key={`b-${i}`} className="break-inside-avoid mb-1">
                <Link
                  to={`/category/${row.categorySlug || topSlug}?brand=${brand.slug}`}
                  onClick={onClose}
                  className="block px-2 py-1.5 text-slate-700 hover:bg-white hover:text-emerald-700 hover:underline rounded"
                >
                  {brand.name}
                </Link>
              </div>
            );
          }

          const { grandchild } = row;
          const hasBrands = grandchild.brands && grandchild.brands.length;

          return (
            <div
              key={`gc-${i}`}
              className="break-inside-avoid mb-1"
              onMouseEnter={hasBrands ? openFlyout : undefined}
              onMouseLeave={closeFlyout}
            >
              <div
                className="flex items-center gap-1 px-2 py-1.5 text-slate-800 rounded cursor-pointer group"
                onMouseEnter={() => {
                  if (timerRef.current) {
                    clearTimeout(timerRef.current);
                    timerRef.current = null;
                  }
                }}
              >
                <Link to={`/category/${grandchild.slug}`} onClick={onClose} className="block">
                  {grandchild.name}
                </Link>
                {hasBrands && <ChevronRight className="w-3 h-3 ml-auto text-slate-500 group-hover:text-emerald-600" />}
              </div>
              {flyout && flyout.grandchild === grandchild && (
                <MegaMenuFlyout
                  grandchild={grandchild}
                  topSlug={topSlug}
                  onClose={closeFlyout}
                  left={flyout.left}
                  top={flyout.top}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
