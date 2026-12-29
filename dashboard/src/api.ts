import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { demo } from "./demo";

declare const __DEMO__: boolean;
export const DEMO = __DEMO__;

export type Mode = "auto" | "manual" | "accept" | "plan" | "bypass" | "off";
export type AI = { id: string; name: string; mode: Mode; seen: number | null; web: boolean };
export type Line = { time: string; ai: string; tool: string; detail: string; ran: boolean; full?: string; files?: string[]; mode?: string; why?: string; output?: string; pictures?: number; ok?: boolean };
export type Step = { id: string; ok: boolean; needed: boolean; title: string; text: string };
export type Entry = { name: string; link: string; sign_in?: string; free?: string; steps?: string[] };
export type State = {
  address: string;
  online: boolean;
  test: boolean;
  version: string;
  update: { version: string; url: string } | null;
  browser: string; // the one AIs open in; "" if Windows doesn't say
  browsers: string[]; // installed here, and able to run the extension
  startup: boolean;
  task: boolean;
  folder: string;
  settings: { new_mode: Mode; yes_seconds: number; browser: string };
  ais: AI[];
  catalog: Record<string, Entry>;
  sites: Record<string, Entry>;
  setup: Step[];
  live?: Record<string, boolean>; // AI websites open right now, and whether the switch is on
  log: Line[];
};
export type Key = { address: string; key?: string };

let token = "";
if (!DEMO) {
  // start.bat opens the page with the token after the #. It is kept for this tab only.
  if (/^#[\w-]{30,}$/.test(location.hash)) {
    sessionStorage.token = location.hash.slice(1);
    history.replaceState(null, "", "/");
  }
  token = sessionStorage.token ?? "";
}

async function call<T>(body?: object): Promise<T> {
  if (DEMO) return demo(body) as T;
  const r = await fetch("/api", {
    method: body ? "POST" : "GET",
    headers: { "x-bridge-token": token },
    body: body && JSON.stringify(body),
  });
  const data = await r.json();
  if (data.error) throw new Error(data.error);
  return data;
}

export type Act = <T = object>(body: object) => Promise<T | null>;

export function useBridge() {
  const [state, setState] = useState<State | null>(null);
  const [offline, setOffline] = useState("");
  const [problem, setProblem] = useState("");
  const last = useRef("");

  const stopped = useRef(false);

  const refresh = useCallback(async () => {
    if (stopped.current) return;
    if (location.protocol === "file:") {
      setOffline("This page only works while the bridge runs. Double-click start.bat in the PCBridge folder and it opens by itself.");
      return;
    }
    try {
      const next = await call<State>();
      setOffline("");
      const text = JSON.stringify(next);
      if (text !== last.current) {
        last.current = text;
        setState(JSON.parse(text));
      }
    } catch (e) {
      const text = "Double-click start.bat in the PCBridge folder. If it still doesn't start, look at bridge.log and bridge-server.log there.";
      setOffline(e instanceof TypeError ? text : (e as Error).message);
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 4000);
    return () => clearInterval(timer);
  }, [refresh]);

  const act: Act = useCallback(
    async <T,>(body: object) => {
      try {
        setProblem("");
        const answer = await call<T>(body);
        if ((body as { action?: string }).action === "stop") {
          stopped.current = true;
          setOffline("No AI can reach this PC now. Double-click start.bat in the PCBridge folder when you want it back.");
        }
        return answer;
      } catch (e) {
        setProblem((e as Error).message);
        return null;
      } finally {
        await refresh();
      }
    },
    [refresh],
  );
  return { state, offline, problem, act };
}

export const Bridge = createContext<{ state: State; act: Act }>(null as never);
export const useApp = () => useContext(Bridge);

export function ago(t: number | null) {
  if (!t) return "Never";
  const s = Date.now() / 1000 - t;
  if (s < 90) return "Just now";
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  return s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`;
}
