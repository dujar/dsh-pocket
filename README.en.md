<p align="center">
  <img src="docs/banner.jpg" alt="DSH Pocket" width="100%">
</p>

<h1 align="center">DSH Pocket</h1>

<p align="center"><a href="README.en.md">English</a> | <a href="README.md">中文</a></p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-pocket"><img alt="npm" src="https://img.shields.io/npm/v/dsh-pocket?color=4d6bfe&label=npm"></a>
  <a href="https://www.npmjs.com/package/dsh-pocket"><img alt="downloads" src="https://img.shields.io/npm/dm/dsh-pocket?color=4d6bfe"></a>
  <a href="https://github.com/shaobeichen/dsh-pocket/actions"><img alt="CI" src="https://github.com/shaobeichen/dsh-pocket/actions/workflows/npm-publish.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-GPL--2.0-red.svg"></a>
  <a href="https://github.com/shaobeichen/dsh-pocket/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/shaobeichen/dsh-pocket"></a>
  <a href="https://awesome-dsh-plugin.com"><img alt="Awesome DSH Plugin" src="https://awesome-dsh-plugin.com/badge.svg"></a>
</p>

> Put **DeepSeek Harness in your pocket**: one package, one settings tab — scan a QR code and your phone shows exactly what's on your computer screen, live, from anywhere.

<p align="center">
  ⭐ A Star would make the author's day &nbsp;·&nbsp; <a href="https://github.com/shaobeichen/dsh-pocket">Here, take one</a>
</p>

## What is this

**You want to use DeepSeek Harness on your computer, even when you're not at the computer.**

- On your way home, the agent is running a task on your computer — pull out your phone and see where it is, what it produced.
- Out and about, you want the agent on your computer to look something up or write a snippet — no remote desktop, no SSH.
- The computer is at home or in the office, you're elsewhere, and you want to **drive your DeepSeek Harness from your phone** — send tasks, watch the output, tap approvals.

That's what DSH Pocket does: **install it, scan a QR code, and your phone shows and controls the DeepSeek Harness UI in real time — from anywhere.**

What it looks like — the phone shows the exact same UI as your computer, live:

<p align="center">
  <img src="docs/interface.jpg" alt="DSH UI on the phone" width="100%">
</p>

## ✨ Features

