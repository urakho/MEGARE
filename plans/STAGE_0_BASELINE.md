# Stage 0 reference for the Vue migration

**Decision** — [Tasks 0.1–0.6](VUE_MIGRATION_PLAN.md#stage-0) have local evidence. Keep 0.7 open until physical phone checks and owner approval of the performance limits. This is a local comparison build. The original developer tools are present for measurement. Do not deploy it.

## Reproduce the starting point

The measurements and screenshots below describe the original stage 0 comparison before the rebase. The current runtime includes the changes from `cf7733c` (menu art, news and the information dialog). See the post-rebase verification at the end of this record.

- On 2026-12-20 the working tree on `megration-vue` was clean at `b7a408f` before stage 0. `git diff --exit-code 0dcf409 b7a408f -- index.html style.css src music pictures tests` found no differences. The [inventory](../docs/ARCHITECTURE.md#how-modular-is-the-game) and [script order](../docs/ARCHITECTURE.md#loading-and-initialization) still apply. Git preserves the original entry, assets and tests at `b7a408f`. Use a separate checkout for the original test failure.
- For the comparison build use this record's revision with the [package manifest](../package.json), [lockfile](../package-lock.json), [Vite config](../vite.config.mjs) and [test-only fix](../tests/combat-targets.test.js). No changes to the HTML, CSS, game scripts, music or pictures. No GitHub Pages or Render action.
- Windows NT 10.0.26300 x64, Node 24.24.0, npm 11.21.1, Vite 8.4.4, @vitejs/plugin-vue 6.1.2, Vue 3.5.48 and Vue Router 5.7.6. The Vue mount and development flag belong to stage 1.
- Run `npm ci`, `npm test` and `npm run build` from the root. Check both [local servers](../docs/DEVELOPMENT.md#run-the-game). The smoke checks used `-- --host 127.0.0.1 --port 4317 --strictPort` for `npm run dev` and port 4318 for `npm run preview`. Both loaded the same 24 deferred URLs in source order, reached the menu, started Solo and returned through pause without request or script errors on that path. All 145 copied scripts and resource files matched the originals byte for byte. The build excludes `profile-avatar-art.js`.
- Browser checks used isolated headless Chrome 159.0.8154.108 on Windows, driven locally with temporary Playwright Core 1.66.1. No project UI test dependency. All captures and timings used Vite preview at `http://127.0.0.1:<port>/`, base `/`. The ports were 4273 for journeys, 4217 for frame runs and 4274 for launch and lifetime runs.

### Q1 regression results

Run `git ls-files --eol src/physics.js tests/combat-targets.test.js`, `node --test tests/combat-targets.test.js` and `node --test tests/*.test.js`. The last command is also `npm test`.

| Checkout | Focused passes | Full passes | Failures |
| --- | ---: | ---: | --- |
| Original, `i/lf w/crlf` for physics | 1 of 116 in full run | 294/409 | 115 in `makeBattle` source extraction |
| LF clone, `core.autocrlf=false` | 116/116 | 409/409 | 0 |
| CRLF clone, `core.autocrlf=true` | 116/116 | 409/409 | 0 |

Two separate local clones of `b7a408f` received only the amended test file in the corresponding checkout format. Git reported `w/lf` and `w/crlf` respectively. The harness normalizes CRLF in the string read from `physics.js` before locating the literal multiline marker. No external preprocessing of the game and no assertion changes. This is historical evidence. The later [repository LF policy](../docs/DEVELOPMENT.md#line-endings) removed the temporary source-read normalization and the requirement for a second checkout.

## Synthetic data and expected results

Use [stage0.json](../tests/fixtures/stage0.json) with an empty browser profile per scenario. Seed one named object before startup. Store string values verbatim and JSON-encode any top-level array or object once. For manual checks in a disposable profile, use the Storage panel on the local origin and reload after seeding. Never overwrite player data. The preview build excludes test files.

| Input | Check |
| --- | --- |
| `fresh` | Empty storage. Reach the menu with default controls and a playable normal tank. |
| `legacy` | Startup accepts flat keys without a slot list. Keep 731 coins, 100 total trophies, 12 on `normal`, the mini container, `ice` unlock and zero volume. Use a fresh copy per result. |
| `profiles` | Alpha and Beta each have 200 coins, 40 tokens and 400 trophies. Alpha has `ice`, selects `normal`, tracks indices 0 and 1 with later rewards pending and queues a string mini plus a typed bronze container. Beta selects `machinegun` with no claims or queue. Check distinct backgrounds, zero volume and the shared empty `Draft`. |
| `historical` | Old title `ai` and its unlock became `kvant`. The other unlock survived. Keep old offer data available for refresh tests. `trophyChoice_1000` and `tankChromatic_ice` stayed at origin level. Their ownership remains a stage 2 decision. |
| `invalidFiles` | Import each string verbatim as a separate `.meg` file. Broken JSON, unknown version and dangling trigger left `me_maps` absent. |
| `legacyMap` | Import the serialized object. Observed forest fallback, two units, removal of the neutral and its trigger, two separate victory lines. |
| [stage0.meg](../tests/fixtures/stage0.meg) | Import through the editor. The 1800 × 1100 forest scenario starts with 12 enemies and 12 allies. A wall shields the idle player. Slot 2 changes the first ally's label after five seconds. Slot 3 is disabled. |
| Failed writes | Run `node --test --test-name-pattern="storage failure" tests/bug-fixes.test.js`. The [existing storage mocks](../tests/bug-fixes.test.js) reject writes. Trigger and map settings forms must remain open. This covers editor failure handling only. |

### Reference journeys

The [23 captures](stage0/) use synthetic saves. Compare state, controls and layout. Random covers, maps, rewards and bot positions can vary.

| Route | Captures and observations |
| --- | --- |
| Start and configure | [Menu exhibition](stage0/menu.jpg), [settings](stage0/settings.jpg), [mode picker](stage0/modes.jpg). |
| Change slot | [Profiles](stage0/profiles.jpg) → [Beta](stage0/switched.jpg). Observed `normal` → `machinegun`, queue of two → empty, 200 coins and 400 trophies unchanged, volume still zero. |
| Generated battle | [Solo](stage0/single.jpg), [team](stage0/team.jpg), [duel](stage0/duel.jpg), [one versus all](stage0/onevsall.jpg), [boss](stage0/bossfight.jpg). Each entered `playing` with its own mode ID. |
| Preview a vehicle | [Gallery](stage0/gallery.jpg) → [normal tank](stage0/vehicle.jpg) → [trial](stage0/trial.jpg) or [training](stage0/training.jpg). |
| Pause and settlement | Escape → [pause](stage0/pause.jpg) → restart. Compare [win](stage0/win.jpg), [defeat](stage0/loss.jpg) and [shop](stage0/shop.jpg) against the balances below. |
| Custom map | [Editor](stage0/editor.jpg) → [custom](stage0/custom.jpg) after import. |
| Emulated touch | Set `settingMobile=true`. Open [My Maps](stage0/mobile-maps.jpg), start the saved map in [portrait](stage0/mobile-portrait.jpg) at 390 × 844, then [landscape](stage0/mobile-landscape.jpg) at 844 × 390. Two simultaneous touches set `KeyD` and `Space`. Cancelling cleared both. The world stayed 1800 × 1100. |

For repeatable Solo results, the browser checks set the terminal conditions in memory and let the original game settle and save. Wins removed remaining enemies. The normal win used 40 seconds elapsed and half starting HP. The fast win followed a restart. Defeats set player HP to zero and `alive` to false. These are settlement checks. They do not measure full-match difficulty.

| Scenario | Coins | Tokens | Total trophies | Normal tank trophies |
| --- | ---: | ---: | ---: | ---: |
| Buy one mini container and open it, fresh save seeded with 200 coins and 40 tokens | 200 → 220 | 40 → 30 | 0 → 0 | absent → absent |
| Normal Solo victory | 731 → 731 | 0 → 10 | 100 → 105 | 12 → 17 |
| Fast Solo victory | 731 → 731 | 0 → 10 | 100 → 107 | 12 → 19 |
| Defeat at league floor | 731 → 731 | 0 → 0 | 100 → 100 | 12 → 11 |
| Defeat with `legacy` overridden to 125 trophies and `tankClaimedRewards="[14]"` | 731 → 731 | 0 → 0 | 125 → 125 | 12 → 11 |

The mini price is 10 tokens. The 20 coins were the observed random drop.

### Existing reloads and defects

- Switching to Beta navigated to `?_p=…`. Creation and deletion also replace the document. Enter on results and training exit use `maybeReload`, which consults `settingOffline`. See [transition paths](../docs/ARCHITECTURE.md#screen-transitions-and-side-effects). Recheck these separately when adopting SPA navigation.
- In both local servers, open the editor, move onto its canvas and leave it. [mapeditor.js](../src/mapeditor.js) line 1291 assigns to undeclared `routeHover` in strict mode. Chrome reported a ReferenceError before coordinate reset and redraw. Import and custom launch still worked. Keep the defect separate from expected behavior. The stage 0 build leaves gameplay untouched.

## Q2 desktop measurements

Core i7-14700HX, 28 logical processors, 31.73 GiB RAM, GeForce RTX 4070 Laptop GPU, ANGLE D3D11. Chrome headless at 1280 × 720, DPR 1, mouse and keyboard, no imposed CPU or network throttling. Foreground page, local loopback, default normal tank, effects enabled, immersion, touch and offline settings off. Start with empty storage and set `settingMusicVolume` to `0` before navigation. Generated content remains random.

### Startup and transfer

[Raw launch and lifetime samples](stage0/timings.json). Five new browser contexts each navigated twice, cold then warm in the same tab. The browser process and server stayed running. Measure navigation start to the loading screen becoming hidden after the first rendered frame. Click Start, then time the Solo click in the capture phase to the next hidden transition with `gameState === 'playing'`. Use a MutationObserver on `#gameLoading`. Times approximate interactive readiness and exclude physical display latency.

| Median of five | Menu, ms | Solo, ms | Bytes through menu | Cumulative bytes through battle |
| --- | ---: | ---: | ---: | ---: |
| Cold | 507.7 | 24.1 | 737,602 | 11,315,991 |
| Warm | 374.0 | 22.9 | 8,100 | 10,616,038 |

Sum `transferSize` of navigation and resource entries completed by each timestamp. This includes response overhead and excludes requests still in flight. Cache hits, variable art and audio loading affect the totals. The first cold sample took 2,674 ms to menu and 427 ms to battle. It is retained. Never use these byte counts as the offline footprint.

### Frame pacing

[Raw runs and nested JS phase counters](stage0/frames.json). Load the map under `me_maps` keyed by its name. Use one browser context, navigate anew for each run and wait one second after readiness. Run the menu exhibition three times, then the saved map three times. Leave the player idle. Each observation lasted 60 seconds. All custom runs ended with 12 enemies and 12 allies.

| Scene | p95 intervals per run, ms | Median p95, ms | Estimated missed 60 Hz intervals | Mean render per run, ms | Mean update per run, ms |
| --- | --- | ---: | --- | --- | --- |
| Menu | 5.2 / 8.2 / 8.1 | 8.1 | 45 / 20 / 5 | 1.26 / 1.72 / 1.56 | Outside profiler |
| Custom | 4.5 / 4.3 / 4.4 | 4.4 | 0 / 0 / 0 | 1.42 / 1.21 / 1.09 | 0.97 / 0.86 / 0.91 |

Use [the built-in profiler](../docs/DEVELOPMENT.md#performance-diagnosis) around each run. Enemy AI, ally AI and physics are nested in update. Peak menu render reached 152.4 ms despite the low median p95. Sampling uses animation callbacks. It cannot establish how many frames reached the panel. A separate Chrome DevTools timeline across reload, menu, Solo and defeat recorded 1,133 DrawFrame events, 235 DroppedFrame events, 52 ResourceFinish events and 1,205 UpdateCounters events. That shorter trace includes transitions and tracing overhead. Keep it separate from the six steady runs.

To reproduce the callback measurements in a foreground page, run this snippet in the browser inspector after the one-second wait. Discard interrupted or background runs. Record the actual refresh setting alongside each result.

```js
(() => {
    const intervals = [];
    const start = performance.now();
    let previous = start;
    window.startGamePerformanceProfile();
    requestAnimationFrame(function sample(now) {
        if (now > previous) intervals.push(now - previous);
        previous = now;
        if (now - start < 60000) return requestAnimationFrame(sample);
        const phases = window.stopGamePerformanceProfile();
        intervals.sort((a, b) => a - b);
        const p95 = intervals[Math.ceil(intervals.length * 0.95) - 1];
        const missed = intervals.reduce((n, ms) => n + Math.max(0, Math.round(ms * 60 / 1000) - 1), 0);
        console.log({ frames: intervals.length, p95, missed, phases });
    });
})();
```

### Resource lifetime

Repeat menu → Solo → Escape → restart → Escape → menu → gallery → close ten times. At each checkpoint wait 700 ms, request garbage collection and read Chrome DevTools Performance metrics. Track requested animation callbacks until execution or cancellation. The single pending callback was `gameLoop` at each checkpoint.

| Cycles | JS heap used, bytes | JS event listeners | DOM nodes | Documents |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 5,149,188 | 245 | 3,227 | 6 |
| 1 | 6,964,516 | 258 | 3,241 | 6 |
| 5 | 7,708,816 | 258 | 3,261 | 6 |
| 10 | 8,719,252 | 258 | 3,277 | 6 |

Listeners stabilized after first use. Heap and node counts continued to rise. Inspect retained objects on a longer repeat before attributing the change to a leak. These counters exclude GPU allocations and cannot rule out retained sessions or timers.

## Device matrix

Use the following as minimum test targets, pending verification. The [Vite build target](https://vite.dev/config/build-options.html#build-target) sets a syntax baseline for bundled code. Classic scripts are copied unchanged. Verify Canvas 2D, animation callbacks, audio unlock, localStorage, FileReader, Blob downloads and touch input directly. Check secure-context APIs, service workers and Cache Storage during the later installation and offline stages.

| Target | Proposed floor and rationale | Evidence still needed |
| --- | --- | --- |
| Desktop | Windows 10 with Chrome or Edge 111+, matching the Chromium build floor. | Only the Windows Chrome configuration above was measured. Check the lowest supported configuration before claiming support. |
| iPhone | iOS 17 with Safari 17+. This exceeds the build floor of 16.4 and includes [WebKit storage estimation and persistence](https://webkit.org/blog/14445/webkit-features-in-safari-17-0/). | Physical Safari, portrait and landscape. Record exact model, OS and browser build. |
| Android | Android 10+ with current Chrome, at least 111. Use the [Chrome OS requirements for Android](https://support.google.com/chrome/answer/95346?co=GENIE.Platform%3DAndroid&hl=en) and the Vite floor together. | Physical Chrome, both orientations. Record exact model, OS and browser build. |
| Lower-end phone | Proposed [Redmi A2](https://www.mi.com/global/product/redmi-a2/specs/) with 2 GB RAM, 32 GB storage and Android 12 Go Edition, or a comparable device. | No physical handset available for this run. Record the actual model, available storage and refresh rate before accepting the row. |

### Limits and remaining work

The following are **proposals for this desktop only**. The [specification](VUE_MIGRATION_SPEC.md#7-quality-and-sign-off) requires owner approval after measurement. Avoid transferring desktop numbers to phones.

| Metric | Proposed comparison limit under the same conditions |
| --- | --- |
| Median cold / warm menu | 610 / 450 ms, about 20% allowance |
| Median cold / warm Solo launch | 30 / 28 ms, about 20% allowance rounded up |
| Median transfer through menu | Baseline plus 200 KiB per cache state for the initial Vue UI |
| Median transfer through battle | Baseline plus 5% per cache state |
| Median p95, menu / custom | 9 / 5 ms, approximately 10% allowance rounded up |
| After 10 cycles | At most 10 MiB JS heap, one game loop, no accumulating listeners or preview callbacks after warm-up |

1. Use a trusted test network and an isolated browser profile on each phone. Serve the same build with `npm run preview -- --host <LAN-IP>` and open its printed address. Stop the server after testing. Local HTTP covers stage 0 gameplay. Use the approved HTTPS preview later for installation.
2. Enable touch controls, set volume to zero and import [the map](../tests/fixtures/stage0.meg) through My Maps. Repeat the launch, frame and lifetime procedures above. Keep network, cache, power settings and orientation consistent within each comparison. Repeat touch, rotation and cancellation in both orientations.
3. Record model, OS/browser build, viewport, DPR, input, network, orientation, revision and samples per device. Use remote inspection for timing and memory. If a counter is unavailable, mark it unavailable and check for repeated actions, growing preview work or extra callbacks. Do not substitute emulation for phone results.
4. Set absolute limits and tolerances from each device's measurements, then record the owner's decision here before closing 0.7. Offline preparation and two-version storage usage require the stage 7 worker and remain unmeasured. No release or rollback has been attempted.

## Post-rebase verification

On 2026-12-20, the migration branch was rebased onto `cf7733c` (Update menu icons and game information). The nine migration commits were replayed. Conflicts in the architecture and project documentation were reconciled with the updated runtime. Git comparison confirmed that the entry, styles, game scripts, artwork and music now match `main` exactly. The toolchain, test harness, fixtures, existing captures and cache configuration match the earlier migration branch.

- Node 24.24.0 local suite: 409 passed, zero failed. Vite build succeeded. All 24 script URLs retained their order and all 150 copied scripts and resources matched their originals byte for byte.
- Chrome dev and preview: the new action and sidebar sprites, all three favicon files, information dialog, 3.82 news, Solo launch and return through pause passed without request or script errors.
- The preview journeys repeated all eight modes, profile switching, container purchase, fast victory, defeat at the league floor, map imports, custom battle and emulated touch controls. The existing editor mouseleave `routeHover` error was reproduced.
- HTTP headers remained `Cache-Control: no-store` on the entry, JavaScript, CSS and audio, including partial audio responses. Both default local ports stopped serving pages after shutdown. Epic Eco's existing build then opened successfully on port 4173 in the same isolated Chrome context. No service worker or Cache Storage entries were created by MEGARE.

The historical screenshots and full performance measurements remain associated with the original stage 0 revision. The new menu has changed visually. Full performance runs and physical device checks remain part of the pending Q2 sign-off.
