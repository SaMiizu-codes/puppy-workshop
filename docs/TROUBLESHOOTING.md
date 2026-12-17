# Troubleshooting

## The window says Code Puppy isn't installed, or can't be found

Open PowerShell and run `code-puppy --version`. If that fails, install it (`uv tool install code-puppy`,
see [INSTALL.md](INSTALL.md)) and press **Check again** in the window. Puppy Workshop looks for Code Puppy in
uv's tool folder, so a normal `uv tool install` is found without any PATH changes.

## "Not checked with this Workshop yet" badge

Your Code Puppy is newer than the versions this release was tested with. Everything the Workshop can
see in it still works; a feature whose route isn't answered is hidden rather than broken. Open
**About and updates** (the badge at the top right) to see the versions.

## "Not understood by this Workshop" / Code Puppy's own page opens

The web protocol of your Code Puppy is newer than the Workshop speaks. Chat still works in Code Puppy's own
page, shown inside the Workshop window. Check **About and updates** for a newer Workshop, or install the
verified version: `uv tool install code-puppy==1.0.6 --force`.

## A reply fails

The window explains the reason in plain words and keeps the technical text under **Show details** (with
**Copy details**):

- **Usage limit reached**: pick another model from the Model list, or try later. A reset time appears only when
  the provider's own message states one; the Workshop never guesses and never switches models by itself.
- **Sign-in needs attention**: run `code-puppy` in PowerShell and `/login` (or `/keys`) again.
- **Chat too long**: use *Compact this chat* (`/compact`) or start a new chat.
- **Service busy / network**: try again in a moment.
- **Code Puppy stopped**: **Restart Code Puppy**; your chats are saved after every turn.

## "No models available", or a model that "needs sign-in"

A new Code Puppy lists a starting ChatGPT model for everybody, which only works once you are signed in to ChatGPT. The
Workshop therefore groups models: **Ready to use** (an account is really signed in behind them), **Not sure yet** (an API-key
provider that may use a key from your computer's environment) and **Needs a sign-in first**. Connect an AI in the settings
gear, **AI providers**; the lists refresh by themselves.

## Connecting an AI

- **ChatGPT: the browser says it can't reach this site, or nothing happens.** The sign-in uses `http://localhost:1455`. Close
  other ChatGPT/Codex sign-ins (a Codex CLI, another Workshop) and try again.
- **A key window didn't appear.** It is a small separate window; look for it behind the Workshop, or press Cancel and retry.
- **Claude / OpenRouter / vLLM.** Code Puppy signs these in only from its own terminal for now. The Workshop opens Code Puppy's
  window and copies the one command: click inside it, press Ctrl+V and Enter. The card updates when you're connected; if it
  doesn't, stop waiting and use **Manage** or type `/claude_code status` in a chat.
- **"Code Puppy doesn't offer that choice here."** The provider isn't in your Code Puppy version; update Code Puppy.
- **Switching accounts or signing out.** Settings gear → AI providers → **Manage** (Code Puppy's own account menu).

## Approvals, permissions

What Code Puppy may do without asking is its own permission mode: open the settings gear in the Workshop
(or run `/permissions` in any chat). It is the same setting as in PowerShell.

## Pasting, attachments

Text pastes exactly as copied (including indentation and tabs) and is never sent by pasting. Pictures from the
clipboard become thumbnails; drop files and folders on the window to send their paths to Code Puppy.

## The Workshop won't start

- Another copy may be starting: wait a moment. Only one window per data folder opens.
- Start it from PowerShell to see messages: `& "$env:LOCALAPPDATA\Programs\PuppyWorkshop\PuppyWorkshop.exe"`.
- The app refuses to start with debugging switches (`--inspect`, `--remote-debugging-port`) on purpose.

## Where is my data?

| What | Where |
|---|---|
| Workshop settings, project list, chat index, Thoughts, pictures | `%APPDATA%\Puppy Workshop` |
| Chats, history, models, sign-in | Code Puppy's own `~\.code_puppy` (shared with PowerShell) |

To back up the Workshop's data, copy its folder while the Workshop is closed.

## Reporting a problem

Open an issue with the Workshop and Code Puppy versions (**About and updates**) and what you did. Use **Copy
details** on an error, and remove anything private from it first. For security problems see
[SECURITY.md](../SECURITY.md).
