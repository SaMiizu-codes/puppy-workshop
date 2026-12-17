# Architecture in one page

```
window (React, sandboxed)             src/renderer
   │  IPC: small, validated calls and events (src/shared/channels.js, src/preload)
main process (Electron)               src/main
   ├─ engine/process.js       starts `code-puppy --web --port 0 --token-file ...`, loopback only, random token
   ├─ engine/client.js        HTTP + one WebSocket, token header, reconnect and resync
   ├─ engine/adapters/web-v2  the ONLY file that knows the engine's wire format (protocol 2)
   ├─ engine/engine.js        start / stop / restart, sessions, turns, answers, compatibility verdict
   ├─ engine/engine-puppy.js  the chat connection the rest of the app uses (events, approvals, models, usage)
   ├─ engine/workload.js      what every open chat and delegated task is doing, from what the engine reports
   ├─ engine/compat.js        verified versions, update advice
   ├─ conversations.js        projects <-> engine sessions, Thoughts, drafts
   ├─ files/, project-gate/   the Workshop's own explorer and editor (never Code Puppy's tools)
   ├─ profile-store.js        the Workshop's name, accent, puppy and owner names
   └─ flavour.js              which Workshop this build is (name, app id): the only place an identity is named
```

Principles:

1. **Native by construction.** Permissions, approvals, plans, models, history and tools are Code Puppy's. The
   Workshop presents them; it doesn't re-implement or restrict them.
2. **One wire-format file.** A protocol change means a new adapter next to `web-v2.js`.
3. **The token never reaches the window.** Main proxies requests and forwards events.
4. **Honest numbers.** Tokens are provider-reported; costs are Code Puppy's estimate; allowance and reset times are
   shown only when a provider says them.
5. **Separate identities.** The app id, product name and data folder come from `flavour.js` and `electron-builder.yml`.
   Development (`npm run dev`), preview and test copies each get their own data folder and Code Puppy profile, so
   working on the app never touches a real installation.

Tests: `test/unit` (fast, no engine), `test/e2e` (real window, real Code Puppy, offline model, throwaway data),
`test/integration` (engine contract checks), and `scripts/check-package.js` (the packaged build's contents, fuses,
refusals and launch).
