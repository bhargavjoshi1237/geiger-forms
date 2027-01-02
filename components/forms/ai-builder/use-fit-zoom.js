"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Measures the room the element holding `attach` has, and the scale that fits the chosen device width into it. `fit` is never more than 1.
export function useFitZoom(width, gutter = 32) {
  const [available, setAvailable] = useState(0);
  const ref = useRef(null);

  const attach = useCallback((el) => {
    ref.current = el;
    if (el) setAvailable(el.clientWidth);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fit = available ? Math.min(1, Math.max(0.1, (available - gutter) / width)) : 1;
  return { attach, fit, available };
}
