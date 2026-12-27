import { AppWindow, Blocks, BookOpen, Camera, Check, CirclePlay, ClipboardCheck, Clock3, FolderOpen, Globe, Keyboard, Monitor, Moon, MousePointerClick, Power, ScanText, Settings2, ShieldQuestion, Smartphone, Sun, SunMoon, Terminal, Trash2, Wrench, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useState } from "react";
import { MODES, paint } from "./ais";
import { type Line, useApp } from "./api";
import { cn } from "./lib/utils";
import { Logo, Tile } from "./logo";
import { type Look, SIGNS, type Sign } from "./look";
import { Panel, Row, Switch } from "./ui/bits";
import { BridgeMap } from "./ui/bridge-map";
import { Flap, Pass } from "./ui/pass";
import SlideToConfirm from "./ui/slide-to-confirm";
import { SlidingNumber } from "./ui/sliding-number";
import VerticalCutReveal from "./ui/vertical-cut-reveal";

/** For the slider: a refused or failed action has to send it back, not say it is done. */
export async function must<T>(work: Promise<T | null>) {
  const result = await work;
  if (result === null) throw new Error("not done");
  return result;
}

export const Wrap = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn("mx-auto max-w-[1240px] px-5 sm:px-10", className)}>{children}</div>;

export function Banner({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <Wrap className="pb-2 pt-12 sm:pt-16">
      <h1 className="text-[clamp(2.2rem,4.8vw,3.6rem)]">
        <VerticalCutReveal splitBy="words" staggerDuration={0.05} transition={{ type: "spring", stiffness: 210, damping: 26 }}>
          {title}
        </VerticalCutReveal>
      </h1>
      {text && <p className="mt-4 max-w-[58ch] text-lg text-quiet">{text}</p>}
      {children}
    </Wrap>
  );
}

const TOOLS: Record<string, [string, typeof Camera]> = {
  Screenshot: ["Took a screenshot", Camera],
  Snapshot: ["Read the screen", ScanText],
  PowerShell: ["Ran a command", Terminal],
  FileSystem: ["Files", FolderOpen],
  App: ["Opened an app", AppWindow],
  Click: ["Clicked", MousePointerClick],
  Type: ["Typed", Keyboard],
  Shortcut: ["Pressed keys", Keyboard],
};

