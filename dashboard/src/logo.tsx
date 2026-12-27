import { cn } from "./lib/utils";

// Each company's own logo, only to show which AI is meant. SVGs from LobeHub Icons (MIT) and
// Simple Icons (CC0); Arena and T3 Chat are those sites' own icons. The logos belong to their owners.
const svg = import.meta.glob<string>("./logos/*.svg", { query: "?raw", import: "default", eager: true });
const png = import.meta.glob<string>("./logos/*.png", { import: "default", eager: true });
const FILE: Record<string, string> = { chatgpt: "openai", huggingchat: "huggingface" };

export function Logo({ id, className }: { id: string; className?: string }) {
  const short = id.replace("web-", "");
  const name = FILE[short] ?? short;
  const picture = png[`./logos/${name}.png`];
  if (picture) return <img src={picture} alt="" className={cn("size-[1em] rounded-[22%]", className)} />;
  // biome-ignore lint: our own files, put in when the page is built
  return <span aria-hidden="true" className={cn("inline-grid [&_svg]:size-[1em]", className)} dangerouslySetInnerHTML={{ __html: svg[`./logos/${name}.svg`] ?? svg["./logos/other.svg"] }} />;
}

/** The logo on its tile. OpenRouter's lime only shows on black. */
export function Tile({ id, className }: { id: string; className?: string }) {
  return (
    <span className={cn("grid size-12 shrink-0 place-items-center rounded-[26%] border border-line bg-tile text-[1.6rem] text-ink shadow-[0_2px_6px_rgb(15_20_35/.08)]", id === "web-openrouter" && "bg-[#111]", className)}>
      <Logo id={id} />
    </span>
  );
}
