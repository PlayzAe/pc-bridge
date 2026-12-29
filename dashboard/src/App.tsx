import { History, House, LayoutGrid, ListChecks, Moon, Palette, Power, Settings2, Sun } from "lucide-react";
import { LayoutGroup, MotionConfig, motion } from "motion/react";
import { type ReactNode, useEffect, useState } from "react";
import { paint } from "./ais";
import { Bridge, DEMO, useApp, useBridge } from "./api";
import { useLook } from "./look";
import { Activity, Appearance, Home, Setup, Settings } from "./pages";
import { AiPage, AllAis, ExtensionPage, Start } from "./pages-ai";

const NAV = [
  ["", "Home", House],
  ["ais", "AIs", LayoutGrid],
  ["activity", "Activity", History],
  ["setup", "Setup", ListChecks],
  ["settings", "Settings", Settings2],
  ["look", "Look", Palette],
] as const;

const read = () => location.hash.replace(/^#\/?/, "");

export default function App() {
  const { state, offline, problem, act } = useBridge();
  const [look, setLook] = useLook();
  const [route, setRoute] = useState(read);

  useEffect(() => {
    const go = () => {
      setRoute(read());
      scrollTo(0, 0);
    };
    addEventListener("hashchange", go);
    return () => removeEventListener("hashchange", go);
  }, []);

  const id = route.startsWith("ai/") ? route.slice(3) : "";
  const entry = state && (state.sites[id] ?? state.catalog[id]);
  const title = entry?.name ?? NAV.find(([r]) => r === route)?.[1] ?? "Home";
  useEffect(() => {
    document.title = title === "Home" ? "PC Bridge" : `${title} - PC Bridge`;
  }, [title]);

  if (offline || !state) {
    return (
      <main className="grid min-h-dvh content-center gap-5 px-6 sm:px-14">
        <h1 className="text-[clamp(2.2rem,5vw,3.6rem)]">{offline.startsWith("No AI") ? "The bridge is stopped" : offline ? "The bridge is not running" : "Opening"}</h1>
        {offline && <p className="max-w-[52ch] text-xl font-medium">{offline}</p>}
      </main>
    );
  }

  let page: ReactNode;
  if (entry) page = <AiPage id={id} entry={entry} key={id} />;
  else if (route === "ais") page = <AllAis />;
  else if (route === "start" || (route === "" && !state.ais.length)) page = <Start />;
  else if (route === "extension") page = <ExtensionPage />;
  else if (route === "activity") page = <Activity />;
  else if (route === "setup") page = <Setup />;
  else if (route === "settings") page = <Settings />;
  else if (route === "look") page = <Appearance look={look} setLook={setLook} />;
  else page = <Home />;

  return (
    <Bridge.Provider value={{ state, act }}>
      <MotionConfig reducedMotion={look.animate ? "never" : "always"} transition={{ type: "spring", stiffness: 260, damping: 28 }}>
        <LayoutGroup>
          <div style={entry ? paint(id) : undefined} className="max-sm:pb-24">
            {state.update && (
              <a href={state.update.url} target="_blank" rel="noreferrer" className="block bg-sign px-6 py-2.5 text-center text-sm font-semibold text-on-sign hover:underline">
                Update ready: v{state.update.version} (you have v{state.version}). Get it on GitHub, then re-run install.bat.
              </a>
            )}
            <Nav current={id ? "ais" : route === "extension" ? "setup" : route} tinted={Boolean(entry)} dark={look.theme === "dark" || (look.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches)} setDark={(d) => setLook({ theme: d ? "dark" : "light" })} />
            {problem && (
              <p role="alert" className="bg-bad px-6 py-3 text-center font-bold text-bg">
                {problem}
              </p>
            )}
            <motion.div key={route} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}>
              {page}
            </motion.div>
            {state.test && <Foot>This is the test copy. Your real bridge is not touched.</Foot>}
            {DEMO && <Foot>Sample data. Nothing here is connected to a PC.</Foot>}
            <Foot>
              Made by{" "}
              <a href="https://github.com/PlayzAe" target="_blank" rel="noreferrer" className="font-semibold text-ink underline underline-offset-4">
                PlayzAe
              </a>
            </Foot>
          </div>
        </LayoutGroup>
      </MotionConfig>
    </Bridge.Provider>
  );
}

