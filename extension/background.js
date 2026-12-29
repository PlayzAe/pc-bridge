// SPDX-License-Identifier: GPL-3.0-or-later
// Changed for PC Bridge in December 2026: drives a Windows PC instead of Roblox Studio. See extension/README.md.
// background.js - service worker.
// Owns ONE resilient WebSocket to the local bridge (ws://127.0.0.1:PORT).
// Keeping the socket here (not in the content script) avoids https→ws mixed
// content issues and centralises reconnect / timeout logic.
//
// Contract with content.js: every sendMessage ALWAYS gets a response object,
// even when the bridge is offline. The agentic loop must never hang waiting.

const PORT = 8001; // the bridge's first port + 1. install.bat sets it in the installed copy
// The bridge moves up by 10 when a port is taken, see Find-Port in files/bridge-tray.ps1.
// Then the usual places of a normal and a test install, for people who load the downloaded folder instead of the installed one.
const PORTS = [...new Set([PORT, 8001, 8101].flatMap((p) => [0, 10, 20, 30, 40].map((n) => p + n)))];
let portIndex = 0;

// Chat sites where a ZeroScript provider content script runs. Status pushes go
// to every tab matching these. Add the new provider's URL pattern here (and in
// manifest.json content_scripts + host_permissions) when integrating another AI.
const PROVIDER_URLS = ["https://chat.deepseek.com/*", "https://chatgpt.com/*", "https://chat.openai.com/*", "https://gemini.google.com/*", "https://www.kimi.ai/*", "https://kimi.ai/*", "https://chat.z.ai/*", "https://chat.qwen.ai/*", "https://arena.ai/*", "https://www.meta.ai/*", "https://meta.ai/*", "https://aistudio.google.com/*", "https://grok.com/*", "https://chat.mistral.ai/*", "https://www.perplexity.ai/*", "https://t3.chat/*", "https://duck.ai/*"];

const RECONNECT_MIN = 1000;
const RECONNECT_MAX = 5000;
const HEARTBEAT_MS = 10000;
// If no message (incl. pong) arrives within this window while we believe we're
// connected, the socket is half-open: force a reconnect instead of letting
// pending requests slowly time out.
const STALE_SOCKET_MS = 25000;
const REQUEST_TIMEOUT_DEFAULT = 130000; // a bit above the 120s tool timeout

let ws = null;
let connected = false;
let reconnectDelay = RECONNECT_MIN;
let reconnectTimer = null;
let heartbeatTimer = null;
let lastMessageAt = 0; // timestamp of the last frame received from the bridge
let nextId = 1;
const pending = new Map(); // id -> {resolve, timer}
let toolsCache = [];
let mcpAlive = false;
let serversCache = [];
let rules = ""; // the guardrails, sent by the bridge
let update = null; // {version, url} when a newer release is out
let appVersion = ""; // the bridge's version

function log(...a) {
  console.log("[zs-bg]", ...a);
}

// ── WebSocket lifecycle ─────────────────────────────────────────────────
function connect() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
    return;
  }
  clearTimeout(reconnectTimer);
  try {
    ws = new WebSocket(`ws://127.0.0.1:${PORTS[portIndex]}/extension`);
  } catch (e) {
    log("WebSocket ctor failed", e);
    scheduleReconnect();
    return;
  }

  ws.onopen = () => {
    connected = true;
    reconnectDelay = RECONNECT_MIN;
    lastMessageAt = Date.now();
    log("connected to bridge");
    startHeartbeat();
    broadcastStatus();
    sendOpen();
    reloadIfUpdated();
  };

  ws.onmessage = (ev) => {
    lastMessageAt = Date.now();
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    handleBridgeMessage(msg);
  };

  ws.onclose = () => {
    // Never opened on this port: try the next one, quickly until all were tried.
    if (!connected) {
      portIndex = (portIndex + 1) % PORTS.length;
      if (portIndex) reconnectDelay = RECONNECT_MIN / 5;
    }
    connected = false;
    mcpAlive = false;
    serversCache = [];
    stopHeartbeat();
    failAllPending("bridge connection closed");
    broadcastStatus();
    scheduleReconnect();
  };

  ws.onerror = () => {
    // onclose will follow; nothing to do here but avoid an unhandled error.
    try { ws.close(); } catch {}
  };
}

