"""End-to-end check of the gateway on spare ports 8210 and 8211. Starts a real Windows-MCP.

Run it with the Python that has Windows-MCP in it:
  "%USERPROFILE%\\Documents\\PCBridge\\tools\\windows-mcp\\Scripts\\python.exe" tests\\test_gateway.py
It takes one screenshot of this PC and throws it away. It never opens the approval box.
"""
import asyncio, json, pathlib, shutil, subprocess, sys, tempfile, time, types
import httpx2 as h, websockets

repo = pathlib.Path(__file__).resolve().parent.parent
root = pathlib.Path(tempfile.mkdtemp(prefix="pcbridge-test-"))
shutil.copytree(repo / "files", root, dirs_exist_ok=True)
shutil.copy(repo / "skills/pc-guardrails/SKILL.md", root / "guardrails.md")
(root / "config").mkdir()
sys.path.insert(0, str(root))
import gateway

ORIGIN = gateway.EXTENSION_ORIGIN
(root / "config/bridge.json").write_text('{"port": 8210, "url": "https://my-pc.example.ts.net/mcp", "excludeTools": "Registry"}')
(root / "config/token.txt").write_text("old-key-old-key-old-key-old-key-1234")
failed = []


def ok(name, passed, extra=""):
    print("PASS" if passed else "FAIL", name, "" if passed else extra)
    if not passed:
        failed.append(name)


async def approvals():
    """The Ask me first mode, with a stand-in for the box on screen."""
    store = gateway.Store(root / "config/unit.json")
    store.new_key("claude")
    asked, answer = [], [False]
    guard = gateway.Guard(store, lambda *a: asked.append(a) or answer[0])
    call = lambda tool="PowerShell", args={}: guard.check("claude", "Claude", tool, args)
    ok("a new AI starts in auto", guard.mode("claude") == "auto")
    store.ais["claude"]["mode"] = "manual"
    ok("looking never asks", await call("Screenshot") is None and not asked)
    ok("a no is a no", await call() and len(asked) == 1)
    ok("a no is not asked again at once", await call() and len(asked) == 1)
    guard.answers.clear()
    answer[0] = True
    ok("a yes lets it act, and lasts", await call() is None and await call("Click") is None and len(asked) == 2)
    guard.answers["claude"] = (True, time.monotonic() - 1)
    answer[0] = False
    ok("a yes runs out", await call() and len(asked) == 3)
    guard.answers.clear()
    guard.yes_seconds = lambda: 0
    before = len(asked)
    answer[0] = True
    await call(), await call()
    ok("only once asks every time", len(asked) == before + 2)
    guard.answers.clear()
    guard.ask = lambda *a: store.ais["claude"].update(mode="off") or True
    ok("switching off beats a late yes", bool(await call()))
    ok("an unknown tool needs approval", "BrandNewTool" not in gateway.LOOK)
    ok("typed text is not logged", gateway.detail("Type", {"text": "secret"}) == "")


async def setup_steps():
    """Each thing that can go wrong gets its own message in the dashboard."""
    (root / "config/connected.json").unlink(missing_ok=True)
    bridge = gateway.Bridge(root, "", "", "https://127.0.0.1:1/mcp")
    real = gateway.tailscale_state

    async def step(name):
        bridge.checked = 0
        return next((s for s in await bridge.setup() if s["id"] == name), None)

    for state, words in {"missing": "Not installed", "NeedsLogin": "Signed out", "Stopped": "Switched off", "NeedsMachineAuth": "Waiting for approval", "NoState": "Starting", "silent": "not answering"}.items():
        gateway.tailscale_state = lambda state=state: (state, None)
        found = await step("tailscale")
        ok(f"Tailscale {state} is explained", not found["ok"] and words in found["text"])
        ok(f"Tailscale {state} skips the address", await step("address") is None)
    gateway.tailscale_state = lambda: ("Running", "renamed.example.ts.net")
    ok("a renamed PC is explained", "address changed to renamed" in (await step("tailscale"))["text"])
    gateway.tailscale_state = lambda: ("Running", "127.0.0.1")
    ok("a dead address is explained", "Does not answer" in (await step("address"))["text"])
    gateway.tailscale_state = real
    ok("extension missing is optional online", (await step("extension"))["needed"] is False)
    bridge.browsers = 1
    ok("extension connected shows", (await step("extension"))["ok"])
    ok("nothing used yet shows", not (await step("used"))["ok"])


