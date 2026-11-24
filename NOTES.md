# NOTES

Assumptions, decisions, and suggestions not built. See `docs/brief.md`.

## Assumptions

- Channels: two insole units (left, right) plus one armband (brief 4.1). Confirm with Kevin. Only `src/core/channels.ts` and the body diagram change if the hardware differs.
- Repo root is this folder. The brief's `wayfinder-haptic-playground/` is the package name.
- `brief.md` moved to `docs/brief.md` per brief section 11.
- Overlapping events on the same channel are errors. A negative gap is below the 60 ms minimum.
- `validateVocabulary` reports pattern issues only for assigned patterns. Unassigned library patterns are checked by the editor in phase 5.
- Built-in patterns and presets are deep-frozen so they stay read-only at runtime.

## Decisions (phase 2)

- Adjusted two built-in presets per brief 5.3 so every preset has zero similarity warnings above 0.8:
  - `armband-only`: assigned `echo-L` and `echo-R` to `slight-left` and `slight-right` to avoid duplicating `soft-double-arm` and `tick-soft`.
  - `insoles-only`: assigned `tick-soft` to `continue` to avoid duplicating `tick-L`.

## Decisions (phase 3)

- Signal colour: `#ff5a1f` with `#111111` ink for primary fills and WCAG AA `--signal-text` variants (`#bd3605` light, `#ff7e4f` dark) for small readout text.
- Hero headline (`"Directions you feel, not see."`) and subtitle taken from brief 3.1/10 placeholder inputs (`[YOUR COLOUR]`, `[YOUR HEADLINE]`, `[YOUR SUBTITLE]`); editable in `src/index.css` and `src/config.ts`.
- Zero new runtime dependencies added in phase 3; the app bundle ships only react, react-dom and zustand.

## Verification gate (phase 3 additions)

- `npm run gate` runs lint, typecheck, test, build, prod audit, boundaries, budget, no-network, fidelity, robustness, the headless smoke test, then a report-only Lighthouse line.
- New dev-only dependencies, all excluded from the shipped bundle (`--omit=dev` audit unaffected):
  - `playwright` + `@axe-core/playwright`: the gate's headless DOM smoke test (`scripts/smoke.mjs`) against `vite preview` — console/network hygiene, cue timeline coverage, AudioContext unlock, reduced motion, 390 px layout, ≥44 px targets, axe-core contrast/ARIA in light and dark. No browser can assert live DOM state from vitest's node environment, and no screenshot/visual diff is used.
  - `lighthouse`: mobile Performance/Accessibility/Best Practices/SEO numbers printed by the gate as **report only** — never fails a run, prints `skipped` when no Chrome is found.
- CI (`ci.yml`) installs the Playwright Chromium build before `npm run gate`; Lighthouse uses the runner's preinstalled Chrome when present.

## Dependencies (one line each)

- react, react-dom: UI (brief 11).
- zustand: state store (brief 8).
- vite, @vitejs/plugin-react: build and dev server.
- tailwindcss, @tailwindcss/vite: styling (brief 11).
- typescript, @types/*: strict typing.
- vitest: unit tests.
- eslint, @eslint/js, typescript-eslint, eslint-plugin-react-hooks, eslint-plugin-react-refresh, globals, eslint-config-prettier: linting, plus the `core` import restriction.
- prettier: formatting.
- playwright, @axe-core/playwright: dev-only headless smoke test in the gate (see above). Not shipped in `dist`.
- lighthouse: dev-only report-only metrics in the gate. Not shipped in `dist`.

## Known issues

- `npm audit`: 0 vulnerabilities at last run (prod and dev). Earlier runs showed 12 high in dev tooling (vite, vitest, typescript-eslint, plugin-react via picomatch/fdir/tinyglobby), all since patched upstream; the gate re-checks on every run and only the prod (`--omit=dev`) count can fail it. Never uses `--force`.

## Suggestions (not built)

- None yet.
