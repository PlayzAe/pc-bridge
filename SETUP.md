# Claude PC bridge: full setup guide

Use this after a laptop reset, or to set the bridge up on a new Windows PC. Pick A, B or C first, then follow that way's parts in order. Each step says what to press, what it creates, and what to do if something goes wrong. The troubleshooting part at the end covers every problem we know of.

**No secrets are in this folder.** The access key is made fresh by install.bat on each PC and kept only on that PC. The web address isn't here either: you get your own in Part 2.

## Which one do I need?

install.bat asks this first.

| Press | You use Claude in | Claude account | What it needs | Follow |
|---|---|---|---|---|
| **A** | Claude Duet, the phone app or claude.ai in a browser | Any. On a free one it takes your only custom connector | A free Tailscale account, a public address and a key | Parts 1 to 5 |
| **B** | The Claude desktop app, on this same PC | Free or paid | Only the desktop app. No Tailscale, address, firewall rule or key | "Way B" below |
| **C** | Both | As above | As above | Parts 1 to 5, then "Way B" from step 4 |

Not sure? If you only sit at this PC and chat with Claude in its desktop app, press B. Tools added with B don't show up on your phone, on claude.ai or in Claude Duet.

**Whichever you pick, Claude can run commands on this PC and change, move or delete your files.** It can do what your Windows account can. Only connect it to your own Claude account.

## Way B. The Claude desktop app on this PC (5 to 10 minutes)

The app starts Windows-MCP by itself and talks to it inside the PC, so nothing is open to the internet. You still chat with Claude yourself, in the app.

