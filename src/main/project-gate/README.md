# ProjectGate

The only way the Workshop reads a project's files for the puppy. It runs in the
Electron main process only and can look at the disk and read files; it has no
way to write, delete, rename or run anything (a unit test checks its imports
and code). Only one place uses it (a boundary test checks this): the Files tab
and sharing, through `main/project-files.js`.

```js
const gate = await ProjectGate.open({ root: 'C:\\Users\\...\\Bakery', label: 'Bakery' })
const result = await gate.snapshot('src/App.jsx')
// { ok: true, snapshot: { id: 'workshop-project://Bakery/src/App.jsx', path, text, bytes, sha256, warnings, secretCheck } }
// { ok: false, path: 'src/App.jsx', code: 'sensitive', reason: 'Blocked to protect secrets: ...' }
const many = await gate.snapshotMany(['src/App.jsx', 'README.md']) // { snapshots, blocked, totalBytes }
```

## What it does, in order

| Step | What | File |
|---|---|---|
| 1 | Path names checked before any disk access: no `..`, drive letters, `\\server`, `\\?\`, `\\.\`, `:` (alternate data streams), device names (CON, NUL, COM1, COM¹...), trailing dots or spaces, invisible/text-direction characters, full-width or mixed-alphabet look-alikes, `.asar` | `path-rules.js` |
| 2 | Sensitive names blocked, in any folder and any case, look-alikes included: `.env*`, `*.env`, keys (`id_rsa`, `.pem`, `.key`, `.pfx`...), names with secret/credential/password/api key, login files (`.npmrc`, `.netrc`...), and folders `.git`, `.ssh`, `.aws`, `.code_puppy`, `node_modules` and others | `sensitive-names.js` |
| 3 | The path walked one name at a time from the project's **real** folder: links (symlinks, junctions) refused, and the path must be the file's exact real name (no other capitals, no 8.3 short names like `PROGRA~1`); its file ID (volume + file number) noted | `project-gate.js` |
| 4 | The file opened read-only **and exclusively** (Windows share mode 0, libuv's `UV_FS_O_EXLOCK`): while ProjectGate holds it, no other program can write, rename, replace or delete it. Through that handle: same file ID as checked, exactly one name (no hard links), size limits | `project-gate.js` |
| 5 | Read through the handle; the handle's size and times compared before and after; then the path walked again and must still lead to the same file | `project-gate.js` |
| 6 | UTF-8 text only (binary, UTF-16 and invalid UTF-8 refused); recognisable secrets refused (reason gives the kind and line only); hidden text-direction or invisible characters noted in `warnings` | `content-checks.js` |

The snapshot is frozen. It is the exact text to preview and, once approved, to
send: nothing should read the file again in between. `sha256` is of the bytes
read. IDs and reasons never contain full Windows paths or file contents.

Limits (per gate, adjustable): 256 KB per file, 1 MB per message, 20 files.

## What it is NOT

ProjectGate is an **application-level safety layer**, not a Windows security
sandbox. In particular:

- **It runs with the user's own Windows permissions.** It decides what the
  Workshop chooses to read; it is not a boundary against malware already on
  the PC, other programs running as the user, or administrators.
- **The secret check is a net, not a guarantee.** It recognises common shapes
  (key headers, well-known token formats, passwords in code or web
  addresses). It misses secrets in other forms (custom tokens, encoded or
  split values, personal data) and sometimes flags harmless text. Passing it
  never means a file is safe to share, and the snapshot says so
  (`secretCheck`). The name blocklist is likewise a list of *known* risky
  names.
- **Swap protection depends on the exclusive open.** Between the first check
  and the open, a swap is caught by comparing file IDs; during the read, the
  exclusive open blocks changes. On drives where that lock or file IDs are
  weaker (some network or non-NTFS drives) only the before/after comparisons
  remain, which catch most but not every change; drives with no file IDs are
  refused, and network folders are refused outright.
- **A file another program holds open** (some editors, Office, sync tools,
  antivirus) can't be opened exclusively; after a few short retries it is
  reported as "in use", not read.
- **Reparse points other than links** (OneDrive cloud placeholders,
  deduplicated files) are treated as ordinary files; reading one may make
  Windows download or rebuild it.
- **Look-alike detection covers common cases** (Cyrillic/Greek letters mixed
  with Latin, full-width forms, invisible characters), not every confusable
  character in Unicode.
- **Content is not neutralised.** A file can contain text that pretends to be
  instructions or Workshop markup (for example a fake `</context>`). Wrapping
  approved files safely when they are sent is the attachment step's job, and
  file contents must never be able to change Workshop permissions.
- **Windows only.** The exclusive open is a Windows feature; elsewhere only
  the comparisons apply.

## Tests

`test/unit/project-gate*.test.js`, on disposable projects in the temp folder:
adversarial paths, junctions, hard links, alternate data streams, short names,
look-alikes, sensitive names (checked without touching the disk), content
rules, limits, project-folder checks, and files swapped or changed at the worst
moment. Creating file symlinks needs Developer Mode or admin, so that one test
skips without it (junctions, which need neither, cover the same check).
`test/spike/project-gate-windows.probe.js` records the Windows behaviour the
design relies on.
