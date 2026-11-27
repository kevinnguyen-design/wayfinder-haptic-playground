# Wayfinder Haptic Playground

Directions you feel, not see.

A thesis concept, made playable: screen-free pedestrian navigation split across two insoles and an armband. The browser demo drives a visual stage, synthesised audio and the Vibration API from the same haptic vocabulary, and exports Arduino C++ for a XIAO nRF52840 with a DRV2605L.

Full project narrative arrives in phase 7 (see `docs/brief.md`). Current scope is the Phase 6 acceptance pass.

## Commands

```sh
npm install
npm run dev
npm run gate      # lint, typecheck, tests, build, budgets, a11y, Lighthouse
npm run og        # rebuild and capture public/og.png at 1200x630
npm test
npm run lint
npm run typecheck
npm run build
```

## Measured quality bars

These are written by `npm run gate` into `docs/metrics.json` and were measured on 27 November 2026.

| Check | Result | Limit |
| --- | --- | --- |
| Tests | 318 passing in 23 files | — |
| Initial JS | 84 KB gzip | ≤ 120 KB |
| Initial transfer | 89.76 KB | ≤ 200 KB |
| Lighthouse mobile, Performance | 100 | ≥ 95 |
| Lighthouse mobile, Accessibility | 100 | ≥ 95 |
| Lighthouse mobile, Best Practices | 100 | ≥ 95 |
| Lighthouse mobile, SEO | 92 | ≥ 90 |
| Layout shift (CLS) | 0.000 | < 0.05 |
| axe violations, light and dark | 0 | 0 |
| Firmware syntax check | skipped: no `g++` or `clang++` on PATH | — |

Lazy chunks: `PatternPicker-*.js`, `PatternEditor-*.js` and `FirmwareModal-*.js` are absent from the initial load and checked by the budget gate.

## License

MIT
