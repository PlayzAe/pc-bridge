import { Check, Globe, Hand, Search, Smartphone, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useState } from "react";
import { MODES, POWERS, paint } from "./ais";
import { NOT_TESTED, SITE_FACTS } from "./site-facts";
import { type AI, ago, type Entry, type Key, type Mode, useApp } from "./api";
import { cn } from "./lib/utils";
import { Logo, Tile } from "./logo";
import { Banner, Board, must, Wrap } from "./pages";
import { spot } from "./ui/bits";
import { ModeSelect } from "./ui/mode-select";
import { Pass } from "./ui/pass";
import SlideToConfirm from "./ui/slide-to-confirm";
import { Tilt } from "./ui/tilt";

const FILTERS = ["All", "On this PC", "From my phone"] as const;
type Item = Entry & { id: string; web: boolean };

/** One AI: open it, or change what it may do right here. After Tailark's Integrations Card Grid
    and Spotlight by @kevingirelli, both on 21st.dev. */
function Card({ item, i }: { item: Item; i: number }) {
  const { state, act } = useApp();
  const has = state.ais.find((a) => a.id === item.id);
  const live = state.live?.[item.id]; // undefined: not open in the browser
  const name = item.name.replace(/ \(.*\)/, "");
  return (
    <motion.li layout initial={{ opacity: 0, y: 26, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.92 }} transition={{ type: "spring", stiffness: 260, damping: 24, delay: Math.min(i, 9) * 0.035 }}>
      <div {...spot} style={paint(item.id)} className="spot group flex h-full flex-col rounded-[22px] border border-line bg-panel p-5 transition-[translate,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_18px_40px_-20px_rgb(10_14_25/.4)]">
        <div className="flex items-start justify-between gap-3">
          <Tile id={item.id} className="size-14 text-[1.9rem] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110" />
          {(has || live !== undefined) && (
            <span className={cn("flex items-center gap-1.5 text-sm font-semibold", has && has.mode !== "off" && live !== false ? "text-good" : "text-quiet")}>
              <span className="size-2 rounded-full bg-current" />
              {has?.mode === "off" ? "Off" : live ? "Connected now" : live === false ? "Open, switch is off" : "Has a pass"}
            </span>
          )}
        </div>
        <h3 className="mt-5 text-[1.2rem]">
          <a href={`#/ai/${item.id}`} className="after:absolute after:inset-0 after:rounded-[22px]">
            {name}
          </a>
        </h3>
        <p className="mb-5 mt-1.5 flex items-center gap-1.5 text-[15px] text-quiet">
          {item.web ? <Globe size={15} className="shrink-0" /> : <Smartphone size={15} className="shrink-0" />}
          {item.web ? "Free account, in a browser here" : item.free}
        </p>
        <div className="mt-auto">
          {has ? (
            // Bypass has two warnings, on the AI's own page.
            <ModeSelect label={`What ${name} may do`} value={has.mode} onPick={(mode) => (mode === "bypass" ? (location.hash = `#/ai/${item.id}`) : act({ id: item.id, action: "mode", mode }))} />
          ) : (
            <span aria-hidden="true" className="btn group-hover:border-ink">
              {item.web ? "Open" : "Connect"}
            </span>
          )}
        </div>
      </div>
    </motion.li>
  );
}

