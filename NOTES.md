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
- Zero new runtime or dev dependencies added in phase 3.

## Dependencies (one line each)

- react, react-dom: UI (brief 11).
- zustand: state store (brief 8).
- vite, @vitejs/plugin-react: build and dev server.
- tailwindcss, @tailwindcss/vite: styling (brief 11).
- typescript, @types/*: strict typing.
- vitest: unit tests.
- eslint, @eslint/js, typescript-eslint, eslint-plugin-react-hooks, eslint-plugin-react-refresh, globals, eslint-config-prettier: linting, plus the `core` import restriction.
- prettier: formatting.

## Known issues

- `npm audit`: 12 high, all dev tooling (vite, vitest, typescript-eslint, plugin-react via picomatch/fdir/tinyglobby). Runtime deps: 0 (`npm audit --omit=dev`). Only fix is `npm audit fix --force` (breaking). Revisit when upstream ships patched releases.

## Suggestions (not built)

- None yet.
