# Technical debt and follow-ups

Known non-blocking issues verified against `7438767` after stage 2. Nothing here blocks stage 3. Address each item before the stage that exposes it, and remove the entry when it is fixed.

## Open items

### TD-1 — Unreadable local saves have no player-facing recovery path

`src/app.js` (`start`, `block`), `src/saves.js` (`recover`, `recoveryCopy`).

The service correctly refuses to overwrite corrupt data. However, invalid JSON or a rejected field blocks startup with only «Повторить», which reloads into the same error. When no verified recovery snapshot exists, the player cannot download raw data or reset only MEGARE keys from inside the game; clearing site data loses everything.

Action: before stage 5, add actionable Russian guidance and a safe owner-only path (download raw values for support and/or a confirmed reset that keeps the original bytes until replacement). Check corrupt `megare_profiles`, `tankUpgrades` or `me_maps` on a clean device without `megare_operation`.

### TD-2 — Export rejects live data through the import validator

`src/backup.js` (`exportBackup` → `validate`), `src/main.js` (`saveCatalog`).

Export runs the same strict checks as import, so one value outside current catalogs blocks the whole file: negative balances (for example `tankParts` after the developer `/unpart` command), removed avatar, title, achievement or offer IDs, a map key different from its `name`, names over 128 UTF-16 code units, or more than 256 maps. Backup fails in beta after admin commands and for long-lived legacy profiles.

Action: test with a broad legacy profile and populated catalogs. Either report the blocking profile, map or field explicitly, or validate structure and limits on export while keeping full catalog checks on import. Related: TD-3.

### TD-3 — Map editor does not enforce backup limits

`src/mapeditor.js` (`saveMap`, `importMeg`), `src/map-validation.js`, `src/backup.js` (`MAX_NAME`, `MAX_MAPS`).

The editor input caps names at 32 characters, but `importMeg` accepts `data.name` of any length, the collision suffix (` (импорт N)`) can push long names past 128, and the saved map count is unbounded. Such maps play normally but make every backup export fail.

Action: enforce the same 128-code-unit name and 256-map limits on import and save, with Russian messages, or align both paths on one set of limits. Test boundary names and suffix growth.

### TD-4 — Backup validation coverage for titles, achievements and the cosmetic shop

`tests/backup.test.js`, `tests/fixtures/stage0.json`.

The test catalog has no `title` or `achievement` predicates and empty `offers`; current cases cover vehicles, backgrounds, avatars, maps and container queues. Title (`tank-title:*`, shop and atmospheric), achievement (`any_trio`, `easter_*`, `icon_*`) and populated cosmetic shop branches, including the legacy 5-offer state, rely on manual browser checks.

Action: extend the catalog mock and add a profile fixture with those fields so round-trip and unknown-ID rejection run in `npm test`.

### TD-5 — Minor service and UI edge cases

- `src/saves.js`: `restore` calls `this.rollback()`. Read the snapshot directly or keep the method bound if the API is ever destructured.
- `src/saves.js`: `transition` returns `false` without a message when `owner()` becomes `false` inside `flush`; `src/backup-ui.js` ignores that return. Only an external generation or active-slot change triggers it.
- `src/app.js`: a successful retry clears `inert` on `#gameRoot` even when startup has not finished. A flush failure during startup followed by an immediate retry can unlock the DOM early.
- `src/app.js`: malformed `megare_operation` JSON raises `SyntaxError`, which falls into the generic storage message in `block()`.
- `src/backup-ui.js`: closing `#backupDialog` does not restore focus to the opener. Finish with the Vue dialog stack in 4.1.

### TD-6 — Unused `tankDevUnlocked` profile key

`src/saves.js`, `src/main.js` (`createProfile`), `src/backup.js`.

No gameplay code reads it; new profiles still write `'false'`, and the key travels in the flat mirror. It is already excluded from portable files. Remove the writes or retire the key when a save-format change makes that safe; existing profiles stay compatible.

### TD-7 — Blocked tabs still download and evaluate the Vue entry

`src/app.js`, `index.html` module entry.

A non-owner tab blocks startup and makes no writes, but the module bundle still downloads and runs before the lock check completes. Measure on low-end devices in 0.7 or stage 6 before adding lazy loading for non-critical Vue parts.

### TD-8 — Startup timings are stale after stage 2 and repeat-menu overhead is unexplained

`plans/VUE_MIGRATION_PLAN.md` (stage 1 verification table), `src/app.js`, `src/saves.js`, `vite.config.mjs`.

Stage 1 preview measurements were 346.9 ms cold and 391.5 ms repeat menu against stage 0's 365.6 ms and 314.9 ms: the repeat menu was 76.6 ms (about 24 %) slower while the entry added 176 KB of Vue and Vue Router. Stage 2 then replaced static deferred classic tags with Web Lock acquisition, `openSaves` and dynamic ordered script injection before mount, and the local release entry bundle now measures 198.40 kB (64.98 kB gzip), but stage 2 verification records no timings. The current startup cost and the cause of the repeat regression are unknown, and Q2 thresholds remain open in 0.7.

Action: repeat the [stage 0 startup protocol](../plans/STAGE_0_BASELINE.md#startup-and-transfer) on the stage 2 release preview for cold and repeat menu and Solo, recording timings and transfer bytes. Profile whether module evaluation, lock and recovery, or dynamic script loading causes the overhead. Do this before stage 4 grows the Vue bundle and before approving limits in 0.7.

### TD-9 — Alt+V does not open the version dialog while news is open

`src/ui/NewsDialog.vue` (`handleKey`), `src/main.js` (`window.onkeydown`).

The news dialog installs a capture keydown listener on `document` and stops propagation for every key except F5. The version shortcut is a bubble-phase `window.onkeydown` handler, so Alt+V does nothing while news is open, although it can open the version dialog over other overlays in the classic UI. Stage 1 verified Alt+V and F5 only outside news.

Action: decide the intended behavior. Allow `Alt+V` explicitly in `handleKey` if the version dialog should stay reachable, or document the limitation. Revisit with the dialog stack in 4.1.

### TD-10 — No automated coverage for Vue components and bootstrap DOM bindings

`src/ui/NewsDialog.vue`, `src/backup-ui.js`, `src/app.js` (`block`), `tests/`, `package.json`.

The Node suite covers classic scripts plus the storage, backup, map-validation and startup modules, but no test mounts Vue, imports a `.vue` file or exercises `bindBackup`, the startup error screen, retry focus or the news keyboard and focus behavior. Those flows rely on the manual browser checklist in [DEVELOPMENT.md](DEVELOPMENT.md#migration-verification), and the repository has no DOM harness dependency. Related: TD-4.

Action: before 4.1 expands the Vue surface, choose a test approach: a small DOM harness on the existing `node:test` runner, or the browser checklist as the explicit acceptance method. If a harness is added, start with mount, Escape and Tab focus, and backup-dialog confirmation tests.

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

Physical phone behavior, installed-app transfer, device-specific storage quotas and real browser cache admission remain unverified. They belong to [stage 0.7](../plans/VUE_MIGRATION_PLAN.md#stage-0), [stage 5](../plans/VUE_MIGRATION_PLAN.md#stage-5) and [stage 6](../plans/VUE_MIGRATION_PLAN.md#stage-6). Stage 2 exit criteria do not require them.
