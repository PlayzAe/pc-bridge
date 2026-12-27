// SPDX-License-Identifier: GPL-3.0-or-later
// One script for several AI sites, new in PC Bridge. Shaped after ZeroScript's
// providers/glm.js. The selectors marked (S) come from MCP SuperAssistant (MIT,
// https://github.com/srbhptl39/MCP-SuperAssistant); the others were read from the sites.
//
// To add a site: a row here, its address in manifest.json and background.js, and its
// name in files/gateway.py. A reply needs no selector: see markReplies.
// eslint-disable-next-line no-unused-vars
const ZSProvider = (() => {
  "use strict";

  const SITES = {
    // Read from the signed-in site, December 2026. The first of each pair is ChatGPT's page before that.
    "chatgpt.com": {
      id: "chatgpt", name: "ChatGPT",
      editor: "#prompt-textarea, form .ProseMirror[contenteditable='true']",
      send: "form button[data-testid='send-button'], form button[type='submit'][aria-label='Send']",
      user: "[data-message-author-role='user'], [data-transcript-key]:has(h4[data-conversation-role]):not(:has([data-chatgpt-assistant-response]))",
      reply: "[data-message-author-role='assistant'], [data-chatgpt-assistant-response]",
    },
    "aistudio.google.com": {
      id: "aistudio", name: "Google AI Studio",
      editor: 'textarea[aria-label="Enter a prompt"], textarea[placeholder^="Start typing a prompt"], .prompt-box-container textarea', // (S)
      send: 'ms-run-button button, button[aria-label="Run"]', // (S)
      user: '[data-turn-role="User"]', reply: '[data-turn-role="Model"]', // (S)
      fresh: /^\/prompts\/new_chat/,
    },
    "grok.com": {
      id: "grok", name: "Grok", float: true,
      editor: 'textarea[aria-label="Ask Grok anything"], div.tiptap.ProseMirror[contenteditable="true"]', // (S)
      send: 'button[data-testid="chat-submit"], button[aria-label="Submit"]', // (S)
      user: "div.relative.items-end", // (S)
    },
    "chat.mistral.ai": {
      id: "mistral", name: "Mistral",
      editor: 'textarea[name="message.text"], div.ProseMirror[contenteditable="true"]', // (S)
      send: 'button[type="submit"][aria-label="Send"], button[type="submit"]', // (S)
      user: '[data-message-author-role="user"], .ms-auto .select-text',
      reply: '[data-message-author-role="assistant"]',
      fresh: /^\/chat\/?$/,
    },
    // Read from the signed-in site, December 2026.
    "www.perplexity.ai": {
      id: "perplexity", name: "Perplexity",
      editor: 'div[role="textbox"][contenteditable="true"]',
      send: 'button[aria-label="Submit"]',
      user: '[data-message-bubble="right"]',
      reply: '[class*="group/partition"]:has(.prose)',
      // Its other mode, Computer, runs a computer of Perplexity's own in the cloud and spends credits.
      mode: 'button[aria-label="Search"][aria-pressed="false"]',
    },
    "t3.chat": {
      id: "t3", name: "T3 Chat",
      editor: "textarea#chat-input", // (S)
      send: 'button[type="submit"], button[aria-label*="Send"]', // (S)
      user: '[aria-label="Your message"]', reply: '[aria-label="Assistant message"]', // (S)
    },
    "duck.ai": {
      id: "duck", name: "Duck.ai",
      editor: 'textarea[name="user-prompt"]',
      send: 'button[type="submit"][aria-label="Ask"], button[type="submit"]',
      user: '[data-testid="user-message"], [id^="user-message"]', // read from the signed-in site, Dec 27
    },
  };
  const site = SITES[location.hostname] || SITES[`www.${location.hostname}`];
  if (!site) return null;

  const REPLY = "[data-pcb-reply]";
  const USER = `:is(${site.user}, [data-pcb-user])`;
  const ITEMS = `${USER}, ${REPLY}`;
  const STOP = /\b(stop|cancel)\b/i;
  const CMD = /"(?:command|tool)"\s*:\s*"|###\s*run|###mcp_tool###/i;
  const LIMIT = /(conversation|context).{0,24}(too long|limit|exceeded)|please.{0,30}(start|create).{0,20}new.{0,20}(chat|conversation)/i;
  const BUSY = /something went wrong|try again later|server is busy|too many requests|rate limit/i;
  const timings = { GEN_IDLE_MS: 2500, REASON_IDLE_MS: 12000, WARMUP_MS: 45000, REASON_NOREPLY_MS: 90000, STABLE_MS: 9000, RESPONSE_TIMEOUT_MS: 300000 };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let diag = () => {};

  // ── Finding things ──────────────────────────────────────────────────────
  const all = (sel) => [...document.querySelectorAll(sel)];
  const shown = (e) => e.getClientRects().length > 0;
  const getEditor = () => all(site.editor).find((e) => shown(e) && !e.closest("#zs-root")) || null;
  const editorText = () => {
    const e = getEditor();
    return e ? (e.value ?? e.innerText ?? "") : "";
  };
  // Nested matches (a bubble inside a turn) count once, as the outer one.
  const users = () => {
    markUsers();
    return all(USER).filter((e) => !e.parentElement.closest(USER) && !e.closest("#zs-root"));
  };

  // Sites rename their classes often. When none of the elements above holds what was just sent,
  // the message is found by its own words instead: we know exactly what we typed.
  const flat = (t) => (t || "").replace(/\s+/g, " ").trim();
  const sent = ["[ZS-SYS]", "Output of '", "ERROR"]; // how every message of ours starts, also after a reload
  let lastSent = "", lookedAt = 0;
  function remember(text) {
    lastSent = flat(text).slice(0, 60);
    if (lastSent && !sent.includes(lastSent)) sent.push(lastSent);
    lookedAt = 0;
  }
  const NOT_CHAT = "#zs-root, #zs-input-cover, .zs-chip, nav, aside, header, button, a, textarea, script, style, title, [role=navigation], [role=menu], [contenteditable=true]";
  function markUsers() {
    if (Date.now() - lookedAt < 400) return;
    lookedAt = Date.now();
    if (lastSent && all(site.user).some((e) => flat(e.textContent).includes(lastSent))) return;
    const starts = (t) => sent.some((s) => (s.length < 60 && s === lastSent ? t === s : t.startsWith(s)));
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const t = flat(n.nodeValue), box = n.parentElement;
      if (!t || !box || !sent.some((s) => s.startsWith(t.slice(0, 60)) || t.startsWith(s))) continue;
      if (box.closest(NOT_CHAT) || box.closest(USER) || box.closest(REPLY)) continue;
      // Up to the whole message, but not further than the message.
      let e = box;
      while (e.parentElement !== document.body && !starts(flat(e.textContent)) && flat(e.textContent).length < 60) e = e.parentElement;
      if (!starts(flat(e.textContent))) continue;
      while (e.parentElement.childElementCount === 1 && e.parentElement !== document.body) e = e.parentElement;
      e.setAttribute("data-pcb-user", "");
    }
  }

  // A reply is what comes right after a user's message. Climb from the message until
  // something with text follows it, without leaving that turn. This holds whether a site
  // puts both in one box or side by side, so most sites need no reply selector.
  function replyAfter(user) {
    const editor = getEditor();
    for (let e = user; e && e !== document.body; e = e.parentElement) {
      if (e !== user && [...e.querySelectorAll(USER)].some((u) => u !== user && !user.contains(u) && !u.contains(user))) return null;
      for (let n = e.nextElementSibling; n; n = n.nextElementSibling) {
        if (n.matches(USER) || n.querySelector(USER) || (editor && n.contains(editor))) return null;
        if (!n.closest("#zs-root") && !n.classList.contains("zs-chip") && textOf(n).trim()) return n;
      }
    }
    return null;
  }
  function markReplies() {
    // A site that renames its reply element falls back to position.
    const named = site.reply ? all(site.reply).filter((e) => !e.parentElement.closest(site.reply)) : [];
    const now = new Set(named.length ? named : users().map(replyAfter).filter(Boolean));
    for (const e of all(REPLY)) if (!now.has(e)) e.removeAttribute("data-pcb-reply");
    for (const e of now) if (!e.hasAttribute("data-pcb-reply")) e.setAttribute("data-pcb-reply", "");
    return [...now];
  }
  const replies = markReplies;
  const allItems = () => {
    markReplies();
    return all(ITEMS).filter((e) => !(e.matches(USER) && e.parentElement.closest(USER)));
  };
  const isUserItem = (e) => !!(e && e.matches && e.matches(USER));
  const isAssistantItem = (e) => !!(e && e.matches && e.matches(REPLY));
  const lastAssistant = () => replies().at(-1) || null;
  const assistantCount = () => replies().length;
  const userCount = () => users().length;
  const chatIsEmpty = () => userCount() === 0;
  const isFreshChat = () => chatIsEmpty() && (site.fresh || /^\/?$/).test(location.pathname) && !!getEditor();

  function composerFrame() {
    const e = getEditor();
    if (!e) return null;
    const form = e.closest("form, fieldset");
    if (form) return form;
    let box = e.parentElement;
    for (let i = 0; i < 6 && box.parentElement && box.querySelectorAll("button").length < 2; i++) box = box.parentElement;
    return box;
  }
  const label = (b) => `${b.getAttribute("aria-label") || ""} ${b.title || ""} ${b.dataset.testid || ""}`;
  const buttons = () => {
    const c = composerFrame();
    return c ? [...c.querySelectorAll("button")].filter(shown) : [];
  };
  const stopButton = () => buttons().find((b) => STOP.test(label(b)) && !b.disabled) || null;
  const sendButton = () => {
    const c = composerFrame();
    const b = (c && c.querySelector(site.send)) || document.querySelector(site.send);
    return b && !STOP.test(label(b)) ? b : null;
  };

  // ── Reading ─────────────────────────────────────────────────────────────
  function textOf(root, without) {
    if (!root) return "";
    const skip = ".zs-chip, button, style, script, [data-conversation-role]" + (without ? `, ${without}` : "");
    let t = "";
    const walk = (n) => {
      if (n.nodeType === 3) t += n.nodeValue;
      if (n.nodeType !== 1 || n.matches(skip)) return;
      if (n.classList.contains("katex")) {
        // The site's markdown turned "$...$" in PowerShell into math. Put the dollars back.
        const tex = n.querySelector('annotation[encoding="application/x-tex"]');
        t += tex ? "$" + tex.textContent + "$" : n.textContent;
        return;
      }
      if (n.tagName === "BR") t += "\n";
      for (const c of n.childNodes) walk(c);
      if (/^(P|DIV|LI|PRE|H\d|TR)$/.test(n.tagName) && !t.endsWith("\n")) t += "\n";
    };
    walk(root);
    return t;
  }
  const readAssistant = () => {
    const item = lastAssistant();
    return item ? { present: true, reply: textOf(item).trim(), thinking: "", item } : { present: false, reply: "", thinking: "", item: null };
  };
  const streamLen = (item) => textOf(item === undefined ? lastAssistant() : item).length;
  const snapshot = () => ({ th: 0, rp: streamLen() });

  let seen = { item: null, max: -1, at: 0 };
  function generating() {
    const item = lastAssistant();
    const len = item ? textOf(item).length : 0;
    if (item !== seen.item || len < seen.max - 400) seen = { item, max: len, at: Date.now() };
    else if (len > seen.max) Object.assign(seen, { max: len, at: Date.now() });
    return !!stopButton() || (seen.max > 1 && Date.now() - seen.at < timings.GEN_IDLE_MS);
  }

  // ── Writing ─────────────────────────────────────────────────────────────
  function setText(e, text) {
    e.focus();
    if (e.value !== undefined) {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(e, text);
      e.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    // Rich editors keep their own copy of the text, and some (Perplexity's) drop line breaks from
    // typed text. Pasting keeps them, and replaces what is selected.
    const range = document.createRange();
    range.selectNodeContents(e);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(range);
    const data = new DataTransfer();
    data.setData("text/plain", text);
    const taken = !e.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    if (!taken) document.execCommand("insertText", false, text);
  }
  const enter = (e) => {
    const o = { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true, ctrlKey: site.id === "aistudio" };
    e.dispatchEvent(new KeyboardEvent("keydown", o));
    e.dispatchEvent(new KeyboardEvent("keyup", o));
  };
  // ── Pictures ─────────────────────────────────────────────────────────────
  // Every site attaches its own way, but nearly all of them take a pasted picture, and the rest
  // have a file button. Whether it worked is read from the page: a preview has to appear.
  let blind = false; // this site turned a picture down, so it reads the screen as text from now on
  let attached = null;
  const pictureArea = () => {
    let e = composerFrame();
    for (let i = 0; e && i < 2 && e.parentElement && e.parentElement !== document.body && !e.parentElement.querySelector(ITEMS); i++) e = e.parentElement;
    return e;
  };
  const previews = () => {
    const a = pictureArea();
    if (!a) return 0;
    const pics = [...a.querySelectorAll('img, [style*="blob:"], [style*="data:image"], canvas')].filter((e) => /^(blob:|data:image\/(png|jpe?g|webp))/.test(e.src || "") || /blob:|data:image/.test(e.getAttribute("style") || "") || /\.(png|jpe?g|webp)/i.test(e.alt || ""));
    return pics.length + [...a.querySelectorAll("button")].filter((b) => /\b(remove|delete|dismiss)\b/i.test(label(b))).length;
  };
  const until = async (test, ms) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) if (test()) return true;
    return false;
  };
  function files(images) {
    const data = new DataTransfer();
    images.forEach((img, i) => {
      const type = img.mimeType || "image/png";
      const bytes = Uint8Array.from(atob(img.data), (c) => c.charCodeAt(0));
      data.items.add(new File([bytes], `screen-${Date.now()}-${i}.${type.split("/")[1].replace("jpeg", "jpg")}`, { type }));
    });
    return data;
  }
  async function attachImages(images) {
    const editor = getEditor(), before = previews();
    if (!editor) return false;
    if (attached === images && before) return true; // a second try at sending, the picture is still there
    attached = images;
    const more = () => previews() > before;
    editor.focus();
    editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData: files(images), bubbles: true, cancelable: true }));
    let ok = await until(more, 3500), how = "paste";
    if (!ok) {
      const inputs = [...(pictureArea() || document).querySelectorAll('input[type="file"]'), ...all('input[type="file"]')];
      const input = inputs.find((i) => /image|png/.test(i.accept)) || inputs.find((i) => !i.accept || i.accept.includes("*"));
      if (input) {
        how = "file button";
        input.files = files(images).files;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        ok = await until(more, 6000);
      }
    }
    diag("more.picture", { site: site.id, ok, how });
    // Uploading: the site shows it in the message box and keeps its Send button off.
    if (ok) await until(() => !pictureArea()?.querySelector('[role="progressbar"], [aria-busy="true"], .animate-spin'), 20000);
    return ok;
  }

  async function typeAndSend(text, images) {
    const editor = getEditor();
    if (!editor) throw new Error(`${site.name}'s message box was not found`);
    setText(editor, text);
    if (images?.length && !(await attachImages(images))) {
      blind = true;
      text = text.replace(/\(The image is attached to THIS message[^)]*\)/, `(${site.name} did not take the picture, so you can't see it. Use Snapshot to read the screen as text, and don't use Screenshot in this chat.)`);
      setText(editor, text);
    }
    remember(text);
    let ready = null;
    for (let i = 0; i < (images?.length ? 200 : 60) && !ready; i++) {
      await sleep(130);
      const b = sendButton();
      if (b && !b.disabled && b.getAttribute("aria-disabled") !== "true") ready = b;
    }
    diag("more.send", { site: site.id, button: !!ready });
    if (ready) ready.click();
    else enter(editor);
  }
  function setInputLock(on) {
    const e = getEditor();
    if (!e) return;
    if (e.value !== undefined) e.toggleAttribute("readonly", on);
    else e.style.pointerEvents = on ? "none" : "";
  }

  function scanError() {
    for (const e of all('[role="alert"], [class*="toast"], [class*="error"]')) {
      if (!shown(e) || e.closest(ITEMS)) continue;
      const t = (e.innerText || "").trim();
      if (t.length > 8 && t.length < 600 && LIMIT.test(t)) return t.slice(0, 240);
    }
    return getEditor() ? null : "The input box disappeared (session ended?).";
  }

  function installSendHooks(h) {
    const mine = () => {
      if (editorText().trim() === "" || h.isBlocked()) return;
      const before = assistantCount();
      remember(editorText());
      if (h.isStarted()) h.onUserMessage(before);
      else if (chatIsEmpty()) h.onBlockedAttempt();
    };
    document.addEventListener("keydown", (e) => {
      const ed = getEditor();
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing && ed && ed.contains(e.target)) mine();
    }, true);
    document.addEventListener("click", (e) => {
      const b = e.target.closest && e.target.closest("button");
      if (!b || !getEditor()) return;
      if (b === stopButton()) h.onNativeStop();
      else if (b === sendButton() && !b.disabled) mine();
    }, true);
  }


  // The site draws its own frame round a code block (a "json" label, Copy and
  // download buttons). Hiding only the code left that frame on screen, empty.
  // Climb to the outermost wrapper that holds nothing but the block and a few
  // words of buttons, and hide that too.
  function codeShell(el, stop) {
    let top = el;
    const own = (el.textContent || "").length;
    for (let p = el.parentElement; p && p !== stop && !p.contains(stop); p = p.parentElement) {
      if (p.querySelector(".zs-chip") || p.children.length > 5) break;
      if ((p.textContent || "").length - own > 40) break;
      top = p;
    }
    return top;
  }

  // Hides the raw command, so the chat shows a chip instead.
  function findToolBlockSpot(item) {
    if (!item) return null;
    for (const pre of item.querySelectorAll("pre, code")) {
      if (pre.closest(".zs-chip") || (pre.tagName === "CODE" && pre.closest("pre")) || !CMD.test(pre.textContent || "")) continue;
      pre.classList.add("zs-tool-hide");
      const shell = codeShell(pre, item);
      if (shell !== pre) shell.classList.add("zs-tool-hide");
      item.classList.add("zs-cmd-mask");
      return { parent: shell.parentElement, ref: shell };
    }
    return null;
  }

  return {
    id: site.id,
    displayName: site.name,
    // Until the site turns a picture down.
    get supportsVision() { return !blind; },
    timings,
    thinkingSel: "[data-pcb-none]",
    unstableWarning: `${site.name} is new here and has had little testing. If it stops, start a new chat, and tell us what happened.`,
    chipAtItemLevel: true,
    chipAnchor: (item) => item,
    chipAppend: true,
    chipTrailRef: () => null,
    reliableCounts: false,
    init({ diag: d } = {}) { if (d) diag = d; },
    allItems, isUserItem, isAssistantItem,
    itemText: (item) => textOf(item),
    classifyText: textOf,
    assistantCount, userCount, lastAssistant, lastAssistantId: () => null, readAssistant, streamLen, snapshot,
    getEditor, editorText, chatIsEmpty, isFreshChat, composerFrame,
    // Grok draws its message box inside a fixed-height frame, so padding the frame (anchored mode) left the bar over the box. Float above the whole box there.
    barAnchor: site.float ? null : composerFrame, barFloatTarget: site.float ? composerFrame : null,
    setInputLock, typeAndSend,
    stopGeneration: () => stopButton()?.click(),
    isGenerating: generating, isBusyNow: generating, isHardGenerating: () => !!stopButton(),
    enforceComposer: () => ({ ready: !!getEditor() }),
    ensureComposerReady: async () => {
      const other = site.mode && document.querySelector(site.mode);
      if (other) {
        other.click();
        await sleep(400);
      }
      return { ready: !!getEditor() };
    },
    turnHalted: () => false, findContinueBtn: () => null, clickContinueBtn: () => false,
    scanError, isTooLongMsg: (t) => LIMIT.test(t), isBusyMsg: (t) => BUSY.test(t),
    attachImages, clearAttachments() {},
    conversationKey: () => ((site.fresh || /^\/?$/).test(location.pathname) ? "" : location.pathname),
    installSendHooks, findToolBlockSpot,
  };
})();
