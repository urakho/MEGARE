# MEGARE roadmap

## Direction and decision status

| Status | Scope |
| --- | --- |
| Running today | One HTML page, classic JavaScript, Canvas 2D, DOM menus, local profiles and maps, browser audio, bot battles and GitHub Pages publication from `main`. The migration branch adds the Vue shell, hash routes and in-place profile switching, release and beta builds, local save transfer and [desktop baseline measurements](../plans/STAGE_0_BASELINE.md). See [Architecture](ARCHITECTURE.md). |
| Requested direction | Move the interface to a Vue SPA. Support installation as a web app on iOS and Android in a later PWA release. Preserve the playable game, progression and map compatibility. |
| Approved approach | Vue 3 and Vue Router from the first Vue mount in stage 1, JavaScript, Vite, incremental ES modules and a persistent Canvas game loop. A Render Static Site at `megare.epicvales.online` (EpicVales Studio), built from the repository root with manual deploys, replaces GitHub Pages as the target; the old game stays in `main`. See [Vue migration](VUE_MIGRATION.md) and the [decision register](../plans/VUE_MIGRATION_SPEC.md#2-approved-decisions-and-remaining-details). |
| Open | Native functional verification of browser and installation targets in stages 6–7, the Render branch setting and release dates. Physical-device performance and numeric budgets are deferred to the separate post-migration task. |

The [technical specification](../plans/VUE_MIGRATION_SPEC.md) records decisions D1–D8 and acceptance for these milestones. The [implementation plan](../plans/VUE_MIGRATION_PLAN.md) breaks each one into ordered tasks, checks and rollback steps. No release dates or deployments have been approved.

## Proposed milestones

| Stage | Deliverable | Evidence needed to proceed |
| --- | --- | --- |
| 0. Establish a baseline | Local build, portable tests, synthetic saves, maps, browser captures and proposed device targets are [recorded](../plans/STAGE_0_BASELINE.md). | Both LF and CRLF runs passed 409 cases. Local baseline evidence is available. |
| 1. Build a pilot | The release build runs the Vue news dialog alongside the original game loop. Dev and beta builds retain developer tools. | [Stage 1 verification](../plans/VUE_MIGRATION_PLAN.md#stage-1-verification) records clean builds, LF/CRLF tests, desktop and emulated-touch journeys, and startup timings. |
| 2. Protect player data | The migration branch gates startup with Web Locks and supports [JSON backup, full replacement and rollback](../README.md#transfer-saves-on-the-migration-branch). | [Stage 2 verification](../plans/VUE_MIGRATION_PLAN.md#stage-2-verification) covers separate browser origins, interrupted writes, recovery and stale tabs. Repeat installed transfers in stage 6. |
| 3. Separate game and UI effects | The migration branch has a [session scheduler](../src/session.js), changed HUD snapshots, one-time settlement and map autosave. See [stage 3 verification](../plans/VUE_MIGRATION_PLAN.md#stage-3-verification). | Standard and custom start, pause, both restart paths, trial restoration, training, results and menu exhibition pass. Reopening a result cannot award twice. |
| 4. Complete the Vue SPA | Move screens in small steps, replace remaining reload-based navigation and retire superseded global handlers. | Profile creation, switching and deletion, shops, rewards, editor and battle flows work without document reload. No stale input, detached previews or leaked state between profiles. Complete local desktop and emulated-touch journeys and compare available local measurements to stage 0. |
| 5. Validate hosting | Prepare the production build on Render at `megare.epicvales.online`; deploys are manual from the Render account. Old-origin GitHub Pages saves are not migrated; the new origin starts fresh. | Test fresh launch, refresh, asset paths, HTTPS, backup restore and rollback. Publish only after release authorization. |
| 6. Validate installation | Add a manifest, stable icons and platform guidance on the chosen origin. | Install and relaunch on real iOS and Android devices, check touch controls, safe areas, audio, Back and save transfer between browser and installed app. |
| 7. Release offline play for the installed app | Add a scoped service worker, the full asset set at install, and safe updates with a menu notice. The browser version adds an explicit offline download and an honest readiness status. | Cold launch and complete the supported modes, shop and editor in airplane mode, in the installed app and after the browser download. Exercise failed downloads, low storage, a waiting update during a match, multiple tabs and recovery. |

Stages 1 and 2 can be explored independently. Hosting previews can begin with the first build. Keep production origin changes separate from changes to the save format. Each migrated screen should be releasable with the rest of the game still working.

## Questions for the technical specification

| Decision to make | Proposed default and what would change it |
| --- | --- |
| Where will players return? | Approved (D7): Render Static Site at `https://megare.epicvales.online`, built from the repository root with manual deploys from the EpicVales Studio Render account; the old game stays in `main` and old-origin saves are not migrated. Remaining: the Render branch setting. |
| Which clients must be supported? | Approved (D3): web app with PWA installation where supported; desktop, iPhone Safari, Android Chrome, both orientations and a lower-end phone. The [proposed minimums](../plans/STAGE_0_BASELINE.md#device-matrix) are recorded, with native functional verification in stages 6–7. Direct-file launch is retired (D2). |
| How much should work offline? | Approved (D8): the installed PWA includes the full asset set at install; the browser offers an explicit offline download, and a readiness status replaces the legacy toggle; a waiting worker updates after the player accepts a menu notice. Remaining: quota checks and byte measurements in stage 7. |
| What happens to player data? | Approved (D5). Block a second tab sharing the same saves. Preview and confirm full replacement, keep shared legacy choices local and retain one rollback point until the next successful import. [Stage 2](../plans/VUE_MIGRATION_PLAN.md#stage-2) covers startup, storage limits and recovery tests. |
| What should navigation and interruptions do? | Approved (D6). Back in combat and backgrounding pause play. Resume requires player action. Stage 3 saves applied map changes automatically and renames in place. Stage 4 links all permanent screens. Live battles and drafts have no URL. Clean history URLs still require approval. |
| What is acceptable performance? | The migration uses local comparisons and lifecycle checks. Device-specific benchmarks and budget approval follow the release and installation of the complete PWA. Use logs collected by the owner for later optimization decisions. |
| Should local developer commands ship? | Approved (D4): console, gestures, `godMode`, maintenance panel, profiler and AI debug sit behind one development flag; a test/beta build enables it, the clean release build has none of it. The plan's developer registry lists the modules. |
| How will the Vue interface and the build be tested? | Approved (D1): keep `node:test`; browser checks run locally against the preview build before a manual deploy; Render provides the build from the repository root. No separate CI pipeline or smoke-test runner is planned. |

See the [decision register](../plans/VUE_MIGRATION_SPEC.md#2-approved-decisions-and-remaining-details) for the approved decisions and their remaining details. Use the [verification matrix](DEVELOPMENT.md#migration-verification) and [game rules](GAME_DESIGN.md) when reviewing results.

## Continuing game and platform goals

- After stage 7, complete the [separate physical-device profiling task](../plans/VUE_MIGRATION_PLAN.md#post-migration-performance-profiling). Extend the beta-only admin profiler and local log export, let the owner measure the installed build on available hardware, then review the results and decide on budgets and optimizations.
- Keep improving [vehicle-specific bot tactics](GAME_DESIGN.md#ai-and-maps) independently of the UI migration.
- Preserve a simple, self-contained experience and keep desktop packaging as a separate objective. Desktop runtime and distribution remain open.
- Continue separating rules, physics and AI from rendering and browser services. An independent authoritative simulation and possible multiplayer remain longer-term objectives. Transport, server hosting and client/server responsibilities require separate design work.
