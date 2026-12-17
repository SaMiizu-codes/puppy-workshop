# Connecting an AI

Code Puppy needs an AI service to talk to. The Workshop connects one **inside the window**, using Code Puppy's own sign-in
dialogs, and never keeps a credential itself: Code Puppy stores every sign-in, exactly as in PowerShell. Skip it any time and
connect later from the **settings gear → AI providers**.

## Where to find it

- First launch: the "Connect an AI" step (skippable).
- Any time: the gear on the home screen, or the gear beside a project's name → **AI providers**, **Default model**.

## How each one connects

| You pick | What happens | Where the credential lives |
|---|---|---|
| **ChatGPT** | Your browser opens Code Puppy's ChatGPT sign-in. When it's done the Workshop's window closes by itself. | Code Puppy's credential store |
| **GitHub Copilot** | A short code is shown with a link; approve the code on GitHub. | Code Puppy's credential store |
| **An API key** | Choose the company, name the connection, then type the key in a small **secure window**. Then pick a model. | Code Puppy's credential store |
| **Claude** | Code Puppy only signs Claude in from its own terminal today. The Workshop opens Code Puppy's window, puts `/login claude-code` on your clipboard (click in the window, Ctrl+V, Enter), finish in your browser, and the card turns to "Connected" by itself. | Code Puppy's Claude plugin store |
| **OpenRouter / vLLM** | Same guided window with `/login openrouter` or `/login vllm`. | Code Puppy |

Why the terminal for Claude, OpenRouter and vLLM? Code Puppy 1.0.6 refuses to run those sign-ins through its web dialogs
("Sign in to claude-code in the terminal"). The Workshop adds no restriction of its own; when Code Puppy supports them in its
dialogs, they will simply appear like ChatGPT does. See [COMPATIBILITY.md](COMPATIBILITY.md).

## Models: listed is not the same as ready

A new Code Puppy lists a starting ChatGPT model even when nobody is signed in. The Workshop shows each model's real state:

- **Ready to use**: an account is signed in behind it.
- **Not sure yet**: an API-key provider with no saved connection; it may use a key from your computer's environment, which Code
  Puppy only discovers by trying.
- **Needs a sign-in first**.

The Workshop never switches your model by itself. Choosing a model is Code Puppy's own `/model` (shared with PowerShell).

## Already use Code Puppy?

Existing connections are read from Code Puppy (names and "signed in" only) and shown as connected; nothing is asked again.

## Disconnecting

Settings gear → AI providers → **Manage** next to an account opens Code Puppy's own account menu (rename, sign out). Claude:
type `/claude_code logout` in a chat.

## Secrets, in short

An API key is typed in a separate window that has no network and no developer tools, is hidden from screen capture, and goes
straight to Code Puppy. It is not in any chat, file, log or diagnostic export. See [PRIVACY.md](../PRIVACY.md).
