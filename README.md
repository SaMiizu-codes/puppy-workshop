# Puppy Workshop

A cozy desktop home for [Code Puppy](https://pypi.org/project/code-puppy/): chat with your coding puppy,
watch its thoughts, approve what it does, and browse and edit your projects, in a friendly window
instead of a terminal.

**Code Puppy is the engine. Puppy Workshop is the experience.** Everything runs through Code Puppy's own
local web engine, so you get the same models, tools, permissions, approvals, history and settings as
`code-puppy` in PowerShell, with no extra restrictions added by the Workshop. A chat you start here
can be resumed in PowerShell, and the other way round.

> Status: first public release (0.3.1), Windows 10/11, 64-bit.

## What you get

- Chat with streaming replies, Markdown, tables and code blocks with Copy, and the puppy's **Thoughts**
  (thinking notes and tool steps) folded under each reply.
- **Native approvals**: Approve / Approve for this session / Deny (with a typed reason), exactly as Code Puppy asks.
- **Models and agents**: pick any model Code Puppy offers; the model in use is always visible, with
  token counts (reported by the provider) and an *estimated* cost (never presented as a bill).
- A **Usage** panel: the chats open in Code Puppy, delegated and background tasks and the model each uses.
- Friendly error messages (usage limits, sign-in, busy service) that offer to switch models, and never switch by themselves.
- Pictures (paste, drop or attach), dropped files and folders, steering a running reply, forks, compaction.
- Your projects as a shelf of folders, a built-in **file explorer and editor**, and a **Changes** view with diffs,
  commit and push through Code Puppy.
- A command palette (Ctrl+K) with every Code Puppy command; anything the Workshop has no screen for yet is a slash command away.
- **Make it yours**: name your Workshop and your puppy, pick an accent colour, light or dark.

## Install

1. Install Code Puppy (once): see [docs/INSTALL.md](docs/INSTALL.md) (about two minutes).
2. Download `PuppyWorkshop-Setup-<version>.exe` from the [Releases](https://github.com/SaMiizu-codes/puppy-workshop/releases)
   page, check it against `SHA256SUMS.txt`, and run it. Windows may show a SmartScreen warning because
   the installer is not code-signed yet: the install guide explains it.

Puppy Workshop never updates itself. When a new version comes out, download its installer from the same page and run it over the
old one; your projects, chats and settings are kept.

The first launch is a short welcome: name your Workshop and puppy, pick a look, check Code Puppy, choose where new projects
live, and **connect an AI inside the window** (ChatGPT, GitHub Copilot or an API key; Claude, OpenRouter and vLLM through a
guided Code Puppy window). You can skip connecting and do it later from the settings gear. See [docs/PROVIDERS.md](docs/PROVIDERS.md).

## Compatibility

Verified with Code Puppy **1.0.6** (engine 0.81.0, web protocol 2). Newer versions work but show a
"not checked yet" badge; a version whose protocol the Workshop doesn't understand opens Code Puppy's
own page instead of breaking. See [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md).

## Your data and privacy

Everything stays on your computer. The Workshop has no accounts, no telemetry and no update server of its own;
its only outside request is an optional "check for a newer Code Puppy" that asks PyPI. See [PRIVACY.md](PRIVACY.md).

## Documentation

[Install guide](docs/INSTALL.md) · [Connecting an AI](docs/PROVIDERS.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Compatibility](docs/COMPATIBILITY.md) ·
[Architecture](docs/ARCHITECTURE.md) · [Privacy](PRIVACY.md) · [Security policy](SECURITY.md) ·
[Contributing](CONTRIBUTING.md) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Release notes](RELEASE_NOTES.md)

## Build from source

```powershell
npm ci
npm test            # unit tests
npm run build
npm run dev         # run the app from source (its own, separate data folder)
npm run package:installer   # Windows installer in release/
```

The real-window test suites (`npm run e2e`, `npm run e2e:dark`) need Code Puppy installed; they run on
throwaway data and an offline test model, and never touch your own data or sign-ins.

## Licence

[MIT](LICENSE). Code Puppy and its engine are separate MIT-licensed projects and are not part of this repository.
