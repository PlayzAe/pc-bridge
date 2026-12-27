---
name: usage-check
description: Look up your own token usage on this PC, by yourself. Use before starting a long job, about once an hour during one, when a limit warning appears, and when the user asks about usage or limits.
---

# Know your own usage

This is your job, not the user's. Never ask them how much you have used.

## Look

PC Bridge keeps a page on this PC with the usage of every AI on it. Read it with whatever you have: a browser tool, a fetch tool, or the shell.

```
curl -s http://127.0.0.1:8001/usage
```

No answer? The port can be 8011, 8021, 8031 or 8041. If none answers, the bridge is not running. Then:

- `python "%USERPROFILE%\Documents\PCBridge\usage.py"` prints the same page.
- [ccusage](https://github.com/ccusage/ccusage) (MIT, by ryoppippi) covers more tools, such as Gemini CLI, Qwen Code, Kimi and OpenCode: `npx ccusage@latest daily --last 1`. It needs Node.js and downloads on first use, so ask before the first run.

Connected through PC Bridge, on a website or a phone? Call its `Scrape` tool with `http://127.0.0.1:8001/usage`. You get only your own numbers.

## Find yourself

- **Claude Code** and **Codex**: tokens in the last 5 hours, 24 hours and 7 days. Codex also logs its plan's own meter, in percent.
- **Websites and phone apps**: actions, looks at the screen, and roughly how much text was sent into the chat. The chat itself is not on this PC.

## Act on it

- Compare the last 5 hours with your 7-day total. Far above your usual pace: tell the user in one line, and offer a smaller first step.
- Codex over 80%, or your tool shows a limit warning: finish the step you are on, save the work, and say what is left to do.
- Otherwise carry on and don't mention it.

## Be honest

It is what was used, not what is left. Never state a percentage left unless the page or your own tool shows one. In Claude Code, only the user can open `/usage`, the plan's own meter.

## Use less

- `Snapshot` returns text, `Screenshot` returns an image. Use the one that answers in a single call, and pass `region` or `display`.
- Read files with an offset and a limit. Filter in PowerShell (`Select-Object -First 20`) before the output comes back.
