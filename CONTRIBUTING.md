# Contributing

Issues and pull requests are welcome.

1. Fork the repository and create a branch from `main`.
2. Keep the change focused. Use a conventional commit such as `feat:`, `fix:`, or `docs:`.
3. From the repo root, run:

```bash
npm ci
npm run typecheck
npm run build
npm test
```

4. Do not commit API keys, tokens, `auth.json`, Keychain exports, or local Application Support files.
5. Open a pull request that says what changed and how you tested it.

The app is Electron (TypeScript). `npm run build` compiles the UI and the Electron main process, and `npm run typecheck` runs the TypeScript checks. The Swift code in `menubar/` is legacy and these steps do not build it.

User-facing behavior belongs in the README when install steps, credentials, or preferences change.
