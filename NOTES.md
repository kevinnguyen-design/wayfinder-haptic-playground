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

## Decisions (phase 5)

- `src/core/editor.ts` owns the editor model: 10 ms snap, 80 ms tap default, 0.1–1 intensity, 1500 ms axis, 8 event / 60 ms same-channel-gap validation via `validatePattern`. `src/core/routeBuilder.ts` owns the 2–12 waypoint random route and stage clamping. Both are DOM-free and unit tested.
- Custom pattern ids are `slug(name)` plus a four-character suffix, regenerated only when a new/duplicated pattern is saved; editing keeps the id. Ids appear in the picker, share hash and JSON export without extra plumbing.
- Built-ins open as a duplicate (`Duplicate and edit`); "New pattern" starts empty. Deleting a custom pattern is a pure core reassignment (affected cues return to the base preset default) wrapped by the store, and the dialog names the affected cue count and preset before confirming.
- `PatternEditor` is lazy (`PatternEditor-*.js`, ~4 KB gzip) and the budget check fails if either lazy chunk is missing. It is a native dialog: bottom sheet under 640 px, centred panel above.
- Event blocks and resize handles are each ≥44×44 px. Handles sit just outside the block so short 80 ms events stay draggable on a phone; the selected event's handles take 44 px of lane space either side, which is why a tap right next to a selected block resizes instead of adding.
- Block fill uses `color-mix` from the event intensity instead of element opacity so the 9 px readout keeps 4.5:1 contrast in both themes.
- Custom routes use `CUSTOM_ROUTE_OPTIONS` (speed 40, lookahead 40, no auto-wander); the demo loop keeps its original wander behaviour. The first stage click replaces the demo points, and fewer than two points leaves the walker parked at the placed point. "Reset to demo loop" restores the demo route.
- Zero new dependencies in phase 5; the runtime bundle is still react, react-dom and zustand. **Undo/redo is not built.**

## Decisions (phase 6)

- `src/core/firmware.ts` is a pure, DOM-free generator. It calls `validateVocabulary` before emitting anything, so an invalid or hostile vocabulary fails with a readable error instead of producing a half-plausible sketch. Output is deterministic.
- Realtime mode emits `DRV2605_MODE_REALTIME`, `setRealtimeValue(...)` per event, `delay(...)` for gaps, a zero after each event and at the end, and splits ramps into four integer steps that sum to the event duration.
- Effects mode uses a deliberately small ROM mapping (strong click, sharp click, soft bump, double click, strong buzz, buzz). Every effect line carries `// verify against TI DRV2605L datasheet`; ramps and long gaps carry a `TODO` instead of a guessed waveform.
- LRA/ERM selects library 6/1 with a datasheet TODO. Channel changes go through `selectChannel(...)`, whose stub carries `// TODO: map to your I2C multiplexer port or driver instance.`
- `FirmwareModal` is a native `<dialog>` loaded with `React.lazy(() => import('./FirmwareModal'))` (`FirmwareModal-*.js`, ~3.7 KB gzip). The lazy fallback is a fixed status chip, so loading a chunk cannot shift the document.
- Copy uses `navigator.clipboard.writeText`; on failure it reveals a focused, selected read-only textarea. The code block is a plain `<pre>` with no highlighting library.
- `SITE_URL` in `src/config.ts` feeds a small Vite `transformIndexHtml` plugin that writes title, description, canonical, Open Graph, Twitter card and light/dark `theme-color` tags. `scripts/og.mjs` captures `public/og.png` at 1200x630 from the built hero with reduced motion and a local-request guard.
- `docs/metrics.json` is written by `npm run gate` from real test/build/bundle/Lighthouse output. Lighthouse is now enforced at 95/95/95/90 and is skipped only when no Chrome/Chromium binary exists.
- Zero new dependencies in phase 6. The runtime bundle is still react, react-dom and zustand; Playwright, axe-core and Lighthouse remain dev-only.

## Verification gate (phase 6 additions)

- `scripts/firmware-syntax.test.mjs` writes eight sketches (default vocabulary x four mode/motor pairs, a ramp vocabulary, and hostile-but-valid patterns) and compiles each with `g++`/`clang++ -fsyntax-only` against stub Arduino headers. When neither compiler is on PATH it records `skipped` and the gate reports SKIPPED rather than passing silently.
- `scripts/phase6.mjs` asserts document structure (one h1, no heading jumps, one main, labelled regions, accessible control names, forward tab order), firmware modal lazy-chunk loading, mode/motor switching, copy success, clipboard failure fallback, Escape and focus return, axe light/dark with the modal open, 390 px layout and 44 px controls, CLS < 0.05, console hygiene and local-only requests.
- Gate step count is now 16 required steps plus one compiler-dependent skip.

## Verification gate (phase 6 measured)

