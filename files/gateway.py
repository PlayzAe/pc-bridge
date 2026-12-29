"""The door between AIs and this PC.

  AI on the web -> Tailscale Funnel -> gateway, 127.0.0.1:port   -> Windows-MCP, random local port
  browser extension, dashboard      -> gateway, 127.0.0.1:port+1 -> Windows-MCP

Every AI has its own key and its own mode. The gateway sees every tool call before
Windows-MCP does, so a mode is enforced here, whatever the AI was told or decides.
Port+1 is never published to the internet.
"""

import asyncio
import atexit
import contextlib
import ctypes
import hashlib
import hmac
import json
import os
import re
import secrets
import socket
import subprocess
import sys
import time
import winreg
from pathlib import Path
from urllib.parse import urlsplit

import httpx2 as httpx
import psutil
import uvicorn
from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.responses import FileResponse, JSONResponse, PlainTextResponse, StreamingResponse
from starlette.routing import Route, WebSocketRoute
from starlette.websockets import WebSocketDisconnect

import usage

HERE = Path(__file__).resolve().parent
REPO = "PlayzAe/pc-bridge"
APP_VERSION = (HERE / "VERSION").read_text("utf-8").strip() if (HERE / "VERSION").exists() else "0.0.0"


def _semver(v):
    """A version string as (major, minor, patch) for comparing. Missing parts are 0."""
    n = [int(x) for x in re.findall(r"\d+", v or "")][:3]
    return tuple(n + [0] * (3 - len(n)))

# Comes from "key" in extension/manifest.json, so it is the same on every PC.
EXTENSION_ORIGIN = "chrome-extension://daahbnnlpikgjdmefhjehmagaebnkpkp"

# Tools that only look. Anything not named here counts as acting, including tools
# a later Windows-MCP version adds.
LOOK = {"Screenshot", "Snapshot", "DisplayInventory", "Wait", "WaitFor"}
# Permission modes:
#   manual  asks before anything but looking at the screen
#   plan    looks and reads files; can't change anything
#   accept  also writes, copies and moves files; asks for the rest
#   auto    acts and runs commands by itself, but asks before deleting, installing, shutting down or
#           stopping programs, changing system or security settings or the registry, downloading or
#           running something from the internet, the clipboard, saved passwords, the bridge's own files,
#           terminals, Windows key shortcuts and commands that hide what they run (see RISKY). Clicks and
#           typing are free, so it is a balance, not a wall.
#   bypass  never asks
MODES = {"off", "manual", "plan", "accept", "auto", "bypass"}
OLD_MODES = {"ask": "manual", "look": "plan", "full": "bypass"}
READ_FILES = {"read", "list", "search", "info"}
WRITE_FILES = {"write", "copy", "move"}
# In auto, a PowerShell command runs by itself unless one of these matches it. The box
# says which one, so the person knows why they are asked. Matching is on the words of
# the whole command, so a risky word inside "cmd /c ..." or a string still asks.
def _words(*names):
    return re.compile(r"(?<![\w-])(?:" + "|".join(names) + r")(?![\w-])", re.IGNORECASE)


RISKY = [
    ("deletes files", _words(r"remove-\w+", "rm", "rmdir", "rd", "del", "erase", "ri", r"clear-(content|item|recyclebin|disk)", "format", "format-volume",
                             "diskpart", "cipher", "vssadmin", "wbadmin", "fsutil", r"git\s+(clean|reset\s+--hard|branch\s+-d|checkout\s+--|restore|stash\s+(drop|clear))")),
    ("installs or removes software", re.compile(
        r"(?<![\w-])(install-\w+|uninstall-\w+|winget|choco|scoop|msiexec|add-appx\w*|dism|npx|\S+\.msi)(?![\w-])"
        r"|(?<![\w-])(npm|pnpm|yarn|pip3?|cargo|gem|go|dotnet|conda|apt|apt-get)\s+(i|install|add|ci|uninstall|remove|update|tool\s+install)(?![\w-])"
        r"|-m\s+pip\s+(install|uninstall)", re.IGNORECASE)),
    ("shuts down, restarts or stops programs", _words("stop-computer", "restart-computer", "shutdown", "logoff", "stop-process", "spps", "kill", "taskkill", "tskill", r"suspend-\w+")),
    ("changes system or security settings", _words(
        r"set-(executionpolicy|mppreference|service|netfirewall\w*|net\w+|date|timezone|acl|localuser|itemproperty|uac|winsystemlocale|culture|dnsclient\w*)",
        r"add-(mppreference|localgroupmember)", r"new-(service|netfirewallrule|localuser|itemproperty|scheduledtask\w*)", r"(enable|disable)-\w+",
        r"(start|stop|restart)-service", r"(register|unregister)-scheduledtask", "schtasks", "sc", "sc.exe", "netsh", "bcdedit", "reg", "reg.exe", "regedit",
        "regsvr32", "net", "net1", "powercfg", "gpupdate", "secedit", "icacls", "takeown", "attrib", "wmic", "auditpol", "manage-bde", "sfc", "-executionpolicy", r"-verb\s+runas")),
    ("changes the registry", re.compile(r"\bhk(lm|cu|cr|u|cc)\b|hkey_|registry::", re.IGNORECASE)),
    ("changes Windows or program files", re.compile(
        r"(?=.*(c:\\windows|program\s?files|programdata|system32|startup|start\s+menu|\$profile|windowspowershell))"
        r"(?=.*(set-content|add-content|out-file|new-item|(?<![\w-])ni(?![\w-])|copy-item|(?<![\w-])(cp|copy|cpi|mv|move|mi|ren|rni)(?![\w-])|move-item|rename-item|>))", re.IGNORECASE | re.DOTALL)),
    ("downloads or runs something from the internet", re.compile(
        r"(?<![\w-])(invoke-webrequest|iwr|invoke-restmethod|irm|curl|wget|start-bitstransfer|bitsadmin|certutil|unblock-file|mshta|rundll32|cscript|wscript|msbuild|installutil)(?![\w-])"
        r"|https?://|ftp://|downloadfile|downloadstring|webclient|\\(downloads|temp|tmp)\\\S*\.(exe|msi|bat|cmd|ps1|vbs|scr|com|jar)", re.IGNORECASE)),
    ("sends files off this PC", _words(r"git\s+push", "scp", "sftp", "ftp", "send-mailmessage", r"robocopy\s+\S+\s+\\\\")),
    ("uses the clipboard", re.compile(r"clipboard|(?<![\w-])(gcb|scb|clip|clip\.exe)(?![\w-])", re.IGNORECASE)),
    ("reads saved passwords or keys", re.compile(
        r"credential|cmdkey|vaultcmd|securestring|password|passwd|\.ssh\b|id_rsa|login data|local state|lsass|mimikatz|(?<![\w-])sam(?![\w-])|ntds|\.env\b|api.?key|secret|token|cookies", re.IGNORECASE)),
    ("can hide what it really runs", re.compile(
        r"-e(nc(odedcommand)?|c)?\s+[a-z0-9+/=]{16,}|-enc(odedcommand)?\b|frombase64|invoke-expression|(?<![\w-])(iex|icm)(?![\w-])|invoke-command|scriptblock|add-type|-comobject"
        r"|windowstyle\s+hidden|-w(indowstyle)?\s+h(idden)?\b|\[char\]|-bxor|start-job|\$executioncontext|\.invoke\s*\("
        r"|(?<![\w-])(powershell|pwsh|cmd|bash|wsl|wt)(\.exe)?(?![\w-])", re.IGNORECASE)),
    # Ways to build a command out of pieces, so its words can't be read: those are asked about too.
    ("is written in a way that can't be checked", re.compile(
        r"`[^nrt0abfv\s\"'`$]|['\"]\s*\+\s*['\"]|&\s*[$(\[{]|(?<![\w\]])\.\s*[$(\[{]|\$\{|-join|-f\s+['\"]|\\\\[a-z0-9]|//[a-z0-9]"
        r"|\.(delete|kill|moveto|copyto|start|run|exec|shellexecute|setvalue|write\w*|create\w*)\s*\("
        r"|::(?!\s*(now|today|utcnow|round|floor|ceiling|abs|max|min|pow|sqrt|combine|getfilename\w*|getextension|getdirectoryname|getfullpath|gettemppath|machinename|username|osversion|processorcount|getfolderpath|getenvironmentvariable|is64bitoperatingsystem|tostring|parse|join|isnullorempty|isnullorwhitespace|format)\b)", re.IGNORECASE)),
]


