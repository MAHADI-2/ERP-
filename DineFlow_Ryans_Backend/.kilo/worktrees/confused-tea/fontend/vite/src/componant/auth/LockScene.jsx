import { useEffect, useRef } from "react";

const LockScene = ({ targetRef }) => {
  const lockRef = useRef(null);

  useEffect(() => {
    const target = targetRef?.current;
    const lock = lockRef.current;
    if (!target || !lock) return undefined;

    const onPointerMove = (event) => {
      const bounds = target.getBoundingClientRect();
      const x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 10;
      const y = ((event.clientY - bounds.top) / bounds.height - 0.5) * -10;
      lock.style.transform = `perspective(500px) rotateX(${y}deg) rotateY(${x}deg)`;
    };
    const onPointerLeave = () => {
      lock.style.transform = "perspective(500px) rotateX(0deg) rotateY(0deg)";
    };

    target.addEventListener("pointermove", onPointerMove);
    target.addEventListener("pointerleave", onPointerLeave);
    return () => {
      target.removeEventListener("pointermove", onPointerMove);
      target.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [targetRef]);

  return (
    <div ref={lockRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 grid place-items-center transition-transform duration-200">
      <div className="relative h-44 w-36 animate-[pulse_4s_ease-in-out_infinite] sm:h-52 sm:w-44">
        <div className="absolute left-1/2 top-2 h-28 w-20 -translate-x-1/2 rounded-t-[50px] border-[10px] border-slate-200 border-b-0 sm:h-32" />
        <div className="absolute bottom-2 left-1/2 h-36 w-32 -translate-x-1/2 rounded-[28px] border border-emerald-300/30 bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-[0_24px_70px_rgba(16,185,129,0.35)] sm:h-40 sm:w-36">
          <div className="absolute left-1/2 top-[58%] h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#0b132b] shadow-[0_8px_0_0_#0b132b]" />
        </div>
      </div>
    </div>
  );
};

export default LockScene;
