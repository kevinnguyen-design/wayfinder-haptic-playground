# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary audience: recruiters and design peers evaluating Kevin's portfolio. They typically arrive from LinkedIn or GitHub on a phone and decide within about five seconds whether the work is worth exploring.

Secondary audience: builders and hardware-curious visitors who inspect the firmware export and thesis context.

Conceptual users of the Wayfinder system: sensory-sensitive pedestrians who need to navigate without screen or audio cues. They define the thesis problem and the meaning of the haptic vocabulary, not the direct visitor workflow of this web piece.

## Product Purpose

Wayfinder Haptic Playground is a public, static web app that lets anyone see, hear, and, on supported Android Chromium browsers, feel how a haptic navigation system communicates directions. Visitors can mix and match cues and patterns to design their own haptic vocabulary, try their own route, and export the same vocabulary as Arduino firmware.

It turns Kevin's senior thesis concept, Wayfinder, into something a visitor can experience in seconds rather than only read about. Success means a first-time visitor understands "directions you feel, not see" from the moving demo with zero clicks, then can explore, customize, share, and export the vocabulary without setup or an account.

## Positioning

Wayfinder splits navigation feedback across two worn devices: insoles carry direction and urgency, while an armband carries state and reassurance. Its guiding principle is that vibration should work like punctuation, not prose: short, distinct, learnable marks rather than continuous messages.

The playground makes that vocabulary tangible in a browser with no hardware, pairing a visual stage, synthesized audio, optional silent Vibration API output, and a reviewable firmware export from one shared vocabulary. The product is explicitly a thesis concept with form prototypes, not a finished or clinically validated navigation product.

## Operating Context

- Visitors open the site from LinkedIn, GitHub, or a portfolio link, most often on a phone in portrait orientation.
- The hero demo runs immediately with no onboarding, permission prompt, account, or cookie banner; sound stays off until the visitor taps "Hear it".
- The site is a single static page deployed on Vercel with no backend, analytics, third-party runtime requests, or network calls.
- Visitors may share a customized vocabulary through a `#v=` URL hash, import or export vocabulary JSON, and copy generated Arduino C++ for a Seeed Studio XIAO nRF52840 with a DRV2605L haptic driver.
- Local development and verification use the repository's npm scripts, including `npm run dev`, `npm test`, and `npm run gate`.
- The thesis hardware context is a XIAO nRF52840 (BLE, IMU) and DRV2605L, tested informally with about 10 people for sensitivity and comfort.

## Capabilities and Constraints

- Fixed channel model: left insole, right insole, and armband.
- Nine cues: start, continue, slight-left, slight-right, turn-left, turn-right, u-turn, off-route, and arrive.
- Built-in pattern library and four preset vocabularies: Wayfinder Default, Armband only (quiet), Insoles only (function first), and Echo (comfort layered on function).
- Pattern rules are design heuristics: patterns last at most 1500 ms, contain at most 8 events, use 20 to 600 ms event durations and 0.1 to 1 intensity, keep at least a 60 ms gap between consecutive events on the same channel, and contain at least one event.
- Similarity warnings use an explainable heuristic above 0.8 comparing channels, event count, and normalized durations and gaps. It is advice, never blocking, and is not described as scientific.
- The pattern editor is a touch-friendly lane timeline with 10 ms snapping, per-event intensity and shape controls, live validation, and playable previews.
- Route building supports 2 to 12 waypoints, start and arrive bookends, random routes, a wander-off-route control, speed options, and pause/resume.
- Sharing compresses and validates the vocabulary in the URL hash; the hash takes priority over `localStorage`, and invalid input silently falls back to the default without an error screen.
- The Vibration API is a silent bonus: it is used only where available, cannot control amplitude, and produces no warning or unsupported message elsewhere.
- Firmware export supports realtime and ROM-effects modes for the XIAO nRF52840 and DRV2605L, includes explicit review notes for uncertain effect, ramp, motor, and multiplexer behavior, and is a starting point rather than a tuned driver.
- Out of scope for v1: Web Bluetooth or hardware pairing, accounts, sync, backend, real maps, geolocation, speech or voice, native app, analytics, CMS, internationalization, onboarding flow, and dark patterns.
- Runtime dependencies are limited to React, React DOM, and Zustand. `src/core` is pure TypeScript with no DOM or React imports.
- Product facts that remain undecided or unverified are recorded rather than invented: hardware behavior is untested beyond prototypes, and no clinical or accessibility certification exists.

## Brand Commitments

- Name: Wayfinder. One-line promise: "Directions you feel, not see."
- Honest framing: "a thesis concept, made playable"; the project has form prototypes and informal testing, not a finished product.
- Voice: plain, confident, short. No hype, no "revolutionary" language, no invented statistics, quotes, or study results.
- Author credit: Kevin, with links to GitHub and LinkedIn and an MIT license.
- Never claim more than the concept's actual maturity, and never claim clinical validation or accessibility certification.

## Evidence on Hand

- `docs/brief.md` is the single source of truth for scope, content, design decisions, and quality bars.
- `README.md` documents the concept, design decisions, architecture, run commands, and known limitations, with a live demo link.
- `docs/metrics.json` holds measured test, bundle, Lighthouse, and acceptance results; the README metrics region is generated from it.
- `docs/demo.webm` is a raw 390x844 hero recording. The README's hero GIF and hardware board photo or video are still marked placeholders; no real board media is present in the repository.
- `public/og.png`, `public/favicon.svg`, `public/robots.txt`, and `public/sitemap.xml` are present.
- Automated unit, boundary, robustness, browser acceptance, accessibility, and performance checks exist in the repository.
- Only informal testing with about 10 people exists for the haptic patterns. There are no testimonials, customer stories, press mentions, benchmarks, clinical studies, or accessibility certifications. Future work must not fabricate them.
- The deployed URL has been configured and smoke-tested only against a local preview according to project notes; deployment availability has not been verified by this init pass.

## Product Principles

- Earn understanding in five seconds with zero clicks: a moving, self-explanatory demo carries the core idea before any interaction.
- Treat vibration as punctuation, not prose: short, distinct, learnable marks with deliberate gaps.
- Split comfort and function by device: insoles carry direction and urgency; the armband carries state and reassurance.
- Keep the demo zero-setup and local-only: static hosting, no accounts, no installs, no backend, and no third-party runtime requests.
- Be honest about maturity: show the working reference and its limits plainly, and never imply clinical validation or finished hardware.

## Accessibility & Inclusion

- Fully keyboard operable with visible focus, semantic controls and labels, and an `aria-live="polite"` caption line.
- Meaning is never conveyed by color alone; labels and icons accompany state.
- Honor `prefers-reduced-motion` by replacing expanding rings with simple opacity changes.
- Sound is opt-in and never auto-unmutes.
- Target WCAG AA contrast in light and dark themes, and touch targets of at least 44 by 44 pixels.
- Design mobile portrait first, starting at 390 pixels wide, then scale up.
