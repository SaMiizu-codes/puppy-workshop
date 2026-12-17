# Privacy

Puppy Workshop is a window onto software that runs **on your own computer**. It has no accounts, no
analytics, no telemetry, no crash reporting and no server of its own.

## What the Workshop stores (on your computer only)

In `%APPDATA%\Puppy Workshop`:

- your Workshop's name, your puppy's and your own name, your accent colour and light/dark choice;
- your **project list** (names, looks and folder paths);
- an index of your chats (titles, which project they belong to), the **Thoughts** of each reply, and pictures you
  sent (so they show again when a chat is reopened);
- unsent drafts are kept in memory only.

- the folder you chose for new projects.

Your **conversations, models and sign-ins** are not stored by the Workshop: they live in Code Puppy's own folder
(`~\.code_puppy`), exactly as when you use `code-puppy` in PowerShell. The Workshop never reads or copies your
credentials.

## API keys and sign-ins

- A sign-in (ChatGPT, GitHub Copilot) happens in your browser; Code Puppy receives the result and saves it in its own credential store.
- An **API key is typed in a small separate secure window**, never in the Workshop's main window. It goes straight to Code Puppy; it
  is never in a chat, a draft, the Workshop's files, its logs or an exported diagnostic log. The window is hidden from screen capture
  and clears your clipboard afterwards if it still holds the key. (Windows' clipboard *history*, Win+V, is outside any app's control:
  type the key, or copy it with a password manager that excludes it from history.)
- The Workshop only reads *that* something is connected ("signed in") and the *names* of saved keys, from Code Puppy's own forms.

## What leaves your computer

- **Your messages** go where Code Puppy sends them: to the model provider you chose (for example Anthropic or
  OpenAI) under *that provider's* terms and privacy policy. The Workshop does not see, relay or log them anywhere else.
- **Checking for a newer Code Puppy** (a button in *About and updates*, never automatic) asks `pypi.org` for the
  list of Code Puppy releases. Nothing about you is sent beyond what any web request includes.
- **Links** you click in a reply open in your default browser.
- Nothing else. The Workshop makes no other network requests.

## The local engine

The Workshop starts Code Puppy's web engine bound to `127.0.0.1` only (not reachable from other computers) with a
random token created at every start, kept in the Workshop's main process and never shown to the window. The
engine is stopped when the Workshop closes.

## Deleting your data

Uninstalling keeps your data so a reinstall picks up where you left off. To remove it, delete
`%APPDATA%\Puppy Workshop` yourself. Code Puppy's own history is managed by Code Puppy (`/sessions`, or delete
chats in the Workshop, which asks Windows to confirm first).
