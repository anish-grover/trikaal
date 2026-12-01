"use client";

import { useEffect, useState } from "react";

export type Theme = "light" | "dark";

export function useTheme(): [Theme, (t: Theme) => void] {
  const [t, setT] = useState<Theme>("light");
  useEffect(() => {
    const saved = (localStorage.getItem("trikaal-theme") as Theme) || "light";
    setT(saved);
    document.documentElement.dataset.theme = saved;
  }, []);
  const set = (v: Theme) => {
    setT(v);
    localStorage.setItem("trikaal-theme", v);
    document.documentElement.dataset.theme = v;
    window.dispatchEvent(new CustomEvent("trikaal:theme", { detail: v }));
  };
  return [t, set];
}

/** Read a CSS variable (for canvas charts that cannot use var()). */
export function cssVar(name: string) {
  if (typeof window === "undefined") return "#000";
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#000";
}
