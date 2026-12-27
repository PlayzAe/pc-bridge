// Flap and Barcode come from Kokonut UI's Boarding Pass (MIT, @dorianbaffier, https://kokonutui.com),
// changed to fit this app. The coloured top and the stub you tear off were rebuilt after
// Boarding Pass by @emiralbayrak038 on 21st.dev.
import { AnimatePresence, motion, useMotionValue, useReducedMotionConfig, useTransform } from "motion/react";
import { useState } from "react";
import { MODES, paint } from "@/ais";
import { type AI, ago } from "@/api";
import { cn } from "@/lib/utils";
import { Tile } from "@/logo";

function usePrevious(value: string) {
  const [state, setState] = useState({ now: value, was: null as string | null });
  if (state.now !== value) setState({ now: value, was: state.now });
  return state.was;
}

/** Only the characters that changed roll over, like a departures board. */
export function Flap({ value, className }: { value: string; className?: string }) {
  const still = useReducedMotionConfig();
  const was = usePrevious(value);
  let changed = 0;
  return (
    <span className={cn("inline-flex", className)}>
      <span className="sr-only">{value}</span>
      {[...value].map((char, i) => {
        const order = was !== null && was[i] !== char ? changed++ : 0;
        return (
          <span aria-hidden="true" className="relative inline-block overflow-hidden" key={`${i}-${value.length}`}>
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                animate={{ y: "0%", opacity: 1 }}
                className="inline-block whitespace-pre"
                exit={{ y: "100%", opacity: 0 }}
                initial={{ y: "-100%", opacity: 0 }}
                key={char}
                transition={still ? { duration: 0 } : { duration: 0.32, delay: order * 0.05, ease: [0.23, 1, 0.32, 1] }}
              >
                {char}
              </motion.span>
            </AnimatePresence>
          </span>
        );
      })}
    </span>
  );
}

function Barcode({ seed }: { seed: string }) {
  let n = 7;
  for (const c of seed) n = (n * 31 + c.charCodeAt(0)) % 2_147_483_647;
  const bars: { x: number; w: number }[] = [];
  for (let x = 0; x < 200; ) {
    n = (n * 16_807) % 2_147_483_647;
    const w = 1 + (n % 3);
    n = (n * 16_807) % 2_147_483_647;
    bars.push({ x, w });
    x += w + 1 + (n % 3);
  }
  return (
    <svg aria-hidden="true" className="h-9 w-full" preserveAspectRatio="none" viewBox="0 0 200 40">
      {bars.map((b) => (
        <rect fill="currentColor" height="40" key={b.x} width={b.w} x={b.x} />
      ))}
    </svg>
  );
}

const notch = (y: "0%" | "100%") => {
  const at = (x: string) => `radial-gradient(circle 10px at ${x} ${y}, #0000 97%, #000 100%)`;
  return { maskImage: `${at("0")}, ${at("100%")}`, maskComposite: "intersect" };
};
const TEAR_AT = 64;

/** With onTear, the bottom can be pulled off by hand. */
export function Pass({ ai, onTear, className }: { ai: AI; onTear?: () => void; className?: string }) {
  const name = ai.name.replace(/ \(.*\)/, "");
  const y = useMotionValue(0);
  const rotate = useTransform(y, [0, TEAR_AT, 300], [0, 3, 14]);
  return (
    <div className={cn("w-[250px] text-left transition-[filter,opacity]", ai.mode === "off" && "opacity-60 grayscale", className)} style={paint(ai.id)}>
      <div className="overflow-hidden rounded-t-[20px] bg-panel" style={notch("100%")}>
        <div className="flex h-[136px] flex-col justify-between bg-ai p-5 text-on">
          <span className="flex items-start justify-between gap-3 font-semibold leading-tight">
            {ai.web ? "In the browser here" : "From your phone too"}
            <Tile id={ai.id} className="size-11 border-0 text-2xl" />
          </span>
          <span className={cn("wide leading-none", name.length > 9 ? "text-[1.55rem]" : "text-[2rem]")}>{name}</span>
        </div>
        <div className="grid grid-cols-[1.1fr_1fr] gap-3 px-5 pb-6 pt-5 text-ink">
          <div>
            <p className="text-sm text-quiet">Gate</p>
            <Flap className="wide mt-1 text-[1.35rem] leading-none" value={MODES[ai.mode].gate} />
          </div>
          <div>
            <p className="text-sm text-quiet">Last used</p>
            <p className="mt-0.5 font-semibold">{ago(ai.seen)}</p>
          </div>
        </div>
      </div>
      <motion.div
        className={cn("rounded-b-[20px] bg-panel px-5 pb-5 pt-5 text-ink", onTear && "cursor-grab touch-none active:cursor-grabbing")}
        style={{ ...notch("0%"), y, rotate, transformOrigin: "100% 0%" }}
        drag={onTear ? "y" : false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.55 }}
        onDragEnd={(_, info) => info.offset.y * 0.55 > TEAR_AT && onTear?.()}
      >
        <div className="-mx-1 -mt-5 mb-4 border-t-2 border-dashed border-line" />
        <Barcode seed={ai.id} />
      </motion.div>
    </div>
  );
}
