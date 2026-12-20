# MEGARE roadmap

## Direction and decision status

| Status | Scope |
| --- | --- |
| Running today | One HTML page, classic JavaScript, Canvas 2D, DOM menus, local profiles and maps, browser audio, bot battles and GitHub Pages publication from `main`. See [Architecture](ARCHITECTURE.md). |
| Requested direction | Move the interface to a Vue SPA. Support installation as a web app on iOS and Android in a later PWA release. Preserve the playable game, progression and map compatibility. |
| Approved approach | Vue 3 and Vue Router from the first Vue mount in stage 1, JavaScript, Vite, incremental ES modules and a persistent Canvas game loop. A Render Static Site at `megare.epicvales.online` (EpicVales Studio), built from the repository root with manual deploys, replaces GitHub Pages as the target; the old game stays in `main`. See [Vue migration](VUE_MIGRATION.md) and the [decision register](../plans/VUE_MIGRATION_SPEC.md#2-approved-decisions-and-remaining-details). |
| Open | Minimum browser versions, the router URL mode (default: memory or hash history), old-origin save transfer, performance limits after stage 0 measurements, the Render branch setting and release dates. |

The [technical specification](../plans/VUE_MIGRATION_SPEC.md) records decisions D1–D8 and acceptance for these milestones. The [implementation plan](../plans/VUE_MIGRATION_PLAN.md) breaks each one into ordered tasks, checks and rollback steps. No release dates or deployments have been approved.

## Proposed milestones

| Stage | Deliverable | Evidence needed to proceed |
| --- | --- | --- |
| 0. Establish a baseline | Record existing flows, representative saves and maps, browser timings and the [test baseline](DEVELOPMENT.md#tests). Make source extraction portable across LF and CRLF. | The unmodified test command passes on target development and CI systems. Document initial load, frame times, memory and asset requests on selected desktop and phone hardware; the existing [profiler](DEVELOPMENT.md#performance-diagnosis) covers only instrumented JavaScript calls. |
| 1. Build a pilot | Produce a static build with the original loop and one Vue news dialog. Keep the current GitHub Pages release unchanged. | A clean checkout builds. The built app works at the approved `/` base. Repeated dialog use leaves one handler per action and no extra main loop. Check the output contains no developer tooling and no development data. |
| 2. Protect player data | Isolate profile, settings and map writes. Introduce a versioned backup and restore path. Test the exporter on the old application. | Restore legacy and current data on a separate origin. Verify inactive slots, purchases, queues, cosmetics, triggers, drafts and settings. Run the [restore checks](VUE_MIGRATION.md#restore-checks) for failed imports and stale tabs. |
| 3. Separate game and UI effects | Add explicit session lifecycle, screen transitions, changed HUD values and one-time result handling. Retain current update order and Canvas drawing. | Standard and custom start, pause, both restart paths, trial restoration, training, results and menu exhibition pass. Reopening a result cannot award twice. |
| 4. Complete the Vue SPA | Move screens in small steps, replace remaining reload-based navigation and retire superseded global handlers. | Profile creation, switching and deletion, shops, rewards, editor and battle flows work without document reload. No stale input, detached previews or leaked state between profiles. Compare to stage 0. |
| 5. Validate hosting | Prepare the production build on Render at `megare.epicvales.online`; deploys are manual from the Render account. Decide the old-origin save transfer path. | Test fresh launch, refresh, asset paths, HTTPS, restore, rollback and access to the old exporter. Publish only after release authorization. |
| 6. Validate installation | Add a manifest, stable icons and platform guidance on the chosen origin. | Install and relaunch on real iOS and Android devices, check touch controls, safe areas, audio, Back and save transfer between browser and installed app. |
| 7. Release offline play for the installed app | Add a scoped service worker, the full asset set at install, and safe updates with a menu notice. The browser version adds an explicit offline download and an honest readiness status. | Cold launch and complete the supported modes, shop and editor in airplane mode, in the installed app and after the browser download. Exercise failed downloads, low storage, a waiting update during a match, multiple tabs and recovery. |

Stages 1 and 2 can be explored independently. Hosting previews can begin with the first build. Keep production origin changes separate from changes to the save format. Each migrated screen should be releasable with the rest of the game still working.

## Questions for the technical specification

| Decision to make | Proposed default and what would change it |
| --- | --- |
| Where will players return? | Approved (D7): Render Static Site at `https://megare.epicvales.online`, built from the repository root with manual deploys from the EpicVales Studio Render account; the old game stays in `main`. Remaining: the Render branch setting and the old-origin save transfer path. |
| Which clients must be supported? | Approved (D3): web app with PWA installation where supported; desktop, iPhone Safari, Android Chrome, both orientations and a lower-end phone. Remaining: minimum versions recorded from required features in stage 0.7. Direct-file launch is retired (D2). |
| How much should work offline? | Approved (D8): the installed PWA includes the full asset set at install; the browser offers an explicit offline download, and a readiness status replaces the legacy toggle; a waiting worker updates after the player accepts a menu notice. Remaining: quota checks and byte measurements in stage 7. |
| What happens to player data? | Approved (D5): versioned local backup with preview and explicit restore, one active writer per storage area, no merge. Remaining: multi-tab, conflict and recovery details in stage 2. |
| What should navigation and interruptions do? | Approved (D6): no shared battle URLs, pause on backgrounding and resume by player action. Vue Router is added at the first Vue mount in stage 1. Remaining: Back behavior, draft recovery and whether history URLs are ever approved. |
| What is acceptable performance? | Measure before setting numbers. Set limits for cold and warm time to first playable frame, transferred bytes, p95 frame duration, memory after repeated restarts and offline footprint per target device. |
| Should local developer commands ship? | Approved (D4): console, gestures, `godMode`, maintenance panel, profiler and AI debug sit behind one development flag; a test/beta build enables it, the clean release build has none of it. The plan's developer registry lists the modules. |
| How will the Vue interface and the build be tested? | Approved (D1): keep `node:test`; browser checks run locally against the preview build before a manual deploy; Render provides the build from the repository root. No separate CI pipeline or smoke-test runner is planned. |

See the [decision register](../plans/VUE_MIGRATION_SPEC.md#2-approved-decisions-and-remaining-details) for the approved decisions and their remaining details. Use the [verification matrix](DEVELOPMENT.md#migration-verification) and [game rules](GAME_DESIGN.md) when reviewing results.

## Continuing game and platform goals

- Keep improving [vehicle-specific bot tactics](GAME_DESIGN.md#ai-and-maps) independently of the UI migration.
- Preserve a simple, self-contained experience and keep desktop packaging as a separate objective. Desktop runtime and distribution remain open.
- Continue separating rules, physics and AI from rendering and browser services. An independent authoritative simulation and possible multiplayer remain longer-term objectives. Transport, server hosting and client/server responsibilities require separate design work.
