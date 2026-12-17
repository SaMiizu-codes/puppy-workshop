# Compatibility with Code Puppy

| Puppy Workshop | Code Puppy (verified) | Engine (pax) | Web protocol |
|---|---|---|---|
| 0.3.1 | 1.0.6 | 0.81.0 | 2 |

Minimum supported Code Puppy: **1.0.6**.

## How the Workshop treats other versions

The Workshop checks, every time the engine starts, the installed Code Puppy and engine versions and the
web protocol the engine speaks (**About and updates** shows them).

| Situation | What happens |
|---|---|
| Verified version | Everything is on. Badge: "Checked with this Workshop". |
| Same protocol, newer version | Everything is on, with the badge "Not checked with this Workshop yet". A feature whose route isn't answered is hidden, not broken. |
| Unknown protocol | The Workshop opens Code Puppy's **own page** inside its window so you can still chat, and tells you why. |
| Older than the minimum / not installed | A plain message with the install command. |

## What Code Puppy 1.0.6 lets a window do for sign-in

| Provider | In the Workshop |
|---|---|
| ChatGPT / Codex | Code Puppy's own dialogs; the browser opens; fully graphical |
| GitHub Copilot | Code Puppy's own dialogs (device code); fully graphical |
| API-key providers | Code Puppy's dialogs + a secure window for the key, then its "Add a model" dialogs |
| Claude Code | **guided**: Code Puppy opens it only from a terminal; the Workshop opens the window and watches |
| OpenRouter, vLLM | **guided**, for the same reason |

A newer Code Puppy that routes more sign-ins through its dialogs needs no change here beyond a list entry: the Workshop shows
whatever dialog Code Puppy asks.

## Updating Code Puppy from the Workshop

*About and updates* can check PyPI for newer releases and install one with `uv tool install code-puppy==<version> --force`.
It never installs by itself; a version that is not in the verified list needs an explicit "I understand" and a
Windows confirmation, and the previous version is remembered so you can **Go back**.

## Adding a version to the verified list

`npm run check:engine` (real Code Puppy, disposable profile, offline model) and the real-window suites
(`npm run e2e`, `npm run e2e:dark`) must pass against it; then add a row to `MANIFEST` in
`src/main/engine/compat.js`.
