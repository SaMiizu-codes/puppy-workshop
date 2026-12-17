# Installing Puppy Workshop

You need three things, in this order: **uv** (to install Code Puppy), **Code Puppy** (the engine, with a
model sign-in), and the **Puppy Workshop installer**.

## 1. Install uv

In PowerShell:

```powershell
winget install --id=astral-sh.uv -e
```

(or follow [uv's own instructions](https://docs.astral.sh/uv/getting-started/installation/)). Open a new
PowerShell window afterwards so `uv` is found.

## 2. Install Code Puppy

```powershell
uv tool install code-puppy
code-puppy --version
```

Puppy Workshop is verified with **1.0.6** and newer versions work (see [COMPATIBILITY.md](COMPATIBILITY.md)).
To pin the verified version: `uv tool install code-puppy==1.0.6`.

## 3. Install Puppy Workshop

1. Download `PuppyWorkshop-Setup-<version>.exe` and `SHA256SUMS.txt` from the Releases page.
2. Check the download:

   ```powershell
   (Get-FileHash .\PuppyWorkshop-Setup-<version>.exe -Algorithm SHA256).Hash
   ```

   The result must match the line for that file in `SHA256SUMS.txt`.
3. Run the installer. It installs just for you (no administrator rights), lets you choose the folder and
   whether to make a desktop and Start menu shortcut.

### The SmartScreen warning

The installer is **not code-signed yet**, so Windows may say "Windows protected your PC". If the checksum
matched, choose **More info**, then **Run anyway**. Signing will be added when a certificate is available.

## 4. First launch and connecting an AI

A short welcome walks you through: your Workshop's name, your puppy's name and what it calls you (also given to Code Puppy
so the puppy uses them everywhere), an accent colour and light or dark, a check that Code Puppy is installed and
compatible, the **folder where new projects go**, and **connecting an AI**. Every step after the names can be skipped; the
same options live in the settings gear (**AI providers**, **Default model**, **Where new projects go**, **Names and look**).

Connecting an AI (details in [PROVIDERS.md](PROVIDERS.md)): pick ChatGPT and finish in your browser; or GitHub Copilot with
a short code; or an API key typed into a small secure window. Claude (and OpenRouter, vLLM) open a Code Puppy window for
one paste. If you already use Code Puppy, your existing connections are found and nothing is asked again.

The Workshop never sees, stores or logs a credential: Code Puppy keeps every sign-in itself, exactly as when you use it in
PowerShell (`~\.code_puppy`, and your computer's credential store).

## Updating, uninstalling

- **Update Puppy Workshop**: run a newer installer over the old one. Your data is kept.
- **Update Code Puppy**: `uv tool upgrade code-puppy`, or use **About and updates** in the Workshop, which only ever
  installs a version after you ask, with an extra confirmation for a version it hasn't been checked with.
- **Uninstall**: Windows Settings, Apps, Puppy Workshop. Your data folder `%APPDATA%\Puppy Workshop`
  (project list, chat index, Thoughts, pictures, settings) is **kept** so a reinstall picks up where you
  left off; delete it yourself if you want it gone. Your project folders and Code Puppy's own history
  are never touched.
