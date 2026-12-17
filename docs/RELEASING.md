# Releasing

Releases are made by hand, from an installer that was built and tested on your own computer. GitHub never builds
or uploads a release by itself.

1. Update `version` in `package.json`, `RELEASE_NOTES.md`, and (if Code Puppy was re-verified) `MANIFEST` in
   `src/main/engine/compat.js` and `docs/COMPATIBILITY.md`.
2. `npm ci`, `npm test`, `npm run e2e`, `npm run e2e:dark`, `npm run check:engine`.
3. `node scripts/public/audit.js` and `node scripts/public/licenses.js --write` (commit any change to
   `THIRD_PARTY_NOTICES.md`).
4. `npm run package:installer`, then `npm run package:check`.
5. Write `SHA256SUMS.txt` next to the installer: one line, `<sha256>  PuppyWorkshop-Setup-X.Y.Z.exe`. Keep this exact
   installer: it is the one that gets released.
6. Test that installer on a clean Windows account:
   - **fresh install**: install, launch, finish the welcome, send a message;
   - **upgrade**: install the previous release, add a project and a chat, install the new one over it, check both are still there;
   - **uninstall**: remove it in Windows Settings: the program and shortcuts go, `%APPDATA%\Puppy Workshop` stays.
7. Push `main`. On GitHub choose **Releases > Draft a new release**, create the tag `vX.Y.Z` on `main`, title it
   `Puppy Workshop X.Y.Z`, paste `RELEASE_NOTES.md`, attach exactly `PuppyWorkshop-Setup-X.Y.Z.exe` and
   `SHA256SUMS.txt`, and publish.
8. Download the installer from the published page once more and check its SHA-256 against `SHA256SUMS.txt`.

## The trial installer build

**Actions > Trial installer build > Run workflow** builds an installer on GitHub with the same steps and keeps it as a
workflow artifact only. It has read-only access to the repository, so it cannot create, change or upload to a release,
and nothing starts it by itself (not even a tag). Installer builds are not byte-for-byte reproducible, so its file
differs from yours: use it to compare, and to prove the workflow, before ever relying on it. Moving to GitHub-built
releases later means adding a release step on purpose, after that proof.

## Code signing

Releases are unsigned until a certificate is available. To sign, set the certificate in the `win` section of
`electron-builder.yml` (or the usual `CSC_LINK` / `CSC_KEY_PASSWORD` secrets for the workflow), and update
the install guide's SmartScreen note.
