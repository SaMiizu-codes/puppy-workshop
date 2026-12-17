# Contributing

Thank you for helping! A few guidelines keep Puppy Workshop cozy and sturdy.

## Ground rules

- **Code Puppy is the engine, the Workshop is the experience.** Features should use what Code Puppy
  provides natively. Don't add Workshop-specific permission rules or restrictions on Code Puppy's tools.
- **Never invent information.** Usage, cost, limits and reset times are shown only when Code Puppy or a
  provider supplied them, and labelled for what they are (reported or estimated).
- **Never switch models, permissions or sign-ins on the user's behalf.**
- Keep the look: soft colours, chunky outlines, friendly words. Check **both** light and dark.
- Keep files under about 600 lines and prefer small, cohesive modules. Be DRY, but don't build for needs nobody has.
- Only `src/main/engine/adapters/` knows Code Puppy's wire format.

## Setting up

```powershell
npm ci
npm test              # unit tests (fast)
npm run build
npm run dev           # runs from source with its own data folder
```

`npm run e2e` and `npm run e2e:dark` drive the real app and a real Code Puppy (install it first, see
`docs/INSTALL.md`) on **throwaway data and an offline test model**. They never use your data or sign-ins.
Run both before a pull request that changes the interface, and look at the screenshots in `test-results/`.

## Pull requests

- Add or update tests with the change (unit tests for logic, an e2e flow for what people see).
- Run `node scripts/public/audit.js` (secrets and personal information) and `node scripts/public/licenses.js`
  (dependency licences). New dependencies must have an allowed licence (MIT, ISC, BSD, Apache-2.0, 0BSD, CC0)
  and be justified: we ship very few.
- Describe what changed and how you tried it.

## Compatibility

New Code Puppy versions are added to `src/main/engine/compat.js` only after `npm run check:engine` and the
e2e suites pass against them.

## Conduct

Be kind. Assume good intent. Harassment isn't welcome.
