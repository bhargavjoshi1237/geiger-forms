"use client";

import { useEffect, useState } from "react";
import { builderApi } from "@/lib/ai_builder/api";
import { isPlaygroundActive } from "@/lib/playground/mode";

const FRESH_MS = 5 * 60 * 1000;
const known = new Map();

// Whether AI is set up for this project. Every entry point stays hidden until it says yes.
function readStatus(projectId) {
  const last = known.get(projectId);
  if (last && Date.now() - last.at < FRESH_MS) return last.promise;
  // Only a yes is kept, so AI that gets set up later shows without a reload.
  const promise = builderApi.status(projectId).catch(() => ({ ready: false })).then((status) => {
    if (status.ready !== true) known.delete(projectId);
    return status;
  });
  known.set(projectId, { at: Date.now(), promise });
  return promise;
}

// Null until it's known.
export function useAiReady(projectId) {
  const [ready, setReady] = useState({ projectId: null, value: null });
  useEffect(() => {
    if (!projectId || isPlaygroundActive()) return undefined;
    let alive = true;
    // A yes stands while the page is open, so one failed check can't close the builder mid-work.
    const settle = (value) => setReady((last) => (last.projectId === projectId && last.value ? last : { projectId, value }));
    const check = () => readStatus(projectId).then((status) => alive && settle(status.ready === true));
    check();
    window.addEventListener("focus", check);
    return () => {
      alive = false;
      window.removeEventListener("focus", check);
    };
  }, [projectId]);
  if (isPlaygroundActive()) return false;
  return ready.projectId === projectId ? ready.value : null;
}
