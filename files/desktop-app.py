"""Adds this PC's tools to the Claude desktop app, or takes them out again. install.bat runs it."""
import json
import os
import re
import shutil
import sys
import time
from pathlib import Path

import psutil

NAME = "claude-pc-bridge"
FILE = "claude_desktop_config.json"


def settings():
    """The settings file of the Claude app that ran last. Where it is depends on the app's version and how it was installed."""
    local, roaming = Path(os.environ["LOCALAPPDATA"]), Path(os.environ["APPDATA"])
    folders = [*local.glob("Claude-Data/claude_*"), *local.glob("Packages/Claude_*/LocalCache/Roaming/Claude"), roaming / "Claude"]
    # The app writes these when it runs. A folder with neither is a leftover.
    used = [(p.stat().st_mtime, f) for f in folders for p in (f / FILE, f / "config.json") if p.is_file()]
    return max(used)[1] / FILE if used else None


def app_open():
    """Is the desktop app running? Claude Code has a claude.exe too, so its folder decides, not its name."""
    paths = (p.info["exe"] or "" for p in psutil.process_iter(["exe"]))
    return any(re.search(r"\\(WindowsApps\\Claude_|AnthropicClaude\\).*\\claude\.exe$", p, re.I) for p in paths)


def take_out(servers):
    servers.pop(NAME, None)


def change(edit):
    file = settings()
    if not file:
        if edit is take_out:
            return
        sys.exit("The Claude desktop app isn't set up on this PC yet. Get it from https://claude.ai/download,\nopen it, sign in, then run install.bat again.")
    if edit is take_out and (not file.exists() or NAME not in file.read_text(encoding="utf-8-sig")):
        return
    # The app keeps its own settings in the same file, so a change made while it runs can be lost.
    while app_open():
        input("\nQuit the Claude app first: right-click its icon by the clock and choose Quit.\nClosing its window isn't enough. Then press Enter here. ")
    try:
        data = json.loads(file.read_text(encoding="utf-8-sig") or "{}") if file.exists() else {}
        servers = data.setdefault("mcpServers", {}) if isinstance(data, dict) else None
        if not isinstance(servers, dict):
            raise ValueError
    except ValueError:
        sys.exit(f"Claude's settings file can't be read, so nothing was changed:\n{file}")
    before = dict(servers)
    edit(servers)
    if servers == before:
        print("Nothing to change: it's already that way.")
        return
    if not servers:
        del data["mcpServers"]
    if file.exists():
        # Beside the original, not in Documents: it can hold keys for other tools, and Documents may be in OneDrive.
        backup = file.with_name(f"{file.stem}.backup-{time.strftime('%Y%m%d-%H%M%S')}.json")
        shutil.copy2(file, backup)
        print(f"Your settings before this change: {backup}")
    new = file.with_suffix(".new")
    new.write_text(json.dumps(data, indent=2), encoding="utf-8")
    os.replace(new, file)
    print(f"Changed: {file}")


if __name__ == "__main__":
    if sys.argv[1] == "add":
        args = ["-m", "windows_mcp", "serve", "--exclude-tools", sys.argv[2]]
        change(lambda servers: servers.update({NAME: {"command": sys.executable, "args": args, "env": {"ANONYMIZED_TELEMETRY": "false"}}}))
    else:
        change(take_out)