1. Install the Claude desktop app from https://claude.ai/download, open it once and sign in.
2. Double-click install.bat (not as administrator) and press **B**. If a blue "Windows protected your PC" box appears, click **More info**, then **Run anyway**. It works through 5 steps: it gets uv, Python and Windows-MCP, then adds one entry called `claude-pc-bridge` to the app's settings file. Your other settings stay as they are, and a copy of the old file is kept beside it with `backup` and the date in its name.
3. If it says **Quit the Claude app first**: right-click the Claude icon by the clock (click ^ if it's hidden) and choose **Quit**. Closing the window isn't enough. Then press Enter in the black window.
4. Open the Claude app. The first start can take about 20 seconds before the tools are there.
5. **First test:** start a new chat and type `Make a folder called Claude test on my Desktop`. Claude asks before it uses a tool: read what it wants to do, then allow it. The folder should appear on your Desktop.

**To undo it:** double-click `Documents\ClaudePC\remove-from-claude-app.bat`, then open the app again. It takes out only that one entry. If you don't use way A either, you can delete the `Documents\ClaudePC` folder after that.

**What's been checked (Dec 22, 2026):** the installer, the undo and the folder test were run on a separate copy, with a stand-in for the app. Claude's help page says desktop extensions, the app's other way to add local tools, are open to all its users. It doesn't name the free plan. Nobody has tried way B on a real free account yet.

## What the bridge is

The bridge lets Claude see and control this PC: take screenshots, click, type, open apps and run PowerShell. Way B uses only the first of these three parts:

| Part | What it does |
|---|---|
| Windows-MCP | A small Python program that does the screenshots, clicks and commands when Claude asks |
| Tailscale Funnel | Gives the PC one public HTTPS address that Claude's servers can reach, with no router setup |
| The custom connector on claude.ai | Tells Claude that address, and the access key to send with every call |

Nothing here runs an AI model on your PC. The bridge is light: a few dozen MB of memory.

## What's in this folder

| File | What it is |
|---|---|
| install.bat | The installer (Part 2) |
| bridge-tray.ps1 | Runs the bridge hidden, with a shield icon in the tray: Copy address, Open folder, Restart, Stop. It restarts the bridge by itself within 15 seconds if it crashes |
| bridge-tray.vbs | Starts bridge-tray.ps1 with no window. Task Scheduler runs it at login (Part 4) |
| stop.bat | Closes the public address and stops the bridge |

## Part 1. Before you start (5 minutes)

Parts 1 to 5 are for A and C.

1. **Windows 10 (version 1803 or later) or Windows 11, 64-bit.** To check: press Win+R, type `winver`, press Enter.
2. **Sign in to Windows as yourself,** the account you'll use every day. The bridge runs as that account.
3. **Internet** that stays on. The bridge only works while the PC is awake and online.
4. **A Tailscale account.** It's free for personal use. Make one at https://login.tailscale.com with Google, Microsoft or GitHub.
5. **A Claude account** (claude.ai). See "Free Claude accounts" below if it's a free one.
6. You don't need to install Python or Node yourself. The installer gets its own Python (3.14) through uv and keeps it inside `Documents\ClaudePC`, so it never clashes with another Python on the PC.

## Part 2. Run the installer (10 to 15 minutes)

1. Copy install.bat somewhere easy, like the Desktop.
2. **Double-click it.** Don't right-click and "Run as administrator": it must run as you. It asks for admin itself when it needs it.
3. **If a blue "Windows protected your PC" box appears** (SmartScreen): click **More info**, then **Run anyway**. It shows because the file isn't signed by a company. If your antivirus blocks it, see Troubleshooting.
4. A black window opens. Press **A** or **C**. It works through 9 steps, or 10 with C. What each one does:

| Step | What you see | What it creates |
|---|---|---|
| 0/9 Checking Windows | Checks for 64-bit Windows, curl, tar and PowerShell | Nothing |
| 1/9 Making folders | | `Documents\ClaudePC` with config, downloads, tools |
| 2/9 Getting uv | Downloads uv 0.14.0 and checks its checksum | `Documents\ClaudePC\uv` |
| 3/9 Getting Python 3.14 | About 30 MB | `Documents\ClaudePC\python` |
| 4/9 Installing Windows-MCP | Installs version 0.9.1 from PyPI | `Documents\ClaudePC\tools\windows-mcp` |
| 5/9 Making the access key | 64 random characters | `Documents\ClaudePC\config\token.txt`, readable only by your Windows account |
| 6/9 Firewall rule | **Windows asks for permission: click Yes** | A rule that blocks other computers on your Wi-Fi from reaching port 8000 |
| 7/9 Tailscale | Installs Tailscale with winget, or opens its download page. **Install it, then press a key in the black window** | Tailscale in Program Files |
| 7/9 Sign in | A sign-in link appears, or use the Tailscale icon by the clock and choose Log in. **Sign in, then press a key** | This PC joins your tailnet |
| 8/9 Funnel | The first time, Tailscale prints a link to approve HTTPS and Funnel. **Open it, click Approve**, and it carries on | Your public address |
| 9/9 Writing files | | start.bat, stop.bat, copy-token.bat, CONNECT-CLAUDE.txt |
| 10/10 The desktop app (C only) | It may ask you to quit the Claude app first | One entry in the app's settings, and remove-from-claude-app.bat |

5. **At the end it asks: "Start the bridge every time you sign in to Windows?"** Press **Y** for yes. That means Claude can reach this PC whenever you're signed in. Press N if you'd rather start it by hand each time with start.bat.
6. Notepad opens CONNECT-CLAUDE.txt with your address. It looks like `https://your-pc-name.your-tailnet.ts.net/mcp`. Keep that window open for Part 5.

You can run install.bat again at any time. It skips the steps that are already done.

## Part 3. Check the address works (2 minutes)

1. Double-click `Documents\ClaudePC\start.bat`. A window titled "Claude PC bridge" opens and stays open. That window is the bridge: closing it cuts Claude off.
2. Open your address from CONNECT-CLAUDE.txt in Brave. You should see an error page like "Not Found" or "Unauthorized". That's correct: it means the address reaches the bridge, and the bridge wants the key. If the page doesn't load at all, see "The address doesn't load" in Troubleshooting.
3. Close the start.bat window when you're done, if you set up the tray in Part 4.

## Part 4. Start it hidden at login, with a tray icon (5 minutes)

This replaces the black start.bat window with a quiet icon by the clock.

1. Copy bridge-tray.ps1 and bridge-tray.vbs from this folder into `Documents\ClaudePC`.
2. Open bridge-tray.ps1 in Notepad. Find `YOUR-PC-NAME.YOUR-TAILNET.ts.net` and change it to your address from Part 2, without `https://` and without `/mcp`. Save.
3. If your Windows user folder isn't `C:\Users\YourName`, open bridge-tray.vbs in Notepad and change that path to yours. To see yours: press Win+R, type `%USERPROFILE%`, press Enter, and look at the address bar.
4. Press Start, type PowerShell, right-click **Windows PowerShell**, choose **Run as administrator**, click Yes. Paste this and press Enter:

   ```
   schtasks /Create /TN "Claude PC bridge" /TR "wscript.exe \"%USERPROFILE%\Documents\ClaudePC\bridge-tray.vbs\"" /SC ONLOGON /RL HIGHEST /F
   ```

   It should say "SUCCESS". Then open Task Scheduler, find "Claude PC bridge", and on its General tab check that "Run with highest privileges" is ticked.
5. If install.bat also made a Startup entry (you pressed Y in Part 2), turn it off so the bridge doesn't start twice: press Win+R, type `shell:startup`, and delete the Claude PC bridge shortcut there.
6. Sign out of Windows and back in. A **shield icon** appears by the battery (click the ^ arrow if it's hidden). Click it: it should say "Claude PC bridge: running".

## Part 5. Connect Claude (3 minutes)

1. On claude.ai, open **Settings**, then **Connectors**, then **Add custom connector**.
2. **Name:** My PC (any name).
3. **URL:** your address ending in `/mcp`, with no slash after it.
4. **Sign-in:** choose API key, sent as Authorization: Bearer. Then double-click `Documents\ClaudePC\copy-token.bat` and paste the key into that box. Afterwards copy something else, so the key doesn't stay on your clipboard.
5. Save. The connector shows as connected.
6. **Test it:** start a new chat (or a new task in Claude Duet) and ask "Take a screenshot of my PC." A chat that was already open before you added the connector won't see it, so always test in a new one.
7. Claude asks permission for each tool the first time. Choose **Always allow** for the bridge's tools if you don't want a prompt on every call.

## Free Claude accounts

- Free accounts can add custom connectors, but only one. Claude's help page says: "Free users are limited to one custom connector" (checked Dec 21, 2026). So on a free account this bridge uses up that one slot. If another custom connector is already there, remove it first or this one can't be added.
- Way B doesn't use a custom connector at all: the tools run inside the PC. Claude's help pages give the one-connector limit only for connectors added by web address.
- On a free plan Claude works turn by turn: it does what you ask in a chat, then stops. It doesn't keep working on its own the way Claude Duet's tasks do.

## Keeping it safe

- With way B nothing is public and there's no key. The risk is what Claude does on the PC, so read each request before you allow it, and don't choose "always allow" for PowerShell.
- The Funnel address is public: anyone who knows it can reach the bridge. **The access key is what stops them.** I checked on Dec 21, 2026: the bridge answers 401 (refused) to any call without the key. Keep it that way, and never paste the key into a file, a chat with someone else, a screenshot or GitHub.
- To make a new key, for example if you think it leaked: delete `Documents\ClaudePC\config\token.txt`, run install.bat again, then paste the new key into the claude.ai connector.
- The firewall rule blocks port 8000 from your local network, so only the Funnel address reaches the bridge.
- The bridge leaves out the Registry tool. To make it safer still, open install.bat in Notepad, find the line with `Registry` near the top and change it to `Registry,PowerShell`, then run install.bat again and pick the same letter. Claude then has no command tool, but it can still open apps, click, type and change files.
- To cut Claude off at once: with A, click the tray icon, then **Stop bridge**, or run stop.bat. With B, quit the Claude app from its icon by the clock.
- With "Run with highest privileges" the bridge has administrator rights, so Claude can do anything an administrator can. Only connect it to your own Claude account.

## Troubleshooting

### Installing

| What you see | What it means | What to do |
|---|---|---|
| "Windows protected your PC" | SmartScreen doesn't know the file | More info, then Run anyway |
| Antivirus deletes or blocks install.bat | It looks like a script that downloads programs, which it is | Check the file came from this folder, allow it in your antivirus, or add `Documents\ClaudePC` as an exception. Then run it again |
| `ERROR: this script is for 64-bit Intel or AMD Windows` | It's 32-bit or ARM Windows | The bridge needs 64-bit Intel or AMD Windows |
| `ERROR: curl, tar or PowerShell is missing` | Windows is older than 10 version 1803 | Update Windows, then run it again |
| `ERROR: could not make ...ClaudePC` | Documents is missing, synced by OneDrive and offline, or full | Make sure OneDrive is running or move Documents back to the PC, free some space, run again |
| `ERROR: could not download uv` | No internet, a proxy, or GitHub blocked | Check the internet, try another network or turn the VPN off, run again |
| `ERROR: the uv download does not match its published checksum` | The download was damaged or changed on the way | Run it again. If it keeps failing, your network may be changing downloads: try another network |
| `ERROR: uv could not install Python 3.14` | Download cut, or antivirus blocked python.exe | Run it again; allow `Documents\ClaudePC\python` in your antivirus |
| `ERROR: Windows-MCP 0.9.1 did not install` | PyPI not reachable, or a package failed to build | Read the lines above the error; check the internet; run again |
| "source code cannot contain null bytes" | An old shortcut problem the installer now avoids | Run the newest install.bat again |
| `ERROR: could not write the access key` | No permission on the config folder | Run install.bat as yourself, not as administrator |
| The firewall step fails | You clicked No on the permission box | Run install.bat again and click Yes |
| winget isn't found | Older Windows without App Installer | Install Tailscale from https://tailscale.com/download/windows, then press a key in the installer |

### The Claude desktop app (way B)

| What you see | What it means | What to do |
|---|---|---|
| "The Claude desktop app isn't set up on this PC yet" | The app isn't installed, or was never opened | Install it, open it, sign in, run install.bat again and press B |
| "Quit the Claude app first" keeps coming back | It's still running by the clock | Right-click its icon there and choose Quit. If there's no icon, end "Claude" in Task Manager |
| "Claude's settings file can't be read, so nothing was changed" | That file is damaged, or was edited by hand | Fix the file at the path it shows, or rename it so the app makes a new one. Renaming resets the app's settings |
| Claude says it can't use your PC | The app was open during the change, or this is an old chat | Quit the app from the clock, open it, wait 20 seconds, start a new chat |
| Still no tools | The app couldn't start it | In the app, open Settings, then Developer, and look at `claude-pc-bridge`. The reason is in `mcp-server-claude-pc-bridge.log`, in `%LOCALAPPDATA%\Claude\logs` |
| It stopped working after `Documents\ClaudePC` was moved or deleted | The app starts it from that folder | Run install.bat again and press B, or undo it with remove-from-claude-app.bat |
| It works in the app but not on your phone | Way B only works in the desktop app on this PC | Run install.bat again and press A |
| A work or school account has no local tools | The account's owner can turn them off | Ask them, or use your own account |

### Tailscale and the address

| What you see | What it means | What to do |
|---|---|---|
| "Not signed in yet" keeps coming back | Tailscale isn't logged in | Click the Tailscale icon by the clock, Log in, then press a key |
| `ERROR: Tailscale Funnel did not start` | HTTPS or Funnel isn't allowed on your tailnet | Open https://login.tailscale.com/admin/dns, turn on MagicDNS and HTTPS Certificates. Then in Access controls, make sure Funnel is allowed for your PC (Tailscale shows a link to fix this the first time). Run install.bat again |
| The address doesn't load at all | The bridge or Funnel isn't running, the PC is asleep or offline, or it's a new address | Check the tray icon says running (or start.bat is open). Run `tailscale funnel status` in PowerShell: it should list your address. A brand-new address can take a few minutes to work |
| The address changed | You renamed the PC or changed tailnets | Update it in bridge-tray.ps1 and in the claude.ai connector |
| Tailscale says the tailnet is expired or the PC is logged out | Tailscale's key expiry | In the Tailscale admin page, open the PC and choose Disable key expiry |

### Starting and running

| What you see | What it means | What to do |
|---|---|---|
| No shield icon after login | Task Scheduler didn't start it | Open Task Scheduler, find "Claude PC bridge", right-click, Run. Check the paths in bridge-tray.vbs. Read `Documents\ClaudePC\bridge.log` |
| The task says "The operator or administrator has refused the request" | It was made without admin | Run the schtasks command again in an administrator PowerShell |
| "Address already in use" or port 8000 busy | Another program, or the bridge twice | Don't run start.bat while the tray one runs. Restart from the tray icon. To see what holds the port: `netstat -ano \| findstr :8000` |
| The bridge stops after a while | It crashed | The tray restarts it within 15 seconds. Read `bridge-server.log` to see why |
| Claude can't reach the PC at night | The PC slept | Settings, System, Power: set "When plugged in, put my device to sleep after" to Never while you want Claude to work |
| Screenshots are black | The window was minimised, or the screen is locked | Don't lock the PC while Claude works on it. Windows doesn't draw minimised or locked screens |
| Clicks don't work in one app | That app runs as administrator and the bridge doesn't | Keep the task's "Run with highest privileges" ticked |

### Connecting Claude

| What you see | What it means | What to do |
|---|---|---|
| The connector says it couldn't connect | The bridge is off, the address is wrong, or it ends in `/mcp/` | Check the tray icon, use the exact address ending in `/mcp` with no slash |
| "Unauthorized" or 401 | The key is missing or wrong | Copy it again with copy-token.bat and paste it into the connector, with no space before or after |
| You lost the key | It's still on the PC | Run copy-token.bat. If token.txt is gone, run install.bat again for a new one, then update the connector |
| "Add custom connector" is missing | Your plan doesn't allow it right now | See "Free Claude accounts" |
| The tools don't show in a chat | That chat started before you added the connector | Start a new chat or task |
| Claude says the connector needs reconnecting | The claude.ai sign-in for it lapsed | Settings, Connectors, open it and reconnect, pasting the key again |