function scheduleReconnect() {
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(connect, reconnectDelay);
  reconnectDelay = Math.min(Math.max(reconnectDelay, RECONNECT_MIN) * 1.7, RECONNECT_MAX);
}

function startHeartbeat() {
  stopHeartbeat();
  heartbeatTimer = setInterval(() => {
    if (connected) {
      // Half-open socket: the WS still reports OPEN but nothing comes through.
      // The pong (and every other frame) refreshes lastMessageAt; if it has
      // gone stale, drop the dead socket so onclose triggers a reconnect.
      if (lastMessageAt && Date.now() - lastMessageAt > STALE_SOCKET_MS) {
        log("socket stale, forcing reconnect");
        try { ws.close(); } catch {}
        return;
      }
      // Keeps the MV3 service worker alive AND detects a half-open socket.
      send({ type: "ping" }).catch(() => {});
    }
  }, HEARTBEAT_MS);
}

function stopHeartbeat() {
  clearInterval(heartbeatTimer);
  heartbeatTimer = null;
}

// Resolve once the socket is OPEN, or false after `timeout` ms.
function waitForConnection(timeout = 8000) {
  return new Promise((resolve) => {
    if (connected && ws && ws.readyState === WebSocket.OPEN) return resolve(true);
    connect(); // nudge a (re)connection - important after a worker wake-up
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (connected && ws && ws.readyState === WebSocket.OPEN) {
        clearInterval(iv);
        resolve(true);
      } else if (Date.now() - t0 > timeout) {
        clearInterval(iv);
        resolve(false);
      }
    }, 100);
  });
}

// ── request/response over the socket ────────────────────────────────────
async function send(obj, timeout = REQUEST_TIMEOUT_DEFAULT) {
  // The MV3 service worker can be suspended; the first message after a wake-up
  // arrives before the socket has re-opened. Wait for it instead of failing -
  // otherwise Kimi wrongly hears "bridge offline".
  if (!connected || !ws || ws.readyState !== WebSocket.OPEN) {
    await waitForConnection(8000);
  }
  return new Promise((resolve) => {
    if (!connected || !ws || ws.readyState !== WebSocket.OPEN) {
      resolve({ ok: false, kind: "disconnected", error: "bridge not connected" });
      return;
    }
    const id = nextId++;
    const payload = { ...obj, id };
    const timer = setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        resolve({ ok: false, kind: "timeout", error: "bridge did not respond in time" });
      }
    }, timeout);
    pending.set(id, { resolve, timer });
    try {
      ws.send(JSON.stringify(payload));
    } catch (e) {
      clearTimeout(timer);
      pending.delete(id);
      resolve({ ok: false, kind: "disconnected", error: String(e) });
    }
  });
}

function handleBridgeMessage(msg) {
  if (typeof msg.rules === "string") rules = msg.rules;
  if ("update" in msg) update = msg.update;
  if (typeof msg.version === "string") appVersion = msg.version;
  if (msg.type === "connected") {
    mcpAlive = !!msg.mcp_alive;
    if (Array.isArray(msg.tools)) toolsCache = msg.tools;
    if (Array.isArray(msg.servers)) serversCache = msg.servers;
    broadcastStatus();
    return;
  }
  if (msg.type === "pong") {
    if (JSON.stringify(msg.modes) !== JSON.stringify(modes)) {
      modes = msg.modes || {};
      broadcastStatus();
    }
    resolvePending(msg.id, { ok: true });
    return;
  }
  if (msg.type === "tools") {
    if (Array.isArray(msg.tools)) toolsCache = msg.tools;
    if (Array.isArray(msg.servers)) serversCache = msg.servers;
    mcpAlive = !!msg.mcp_alive;
    resolvePending(msg.id, { ok: true, tools: toolsCache });
    broadcastStatus();
    return;
  }
  if (msg.type === "tool_result") {
    resolvePending(msg.id, msg.ok
      ? { ok: true, text: msg.text, images: msg.images || [] }
      : { ok: false, kind: msg.kind, error: msg.error });
    return;
  }
  if (msg.type === "error") {
    resolvePending(msg.id, { ok: false, error: msg.error });
    return;
  }
}