const Foot = ({ children }: { children: ReactNode }) => <p className="px-6 pb-8 text-center text-quiet">{children}</p>;

function Nav({ current, tinted, dark, setDark }: { current: string; tinted: boolean; dark: boolean; setDark: (d: boolean) => void }) {
  return (
    <header className={tinted ? "wash" : ""}>
      <div className="mx-auto flex max-w-[1240px] items-center gap-x-3 px-5 sm:gap-x-4 py-4 sm:px-10">
        <a href="#/" className="wide mr-4 text-xl max-lg:mr-0">
          PC Bridge
        </a>
        {/* On a phone this is a dock at the bottom, under your thumb. */}
        <nav aria-label="Pages" className="max-sm:fixed max-sm:inset-x-3 max-sm:bottom-3 max-sm:z-20 max-sm:rounded-[20px] max-sm:border max-sm:border-line max-sm:bg-panel max-sm:p-1.5 max-sm:shadow-[0_12px_40px_-8px_rgb(10_14_25/.45)]">
          <ul className="flex max-sm:grid max-sm:grid-cols-6">
            {NAV.map(([route, name, Icon]) => {
              const here = current === route;
              return (
                <li key={route}>
                  <motion.a href={`#/${route}`} aria-current={here ? "page" : undefined} initial="rest" whileHover="up" whileTap={{ scale: 0.94 }} className={`relative flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-3 font-semibold max-lg:gap-0 max-sm:min-h-13 max-sm:flex-col max-sm:gap-0.5 max-sm:px-0 max-sm:text-[11px] ${here ? "text-on-sign" : ""}`}>
                    {here && <motion.span layoutId="here" className="absolute inset-0 rounded-[10px] bg-sign max-sm:rounded-[14px]" />}
                    <motion.span variants={{ rest: { y: 0, rotate: 0 }, up: { y: -2, rotate: -8 } }} transition={{ type: "spring", stiffness: 500, damping: 12 }} className="relative sm:max-lg:hidden">
                      <Icon size={18} strokeWidth={2.2} />
                    </motion.span>
                    <span className="relative">{name}</span>
                  </motion.a>
                </li>
              );
            })}
          </ul>
        </nav>
        <motion.button type="button" aria-label={dark ? "Switch to light" : "Switch to dark"} onClick={() => setDark(!dark)} whileTap={{ scale: 0.85, rotate: 40 }} className="ml-auto grid size-11 place-items-center rounded-full border border-line bg-panel hover:border-ink">
          {dark ? <Sun size={19} /> : <Moon size={19} />}
        </motion.button>
        <Stop />
      </div>
    </header>
  );
}

/** Cuts every AI off and ends the program, so nobody has to hunt for a window or press Ctrl+C. */
function Stop() {
  const { act } = useApp();
  return (
    <>
      <button type="button" aria-label="Stop the bridge" title="Stop the bridge" popoverTarget="stop" className="grid size-11 place-items-center rounded-full border border-line bg-panel text-bad transition-colors hover:border-bad">
        <Power size={19} strokeWidth={2.4} />
      </button>
      <div id="stop" popover="auto" role="dialog" aria-label="Stop the bridge" className="pop fixed inset-auto right-4 top-18 m-0 w-[min(330px,calc(100vw-32px))] origin-top-right rounded-[20px] border border-line bg-panel p-6 text-ink shadow-[0_18px_50px_-12px_rgb(10_14_25/.4)] xl:right-[calc(50vw-580px)]">
        <h2 className="text-[1.25rem]">Stop the bridge?</h2>
        <p className="mt-2 text-quiet">Every AI loses this PC at once. Keys and settings are kept. To start again, open start.bat.</p>
        <div className="mt-5 flex gap-3">
          <button type="button" className="btn border-bad bg-bad text-bg" onClick={() => act({ action: "stop" })}>
            Stop it
          </button>
          <button type="button" className="btn" popoverTarget="stop" popoverTargetAction="hide">
            Keep it on
          </button>
        </div>
      </div>
    </>
  );
}