# ---- Hard rules -----------------------------------------------------------------
# Bypass is for getting work done: npm, installers, repos, AppData and Program Files are all
# open, and guardrails.md asks the AI to use its judgement. What is left there is only what
# can't be undone and no task needs: wiping a drive, deleting Windows or a whole main folder,
# turning Windows security off, sending keys away. The other modes also keep AIs out of the
# folders in protected_paths. Folders in config/protect.txt, one per line, hold in every mode.
_HOME = Path(os.environ.get("USERPROFILE", str(Path.home())))
_NEVER = [
    ("turns off Windows security", re.compile(
        r"set-mppreference\b[^\n]*-disable|add-mppreference\b[^\n]*-exclusion|disableantispyware|disablerealtimemonitoring"
        r"|netsh\s+advfirewall\s+set\b[^\n]*\boff\b|set-netfirewallprofile\b[^\n]*-enabled\s+(false|\$false|0)"
        r"|enablelua\b|consentpromptbehavior|tamperprotection", re.IGNORECASE)),
    ("wipes disks, backups or boot settings", re.compile(
        r"(?<![\w-])(format-volume|clear-disk|initialize-disk|diskpart|bcdedit|cipher\s+/w)(?![\w-])"
        # The old format program, when it is given a drive. Not format=duration, .format() or "output format".
        r"|(?<![\w.-])format(\.com)?[\"']?\s+(/\S+\s+)*[\"']?([a-z]:(?![\\/\w])|\$\w+)"
        r"|vssadmin\s+delete|wbadmin\s+delete|shadowcopy\b[^\n]*delete", re.IGNORECASE)),
    ("sends passwords, keys or browser logins off the PC", re.compile(
        r"(\.ssh[\\/]|id_rsa|id_ed25519|login data|\blocal state\b|\.env\b|credentials?\.json|cookies(\.sqlite)?\b)"
        r"[\s\S]*(invoke-webrequest|invoke-restmethod|\biwr\b|\birm\b|curl|wget|bitsadmin|ftp\b|net\.webclient|uploadfile)"
        r"|(invoke-webrequest|invoke-restmethod|\biwr\b|\birm\b|curl|wget|net\.webclient|uploadfile)[\s\S]*"
        r"(\.ssh[\\/]|id_rsa|id_ed25519|login data|\blocal state\b|\.env\b|credentials?\.json)", re.IGNORECASE)),
]
# Only a word that is being run counts, not the same word inside a title, a file name or an option.
_RUN = r"(?:^|[({&=]|[/\\]c\s|-c(?:ommand)?\s)\s*[\"']?"
_REMOVES = re.compile(_RUN + r"(remove-item|rm|rmdir|rd|del|erase|ri|clear-content|clc|clear-item|move-item|mi|mv|move|rename-item|rni|ren|takeown|icacls|attrib)(?![\w-])", re.IGNORECASE)
_WRITES_TO = re.compile(_RUN + r"(set-content|out-file|add-content|tee-object|tee|new-item|ni)(?![\w-])", re.IGNORECASE)
_COPIES = re.compile(_RUN + r"(copy-item|cpi|cp|copy|robocopy|xcopy)(?![\w-])", re.IGNORECASE)
_REDIRECT = re.compile(r"(?<![-=>])\d?>{1,2}(?!&)\s*(\"[^\"]*\"|'[^']*'|[^\s;|)]+)")
_ENTERS = re.compile(_RUN + r"(cd|chdir|sl|set-location|pushd|push-location)(?![\w-])", re.IGNORECASE)
_HERE_STRING = re.compile(r"@(['\"])[ \t]*\n.*?\n\1@", re.DOTALL)
_RUNS_TEXT = re.compile(r"(?<![\w-])(iex|invoke-expression|scriptblock|cmd|powershell|pwsh)(?![\w-])", re.IGNORECASE)


def _changes_in(cmd, folder, removes_only=False):
    """Does this PowerShell command change something in the folder? Reading from it or running a program in it is fine."""
    folder = _norm(folder).rstrip("\\")
    inside = re.compile(re.escape(folder) + r"(?![\w.-])")
    # Text written to a file is not a command, unless something here runs text as commands.
    if not _RUNS_TEXT.search(cmd):
        cmd = _HERE_STRING.sub("''", cmd)
    low = _norm(cmd)
    for name, value in re.findall(r"\$(\w+)\s*=\s*[\"']?([^\"'\n;|]+)", low):
        if inside.search(value):  # $p = "C:\\Windows"; Remove-Item $p
            low = re.sub(r"\$" + re.escape(name) + r"(?!\w|\s*=)", lambda _m: value.strip(), low)
    in_folder = False
    for line in re.split(r"[;\n]|&&|\|\|", low):
        here = inside.search(line)
        for part in line.split("|"):
            part = part.strip()
            if _ENTERS.search(part):
                in_folder = bool(inside.search(part))
            changes = _REMOVES.search(part) or not removes_only and (_WRITES_TO.search(part) or _COPIES.search(part))
            if in_folder and changes:
                return True
            if _REMOVES.search(part) and here:
                return True
            if removes_only:
                continue
            if _WRITES_TO.search(part) and inside.search(part):
                return True
            copy = _COPIES.search(part)
            if copy:
                to = re.search(r"-destination\s+(\"[^\"]*\"|'[^']*'|\S+)", part)
                paths = [t for t in re.findall(r"\"[^\"]*\"|'[^']*'|[^\s\"']+", part[copy.end():]) if t[0] not in "-/"]
                target = to.group(1) if to else paths[1] if len(paths) > 1 else ""
                if inside.search(target):
                    return True
            if any(inside.search(t) for t in _REDIRECT.findall(part)):
                return True
    return False


def protected_paths(root=None, bypass=False):
    """Folders no AI may delete, overwrite or move things in. In Bypass: the bridge itself and the user's own list."""
    env = os.environ
    out = [env.get("SystemRoot", r"C:\Windows"), env.get("ProgramFiles", r"C:\Program Files"),
           env.get("ProgramFiles(x86)", r"C:\Program Files (x86)"), env.get("ProgramData", r"C:\ProgramData"),
           _HOME / "Documents" / "GitHub", _HOME / ".ssh", _HOME / "AppData"]
    if bypass:
        out = []
    if root:
        out.append(Path(root))
        f = Path(root) / "config" / "protect.txt"
        if f.is_file():
            out += [l.strip().strip('"') for l in f.read_text("utf-8", "replace").splitlines() if l.strip() and not l.lstrip().startswith("#")]
    return [Path(os.path.expandvars(str(p))) for p in out if str(p).strip()]


# Folders that may hold files, but must never be deleted or moved as a whole.
def _roots():
    env = os.environ
    return [_HOME, _HOME / "Desktop", _HOME / "Documents", _HOME / "Downloads", _HOME / "Pictures", Path(_HOME.anchor),
            _HOME / "AppData", _HOME / "AppData" / "Local", _HOME / "AppData" / "Roaming", _HOME / "Documents" / "GitHub", _HOME.parent,
            Path(env.get("ProgramFiles", r"C:\Program Files")), Path(env.get("ProgramFiles(x86)", r"C:\Program Files (x86)")), Path(env.get("ProgramData", r"C:\ProgramData"))]


