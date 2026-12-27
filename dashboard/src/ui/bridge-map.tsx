import { motion } from "motion/react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { MODES, paint } from "@/ais";
import { useApp } from "@/api";
import { cn } from "@/lib/utils";
import { Tile } from "@/logo";

const W = 600;
const H = 430;
const IDEAS = ["claude", "web-chatgpt", "web-gemini", "web-deepseek", "grok", "web-kimi"];

/** Who is wired to this PC. The slow pulse only says the line is open. A thick green or red one is
    something that AI really did, from the log. Drawn after Animated Beam Integration by @abushaidislam7 (21st.dev). */
export function BridgeMap() {
  const { state } = useApp();
  const none = !state.ais.length;
  const list = none ? IDEAS.map((id) => ({ id, name: (state.sites[id] ?? state.catalog[id])?.name.replace(/ \(.*\)/, "") ?? id, mode: "off" as const, seen: null })) : [...state.ais].sort((a, b) => (b.seen ?? 0) - (a.seen ?? 0)).slice(0, 8);
  const newest = state.log[0];
  const mark = newest ? newest.time + newest.ai + newest.tool + newest.detail : "";
  const before = useRef(mark);
  const [burst, setBurst] = useState<{ ai: string; ran: boolean; n: number } | null>(null);
  useEffect(() => {
    if (mark === before.current || !newest) return;
    before.current = mark;
    setBurst((b) => ({ ai: newest.ai, ran: newest.ran, n: (b?.n ?? 0) + 1 }));
    const t = setTimeout(() => setBurst(null), 2600);
    return () => clearTimeout(t);
  }, [mark, newest]);

  const left = Math.ceil(list.length / 2);
  const spots = list.map((ai, i) => {
    const onLeft = i < left;
    const rows = onLeft ? left : list.length - left;
    const row = onLeft ? i : i - left;
    const y = H * ((row + 0.5) / rows) * 0.92 + H * 0.02;
    const x = onLeft ? 62 : W - 62;
    return { ai, x, y, d: `M${x} ${y} C${onLeft ? W * 0.34 : W * 0.66} ${y} ${onLeft ? W * 0.32 : W * 0.68} ${H / 2} ${W / 2} ${H / 2}` };
  });

  return (
    <div className="relative mx-auto w-full max-w-[600px]" style={{ aspectRatio: `${W}/${H}` }}>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
        {spots.map(({ ai, d }, i) => {
          const hot = burst?.ai === ai.name;
          return (
            <g key={ai.id} style={paint(ai.id)} fill="none" strokeLinecap="round">
              <motion.path d={d} className="stroke-line" strokeWidth={2} strokeDasharray={ai.mode === "off" ? "3 8" : undefined} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 + i * 0.07, duration: 0.5 }} />
              {ai.mode !== "off" && <path d={d} pathLength={100} className="beam" strokeWidth={3} style={{ animationDelay: `${i * -1.3}s` }} />}
              {hot && <path key={burst.n} d={d} pathLength={100} className={cn("beam-hot", burst.ran ? "stroke-good" : "stroke-bad")} strokeWidth={5} />}
            </g>
          );
        })}
      </svg>

      <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="absolute left-1/2 top-1/2 -translate-1/2">
        <div className="relative grid place-items-center">
          {burst && <span key={burst.n} className={cn("ring-out absolute size-28 rounded-[30px] border-2", burst.ran ? "border-good" : "border-bad")} />}
          <div className={cn("grid size-28 place-items-center rounded-[30px] border bg-panel shadow-[0_14px_40px_-10px_rgb(10_14_25/.35)] transition-colors duration-300", burst ? (burst.ran ? "border-good" : "border-bad") : "border-line")}>
            <Screen hot={Boolean(burst)} ran={burst?.ran} />
          </div>
          <span className="absolute top-full mt-2.5 whitespace-nowrap font-semibold">This PC</span>
        </div>
      </motion.div>

      <ul>
        {spots.map(({ ai, x, y }, i) => {
          const Icon = MODES[ai.mode].icon;
          return (
            <li key={ai.id} className="absolute -translate-x-1/2 -translate-y-8" style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, ...paint(ai.id) } as CSSProperties}>
              <motion.a href={`#/ai/${ai.id}`} aria-label={none ? `Connect ${ai.name}` : `${ai.name}, ${MODES[ai.mode].name}`} className="group grid justify-items-center gap-1.5 rounded-2xl" initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 240, damping: 16, delay: 0.1 + i * 0.07 }} whileHover={{ scale: 1.12 }} whileTap={{ scale: 0.95 }}>
                <span className="relative">
                  <Tile id={ai.id} className={cn("size-16 text-[2rem] transition-[filter,box-shadow] group-hover:shadow-[0_8px_26px_-4px_var(--ai)]", ai.mode === "off" && "opacity-55 grayscale group-hover:opacity-100 group-hover:grayscale-0")} />
                  {!none && (
                    <span className={cn("absolute -bottom-1.5 -right-1.5 grid size-6.5 place-items-center rounded-full border-2 border-bg bg-ink text-bg", ai.mode === "bypass" && "bg-bad")}>
                      <Icon size={13} strokeWidth={2.6} />
                    </span>
                  )}
                </span>
                <span className="whitespace-nowrap text-sm font-semibold max-sm:text-xs">{ai.name.replace(/ (website|Chat)$/, "")}</span>
              </motion.a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A small screen whose cursor moves when an AI acts. */
function Screen({ hot, ran }: { hot: boolean; ran?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" className="size-16" aria-hidden="true">
      <rect x="4" y="9" width="56" height="37" rx="6" className="fill-ink" />
      <path d="M24 55h16M32 46v9" className="stroke-ink stroke-4" strokeLinecap="round" />
      <motion.path d="M0 0l0 14 4-3.6 3.2 6 2.8-1.5-3.1-5.8 5.4-.5z" className={hot ? (ran ? "fill-good" : "fill-bad") : "fill-bg"} initial={false} animate={hot ? { x: [16, 40, 28, 28], y: [18, 26, 20, 20], scale: [1, 1, 0.8, 1] } : { x: 24, y: 19, scale: 1 }} transition={{ duration: 1.1 }} />
    </svg>
  );
}
