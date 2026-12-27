import { FilePenLine, Hand, type LucideIcon, Power, ScanEye, StepForward, TriangleAlert } from "lucide-react";
import type { CSSProperties } from "react";
import type { Mode } from "./api";

// Each AI's pass: its colour, then the text colour that reads on it at 4.5:1 or better.
const COLOURS: Record<string, [string, string]> = {
  claude: ["#e07b53", "#1c0e07"],
  mistral: ["#ff6a1a", "#1d0a02"],
  perplexity: ["#1f7480", "#ffffff"],
  grok: ["#e9e9e4", "#111111"],
  chatgpt: ["#14a37f", "#03130d"],
  gemini: ["#5b97f7", "#04102a"],
  other: ["#a9aea6", "#121412"],
  "web-chatgpt": ["#14a37f", "#03130d"],
  "web-gemini": ["#5b97f7", "#04102a"],
  "web-deepseek": ["#4460f1", "#ffffff"],
  "web-qwen": ["#6f4fe8", "#ffffff"],
  "web-kimi": ["#c9dcff", "#0d1a36"],
  "web-glm": ["#2b4fc9", "#ffffff"],
  "web-arena": ["#d8a628", "#1b1300"],
  "web-meta": ["#0f66dc", "#ffffff"],
  "web-aistudio": ["#8ab4f8", "#06142c"],
  "web-copilot": ["#c77dee", "#1a0424"],
  "web-grok": ["#e9e9e4", "#111111"],
  "web-mistral": ["#ff6a1a", "#1d0a02"],
  "web-openrouter": ["#94a3b8", "#0c1220"],
  "web-perplexity": ["#1f7480", "#ffffff"],
  "web-t3": ["#b83274", "#ffffff"],
  "web-duck": ["#de5833", "#1f0a03"],
  "web-huggingchat": ["#ffc83d", "#1f1600"],
};

export function paint(id: string) {
  const [ai, on] = COLOURS[id] ?? COLOURS.other;
  return { "--ai": ai, "--on": on } as CSSProperties;
}

// files/gateway.py enforces these modes. "can" goes with POWERS below:
// y by itself, a asks first, n never.
export const MODES: Record<Mode, { name: string; gate: string; icon: LucideIcon; short: string; can: string; text: string }> = {
  auto: { name: "Auto", gate: "AUTO", icon: StepForward, short: "Asks only before risky things", can: "yyyyyaa", text: "Works by itself: clicks, types, opens apps, saves files and runs commands. Asks only before something risky: deleting, installing, shutting down or stopping programs, system or security settings, the registry, downloads, the clipboard, saved passwords and hidden commands. If you don't answer, it doesn't run." },
  manual: { name: "Manual", gate: "MANUAL", icon: Hand, short: "Asks before anything but looking", can: "yaaaaaa", text: "May look at the screen. A box on this PC asks you before anything else." },
  accept: { name: "Accept edits", gate: "EDITS", icon: FilePenLine, short: "Files by itself, asks for the rest", can: "yyyaaaa", text: "Reads, writes and moves files by itself. Asks before it deletes, clicks, types or runs commands." },
  plan: { name: "Plan", gate: "PLAN", icon: ScanEye, short: "Looks and reads, changes nothing", can: "yynnnnn", text: "Looks at the screen and reads files. It can't change anything, so it can only tell you what it would do." },
  bypass: { name: "Bypass", gate: "BYPASS", icon: TriangleAlert, short: "Never asks. Two warnings first", can: "yyyyyyy", text: "Never asks. It can run any command and delete anything, also while you are away or asleep." },
  off: { name: "Off", gate: "SHUT", icon: Power, short: "No access. Its key is kept", can: "nnnnnnn", text: "Can't use this PC. Its key is kept." },
};
export const POWERS = ["See the screen", "Read files", "Save files", "Click and type", "Ordinary commands", "Risky commands", "Delete"];
