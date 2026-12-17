# Security policy

## Reporting a vulnerability

Please report security problems **privately**, not in a public issue: use GitHub's
[private vulnerability reporting](https://github.com/SaMiizu-codes/puppy-workshop/security/advisories/new)
for this repository. Include what you found, the steps to reproduce it, and the Workshop and Code Puppy
versions. You will get an acknowledgement within a few days, and credit in the fix if you want it.

## Supported versions

Only the latest release is supported.

## How the app is built to limit risk

- The window is a sandboxed page with context isolation and no Node access; it talks to the main process
  only through a small, fixed set of IPC calls, each validated.
- It loads only its own bundled page: no remote content, no popups, no webviews, no permission prompts.
  Navigation away from the page is blocked and web links open in your browser.
- The installed app is the Electron binary with developer back doors turned off (`RunAsNode`,
  `NODE_OPTIONS`, `--inspect` and remote debugging are refused) and runs only from its integrity-checked `app.asar`.
- Code Puppy's web engine is started locally on `127.0.0.1` with a fresh random token; the token stays in the
  main process.
- The Workshop adds **no** permission rules of its own: approvals and permission modes are Code Puppy's.
  Treat what you let Code Puppy do as you would in a terminal.
- Installing a Code Puppy update is never automatic.
- Secrets (API keys) are entered only in a separate, locked-down window (no developer tools, no network, no navigation, in-memory
  session, no spell-check service, hidden from screen capture) with its own tiny bridge; the main window has no call that can carry
  one. Dialog answers are never logged. Only a recognised sign-in link (`auth.openai.com`, `github.com/login/device`, Claude/Anthropic
  sign-in hosts, https only, no credentials or ports) is ever opened in the browser.

## Out of scope

Vulnerabilities in Code Puppy, its engine or a model provider should be reported to those projects.
