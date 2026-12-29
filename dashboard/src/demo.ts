// Sample data for "npm run demo". The real build never calls this: see DEMO in api.ts.
import catalog from "../../files/ais.json";
import type { State } from "./api";

const now = Date.now() / 1000;
const at = (ago: number) => new Date(Date.now() - ago * 1000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace("T", " ");
const site = (name: string) => ({ name, link: "" });
const state: State = {
  address: "https://my-pc.example.ts.net/mcp",
  online: true,
  test: false,
  version: "1.3.0",
  update: { version: "1.4.0", url: "https://github.com/PlayzAe/pc-bridge/releases/latest" },
  startup: true,
  task: false,
  folder: "C:\\Users\\you\\Documents\\PCBridge\\extension",
  settings: { new_mode: "auto", yes_seconds: 600, browser: "" },
  browser: "Brave",
  live: { "web-deepseek": true, "web-chatgpt": false },
  browsers: ["Brave", "Chrome", "Edge"],
  ais: [
    { id: "claude", name: "Claude", mode: "bypass", seen: now - 720, web: false },
    { id: "web-deepseek", name: "DeepSeek", mode: "auto", seen: now - 1200, web: true },
    { id: "web-chatgpt", name: "ChatGPT", mode: "manual", seen: now - 9000, web: true },
    { id: "mistral", name: "Mistral", mode: "plan", seen: now - 90000, web: false },
  ],
  catalog,
  sites: {
    "web-chatgpt": site("ChatGPT"),
    "web-deepseek": site("DeepSeek"),
    "web-gemini": site("Gemini"),
    "web-kimi": site("Kimi"),
    "web-glm": site("GLM (Z.ai)"),
    "web-qwen": site("Qwen"),
    "web-arena": site("Arena"),
    "web-meta": site("Meta AI"),
    "web-aistudio": site("Google AI Studio"),
    "web-grok": site("Grok website"),
    "web-mistral": site("Mistral website"),
    "web-perplexity": site("Perplexity website"),
    "web-t3": site("T3 Chat"),
    "web-duck": site("Duck.ai"),
  },
  setup: [
    { id: "tailscale", ok: true, needed: true, title: "Tailscale", text: "Signed in." },
    { id: "address", ok: true, needed: true, title: "Web address", text: "Answers this PC, and refuses anyone without a key." },
    { id: "extension", ok: false, needed: false, title: "Browser extension", text: "Not connected right now. Add it to your browser once, then keep that browser open while an AI works." },
    { id: "used", ok: true, needed: true, title: "First use", text: "Used so far by: Claude, DeepSeek, ChatGPT, Mistral." },
  ],
  log: [
    { time: at(720), ai: "Claude", tool: "FileSystem", detail: "list C:\\Users\\you\\Documents", full: "list C:\\Users\\you\\Documents", files: ["C:\\Users\\you\\Documents"], mode: "auto", ran: true, ok: true, output: "Directory: C:\\Users\\you\\Documents\n\n[DIR] GitHub\n[DIR] Projects\n[FILE] notes.txt (2 KB)\n[FILE] budget.xlsx (18 KB)" },
    { time: at(1190), ai: "DeepSeek", tool: "PowerShell", detail: "Remove-Item C:\\Users\\you\\Desktop\\old -Recurse", full: "Remove-Item C:\\Users\\you\\Desktop\\old -Recurse", mode: "auto", ran: false, why: "You pressed No on the box on the PC." },
    { time: at(1200), ai: "DeepSeek", tool: "Screenshot", detail: "", ran: true },
    { time: at(70000), ai: "Claude", tool: "App", detail: "launch Spotify", ran: true },
    { time: at(70040), ai: "Claude", tool: "PowerShell", detail: "Get-Process | Sort-Object CPU -Descending | Select-Object -First 5", ran: true },
    { time: at(90000), ai: "Mistral", tool: "Click", detail: "", ran: false },
  ],
};

// Open the demo with ?new to see it as a new person does.
if (location.search === "?new") Object.assign(state, { ais: [], log: [], online: false, setup: state.setup.slice(2).map((s) => ({ ...s, ok: false, needed: true })) });

const NEXT = [
  ["web-deepseek", "Screenshot", "", true],
  ["web-deepseek", "Click", "", true],
  ["claude", "FileSystem", "read C:\\Users\\you\\Documents\\budget.xlsx", true],
  ["web-chatgpt", "PowerShell", "Restart-Computer", false],
  ["claude", "PowerShell", "Get-Date", true],
  ["mistral", "Snapshot", "", true],
  ["web-deepseek", "App", "launch Notepad", true],
] as const;
let turn = 0;
let last = Date.now();
function live() {
  if (Date.now() - last < 5000) return;
  last = Date.now();
  const [id, tool, detail, ran] = NEXT[turn++ % NEXT.length];
  const ai = state.ais.find((a) => a.id === id);
  if (!ai || ai.mode === "off") return;
  ai.seen = Date.now() / 1000;
  state.log = [{ time: at(0), ai: ai.name, tool, detail, ran }, ...state.log].slice(0, 50);
}

// biome-ignore lint: a stand-in for the gateway, so it takes whatever the pages send
export function demo(body?: any): unknown {
  if (!body) {
    live();
    return state;
  }
  const { action, id } = body;
  const found = state.ais.find((a) => a.id === id);
  if (action === "mode" && found) found.mode = body.mode;
  if (action === "remove") state.ais = state.ais.filter((a) => a.id !== id);
  if (action === "all-off") for (const a of state.ais) a.mode = "off";
  if (action === "startup") state.startup = body.on;
  if (action === "setting") Object.assign(state.settings, { [body.name]: body.value });
  if (body.name === "browser") state.browser = body.value || "Brave";
  if (action === "chats") {
    state.setup = state.setup.map((s) => (s.id === "extension" ? { ...s, ok: true, text: "Connected to this PC." } : s));
    if (id && !found) state.ais.push({ id, name: state.sites[id].name, mode: state.settings.new_mode, seen: now, web: true });
  }
  if (action === "key") {
    const entry = state.catalog[id];
    if (!found) state.ais.push({ id, name: entry.name, mode: state.settings.new_mode, seen: null, web: false });
    return entry.sign_in === "address"
      ? { address: "https://my-pc.example.ts.net/k/sample-key-not-a-real-one/mcp" }
      : { address: state.address, key: "sample-key-not-a-real-one-7f3a91c2" };
  }
  return {};
}
