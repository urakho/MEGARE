# Technical debt and follow-ups

Known non-blocking issues verified against `84c8d93` after stage 3. Nothing here blocks starting stage 4; TD-11 is the first error-path item to close in stage 4. Address each item before the stage that exposes it, and remove the entry when it is fixed.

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

A non-owner tab blocks startup and makes no writes, but the module bundle still downloads and runs before the lock check completes. Measure on low-end devices in 0.7 or stage 6 before adding lazy loading for non-critical Vue parts.

### TD-8 — Startup phase attribution and performance thresholds remain open

`plans/VUE_MIGRATION_PLAN.md` (stage 1 verification table), `plans/STAGE_3_BASELINE.md`, `src/app.js`, `src/saves.js`, `vite.config.mjs`.

Stage 1 preview measurements were 346.9 ms cold and 391.5 ms repeat menu against stage 0's 365.6 ms and 314.9 ms: the repeat menu was 76.6 ms (about 24 %) slower while the entry added 176 KB of Vue and Vue Router. Stage 2 replaced static deferred classic tags with Web Lock acquisition, `openSaves` and dynamic ordered script injection before mount. The [stage 3 baseline](../plans/STAGE_3_BASELINE.md) now records end-to-end preview samples (median 390 / 339 ms before changes and 401 / 343 ms during stage 3), but has no module/lock/recovery/script/first-draw attribution and no device measurements. Phase attribution and Q2 thresholds remain open in 0.7.