def _norm(text):
    t = str(text).replace("/", "\\")
    for k, v in (("$env:userprofile", str(_HOME)), ("%userprofile%", str(_HOME)), ("~\\", str(_HOME) + "\\")):
        t = re.sub(re.escape(k), lambda _m: v, t, flags=re.IGNORECASE)
    return t.lower()


def _under(p, base):
    p, base = _norm(p).rstrip("\\"), _norm(base).rstrip("\\")
    return p == base or p.startswith(base + "\\")


def hard_block(tool, args, root=None, bypass=False):
    """The reason an action is refused without a question, or None."""
    args = args or {}
    # What a file will say is not an action, unless Windows can run the file as commands.
    script = str(args.get("path", "")).lower().endswith((".ps1", ".bat", ".cmd", ".vbs", ".reg"))
    words = " ".join(str(v) for k, v in args.items() if k != "content" or tool != "FileSystem" or script)
    for why, pattern in _NEVER:
        if pattern.search(words):
            return why
    prot = protected_paths(root, bypass)
    windows = os.environ.get("SystemRoot", r"C:\Windows")
    if tool == "FileSystem":
        mode = str(args.get("mode", "")).lower()
        if mode not in ("delete", "move", "write", "copy"):
            return None
        targets = [args.get("path")] if mode in ("delete", "move") else []
        if mode in ("move", "copy"):
            targets.append(args.get("destination"))
        if mode == "write":
            targets.append(args.get("path"))
        for t in filter(None, targets):
            if mode in ("delete", "move") and t == args.get("path") and _under(t, windows):
                return f"deletes or moves part of Windows ({t})"
            if not bypass and mode == "write" and not Path(str(t)).exists() and not any(_under(t, p) for p in prot[:4]):
                continue  # a new file outside Windows and program folders is fine
            if any(_under(t, p) for p in prot):
                return f"touches a protected folder ({t})"
            if mode in ("delete", "move") and any(_norm(t).rstrip("\\") == _norm(r).rstrip("\\") for r in _roots()):
                return f"would delete or move a whole main folder ({t})"
        return None
    if tool == "PowerShell":
        cmd = str(args.get("command", ""))
        low = _norm(cmd)
        temp = _norm(_HOME / "AppData" / "Local" / "Temp") + "\\"
        for p in prot:
            # Windows' own folder for throw-away files sits inside AppData.
            if _changes_in(low.replace(temp, "temp:\\"), p):
                return f"changes files in a protected folder ({p})"
        if _changes_in(low, windows, removes_only=True):
            return f"deletes or moves part of Windows ({windows})"
        for r in _roots():
            n = re.escape(_norm(r).rstrip("\\")) + r"(\\\*?)?['\"]?(\s|;|$|\||\))"
            # Moving something INTO the Desktop is fine, so for a move only what comes first counts.
            if re.search(_RUN + r"(remove-item|rm|rmdir|rd|del|erase|ri)\b[^\n;|]*?['\"\s]" + n, low, re.MULTILINE) or re.search(
                    _RUN + r"(move-item|mi|mv|move|rename-item|rni|ren)\s+(-\w*path\s+)?['\"]?" + n, low, re.MULTILINE):
                return f"would delete or move a whole main folder ({r})"
        if re.search(_RUN + r"(remove-item|rm|rmdir|rd|del|erase|ri)\b[^\n;|]*[\s'\"][a-z]:\\?\*?['\"]?(\s|;|$)", low, re.MULTILINE):
            return "would delete a whole drive"
    return None


def risk(command, own=()):
    """Why a command needs a yes in auto, or None if it may run by itself. own: paths of the bridge itself."""
    if not isinstance(command, str) or not command.strip():
        return "is empty or can't be read"
    for why, pattern in RISKY:
        if pattern.search(command):
            return why
    low = command.lower().replace("/", "\\")
    if any(str(p).lower().rstrip("\\") in low for p in own) or re.search(r"pc[ -]?bridge|connected\.json", low):
        return "changes PC Bridge's own files"
    if any(t.is_file() for t in _write_targets(command)):
        return "replaces a file that already exists"
    return None


# Writing a NEW file runs by itself, but replacing one that is already there loses what was in it, so that is asked.
# Only plain paths can be checked; a path built from a variable other than $env:X or ~ is left alone (see the note).
_TARGET = r"(\"[^\"]+\"|'[^']+'|[^\s;|)]+)"
_WRITES = [
    re.compile(r"(?<![>&\d])>(?!>)\s*" + _TARGET),
    re.compile(r"(?<![\w-])(?:set-content|out-file|tee-object)\s+(?:-(?:literal|file)?path\s+)?" + _TARGET, re.IGNORECASE),
    re.compile(r"(?<![\w-])(?:copy-item|cpi|cp|copy|move-item|mi|mv|move)\s+" + _TARGET + r"\s+(?:-destination\s+)?" + _TARGET, re.IGNORECASE),
    re.compile(r"(?<![\w-])-destination\s+" + _TARGET, re.IGNORECASE),
]


def _write_targets(command):
    out = []
    for rx in _WRITES:
        for m in rx.finditer(command):
            raw = m.groups()[-1].strip("\"'")
            if raw.lower() in ("$null", "nul") or raw.startswith("-") or raw.startswith("&"):
                continue
            raw = re.sub(r"\$env:(\w+)", lambda v: os.environ.get(v.group(1), "\0"), raw, flags=re.IGNORECASE)
            if raw.startswith("~"):
                raw = str(Path.home()) + raw[1:]
            if "$" in raw or "\0" in raw or not raw:
                continue
            path = Path(raw)
            out.append(path if path.is_absolute() else Path.home() / path)
    return out


def harmless(command, own=()):
    return risk(command, own) is None


ALLOW_SECONDS = 600
DENY_SECONDS = 120
ASK_SECONDS = 60

# Sites the browser extension runs on.
SITES = {
    "chatgpt.com": "web-chatgpt",
    "chat.openai.com": "web-chatgpt",
    "chat.deepseek.com": "web-deepseek",
    "gemini.google.com": "web-gemini",
    "www.kimi.ai": "web-kimi",
    "kimi.ai": "web-kimi",
    "chat.z.ai": "web-glm",
    "chat.qwen.ai": "web-qwen",
    "arena.ai": "web-arena",
    "www.meta.ai": "web-meta",
    "meta.ai": "web-meta",
    "aistudio.google.com": "web-aistudio",
    "grok.com": "web-grok",
    "chat.mistral.ai": "web-mistral",
    "www.perplexity.ai": "web-perplexity",
    "t3.chat": "web-t3",
    "duck.ai": "web-duck",
}
SITE_LINKS = {
    "web-chatgpt": "https://chatgpt.com/",
    "web-deepseek": "https://chat.deepseek.com/",
    "web-gemini": "https://gemini.google.com/app",
    "web-kimi": "https://www.kimi.ai/",
    "web-glm": "https://chat.z.ai/",
    "web-qwen": "https://chat.qwen.ai/",
    "web-arena": "https://arena.ai/text/direct",
    "web-meta": "https://www.meta.ai/",
    "web-aistudio": "https://aistudio.google.com/prompts/new_chat",
    "web-grok": "https://grok.com/",
    "web-mistral": "https://chat.mistral.ai/chat",
    "web-perplexity": "https://www.perplexity.ai/",
    "web-t3": "https://t3.chat/",
    "web-duck": "https://duck.ai/",
}
SITE_NAMES = {
    "web-chatgpt": "ChatGPT",
    "web-deepseek": "DeepSeek",
    "web-gemini": "Gemini",
    "web-kimi": "Kimi",
    "web-glm": "GLM (Z.ai)",
    "web-qwen": "Qwen",
    "web-arena": "Arena",
    "web-meta": "Meta AI",
    "web-aistudio": "Google AI Studio",
    "web-grok": "Grok website",
    "web-mistral": "Mistral website",
    "web-perplexity": "Perplexity website",
    "web-t3": "T3 Chat",
    "web-duck": "Duck.ai",
}


