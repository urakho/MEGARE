# MEGARE migration plan for Vue 3, SPA and PWA

**Status** — Approved implementation sequence. Decisions D1–D8 are resolved in the [technical specification](VUE_MIGRATION_SPEC.md#2-approved-decisions-and-remaining-details). Stage 1 passed local verification. Stage 0 device measurements and approval of performance limits remain open under 0.7. The numbers below match the [roadmap](../docs/ROADMAP.md). A checked item means its evidence has been recorded for a specific revision.

## How to execute the plan

Use small, independently reviewable changes. Run the game locally through `npm run dev` or `npm run preview`; direct-file launch is retired (D2). The old game and its GitHub Pages site stay in `main`; this migration branch does not build, deploy or depend on GitHub Pages (D7). Render builds from the repository root and deploys are manual from the EpicVales Studio account. Keep release actions separate from local implementation and preview checks.

| Order | Input | Output | Depends on |
| --- | --- | --- | --- |
| [0](#stage-0) | Current branch, hardware and test corpus | Local npm toolchain, reproducible reference results and selected targets | None |
| [1](#stage-1) | Original entry and approved toolchain | Production build with Vue news pilot | 0 |
| [2](#stage-2) | Legacy saves and maps | Tested export, restore and isolated storage operations | 0, can start alongside 1 |
| [3](#stage-3) | Pilot and storage boundary | Explicit session lifecycle and one-time settlement | 1 and 2 |
| [4](#stage-4) | Session and UI contracts | Complete Vue SPA | 3 |
| [5](#stage-5) | Tested SPA and local backup | Verified release on the approved HTTPS origin | 4, previews possible after 1 |
| [6](#stage-6) | Stable origin, icons and supported phones | Installable web app | 5 |
| [7](#stage-7) | Installed build and measured asset inventory | Offline release with tested updates and recovery | 6 |

Run the relevant [regressions](../docs/DEVELOPMENT.md#tests) after each change, then the full suite and affected browser scenarios at each stage exit. From stage 1 onward check production output as well as development mode. Record only synthetic or anonymized evidence. Preserve existing test artifacts. If a stage fails, keep the previous accepted build available and resolve the failure before dependent work proceeds.

### Proposed file boundaries

The paths below are suggestions for the implementation branch. Create files only when their first caller moves. Keep the existing source paths until their dependencies and tests can move with them.

| First use | Proposed destination | Responsibility |
| --- | --- | --- |
| 1 | `src/app.js`, `src/router.js`, `src/ui/NewsDialog.vue` | Mount the pilot with Vue Router and own news interactions. Leave the existing `src/main.js` entry responsibilities intact initially. |
| 2 | `src/saves.js`, `src/backup.js`, `src/map-validation.js`, `classic-scripts.mjs` | Own storage, portable files, shared map rules and the ordered classic script list respectively. Coordinate startup in `src/app.js`. |
| 3 | `src/session.js`, `src/results.js` | Control startup, teardown and [session transitions](VUE_MIGRATION_SPEC.md#session-transitions). Settle a battle once, independently of presentation. |
| 4 | `src/App.vue`, `src/ui/` | Expand the pilot into a persistent root and migrate each screen onto the router introduced in stage 1. Keep combat simulation and Canvas rendering in JavaScript. |
| 6–7 | `manifest.webmanifest`, `sw.js` at the deployment base | Emit the app identity and worker in separate stages. Generate asset revisions from the built output. |

## Developer and test module registry

Registry required by D4. Line numbers and identifiers refer to `0dcf409`; confirm them in 1.3 before moving anything. Each item currently uses a hand-edited constant. Replace those with one development build flag: enabled in `npm run dev` and in a test/beta build, absent from the clean `npm run build` release output. The test/beta build is the one that may expose the maintenance panel, profiler and admin console.

| Module | Current location and trigger | Planned handling |
| --- | --- | --- |
| Developer command console | [src/admin.js](../src/admin.js) with `ADMIN_ENABLED = 'on'`; markup `#commandModal` and `#helpModal` in [index.html](../index.html); element lookups and close calls in [src/main.js](../src/main.js) (~35, ~2218). Commands include `/god`, `/cash`, `/chips`, `/crystal`, `/scrap`, `/trophy`, `/tank`, `/icons`, `/cosmetics`, `/clear`, `/uncoin`, `/ungem`, `/unpart`, `/aid` and `/meg on`, which calls `localStorage.clear()`. | Development builds only behind the flag. Omit the script, dialogs and wiring from `dist/`. Keep [admin-tank.test.js](../tests/admin-tank.test.js) aligned. |
| Console entry gestures | [src/main.js](../src/main.js) (~1351–1418): `adminShortcutKeys` (A, D, M, I, N), five title taps, `canOpenAdminCommands`, `openAdminCommands` and the command-input guard inside the shared `window.onkeydown`. | Remove together with the console. Preserve ordinary keys — movement, Space, arrows, wheel, Escape, Alt+V and F5 — in the game input path. |
| `godMode` state | Declared in [src/main.js](../src/main.js) (~118), read in `main.js` (~2249, ~2546), [src/mode-map.js](../src/mode-map.js) (~441) and [src/physics.js](../src/physics.js) (~6, ~3107, ~3119). Reachable only through `/god`. | Remove with the console or keep a constant false in production. Never leave an enabled path in `dist/`. |
| Maintenance mode | [src/pause-menu.js](../src/pause-menu.js) (~126–330): `MAINTENANCE_MODE = 'off'`, `maintenanceBypassTime` key, `window.clearMaintenanceBypass`, injected wrench button and admin code panel, `showMaintenance()` replacing the `#mainMenu` markup. | Available in the development/beta build behind the flag; absent from the clean release build. When off it already removes a leftover bypass key. |
| Game performance profiler | [src/main.js](../src/main.js) (~1669–1696): `window.startGamePerformanceProfile`, `window.stopGamePerformanceProfile`, `_measureGamePhase`; call sites in `main.js` (~6096–6106, ~6641, ~6660). | Development instrumentation needed for stage 0 and Q2. Available in the development/beta build behind the flag together with its console command; absent from the release build. |
| AI debug drawing | `SHOW_AI_DEBUG = false` in [src/main.js](../src/main.js) (~105); `drawDebugLines` in [src/bot.js](../src/bot.js) (~775–787) reads an undeclared `debugLines`; call in [src/tanks.js](../src/tanks.js) (~9448). | Dead disabled path that would throw if enabled. Remove as cleanup or rebuild behind the flag; do not enable as is. |
| Promo codes | [src/main.js](../src/main.js) (~3035–3094): `_PROMO_CODES` and the promo UI. | Player-facing content, not developer tooling. Keep in production. |
| Test and working artifacts | `tests/` (including browser profiles and temporary captures), `plans/`, `docs/`, `.agents/`, `.github/`. | Never part of the published build. |

## Stage 0

### Establish the toolchain and a reference before changing the application

See the [stage 0 record](STAGE_0_BASELINE.md) for revisions, test runs, fixtures, screenshots, desktop measurements and remaining checks.

**Scope** — [index.html](../index.html), [style.css](../style.css), [src/](../src/), [tests/](../tests/) and the [current architecture](../docs/ARCHITECTURE.md). Keep the game, deployment and save formats unchanged.

- [x] **0.1 Add the local toolchain first.** Per D1 and D2 add `package.json`, a lockfile, a module-format Vite config (for example `vite.config.mjs`), the Vue plugin, Vue and Vue Router dependencies, and `dev`, `preview`, `test` and `build` scripts. Keep CommonJS test loading intact. Ignore `dist/`. Serve the unchanged classic page through `npm run dev` and `npm run preview`; retire direct-file launch and record the commands for [Development](../docs/DEVELOPMENT.md). Record the exact Node, npm and dependency versions.
- [x] **0.2 Record the starting point.** Capture revision, local modifications, Node version, OS, browser, base URL, enabled settings and script order. Repeat the inventory if runtime files changed since `0dcf409`. Keep a reproducible copy of the original entry and assets; the old game stays in `main` and this branch does not deploy to GitHub Pages.
- [x] **0.3 Reproduce the test baseline.** Run `node --test tests/*.test.js` and `git ls-files --eol src/physics.js`. Compare failures with the [documented CRLF issue](../docs/DEVELOPMENT.md#tests). Investigate any new failures separately.
- [x] **0.4 Make the harness portable.** In [combat-targets.test.js](../tests/combat-targets.test.js), normalize line endings at the source-read boundary or remove the fragile multiline marker. Keep the game file and behavioral assertions unchanged. Run the focused file and complete suite against LF and CRLF checkouts. The in-memory diagnostic is insufficient for acceptance.
- [x] **0.5 Prepare fixtures.** Capture a fresh profile, legacy flat save, two equal-balance profiles with different unlocks, pending claims, queued containers, historical cosmetics and settings including volume zero. Prepare an empty map draft, a valid v1 scenario with allies and timers, a legacy map, malformed files and a simulated write failure. Never use a player's real profile for destructive cases.
- [x] **0.6 Record reference journeys.** Capture screenshots or short recordings for menu exhibition, settings, profile change, vehicle previews, each mode, pause, result, shop and editor. Record before/after save values for purchases, wins and loss floors. Include touch controls and the saved-map view. Note current reloads and known defects separately from intended behavior.
- [ ] **0.7 Establish the device and performance matrix.** Apply D3 using the [measurement protocol](VUE_MIGRATION_SPEC.md#7-quality-and-sign-off). Record minimum OS/browser versions from the required features and one lower-end phone. Use `startGamePerformanceProfile` and `stopGamePerformanceProfile` for nested JS phases and browser traces for frames, network and memory. Set limits per device and record unavailable metrics.

**Exit** — Q1–Q2. The unchanged page runs from `npm run dev` and `npm run preview`. The original 409 cases are accounted for, including the 115 sensitive to checkout format. Both full runs pass without preprocessing outside the test harness. Fixture expectations, supported targets and measurement limits are recorded.

**Rollback** — Undo the toolchain or the test-harness change if it affects the extracted behavior. Keep the baseline evidence and reproduce on a clean checkout before moving on.

## Stage 1

### Build the existing game and migrate one dialog

**Scope** — Entry HTML, global CSS, [news.js](../src/news.js), [ui-icons.js](../src/ui-icons.js), [main.js](../src/main.js), [admin.js](../src/admin.js), asset directories and proposed build files. Keep the existing game loop, storage and combat rules.

- [x] **1.1 Produce a build before moving UI.** Use the existing entry as the source of truth. Preserve classic `defer` order, the inline favicon behavior, initial HTML loading state and startup timing. Explicitly include the assets and classic scripts still needed. Do not import every file in `src/`. The unused `profile-avatar-art.js` currently fails parsing.
- [x] **1.2 Verify paths.** Produce the production build at the approved base `/` for the Render origin. Check scripts, CSS, favicon variants, profile paths with spaces, SVGs, progression atlases, mode covers and music. Test constructed URLs as well as static imports. Inspect the output for missing files, stale query keys, test directories, browser data and required licenses.
- [x] **1.3 Build the D4 variants.** In the existing Vite plugin, derive one development flag from the dev server command or beta mode. Expose it before the classic scripts if they need it. Keep tools in `npm run dev` and `npm run build:beta` (`vite build --mode beta`). For `npm run build`, strip marked development blocks from HTML and copied classic JS at build time. Use the same filtered script list for the HTML and `writeBundle` so the raw entry cannot reintroduce `src/admin.js`.
  - Check every entry in the [D4 registry](#developer-and-test-module-registry). Remove the console, command/help dialogs, key sequence, touch gesture, `godMode` branches, maintenance panel and profiler instrumentation from release output. Run the underlying game phases directly in release. Keep movement, Space, Alt+V, F5 and player-facing promo codes working. Inspect both outputs and exercise the tools in beta. Update [admin-tank](../tests/admin-tank.test.js), [startup](../tests/startup.test.js) and the build commands in [Development](../docs/DEVELOPMENT.md).
- [x] **1.4 Mount the news pilot.** Put one Vue mount at the old overlay location. Keep `#newsBadge` in the legacy menu. Bind its click once on mount and remove the same listener on unmount, including hot reload. Register `src/app.js` as a module using `<script type="module" src="/src/app.js">` after `ui-icons.js` at the end of the body. Keep it outside the classic-script copy rule. Use Vue Router's `createMemoryHistory()` for menu and news. Opening news leaves the URL and browser history unchanged. Reload starts at the menu. Revisit hash navigation in 4.1.
  - Move the release data into one imported module. Remove the old `news.js?v=3.82` script tag and IIFE. Render trusted local content lines with `v-html` to preserve inline emphasis. Render titles and dates as text, including `dateLabel || 'Дата'`. Retain `#newsModal`, `#newsClose`, `#newsContent`, `.news-item`, the overlay and compact dialog classes, scroll layout and badge icon so existing CSS applies.
  - Keep button and backdrop dismissal. Add Escape dismissal while news is open, move focus to the close button on open and return it to `#newsBadge` on close. Give the dialog `role="dialog"`, `aria-modal="true"` and `aria-labelledby` referencing the news heading. Update the script inventory and DOM ownership in [Architecture](../docs/ARCHITECTURE.md).
- [x] **1.5 Verify a single owner for the news DOM.** Set `data-keep-emoji` on the Vue root so `ui-icons.js` skips release notes and their 🏆 symbols. Exclude `newsModal` from `_initMobileCloseButtons()` and the overlay-hiding loop in `goToMenuNoReload()`. Keep visibility checks that only read the DOM, including the beta console shortcut guard. Remove `newsModal: 'newsClose'` from the legacy `actions` fixture in [bug-fixes.test.js](../tests/bug-fixes.test.js). Keep its other close actions covered.
  - In the browser, open and close news repeatedly with each dismissal action. Check focus, scrolling, emphasis, both date labels and trophy emoji on wide and narrow layouts. After remount and dev hot reload, verify one action per click, one close button, no legacy DOM writes, and normal gameplay shortcuts after dismissal.
- [x] **1.6 Verify locally before deploy.** Set `build.target` explicitly for the [stage 0 device matrix](STAGE_0_BASELINE.md#device-matrix), including Chrome/Edge 111 and Safari/iOS 17. From clean LF and CRLF checkouts install from the lockfile and run the full Node suite (Q1). Build and inspect release and beta at `/`, including dynamic asset paths and all eight music tracks. Check the emitted entry and run cold startup in dev and release preview. Compare first render and `#gameLoading` dismissal with stage 0, then open news, reload, start Solo and return to the menu. Verify one original battlefield canvas and one game loop. Record results and limits. Checks are local, with manual deployment in stage 5. Physical device measurements remain open under 0.7.

**Exit** — A1–A2, U1–U2, B1, Q1. The built app works at the approved `/` base and its output contains no developer tooling. Check [startup](../tests/startup.test.js), [background loop](../tests/background-loop.test.js) and [performance loops](../tests/performance-loops.test.js). No duplicate handlers, extra main loop, build-only errors or unintended changes to player data.

### Stage 1 verification

Tested the stage 1 working tree based on `f7fc629` with Node 24.24.0, npm 11.21.1 and Vite 8.4.4. In two clean Git checkouts, `git ls-files --eol src/physics.js` confirmed LF and CRLF respectively. Each passed `npm ci` and all 409 tests with `npm test`. Built the LF release with `npm run build` and the CRLF beta with `npm run build:beta`.

- Release loads 22 classic scripts in order. Beta loads 23, including `admin.js`. Inspected the emitted HTML and JavaScript for the console, gestures, maintenance, god mode and profiling code. All copied pictures and music matched their checkout byte for byte. HTTP HEAD requests to every picture and music file, including the eight tracks, returned 200 with a non-HTML content type. A missing SVG returned 404. Both outputs include the Tabler and bundled dependency notices.
- Headless Chrome 159 on Windows passed dev, release preview and beta preview at 1280 × 720 and 390 × 844 with emulated touch. Checked formatting, emoji, scrolling, repeated open/close by button, backdrop, Escape and F5, focus return, and reload to menu. Opening news preserved the URL, browser history length and checked progression keys. A dev hot reload unmounted and rebound one badge listener.
- Solo launch, movement, Space, pause and return kept the original canvas and one pending main loop. Alt+V and F5 worked outside news. The console opened by keyboard or five touch taps in dev and beta. The profiler and maintenance screen were also exercised there.

The [stage 0 startup protocol](STAGE_0_BASELINE.md#startup-and-transfer) was repeated on the same desktop with the rebased reference build and the pilot. Median times in milliseconds over five cold and five repeat launches were:

| Local preview | Cold menu | Repeat menu | Cold Solo | Repeat Solo |
| --- | ---: | ---: | ---: | ---: |
| Stage 0 at `f7fc629` | 365.6 | 314.9 | 21.1 | 17.7 |
| Stage 1 release | 346.9 | 391.5 | 21.1 | 19.2 |

Menu transfer increased from 1,564,273 to 1,587,946 bytes with local caching disabled. The repeat menu took 76.6 ms longer in this comparison. These desktop observations carry no device performance sign-off. Physical phone checks and approved thresholds remain in 0.7.

**Rollback** — Restore the previous entry with its matching scripts and styles. Remove the Vue mount and restore the original news binding in the same change. Leave the current public release on its existing host.

## Stage 2

### Protect saves before changing navigation or origin

**Scope** — Startup in [index.html](../index.html), [app.js](../src/app.js), [game-loading.js](../src/game-loading.js) and [vite.config.mjs](../vite.config.mjs). Storage callers include [main.js](../src/main.js), [mapeditor.js](../src/mapeditor.js), [cosmetic-shop.js](../src/cosmetic-shop.js), [tank-road.js](../src/tank-road.js), [league-rewards.js](../src/league-rewards.js), [tanks.js](../src/tanks.js), [pause-menu.js](../src/pause-menu.js) and [admin.js](../src/admin.js).

**Starting point** — At `513df29`, [profile initialization](../src/main.js) can treat a failed read as a first run. `_profilesSave` hides write failures. `saveActiveProfile` reads the destination slot at save time. [Map loading](../src/mapeditor.js) can return an empty collection after a parse failure. Cover these paths before enabling replacement. See the [current storage model](../docs/ARCHITECTURE.md) and [S1–S4](VUE_MIGRATION_SPEC.md#5-saves-and-transfer).

- [ ] **2.1 Inventory persistence and capture compatibility cases.**
  - Record reader, writer, encoding, default, scope, migration and export eligibility for all 24 `PROFILE_SAVE_KEYS`, profile metadata, active index, shared settings, maps and dynamic keys. Trace startup writes, delayed callbacks and dev-only paths.
  - Extend the [synthetic fixtures](../tests/fixtures/) with missing, empty, malformed and inaccessible storage, an invalid active index and two equal-balance profiles with different unlocks. Exercise the old flat-key migration twice. Check inactive slots, unlocks, discovery flags and queue order after reopening.
- [ ] **2.2 Isolate reads and writes.**
  - Keep the existing `localStorage` representation. Separate profile operations, shared settings and map operations in plain JavaScript. Distinguish absence from corruption. On a failed read preserve the original bytes. On a failed save report the error, retain unsaved changes for retry and prevent switching or exporting stale data.
  - Move callers incrementally. Commit the cost with the upgrade, the unlock with the shop balance, the promo reward with redemption, and the Alpha compensation queue with `megareAlphaRewardV2`. Include mastery, containers and deferred choices. Verify each operation after a failed write, retry and restart. Keep the idle resource-write guard.
  - Give each writer a token containing its loaded profile slot and a fresh session generation. Keep the generation in a separate service key outside portable files and all snapshots. Rotate it before profile changes, deletion or reindexing, import, manual rollback, recovery, reset and restored-page startup. Check ownership and token at each mutation, including delayed callbacks. Test deletion followed by slot reuse and a rollback to the same index. A separate data revision invalidates a preview if an ordinary save intervenes.
  - Replace the dev/beta `/meg on` call to `localStorage.clear()` with a confirmed, owner-only reset through the storage service. Enumerate owned keys, invalidate old callbacks, reset game data and remove this game's recovery slots and state consistently. Preserve unrelated keys and retain ownership until the operation ends. Test interrupted reset and reload into a fresh profile. Keep the command out of release.
- [ ] **2.3 Block the second tab before startup.**
  - Use one ordered manifest (`classic-scripts.mjs`) with the existing URLs and dev-only membership. Have `megare-classic-assets` supply the mode-filtered list to the bootstrap and use that same list for `writeBundle`. Replace the current static `defer` tag discovery in the same change. Keep query strings on requests and strip them for file copies. Retain stage 1 release filtering, licenses, favicon and assets.
  - Let the module bootstrap own the initial `#gameLoading` status and retry button, even when Vite moves the entry to the head. Wait for the DOM, make all underlying controls inert and keep the status above dialogs. Defer the inline information listener, Vue mount, news badge binding, game handlers and the entire classic chain. A blocked tab shows “Игра уже открыта в другой вкладке” and focuses “Повторить”. Mouse, touch and keyboard must reach only the blocking screen. Assert zero game writes and zero game loops.
  - Acquire one exclusive [Web Lock](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) with `ifAvailable` and keep it for the session. For an insecure context, missing API or access error, show a distinct Russian explanation and retry without starting the game. Use trusted HTTPS or device-local forwarding to localhost for phone checks in 0.7 and 6, including Android `adb reverse`. Test plain HTTP over LAN as the blocked case. Apply the same rule in dev, beta and release. See [secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts).
  - After acquisition, recover pending operations (2.6) and issue a fresh generation before any classic script executes. This covers `_initProfiles`, `_migrateTitleKeys`, `_autoUnlockExistingTitles` and league compensation. Load classic scripts in manifest order, preserving global scope. Replace missed `DOMContentLoaded` dependencies with explicit one-time initialization after all dependencies are ready. Hand the loading screen to `GameLoading` through the first frame. Mount Vue once. On partial script failure offer a clean reload to avoid rerunning global declarations.
  - On `pagehide`, suspend input and writes and release ownership. On `pageshow` with `persisted`, reacquire before resuming, recheck the generation and refresh stale state through a clean startup. A busy lock returns to the blocking screen. Verify simultaneous startup, retry after closure, repeated clicks and back/forward navigation with a new owner. See [page lifecycle guidance](https://web.dev/articles/bfcache).
- [ ] **2.4 Export a verified v1 file.**
  - Flush the active slot and read it back. Preserve metadata, string-encoded snapshot fields, inactive profiles, selected index, five shared settings including zero volume, and named maps including empty drafts. Include format, schema version, source build and export time. Rebuild the flat mirror from the selected slot on restore.
  - Use explicit field lists in both directions. Omit `tankDevUnlocked` through the normal allowlist. Leave `trophyChoice_*` and `tankChromatic_*` local and unassigned. Exclude service keys, recovery records, maintenance flags, live battles, caches and unrelated keys. Check the actual downloaded file. Apply the file limits from 2.5 and check destination capacity separately in 2.6.
- [ ] **2.5 Preview replacement without writes.**
  - Measure serialized sizes using several profiles and large maps. Document a v1 file limit, check it before reading and test just below, at and above it. Verify that the exporter respects the same limit. Check schema, types, ranges, active index, nested JSON, IDs and references. Show invalid fields and unsupported versions in Russian.
  - Put the pure rules from `removeNeutralMapData` in `main.js` and `validateMegData` in `mapeditor.js` in one shared `src/map-validation.js` module. Both `importMeg` and `backup.js` use it. Pass required game catalogs and trigger rules explicitly. Preserve editable drafts while enforcing play restrictions. Check neutral cleanup, trigger references, disabled timers, teams, biomes and multiline messages. Keep automatic saving and duplicate renaming specific to single-map import.
  - Use null-prototype dictionaries and own-key lookup throughout map loading, saving, deletion and restore. Exercise `__proto__`, `constructor`, duplicate names and mismatched names. Define and record v1 map-count and name-length caps alongside the file limit before freezing the schema. Measure existing imports including suffixed names beyond the editor's 32-character input limit. Test each boundary, reject unsupported input visibly and never truncate or silently drop a map.
  - Show current and incoming profile and map counts, active profile and conflicts. Explain that historical choices stay on their original device and local values are preserved. Render names as text. Require explicit full replacement. Test cancel, a corrupt final entry and a destination changed since preview.
- [ ] **2.6 Preserve one local rollback point until the next successful import.**
  - Use two alternating `localStorage` snapshot slots and one state key for the committed slot and pending operation. Budget **peak live data + temporary snapshot + retained rollback + metadata + ordinary-save reserve ≤ capacity available to MEGARE**. Account for other origin data, mixed old/new values during replacement and rollback, the active mirror and actual serialized overhead. Measure the reserve with ordinary saves, including growing maps. Treat estimates as advisory. Handle quota errors on every write and test a purchase and a map save near the limit after import.
  - After confirmation recheck ownership and revision, suspend ordinary writers, rotate the generation and store exact previous values and missing-key markers in the spare slot. Read back and verify it. Record pending state before changing live keys. If preparation fails, preserve the old rollback and live data. Ignore an unreferenced temporary slot after a crash.
  - Write profiles, active index, mirror, settings and maps. Verify the complete result. **Commit** by replacing the single state key in one write that clears pending status and selects the verified pre-import snapshot. Before that write, a pending import always restores the old live values from the temporary snapshot, even if every new value was written. After commit, keep the new data and finish obsolete-slot cleanup. Recovery must work without the source file.
  - Run recovery under the lock before normal startup. Keep the pending record until the restored values pass verification. On failure preserve all referenced copies, block gameplay and show a Russian explanation, “Повторить” and a confirmed manual recovery option when a verified snapshot exists. Preview the consequences of manual rollback and warn about progress since import. Protect rollback with the same pending protocol while keeping the last successful import's rollback point selected.
  - For stage 2, finish successful import and manual rollback with a document reload. Invalidate old handlers before releasing the lock. Reacquire and rebuild balances, claims, selected vehicle, inventory, shop state, settings and maps from storage. Stage 4 replaces this reload with in-document state refresh.
  - Test with rollback A and live save B. Cancelled or failed import C must leave B playable and A recoverable. A verified import C makes B the rollback point. Ordinary saves must keep B. Inject quota errors and termination at each write, verification and cleanup boundary, then reopen twice.
- [ ] **2.7 Prove portability and document the player flow.**
  - Add `tests/saves.test.js` for the real storage module, generation changes, mocked `navigator.locks` and failure injection. Migrate the affected [VM profile tests](../tests/critical-fixes.test.js) to the extracted operations, preserving behavioral assertions. Add `tests/backup.test.js` for file validation, quota boundaries, commit and restart from persisted state after every interrupted step.
  - Extend [startup tests](../tests/startup.test.js) for early and late DOM readiness, blocked startup and one-time handoff. Review HTML assertions in `background-loop.test.js`, `bug-fixes.test.js`, `container-rebalance.test.js` and `terrain.test.js` against the resulting markup. Verify request and execution order against the manifest in dev and both previews. Compare emitted classic file sets with the filtered lists (22 release, 23 beta including `admin.js`). Check one Vue mount, one canvas, one loop and no developer code in release.
  - Exercise export, file selection, preview, confirmation and manual rollback through the current app independently of the final Vue screens. Transfer between isolated browser origins in both directions, restart, re-export and compare normalized data. Repeat import and check identical map names, reward indices and queue order.
  - Run focused regressions after each step, then `npm test` on LF and CRLF checkouts. Inspect both builds and repeat the affected browser journeys. Record revision, commands, outcomes, injected failures and unverified devices. Update the root README, [Architecture](../docs/ARCHITECTURE.md) startup order and storage ownership, and [Development](../docs/DEVELOPMENT.md) phone setup, test and recovery instructions with the implementation. GitHub Pages stays separate. Publication belongs to stage 5.

**Exit** — S1–S3, G5–G6 and the browser portion of S4. Verify profile isolation through the storage operations here. Stage 4 verifies the same flow through the UI without reloading. Run [profile and reward](../tests/critical-fixes.test.js), [map](../tests/bug-fixes.test.js), [league](../tests/league-rewards.test.js) and [shop](../tests/cosmetic-shop.test.js) regressions. Repeat installed-app transfer on real devices in stage 6.

**Rollback** — Stop writes, retain both backups, restore the verified prior state and use a compatible reader. Check profile selection, inventories and maps after reopening. Never reset the origin or use the developer wipe.

## Stage 3

### Separate the game session from UI side effects

**Scope** — [main.js](../src/main.js), [game-loading.js](../src/game-loading.js), [pause-menu.js](../src/pause-menu.js), [physics.js](../src/physics.js), [win-lose.js](../src/win-lose.js), [tanks.js](../src/tanks.js) and their [gameplay dependencies](../docs/ARCHITECTURE.md#subsystem-responsibilities-and-dependencies).

- [ ] **3.1 Trace ownership.** Apply D6. List initialization performed at script evaluation, `DOMContentLoaded` handlers, implicit global reads, explicit `window` exports and callbacks. Identify which code owns each timer, listener, observer and frame callback. Keep the old views as consumers during this stage.
- [ ] **3.2 Introduce explicit startup and teardown.** Accept the mounted canvas, acquire its context and initialize profile-dependent state in the verified order. Keep one requestAnimationFrame owner. Start the exhibition after readiness and signal the loading view only after drawing. Make repeated initialization and teardown safe.
- [ ] **3.3 Unify session commands.** Wrap `startGame` and `startCustomMapMode` without collapsing their distinct resets. Preserve `loadBattle`, difficulty snapshot, session ID, navigation rebuild, cloned custom parameters and trial vehicle. Validate commands against the current session. Test restarts from both pause and results.
- [ ] **3.4 Isolate browser input and audio.** Keep held keys and touch vectors on the game path. Register listeners once, guard text input, release held actions on cancellation and preserve pause timer corrections. Handle resize, backgrounding, gesture-based audio recovery and foreground resume. Ensure device rotation leaves world dimensions intact.
- [ ] **3.5 Separate resource display from persistence.** Inventory explicit saves and the implicit `updateCoinDisplay` save path. Give purchases, claims, unlocks and battle completion their own confirmed writes before removing render-time saves. Preserve the unchanged-resource guard. Publish only changed HUD fields.
- [ ] **3.6 Centralize settlement.** Trace all calls to `awardVictoryTrophies`, `awardVictoryTokens`, `loseModeTrophies`, `syncResultOverlay` and `onBattleWin`, including special attacks outside physics. Capture outcome data at the original decision point. Preserve custom-trigger ordering, trial and training exceptions, trophy floors and the delayed defeat animation. Guard completion by session and profile. Make the result view read-only.
- [ ] **3.7 Test reentry and failure.** Deliver a duplicate result from both update and render, fail persistence once, retry and reopen. Confirm exactly one award. Restart and discard old callbacks. Verify a legitimate next battle can settle normally.
- [ ] **3.8 Convert separable code incrementally.** Start with pure helpers and data. Replace source extraction with imported behavior tests when a boundary becomes available. Give remaining classic callers a temporary explicit interface. Keep bot, terrain, physics and drawing order stable. Avoid converting all scripts to modules in a single change.

**Exit** — A2–A4 at the session boundary, U1, U5–U6, G1–G5, S3 and Q1–Q2. Run the full suite including [resources](../tests/resources.test.js), [combat](../tests/combat-targets.test.js), [navigation](../tests/navigation.test.js), [terrain](../tests/terrain.test.js) and [training](../tests/training-mode.test.js). Compare actual frame traces and save deltas to stage 0.

**Rollback** — Restore the prior lifecycle or settlement implementation as a unit. Never run old and new award writers together. Keep the stage 2 data boundary and verify one normal and one custom battle after recovery.

## Stage 4

### Complete the Vue SPA screen by screen

**Scope** — The existing HTML, global styles and UI scripts listed below. Move one working flow per change. Keep CSS selectors and Russian terminology stable while replacing behavior. Extract shared components only after the same requirement recurs.

For each item, record the original entry and exit actions, draft state, shortcuts, storage writes, timers and callers. Connect the Vue view to the tested operations, remove its old markup and bindings together, then compare the before/after journey. Check narrow and wide layouts, keyboard, touch and remount before starting the next item.

- [ ] **4.1 App shell, router and dialogs.** Mount one root with a persistent battlefield canvas, explicit loading state, screen selection and a dialog stack. Expand the Vue Router installed in 1.4 into the single screen-state owner (D1). Route stable screens only; battles, results, pending purchases and drafts are not routes. Keep memory or hash history unless history URLs are approved with Render rewrites. Integrate the news pilot. Move information, version and error dialogs. The about dialog shows the EpicVales Studio copyright, an `epicvales.online` link and a Privacy Policy link; add the privacy view modelled on [eco.epicvales.online/#/privacy](https://eco.epicvales.online/#/privacy) in Russian, with the matching settings link (compare [eco.epicvales.online/#/settings#privacy](https://eco.epicvales.online/#/settings#privacy)). Keep the random favicon separate from future install icons. Choose one build label for diagnostics. Preserve menu visibility signals while removing legacy modal scans.
- [ ] **4.2 Settings and navigation.** Replace settings bindings in `main.js`. Keep drafts, live music preview, cancel, mute, effects, immersion and touch mode. Preserve legacy offline preference data without displaying a false readiness indicator. Implement focus return, Escape and agreed Back behavior through the router. Confirm shortcut priority with an open form.
- [ ] **4.3 Main menu and mode picker.** Move the header, resource display, exhibition visibility, selected-vehicle preview and mode cards. Preserve random cover selection and existing launch parameters. Check two consecutive launches and failed preparation followed by retry.
- [ ] **4.4 Profiles.** Replace profile list, creation, deletion, avatar, title and background dialogs. Flush the outgoing slot, invalidate pending callbacks, activate the new slot and rebuild in-memory selection, inventory, rewards, cosmetics and offers. Reuse this refresh after verified import and manual rollback. Remove stage 2 document reloads only after A → B → A, deletion, import and rollback pass in place.
- [ ] **4.5 Collection and details.** Move the grid, tank and mech details, trial/training choice, upgrades and purchases from `main.js`, `tanks.js`, `mechs.js` and `rank.js`. Reuse Canvas drawing helpers. Stop obscured or closed previews. Verify [mech purchases](../tests/mech-purchase.test.js), [walking previews](../tests/mech-walk.test.js) and [artwork](../tests/progression-art.test.js).
- [ ] **4.6 Trophy road and mastery.** Move achievement, choice, league and vehicle-road UI. Keep persisted indices, deferred choices, existing IDs and one-time compensation. Replace inline click handlers with Vue actions. Verify [trophy leagues](../tests/trophy-leagues.test.js) and [vehicle mastery](../tests/tank-road.test.js).
- [ ] **4.7 Shop and reward flow.** Move daily offers, promo entry, confirmations, container shop, opening, reveals and reward cards. Keep [container-art.js](../src/container-art.js) responsible for drawing. Preserve queue persistence, rollback after failed payment, animation cleanup and focus. Ensure the old code never reparents a Vue-owned reward node. Check [container regressions](../tests/container-rebalance.test.js).
- [ ] **4.8 Combat overlays.** Render HUD, pause, mobile controls and result summary from the stage 3 interface. Retain low-latency input outside the reactive world. Replace `maybeReload` on training exit and Enter on results. Test replay, trial restoration, return to editor and delayed defeat. Run all eight modes.
- [ ] **4.9 Map editor.** Start with the saved-map list and import/export, then toolbars, selection, map settings, bot slots, triggers and confirmations. Keep one editor canvas, undo stack and validation path in `mapeditor.js` until each caller moves. Test map play and return without losing drafts, save failure, touch import and both restart paths. Repeat the [editor checklist](../docs/DEVELOPMENT.md#tests).
- [ ] **4.10 Retire compatibility code.** Remove obsolete DOM caches, body-wide text replacement, global handlers, redundant startup hooks and temporary UI bridges after confirming no remaining caller. Replace currency and reward markup with explicit components. Account for every original script and remaining global. Keep the game modules independent of Vue and document any remaining internal coupling.
- [ ] **4.11 Run full journeys.** Log document loads, active loops, listeners, errors, result IDs and save deltas in the test environment. Compare the production build with stage 0 under both base paths. Repeat full desktop and touch journeys without manually refreshing between them.

**Exit** — A1–A4, U1–U7, G1–G6, S1–S3 and Q1–Q2. Vue Router owns screens from 4.1. Ordinary transitions stay within one document. Remaining reloads are justified recovery or update actions. No released screen has two owners.

**Rollback** — Restore the last working view, its template and its bindings together. Preserve the tested storage and session operations. If a shared change breaks multiple screens, restore the previous complete artifact before isolating the faulty step.

## Stage 5

### Validate hosting and release the web SPA

**Scope** — Build output, Render build settings, selected host, [asset register](../docs/ASSET_SOURCES.md) and public instructions. Avoid changing the storage schema during a domain change.

- [ ] **5.1 Evaluate the Render preview (D7).** Prepare a Render Static Site preview at base `/` and evaluate startup, refresh, response types, cache behavior, bandwidth and rollback. The old game stays in `main`; do not deploy this branch to GitHub Pages. Use a separate browser profile for any path sharing a production origin.
- [ ] **5.2 Prepare the approved host.** Configure the Render Static Site to build from the repository root with base `/`, the approved branch, locked install and build commands and publish directory `dist`. Deploys are manual from the EpicVales Studio Render account. After a successful build and manual deploy, the owner adds the `megare.epicvales.online` CNAME and HTTPS. Enable route rewrites only if history URLs are approved; otherwise keep them off. Check missing scripts and media return an appropriate error.
- [ ] **5.3 Audit the artifact.** Record commit, build ID, base, file list and byte sizes. Test cold and cached startup. Check manual URL versioning, generated art, special profile icons, all cover variants, audio switching, required notices, outstanding usage rights and the D4 developer-tool policy. Exclude development data and any real player saves.
- [ ] **5.4 Prepare player communication.** State in Russian that progress is stored only in the browser, does not move between origins automatically and that the new origin starts with fresh local saves; describe the app's local backup and restore. Verify a downloaded backup and its restore end to end on the destination.
- [ ] **5.5 Rehearse and publish.** Retain the last good artifact, host settings and compatible save reader. Rehearse recovery on the preview. After release authorization, deploy the tested build manually from the Render account and repeat fresh and returning-player checks at `https://megare.epicvales.online`. Verify the backup flow and record when the old site stops receiving updates.
- [ ] **5.6 Update operating instructions.** Record actual commands, host, domain, branch, publication trigger, local launch commands, support matrix and rollback in the relevant README, project, architecture and development documents. Align agent navigation with the resulting workflow.

**Exit** — B1–B2, S4 for the chosen web origins and Q3. Document the final origin before distributing install instructions. A successful build alone does not authorize publication.

**Rollback** — Restore the previous artifact and routing on the affected host. If the domain changed, reopen access to the original site and explain that progress stays local to each origin. Keep the new origin available for recovery. Avoid redirects that strand local saves.

## Stage 6

### Install and launch on real phones

**Scope** — Entry head, manifest, install artwork, mobile styles, installation guidance and transfer UI. Follow the [platform instructions](../docs/VUE_MIGRATION.md#installation). Make offline availability a separate status.

- [ ] **6.1 Define app identity.** Choose stable artwork, name, short name, colors and manifest ID for `https://megare.epicvales.online`. Generate launch URL, icon URLs and scope for the root base. Supply standalone display, 192×192 and 512×512 PNGs, a maskable variant and Apple touch icon. Show the EpicVales Studio copyright and an `epicvales.online` link in the app. Register any new external artwork and retain notices.
- [ ] **6.2 Verify delivery.** Serve over HTTPS at the approved origin and inspect the manifest, MIME types, icon dimensions, safe crop and launch path. Keep the install identity stable across release revisions. Recheck target browser installation requirements before shipping.
- [ ] **6.3 Guide the player.** Offer Russian platform instructions when a browser prompt is unavailable. Hide redundant installation prompts in standalone mode. Explain the save transfer path before installation and offer import on a fresh launch. Keep browser play usable if installation is declined.
- [ ] **6.4 Run the iPhone journey.** Export in Safari, add to Home Screen, launch from the icon, import, play and save. Close and relaunch. Export from the installed app and verify the file can be opened elsewhere. Check an additional installation and document observed storage isolation.
- [ ] **6.5 Run the Android journey.** Install from Chrome, verify standalone launch and distinguish a shortcut. Test system Back, file selection, export, app switching, cancellation and relaunch. Verify that a shared save cannot be silently overwritten by another client.
- [ ] **6.6 Repeat device checks.** On both platforms rotate during touch input, background a battle, resume music, open the keyboard, scroll long dialogs, import a map and inspect controls at screen edges. Record device, OS, browser, installed status and actual results.

**Exit** — P1, S4, U4–U7 and Q3 on the D3 device matrix. Record outstanding device gaps explicitly. Defer offline claims until stage 7.

**Rollback** — Withdraw install promotion and deliver a compatible web fix at the same URL. Keep existing installed identities, saves and transfer actions usable. Avoid asking players to uninstall to repair an update.

## Stage 7

### Provide offline play and safe updates

**Scope** — Build-generated asset inventory, scoped service worker, application readiness UI, update notifications and recovery. Use the [offline proposal](../docs/VUE_MIGRATION.md#offline-contract-and-update-safety) and the actual stage 5 build.

- [ ] **7.1 Define the offline set (D8).** Trace cold launch, mode selection, every supported mode, result, save and relaunch. Include all reachable chunks, styles, art and music, with tested fallbacks for random variants. The installed PWA includes this full set at install/first run so it works offline as soon as preparation finishes. In the ordinary browser an explicit control downloads the full set for offline use, with background top-up where the browser allows it. Measure compressed transfer, stored bytes and available quota in both contexts.
- [ ] **7.2 Choose the smallest worker implementation that passes the contract.** Compare a generated precache of the full asset set with a custom worker against actual path handling, file limits, waiting updates and testability. Pin any selected dependency. Apply B3: require the release build and exact production HTTPS origin for worker registration. Keep ordinary dev and preview free of service workers and Cache Storage writes. Explicitly enable offline tests on a dedicated test origin in an isolated browser profile. Verify both local servers and the production PWA separately.
- [ ] **7.3 Install atomically.** Register the worker under the deployment base. Use build-specific MEGARE cache names. Populate a candidate cache from the generated list, verify status, expected content and completeness, then make the candidate eligible for activation. On failure discard only the incomplete candidate and keep the current version.
- [ ] **7.4 Serve consistent assets.** Limit interception to intended requests. Match navigation fallback only for application documents within scope. Keep the entry and chunks on the same revision. Exclude backups, user data and unrelated projects. Cache the approved full asset set, including music, and test full-file caching, seeking and partial responses. Missing optional assets must degrade without retrying each frame.
- [ ] **7.5 Expose readiness and recovery.** Show progress, failure, retry and a verified readiness status in Russian. Replace the legacy `Оффлайн` toggle with that honest status and keep its stored value readable for compatibility. Recheck the active version after relaunch or eviction. Read `navigator.storage.estimate()` and request `persist()` where supported, verifying quota and eviction behaviour on each target device. When assets are incomplete, explain how to reconnect and repair. Keep profile and map storage untouched.
- [ ] **7.6 Coordinate updates.** Keep a new worker waiting while old clients are active. Show a menu notice that a new version is available; the player accepts it to update. Do not force activation or reload during combat, drafts, purchases, rewards or import. Finish all old clients before retiring their caches. Verify the next launch uses a consistent new build.
- [ ] **7.7 Run the failure matrix.** Test a clean install, cold airplane-mode relaunch, missing files, interrupted preparation, quota pressure, two tabs, offline saves, reconnect, update during battle, open editor draft and a failed update. Verify unchanged saves, correct readiness and absence of duplicated awards.
- [ ] **7.8 Rehearse corrective release.** Publish a fresh worker revision with the known-good assets on the test origin. Verify recovery from both the previous and faulty versions, including a client returning after prolonged disconnection. Keep old recovery assets available until the tested transition is complete.
- [ ] **7.9 Release and document.** Publish the exact supported offline scenarios, preparation steps, download size, device matrix, update timing, storage risks and recovery path. Promote the verified release only after final acceptance.

**Exit** — P2–P5, S1–S4, B1–B2 and Q1–Q3. Repeat the complete web and installed journeys against the release artifact. Verify offline launch from the icon after closing every client.

**Rollback** — Stop promotion, preserve saves and issue the corrective worker and asset release. Reverting HTML on the server alone cannot repair an already cached application. Verify old and new clients converge without an origin-wide cache or storage wipe.

## Evidence for each stage

Use the same short record in the change review or release notes. Link evidence rather than committing browser profiles or large captures.

| Field | Record |
| --- | --- |
| Scope | Stage and step IDs, revision, build ID, affected files, dependency decisions and deviations |
| Environment | Host, base path, OS, device, browser, installed state, fixture and network/cache state |
| Verification | Requirement IDs, exact commands, pass/fail/skip counts, expected versus observed outcomes and evidence links |
| Performance | Reference, limit and measured result for each applicable Q2 metric |
| Recovery | Prior artifact, save compatibility, rollback action and observed recovery |
| Decision | Accepted, blocked or unverified, with remaining issues and owner |

Close a stage only after comparing the evidence with the [specification](VUE_MIGRATION_SPEC.md). Update the relevant project documentation when behavior actually changes. Keep unsupported scenarios visible and do not mark a later release complete from pilot results.
