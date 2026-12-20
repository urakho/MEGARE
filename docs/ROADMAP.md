# MEGARE roadmap

## Direction and decision status

| Status | Scope |
| --- | --- |
| Running today | One HTML page, classic JavaScript, Canvas 2D, DOM menus, local profiles and maps, browser audio, bot battles and GitHub Pages publication from `main`. See [Architecture](ARCHITECTURE.md). |
| Requested direction | Move the interface to a Vue SPA. Support installation as a web app on iOS and Android in a later PWA release. Preserve the playable game, progression and map compatibility. |
| Recommended starting point | Vue 3, JavaScript, Vite, incremental ES modules and a persistent Canvas game loop. Pilot a Render Static Site while Pages stays available. See [Vue migration](VUE_MIGRATION.md) for trade-offs and technical details. |
| Open | Production host and domain, supported devices, offline content, save transfer policy, URLs and Back behavior, performance budgets, direct file launch, developer tools in published builds, UI test tooling and release dates. |

The [draft technical specification](../plans/VUE_MIGRATION_SPEC.md) defines acceptance for these milestones. The [implementation plan](../plans/VUE_MIGRATION_PLAN.md) breaks each one into ordered tasks, checks and rollback steps. No release dates or deployments have been approved.

## Proposed milestones

| Stage | Deliverable | Evidence needed to proceed |
| --- | --- | --- |
| 0. Establish a baseline | Record existing flows, representative saves and maps, browser timings and the [test baseline](DEVELOPMENT.md#tests). Make source extraction portable across LF and CRLF. | The unmodified test command passes on target development and CI systems. Document initial load, frame times, memory and asset requests on selected desktop and phone hardware; the existing [profiler](DEVELOPMENT.md#performance-diagnosis) covers only instrumented JavaScript calls. |
| 1. Build a pilot | Produce a static build with the original loop and one Vue news dialog. Keep production Pages unchanged. | A clean checkout builds. The built app works under both `/` and `/MEGARE/`. Repeated dialog use leaves one handler per action and no extra main loop. Check the published file list and decide whether local developer commands ship in it. |
| 2. Protect player data | Isolate profile, settings and map writes. Introduce a versioned backup and restore path. Test the exporter on the old application. | Restore legacy and current data on a separate origin. Verify inactive slots, purchases, queues, cosmetics, triggers, drafts and settings. Run the [restore checks](VUE_MIGRATION.md#restore-checks) for failed imports and stale tabs. |
| 3. Separate game and UI effects | Add explicit session lifecycle, screen transitions, changed HUD values and one-time result handling. Retain current update order and Canvas drawing. | Standard and custom start, pause, both restart paths, trial restoration, training, results and menu exhibition pass. Reopening a result cannot award twice. |
| 4. Complete the Vue SPA | Move screens in small steps, replace remaining reload-based navigation and retire superseded global handlers. | Profile creation, switching and deletion, shops, rewards, editor and battle flows work without document reload. No stale input, detached previews or leaked state between profiles. Compare to stage 0. |
| 5. Validate hosting | Preview the production build on Render or retain built Pages. Choose a stable origin. Provide export on the existing site before a move. | Test fresh launch, refresh, asset paths, HTTPS, restore, rollback and access to the old exporter. Publish only after the host decision. |
| 6. Validate installation | Add a manifest, stable icons and platform guidance on the chosen origin. | Install and relaunch on real iOS and Android devices, check touch controls, safe areas, audio, Back and save transfer between browser and installed app. |
| 7. Release agreed offline features | Add a scoped service worker, cache budget, readiness status and safe updates. | Cold launch and complete each promised scenario in airplane mode. Exercise failed downloads, low storage, a waiting update during a match, multiple tabs and recovery. |

Stages 1 and 2 can be explored independently. Hosting previews can begin with the first build. Keep production origin changes separate from changes to the save format. Each migrated screen should be releasable with the rest of the game still working.

## Questions for the technical specification

| Decision to make | Proposed default and what would change it |
| --- | --- |
| Where will players return over the next few years? | Retain the existing address during development. Evaluate Render with a test deployment. If switching, choose the final domain before promoting installation and define how long the old exporter stays available. |
| Which clients must be supported? | Name minimum iOS/Safari and Android/Chrome versions, a lower-end phone, desktop browsers and orientations. Decide whether downloads opened directly from disk remain a product requirement. |
| How much should work offline? | Begin with menu, solo, training and local progress after preparation. Specify all other modes, map import, music, cosmetic visibility, maximum download size and behavior under storage pressure. |
| What happens to player data? | Prefer a local backup with explicit restore. Decide how to handle conflicts, multiple tabs and interrupted writes. Cloud sync and accounts require a separate decision. |
| What should navigation and interruptions do? | Begin with in-memory screens. Specify shared links, Back/Escape, background pause, OS termination, unsaved drafts and safe update timing. |
| What is acceptable performance? | Measure before setting numbers. Set limits for cold and warm time to first playable frame, transferred bytes, p95 frame duration, memory after repeated restarts and offline footprint per target device. |
| Should local developer commands ship? | Decide whether `src/admin.js`, its menu gestures and its wipe command remain in a published build or only in a local development build. |
| How will the Vue interface and the build be tested? | Keep `node:test` for game logic. Add a component or browser test runner only for migrated screens where automated checks earn their cost. Let CI run the build and the suite before publishing to Pages or Render. |

See the [decision register](../plans/VUE_MIGRATION_SPEC.md#2-decisions-to-record-before-implementation-or-release) for when each question needs an answer. Use the [verification matrix](DEVELOPMENT.md#migration-verification) and [game rules](GAME_DESIGN.md) when reviewing results.

## Continuing game and platform goals

- Keep improving [vehicle-specific bot tactics](GAME_DESIGN.md#ai-and-maps) independently of the UI migration.
- Preserve a simple, self-contained experience and keep desktop packaging as a separate objective. Desktop runtime and distribution remain open.
- Continue separating rules, physics and AI from rendering and browser services. An independent authoritative simulation and possible multiplayer remain longer-term objectives. Transport, server hosting and client/server responsibilities require separate design work.