function resolvePending(id, value) {
  const p = pending.get(id);
  if (!p) return;
  clearTimeout(p.timer);
  pending.delete(id);
  p.resolve(value);
}

function failAllPending(reason) {
  for (const [, p] of pending) {
    clearTimeout(p.timer);
    p.resolve({ ok: false, kind: "disconnected", error: reason });
  }
  pending.clear();
}

// ── status push to any open DeepSeek tab + popup ─────────────────────────
let modes = {}; // site -> what the dashboard lets it do
function statusObj() {
  return { type: "zs-status", connected, mcpAlive, rules, modes, tools: toolsCache.length, servers: serversCache, update, version: appVersion };
}

function broadcastStatus() {
  chrome.runtime.sendMessage(statusObj()).catch(() => {});
  chrome.tabs.query({ url: PROVIDER_URLS }, (tabs) => {
    for (const t of tabs) chrome.tabs.sendMessage(t.id, statusObj()).catch(() => {});
  });
}

// ── Which AI sites are open, for the dashboard ───────────────────────────
const open = new Map(); // tab id -> { site, on }
function sendOpen() {
  if (!connected || !ws || ws.readyState !== WebSocket.OPEN) return;
  const sites = {};
  for (const { site, on } of open.values()) sites[site] = sites[site] || on;
  try { ws.send(JSON.stringify({ type: "presence", sites })); } catch {}
}
const gone = (id) => { if (open.delete(id)) sendOpen(); };
chrome.tabs.onRemoved.addListener(gone);
chrome.tabs.onUpdated.addListener((id, change) => { if (change.status === "loading") gone(id); });