/** New lines slide in at the top while you watch. */
export function Board({ lines, empty, full }: { lines: Line[]; empty: string; full?: boolean }) {
  const { state } = useApp();
  if (!lines.length) return <p className="rounded-[22px] border border-line bg-panel p-8 text-quiet">{empty}</p>;
  const id = (name: string) => state.ais.find((a) => a.name === name)?.id ?? "other";
  const count: Record<string, number> = {};
  // Counted from the oldest, so a line keeps its key when a new one comes in above it.
  const keyed = lines.toReversed().map((l) => {
    const k = l.time + l.ai + l.tool + l.detail;
    count[k] = (count[k] ?? 0) + 1;
    return [k + count[k], l] as const;
  }).reverse();
  return (
    <ol className="overflow-hidden rounded-[22px] border border-line bg-panel">
      <AnimatePresence initial={false} mode="popLayout">
        {keyed.map(([key, l]) => {
          const [did, Icon] = TOOLS[l.tool] ?? [l.tool, Wrench];
          const other = l.time.slice(0, 10) !== lines[0].time.slice(0, 10);
          return (
            <motion.li layout="position" key={key} initial={{ opacity: 0, x: -40, backgroundColor: l.ran ? "color-mix(in oklab, var(--good) 26%, var(--panel))" : "color-mix(in oklab, var(--bad) 26%, var(--panel))" }} animate={{ opacity: 1, x: 0, backgroundColor: "var(--panel)" }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 260, damping: 28, backgroundColor: { duration: 1.8 } }} className="grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-4 border-b border-line px-5 py-3 last:border-0">
              <Tile id={id(l.ai)} className="size-11 text-[1.4rem]" />
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-x-2">
                  <b className="font-bold">{l.ai}</b>
                  <span className="inline-flex items-center gap-1.5 text-quiet">
                    <Icon size={15} />
                    {did}
                  </span>
                </span>
                {l.detail && <code className="mt-0.5 block truncate text-quiet" title={l.detail}>{l.detail}</code>}
                {full && <More l={l} />}
              </span>
              <span className="text-right">
                <span className={cn("block font-bold", l.ran ? "text-good" : "text-bad")}>{l.ran ? "Allowed" : "Refused"}</span>
                <span className="block text-sm tabular-nums text-quiet">
                  {other && `${new Date(`${l.time.slice(0, 10)}T12:00`).toLocaleDateString("en", { weekday: "short" })} `}
                  {l.time.slice(11, 16)}
                </span>
              </span>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ol>
  );
}

/** Everything about one action: the whole command, why it was refused, files, and what came back. */
function More({ l }: { l: Line }) {
  const out = l.output ?? "";
  return (
    <details className="mt-1.5 text-sm">
      <summary className="cursor-pointer select-none font-semibold text-quiet hover:text-ink">Details</summary>
      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
        <dt className="text-quiet">Time</dt>
        <dd className="tabular-nums">{l.time}</dd>
        {l.mode && (<><dt className="text-quiet">Mode</dt><dd className="capitalize">{l.mode}</dd></>)}
        {l.full && (<><dt className="text-quiet">Command</dt><dd><pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-tile p-2.5 text-xs">{l.full}</pre></dd></>)}
        {!!l.files?.length && (<><dt className="text-quiet">Files</dt><dd className="break-all">{l.files.join(", ")}</dd></>)}
        {!l.ran && (<><dt className="text-bad">Why refused</dt><dd className="text-bad">{l.why || "Not allowed in this mode, or you said no."}</dd></>)}
        {l.ran && l.ok === false && (<><dt className="text-bad">Result</dt><dd className="text-bad">It ran, but failed</dd></>)}
        {!!l.pictures && (<><dt className="text-quiet">Pictures</dt><dd>{l.pictures} sent back to the chat</dd></>)}
        {out && (<><dt className="text-quiet">Output</dt><dd><pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-tile p-2.5 text-xs">{out}{out.length >= 2000 ? "\n..." : ""}</pre></dd></>)}
        {l.ran && !out && !l.pictures && l.ok === undefined && (<><dt className="text-quiet">Output</dt><dd className="text-quiet">Not recorded (older line, or a connector call)</dd></>)}
      </dl>
    </details>
  );
}

export function Home() {
  const { state, act } = useApp();
  const open = state.ais.filter((a) => a.mode !== "off").length;
  const todo = state.setup.find((s) => s.needed && !s.ok);
  const turn = [-2, 1.2, -0.8, 1.8, -1.4, 0.8];
  return (
    <>
      <Wrap className="grid items-center gap-x-12 gap-y-10 pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:pt-10">
        <div>
          <h1 className="text-[clamp(2.4rem,5vw,4rem)]">
            {open ? <span className="mr-[.28em] inline-block align-bottom"><SlidingNumber value={open} /></span> : "No "}
            {open === 1 ? "AI" : open ? "AIs" : "AI is"} cleared for this PC
          </h1>
          <p className="mt-5 max-w-[42ch] text-lg text-quiet">{state.ais.length ? "A slow pulse means the line is open. When an AI does something here, it flashes green if that was allowed and red if it was refused." : "Free accounts work. Pick an AI, and say what it may do."}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="#/ais" className="btn btn-sign">
              Add an AI
            </a>
            <a href="#/start" className="btn">
              How it works
            </a>
          </div>
        </div>
        <BridgeMap />
      </Wrap>
      <Wrap>
        <ul className="-mx-5 flex snap-x scroll-px-6 gap-5 overflow-x-auto px-6 pb-8 pt-9 sm:-mx-10 sm:px-11 lg:mx-0 lg:flex-wrap lg:gap-y-10 lg:overflow-visible lg:px-1">
          {state.ais.map((a, i) => (
            <motion.li key={a.id} layoutId={`pass-${a.id}`} initial={{ opacity: 0, y: -90 }} animate={{ opacity: 1, y: 0, rotate: turn[i % turn.length] }} transition={{ type: "spring", stiffness: 150, damping: 17, delay: i * 0.06 }} whileHover={{ y: -14, rotate: 0, zIndex: 5 }} className="shrink-0 snap-center drop-shadow-[0_8px_16px_rgb(15_20_35/.13)]">
              <a href={`#/ai/${a.id}`} className="block rounded-[20px]" aria-label={`${a.name}, ${MODES[a.mode].name}`}>
                <Pass ai={a} />
              </a>
            </motion.li>
          ))}
        </ul>

        {todo && (
          <a href="#/setup" className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-bad bg-panel p-6">
            <span>
              <span className="wide block text-2xl">{todo.title} needs you</span>
              <span className="mt-1 block text-quiet">{todo.text}</span>
            </span>
            <span className="btn">Fix it</span>
          </a>
        )}

        <div className="mt-16 flex flex-wrap items-end justify-between gap-6">
          <h2 className="text-[1.75rem]">Latest movements</h2>
          <a className="btn" href="#/activity">
            See all of it
          </a>
        </div>
        <div className="mt-6">
          <Board lines={state.log.slice(0, 5)} empty="Empty so far. Every tool an AI uses is written down here." />
        </div>

        {open > 0 && (
          <div className="my-20 grid items-center gap-6 md:grid-cols-[1fr_380px]">
            <div>
              <h2 className="text-[1.75rem]">Close every gate</h2>
              <p className="mt-3 max-w-[48ch] text-quiet">No AI can use this PC until you open its gate again. Keys and passes are kept.</p>
            </div>
            <SlideToConfirm label="Slide to close them all" doneLabel="All closed" resetAfter={1500} confirmingLabel="Closing" onConfirm={() => must(act({ action: "all-off" }))} />
          </div>
        )}
      </Wrap>
    </>
  );
}

const lines0 = (log: Line[], who: string) => log.filter((l) => !who || l.ai === who);

export function Activity() {
  const { state, act } = useApp();
  const [who, setWho] = useState("");
  const [refused, setRefused] = useState(false);
  const names = [...new Set(state.log.map((l) => l.ai))];
  const id = (name: string) => state.ais.find((a) => a.name === name)?.id ?? "other";
  const allowed = lines0(state.log, who).filter((l) => l.ran).length;
  const total = lines0(state.log, who).length;
  const lines = state.log.filter((l) => (!who || l.ai === who) && (!refused || !l.ran));
  const days = Map.groupBy(lines, (l) => l.time.slice(0, 10));
  const day = (d: string) => new Date(`${d}T12:00`).toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long" });
  return (
    <>
      <Banner title="Activity" text="Every tool an AI used on this PC, and every time it was refused." />
      <Wrap className="py-10">
        <div className="flex flex-wrap gap-2.5">
          {["", ...names].map((n) => (
            <button key={n} type="button" aria-pressed={who === n} onClick={() => setWho(n)} className={cn("btn relative", who === n && "border-transparent text-bg")}>
              {who === n && <motion.span layoutId="who" className="absolute -inset-px rounded-[9px] bg-ink" />}
              <span className="relative flex items-center gap-2">
                {n && <span className="grid size-6 place-items-center rounded-md bg-tile text-base text-ink"><Logo id={id(n)} /></span>}
                {n || "Everyone"}
                <span className="tabular-nums opacity-65">{lines0(state.log, n).length}</span>
              </span>
            </button>
          ))}
          <label className="btn">
            <input type="checkbox" className="size-5 accent-(--ink)" checked={refused} onChange={(e) => setRefused(e.target.checked)} />
            Refused only
          </label>
        </div>
        {total > 0 && (
          <div className="mt-8" role="img" aria-label={`${allowed} allowed, ${total - allowed} refused`}>
            <div className="flex h-3 gap-1">
              <motion.span className="rounded-full bg-good" initial={{ flexGrow: 0 }} animate={{ flexGrow: allowed }} />
              <motion.span className="rounded-full bg-bad" initial={{ flexGrow: 0 }} animate={{ flexGrow: total - allowed }} />
            </div>
            <p className="mt-2.5 flex justify-between font-semibold">
              <span className="text-good">{allowed} allowed</span>
              <span className="text-bad">{total - allowed} refused</span>
            </p>
          </div>
        )}
        {lines.length ? (
          [...days].map(([d, l]) => (
            <section key={d} className="mt-12">
              <h2 className="mb-5 text-[1.4rem]">{day(d)}</h2>
              <Board lines={l} empty="" full />
            </section>
          ))
        ) : (
          <div className="mt-10">
            <Board lines={[]} empty={state.log.length ? "Nothing matches. Choose Everyone, or untick Refused only." : "Empty so far. Ask an AI to take a screenshot and it shows up here."} />
          </div>
        )}
        <p className="mt-10 max-w-[60ch] text-quiet">Shows the last 50. Open Details on a line to see the whole command, the files, why it was refused and the first part of what came back. Typed text and file contents you write are left out, because they can be private. The log stays on this PC.</p>
        <button type="button" className="btn mt-4" onClick={() => act({ action: "open-log" })}>
          Open the whole log
        </button>
      </Wrap>
    </>
  );
}

export function Setup() {
  const { state, act } = useApp();
  const left = state.setup.filter((s) => s.needed && !s.ok).length;
  const fix: Record<string, ReactNode> = {
    extension: (
      <>
        <a className="btn btn-sign" href="#/extension">
          Add it to {state.browser || "your browser"}
        </a>
      </>
    ),
    used: (
      <a className="btn btn-sign" href="#/ais">
        Pick an AI
      </a>
    ),
  };
  const again = (
    <>
      <button type="button" className="btn btn-sign" onClick={() => act({ action: "check" })}>
        Check again
      </button>
      {!state.test && (
        <button type="button" className="btn" onClick={() => act({ action: "phone-access" })}>
          Set up phone access again
        </button>
      )}
    </>
  );
  return (
    <>
      <Banner title={left ? (left === 1 ? "One step left" : `${left} steps left`) : "Everything works"} />
      <Wrap className="py-12">
        <ol>
          {state.setup.map((s, i) => {
            const now = !s.ok && s.needed;
            const next = state.setup[i + 1];
            return (
              <motion.li key={s.id} initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.09 }} className="grid grid-cols-[56px_minmax(0,1fr)] gap-x-4 sm:grid-cols-[72px_minmax(0,1fr)] sm:gap-x-6">
                <span className="relative flex justify-center">
                  {next && (
                    <span className="absolute bottom-0 top-7 w-1 bg-line">
                      <motion.span className="block w-full origin-top bg-good" style={{ height: "100%" }} initial={{ scaleY: 0 }} animate={{ scaleY: s.ok ? 1 : 0 }} transition={{ delay: 0.35 + i * 0.22, duration: 0.4 }} />
                    </span>
                  )}
                  <motion.span animate={{ scale: 1 }} initial={{ scale: 0 }} transition={{ type: "spring", stiffness: 320, damping: 16, delay: 0.1 + i * 0.12 }} className={cn("relative grid size-14 place-items-center rounded-full border-2 bg-panel", s.ok ? "border-good bg-good text-bg" : now ? "border-bad text-bad" : "border-line text-quiet")}>
                    {now && <span className="ring-out absolute inset-0 rounded-full border-2 border-bad [animation-iteration-count:infinite]" />}
                    {s.ok ? (
                      <svg viewBox="0 0 24 24" className="size-7 fill-none stroke-current stroke-3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <motion.path d="M5 12.5l4.6 4.6L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.3 + i * 0.2, duration: 0.35 }} />
                      </svg>
                    ) : (
                      <span className="wide text-xl">{i + 1}</span>
                    )}
                  </motion.span>
                </span>
                <div className={cn("mb-5 rounded-[22px] border border-line bg-panel p-6", now && "border-bad")}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                    <h2 className="text-[1.35rem]">{s.title}</h2>
                    <Flap className={cn("font-semibold", s.ok ? "text-good" : now ? "text-bad" : "text-quiet")} value={s.ok ? "Working" : now ? "To do" : "Optional"} />
                  </div>
                  <p className="mt-2 max-w-[60ch] text-quiet">{s.text}</p>
                  {!s.ok && <div className="mt-5 flex flex-wrap gap-3">{fix[s.id] ?? again}</div>}
                </div>
              </motion.li>
            );
          })}
        </ol>
        <p className="mt-8 text-quiet">Each line checks the real thing every few seconds, and changes by itself.</p>
        {!state.online && !state.test && (
          <div className="mt-14 flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-line bg-panel p-7">
            <div>
              <h2 className="text-[1.35rem]">Use it from your phone</h2>
              <p className="mt-2 max-w-[52ch] text-quiet">Optional. For Claude, Mistral or Grok. Needs a free Tailscale account.</p>
            </div>
            <button type="button" className="btn btn-sign" onClick={() => act({ action: "phone-access" })}>
              Set up phone access
            </button>
          </div>
        )}
      </Wrap>
    </>
  );
}

function Pick<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <fieldset className="flex flex-wrap rounded-xl bg-sunk p-1.5">
      <legend className="sr-only">{label}</legend>
      {options.map(([v, name]) => (
        <label key={v} className="relative grid min-h-11 place-items-center px-4 font-semibold has-focus-visible:outline-3">
          <input type="radio" className="sr-only" name={label} checked={value === v} onChange={() => onChange(v)} />
          {value === v && <motion.span layoutId={`pick-${label}`} className="absolute inset-0 rounded-lg bg-panel shadow-sm" />}
          <span className={cn("relative", value !== v && "text-quiet")}>{name}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function Settings() {
  const { state, act } = useApp();
  const set = (name: string) => (value: string | number) => act({ action: "setting", name, value });
  return (
    <>
      <Banner title="Settings" text="For the bridge on this PC. What each AI may do is on its own page." />
      <Wrap className="grid gap-7 py-12 lg:grid-cols-2">
        <Panel title="When an AI asks" icon={ShieldQuestion}>
          <Row icon={CirclePlay} title="A new AI starts with" text={`${MODES[state.settings.new_mode].short}. Bypass can't be a starting point.`}>
            <Pick label="A new AI starts with" value={state.settings.new_mode} options={(["auto", "manual", "accept", "plan"] as const).map((m) => [m, MODES[m].name])} onChange={set("new_mode")} />
          </Row>
          <Row icon={Clock3} title="A yes lasts" text="After that, the box on this PC asks again.">
            <Pick label="A yes lasts" value={state.settings.yes_seconds} options={[[0, "Once"], [600, "10 min"], [3600, "1 hour"]]} onChange={set("yes_seconds")} />
          </Row>
          <Row icon={ClipboardCheck} title="What is written down" text="Every tool an AI uses. Typed text and file contents are left out.">
            <button type="button" className="btn" onClick={() => act({ action: "open-log" })}>
              Open the log
            </button>
          </Row>
        </Panel>
        <Panel title="This PC" icon={Monitor}>
          {state.test ? (
            <p className="border-t border-line px-6 py-5 text-quiet">Left out of the test copy, so your real setup stays as it is.</p>
          ) : (
            <>
              <Row icon={Globe} title="Open AIs in" text={state.settings.browser ? `Always ${state.settings.browser}.` : state.browser ? `The browser Windows uses: ${state.browser}.` : "Windows did not say which browser it uses, so pick yours."}>
                <Pick label="Open AIs in" value={state.settings.browser} options={[["", "Automatic"], ...state.browsers.map((b) => [b, b] as [string, string])]} onChange={set("browser")} />
              </Row>
              <Row icon={Power} title="Start with Windows" text={state.task ? "On, through an administrator login task from an older version. Change it in Task Scheduler." : "The bridge runs when you sign in."}>
                {state.task ? null : <Switch label="Start with Windows" on={state.startup} onChange={(on) => act({ action: "startup", on })} />}
              </Row>
              <Row icon={Smartphone} title="Phone access" text={state.online ? "On. This PC has a web address, and only an AI with a key gets in." : "Off. Only this PC can reach the bridge."}>
                <button type="button" className="btn" onClick={() => act({ action: "phone-access" })}>
                  {state.online ? "Set up again" : "Set up"}
                </button>
              </Row>
              <Row icon={BookOpen} title="Skills for coding tools" text="Safety rules, shorter answers and usage checks for Claude Code, Codex, Gemini CLI, Qwen Code and OpenCode.">
                <button type="button" className="btn" onClick={() => act({ action: "add-skills" })}>
                  Add skills
                </button>
              </Row>
              <Row icon={Blocks} title="Claude desktop app" text="Adds the tools to the app on this PC. The app asks you itself, and the modes here don't apply to it.">
                <button type="button" className="btn" onClick={() => act({ action: "add-to-claude-app" })}>
                  Add to the app
                </button>
              </Row>
            </>
          )}
          <Row icon={Trash2} title="Uninstall" text="Opens a window that lists what goes, and asks before it removes anything.">
            <button type="button" className="btn btn-bad" onClick={() => act({ action: "uninstall" })}>
              Uninstall
            </button>
          </Row>
        </Panel>
      </Wrap>
    </>
  );
}

const THEMES = { system: ["Same as Windows", SunMoon], light: ["Light", Sun], dark: ["Dark", Moon] } as const;

export function Appearance({ look, setLook }: { look: Look; setLook: (l: Partial<Look>) => void }) {
  return (
    <>
      <Banner title="Look" text="Saved in this browser, on this PC." />
      <Wrap className="grid items-start gap-7 py-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Panel title="Make it yours" icon={Settings2}>
          <fieldset className="border-t border-line px-6 py-6">
            <legend className="sr-only">Light or dark</legend>
            <div className="grid grid-cols-3 gap-3">
              {(Object.keys(THEMES) as Look["theme"][]).map((t) => {
                const [name, Icon] = THEMES[t];
                return (
                  <motion.label key={t} whileHover={{ y: -3 }} whileTap={{ scale: 0.97 }} className="relative grid justify-items-center gap-2 rounded-2xl border border-line px-2 py-5 text-center text-[15px] font-semibold has-focus-visible:outline-3">
                    <input type="radio" name="theme" className="sr-only" checked={look.theme === t} onChange={() => setLook({ theme: t })} />
                    {look.theme === t && <motion.span layoutId="theme" className="absolute -inset-px rounded-2xl border-2 border-sign" />}
                    <Icon size={26} />
                    {name}
                  </motion.label>
                );
              })}
            </div>
          </fieldset>
          <fieldset className="border-t border-line px-6 py-6">
            <legend className="sr-only">Accent</legend>
            <h3 aria-hidden="true" className="text-[1.05rem]">Accent: {look.sign}</h3>
            <p className="mt-1 text-[15px] text-quiet">For the main buttons and the page you are on. Every AI keeps its own colour.</p>
            <div className="mt-5 flex flex-wrap gap-4">
              {(Object.keys(SIGNS) as Sign[]).map((name) => (
                <motion.label whileHover={{ scale: 1.14 }} whileTap={{ scale: 0.88 }} key={name} title={name} className="relative grid size-13 place-items-center rounded-full has-focus-visible:outline-3">
                  <input type="radio" name="accent" aria-label={name} className="sr-only" checked={look.sign === name} onChange={() => setLook({ sign: name })} />
                  {look.sign === name && <motion.span layoutId="accent" className="absolute inset-0 rounded-full border-3 border-ink" />}
                  <span className="grid size-10 place-items-center rounded-full border border-line" style={{ background: `linear-gradient(135deg, ${SIGNS[name][0]} 50%, ${SIGNS[name][1]} 50%)` }} />
                </motion.label>
              ))}
            </div>
          </fieldset>
          <Row icon={Zap} title="Animations" text="On for everyone. Turn them off if this PC is slow, or if movement bothers you.">
            <Switch label="Animations" on={look.animate} onChange={(animate) => setLook({ animate })} />
          </Row>
        </Panel>
        <Preview sign={look.sign} />
      </Wrap>
    </>
  );
}

/** The dashboard in small, so you see a colour before you live with it. */
function Preview({ sign }: { sign: Sign }) {
  const ids = ["claude", "web-chatgpt", "web-gemini"];
  return (
    <motion.div aria-hidden="true" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="overflow-hidden rounded-[22px] border border-line bg-sunk p-6 sm:p-9">
      <div className="overflow-hidden rounded-[18px] border border-line bg-bg shadow-[0_24px_60px_-20px_rgb(10_14_25/.45)]">
        <div className="flex items-center gap-1.5 border-b border-line bg-panel p-3 text-sm font-semibold">
          <span className="rounded-lg bg-sign px-3 py-1.5 text-on-sign transition-colors duration-300">Home</span>
          <span className="px-3">AIs</span>
          <span className="px-3">Activity</span>
        </div>
        <div className="p-5">
          <p className="wide text-xl">3 AIs cleared</p>
          <ul className="mt-4 grid gap-2.5">
            {ids.map((id, i) => (
              <motion.li key={id + sign} initial={{ opacity: 0, x: 26 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }} className="flex items-center gap-3 rounded-xl border border-line bg-panel p-2.5" style={paint(id)}>
                <Tile id={id} className="size-10 text-xl" />
                <span className="grid flex-1 gap-1.5">
                  <span className="h-2 w-2/5 rounded-full bg-ink/75" />
                  <span className="h-2 w-3/4 rounded-full bg-line" />
                </span>
                <Check size={17} className="text-good" />
              </motion.li>
            ))}
          </ul>
          <span className="mt-4 inline-block rounded-lg bg-sign px-4 py-2 text-sm font-semibold text-on-sign transition-colors duration-300">Add an AI</span>
        </div>
      </div>
    </motion.div>
  );
}