async def modes():
    """What each mode does without asking. The stand-in for the box always says no."""
    store = gateway.Store(root / "config/modes.json")
    store.new_key("claude")
    asked = []
    guard = gateway.Guard(store, lambda *a: asked.append(a) and False)

    async def result(mode, tool, args):
        store.ais["claude"]["mode"] = mode
        guard.answers.clear()
        asked.clear()
        refused = await guard.check("claude", "Claude", tool, args)
        return "asked" if asked else "refused" if refused else "ran"

    ps = lambda command: ("PowerShell", {"command": command})
    calls = {
        "screen": ("Screenshot", {}), "read": ("FileSystem", {"mode": "read"}), "write": ("FileSystem", {"mode": "write", "path": "C:\\Users\\x\\note.txt"}), "delete": ("FileSystem", {"mode": "delete"}),
        "click": ("Click", {}), "safe": ps("Get-ChildItem C:\\ | Select-Object -First 3"), "risky": ps("Remove-Item C:\\x"), "new": ("NewTool", {}),
    }
    expect = {
        "manual": "ran asked asked asked asked asked asked asked",
        "plan": "ran ran refused refused refused refused refused refused",
        "accept": "ran ran ran asked asked asked asked asked",
        "auto": "ran ran ran asked ran ran asked asked",
        "bypass": "ran ran ran ran ran ran ran ran",
        "off": "refused refused refused refused refused refused refused refused",
    }
    for mode, wanted in expect.items():
        got = " ".join([await result(mode, tool, args) for tool, args in calls.values()])
        ok(f"{mode}: {got}", got == wanted)
    # Auto runs commands by itself and asks only for the risky groups in gateway.RISKY.
    free = ['Write-Output "a b" | % { "got [$_]" }', "Get-Date", "$x = 5; $x * 2", 'Get-ChildItem $env:USERPROFILE\\Documents -Filter *.txt | % { $_.Name }',
            "git status; git log -3", "npm run build", '"hi" > C:\\Users\\x\\note.txt', "[math]::Round(2.5)", "Start-Process notepad", "& calc", "nvidia-smi",
            "Get-Process | Sort-Object CPU -Descending | Select-Object -First 5"]
    groups = {
        "deletes files": ["Remove-Item C:\\x", "Get-ChildItem | % { rm $_ }", "cmd /c del x", "Clear-RecycleBin", "git reset --hard", "git branch -D x"],
        "installs or removes software": ["winget install x", "pip install requests", "npm install -g x", "msiexec /i a.msi"],
        "shuts down, restarts or stops programs": ["Stop-Computer", "Restart-Computer", "shutdown /r /t 0", "taskkill /im x.exe", "Stop-Process -Name x"],
        "changes system or security settings": ["Set-ExecutionPolicy Bypass", "Set-MpPreference -DisableRealtimeMonitoring $true", "netsh advfirewall set allprofiles state off", "Start-Process x -Verb RunAs"],
        "changes the registry": ["New-ItemProperty HKCU:\\Software\\x -Name y", "Set-Item Registry::HKEY_CURRENT_USER\\x"],
        "changes Windows or program files": ["Set-Content $env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\a.cmd x", 'Copy-Item a.dll "C:\\Windows\\System32\\"'],
        "downloads or runs something from the internet": ["iwr https://x.com/a.exe -OutFile a.exe", "& C:\\Users\\x\\Downloads\\setup.exe", "certutil -urlcache -f x a"],
        "uses the clipboard": ["Get-Clipboard", "Set-Clipboard x"],
        "reads saved passwords or keys": ["Get-Credential", "cmdkey /list", "cat $env:USERPROFILE\\.ssh\\id_rsa", "lsass.exe"],
        "can hide what it really runs": ["powershell -EncodedCommand SQBFAFgAIAAoAGkAdwByACkA", "Get-Item x | iex", "Start-Process powershell -WindowStyle Hidden", "[scriptblock]::Create('x')"],
        "is written in a way that can't be checked": ["& ('Re'+'move') x", "R`emove-Item x", "$a='x'; & $a", "[IO.File]::Delete('x')", "(Get-Item x).Delete()", "cat \\\\evil\\x"],
    }
    ok("auto runs ordinary commands by itself, $ and {} included", all(gateway.harmless(t) for t in free), [t for t in free if not gateway.harmless(t)])
    for why, cmds in groups.items():
        ok(f"auto asks: {why}", all(gateway.risk(t) for t in cmds), [t for t in cmds if not gateway.risk(t)])
    ok("auto asks about empty and unreadable commands", not gateway.harmless("") and not gateway.harmless(None))
    spot = pathlib.Path(tempfile.mkdtemp(prefix="writes-"))  # the test root's own name contains "pcbridge", which asks for another reason
    old = spot / "old-note.txt"
    old.write_text("keep me")
    replace = [f'"hi" > {old}', f'Set-Content -Path "{old}" x', f"Out-File {old}", f"Copy-Item {spot}\\a.txt {old}", f"Move-Item -Path a -Destination {old}"]
    ok("auto asks before replacing a file that already exists", all(gateway.risk(t) == "replaces a file that already exists" for t in replace), [t for t in replace if not gateway.risk(t)])
    new = [f'"hi" > {spot}\\brand-new.txt', f'"hi" >> {old}', "Get-Process 2>$null", "dir > $null", "git status 2>&1"]
    ok("auto still writes new files and appends by itself", all(gateway.harmless(t) for t in new), [t for t in new if not gateway.harmless(t)])
    ok("auto asks about the bridge's own files", not gateway.harmless(f"Set-Content {root}\\config\\connected.json x", (root,)))
    (root / "config/old.json").write_text('{"a": {"mode": "ask"}, "b": {"mode": "full"}}')
    got = [await result("auto", tool, args) for tool, args in [("Shortcut", {"shortcut": "win+r"}), ("App", {"name": "Windows Terminal"}), ("App", {"name": "cmd"}), ("Shortcut", {"shortcut": "ctrl+s"}), ("App", {"name": "Spotify"})]]
    ok("auto asks for Win+R and terminals", got == ["asked"] * 3 + ["ran"] * 2)
    own = [str(root / "gateway.py"), str(root / "config/../config/connected.json"), str(root).upper() + "\\x", str(root.parent), str(gateway.STARTUP), "config.json", "\\\\localhost\\c$\\x", None]
    got = [await result(m, "FileSystem", {"mode": "write", "path": path}) for m in ("accept", "auto") for path in own]
    got.append(await result("auto", "FileSystem", {"mode": "copy", "path": "C:\\x.txt", "destination": own[0]}))
    got.append(await result("auto", "App", {"name": "C:\\x.bat"}))
    ok("no AI may change the bridge or start-up files unasked", set(got) <= {"asked", "refused"})

    bridge = gateway.Bridge(root, "", "", "https://127.0.0.1:1/mcp")
    bridge.store.ais["claude"] = {"mode": "auto", "seen": None}

    async def body():
        return {"id": "claude", "action": "mode", "mode": "bypass"}

    request = types.SimpleNamespace(headers={"x-bridge-token": bridge.page_token}, method="POST", json=body)
    for yes, mode in ((False, "auto"), (True, "bypass")):
        gateway.confirm_bypass = lambda name: yes
        await bridge.api(request)
        ok(f"box answered {yes}: mode is {mode}", bridge.guard.mode("claude") == mode)
    bridge.store.path.unlink(missing_ok=True)
    ok("old modes are carried over", [x["mode"] for x in gateway.Store(root / "config/old.json").ais.values()] == ["manual", "bypass"])

    # While a question is on screen, another AI's click has to wait, or it could press Yes.
    order = []
    guard.ask = lambda *a: time.sleep(0.4) or order.append("answered") or False
    store.ais["b"] = {"mode": "bypass"}
    store.ais["claude"]["mode"] = "manual"
    guard.answers.clear()

    async def click():
        await asyncio.sleep(0.1)
        await guard.check("b", "B", "Click", {})
        order.append("clicked")

    await asyncio.gather(guard.check("claude", "Claude", "Click", {}), click())
    ok("no AI can click Yes on another's question", order == ["answered", "clicked"])


