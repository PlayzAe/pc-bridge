// SPDX-License-Identifier: GPL-3.0-or-later
// Changed for PC Bridge in December 2026: drives a Windows PC instead of Roblox Studio. See extension/README.md.
const $ = (id) => document.getElementById(id);
const MODES = { auto: "Auto", manual: "Manual", accept: "Accept edits", plan: "Plan", bypass: "Bypass", off: "Off" };

$("ver").textContent = `v${chrome.runtime.getManifest().version}`;

// You choose the AI. Nothing opens by itself.
PCB_SITES.forEach((s, i) => {
  const li = document.createElement("li");
  li.style.animationDelay = `${i * 22}ms`;
  li.innerHTML = `<button><span class="logo${s.host === "openrouter.ai" ? " dark" : ""}">${s.logo}</span><span></span><small hidden></small></button>`;
  li.querySelector("span + span").textContent = s.name.replace(/ Chat$|^Google |^GitHub /, "");
  li.querySelector("small").dataset.host = s.host;
  li.firstChild.addEventListener("click", () => chrome.tabs.create({ url: s.url }));
  $("sites").append(li);
});

function render(s) {
  const ok = s.connected && s.tools > 0;
  $("dot").className = ok ? "on" : "";
  $("title").textContent = ok ? "Connected to this PC" : "The bridge is not running";
  $("tools").textContent = ok ? "Turn the switch on above the message box" : "Open start.bat, then try again";
  $("reconnect").hidden = ok;
  const u = s.update;
  $("update").hidden = !u;
  if (u) {
    $("update").textContent = `Update ready: v${u.version}. Get it on GitHub.`;
    $("update").href = u.url;
  }
  for (const tag of document.querySelectorAll("small")) {
    const mode = (s.modes || {})[tag.dataset.host];
    tag.hidden = !mode;
    tag.textContent = MODES[mode] || "";
    tag.className = mode || "";
  }
}

const refresh = () => chrome.runtime.sendMessage({ type: "status" }, (s) => s && render(s));
// A full restart, so files that were updated or a bridge that moved are picked up too.
$("reconnect").addEventListener("click", () => chrome.runtime.reload());
chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === "zs-status") render(msg);
});
refresh();
setInterval(refresh, 2000);