Action: repeat the [stage 0 startup protocol](../plans/STAGE_0_BASELINE.md#startup-and-transfer) on the stage 3 release preview for cold and repeat menu and Solo, recording timings, transfer bytes and separate phases. Repeat on the target device matrix under 0.7 before approving limits; do not attribute the unexplained overhead without measurements.

### TD-9 — Alt+V does not open the version dialog while news is open

`src/ui/NewsDialog.vue` (`handleKey`), `src/main.js` (`window.onkeydown`).

The news dialog installs a capture keydown listener on `document` and stops propagation for every key except F5. The version shortcut is a bubble-phase `window.onkeydown` handler, so Alt+V does nothing while news is open, although it can open the version dialog over other overlays in the classic UI. Stage 1 verified Alt+V and F5 only outside news.

Action: decide the intended behavior. Allow `Alt+V` explicitly in `handleKey` if the version dialog should stay reachable, or document the limitation. Revisit with the dialog stack in 4.1.

### TD-10 — No automated coverage for Vue components and bootstrap DOM bindings

`src/ui/NewsDialog.vue`, `src/backup-ui.js`, `src/app.js` (`block`), `tests/`, `package.json`.

The Node suite covers classic scripts plus the storage, backup, map-validation and startup modules, but no test mounts Vue, imports a `.vue` file or exercises `bindBackup`, the startup error screen, retry focus or the news keyboard and focus behavior. Stage 3 added VM-fragment tests for session, results and parts of the editor/result flow, still without a DOM or real-settlement integration harness (TD-12). Those flows rely on the manual browser checklist in [DEVELOPMENT.md](DEVELOPMENT.md#migration-verification), and the repository has no DOM harness dependency. Related: TD-4, TD-12.

Action: before 4.1 expands the Vue surface, choose a test approach: a small DOM harness on the existing `node:test` runner, or the browser checklist as the explicit acceptance method. If a harness is added, start with mount, Escape and Tab focus, and backup-dialog confirmation tests.

### TD-11 — Storage failure during first-frame wait can be hidden; session ignores `writer.failed`

`src/game-loading.js` (`frameRendered`), `src/session.js` (`blocked`), `src/app.js` (`block`), `src/main.js` (`loadBattle`, `gameLoop`, `onkeydown`, `goToMenuNoReload`), `src/pause-menu.js` (pause DOM is appended outside `#gameRoot`).

`window.gameSession.blocked` covers only `stopped` and a pending session commit. A failed ordinary writer flush (for example, the deferred `tankSelected` write after battle preparation) sets `gameStorage.failed` and calls `app.block()`, but the frame loop and input guards keep running. If the failure happens while `GameLoading.waitingForFrame` is true, the next render calls `frameRendered()`, which hides `#gameLoading` without checking its error state. The error screen and retry disappear while `#gameRoot` stays inert, gameplay continues, and the pause menu appended to `body` is not inert. A permanently lost owner leaves retry failing without a reload path.

Action: include `gameStorage.failed` in the session blocked state or stop/pause the session in `block()`, make `frameRendered()` ignore the error screen, and offer a reload escape after permanent ownership loss. Cover a real `openSaves` failure before the first battle frame in a test. Related: TD-12, TD-15.

### TD-12 — Stage 3 settlement and lifecycle coverage is mostly manual

`tests/session.test.js`, `tests/results.test.js`, `tests/critical-fixes.test.js`, `tests/bug-fixes.test.js`, `plans/VUE_MIGRATION_PLAN.md` (3.7).

Stage 3 added unit-fragment tests for session scheduling, generic map/profile staging, result deltas and a few physics/result boundaries. Plan 3.7 requires real `openSaves` failure injection on initial read, mirror and profile writes, verification, settlement retry with an untouched slot B, stale retries after owner loss or close, and map quota errors on edit/rename/delete/import. Those cases, plus the browser matrix for Imitator exit/trial/training, lethal Kvant overload, visibility/music, pagehide/Back and editor mouseleave/retry, remain manual. Settlement tests stub `gameStorage.stageProfile`; some test contexts still stub removed `addIndividualTankTrophies`/`loseIndividualTankTrophies` functions.

Action: add integration tests using `tests/save-store.cjs` and the real `openSaves`, cover the `GameLoading` error state, editor hide/pagehide/retry and Imitator/training/Kvant paths, and remove obsolete stubs. Keep browser checks for device-only behavior.

### TD-13 — Map editor edge gaps after stage 3 autosave

`src/mapeditor.js` (`loadBtn`, `playBtn`, `deleteMapByName`, `importMeg`, `meNewBtn`, `meSaveBtn`, `nameInput` handlers, `editorBack`, `closeEditor`, `applyBotTank`), `index.html` (`meMapName`).

Autosave covers gestures, settings, undo and rename, but several 3.3 boundary rules are only implicit:

- `New`, loading another map from the list, list play, delete and import do not explicitly finish the current draft or an in-progress gesture before switching.
- A typed but uncommitted map name can be lost on `document.hidden`, `pagehide`, `editorBack`, or Escape while `nameInput` has focus; `closeEditor` only calls the gesture hook.
- `meSaveBtn` uses `mapKey()` rather than the field candidate, so after a rejected rename it can still save the old map and report success; blur-triggered rename followed by Save also writes twice.
- `applyBotTank` writes the map when no draft is dirty; `importMeg` has no `FileReader.onerror` toast; `meNewBtn` confirms only when `meObjects.length` is nonzero, so a messages/triggers-only draft is discarded without confirmation.

Action: route these paths through the finish-pending-edits helper, define the invalid-rename/save and close semantics, add file-read error handling, and cover them in editor tests. Related: TD-2, TD-3.

### TD-14 — Training exit with a transformed Imitator loses the selection in offline mode

`src/main.js` (`trainingExitBtn` handler, `maybeReload`, `goToMenuNoReload`, `restoreCombatForm`).

The training exit button restores `_preTankType` and clears it before calling `maybeReload()`. With `settingOffline` enabled, `maybeReload()` calls `goToMenuNoReload()`, which first runs `restoreCombatForm()`. A transformed Imitator sets `tankType = 'imitator'`; the already cleared `_preTankType` cannot restore the previous selection. The default reload path masks this bug. The button also still uses the legacy `maybeReload` path.

Action: call `restoreCombatForm()` before consuming `_preTankType` (or use the session exit command only), and test transformed Imitator training exit with offline mode off and on. Stage 4 replaces the legacy return path.

### TD-15 — Back command has no consumed/navigation result for stage 4

`src/main.js` (`window.sessionBack`), `src/mapeditor.js` (`window.editorBack`).

`window.sessionBack()` returns `undefined` for every case, including the root menu, a consumed editor dialog, pause and results. Stage 4.1–4.2 must decide whether browser history should navigate, so the command needs an explicit result (handled/root/deferred) and a clear answer while result presentation is pending. The pause DOM outside `#gameRoot` should also move under the session or error lock root (TD-11).

Action: define and return the Back command result before wiring browser history; test root, dialogs, pause, pending result and editor.

### TD-16 — Delayed ability work is discarded while paused instead of being deferred

`src/physics.js` (`createElectricChain` timer), `src/main.js` (`fireMobileUlt`, `resetTouch`).

The electric chain timeout checks `!isPaused()` and `gameState === 'playing'` when it fires. Pausing inside the 50 ms chain window drops the remaining chain segment instead of waiting for resume. The mobile ability timer is cleared by `releaseInputs`/`resetTouch`, cancelling the 80 ms key pulse on pause. Obsolete battle IDs are guarded, but pause-freeze semantics for delayed damage are not defined.

Action: decide whether delayed effects resume with remaining time or intentionally cancel, document it, and test pause/background during an electric chain and mobile ability input. Related: 3.4.

### TD-17 — Minor settlement behavior changes

`src/main.js` (`settleBattle`, `onBattleWin`).

- A loss fully protected by both trophy floors still stages `tankTrophiesData` (`personal + -0` writes a zero entry) and saves, unlike the old `loseTrophies` no-op. Skip the profile write when both deltas are zero while still resolving the result.
- Hidden legacy `war` wins no longer call `onBattleWin`, because `settleBattle` returns before the reward table for modes without rewards; the old result view counted every non-trial/non-custom win. Decide whether legacy wins still count or explicitly keep them uncounted.

Action: confirm intended behavior and add focused tests.

## Stage 3 review items

Checked against `84c8d93` after reading the stage 3 diff and current source; `npm test` passed 438 of 438 tests and `npm run build` completed. Verified implemented and matching the approved stage 3 behavior:

- Settlement is centralized in `settleBattle` with `resultDeltas`; base, bonus, token and floor calculations match the economy table. `physics.js`, `main.js` and `bot.js` loss/win paths route through it; `win-lose.js` no longer awards or saves during presentation; `updateCoinDisplay` no longer saves.
- Imitator progress uses the launch vehicle (`battleVehicle`) and `restoreCombatForm`; Kvant overload calls `loseModeTrophies`; legacy `war` loss paths and the undefined `gainTrophies` calls were cleaned.
- Map autosave, in-place rename with conflict handling, undo persistence, empty-map save, import collision suffix and limits, and session retry UI are present. Editor state and `me_maps` staging remain intact after write failures.
- Session frame scheduling, pagehide teardown order, visibility pause/music guard, first-draw loading ownership, and `window.sessionBack`/`editorBack` direct commands are wired.

| # | Finding after stage 3 | Status |
| --- | --- | --- |
| 1 | Storage failure during first-frame wait or outside a session commit can hide the error screen or leave the loop running | Open, first to close: TD-11 |
| 2 | Real `openSaves` settlement/retry, lifecycle, music and browser-only stage 3 paths lack automated coverage | Open: TD-12 |
| 3 | Editor boundary cleanup, pending-name commit and no-op writes | Open: TD-13 |
| 4 | Offline training exit after transformed Imitator | Open: TD-14 |
| 5 | `sessionBack` does not report consumed/root for router wiring; pause DOM outside inert root | Open: TD-15 |
| 6 | Delayed electric/mobile ability work during pause | Open: TD-16 |
| 7 | Fully protected loss writes zero entry; legacy war win achievement change | Open: TD-17 |
| 8 | Startup phase attribution and Q2 thresholds | Open: TD-8; stage 3 baseline samples recorded, no device evidence |

All other stage 3 checks matched the plan without a new blocking defect. The reviewed code is committed on `megration-vue` at `84c8d93` (clean before this debt update, although the stage description mentioned uncommitted working-tree changes); no publication to `main` was performed or checked here.

## Stage 1 review items

Checked against `7438767` after stage 2. Items not linked to open TDs are resolved.

| # | Finding after stage 1 | Status |
| --- | --- | --- |
| 1 | Different mounting order in dev and build (module in head vs end of body) | Resolved by stage 2: the bootstrap loads the classic chain in both modes, mounts Vue after the scripts and before `megare-ready`, and the order is documented in ARCHITECTURE. |
| 2 | Repeat menu +76.6 ms and unapproved performance limits | Open: TD-8; stage 2 changed startup again without new measurements. |
| 3 | Alt+V ignored while news is open | Open, low priority: TD-9. |
| 4 | Classic-script format for stage 2 modules during startup | Resolved: recovery and startup live in `src/app.js`; classic callers read `window.gameStorage`, `window.mapRules` and `window.removeNeutralMapData` provided before the chain loads, identically in dev and builds. |
| 5 | No automated tests for the Vue dialog | Open: TD-10; the Node suite still has no Vue or DOM harness, and stage 2 added untested bootstrap and backup-dialog bindings. |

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

Physical phone behavior, installed-app transfer, device-specific storage quotas and real browser cache admission remain unverified. They belong to [stage 0.7](../plans/VUE_MIGRATION_PLAN.md#stage-0), [stage 5](../plans/VUE_MIGRATION_PLAN.md#stage-5) and [stage 6](../plans/VUE_MIGRATION_PLAN.md#stage-6). Stage 2 and stage 3 exit criteria do not require them; stage 3 browser checks are recorded in the [plan verification](../plans/VUE_MIGRATION_PLAN.md#stage-3-verification).