def damage():
    """Files cut short by a power cut must not stop the bridge, and must not let anyone in."""
    path = root / "config/cut.json"
    path.write_text('{"claude": {"mode": "fu', "utf-8")
    store = gateway.Store(path)
    ok("a damaged key file lets nobody in", store.ais == {} and store.find("anything") is None and path.with_suffix(".damaged").exists())
    settings = gateway.Settings(root / "config/set.json")
    ok("settings refuse full control as a start", not settings.set("new_mode", "bypass") and settings.set("new_mode", "plan"))
    (root / "config/set.json").write_text('{"new_mode": "bypass", "yes_seconds": 99999}')
    ok("an edited settings file can't loosen it", gateway.Settings(root / "config/set.json").values == {"new_mode": "auto", "yes_seconds": 600, "browser": ""})
    log = gateway.Log(root / "cut.log")
    log.add("Claude", "PowerShell", {"command": "whoami"}, None)
    with log.path.open("a") as f:
        f.write('{"time": "2026')
    ok("a cut log line is skipped", len(log.tail()) == 1)
    names = gateway.installed_browsers()
    ok(f"finds the browsers here: {sorted(names)}, default {gateway.default_browser()}", names and gateway.default_browser())
    ok("a made-up browser is refused", not settings.set("browser", "calc.exe") and settings.set("browser", "Brave"))
    opened = []
    bridge = gateway.Bridge(root, "", "", "https://127.0.0.1:1/mcp")
    real, gateway.os.startfile = gateway.os.startfile, opened.append
    bridge.settings.values["browser"] = ""
    bridge.open_site("https://chatgpt.com/")
    gateway.os.startfile = real
    ok("an AI opens in the browser Windows uses", opened == ["https://chatgpt.com/"])
    ok("an unknown connection is not the same user", not gateway.same_user(1, 2))