| Check | Measured |
| --- | --- |
| Tests | 318 in 23 files |
| Initial JS | 84 KB gzip (limit 120) |
| Initial transfer | 89.76 KB (limit 200) |
| Lighthouse mobile | Performance 100, Accessibility 100, Best Practices 100, SEO 92 |
| Layout shift | CLS 0.000 |
| axe | 0 violations, light and dark |
| Firmware syntax | skipped: no `g++` or `clang++` on PATH |

## Verification gate (phase 5 additions)

- `scripts/check-budget.mjs` and `scripts/gate.mjs` now require and report the `PatternEditor-*.js` lazy chunk alongside the picker chunk.
- `scripts/phase5.mjs` (Playwright vs `vite preview`, dev-only) asserts the Phase 5 acceptance list: built-in duplicate-and-assign, live gap and over-length validation blocking Save, pointer drag/resize/snap on a 30 ms event, keyboard editing with aria-live, reload/share persistence, 12 waypoints plus a rejected 13th with a message, seeded random-route repeatability, custom-route cue sequence, wander and recovery, 2x timing, pause/reset, 390 px layout and 44 px hit areas, axe light/dark with the editor open and closed, and the editor chunk loading only on demand.
- The over-length case is injected through a Playwright-only `window.__wayfinderTest.openPattern` hook (installed only when `navigator.webdriver` is true). The clamped timeline cannot create a pattern past 1500 ms, but the editor must still show and block one; `normalizeForEditing` preserves such a draft until the first move snaps it back into range.
- `routeNotice` supplies the explicit "Route is full" message on a rejected 13th waypoint; it is cleared by add/clear/random/reset.
- Gate is now 13 steps + report-only Lighthouse.
- Phase 5 acceptance unit tests live in `src/core/editor.test.ts` and `src/core/routeBuilder.test.ts`: add/move/resize/delete/snap/clamp/id/duplicate/delete-with-reassign, every 4.3 rule pass and fail (including the 60 ms same-channel gap), deterministic seeded routes, 2–12 limits, bookends, and off-route nudges across 12+ geometries including the exact 20/50/135° boundaries.

## Decisions (phase 7)

- Deployment host is **Vercel** with the project at the domain root. No real URLs were supplied during the build, so `src/config.ts` uses `https://wayfinder-haptic-playground.vercel.app`, GitHub `kevinnguyen-design/wayfinder-haptic-playground` and LinkedIn `kevinnguyen-design`; replace them if the actual accounts differ. `NOTES.md` is the only place this assumption is recorded.
- `vercel.json` is intentionally small: Vite build/output plus immutable asset caching and baseline security headers. Vercel's Git integration performs the deployment; no token or deploy workflow is stored in the repo.
- `README.md` is generated only for its metrics region. `scripts/readme-metrics.mjs` renders `docs/metrics.json`; `npm run readme:metrics` writes the region and `--check` fails the gate when it drifts. No measured number is typed by hand.
- `scripts/record-demo.mjs` records a 390x844 hero clip to `docs/demo.webm` and prints an ffmpeg GIF command. ffmpeg is not on PATH on this machine, so the webm is kept and GIF conversion is skipped. The README keeps the marked GIF placeholder.
- `scripts/check-readme.mjs`, `scripts/check-honesty.mjs`, `scripts/check-deploy.mjs` and `scripts/verify-live.mjs` are dev-only. The first three run in the gate; `verify:live` takes an explicit URL and is not called by the gate.
- `public/robots.txt` and `public/sitemap.xml` point at `SITE_URL`. No analytics or tracking was added.
- The stage walker is an HTML overlay above the SVG, not an SVG node. Moving an SVG group every frame re-lays-out and repaints the whole grid; translating a promoted layer costs a transform write instead. The overlay is measured against the letterboxed SVG box so the dot still lands on the drawn route, and the coordinate readout refreshes at 5 Hz rather than every frame.

## Verification gate (phase 7 additions)

- Gate rows now include `readme` (headings, two marked placeholders, relative links, absolute-host allowlist, live-demo link), `honesty` (banned claims plus thesis/form-prototype wording), `deploy` (Vercel root base, required `dist` files, root-relative assets, canonical/OG/robots/sitemap and no third-party request hosts) and `readme-metrics` (README region equals `docs/metrics.json`).
- `npm run gate` checks the committed `docs/metrics.json` and does not rewrite it; `npm run gate -- --write-metrics` refreshes it deliberately. This keeps CI from churning the README when a slower runner returns a different Lighthouse score.
- The `lighthouse` row is the median of three runs. A single run on a shared runner swings by tens of points, and a threshold check on one sample was failing on noise rather than on the page; the thresholds (95/95/95/90) and the audited page are unchanged.
- `npm run verify:live -- <url>` checks load, console/network hygiene, cue changes, a `#v=` share round trip against `data-pattern-id`, the OG image response and document headers. It has only been run against `vite preview`; the deployed URL has not been contacted.
- Gate step count is now 20 required steps plus one compiler-dependent skip.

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
