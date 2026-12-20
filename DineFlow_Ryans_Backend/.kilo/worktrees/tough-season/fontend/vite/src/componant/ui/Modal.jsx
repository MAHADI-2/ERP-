import { useEffect } from "react";
import { X } from "lucide-react";

export const Modal = ({ open, onClose, title, children, okLabel = "Save", cancelLabel = "Cancel", onOk, loading = false }) => {
  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  if (!open) return null;

  const handleCancel = (e) => {
    e.preventDefault();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={handleCancel}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={handleCancel} />
      <div className="relative z-10 w-full max-w-2xl mx-4 transform bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
          <h3 className="font-bold text-slate-900 text-sm">{title}</h3>
          <button onClick={handleCancel} className="p-2 text-slate-400 hover:text-slate-600 rounded-md hover:bg-slate-100 transition"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
          <button onClick={handleCancel} disabled={loading} className="btn btn-ghost btn-sm">{cancelLabel}</button>
          <button onClick={(e) => { e.preventDefault(); if (onOk) onOk(); }} disabled={loading} className="btn btn-primary btn-sm">{okLabel}</button>
        </div>
      </div>
    </div>
  );
};