def own_usage():
    """Counts, from made-up logs."""
    home, now = root / "home", time.time()
    iso = lambda ago: time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(now - ago))
    for path, rows in {
        ".claude/projects/a/x.jsonl": [
            {"timestamp": iso(60), "message": {"id": "1", "model": "m", "content": "SECRET", "usage": {"input_tokens": 10, "cache_creation_input_tokens": 5, "cache_read_input_tokens": 1000, "output_tokens": 1}}},
            {"timestamp": iso(50), "message": {"id": "1", "model": "m", "usage": {"input_tokens": 10, "cache_creation_input_tokens": 5, "cache_read_input_tokens": 1000, "output_tokens": 85}}},
            {"timestamp": iso(30 * 3600), "message": {"id": "2", "model": "m", "usage": {"input_tokens": 400, "output_tokens": 500}}},
            {"message": {"usage": "damaged"}},
        ],
        ".codex/sessions/2026/r.jsonl": [{"timestamp": iso(60), "payload": {"type": "token_count", "info": {"last_token_usage": {"input_tokens": 300, "cached_input_tokens": 100, "output_tokens": 50}}, "rate_limits": {"primary": {"used_percent": 37.0, "window_minutes": 300}}}}],
    }.items():
        (home / path).parent.mkdir(parents=True, exist_ok=True)
        (home / path).write_text("\n".join(map(json.dumps, rows)) + '\n{"usage" cut', "utf-8")
    log = gateway.Log(root / "use.log")
    log.add("ChatGPT", "Screenshot", {}, None)
    log.add("ChatGPT", "PowerShell", {"command": "SECRET"}, "no")
    log.add("Claude", "Click", {}, None)
    text = gateway.usage.report(home, log.path)
    ok("a reply logged twice counts once", "last 5 hours: 100 tokens (15 read, 85 written), plus 1,000 from cache, in 1 replies" in text)
    ok("the week adds up", "last 7 days: 1,000 tokens" in text)
    ok("Codex shows its own meter", "last 5 hours: 250 tokens" in text and "5-hour limit: 37% used" in text)
    ok("no prompts or commands in it", "SECRET" not in text)
    mine = gateway.usage.report(home, log.path, {"ChatGPT": (4000, 2)}, "ChatGPT")
    ok("an AI on the bridge sees only itself", "2 actions, 1 refused, 1 looks" in mine and "about 1,000 tokens" in mine and "Claude" not in mine)
    ok("only the usage address counts", gateway.asks_usage("Scrape", {"url": "http://127.0.0.1:8001/usage"}) and not any(gateway.asks_usage(t, {"url": u}) for t, u in [("Scrape", "http://127.0.0.1:8001/api"), ("Scrape", "http://evil.example/usage"), ("Scrape", "http://127.0.0.1:8001/usage/../api"), ("App", "http://127.0.0.1:8001/usage")]))