| Feature | Description |
|---|---|
| 📶 LAN QR access | Works out of the box: Settings → Pocket — scan the LAN QR on the same Wi-Fi (auto-detects the LAN IP; **under WSL it picks the Windows host's physical NIC IP**) |
| 🌐 Public QR (from anywhere) | Click "Enable anywhere" → cloudflared tunnel → scan the public QR over 4G / any network |
| 🔐 Access PIN | **Separate 8-digit PINs** for LAN and public (local browser exempt): the LAN PIN persists, has a Refresh button, and can be **switched off entirely** (scan-and-go on your own network); the public PIN is re-rolled on every tunnel start, killing old links instantly, and is **never affected by that switch** |
| 🔑 Custom PINs | Both the public and LAN PINs can be **set to your own fixed 8-digit number** in Settings — custom public PINs are never auto-rotated (issue #33) |
| 🌍 i18n | The whole UI **and the terminal logs** follow DSH's global language selection (Settings → Language, 中文 / English) — including the PIN page on the phone; with no explicit selection the UI follows the browser and logs follow the system locale |
| 🛡️ Verified downloads | cloudflared binaries are byte-checked against GitHub's official SHA-256; mirrors are just transports |
| ⚡ Real-time sync | Streaming output passes through WebSocket untouched — what the computer renders, the phone renders live; fully interactive both ways; built-in WS heartbeat keep-alive (defeats silent NAT/battery link drops with auto-reconnect) |
| 📱 Mobile-adaptive layout | Narrow screens get a drawer layout automatically (ported from dsh-web-mobile, MIT): sidebar drawer, full-width conversation, safe-area insets, touch optimizations |
| 🗜️ Transfer compression | Large JSON responses are gzip/brotli'd on the fly (17MB session history → ~1MB); brotli runs at quality 6 — the default q11 takes 40s on 17MB and times the phone out, q6 does it in ~130ms and comes out smaller |
| 🔁 Tunnel auto-restore | After a DSH restart the previously-running public tunnel comes back automatically |
| 🧩 Zero-dependency install | One npm package, one settings tab — no core/adapter split, no account, no server |
| 🤖 Telegram bot | Paste a BotFather token in the settings tab and dispatch work straight from chat — no QR, no web page. Default deny: unpaired chats can't even ask what's running |

## 🚀 Usage

**Where the entry is**: after installing and restarting `dsh web`, open **Settings** — the left sidebar shows **"Pocket"** (phone icon) at the top level (same level as General / Models):

<p align="center">
  <img src="docs/entry.jpg" alt="Phone access entry" width="70%">
</p>

**Prerequisite**: [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) installed. If your terminal says `dsh: command not found`, install it first:

```sh
npm install -g @deepseek-ai/dsh     # global install; verify: dsh --version
# No global install? Prefix every command with: npx @deepseek-ai/dsh
```

```sh
# 1. Install the plugin (everything in one package)
dsh plugin --profile web add dsh-pocket -w

# 2. Restart dsh web
npx @deepseek-ai/dsh web
```

### LAN (same Wi-Fi)

Settings → **Pocket** → scan the "📶 LAN" QR code → enter the **8-digit PIN** (hit **Refresh** to roll a new one, or **Customize** to set your own fixed 8 digits) → the phone opens the exact same DSH, in real time.

> The LAN PIN is **on by default** (security first). If you're the only one on the network and tired of typing it, flip "LAN access PIN" to **Off** in the LAN tab — after that, scanning connects straight through. **The public link always requires its PIN and is unaffected by this switch.**

### Public (from anywhere)

On the same page click "**Enable anywhere**" → **a security disclaimer pops up every time — check "I understand and agree" to proceed** (on a corporate/classified network, confirm compliance first) → wait for the tunnel (first run downloads cloudflared; macOS/Linux use the Tsinghua mirror, seconds) → scan the "🌐 Public" QR code → the phone opens the link and **enters the 8-digit PIN** (shown in the settings page's public section; **rotated on every tunnel start by default**, or **Customize** it to a fixed PIN that is never rotated) → works from outside (4G / office network).

> Upgrading: `dsh plugin --profile web update dsh-pocket --latest -w` (`--latest` is required across major versions — a `^0.x` range won't auto-jump to 1.x).

### Telegram bot (dispatch work from chat)

Settings → Pocket → the **"Telegram" tab**, three steps:

1. Find **@BotFather** in Telegram, send `/newbot`, pick a name
2. Copy the token it gives you (looks like `123456789:AA…`)
3. Paste it into the settings tab and click "**Link bot**" → click "**Start bot**"

Then send **`/start <pairing code>`** to your bot in Telegram (the code is shown in the settings tab; valid 15 min — refresh for a new one; codes die once used). After pairing, plain messages dispatch work to DSH and the final answer comes back when the turn finishes; follow-up context is kept within a topic, `/new` starts a fresh one, `/stop` interrupts.

| Command | Effect |
|---|---|
| `/start <code>` | Pair this chat (the only command that works unpaired) |
| Plain text | Dispatch work; final reply comes back (long replies are split) |
| `/new` | Next message starts a fresh topic (drops follow-up context) |
| `/stop` | Interrupt the running task |

Security model matches the QR access: **default deny** — an unpaired chat gets nothing but the pairing hint (it cannot even ask what's running); the token lives in `$DSH_HOME/dsh-pocket/bot.json` (mode 0600) and never leaves your machine. A paired chat can drive your computer like the phone UI (run tasks, edit files) — **pair only your own account**; unlink any time from the "Paired chats" list. The bot uses BotFather long-polling (no public callback or HTTPS certificate needed — works behind NAT), but **follow-up memory lasts for the process lifetime**: after `dsh web` restarts, each chat starts a fresh topic (honest degradation).

## ⚠️ Security (read first)

- **DSH can execute code on your computer.** Both **LAN and public** access require an **8-digit PIN** (the local browser is exempt; after login a session cookie is set, valid 12 hours).
- **Read and accept the security disclaimer before enabling public access** (the dialog shows on every enable; the server enforces it, so it can't be bypassed): public = exposing a code-executing DSH to the internet — use a strong PIN, turn it off when done, never on classified networks.
- Brute-force protection: **consecutive failures from one IP back off exponentially, then lock out for 15 minutes**.
- **DNS rebinding protection**: the proxy validates the `Host` header and only allows local addresses / `localhost` / `*.trycloudflare.com` (plus domains listed in `DSH_POCKET_ALLOWED_HOSTS`) — arbitrary web pages cannot obtain same-origin reads through the proxy.
- cloudflared downloads are **verified byte-for-byte against the official SHA-256** before execution; third-party mirrors act only as CDNs.
- The public URL is randomly assigned by cloudflared and **changes on every restart**; the PIN rotates on every tunnel start and all old sessions are invalidated at the same time (a **custom PIN set in Settings** is never auto-rotated).
- The LAN PIN can be switched off in settings (it is on by default). With it off, **any device on the same network** can scan and connect — don't do that on public Wi-Fi. The switch is stored in `$DSH_HOME/dsh-pocket/settings.json`, and flipping it invalidates logged-in sessions immediately.
- The session cookie is a **random id, not the PIN** (HttpOnly + SameSite=Strict; Secure on the tunnel leg) and is never forwarded to upstream DSH.
- The PIN lives in `$DSH_HOME/dsh-pocket/token` (mode 0600); custom-PIN flags live alongside in `settings.json`.
- **Telegram bot**: a paired chat has the same trust level as the phone UI (run tasks, edit files) — default deny, pair only your own account; the bot token stays in `$DSH_HOME/dsh-pocket/bot.json` (mode 0600) and never leaves your machine; unlinking from "Paired chats" takes effect immediately.
- Note: while the proxy runs, **any web page you browse** can send requests to the proxy (same-origin protection is enforced by the proxy itself, see above) — avoid using DSH for sensitive work on untrusted networks.

## 💻 DSH Desktop

- In the desktop app, **QR screen-mirroring works**; **update/restart are managed by the desktop app** (auto-disabled here).
- ⚠️ The desktop **advanced mode** doesn't support phone access yet (it disables the web layout; the phone gets no layout service → blank screen). Switch back to **compatibility** mode and restart; phones opening an advanced-mode page will see a clear notice overlay.

## 🩹 Troubleshooting (traps users step on)

| Symptom | Cause & fix |
|---|---|
| `dsh: command not found` / "DSH is not defined" | dsh CLI missing: `npm install -g @deepseek-ai/dsh`, or prefix commands with `npx @deepseek-ai/dsh` |
| `ERR_PNPM_ADDING_TO_ROOT` | pnpm 9 workspace-root restriction: append `-w` (`--workspace-root`) to install/update commands |
| Nothing changed after install/update | **You must restart `dsh web`**; the running process still loads the old code |
| `listen EADDRINUSE ... :3081` | A stale dsh-pocket process holds the port: macOS/Linux `lsof -ti :3081 \| xargs kill -9`; Windows `netstat -ano \| findstr :3081` (find the LISTENING PID) → `taskkill /PID <PID> /F`, then retry |
| Version stuck below 1.x | `^0.x` ranges never jump to 1.x: update with `--latest` (`dsh plugin --profile web update dsh-pocket --latest -w`) |
| Public `error 1033` | See "Public tunnel troubleshooting" below — usually a local proxy/VPN (Clash etc. TUN mode) killing the tunnel |
| After "Restart dsh web", the page says the process is running in the background | The new process from in-page self-restart is a detached background process (not attached to your terminal) — that's the standard way to apply updates in-page; stop it: macOS/Linux `lsof -ti :3080 \| xargs kill -9`; Windows `netstat -ano \| findstr :3080` → `taskkill /PID <PID> /F` (logs under `$DSH_HOME` as `dsh-pocket-restart-*.log`) |

## ⚠️ Public tunnel troubleshooting (read first)

**Symptom**: after clicking "Enable anywhere", the public URL shows `error 1033` (Tunnel error) on the phone.

**Most common cause: a local proxy/VPN (Clash, Surge, v2ray, sing-box, etc., especially in TUN mode).**
Such tools take over all traffic and often cut cloudflared's tunnel-edge connections
(`*.argotunnel.com`, Cloudflare edge IPs), so the tunnel registers but the data plane never connects.

**Fix (try in order, lightest first)**:

1. First **just turn off the proxy's TUN mode** — no need to quit the proxy; this is enough in most cases:
   - Clash: turn off the "**TUN mode**" toggle in Settings (or right-click the menu-bar icon → uncheck TUN mode)
   - Surge: turn off "**Enhanced mode**"; v2ray/sing-box: turn off "**virtual NIC / route takeover**"
   - Then go back to the settings page and click "Enable anywhere" again
2. If that's not enough, temporarily **fully quit the proxy** (not just close the window: quit Clash from the menu-bar icon; if a
   background service is installed, stop it in the service manager and confirm with `ps aux | grep clash`), then retry.
3. Add **DIRECT rules** to the proxy for the tunnel domains and Cloudflare edge (Clash example):
   ```yaml
   - DOMAIN-SUFFIX,argotunnel.com,DIRECT
   - DOMAIN-SUFFIX,trycloudflare.com,DIRECT
   - IP-CIDR,198.41.192.0/24,DIRECT,no-resolve
   ```
4. If the network really can't reach the tunnel, use **LAN mode**: turn on the phone hotspot → connect the computer to it → scan the LAN QR. Same experience, from anywhere.

**Other causes**: corporate firewalls / campus networks blocking outbound — ask IT to allow it, or use a hotspot.

**First run: "Downloading cloudflared" fails or hangs**:
- **macOS/Linux**: the plugin first downloads from the **Tsinghua mirror** (measured ~3MB/s, done in seconds); falls back to official GitHub + acceleration mirrors if it fails.
- **Windows**: no Tsinghua mirror (Homebrew doesn't support Windows) — downloads the ~50MB exe from GitHub directly; **single-threaded, so it's slower — that's expected**, wait a few minutes, or use a proxy.
- If all sources fail, the settings page shows a hint. Alternatives (any one):
1. Install the `cloudflared` command and retry (the plugin then uses the PATH binary, no download):
   - macOS: `brew install cloudflared`; Linux: `sudo apt install cloudflared` or from the official site
   - Windows: `winget install cloudflared` or from the official site
   - Any platform: `npm i -g cloudflared`
2. Enable a proxy (system proxy / Clash etc.) and click "Enable anywhere" again
3. Manually download the binary into `$DSH_HOME/dsh-pocket/bin/` (`$DSH_HOME` is usually `~/.dsh`, on Windows `%USERPROFILE%\.dsh`; name it `cloudflared` (add `.exe` on Windows) **or** the release asset name — both are recognized)

## 🗂 Architecture (single package)

| File | Purpose |
|---|---|
| `lib/index.js` | Plugin entry: auto-start proxy + register RPC + public-access PIN management (8 digits, rotated per tunnel start) + DSH Desktop detection |
| `lib/settings.mjs` | Persisted settings: the LAN access-PIN switch (on by default) in `$DSH_HOME/dsh-pocket/settings.json` |
| `lib/service.mjs` | Service: proxy lifecycle (port auto-fallback), public tunnel (auto-restore), status snapshot (with QR data URLs) |
| `lib/proxy.mjs` | Header-rewriting reverse proxy: Host/Origin → loopback, HTTP + WebSocket passthrough + polyfill injection + gzip/brotli compression + public-access PIN auth |
| `lib/tunnel.mjs` | cloudflared: multi-mirror download (Tsinghua first) / adaptive parallel / start / parse public URL (HTTP/2) |
| `lib/auth.mjs` | Access auth: PIN generation/storage, session cookies (12 h), per-IP brute-force lockout with exponential backoff, Host allowlist (DNS-rebinding protection) |
| `lib/bot.mjs` | Telegram bot channel: long-polling transport + lifecycle, pairing codes, command routing |
| `lib/bot-bridge.mjs` | The DSH bridge: turns one chat message into a reply round (follow-up context, `/new`, `/stop`) |
| `lib/locale.mjs` | Server-side copy language: follows DSH's global language choice (Settings → Language) |
| `lib/restart.js` | Self-restart: detached handoff that re-execs `dsh web` so updated plugin code takes effect |
| `lib/web-rpc.js` | Loopback RPC: `pocket.status` / `tunnel.start` / `tunnel.stop` (requires the security disclaimer) / `token.lanRefresh` / `lanAuth.setEnabled` / `pin.setCustom` / `bot.status`·`setToken`·`start`·`stop`·`pairRefresh`·`unlink` / `pocket.version` / `pocket.update` / `pocket.restart` |
| `client/` | "Phone access" settings tab + mobile adaptation (dsh-web-mobile port) |
| `bin/dsh-pocket.mjs` | CLI: LAN/public modes, prints URL + QR |

## 🛠 Development

```sh
npm install
node client/build.mjs   # rebuild after editing client/
npm test                # proxy / auth / compression / tunnel / service / RPC / settings / bot (98 tests)
```

## 🤝 Credits

- Mobile adaptation ported from [mexiaosqwq/dsh-web-mobile](https://github.com/mexiaosqwq/dsh-web-mobile) (MIT)
- Public tunnel powered by [cloudflared](https://github.com/cloudflare/cloudflared)

## 📄 License

[GPL-2.0](LICENSE) — copyleft: free to use, modify, and redistribute, but **derivatives must stay GPL** and keep the copyright notice; commercial use included.

> Note: the mobile-adaptation portion is ported from [dsh-web-mobile](https://github.com/mexiaosqwq/dsh-web-mobile) (MIT, GPL-compatible); its copyright notice stays in `client/mobile/LICENSE.dsh-web-mobile`.

---

**Questions? Feedback welcome**: bugs, ideas, or feature requests — open an issue at [GitHub Issues](https://github.com/shaobeichen/dsh-pocket/issues) 🙏
