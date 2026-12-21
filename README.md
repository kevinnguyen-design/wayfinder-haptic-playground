# Wayfinder

**Directions you feel, not see.**

[Open the live demo](https://wayfinder-haptic-playground.vercel.app/)

<!-- TODO: GIF -->
_Replace this placeholder with a short GIF of the hero. `npm run demo` records `docs/demo.webm` and prints the ffmpeg command for the GIF. Raw recording: [docs/demo.webm](docs/demo.webm)._

## What this is

Wayfinder is a thesis concept: screen-free pedestrian navigation explored through form prototypes, with this browser playground as the working reference. Two insoles carry direction, an armband carries state, and one haptic vocabulary drives the visual stage, synthesised audio and an Arduino export for a XIAO nRF52840 with a DRV2605L.

## Try this

1. Watch the demo loop for one cue, then tap **Hear it** to hear the same cue as sound.
2. Scroll to **Cues and patterns**, open a cue's pattern picker and assign a different pattern. The hero plays the new pattern the next time that cue appears.
3. Tap **Share my vocabulary**, then open the copied `#v=` link in a fresh tab. The assignments come back exactly.

## Design decisions

I split the body into two devices because comfort and function pull in opposite directions. Insoles are already worn and leave both hands free, so they carry direction: a tick on the left or right insole means the next turn. The armband is easier to notice through a sleeve and better at slower, whole-state messages, so it carries start, continue, off-route and arrive. Directional events stay local to a foot; state changes stay on the wrist.

Vibration is punctuation, not a language. A cue is a short phrase with a gap, not a continuous buzz, and the gap is what makes two events feel like two decisions instead of one long smear. The editor enforces the same spacing rules that the hardware export uses.

I did not build Bluetooth. Pairing, permissions and a second screen would break the zero-setup demo, and the point of the web piece is that a visitor can feel the idea in a browser without owning hardware. The firmware export is the bridge: it turns the same vocabulary into reviewable Arduino C++ for a XIAO nRF52840 and a DRV2605L.

The Vibration API is only a bonus. It works on Chromium on Android, it is on/off rather than amplitude, and it does nothing elsewhere. The visual and audio adapters carry the demo; vibration stays silent when unavailable, with no warning and no "unsupported" message.

## From web to hardware

**Copy as firmware** in the export dialog emits Arduino C++ for a XIAO nRF52840 driving a DRV2605L over I2C. Realtime mode writes an amplitude per event; effects mode maps to a small ROM set. Channel changes go through a stub for your own multiplexer, and ramp or effect lines carry explicit review notes where the datasheet should decide the waveform. Read it before flashing; it is a starting point, not a tuned driver. CI compiles every generated sketch against stub Arduino headers, which catches C++ syntax errors but does not prove hardware behaviour.

<!-- TODO: board photo or video -->
_Replace this placeholder with a photo or short video of the XIAO nRF52840 and DRV2605L prototype._

## How it's built

```mermaid
flowchart LR
  UI[React UI] --> STORE[zustand store]
  STORE --> CORE[core: cues, route, validate, codec, firmware]
  CORE --> VIS[visual adapter]
  CORE --> AUD[audio adapter]
  CORE --> VIB[vibration adapter]
  CORE --> FW[firmware export]
```

`src/core` is pure TypeScript with no DOM or React imports, enforced by `scripts/check-boundaries.mjs`. The UI and adapters depend on it; it never depends on them. Vitest covers the cue engine, route runner, validation, similarity, codec and firmware output. Playwright acceptance suites drive the built app for vocabulary, editor, firmware, accessibility and layout behaviour.

The numbers below are generated from `docs/metrics.json` by `npm run readme:metrics`; the gate fails if this region drifts from the measured file.

<!-- metrics:start -->
| Check | Measured |
| --- | --- |
| Tests | 320 passing in 23 files |
| Initial JS | 85.75 KB gzip |
| Initial transfer | 107.57 KB |
| Lighthouse mobile: Performance | 100 |
| Lighthouse mobile: Accessibility | 100 |
| Lighthouse mobile: Best Practices | 100 |
| Lighthouse mobile: SEO | 100 |
| Firmware syntax check | skipped: no g++ or clang++ on PATH |
| Phase 6 browser acceptance | 12/12 assertions passed |
<!-- metrics:end -->

## Known limitations

- **Vibration API support.** Haptics work only in Chromium-based browsers on Android, and the API sets on/off durations rather than amplitude. iOS Safari and desktop browsers get the visual and audio demo with no error message.
- **Patterns are design heuristics.** I tested them informally with about 10 people. That is not a study, and I make no clinical or accessibility-certification claim.
- **Firmware export needs review before flashing.** The DRV2605L effect and ramp mapping, the LRA/ERM library choice and the channel multiplexer are deliberately left for the hardware build to confirm.
- **No Bluetooth, maps, geolocation, accounts or backend.** Those are out of scope, not missing features.

## Run, test, build

```sh
npm install
npm run dev
npm test
npm run lint
npm run typecheck
npm run build
npm run preview
npm run gate
npm run demo
npm run readme:metrics
npm run verify:live -- <url>
```

`npm run gate` runs lint, typecheck, tests, build, budgets, the no-network and boundary checks, the browser acceptance suites, the README/honesty/deploy checks and Lighthouse. It checks the committed `docs/metrics.json`; `npm run gate -- --write-metrics` refreshes that snapshot. `npm run verify:live -- <url>` is the post-deploy smoke test; run it only after the URL is live.

## License

MIT. See [LICENSE](LICENSE).

Made by Kevin. [GitHub](https://github.com/kevinnguyen-design/wayfinder-haptic-playground) · [LinkedIn](https://www.linkedin.com/in/kevinnguyen-design)