STARTUP = Path(os.environ.get("APPDATA", "")) / "Microsoft/Windows/Start Menu/Programs/Startup/Claude PC bridge.cmd"
TAILSCALE = Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "Tailscale" / "tailscale.exe"


def digest(key):
    return hashlib.sha256(key.encode()).hexdigest()



async def wake_screen():
    """A screen that has gone dark (power saving) makes every capture fail with
    "screen grab failed". A one-pixel mouse nudge turns it back on, like a user
    nudging the mouse, without moving the pointer."""
    if sys.platform != "win32":
        return
    with contextlib.suppress(Exception):
        ctypes.windll.kernel32.SetThreadExecutionState(0x00000002)  # ES_DISPLAY_REQUIRED: screen on now
        ctypes.windll.user32.mouse_event(0x0001, 1, 0, 0, 0)  # nudge right by 1 pixel
        ctypes.windll.user32.mouse_event(0x0001, -1, 0, 0, 0)  # and back
        await asyncio.sleep(1.2)  # the screen takes a moment to light up

class Store:
    """config/connected.json: which AIs may connect. Holds a SHA-256 of each key, never the key."""

    def __init__(self, path):
        self.path = path
        try:
            self.ais = json.loads(path.read_text("utf-8")) if path.exists() else {}
        except ValueError:
            # Damaged, for example by a power cut. Nobody gets in until keys are made again.
            os.replace(path, path.with_suffix(".damaged"))
            self.ais = {}
        for info in self.ais.values():
            info["mode"] = OLD_MODES.get(info.get("mode"), info.get("mode"))
        self.saved = 0.0

    def save(self):
        new = self.path.with_suffix(".new")
        new.write_text(json.dumps(self.ais, indent=2), "utf-8")
        os.replace(new, self.path)
        self.saved = time.time()

    def new_key(self, ai, mode="auto"):
        key = secrets.token_hex(32)
        self.ais[ai] = {"mode": mode, "seen": None, **self.ais.get(ai, {}), "hash": digest(key)}
        self.save()
        return key

    def find(self, key):
        """The AI this key belongs to, or None."""
        given = digest(key)
        return next((ai for ai, info in self.ais.items() if hmac.compare_digest(info.get("hash", ""), given)), None)

    def seen(self, ai):
        self.ais[ai]["seen"] = time.time()
        if time.time() - self.saved > 60:
            self.save()


# Browsers by the name of their program. Firefox is known, but can't run the extension.
BROWSERS = {"brave": "Brave", "chrome": "Chrome", "msedge": "Edge", "opera": "Opera", "launcher": "Opera", "vivaldi": "Vivaldi", "firefox": "Firefox"}


def default_browser():
    """The name of the browser Windows opens links with, or "" if that can't be told.

    Asks Windows instead of reading the registry: newer versions keep the real choice in
    UserChoiceLatest and can leave an old one, often Edge, in UserChoice.
    """
    text, size = ctypes.create_unicode_buffer(1024), ctypes.c_ulong(1024)
    is_protocol, executable = 0x1000, 2
    if ctypes.windll.shlwapi.AssocQueryStringW(is_protocol, executable, "https", "open", text, ctypes.byref(size)):
        return ""
    return BROWSERS.get(Path(text.value).stem.lower(), "")


def installed_browsers():
    """{name: program} of the browsers that can run the extension."""
    found = {}
    for hive in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
        with contextlib.suppress(OSError), winreg.OpenKey(hive, r"SOFTWARE\Clients\StartMenuInternet") as clients:
            for i in range(winreg.QueryInfoKey(clients)[0]):
                with contextlib.suppress(OSError):
                    exe = Path(winreg.QueryValue(clients, winreg.EnumKey(clients, i) + r"\shell\open\command").strip('"'))
                    name = BROWSERS.get(exe.stem.lower())
                    if name and name != "Firefox" and exe.exists():
                        found[name] = str(exe)
    return found


class Settings:
    """config/settings.json: what the dashboard's Settings page changes."""

    CHOICES = {"new_mode": ("manual", "plan", "accept", "auto"), "yes_seconds": (0, 600, 3600), "browser": ("", "Brave", "Chrome", "Edge", "Opera", "Vivaldi")}  # 0: a yes covers one action. "": the browser Windows uses

    def __init__(self, path):
        self.path = path
        self.values = {"new_mode": "auto", "yes_seconds": ALLOW_SECONDS, "browser": ""}
        with contextlib.suppress(OSError, ValueError, TypeError):
            for name, value in json.loads(path.read_text("utf-8")).items():
                self.set(name, value, save=False)

    def set(self, name, value, save=True):
        if value not in self.CHOICES.get(name, ()):
            return False
        self.values[name] = value
        if save:
            self.path.write_text(json.dumps(self.values), "utf-8")
        return True


class Guard:
    """Decides whether a tool call may run."""

    def __init__(self, store, ask, yes_seconds=lambda: ALLOW_SECONDS):
        self.store, self.ask, self.yes_seconds = store, ask, yes_seconds
        self.answers = {}  # ai -> (allowed, when the answer stops counting; not the wall clock, which can be set back)
        self.lock = asyncio.Lock()

    def mode(self, ai):
        return self.store.ais.get(ai, {}).get("mode", "off")

    def ordinary(self, path):
        """Not the bridge's own files, or an AI could give itself more rights. Not a place Windows runs things from."""
        if not isinstance(path, str) or path.startswith(("\\\\", "//")) or not Path(path).is_absolute():
            return False
        path = Path(path).resolve()
        guarded = [self.store.path.resolve().parent.parent, STARTUP.parent.resolve()]
        return not any(path.is_relative_to(g) or g.is_relative_to(path) for g in guarded) and not re.search(r"\\(windows)?powershell\\|\\startup(\\|$)", str(path), re.IGNORECASE)

    def free(self, mode, tool, args):
        """In accept and auto: may this run without asking?"""
        if tool == "FileSystem":
            if args.get("mode") in READ_FILES:
                return True
            paths = [args.get("path"), args.get("destination") or args.get("path")]
            return args.get("mode") in WRITE_FILES and all(map(self.ordinary, paths))
        if mode == "accept":
            return False
        if tool == "PowerShell":
            return harmless(args.get("command"), (self.store.path.resolve().parent.parent, STARTUP.parent))
        words = " ".join(str(v) for v in args.values()).lower()
        if tool == "Shortcut":
            return not re.search(r"win|meta|super|cmd", words)  # Win+R and Win+X run anything
        if tool == "App":
            return not re.search(r"[\\/.]|cmd|powershell|pwsh|terminal|wt|bash|wsl|regedit|registry|control|settings|task ?sch|mmc|gpedit|services", words)
        return tool in {"Click", "Type", "Scroll", "Move", "MultiSelect", "MultiEdit", "Scrape", "Notification"}

    async def check(self, ai, name, tool, args):
        """None if the call may run, else the reason to give the AI."""
        mode = self.mode(ai)
        if mode not in MODES - {"off"}:
            return "The user has switched this AI off. Stop and tell them."
        hard = hard_block(tool, args, self.store.path.resolve().parent.parent, mode == "bypass")
        if hard:
            return f"Refused: this {hard}. Leave out this one step and don't look for a way around it. Do the rest of the task without it, and tell the user at the end."
        # save_path makes a screenshot write a file, which is more than looking.
        if tool in LOOK and not args.get("save_path"):
            return None
        if mode == "plan":
            if tool == "FileSystem" and args.get("mode") in READ_FILES:
                return None
            return "You are in plan mode: look at the screen and read files, but change nothing. Tell the user your plan and stop."
        if mode == "bypass" or (mode in ("accept", "auto") and self.free(mode, tool, args)):
            # Not while a question is on screen, or an AI could click Yes on it.
            async with self.lock:
                return None
        async with self.lock:
            allowed, until = self.answers.get(ai, (False, 0))
            if time.monotonic() >= until:
                allowed = await asyncio.to_thread(self.ask, name, tool, args)
                self.answers[ai] = (allowed, time.monotonic() + (self.yes_seconds() if allowed else DENY_SECONDS))
        # The user may have switched the AI off while the question was open.
        if allowed and self.mode(ai) not in ("off", "plan"):
            return None
        return "The user did not approve this at the PC. Do not retry or look for another way. Tell them what you wanted to do and wait for their reply."