// ── Updating ──────────────────────────────────────────────────────────────
// A browser keeps running the extension's old files after an update, and the open chats keep an
// old copy too. So look at the files whenever the bridge starts, and load the new ones when no AI is working.
async function fingerprint() {
  const m = chrome.runtime.getManifest();
  const files = ["manifest.json", "background.js", ...new Set(m.content_scripts.flatMap((c) => [...c.js, ...(c.css || [])]))];
  const all = await Promise.all(files.map((f) => fetch(chrome.runtime.getURL(f)).then((r) => r.text(), () => "")));
  const sum = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(all.join("\0")));
  return [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function reloadIfUpdated() {
  try {
    const now = await fingerprint();
    const { loaded } = await chrome.storage.session.get("loaded"); // forgotten when the extension reloads
    if (!loaded) return void chrome.storage.session.set({ loaded: now });
    if (loaded === now) return;
    const tabs = await chrome.tabs.query({ url: PROVIDER_URLS });
    const idle = await Promise.all(tabs.map((t) => chrome.tabs.sendMessage(t.id, { type: "pcb-idle" }).then((r) => !!r?.idle, () => true)));
    if (idle.includes(false)) return void setTimeout(reloadIfUpdated, 20000);
    await chrome.storage.local.set({ refresh: tabs.map((t) => t.id) });
    chrome.runtime.reload();
  } catch (e) {
    log("update check", e);
  }
}
chrome.storage.local.get("refresh").then(({ refresh }) => {
  if (!refresh) return;
  chrome.storage.local.remove("refresh");
  for (const id of refresh) chrome.tabs.reload(id).catch(() => {});
});

// ── messages from content.js / popup.js ─────────────────────────────────
const helpers = new Map(); // id -> { tabId, windowId, task, parent, done, result }
chrome.windows.onRemoved.addListener((windowId) => {
  for (const h of helpers.values()) if (h.windowId === windowId && !h.done) { h.done = true; h.result = "(the helper window was closed before it finished)"; }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    switch (msg.type) {
      case "status":
        if (!connected) connect(); // self-heal after a worker wake-up
        sendResponse(statusObj());
        break;
      case "list_tools": {
        // Prefer a live refresh; fall back to cache so the loop never stalls.
        // 10s, not 25s: a catalogue request only blocks this long when one of the
        // MCP servers is dead (typically Roblox in a degraded, Blender-only
        // session), and in that exact case we already hold a perfectly good cached
        // catalogue. Waiting the full 25s just froze the boot for no new data.
        const r = await send({ type: "list_tools" }, 10000);
        if (r.ok) sendResponse({ ok: true, tools: r.tools, rules });
        else sendResponse({ ok: toolsCache.length > 0, tools: toolsCache, error: r.error });
        break;
      }
      case "call_tool": {
        const timeout = (msg.timeout || 120000) + 10000;
        const r = await send(
          { type: "call_tool", site: sender.tab ? new URL(sender.tab.url).hostname : "", name: msg.name, arguments: msg.arguments, timeout: msg.timeout },
          timeout
        );
        sendResponse(r);
        break;
      }
      case "presence":
        if (sender.tab) {
          open.set(sender.tab.id, { site: new URL(sender.tab.url).hostname, on: !!msg.on });
          sendOpen();
        }
        sendResponse({ ok: true });
        break;
      case "set_mode":
        sendResponse(await send({ type: "set_mode", site: sender.tab ? new URL(sender.tab.url).hostname : "", mode: msg.mode }, 5000));
        break;
      // Helpers: another AI site in its own window works on part of a job and reports back.
      case "helper_open": {
        const id = Math.random().toString(36).slice(2, 10);
        try {
          const w = await chrome.windows.create({ url: msg.url, focused: true, width: 1000, height: 820 }) // must be on screen: Chrome pauses covered windows;
          const tabId = w.tabs && w.tabs[0] && w.tabs[0].id;
          helpers.set(id, { tabId, windowId: w.id, task: msg.task, parent: sender.tab && sender.tab.id, done: false, result: "" });
          sendResponse({ ok: true, id });
        } catch (e) {
          sendResponse({ ok: false, error: String((e && e.message) || e) });
        }
        break;
      }
      case "helper_whoami": {
        const mine = [...helpers.entries()].find(([, h]) => sender.tab && h.tabId === sender.tab.id && !h.done);
        sendResponse(mine ? { ok: true, id: mine[0], task: mine[1].task } : { ok: false });
        break;
      }
      case "helper_done": {
        const h = helpers.get(msg.id);
        if (h && sender.tab && h.tabId === sender.tab.id) {
          h.done = true;
          h.result = String(msg.result || "").slice(0, 20000);
          setTimeout(() => chrome.windows.remove(h.windowId).catch(() => {}), 3000); // free the memory
        }
        sendResponse({ ok: !!h });
        break;
      }
      case "helper_poll": {
        const h = helpers.get(msg.id);
        if (!h) { sendResponse({ ok: false, error: "unknown helper" }); break; }
        if (msg.cancel && !h.done) { h.done = true; h.result = ""; chrome.windows.remove(h.windowId).catch(() => {}); }
        sendResponse({ ok: true, done: h.done, result: h.result });
        break;
      }
      case "reconnect":
        reconnectDelay = RECONNECT_MIN;
        connect();
        sendResponse({ ok: true });
        break;
      default:
        sendResponse({ ok: false, error: "unknown message" });
    }
  })();
  return true; // async sendResponse
});

// Wake/keepalive hooks.
chrome.runtime.onStartup.addListener(connect);
chrome.runtime.onInstalled.addListener(connect);

connect();
