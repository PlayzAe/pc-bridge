import { Check, ChevronDown } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { MODES } from "@/ais";
import type { Mode } from "@/api";
import { cn } from "@/lib/utils";

const ALL = Object.keys(MODES) as Mode[];
const ROW = 60;
const WIDTH = 316;

/** Replaces the browser's own dropdown. A popover, so no card can cut it off and Esc closes it. */
export function ModeSelect({ value, onPick, label }: { value: Mode; onPick: (m: Mode) => void; label: string }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const Icon = MODES[value].icon;

  useEffect(() => {
    if (!open) return;
    const close = () => list.current?.hidePopover();
    addEventListener("scroll", close, { passive: true });
    addEventListener("resize", close);
    return () => {
      removeEventListener("scroll", close);
      removeEventListener("resize", close);
    };
  }, [open]);

  const place = () => {
    const b = button.current!.getBoundingClientRect();
    const s = list.current!.style;
    const height = ALL.length * ROW + 14;
    const up = b.bottom + height + 16 > innerHeight && b.top > height + 16;
    s.left = `${Math.max(8, Math.min(b.left, innerWidth - WIDTH - 8))}px`;
    s.top = `${up ? b.top - height - 8 : Math.max(8, Math.min(b.bottom + 8, innerHeight - height - 8))}px`;
    s.transformOrigin = up ? "20% 100%" : "20% 0";
  };
  const pick = (m: Mode) => {
    list.current?.hidePopover();
    if (m !== value) onPick(m);
  };
  const keys = (e: KeyboardEvent) => {
    const move = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: ALL.length - 1 }[e.key];
    if (!open) {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      list.current?.showPopover();
    } else if (move !== undefined) {
      e.preventDefault();
      setAt((move + ALL.length) % ALL.length);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(ALL[at]);
    } else if (e.key === "Tab") list.current?.hidePopover();
    else {
      const found = ALL.findIndex((m) => MODES[m].name.toLowerCase().startsWith(e.key.toLowerCase()));
      if (found >= 0) setAt(found);
    }
  };

  return (
    <>
      <button ref={button} type="button" role="combobox" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={id} aria-activedescendant={open ? `${id}${at}` : undefined} popoverTarget={id} onKeyDown={keys} className={cn("btn relative z-1 min-w-[158px] justify-between pl-3 pr-2.5", open && "border-ink")}>
        <span className="flex items-center gap-2.5">
          <Icon size={17} className={value === "bypass" ? "text-bad" : "text-quiet"} />
          {MODES[value].name}
        </span>
        <ChevronDown size={17} className={cn("text-quiet transition-transform duration-200", open && "rotate-180")} />
      </button>
      <div
        ref={list}
        id={id}
        popover="auto"
        role="listbox"
        aria-label={label}
        style={{ width: WIDTH }}
        className="pop fixed inset-auto m-0 rounded-2xl border border-line bg-panel p-1.5 text-ink shadow-[0_18px_50px_-12px_rgb(10_14_25/.4)]"
        onBeforeToggle={(e) => {
          setOpen(e.newState === "open"); // not onToggle: that comes later, and a quick key press would be lost
          if (e.newState !== "open") return;
          setAt(ALL.indexOf(value));
          place();
        }}
      >
        <span aria-hidden="true" className={cn("absolute inset-x-1.5 top-1.5 rounded-[11px] transition-transform duration-200 ease-out", ALL[at] === "bypass" ? "bg-bad/12" : "bg-sunk")} style={{ height: ROW, transform: `translateY(${at * ROW}px)` }} />
        {ALL.map((m, i) => {
          const M = MODES[m];
          return (
            <div key={m} id={`${id}${i}`} role="option" tabIndex={-1} aria-selected={m === value} onPointerMove={() => at !== i && setAt(i)} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(m)} style={{ height: ROW, animationDelay: `${i * 28}ms` }} className="pop-row relative flex cursor-pointer items-center gap-3 px-3">
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-[10px] border border-line bg-panel transition-transform duration-200", at === i && "scale-110 -rotate-4", m === "bypass" && "border-bad/40 text-bad")}>
                <M.icon size={18} />
              </span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className={cn("block font-semibold", m === "bypass" && "text-bad")}>{M.name}</span>
                <span className="mt-0.5 block text-[13.5px] text-quiet">{M.short}</span>
              </span>
              {m === value && <Check size={18} strokeWidth={2.6} />}
            </div>
          );
        })}
      </div>
    </>
  );
}
