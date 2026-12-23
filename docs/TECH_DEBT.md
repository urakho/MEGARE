# Technical debt and follow-ups

Stage 4 review. Local functional and lifecycle checks passed and no defect affecting gameplay, saves or the release SPA was found; see the [stage 4 review items](#stage-4-review-items) and the [verification log](../plans/VUE_MIGRATION_PLAN.md#stage-4-verification). Physical-device performance and numeric budgets are deferred to the [post-migration profiling task](../plans/VUE_MIGRATION_PLAN.md#post-migration-performance-profiling). TD-1 stays scheduled before stage 5.

## Open items

### TD-1 — Unreadable local saves have no player-facing recovery path

`src/app.js` (`start`, `block`), `src/saves.js` (`recover`, `recoveryCopy`).

The service correctly refuses to overwrite corrupt data. However, invalid JSON or a rejected field blocks startup with only «Повторить», which reloads into the same error. When no verified recovery snapshot exists, the player cannot download raw data or reset only MEGARE keys from inside the game; clearing site data loses everything.

Action: before stage 5, add actionable Russian guidance and a safe owner-only path (download raw values for support and/or a confirmed reset that keeps the original bytes until replacement). Check corrupt `megare_profiles`, `tankUpgrades` or `me_maps` on a clean device without `megare_operation`.

### TD-2 — Export rejects live data through the import validator

`src/backup.js` (`exportBackup` → `validate`), `src/main.js` (`saveCatalog`).

Export runs the same strict checks as import, so one value outside current catalogs blocks the whole file: negative balances (for example `tankParts` after the developer `/unpart` command), removed avatar, title, achievement or offer IDs, a map key different from its `name`, names over 128 UTF-16 code units, or more than 256 maps. Backup fails in beta after admin commands and for long-lived legacy profiles.

Action: test with a broad legacy profile and populated catalogs. Either report the blocking profile, map or field explicitly, or validate structure and limits on export while keeping full catalog checks on import. Related: TD-3.

### TD-3 — Legacy maps can exceed backup limits

`src/mapeditor.js` (`saveMap`, `importMeg`), `src/map-validation.js`, `src/backup.js` (`MAX_NAME`, `MAX_MAPS`).

Stage 3 checks the 256-map limit on new entries and the 128-code-unit limit after adding an import suffix. The editor field still caps typed names at 32 characters. Older oversized collections can still prevent backup export. Keep them intact and provide guidance under TD-2.

### TD-4 — Backup validation coverage for titles, achievements and the cosmetic shop

`tests/backup.test.js`, `tests/fixtures/stage0.json`.

The test catalog has no `title` or `achievement` predicates and empty `offers`; current cases cover vehicles, backgrounds, avatars, maps and container queues. Title (`tank-title:*`, shop and atmospheric), achievement (`any_trio`, `easter_*`, `icon_*`) and populated cosmetic shop branches, including the legacy 5-offer state, rely on manual browser checks.

Action: extend the catalog mock and add a profile fixture with those fields so round-trip and unknown-ID rejection run in `npm test`.

### TD-5 — Minor service and UI edge cases

- `src/saves.js`: `restore` calls `this.rollback()`. Read the snapshot directly or keep the method bound if the API is ever destructured.
- `src/saves.js`: `transition` returns `false` without a message when `owner()` becomes `false` inside `flush`; `src/backup-ui.js` ignores that return. Only an external generation or active-slot change triggers it.
- `src/app.js`: malformed `megare_operation` JSON raises `SyntaxError`, which falls into the generic storage message in `block()`.
- `src/backup-ui.js`: closing `#backupDialog` does not restore focus to the opener. Finish with the Vue dialog stack in 4.1.

### TD-6 — Unused `tankDevUnlocked` profile key

`src/saves.js`, `src/main.js` (`createProfile`), `src/backup.js`.

No gameplay code reads it; new profiles still write `'false'`, and the key travels in the flat mirror. It is already excluded from portable files. Remove the writes or retire the key when a save-format change makes that safe; existing profiles stay compatible.

### TD-7 — Blocked tabs still download and evaluate the Vue entry

`src/app.js`, `index.html` module entry.

A non-owner tab blocks startup and makes no writes, but the module bundle still downloads and runs before the lock check completes. Measure on low-end devices in the post-migration profiling task before deciding whether to add lazy loading for non-critical Vue parts.

### TD-8 — Deferred startup profiling and performance budgets

`plans/VUE_MIGRATION_PLAN.md` (stage 1 verification table), `plans/STAGE_3_BASELINE.md`, `src/app.js`, `src/saves.js`, `vite.config.mjs`.

Stage 1 preview measurements were 346.9 ms cold and 391.5 ms repeat menu against stage 0's 365.6 ms and 314.9 ms, a repeat-menu increase of 76.6 ms (about 24 %) while the entry added 176 KB of Vue and Vue Router. Stage 2 replaced static deferred classic tags with Web Lock acquisition, `openSaves` and dynamic ordered script injection before mount. The [stage 3 baseline](../plans/STAGE_3_BASELINE.md) records end-to-end preview samples (median 390 / 339 ms before changes and 401 / 343 ms during stage 3). The [stage 4 results](../plans/VUE_MIGRATION_PLAN.md#stage-4-verification) include local launch comparisons and an initial phase trace.

Action: retain local comparison evidence under Q2. After PWA release and installation, use the [separate profiling task](../plans/VUE_MIGRATION_PLAN.md#post-migration-performance-profiling) to collect startup, transfer and phase measurements on the owner's physical devices through diagnostic builds. Review the logs before deciding on corrective work and numeric performance limits. TD-8 does not block the migration.

### TD-10 — Browser coverage for dialogs

[dialogs.js](../src/ui/dialogs.js) has Node coverage for key priority, cleanup and repeat subscriptions. The project has no DOM test runner. Keep real Tab order, focus restoration, Vue remount, backup cancellation and confirmation, startup failure and retry in the [browser matrix](DEVELOPMENT.md#migration-verification).

### TD-12 — Complete storage and lifecycle integration coverage

[Session tests](../tests/session.test.js) now exercise a real writer failure before the first frame and settlement retry. Extend failure injection to each read, mirror, verification and map edit, rename, delete and import boundary. Retain the visibility, music, pagehide, Kvant and transformed vehicle checks in the browser.

### TD-13 — Verify editor boundaries on devices

The editor finishes pending gestures and names before switching maps or leaving. The Vue form distinguishes Save from blur. New checks messages and triggers, clean bot drafts skip writes and failed file reads report an error. Verify touch import, invalid rename, one write per Save, interrupted gestures and quota recovery with live drafts.

### TD-16 — Delayed ability work is discarded while paused instead of being deferred

`src/physics.js` (`createElectricChain` timer), `src/main.js` (`fireMobileUlt`, `resetTouch`).

The electric chain timeout checks `!isPaused()` and `gameState === 'playing'` when it fires. Pausing inside the 50 ms chain window drops the remaining chain segment instead of waiting for resume. The mobile ability timer is cleared by `releaseInputs`/`resetTouch`, cancelling the 80 ms key pulse on pause. Obsolete battle IDs are guarded, but pause-freeze semantics for delayed damage are not defined.

Action: decide whether delayed effects resume with remaining time or intentionally cancel, document it, and test pause/background during an electric chain and mobile ability input. Related: 3.4.

### TD-17 — Minor settlement behavior changes

`src/main.js` (`settleBattle`, `onBattleWin`).

- A loss fully protected by both trophy floors still stages `tankTrophiesData` (`personal + -0` writes a zero entry) and saves, unlike the old `loseTrophies` no-op. Skip the profile write when both deltas are zero while still resolving the result.
- Hidden legacy `war` wins no longer call `onBattleWin`, because `settleBattle` returns before the reward table for modes without rewards; the old result view counted every non-trial/non-custom win. Decide whether legacy wins still count or explicitly keep them uncounted.

Action: confirm intended behavior and add focused tests.

### TD-18 — Maintenance screen overwrites the Vue-owned main menu

`src/pause-menu.js` (`showMaintenance`), `src/ui/Shell.vue` (`#mainMenu`).

Since 4.1 the menu inside `#mainMenu` is rendered by Vue. The developer maintenance screen saves that innerHTML and replaces the children, so Vue's nodes disappear and the next reactive update of the menu can restore its own markup or fail to patch the removed nodes. The block sits in `// @dev`, activates only with the `?maintenance` query and is stripped from the release build. Action: render maintenance as a Vue view or teleport target outside `#mainMenu`.

### TD-19 — Container flow keeps `data-*` state on Vue-rendered elements

`src/main.js` (container flow, `#containerFlowModal`), `src/ui/Rewards.vue`.

The classic container flow writes `dataset.stage` and `dataset.containerType` on the dialog that Vue renders, then reads them while revealing rewards. Vue does not own those attributes today, but a remount clears them and the shared element is not covered by the imperative-host note in the architecture document. Action: move the stage and type into `gameView.container` when this flow is next touched.

## Stage 4 review items

Checked against `99ee828` after reading the stage 4 working tree, the release and beta output and the current source. `npm test` passed 444 of 444 tests. Both builds completed when run one at a time: running `npm run build` and `npm run build:beta` in parallel fails while Vite empties the shared `dist` directory. Release output holds the 22 classic scripts without `admin.js`, no `MEGARE_DEV`, profiler or maintenance strings, and `npm run preview` served the entry with HTTP 200 while `/src/admin.js` returned 404.

Verified for the 4.10 cleanup and the SPA boundaries:

- No remaining `window.gameSession`, `window.resultDeltas`, `window.mapLimits`, `editor-ready` event, `window.on*` handler, `document.body.innerHTML` write or `querySelectorAll` scan in `src/main.js`. `ui-icons.js` no longer observes the document, and `updateCoinDisplay` publishes `gameView.resources` instead of writing DOM nodes.
- Vue owns the permanent routes, dialog stack, currency, reward and notification markup. Remaining `innerHTML` writes target dedicated canvas and animation hosts (`containerRewardStage`, `containerDropArea`, `rewardIconContainer`) or developer markup.
- The editor shares `gameView.editorForm`, finishes pending gestures through the session signal and keeps one write path; the acceptance checks for 4.9 are recorded in the plan.
- Documentation mismatches found during the review were corrected in the same change: the architecture document still claimed there is no URL router, that most UI lives in `index.html` and that `ui-icons.js` watches the document body.

| # | Finding after stage 4 | Status |
| --- | --- | --- |
| 1 | Unreadable local saves still have no player-facing recovery path, which the item schedules before stage 5 | Open: TD-1. Close it or move it into stage 5 explicitly before 5.1. |
| 2 | Developer maintenance screen replaces Vue-owned menu markup | Open: TD-18, dev and beta only |
| 3 | Container flow stores its stage in `data-*` attributes of a Vue-rendered dialog | Open: TD-19 |
| 4 | Physical-device startup, transfer and frame measurements with approved budgets | Deferred: TD-8 and the post-migration profiling task; does not block stage 5 |
| 5 | Native platform journeys, installed-app transfer and real device storage quotas | Belong to stages 6 and 7 |

No defect that affects gameplay, saves, settlement or the release SPA was found. Stage 5 can start from this revision once item 1 is resolved.

## Stage 3 review items

Checked against `84c8d93` after reading the stage 3 diff and current source; `npm test` passed 438 of 438 tests and `npm run build` completed. Verified implemented and matching the approved stage 3 behavior:

- Settlement is centralized in `settleBattle` with `resultDeltas`; base, bonus, token and floor calculations match the economy table. `physics.js`, `main.js` and `bot.js` loss/win paths route through it; `win-lose.js` no longer awards or saves during presentation; `updateCoinDisplay` no longer saves.
- Imitator progress uses the launch vehicle (`battleVehicle`) and `restoreCombatForm`; Kvant overload calls `loseModeTrophies`; legacy `war` loss paths and the undefined `gainTrophies` calls were cleaned.
- Map autosave, in-place rename with conflict handling, undo persistence, empty-map save, import collision suffix and limits, and session retry UI are present. Editor state and `me_maps` staging remain intact after write failures.
- Session frame scheduling, pagehide teardown order, visibility pause/music guard, first-draw loading ownership, and `window.sessionBack`/`editorBack` direct commands are wired.

| # | Finding after stage 3 | Status |
| --- | --- | --- |
| 1 | Storage failure during first-frame wait or outside a session commit can hide the error screen or leave the loop running | TD-11 fixed. Writer failure blocks play, late frames preserve recovery and ownership loss offers reload. |
| 2 | Real `openSaves` settlement/retry, lifecycle, music and browser-only stage 3 paths lack automated coverage | Open: TD-12 |
| 3 | Editor boundary cleanup, pending-name commit and no-op writes | Open: TD-13 |
| 4 | Offline training exit after transformed Imitator | TD-14 fixed. Restore the combat form before consuming the borrowed selection. |
| 5 | `sessionBack` does not report consumed/root for router wiring; pause DOM outside inert root | TD-15 fixed. Back reports root, handled or deferred. Pause shares the inert root. |
| 6 | Delayed electric/mobile ability work during pause | Open: TD-16 |
| 7 | Fully protected loss writes zero entry; legacy war win achievement change | Open: TD-17 |
| 8 | Startup phase attribution and Q2 thresholds | Deferred: TD-8; local samples recorded, physical-device profiling follows PWA release |

All other stage 3 checks matched the plan without a new blocking defect. The reviewed code is committed on `megration-vue` at `84c8d93` (clean before this debt update, although the stage description mentioned uncommitted working-tree changes); no publication to `main` was performed or checked here.

## Stage 1 review items

Checked against `7438767` after stage 2. Items not linked to open TDs are resolved.

| # | Finding after stage 1 | Status |
| --- | --- | --- |
| 1 | Different mounting order in dev and build (module in head vs end of body) | Resolved by stage 2: the bootstrap loads the classic chain in both modes, mounts Vue after the scripts and before `megare-ready`, and the order is documented in ARCHITECTURE. |
| 2 | Repeat menu +76.6 ms and unapproved performance limits | TD-8; later local samples recorded, device budgets deferred. |
| 3 | Alt+V ignored while news is open | TD-9 resolved by design. Keep news open and focus in place. Classic overlays sometimes allow the version dialog on top. The shell prioritizes the top dialog. |
| 4 | Classic-script format for stage 2 modules during startup | Resolved: recovery and startup live in `src/app.js`; classic callers read `window.gameStorage`, `window.mapRules` and `window.removeNeutralMapData` provided before the chain loads, identically in dev and builds. |
| 5 | No automated tests for the Vue dialog | TD-10 partially covered. Real focus and mounting remain browser checks. |

## Pre-stage-2 review items

Checked against `7438767`. Items not linked to TD-1…TD-7 are resolved in code and tests.

| # | Finding before stage 2 | Status |
| --- | --- | --- |
| 1 | Async Web Lock vs static script tags, missing `vite.config.mjs` work and a single manifest | Resolved: `classic-scripts.mjs` feeds `__CLASSIC_SCRIPTS__` and `writeBundle`; 22 release and 23 beta scripts verified; startup and HTML tests updated. |
| 2 | Blocked tab, Vue pilot and loading screen ownership | Resolved: ownership precedes mount, badge binding and information listeners; bootstrap owns `#gameLoading` above modals; `#gameRoot` stays inert. Residual: TD-7. |
| 3 | Secure contexts only and bfcache | Resolved: distinct HTTPS/localhost and missing-API messages with retry; persisted `pageshow` reloads to reacquire. Phone access through `adb reverse` or HTTPS is documented. |
| 4 | Monotonic identity across import and rollback | Resolved: random `megare_generation` service key, outside snapshots and files, rotated on startup and each transition; slot reuse covered by tests. |
| 5 | Commit point, restore direction and error exit | Resolved: pending record, restore before commit, keep after commit, retry and confirmed copy recovery. Residual: TD-1. |
| 6 | Rollback space in the same localStorage | Resolved: `megare_reserve` probe for growth plus `RESERVE` with rollback and snapshot present; 2 MiB file limit; post-import spending and map-save tests. Device quotas remain a verification gap. |
| 7 | Reload after import and manual rollback | Resolved by design: stage 2 reloads the document after verified replacement; stage 4 replaces this with in-document refresh. |
| 8 | Map names as keys, limits and one validation owner | Resolved in part: shared `map-validation.js`, null-prototype dictionaries, duplicate, mismatched and `__proto__` tests. Residual limits: TD-3. |
| 9 | Developer wipe through `localStorage.clear()` | Resolved: confirmed `gameStorage.reset()` removes only MEGARE keys and recovery state, resumes after interruption, and is absent from the release API. |
| 10 | Unused `tankDevUnlocked` | Open, low priority: TD-6. |
| 11 | Named tests, lock mocks, failure injection, migrated VM profile tests | Resolved: `tests/saves.test.js`, `tests/backup.test.js`, `tests/save-store.cjs`; VM profile tests use the real service. Residual coverage: TD-4. |
| 12 | ROADMAP wording for D5 | Resolved: the row records Approved (D5) and present behavior. |
| 13 | Import preview explains local-only choices | Resolved: the preview states that historical choices and chromatic variants stay local. |
| 14 | Plan committed before implementation | Resolved: plan, specification and roadmap changes are committed; stage 2 is in `7438767`. |

## Verification still open

Physical phone behavior, installed-app transfer, device-specific storage quotas and real browser cache admission remain unverified. Native functional checks belong to [stage 6](../plans/VUE_MIGRATION_PLAN.md#stage-6) and [stage 7](../plans/VUE_MIGRATION_PLAN.md#stage-7). Physical-device performance measurements and budgets are assigned to the separate task after those stages. Stage 3 browser checks are recorded in the [plan verification](../plans/VUE_MIGRATION_PLAN.md#stage-3-verification).
