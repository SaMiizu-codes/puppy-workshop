# Puppy Workshop 0.3.1

The first public release: a desktop companion for Code Puppy 1.0, built on its native web engine.

## Highlights

- Chat, Thoughts, Markdown, pictures, dropped files, steering, forks and compaction.
- Native approvals and permission/plan modes: the same as `code-puppy` in PowerShell, with no restrictions added.
- Model picker with the model in use always visible; a Usage panel with provider-reported tokens, an *estimated*
  cost, open chats and delegated tasks; friendly usage-limit messages that offer a model switch and never switch by themselves.
- Projects shelf, file explorer and editor, a Changes view with diffs, commit and push.
- Command palette with every Code Puppy command.
- First-launch welcome in clear steps: names, look, Code Puppy check, projects folder, **connect an AI** (skippable), default model, done.
- **Connect an AI in the window**: ChatGPT and GitHub Copilot through Code Puppy's own dialogs, API keys through a separate secure
  window, existing connections detected, models grouped by whether they are really ready; Claude, OpenRouter and vLLM through a
  guided Code Puppy window. **Settings gear** → AI providers, Default model, Where new projects go, Names and look.
- Update and compatibility manager: verified with Code Puppy 1.0.6; newer versions are flagged, never installed automatically.
- **A message Code Puppy drops is no longer a silent wait.** If Code Puppy ends a reply with no answer and no reason, the chat says so
  in plain words, with *Try again*, *Restart* and *Details*.
- **A fresh Code Puppy 1.0.6 profile just works.** Its `agents` plugin ships switched on and clashes with the built-in `coder` plugin,
  which ends every chat without an answer. The Workshop switches it off with Code Puppy's own `/plugins disable agents` and tells you
  (`/plugins enable agents` undoes it).
- **Folder trust is Code Puppy's own `/trust`.** A project created in the Workshop is trusted at once; a folder that already existed is
  asked about once, and your yes or no is kept by Code Puppy (the same in PowerShell). Untrusted folders still work.

## Requirements

Windows 10/11 (64-bit), [uv](https://docs.astral.sh/uv/) and Code Puppy 1.0.6 or newer, signed in to a model
provider. See [docs/INSTALL.md](docs/INSTALL.md).

## Known limitations

- The installer is **not code-signed**; Windows SmartScreen may warn. Verify the checksum in `SHA256SUMS.txt`.
- Puppy Workshop does not update itself: a new version is a download you choose to run (it installs over the old one and keeps your data).
- The model and agent are Code Puppy's global settings: switching in the Workshop also changes PowerShell's default. So does the
  `agents` plugin switch above, and the trust answers.
- Chats running in PowerShell cannot be listed by the Workshop on Windows; the Usage panel covers this Workshop's engine.
- A saved chat doesn't record which model answered, so only replies made while the window is open name one.
- Claude Code, OpenRouter and vLLM can't be signed in from a window by Code Puppy 1.0.6 itself, so they use a guided window.
- No dedicated screens yet for plugin/skill/MCP forms, workspaces, the message queue or timers: use the
  matching slash commands, or open Code Puppy's own page from *About and updates*.

## Files

- `PuppyWorkshop-Setup-0.3.1.exe`: the Windows installer.
- `SHA256SUMS.txt`: SHA-256 checksums of the release files.
