import { useRef, useState } from "react";

export default function ProductGallery({ images }) {
  const [mainIdx, setMainIdx] = useState(0);
  const [pointer, setPointer] = useState(null);
  const [touchZoom, setTouchZoom] = useState(false);
  const imageArea = useRef(null);
  const zoomScale = 2.4;
  const imgList = images && images.length ? images : ["/no-image.svg"];
  const main = imgList[mainIdx];

  const updatePointer = (event) => {
    if (event.pointerType !== "mouse" || !imageArea.current) return;
    const bounds = imageArea.current.getBoundingClientRect();
    setPointer({
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    });
  };

  const selectImage = (index) => {
    setMainIdx(index);
    setPointer(null);
    setTouchZoom(false);
  };

  return (
    <div className="relative space-y-3" onPointerLeave={() => setPointer(null)}>
      <div
        ref={imageArea}
        className="relative cursor-crosshair overflow-hidden bg-transparent"
        style={{ height: "min(400px, calc(100vh - 260px))" }}
        onPointerMove={updatePointer}
        onClick={(event) => {
          if (window.matchMedia("(pointer: coarse)").matches) {
            const bounds = imageArea.current?.getBoundingClientRect();
            if (bounds) {
              setPointer({
                x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
                y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
              });
            }
            setTouchZoom((zoomed) => !zoomed);
          }
        }}
      >
        <img
          src={main}
          alt="Product"
          className={`h-full w-full object-contain transition-transform duration-200 md:pointer-events-none ${
            touchZoom ? "scale-[1.8]" : ""
          }`}
          style={touchZoom ? { transformOrigin: `${(pointer?.x ?? 0.5) * 100}% ${(pointer?.y ?? 0.5) * 100}%` } : undefined}
        />
        {pointer && (
          <div
            className="pointer-events-none absolute hidden border border-emerald-500/80 bg-emerald-100/25 md:block"
            style={{
              width: "42%",
              height: "42%",
              left: `${Math.min(79, Math.max(0, pointer.x * 100 - 21))}%`,
              top: `${Math.min(79, Math.max(0, pointer.y * 100 - 21))}%`,
            }}
          />
        )}
      </div>
      {pointer && (
        <div className="pointer-events-none absolute left-[calc(100%+12px)] top-0 z-30 hidden aspect-[4/5] w-full overflow-hidden bg-white shadow-xl md:block">
          <img
            src={main}
            alt=""
            aria-hidden="true"
            className="absolute max-w-none object-contain"
            style={{
              width: `${zoomScale * 100}%`,
              height: `${zoomScale * 100}%`,
              left: `${-pointer.x * (zoomScale - 1) * 100}%`,
              top: `${-pointer.y * (zoomScale - 1) * 100}%`,
            }}
          />
        </div>
      )}
      <div className="grid grid-cols-5 gap-2">
        {imgList.map((src, i) => (
          <img
            key={i}
            src={src}
            alt={`Thumbnail ${i + 1}`}
            className={`h-16 w-full cursor-pointer rounded bg-transparent object-contain transition ${
              i === mainIdx ? "ring-2 ring-emerald-500" : "hover:ring-1 hover:ring-slate-300"
            }`}
            onClick={() => selectImage(i)}
          />
        ))}
      </div>
      <p className="text-xs text-slate-500 leading-relaxed">
        Hover over the image to zoom. On touch screens, tap the image to zoom.
      </p>
    </div>
  );
}
