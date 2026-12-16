"use client";

import * as React from "react";

/**
 * ReadingProgressBar: bilah progres baca 2px berbasis transform scaleX (GPU-only, 0 reflow).
 */
export function ReadingProgressBar() {
  const barRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;

    let rafId = 0;
    const update = () => {
      rafId = 0;
      const doc = document.documentElement;
      const scrollable = Math.max(1, doc.scrollHeight - window.innerHeight);
      const progress = Math.max(0, Math.min(1, window.scrollY / scrollable));
      bar.style.transform = `scaleX(${progress})`;
      bar.style.opacity = progress > 0.01 ? "1" : "0";
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[2px] bg-transparent"
    >
      <div
        ref={barRef}
        className="h-full w-full origin-left bg-primary transition-opacity duration-200 will-change-transform"
        style={{ transform: "scaleX(0)", opacity: 0 }}
      />
    </div>
  );
}

/**
 * Kept as a zero-overhead no-op export for backward compatibility.
 */
export function ViewfinderCursor() {
  return null;
}