def detail(tool, args):
    """What to show and log. Typed text and file contents are left out, they can be private."""
    keep = {
        "PowerShell": ["command"],
        "App": ["mode", "name"],
        "FileSystem": ["mode", "path", "destination"],
        "Process": ["mode", "name", "pid"],
        "Shortcut": ["shortcut"],
    }
    return " ".join(str(args[k]) for k in keep.get(tool, []) if args.get(k) is not None)


def ask_on_screen(name, tool, args, yes_seconds=ALLOW_SECONDS):
    """A Yes/No box on the PC. No is the default, and no answer in time counts as No.

    It stays on top but doesn't take the focus, so typing in another window goes on.
    An AI can't press Yes: Guard.lock holds every other call while the box is open."""
    what = detail(tool, args)
    why = risk(args.get("command")) if tool == "PowerShell" else None
    if len(what) > 600:
        what = what[:600] + f"\n... and {len(what) - 600} more characters"
    text = (
        f"{name} wants to use {tool}:\n\n{what or '(no details)'}\n\n"
        + (f"Asking because this command {why}.\n\n" if why else "")
        + (f"Let {name} control this PC for the next {yes_seconds // 60} minutes?\n\n" if yes_seconds else "Allow this one action?\n\n")
        +
        f"If you don't answer within {ASK_SECONDS} seconds, it won't run."
    )
    flags = 0x4 | 0x30 | 0x100 | 0x40000  # Yes/No, warning icon, No is default, topmost (not foreground, so it doesn't take the focus)
    return ctypes.windll.user32.MessageBoxTimeoutW(None, text, "PC Bridge", flags, 0, ASK_SECONDS * 1000) == 6


def confirm_bypass(name):
    """The dashboard's two warnings could be clicked through by an AI that may click. This box can't: see Guard.lock."""
    text = f"Turn on Bypass for {name}?\n\nIt will run any command and delete any file on this PC without asking you.\n\nIf you did not just do this yourself in the dashboard, choose No.\n\nNo answer in {ASK_SECONDS} seconds means No."
    flags = 0x4 | 0x10 | 0x100 | 0x10000 | 0x40000  # Yes/No, stop icon, No is default, foreground, topmost
    return ctypes.windll.user32.MessageBoxTimeoutW(None, text, "PC Bridge", flags, 0, ASK_SECONDS * 1000) == 6


class Log:
    """activity.log: what each AI did, for the morning after."""

    def __init__(self, path):
        self.path = path

    def add(self, name, tool, args, refused, mode=""):
        """Writes one action and returns its id, so its result can be added later."""
        if self.path.exists() and self.path.stat().st_size > 2_000_000:
            os.replace(self.path, self.path.with_name("activity.old.log"))
        full = detail(tool, args)
        files = [str(args[k]) for k in ("path", "destination", "source") if args.get(k)]
        line = {"id": secrets.token_hex(4), "time": time.strftime("%Y-%m-%d %H:%M:%S"), "ai": name, "tool": tool,
                "detail": full[:400], "full": full[:4000], "files": files, "mode": mode, "ran": not refused,
                "why": refused[:500] if isinstance(refused, str) else ""}
        self.write(line)
        return line["id"]

    def done(self, line_id, ok, text, pictures=0):
        """What came back from an action: the first part of its output, and how many pictures."""
        self.write({"of": line_id, "ok": ok, "output": (text or "")[:2000], "pictures": pictures})

    def write(self, line):
        with self.path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(line) + "\n")

    def tail(self):
        if not self.path.exists():
            return []
        lines, results = [], {}
        for line in self.path.read_text("utf-8", "replace").splitlines()[-300:]:
            with contextlib.suppress(ValueError):  # a line cut off by a power cut
                item = json.loads(line)
                if "of" in item:
                    results[item["of"]] = item
                else:
                    lines.append(item)
        for item in lines:
            if item.get("id") in results:
                r = results[item["id"]]
                item.update(output=r["output"], pictures=r["pictures"], ok=r["ok"])
        return lines[-50:][::-1]


def same_user(client_port, my_port):
    """Did this Windows account open the connection? 127.0.0.1 is shared by everyone signed in to the PC."""
    me = psutil.Process().username()
    for c in psutil.net_connections("tcp"):
        if c.laddr and c.raddr and c.laddr.port == client_port and c.raddr.port == my_port and c.pid:
            with contextlib.suppress(psutil.Error):
                return psutil.Process(c.pid).username() == me
    return False


def reply_json(body):
    """The message in an MCP reply, which is plain JSON or a server-sent event."""
    text = body.decode("utf-8")
    if text.lstrip().startswith("{"):
        return json.loads(text)
    for line in text.splitlines():
        if line.startswith("data:") and line[5:].strip():
            message = json.loads(line[5:])
            if "result" in message or "error" in message:
                return message
    raise RuntimeError("Windows-MCP sent no result")


def asks_usage(tool, args):
    """An AI reading its own usage page with Scrape. The bridge answers that itself, in every mode: it is only its own numbers."""
    return tool == "Scrape" and bool(re.fullmatch(r"(http://)?(127\.0\.0\.1|localhost)(:\d+)?/usage/?", str(args.get("url", ""))))


def page_token(path):
    """The dashboard's key. It stays the same across restarts, so an open dashboard tab
    keeps working after a reboot or a bridge restart: a refresh is enough. config/ is
    readable by this Windows account only."""
    with contextlib.suppress(OSError):
        saved = path.read_text("ascii").strip()
        if re.fullmatch(r"[\w-]{40,}", saved):
            return saved
    token = secrets.token_urlsafe(32)
    with contextlib.suppress(OSError):
        path.write_text(token, "ascii")
    return token

