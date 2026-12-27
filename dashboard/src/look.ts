import { useLayoutEffect, useState } from "react";
import { flushSync } from "react-dom";

// Main buttons and the current page: [in light, in dark]. White reads on the first, near-black on the second.
export const SIGNS = {
  Ink: ["#14161c", "#f1f2f5"],
  Cobalt: ["#2346d6", "#9db4ff"],
  Pine: ["#0f6a4e", "#7fd8b4"],
  Clay: ["#a8401f", "#ffb08f"],
  Plum: ["#6d2f8a", "#dcaef2"],
} as const;
export type Sign = keyof typeof SIGNS;
export type Look = { theme: "system" | "light" | "dark"; sign: Sign; animate: boolean };

// Where a light or dark change starts from.
let click = [innerWidth / 2, 0];
addEventListener("pointerdown", (e) => (click = [e.clientX, e.clientY]), true);

// Animations are on for everyone. The switch on the Look page is the only thing that turns them off.
function load(): Look {
  const base: Look = { theme: "system", sign: "Ink", animate: true };
  try {
    const saved = { ...base, ...JSON.parse(localStorage.look ?? "{}") };
    return saved.sign in SIGNS ? saved : base;
  } catch {
    return base;
  }
}

export function useLook() {
  const [look, setLook] = useState(load);
  useLayoutEffect(() => {
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const root = document.documentElement;
      root.dataset.look = look.theme === "system" ? (dark.matches ? "dark" : "light") : look.theme;
      root.style.setProperty("--sign-light", SIGNS[look.sign][0]);
      root.style.setProperty("--sign-dark", SIGNS[look.sign][1]);
      root.toggleAttribute("data-still", !look.animate);
    };
    apply();
    try {
      localStorage.look = JSON.stringify(look);
    } catch {} // storage can be blocked; the choice then lasts until the tab closes
    dark.addEventListener("change", apply);
    return () => dark.removeEventListener("change", apply);
  }, [look]);
  const change = (part: Partial<Look>) => {
    const set = () => setLook((l) => ({ ...l, ...part }));
    if (!part.theme || !look.animate || !document.startViewTransition) return set();
    const [x, y] = click;
    document.startViewTransition(() => flushSync(set)).ready.then(
      () => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px at ${x}px ${y}px)`] }, { duration: 520, easing: "cubic-bezier(.4,0,.2,1)", pseudoElement: "::view-transition-new(root)" }),
      () => {}, // the browser skipped it, for example in a hidden tab; the colours still changed
    );
  };
  return [look, change] as const;
}
