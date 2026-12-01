# AGENTS: Technical Architecture & Development Guidelines

This document details **how** the simulator is engineered, structured, and maintained.

---

## 1. Architecture Overview

The simulator is a client-side, zero-build web application located entirely inside the `docs/` folder for immediate hosting on GitHub Pages (`colreg.navigart.net`).

```
├── package.json            # Version 0.1.0, scripts for start, test, test:browser, build, build:icons
├── server.js               # Zero-dependency local Node.js HTTP server & browser launcher
├── start.bat               # Windows 1-click launcher
├── scripts/
│   ├── build_bundle.js     # Standalone bundler for direct drive (file://) support
│   └── build_icons.js      # Renders PNG icons/favicon from docs/assets/icon.svg (Playwright, dev-time)
docs/
├── index.html              # Main application shell (Chartplotter & Sidebar layout)
├── styles.css              # MFD Day/Night theme & chartplotter control layout
├── test.html               # In-browser test runner
├── manifest.json           # PWA manifest for standalone installation
├── sw.js                   # Service worker: currently a self-purging pass-through (no caching)
├── AUDIT.md                # Advisory maritime & architecture audit report
├── assets/                 # Self-contained icons (icon.svg source + generated PNGs) and the README screenshot only
└── js/
    ├── app.js              # Application entry point & loop coordinator (ES Module)
    ├── bundle.js           # Standalone bundle for file:// fallback
    ├── engine/
    │   ├── geo.js          # Flat-earth nautical coordinate transformations & formatting
    │   ├── kinematics.js   # Ship movement, rate of turn, speed lag, profiles
    │   ├── cpa.js          # Continuous CPA/TCPA & vector calculation
    │   ├── sensors.js      # Radar return detection & AIS broadcast models
    │   ├── scenarios.js    # Presets: Odysseus Adriatic, Head-On, Crossing, Overtaking
    │   └── scenario.js     # ScenarioEngine: decoupled 10 Hz lifecycle, scaled simulated clock (simElapsedSec/simTimeMs)
    ├── ui/
    │   ├── compass.js      # Marine horizontal compass tape & lubber line
    │   ├── helm_track.js   # 360° continuous circular course selector dial
    │   ├── engine_levers.js# Dual-lever marine engine console (Gear F/N/R & RPM governor)
    │   ├── ppi.js          # Chartplotter canvas: graticule, yacht hull, AIS targets, EBL, VRM, trails
    │   ├── controls.js     # User interaction: compass, helm, throttle, display toggles, zoom
    │   └── arpa.js         # ARPA target data box for the selected target
    └── audio/
        └── alarm.js        # Web Audio API synthesized collision beeper
test/
├── test_engine.js          # Automated Node.js unit & integration tests
├── test_browser.js         # Playwright headless browser test suite (assertions + screenshots)
└── screenshots/            # Browser test output (git-ignored, created on demand)
```

---

## 2. Technical Guidelines

1. **Zero External Dependencies**:
   - Use standard HTML5 Canvas 2D and ES Modules.
   - Do not introduce npm build tools, bundlers, or frameworks that require compiling into `docs/`.
2. **Pure Mathematical Coordinate Conventions**:
   - Nautical coordinates: 000° is North (top in N.UP), angles increase clockwise (090° East, 180° South, 270° West).
   - Distances in Nautical Miles (1 NM = 1852 meters).
   - Speeds in Knots (1 knot = 1 NM/hour).
   - Time: 1:1 real-time simulation delta clock (`dt` in seconds) multiplied by the selected time scale (1x/2x/5x). The engine accumulates scaled time in `simElapsedSec`; the sidebar DATE/TIME is derived from the snapshot's `simTimeMs` (epoch 19 Feb 2022 12:32:03 UTC), never from the wall clock.
   - Collision alarm: `app.js` owns one rule for banner and beeper (`snapshot.hasDanger` and not muted). `ACK & MUTE 60s` sets `state.alarmMutedUntil` (wall-clock `performance.now()` + 60 s); `RESET` and scenario changes clear it. The `#alarm-banner` overlay lives inside `.chart-view-area` under the top-right HUD pills, not in the sidebar.
3. **PWA Compliance & Responsive Landscape**:
   - Manifest configured for `display: "standalone"`, `orientation: "landscape"`.
   - Layout scales to screen size in landscape mode; portrait orientation prompt alerts mobile users to rotate.
   - Service worker is currently a dev pass-through that unregisters itself and clears CacheStorage (`index.html` also purges registrations on load). Offline caching is a TODO; offline use today is via the `file://` bundle (`npm run build` regenerates `docs/js/bundle.js`, which must be rebuilt after any change under `docs/js/`).
   - GitHub Pages serves `docs/`; the custom domain `colreg.navigart.net` is set by `docs/CNAME` (the file Pages reads from the published folder) and the repo Pages settings.
   - `npm run test:browser` expects a server on `http://localhost:3000` (`npm start`) and writes its screenshots to the git-ignored `test/screenshots/`. Keep `docs/` free of test/scratch images; only assets the site or documentation uses belong in `docs/assets/`.
   - Icons are self-contained (no third-party requests): edit `docs/assets/icon.svg`, then run `npm run build:icons` and commit the regenerated PNGs. The SVG is full-bleed with its content inside the central circle so the same art serves as a maskable icon.
4. **Analytics (Google Tag Manager)**:
   - The only third-party script is the GTM container `GTM-5WJQTQDZ` (shared with the other navigart.net sites), injected by an inline snippet in the `<head>` of `docs/index.html`.
   - It is guarded by `location.hostname === 'colreg.navigart.net'`, so `localhost`, `file://` and Playwright runs never reach the real container (it feeds the maintainer's GA). `test/test_browser.js` asserts no `googletagmanager.com` / `google-analytics.com` request is made from localhost. Keep this guard when touching the snippet.
5. **Licensing & Attribution**:
   - Released under Creative Commons Attribution-NonCommercial 4.0 International (`CC BY-NC 4.0`).
   - In-app attribution link `© Navigart` must remain positioned on the chartplotter map (bottom-right corner, left of zoom controls) linking to `http://ahoy.navigart.net`.

---

## 3. Contribution Loop

Follow the loop defined in [GEMINI.md](GEMINI.md):
- Keep [SPEC.md](SPEC.md) updated with behavioral and pedagogical requirements.
- Keep [README.md](README.md) aligned with user-facing features.
- Keep [AGENTS.md](AGENTS.md) aligned with architectural implementations.
