import type { LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import type { PointerEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Light that follows the mouse over a card. Set straight on the element, so React does nothing per move. */
export const spot = {
  onPointerMove: (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - box.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - box.top}px`);
  },
};

export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-label={label} aria-checked={on} onClick={() => onChange(!on)} className={cn("flex h-8 w-14 shrink-0 items-center rounded-full border p-[3px] transition-colors duration-200", on ? "justify-end border-sign bg-sign" : "justify-start border-quiet bg-sunk")}>
      <motion.span layout transition={{ type: "spring", stiffness: 520, damping: 30 }} whileTap={{ width: 30 }} className={cn("block h-6 w-6 rounded-full shadow", on ? "bg-on-sign" : "bg-quiet")} />
    </button>
  );
}

export function Panel({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <motion.section initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} className="self-start rounded-[22px] border border-line bg-panel">
      <h2 className="flex items-center gap-3 px-6 pb-4 pt-6 text-[1.4rem]">
        <Icon size={22} strokeWidth={2.2} />
        {title}
      </h2>
      {children}
    </motion.section>
  );
}

export function Row({ title, text, icon: Icon, children }: { title: string; text: string; icon: LucideIcon; children?: ReactNode }) {
  return (
    <div className="group flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line px-6 py-4.5">
      <span className="grid size-11 shrink-0 place-items-center rounded-[13px] border border-line bg-bg transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-108">
        <Icon size={20} />
      </span>
      <div className="min-w-0 flex-[1_1_210px]">
        <h3 className="text-[1.05rem]">{title}</h3>
        <p className="mt-1 text-[15px] leading-snug text-quiet">{text}</p>
      </div>
      {children}
    </div>
  );
}