asyncio.run(approvals())
own_usage()
asyncio.run(setup_steps())
asyncio.run(modes())
damage()
f = root/"config/dashboard-url.txt"
P = subprocess.Popen([sys.executable, str(root/"gateway.py")], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
t = time.time()
while not f.exists() and time.time() - t < 50: time.sleep(.3)
time.sleep(1); print("started in", round(time.time() - t, 1), "s")
base, tok = f.read_text().split("/#"); pub = "http://127.0.0.1:8210"
G = {"host": "my-pc.example.ts.net", "accept": "application/json, text/event-stream"}
c = h.Client(timeout=60)
def rpc(m, p, key, url=pub + "/mcp", **hd):
    return c.post(url, headers=G | ({"authorization": "Bearer " + key} if key else {}) | hd, json={"jsonrpc": "2.0", "id": 1, "method": m, "params": p})
def api(b=None, t=tok): 
    hd = {"x-bridge-token": t}; return c.post(base + "/api", headers=hd, json=b) if b else c.get(base + "/api", headers=hd)
init = {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}}
old = "old-key-old-key-old-key-old-key-1234"
try:
    ok("no key 401", rpc("initialize", init, "").status_code == 401)
    ok("wrong key 401", rpc("initialize", init, "x").status_code == 401)
    ok("other host refused", rpc("initialize", init, old, host="evil.example").status_code == 400)
    r = rpc("initialize", init, old); ok("old key still works", r.status_code == 200)
    ok("guardrails sent", "real computer" in r.json()["result"]["instructions"])
    ok("old key file gone, not stored", not (root/"config/token.txt").exists() and old not in (root/"config/connected.json").read_text())
    ok("public port has no dashboard", c.get(pub + "/", headers=G).status_code == 404 and c.get(pub + "/api", headers=G).status_code == 404)
    ok("api needs token", api(t="no").status_code == 403)
    ok("old AI is bypass", api().json()["ais"][0]["mode"] == "bypass")
    r = rpc("tools/call", {"name": "FileSystem", "arguments": {"mode": "list", "path": str(root)}}, old); ok("bypass runs a tool", "gateway.py" in r.text)
    api({"id": "claude", "action": "mode", "mode": "plan"})
    r = rpc("tools/call", {"name": "FileSystem", "arguments": {"mode": "write", "path": str(root / "x.txt"), "content": "x"}}, old); ok("plan refuses writing", r.json()["result"]["isError"] and not (root / "x.txt").exists())
    r = rpc("tools/call", {"name": "Wait", "arguments": {"duration": 1}}, old); ok("plan allows Wait", "isError\":true" not in r.text and r.status_code == 200)
    r = rpc("tools/call", {"name": "Screenshot", "arguments": {"save_path": str(root/"x.png")}}, old); ok("plan refuses save_path", r.json()["result"]["isError"])
    r = c.post(pub + "/mcp", headers=G | {"authorization": "Bearer " + old}, json=[{"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {}}]); ok("batch refused", r.status_code == 400)
    api({"id": "claude", "action": "mode", "mode": "off"}); ok("off 403", rpc("tools/list", {}, old).status_code == 403)
    new = api({"id": "claude", "action": "key"}).json()["key"]; ok("new key replaces old", rpc("tools/list", {}, old).status_code == 401 and rpc("tools/list", {}, new).status_code == 403)
    a = api({"id": "grok", "action": "key"}).json()["address"]; path = a.split(".net")[1]
    ok("key in address works", rpc("tools/list", {}, "", pub + path).status_code == 200); ok("claude key in address refused", rpc("tools/list", {}, "", pub + f"/k/{new}/mcp").status_code == 401)
    r = c.get(base + "/usage"); ok("usage page answers this account", r.status_code == 200 and "AI usage on this PC" in r.text)
    ok("usage is not on the public port", c.get(pub + "/usage", headers=G).status_code == 404)
    api({"id": "claude", "action": "mode", "mode": "manual"})
    r = rpc("tools/call", {"name": "Scrape", "arguments": {"url": "http://127.0.0.1:8001/usage"}}, new); ok("Claude reads its own usage without a question", "Your usage, Claude" in r.text)
    async def ws():
        U = base.replace("http", "ws") + "/extension"
        for o in ("https://chatgpt.com", None, "chrome-extension://" + "a" * 32):
            try:
                async with websockets.connect(U, origin=o): ok(f"origin {o} refused", False)
            except Exception as e: ok(f"origin {o} refused", "403" in str(e))
        async with websockets.connect(U, origin=ORIGIN, max_size=None) as w:
            m = json.loads(await w.recv()); ok(f"extension connects, {len(m['tools'])} tools", m["type"] == "connected" and m["rules"])
            async def call(name, args, site="chatgpt.com"):
                await w.send(json.dumps({"type": "call_tool", "id": 7, "site": site, "name": name, "arguments": args})); return json.loads(await w.recv())
            ok("screenshot has image", len((await call("Screenshot", {}))["images"]) == 1)
            ok("unknown site refused", not (await call("Wait", {"duration": 1}, "evil.example"))["ok"])
            api({"id": "web-chatgpt", "action": "mode", "mode": "plan"}); ok("extension obeys mode", not (await call("PowerShell", {"command": "whoami"}))["ok"])
            await w.send('{"type":"ping","id":1}'); pong = json.loads(await w.recv()); ok("ping tells each site its mode", pong["type"] == "pong" and pong["modes"]["chatgpt.com"] == "plan" and pong["modes"]["grok.com"] == "auto")
            for mode, allowed in (("accept", True), ("bypass", False), ("nonsense", False)):
                await w.send(json.dumps({"type": "set_mode", "id": 9, "site": "chatgpt.com", "mode": mode})); done = json.loads(await w.recv()); after = json.loads(await w.recv())["modes"]["chatgpt.com"]
                ok(f"chat bar sets {mode}: {allowed}", done["ok"] == allowed and after == "accept")
    asyncio.run(ws())
    api({"action": "all-off"}); ok("all off", all(x["mode"] == "off" for x in api().json()["ais"]))
    ok("an AI that isn't listed opens nothing", api({"action": "chats"}).status_code == 400)
    s = api().json(); ok("log written", any(not l["ran"] for l in s["log"]) and len(s["log"]) >= 5)
    api({"action": "stop"}); time.sleep(12); ok("Stop works without the tray program", P.poll() is not None and not (root / "config/stop").exists())
finally:
    subprocess.run(["taskkill", "/pid", str(P.pid), "/t", "/f"], capture_output=True)
    time.sleep(1)
    shutil.rmtree(root, ignore_errors=True)

sys.exit(f"{len(failed)} failed: {failed}" if failed else 0)