export function AllAis() {
  const { state } = useApp();
  const [find, setFind] = useState("");
  const [only, setOnly] = useState<(typeof FILTERS)[number]>("All");
  const all: Item[] = [...Object.entries(state.sites).map(([id, e]) => ({ id, web: true, ...e })), ...Object.entries(state.catalog).map(([id, e]) => ({ id, web: false, ...e }))];
  const shown = all.filter((a) => a.name.toLowerCase().includes(find.trim().toLowerCase()) && (only === "All" || a.web === (only === "On this PC")));
  const has = (a: Item) => state.ais.some((x) => x.id === a.id);
  const groups: [string, string, Item[]][] = [
    ["Has a pass", "Change what it may do here, or open it for the rest.", shown.filter(has)],
    ["In a browser on this PC", "Press Open and sign in there, then turn on the switch above its message box. It moves up to your passes by itself.", shown.filter((a) => a.web && !has(a))],
    ["From your phone too", state.online ? "Uses a connector and a key of its own." : "Needs phone access first. Turn it on under Setup.", shown.filter((a) => !a.web && !has(a))],
  ];
  return (
    <>
      <Banner title="AIs" text="Each one gets its own pass, and you say what it may do.">
        <div className="mt-8 flex flex-wrap gap-3">
          <label className="flex min-h-12 min-w-0 flex-[1_1_260px] items-center gap-3 rounded-xl border border-quiet bg-panel px-4 transition-colors focus-within:border-ink has-focus-visible:outline-3">
            <Search size={18} className="shrink-0 text-quiet" />
            <input id="find-ai" type="search" aria-label="Find an AI" placeholder="Find an AI" value={find} onChange={(e) => setFind(e.target.value)} className="w-full bg-transparent outline-none placeholder:text-quiet" />
          </label>
          <div className="flex rounded-xl bg-sunk p-1">
            {FILTERS.map((f) => (
              <button type="button" key={f} aria-pressed={only === f} onClick={() => setOnly(f)} className={cn("relative min-h-10 px-4 font-semibold", only !== f && "text-quiet")}>
                {only === f && <motion.span layoutId="filter" className="absolute inset-0 rounded-lg bg-panel shadow-sm" />}
                <span className="relative">{f}</span>
              </button>
            ))}
          </div>
        </div>
      </Banner>
      <Wrap className="pb-16">
        {groups.map(([title, text, items]) =>
          items.length ? (
            <section key={title} className="mt-12">
              <h2 className="text-[1.4rem]">{title}</h2>
              <p className="mt-1.5 text-quiet">{text}</p>
              <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <AnimatePresence mode="popLayout">
                  {items.map((a, i) => (
                    <Card key={a.id} item={a} i={i} />
                  ))}
                </AnimatePresence>
              </ul>
            </section>
          ) : null,
        )}
        {!shown.length && <p className="py-12 text-lg text-quiet">No AI by that name here yet. "Another AI" works with anything that takes a remote MCP server.</p>}
      </Wrap>
    </>
  );
}

function Copy({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="mt-3 flex flex-wrap items-stretch gap-2">
      <code className="grid min-w-0 flex-[1_1_240px] content-center rounded-xl bg-sunk px-4 py-3">{value}</code>
      <button
        type="button"
        className="btn min-w-40"
        onClick={async () => {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        }}
      >
        {done ? "Copied" : `Copy ${label}`}
      </button>
    </div>
  );
}

const SAY = { y: ["By itself", Check, "text-good"], a: ["Asks you", Hand, "text-ink"], n: ["Never", X, "text-bad"] } as const;