class Bridge:
    def __init__(self, root, inner_url, inner_key, public_url, ask=ask_on_screen):
        self.root = root
        self.catalog = json.loads((HERE / "ais.json").read_text("utf-8"))
        self.names = {k: v["name"] for k, v in self.catalog.items()} | SITE_NAMES
        self.store = Store(root / "config" / "connected.json")
        self.settings = Settings(root / "config" / "settings.json")
        yes_seconds = lambda: self.settings.values["yes_seconds"]
        self.guard = Guard(self.store, lambda *what: ask(*what, yes_seconds()), yes_seconds)
        self.log = Log(root / "activity.log")
        self.inner_url, self.inner_key, self.public_url = inner_url, inner_key, public_url
        self.http = httpx.AsyncClient(timeout=httpx.Timeout(600, connect=10))
        self._update = None       # {version, url} when a newer release is out, else None
        self._update_at = -1e12   # when the GitHub check last ran (monotonic)
        self.page_token = page_token(root / "config" / "page-token.txt")
        self.online = public_url.startswith("https:")
        self.test = (root / "config" / "test").exists()  # made by try-it.bat, shares nothing with a real install
        self.browsers = 0  # open connections from the extension
        self.open = {}  # connection -> {AI: is its switch on}, for the AI websites open right now
        self.sent = {}  # name -> (characters, pictures) sent into website chats since the start
        self.usage_text, self.usage_at = "", -60.0
        # An older setup starts the bridge with an administrator task instead of the Startup folder.
        self.login_task = subprocess.run(["schtasks", "/Query", "/TN", "Claude PC bridge"], capture_output=True, creationflags=subprocess.CREATE_NO_WINDOW).returncode == 0
        self.checked, self.online_steps = 0.0, []  # last look at Tailscale and the address
        # The guardrail skill without its header. Every AI that connects gets it.
        self.rules = re.sub(r"\A---.*?\n---\s*", "", (HERE / "guardrails.md").read_text("utf-8"), flags=re.S)

    async def decide(self, ai, tool, args):
        return (await self.decide_logged(ai, tool, args))[0]

    async def decide_logged(self, ai, tool, args):
        """The refusal (or None) and the log line's id, for adding the result to it."""
        refused = await self.guard.check(ai, self.names[ai], tool, args)
        line_id = self.log.add(self.names[ai], tool, args, refused, self.guard.mode(ai))
        if not refused and tool in ("Screenshot", "Snapshot"):
            await wake_screen()
        return refused, line_id

    # ---- AIs that connect over the internet ------------------------------------

    async def mcp(self, request):
        in_address = "key" in request.path_params
        if in_address:
            key = request.path_params["key"]
        else:
            scheme, _, key = request.headers.get("authorization", "").partition(" ")
            key = key.strip() if scheme.lower() == "bearer" else ""
        ai = self.store.find(key)
        # A key inside the address is only accepted for AIs that can't send a header.
        if not ai or (in_address and self.catalog[ai]["sign_in"] != "address"):
            return JSONResponse({"error": "Missing or wrong key"}, 401, {"WWW-Authenticate": "Bearer"})
        if self.guard.mode(ai) == "off":
            return JSONResponse({"error": "Switched off by the user"}, 403)
        self.store.seen(ai)

        method, body = None, None
        if request.method == "POST":
            try:
                message = json.loads(await request.body())
                method = message.get("method")
                if method == "tools/call":
                    tool, args = message["params"]["name"], message["params"].get("arguments") or {}
                    if asks_usage(tool, args):
                        result = {"content": [{"type": "text", "text": await self.own_usage(ai)}]}
                        return JSONResponse({"jsonrpc": "2.0", "id": message.get("id"), "result": result})
                    refused = await self.decide(ai, tool, args)
                    if refused:
                        result = {"content": [{"type": "text", "text": refused}], "isError": True}
                        return JSONResponse({"jsonrpc": "2.0", "id": message.get("id"), "result": result})
            except (ValueError, KeyError, TypeError, AttributeError):
                return JSONResponse({"error": "Expected one JSON-RPC message"}, 400)
            # Written out again, so what runs is exactly what was checked.
            body = json.dumps(message).encode()

        headers = {k: v for k, v in request.headers.items() if k in ("accept", "content-type", "last-event-id") or k.startswith("mcp-")}
        headers["authorization"] = f"Bearer {self.inner_key}"
        reply = await self.http.send(self.http.build_request(request.method, self.inner_url, headers=headers, content=body), stream=True)
        keep = {k: v for k, v in reply.headers.items() if k == "content-type" or k.startswith("mcp-")}
        if method == "initialize" and reply.status_code == 200:
            data = reply_json(await reply.aread())
            await reply.aclose()
            if "result" in data:
                data["result"]["instructions"] = self.rules + ("\n\nYou are in Bypass now." if self.guard.mode(ai) == "bypass" else "") + "\n\n" + (data["result"].get("instructions") or "")
            keep.pop("content-type", None)
            return JSONResponse(data, headers=keep)

        async def stream():
            try:
                async for chunk in reply.aiter_bytes():
                    yield chunk
            finally:
                await reply.aclose()

        return StreamingResponse(stream(), reply.status_code, keep)

    # ---- The browser extension, for AI sites with no connectors ----------------

    async def inner(self, method, params):
        headers = {"authorization": f"Bearer {self.inner_key}", "accept": "application/json, text/event-stream"}
        reply = await self.http.post(self.inner_url, headers=headers, json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
        reply.raise_for_status()
        data = reply_json(reply.content)
        if "error" in data:
            raise RuntimeError(data["error"].get("message", "unknown error"))
        return data["result"]

    async def extension(self, ws):
        # Any website can open a socket to 127.0.0.1, but the browser sets Origin itself, so a page can't fake this.
        if ws.headers.get("origin") != EXTENSION_ORIGIN:
            await ws.close(1008)
            return
        if not await asyncio.to_thread(same_user, ws.client.port, ws.scope["server"][1]):
            await ws.close(1008)
            return
        await ws.accept()
        self.browsers += 1
        sending = asyncio.Lock()
        tasks = set()

        async def send(message):
            async with sending:
                await ws.send_json(message)

        async def send_tools(kind, rid=None):
            tools = [{**t, "server": "pc"} for t in (await self.inner("tools/list", {}))["tools"]]
            servers = [{"id": "pc", "alive": True, "tools": len(tools)}]
            await send({"type": kind, "id": rid, "mcp_alive": True, "tools": tools, "servers": servers, "rules": self.rules, "version": APP_VERSION, "update": self.update_available()})

        async def handle(message):
            rid = message.get("id")
            try:
                if message.get("type") == "ping":
                    await send({"type": "pong", "id": rid, "modes": self.web_modes()})
                elif message.get("type") == "presence":
                    self.open[ws] = self.present(message["sites"])
                elif message.get("type") == "list_tools":
                    await send_tools("tools", rid)
                elif message.get("type") == "set_mode":
                    await send({"type": "tool_result", "id": rid, "ok": self.set_web_mode(message.get("site"), message.get("mode"))})
                    await send({"type": "pong", "id": None, "modes": self.web_modes()})
                elif message.get("type") == "call_tool":
                    await send({"type": "tool_result", "id": rid, **await self.web_call(message)})
                else:
                    await send({"type": "error", "id": rid, "error": "unknown message"})
            except (httpx.HTTPError, RuntimeError, KeyError, TypeError, AttributeError) as e:
                await send({"type": "tool_result", "id": rid, "ok": False, "error": f"{type(e).__name__}: {e}"})

        try:
            await send_tools("connected")
            async for message in ws.iter_json():
                task = asyncio.create_task(handle(message))
                tasks.add(task)
                task.add_done_callback(tasks.discard)
        except WebSocketDisconnect:
            pass
        finally:
            self.browsers -= 1
            self.open.pop(ws, None)
            for task in tasks:
                task.cancel()

    def present(self, sites):
        """An AI shows up in the dashboard as soon as its switch is on, not only after its first action."""
        live = {}
        for site, on in sites.items():
            ai = SITES.get(site)
            if not ai:
                continue
            live[ai] = live.get(ai, False) or on is True
            if on is True and ai not in self.store.ais:
                self.store.ais[ai] = {"mode": self.settings.values["new_mode"], "seen": None}
                self.store.save()
        return live

    def web_modes(self):
        """What the chat bar shows. A site that hasn't been used yet shows what it will start with."""
        return {site: self.guard.mode(ai) if ai in self.store.ais else self.settings.values["new_mode"] for site, ai in SITES.items()}

    def set_web_mode(self, site, mode):
        """From the chat bar. Never Bypass: that needs the dashboard's warnings and the box on this PC."""
        ai = SITES.get(site)
        if not ai or mode not in MODES - {"bypass", "off"}:
            return False
        self.store.ais.setdefault(ai, {"mode": mode, "seen": None})["mode"] = mode
        self.guard.answers.pop(ai, None)
        self.store.save()
        return True

    async def web_call(self, message):
        ai = SITES.get(message.get("site"))
        if not ai:
            return {"ok": False, "error": "This site is not supported."}
        if ai not in self.store.ais:
            self.store.ais[ai] = {"mode": self.settings.values["new_mode"], "seen": None}
        self.store.seen(ai)
        tool, args = message["name"], message.get("arguments") or {}
        if asks_usage(tool, args) and self.guard.mode(ai) != "off":
            return {"ok": True, "text": await self.own_usage(ai), "images": []}
        refused, line_id = await self.decide_logged(ai, tool, args)
        if refused:
            return {"ok": False, "error": refused}
        result = await self.inner("tools/call", {"name": tool, "arguments": args})
        text = "\n".join(c["text"] for c in result["content"] if c["type"] == "text")
        images = [{"data": c["data"], "mimeType": c["mimeType"]} for c in result["content"] if c["type"] == "image"]
        self.log.done(line_id, not result.get("isError"), text, len(images))
        if result.get("isError"):
            return {"ok": False, "error": text}
        chars, pictures = self.sent.get(self.names[ai], (0, 0))
        self.sent[self.names[ai]] = (chars + len(text), pictures + len(images))
        return {"ok": True, "text": text, "images": images}

    # ---- Usage, for the AIs themselves -----------------------------------------
    async def own_usage(self, ai):
        return await asyncio.to_thread(usage.report, Path.home(), self.log.path, self.sent, self.names[ai])

    async def usage(self, request):
        if not await asyncio.to_thread(same_user, request.client.port, request.scope["server"][1]):
            return PlainTextResponse("Only for the Windows account that runs the bridge.", 403)
        if time.monotonic() - self.usage_at > 60:  # the logs can be hundreds of megabytes
            self.usage_text = await asyncio.to_thread(usage.report, Path.home(), self.log.path, self.sent)
            self.usage_at = time.monotonic()
        return PlainTextResponse(self.usage_text)

    # ---- The dashboard ---------------------------------------------------------

    async def page(self, request):
        policy = "default-src 'self' 'unsafe-inline'; font-src data:; img-src data:; frame-ancestors 'none'"
        return FileResponse(HERE / "dashboard.html", headers={"Content-Security-Policy": policy, "Referrer-Policy": "no-referrer"})

    def update_available(self):
        """The cached "newer release is out" info, and a background refresh every 6 hours.
        GitHub sees only an anonymous request from this PC: no name, no key, no user data."""
        if time.monotonic() - self._update_at >= 6 * 3600:
            self._update_at = time.monotonic()
            with contextlib.suppress(RuntimeError):  # only when a loop is running
                asyncio.get_running_loop().create_task(self._refresh_update())
        return self._update

    async def _refresh_update(self):
        try:
            r = await self.http.get(
                f"https://api.github.com/repos/{REPO}/releases/latest",
                headers={"accept": "application/vnd.github+json", "user-agent": "pc-bridge-update-check"}, timeout=8)
            if r.status_code == 200:
                tag = (r.json().get("tag_name") or "").lstrip("v")
                newer = _semver(tag) > _semver(APP_VERSION)
                self._update = {"version": tag, "url": f"https://github.com/{REPO}/releases/latest"} if newer else None
        except (httpx.HTTPError, ValueError, KeyError, TypeError):
            pass  # offline, rate-limited or odd response: just try again next time

    async def api(self, request):
        # The token is in config/, which only this Windows account can read. It keeps out other accounts and websites.
        if not hmac.compare_digest(request.headers.get("x-bridge-token", "").encode(), self.page_token.encode()):
            return JSONResponse({"error": "This page has no key. Open the dashboard with the PC Bridge icon on your Desktop, or from the icon by the clock."}, 403)
        if request.method == "GET":
            sites = {k: {"name": name, "link": SITE_LINKS[k]} for k, name in SITE_NAMES.items()}
            ais = [{"id": k, "name": self.names[k], "mode": v["mode"], "seen": v["seen"], "web": k in SITE_NAMES} for k, v in self.store.ais.items() if k in self.names]  # skip AIs since removed (OpenRouter etc.)
            live = {}
            for sites_open in self.open.values():
                for k, on in sites_open.items():
                    live[k] = live.get(k, False) or on
            return JSONResponse({"live": live, "address": self.public_url, "online": self.online, "test": self.test, "settings": self.settings.values, "browser": self.settings.values["browser"] or default_browser(), "browsers": sorted(installed_browsers()), "folder": str(self.root / "extension"), "task": self.login_task, "startup": self.login_task or STARTUP.exists(), "ais": ais, "catalog": self.catalog, "sites": sites, "setup": await self.setup(), "log": self.log.tail(), "version": APP_VERSION, "update": self.update_available()})
        data = await request.json()
        ai, action = data.get("id"), data.get("action")
        if action == "check":
            self.checked = 0.0
            return JSONResponse({})
        if action == "all-off":
            for info in self.store.ais.values():
                info["mode"] = "off"
            self.guard.answers.clear()
            self.store.save()
            return JSONResponse({})
        if action == "setting":
            ok = self.settings.set(data.get("name"), data.get("value"))
            return JSONResponse({} if ok else {"error": "Unknown setting"}, 200 if ok else 400)
        if action == "open-log":
            if self.log.path.exists():
                subprocess.Popen(["notepad.exe", self.log.path])
            return JSONResponse({})
        if action == "chats":
            if ai not in SITE_LINKS:
                return JSONResponse({"error": "Unknown AI"}, 400)
            self.open_site(SITE_LINKS[ai])
            return JSONResponse({})
        if action == "edge-window":
            return JSONResponse({} if self.edge_window() else {"error": "Microsoft Edge was not found on this PC."})
        if action == "stop":
            (self.root / "config/stop").touch()  # the tray program closes the address, stops this and quits, as with stop.bat
            asyncio.get_running_loop().call_later(8, self.stop_without_tray)
            return JSONResponse({})
        if self.test and action in ("startup", "phone-access", "add-skills", "add-to-claude-app"):
            return JSONResponse({"error": "Not in the test copy: this would change your real setup."}, 400)
        if action == "startup":
            self.start_with_windows(bool(data.get("on")))
            return JSONResponse({})
        if action in ("phone-access", "add-skills", "add-to-claude-app", "uninstall"):
            # These ask questions, so each runs in a window of its own.
            subprocess.Popen(["cmd.exe", "/c", f"{action}.bat"], cwd=self.root, creationflags=subprocess.CREATE_NEW_CONSOLE)
            return JSONResponse({})
        if action == "key" and ai in self.catalog:
            key = self.store.new_key(ai, self.settings.values["new_mode"])
            if self.catalog[ai]["sign_in"] == "address":
                return JSONResponse({"address": self.public_url.removesuffix("/mcp") + f"/k/{key}/mcp"})
            return JSONResponse({"address": self.public_url, "key": key})
        if ai in self.store.ais and action == "mode" and data.get("mode") == "bypass" != self.guard.mode(ai):
            async with self.guard.lock:
                if os.environ.get("PCB_NO_BOX") or not await asyncio.to_thread(confirm_bypass, self.names[ai]):
                    return JSONResponse({"error": "Bypass was not confirmed in the box on this PC, so nothing changed."}, 403)
        if ai in self.store.ais and action == "mode" and data.get("mode") in MODES:
            self.store.ais[ai]["mode"] = data["mode"]
        elif ai in self.store.ais and action == "remove":
            del self.store.ais[ai]
        else:
            return JSONResponse({"error": "Unknown request"}, 400)
        self.guard.answers.pop(ai, None)
        self.store.save()
        return JSONResponse({})

    # Every refresh looks at the real thing, so a step turns red again if it breaks later.
    async def setup(self):
        steps = list(await self.setup_online()) if self.online else []
        used = [self.names[k] for k, v in self.store.ais.items() if v["seen"] and k in self.names]
        text = "Connected to this PC." if self.browsers else "Not connected right now. Add it to your browser once, then keep that browser open while an AI works."
        steps.append({"id": "extension", "ok": self.browsers > 0, "needed": not self.online, "title": "Browser extension", "text": text})
        text = f"Used so far by: {', '.join(used)}." if used else "No AI has used this PC yet. Connect one, then ask it to take a screenshot."
        steps.append({"id": "used", "ok": bool(used), "needed": True, "title": "First use", "text": text})
        return steps

    async def setup_online(self):
        if time.time() - self.checked < 60:
            return self.online_steps
        state, name = await asyncio.to_thread(tailscale_state)
        problem = {
            "Running": None,
            "missing": "Not installed, or it was removed. Run install.bat again.",
            "NeedsLogin": "Signed out. Click the Tailscale icon by the clock and choose Log in.",
            "NeedsMachineAuth": "Waiting for approval. The account's owner must approve this PC at login.tailscale.com/admin/machines.",
            "Stopped": "Switched off. Click the Tailscale icon by the clock and choose Connect.",
        }.get(state, "Starting, or not answering. Wait a minute, then restart it from its icon by the clock.")
        if not problem and name and name != urlsplit(self.public_url).hostname:
            problem = f"This PC's address changed to {name}. Click Set up phone access again below, then add the connectors again with the new address."
        steps = [{"id": "tailscale", "ok": not problem, "needed": True, "title": "Tailscale", "text": problem or "Signed in."}]
        if not problem:
            steps.append({"id": "address", "needed": True, "title": "Web address", **await self.check_address()})
        # A step that isn't working is looked at again after 10 seconds, not 60.
        self.checked = time.time() - (0 if all(s["ok"] for s in steps) else 50)
        self.online_steps = steps
        return steps

    async def check_address(self):
        try:
            code = (await self.http.get(self.public_url, timeout=8)).status_code
        except httpx.HTTPError:
            return {"ok": False, "text": "Does not answer yet. A new address can take up to 10 minutes. After that, restart the bridge from its shield icon."}
        if code == 401:
            return {"ok": True, "text": "Answers this PC, and refuses anyone without a key."}
        return {"ok": False, "text": f"Something else answered (HTTP {code}). Another program may be using Tailscale Funnel on this PC."}

    def start_with_windows(self, on):
        if not on:
            STARTUP.unlink(missing_ok=True)
            return
        powershell = r"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
        script = str(self.root / "bridge-tray.ps1").replace("%", "%%")
        line = f'@start "" /min "{powershell}" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -STA -File "{script}"'
        STARTUP.write_text(f"@chcp 65001 >nul\n{line}\n", "utf-8")

    def open_site(self, link):
        """In the browser the user picked in Settings, else the one Windows uses."""
        exe = installed_browsers().get(self.settings.values["browser"])
        if exe:
            subprocess.Popen([exe, link], creationflags=subprocess.DETACHED_PROCESS)
        else:
            os.startfile(link)

    def edge_window(self):
        """An Edge window with the extension already in it, in a profile of its own. Only when asked for by name."""
        exe = installed_browsers().get("Edge")
        if exe:
            subprocess.Popen([exe, f"--user-data-dir={self.root / 'browser'}", f"--load-extension={self.root / 'extension'}", "--no-first-run"], creationflags=subprocess.DETACHED_PROCESS)
        return bool(exe)

    def stop_without_tray(self):
        flag = self.root / "config/stop"
        if flag.exists():  # no tray program took it
            flag.unlink()
            subprocess.Popen(["taskkill", "/pid", str(os.getpid()), "/t", "/f"], creationflags=subprocess.CREATE_NO_WINDOW)

    def apps(self):
        """The public app and the local-only one."""
        methods, here = ["GET", "POST", "DELETE"], ["127.0.0.1", "localhost"]
        public = Starlette(
            routes=[Route("/mcp", self.mcp, methods=methods), Route("/k/{key}/mcp", self.mcp, methods=methods)],
            middleware=[Middleware(TrustedHostMiddleware, allowed_hosts=[*here, urlsplit(self.public_url).hostname])],
        )
        local = Starlette(
            routes=[Route("/", self.page), Route("/api", self.api, methods=["GET", "POST"]), WebSocketRoute("/extension", self.extension), Route("/usage", self.usage)],
            middleware=[Middleware(TrustedHostMiddleware, allowed_hosts=here)],
        )
        return public, local


def tailscale_state():
    if not TAILSCALE.exists():
        return "missing", None
    try:
        done = subprocess.run([TAILSCALE, "status", "--json"], capture_output=True, timeout=8, creationflags=subprocess.CREATE_NO_WINDOW)
        status = json.loads(done.stdout)
        return status.get("BackendState"), ((status.get("Self") or {}).get("DNSName") or "").rstrip(".")
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return "silent", None


def move_old_key(root, store):
    """Versions before the dashboard kept one readable key. Claude keeps working with it, the file goes."""
    old = root / "config" / "token.txt"
    if not old.exists():
        return
    key = old.read_text("ascii").strip()
    if len(key) >= 32 and "claude" not in store.ais:
        store.ais["claude"] = {"mode": "bypass", "seen": None, "hash": digest(key)}
        store.save()
    old.unlink()


def start_windows_mcp(exclude):
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    key = secrets.token_hex(32)
    args = [sys.executable, "-m", "windows_mcp", "serve", "--transport", "streamable-http", "--host", "127.0.0.1", "--port", str(port), "--stateless-http"]
    if exclude:
        args += ["--exclude-tools", exclude]
    env = os.environ | {"WINDOWS_MCP_AUTH_KEY": key, "ANONYMIZED_TELEMETRY": "false"}
    process = subprocess.Popen(args, env=env, stdin=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)

    def stop():
        with contextlib.suppress(psutil.Error):
            top = psutil.Process(process.pid)
            for p in [*top.children(recursive=True), top]:
                with contextlib.suppress(psutil.Error):
                    p.kill()

    atexit.register(stop)
    return process, f"http://127.0.0.1:{port}/mcp", key


async def main(root, port=None):
    cfg = json.loads((root / "config" / "bridge.json").read_text("utf-8-sig"))
    port = port or int(cfg["port"])
    url = cfg["url"] if cfg["url"].startswith("https:") else f"http://127.0.0.1:{port}/mcp"
    process, inner_url, inner_key = start_windows_mcp(cfg.get("excludeTools"))
    # Automatic tests set PCB_NO_BOX so no box ever appears on the screen: every question is answered No.
    bridge = Bridge(root, inner_url, inner_key, url, **({"ask": lambda *a, **k: False} if os.environ.get("PCB_NO_BOX") else {}))
    move_old_key(root, bridge.store)
    for _ in range(120):
        with contextlib.suppress(httpx.HTTPError):
            await bridge.http.get(inner_url)
            break
        if process.poll() is not None:
            sys.exit("Windows-MCP did not start")
        await asyncio.sleep(0.5)
    else:
        sys.exit("Windows-MCP took too long to start")

    (root / "config" / "dashboard-url.txt").write_text(f"http://127.0.0.1:{port + 1}/#{bridge.page_token}", "ascii")
    # No access log: a key can be part of the address.
    options = {"host": "127.0.0.1", "log_level": "warning", "access_log": False}
    servers = [uvicorn.Server(uvicorn.Config(app, port=port + i, **options)) for i, app in enumerate(bridge.apps())]

    async def watch():
        while process.poll() is None:
            await asyncio.sleep(1)
        print("Windows-MCP stopped, so the gateway stops too", file=sys.stderr, flush=True)
        os._exit(1)  # the tray program starts both again

    watcher = asyncio.create_task(watch())
    await asyncio.gather(*(s.serve() for s in servers))
    watcher.cancel()


if __name__ == "__main__":
    asyncio.run(main(Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else HERE, int(sys.argv[2]) if len(sys.argv) > 2 else None))
