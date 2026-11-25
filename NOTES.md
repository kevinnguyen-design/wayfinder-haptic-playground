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

## Decisions (phase 4)

- Vocabulary state lives in `src/state/vocabulary.ts` (pure helpers) and `src/state/store.ts` (zustand actions): assign, per-cue reset, whole reset, preset switch, JSON import, hash hydration.
- A vocabulary is "custom" only while its library and assignments differ from its base preset; swapping a pattern back to the preset value clears the label.
- Ambiguity warnings expand `findAmbiguities` pairs symmetrically and are memoised per vocabulary object in `VocabularySection`.
- `PatternPicker` is a native `<dialog>` loaded with `React.lazy(() => import('./PatternPicker'))`, so it ships as its own chunk (`PatternPicker-*.js`, ~1.1 KB gzip). The budget check fails if that chunk is missing.
- Share writes `#v=` only on an explicit "Share my vocabulary" click; edits never touch the hash. The hash is validated as untrusted input and wins over storage; any failure silently loads Default with no error UI.
- Switching preset replaces the current vocabulary outright. **Undo is a possible later addition, not built.**
- Zero new dependencies in phase 4; the runtime bundle is still react, react-dom and zustand.
- Small text using `--signal-text` in the light theme was darkened from `#bd3605` to `#b23304` to reach 4.5:1 contrast (axe-core caught the preset chip at 4.45:1).

## Verification gate (phase 4 additions)

- `scripts/phase4.mjs` (Playwright vs `vite preview`, dev-only) asserts the Phase 4 acceptance list: rows/playback, lazy picker assignment and hero caption, all four presets warning-free, symmetric ambiguity warnings, share round trip in a fresh context, hostile hash fallback, storage restore and hash priority, throwing storage, JSON export/import, picker keyboard + focus return, axe light/dark with the dialog open, 390 px layout, ≥44 px targets, console/network hygiene, and the separate picker chunk.
- Gate step count is now 12 + report-only Lighthouse.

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