/** What the chosen mode means, action by action. Each line turns over when you change it. */
function Powers({ mode }: { mode: Mode }) {
  return (
    <div className="mt-4 overflow-hidden rounded-[22px] border border-line bg-panel">
      <p className="min-h-[5.5rem] p-5" aria-live="polite">
        {MODES[mode].text}
      </p>
      <ul>
        {POWERS.map((what, i) => {
          const c = MODES[mode].can[i] as keyof typeof SAY;
          const [say, Icon, colour] = SAY[c];
          return (
            <li key={what} className="flex items-center justify-between gap-4 border-t border-line px-5 py-2.5">
              <span className={cn("transition-colors", c === "n" && "text-quiet line-through")}>{what}</span>
              <span className="relative h-6 w-28 overflow-hidden" aria-label={say}>
                <AnimatePresence initial={false}>
                  <motion.span key={c} initial={{ y: "-110%" }} animate={{ y: 0 }} exit={{ y: "110%" }} transition={{ type: "spring", stiffness: 420, damping: 30, delay: i * 0.03 }} className={cn("absolute inset-0 flex items-center justify-end gap-2 font-semibold", colour)}>
                    {say}
                    <Icon size={17} strokeWidth={2.6} />
                  </motion.span>
                </AnimatePresence>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Gates({ ai }: { ai: AI }) {
  const { act } = useApp();
  const [warning, setWarning] = useState(0); // 0: none, 1 and 2: the two before Bypass
  const shown: Mode = warning ? "bypass" : ai.mode;
  const pick = (mode: Mode) => {
    if (mode === "bypass" && ai.mode !== "bypass") return setWarning(1);
    setWarning(0);
    act({ id: ai.id, action: "mode", mode });
  };
  return (
    <section>
      <h2 className="text-[1.6rem]">What it may do</h2>
      <p className="mt-3 text-quiet">This PC enforces it, whatever the AI decides.</p>
      <fieldset className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <legend className="sr-only">What it may do</legend>
        {(Object.keys(MODES) as Mode[]).map((m) => {
          const on = shown === m;
          const Icon = MODES[m].icon;
          return (
            <motion.label key={m} whileHover={{ y: -3 }} whileTap={{ scale: 0.96 }} className={cn("relative flex min-h-24 flex-col justify-between gap-3 rounded-2xl border border-line bg-panel p-4 has-focus-visible:outline-3", m === "bypass" && !on && "text-bad")}>
              <input type="radio" name="mode" className="sr-only" checked={on} onChange={() => pick(m)} />
              {on && <motion.span layoutId="gate" className={cn("absolute -inset-px rounded-2xl", m === "bypass" ? "bg-bad" : "bg-ai")} />}
              <Icon size={22} className={cn("relative", on && (m === "bypass" ? "text-bg" : "text-on"))} />
              <span className={cn("relative font-bold leading-tight", on && (m === "bypass" ? "text-bg" : "text-on"))}>{MODES[m].name}</span>
            </motion.label>
          );
        })}
      </fieldset>
      <Powers mode={shown} />
      <AnimatePresence mode="wait">
        {warning > 0 && (
          <motion.div key={warning} role="alert" initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4 rounded-2xl border-2 border-bad bg-panel p-6">
            <p className="text-bad">Warning {warning} of 2</p>
            {warning === 1 ? (
              <>
                <h3 className="mt-2 text-[1.35rem]">Nobody will be watching</h3>
                <p className="mt-3 max-w-[56ch]">
                  {ai.name} will run any command and delete any file without asking. One wrong step, or one trick hidden in a web page it reads, can wipe your files or send them to someone. There is no undo.
                </p>
                <p className="mt-3 max-w-[56ch] font-semibold">Auto already does nearly everything by itself. Choose that unless you know why you need this.</p>
              </>
            ) : (
              <>
                <h3 className="mt-2 text-[1.35rem]">Last check</h3>
                <p className="my-3 max-w-[56ch]">Is everything on this PC backed up, and are you signed out of your bank? After you slide, a box on this PC asks one last time. Bypass then stays on until you change it, also after a restart.</p>
                <SlideToConfirm
                  label="Slide to turn on Bypass"
                  confirmingLabel="Answer the box on this PC"
                  doneLabel="Bypass is on"
                  onConfirm={async () => {
                    await must(act({ id: ai.id, action: "mode", mode: "bypass" }));
                    setTimeout(() => setWarning(0), 700);
                  }}
                />
              </>
            )}
            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" className="btn btn-sign" onClick={() => setWarning(0)}>
                Keep {MODES[ai.mode].name}
              </button>
              {warning === 1 && (
                <button type="button" className="btn btn-bad" onClick={() => setWarning(2)}>
                  I understand, go on
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

// The page each browser keeps its extensions on.
const BROWSERS: Record<string, string> = { Brave: "brave://extensions", Chrome: "chrome://extensions", Edge: "edge://extensions", Opera: "opera://extensions", Vivaldi: "vivaldi://extensions" };
type Browser = string;

/** Drawn, not screenshots, so they stay right when a browser changes its style. */
function Picture({ step, browser }: { step: number; browser: Browser }) {
  const side = browser === "Edge";
  const t = { className: "fill-ink font-bold", fontSize: 15 };
  const ring = "fill-none stroke-ink stroke-[3]";
  const arrow = { className: "fill-none stroke-ink stroke-[5]", strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <svg viewBox="0 0 480 210" aria-hidden="true" className="w-full rounded-2xl bg-panel">
      <rect className="fill-sunk" width="480" height="44" />
      <rect className="fill-panel" x="70" y="9" width="340" height="26" rx="6" />
      <circle className="fill-line" cx="24" cy="22" r="7" />
      <circle className="fill-line" cx="47" cy="22" r="7" />
      <text x="84" y="27" {...t}>
        {BROWSERS[browser]}
      </text>
      {step === 0 && (
        <>
          <rect className={ring} x="65" y="4" width="350" height="36" rx="9" />
          <path d="M240 130V58M222 77l18-19 18 19" {...arrow} />
          <text x="240" y="164" textAnchor="middle" {...t}>
            Paste here, press Enter
          </text>
        </>
      )}
      {step === 1 && (
        <g transform={side ? "translate(-316 118)" : ""}>
          <rect className="fill-ink" x="326" y="54" width="148" height="38" rx="9" />
          <text x="336" y="78" fontSize="14" className="fill-bg font-bold">
            Developer mode
          </text>
          <rect className="fill-bg" x="444" y="65" width="24" height="15" rx="7.5" />
          <circle className="fill-ink" cx="460" cy="72.5" r="5" />
          {side ? <path d="M580 73H492M511 55l-19 18 19 18" {...arrow} /> : <path d="M400 168V106M382 125l18-19 18 19" {...arrow} />}
        </g>
      )}
      {step === 2 && (
        <g transform={side ? "translate(130 0)" : ""}>
          <rect className="fill-ink" x="18" y="62" width="136" height="38" rx="9" />
          <text x="86" y="86" textAnchor="middle" fontSize="15" className="fill-bg font-bold">
            Load unpacked
          </text>
          <rect className="fill-sunk" x="168" y="62" width="96" height="38" rx="9" />
          <path d="M86 178V114M68 133l18-19 18 19" {...arrow} />
        </g>
      )}
      {step === 3 && (
        <>
          <rect className="fill-sunk" x="44" y="58" width="392" height="138" rx="9" />
          <path d="M72 88h26l8 9h38v38H72z" className="fill-ink" />
          <text x="156" y="118" {...t}>
            extension
          </text>
          <rect className={ring} x="60" y="76" width="180" height="70" rx="9" />
          <rect className="fill-ink" x="296" y="150" width="124" height="34" rx="8" />
          <text x="358" y="172" textAnchor="middle" fontSize="15" className="fill-bg font-bold">
            Select Folder
          </text>
        </>
      )}
    </svg>
  );
}

const FREE = ["web-chatgpt", "web-gemini", "web-deepseek", "web-qwen", "web-kimi", "web-t3"];
const ANYWHERE = ["claude", "grok", "mistral"];

/** The first thing a new person sees: the two ways to use this, and what each one asks of them. */
export function Start() {
  const { state } = useApp();
  const ready = state.setup.find((s) => s.id === "extension")?.ok;
  const ways = [
    {
      ids: FREE,
      title: "A free AI website, on this PC",
      tag: "No key, no connector",
      steps: [`Add the extension to ${state.browser || "your browser"}, once`, "Open an AI and turn the switch on above the message box", "Tell it what to do"],
      go: ready ? "Pick an AI" : "Add the extension",
      href: "#/extension",
      done: ready,
    },
    {
      ids: ANYWHERE,
      title: "Claude, from anywhere",
      tag: "Also from your phone. One key",
      steps: ["Turn on phone access, with a free Tailscale account", "Make a key here and paste it into Claude's connector page", "Ask Claude from any device"],
      go: state.online ? "Make the key" : "Turn on phone access",
      href: state.online ? "#/ai/claude" : "#/setup",
      done: state.online,
    },
  ];
  return (
    <>
      <Banner title="How do you want to use it?" text="Pick one. You can add the other later." />
      <Wrap className="grid gap-6 pb-20 pt-10 lg:grid-cols-2">
        {ways.map((w, i) => (
          <motion.a key={w.title} href={w.href} {...spot} style={paint(w.ids[0])} initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 200, damping: 22, delay: i * 0.1 }} whileHover={{ y: -6 }} className="spot group flex flex-col rounded-[26px] border border-line bg-panel p-7 sm:p-9">
            <span className="flex">
              {w.ids.map((id, n) => (
                <motion.span key={id} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ type: "spring", stiffness: 260, damping: 18, delay: 0.25 + n * 0.06 }} className="-mr-2.5">
                  <Tile id={id} className="size-14 text-[1.8rem] transition-[margin] duration-300 group-hover:mr-3" />
                </motion.span>
              ))}
            </span>
            <h2 className="mt-7 text-[1.7rem]">{w.title}</h2>
            <p className="mt-2 font-semibold text-good">{w.tag}</p>
            <ol className="mb-8 mt-6 grid gap-3.5">
              {w.steps.map((s, n) => (
                <li key={s} className="flex items-center gap-3.5">
                  <span className={cn("wide grid size-9 shrink-0 place-items-center rounded-full border border-line", n === 0 && w.done && "border-good bg-good text-bg")}>{n === 0 && w.done ? <Check size={18} strokeWidth={3} aria-label="Done" /> : n + 1}</span>
                  {s}
                </li>
              ))}
            </ol>
            <span className={cn("btn mt-auto self-start", i === 0 && "btn-sign")}>{w.go}</span>
          </motion.a>
        ))}
      </Wrap>
    </>
  );
}

/** Adding the extension, once, to the browser this person really uses. Not tied to any one AI. */
export function ExtensionPage() {
  const { state, act } = useApp();
  const known = state.browser in BROWSERS;
  const browser = known ? state.browser : (state.browsers[0] ?? "Chrome");
  const ok = state.setup.find((s) => s.id === "extension")?.ok;
  const steps: [string, ReactNode][] = [
    [`Copy this and paste it into ${browser}'s address bar. Browsers don't let a page open it for you.`, <Copy key="a" label="address" value={BROWSERS[browser]} />],
    [`Turn on Developer mode, ${browser === "Edge" ? "on the left side" : "at the top right"}.`, null],
    ["Click Load unpacked. A window opens to choose a folder.", null],
    ["Paste this folder at the top of that window, press Enter, then click Select Folder.", <Copy key="f" label="folder" value={state.folder} />],
  ];
  return (
    <>
      <Banner title={ok ? "The extension is connected" : `Add it to ${browser}`} text={ok ? "Pick an AI. It opens in your browser, with an on/off switch above the message box." : "Four steps, once. After that every AI website can use this PC."} />
      <Wrap className="pb-20 pt-8">
        {ok ? (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {Object.entries(state.sites).map(([id, s], i) => (
              <motion.li key={id} initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 280, damping: 20, delay: i * 0.03 }}>
                <button type="button" {...spot} style={paint(id)} onClick={() => act({ id, action: "chats" })} className="spot group grid h-full w-full justify-items-center gap-3 rounded-[22px] border border-line bg-panel px-3 py-6 text-center font-semibold">
                  <Tile id={id} className="size-16 text-[2.1rem] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110" />
                  {s.name.replace(/ \(.*\)/, "")}
                </button>
              </motion.li>
            ))}
          </ul>
        ) : (
          <>
            {!known && <p className="mb-4 font-semibold">{state.browser ? `${state.browser} can't run this extension. Pick one of these instead.` : "Windows did not say which browser you use. Pick yours."}</p>}
            <div className="flex flex-wrap gap-2.5">
              {(state.browsers.length ? state.browsers : Object.keys(BROWSERS)).map((b) => (
                <button type="button" key={b} aria-pressed={b === browser} onClick={() => act({ action: "setting", name: "browser", value: b })} className={cn("btn relative", b === browser && "border-transparent text-bg")}>
                  {b === browser && <motion.span layoutId="browser" className="absolute -inset-px rounded-[9px] bg-ink" />}
                  <span className="relative">{b}</span>
                </button>
              ))}
            </div>
            {browser === "Edge" && (
              <p className="mt-6 flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-panel p-5">
                <span className="flex-[1_1_300px]">Edge can skip these steps: a window of its own, with the extension already in it. You sign in to your AIs again there.</span>
                <button type="button" className="btn" onClick={() => act({ action: "edge-window" })}>
                  Open that window
                </button>
              </p>
            )}
            <ol className="mt-10 grid gap-10">
              {steps.map(([text, more], i) => (
                <motion.li key={i} initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} className="grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
                  <div className="grid grid-cols-[52px_minmax(0,1fr)]">
                    <span className="wide text-2xl leading-none">{i + 1}</span>
                    <div>
                      <p className="font-medium">{text}</p>
                      {more}
                    </div>
                  </div>
                  <Picture step={i} browser={browser} />
                </motion.li>
              ))}
            </ol>
            <p role="status" className="mt-10 text-lg font-semibold">Waiting for the extension. This page changes by itself.</p>
            <p className="mt-2 max-w-[62ch] text-quiet">Still waiting after step 4? Check that the extension's switch is on, then reload this page. If the browser says the manifest is missing, you picked the wrong folder. Firefox and Safari don't work.</p>
          </>
        )}
      </Wrap>
    </>
  );
}

function Facts({ id }: { id: string }) {
  const f = SITE_FACTS[id] ?? NOT_TESTED;
  return (
    <dl className="mt-5 grid max-w-[60ch] grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-quiet">
      <dt className="font-semibold text-ink">Tested</dt><dd>{f.tested}</dd>
      <dt className="font-semibold text-ink">Pictures</dt><dd>{f.pictures}</dd>
      <dt className="font-semibold text-ink">Free limits</dt><dd>{f.limits}</dd>
    </dl>
  );
}

export function AiPage({ id, entry }: { id: string; entry: Entry }) {
  const { state, act } = useApp();
  const [made, setMade] = useState<Key | null>(null);
  const [sure, setSure] = useState<"" | "key" | "remove">("");
  const ai = state.ais.find((a) => a.id === id);
  const web = id in state.sites;
  const ready = state.setup.find((s) => s.id === "extension")?.ok;
  const name = entry.name.replace(/ \(.*\)/, "");
  const makeKey = async () => {
    const key = await act<Key>({ id, action: "key" });
    setSure("");
    if (key) {
      setMade(key);
      scrollTo({ top: 0 });
    }
  };
  const steps = web ? ["Open it and sign in, if you haven't.", "Turn the switch on above the message box.", "Ask for something, such as: what is on my screen?"] : (entry.steps ?? []);
  return (
    <>
      <div className="wash">
        <Wrap className="flex flex-wrap items-center justify-between gap-10 pb-12 pt-10 lg:pb-0">
          <div className="relative lg:pb-10">
            <motion.span className="mb-6 block w-fit" initial={{ scale: 0.3, rotate: -35 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 210, damping: 13 }}>
              <Tile id={id} className="size-20 text-[2.8rem]" />
            </motion.span>
            <h1 className="text-[clamp(2.4rem,6.4vw,4.8rem)]">{name}</h1>
            <p className="mt-4 text-lg">{ai ? `${MODES[ai.mode].name}. ${ai.seen ? `Last used ${ago(ai.seen).toLowerCase()}.` : "Not used yet."}` : web ? "Free account. In a browser on this PC, no key." : entry.free}</p>
            {web && <Facts id={id} />}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              {web && !ready && (
                <a className="btn btn-sign" href="#/extension">
                  Add the extension first
                </a>
              )}
              {web && (
                <button type="button" className={cn("btn", ready && "btn-sign")} onClick={() => act({ id, action: "chats" })}>
                  Open {name}
                  {state.browser && ` in ${state.browser}`}
                </button>
              )}
              {!web && !ai && state.online && (
                <button type="button" className="btn btn-sign" onClick={makeKey}>
                  Make its key
                </button>
              )}
              {!web && !state.online && (
                <a className="btn btn-sign" href="#/setup">
                  Turn on phone access first
                </a>
              )}
            </div>
          </div>
          {!ai && <Logo id={id} className="floaty pointer-events-none text-[17rem] opacity-15 max-lg:hidden" />}
          {ai && (
            <motion.div layoutId={`pass-${id}`} className="drop-shadow-[0_10px_20px_rgb(15_20_35/.16)] max-lg:hidden lg:-mb-16" initial={{ rotate: 2 }} animate={{ rotate: 2 }}>
              <Tilt rotationFactor={5}>
                <Pass ai={ai} onTear={() => {
                    setSure("remove");
                    document.getElementById("end")?.scrollIntoView({ block: "center" });
                  }} />
              </Tilt>
            </motion.div>
          )}
        </Wrap>
      </div>

      <Wrap className="pb-20 pt-14 lg:pt-28">
        <div className="grid gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <section>
            {made && (
              <motion.div initial={{ clipPath: "inset(0 0 100% 0)" }} animate={{ clipPath: "inset(0 0 0% 0)" }} transition={{ duration: 0.7, ease: [0.23, 1, 0.32, 1] }} className="mb-10 rounded-2xl border border-line bg-panel p-6">
                <h2 className="text-[1.6rem]">Its key</h2>
                <Copy label="address" value={made.address} />
                {made.key && <Copy label="key" value={made.key} />}
                <p className="mt-4 font-semibold">Shown until you leave this page. This PC keeps only a fingerprint of it. Treat it like a password: it works from anywhere.</p>
              </motion.div>
            )}
            <h2 className="text-[1.6rem]">{web ? "Three steps" : "Connect it"}</h2>
            <ol className="mt-5 grid gap-4">
              {steps.map((s, i) => (
                <li key={s} className="grid grid-cols-[36px_minmax(0,1fr)] items-baseline">
                  <span className="wide text-xl">{i + 1}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
            {!web && entry.link && (
              <a className="btn mt-7" href={entry.link} target="_blank" rel="noreferrer">
                Open {name}
              </a>
            )}
            {ai && (
              <>
                <h2 className="mb-5 mt-14 text-[1.6rem]">What it did</h2>
                <Board lines={state.log.filter((l) => l.ai === ai.name).slice(0, 6)} empty="Nothing in the last 50 movements." />
              </>
            )}
          </section>
          {ai ? <Gates ai={ai} /> : <section className="self-start rounded-2xl border border-line bg-panel p-7"><h2 className="text-[1.4rem]">No pass yet</h2><p className="mt-2 max-w-[44ch] text-quiet">{web ? `${name} gets one the first time it uses this PC` : "It gets one when you make its key"}, set to {MODES[state.settings.new_mode].name}.</p></section>}
        </div>


        {ai && (
          <section id="end" className="mt-14 border-t border-line pt-8">
            <h2 className="text-[1.6rem]">End its visit</h2>
            {sure ? (
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <p className="mr-3 max-w-[50ch] font-semibold">{sure === "key" ? "The old key stops now. In the AI, remove the connector and add it again with the new key." : web ? "It gets a new pass if you use it again." : "Its key stops working now."}</p>
                <button
                  type="button"
                  className="btn btn-bad"
                  onClick={async () => {
                    if (sure === "key") return makeKey();
                    await act({ id, action: "remove" });
                    location.hash = "#/";
                  }}
                >
                  {sure === "key" ? "Make a new key" : `Remove ${name}`}
                </button>
                <button type="button" className="btn" onClick={() => setSure("")}>
                  Keep it
                </button>
              </div>
            ) : (
              <div className="mt-5 flex flex-wrap gap-3">
                {!web && (
                  <button type="button" className="btn" onClick={() => setSure("key")}>
                    Make a new key
                  </button>
                )}
                <button type="button" className="btn" onClick={() => setSure("remove")}>
                  Take its pass
                </button>
              </div>
            )}
          </section>
        )}
      </Wrap>
    </>
  );
}
