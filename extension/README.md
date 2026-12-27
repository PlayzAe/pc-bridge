# PC Bridge browser extension

Lets AI websites that have no connector page use your Windows PC through PC Bridge: ChatGPT, DeepSeek, Gemini, Kimi, GLM (Z.ai), Qwen, Arena and Meta AI.

It is a changed version of [ZeroScript](https://github.com/sebattfg/ZeroScript-Free) 1.5.5 by sebattfg, which does the same for Roblox Studio. The hard part, working with each site's page, is their work. This folder is under the same licence, GPL-3.0-or-later (see LICENSE).

## What was changed (December 2026)

- Talks to PC Bridge at `ws://127.0.0.1:8001/extension` instead of ZeroScript's own bridge.
- New instructions for the AI, and a `###RUN###` block for PowerShell in place of the one for Luau.
- Removed adding other servers from the page, because that could start any program.
- Removed the Roblox Studio checks, tip links, ads and ZeroScript's name and icon.
- A fixed `key` in manifest.json, so the extension's ID is the same everywhere. The bridge accepts that ID only.

## How it works

1. You click **Start** above the message box. The extension sends the AI a message explaining how to write commands.
2. When a reply contains a command, the extension passes it to the bridge on this PC.
3. The bridge checks what that AI may do, asks you if needed, runs it, and the extension types the result back into the chat.

It asks for one permission, `storage`, and access to those AI sites and `127.0.0.1`.

## Tests

```
node test-parser.js
node test-chatgpt.js
```

## Look

Restyled in December 2026 to match the PC Bridge dashboard. The logos in `core/sites.js` come from LobeHub Icons (MIT) and Simple Icons (CC0), except Arena's and T3 Chat's own icons, and belong to their owners. The fonts in `fonts/`, Anybody and Hanken Grotesk, are under the SIL Open Font License 1.1. The licence texts are in `../dashboard/THIRD-PARTY.md`.
