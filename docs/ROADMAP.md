# MEGARE roadmap

## Direction and decision status

| Status | Scope |
| --- | --- |
| Running today | One HTML page, classic JavaScript, Canvas 2D, DOM menus, local profiles and maps, browser audio, bot battles and GitHub Pages publication from `main`. The migration branch completes the Vue SPA (stages 1–4): Vue screens and dialogs, hash routes, in-place profile switching, release and beta builds, local save transfer, save recovery and [desktop baseline measurements](../plans/STAGE_0_BASELINE.md). See [Architecture](ARCHITECTURE.md). |
| Requested direction | Move the interface to a Vue SPA. Support installation as a web app on iOS and Android in a later PWA release. Preserve the playable game, progression and map compatibility. |
| Approved approach | Vue 3 and Vue Router from the first Vue mount in stage 1, JavaScript, Vite, incremental ES modules and a persistent Canvas game loop. A Render Static Site at `megare.epicvales.online` (EpicVales Studio), built from the repository root with manual deploys, replaces GitHub Pages as the target; the old game stays in `main`. See [Vue migration](VUE_MIGRATION.md) and the [decision register](../plans/VUE_MIGRATION_SPEC.md#2-approved-decisions-and-remaining-details). |
| Open | Installable web app package (stage 6) and offline play with safe updates (stage 7), implemented and tested locally. Hosting, DNS, deployment and checks on real phones are the owner's own work; physical-device performance and numeric budgets are the owner's separate task. |

The [technical specification](../plans/VUE_MIGRATION_SPEC.md) records decisions D1–D8 and acceptance for these milestones. The [implementation plan](../plans/VUE_MIGRATION_PLAN.md) breaks each one into ordered tasks, checks and rollback steps. No release dates or deployments have been approved.

## Proposed milestones

| Stage | Deliverable | Evidence needed to proceed |
| --- | --- | --- |
| 0. Establish a baseline | Local build, portable tests, synthetic saves, maps, browser captures and proposed device targets are [recorded](../plans/STAGE_0_BASELINE.md). | Both LF and CRLF runs passed 409 cases. Local baseline evidence is available. |
| 1. Build a pilot | The release build runs the Vue news dialog alongside the original game loop. Dev and beta builds retain developer tools. | [Stage 1 verification](../plans/VUE_MIGRATION_PLAN.md#stage-1-verification) records clean builds, LF/CRLF tests, desktop and emulated-touch journeys, and startup timings. |
| 2. Protect player data | The migration branch gates startup with Web Locks and supports [JSON backup, full replacement and rollback](../README.md#transfer-saves-on-the-migration-branch). | [Stage 2 verification](../plans/VUE_MIGRATION_PLAN.md#stage-2-verification) covers separate browser origins, interrupted writes, recovery and stale tabs. Repeat installed transfers in stage 6. |
| 3. Separate game and UI effects | The migration branch has a [session scheduler](../src/session.js), changed HUD snapshots, one-time settlement and map autosave. See [stage 3 verification](../plans/VUE_MIGRATION_PLAN.md#stage-3-verification). | Standard and custom start, pause, both restart paths, trial restoration, training, results and menu exhibition pass. Reopening a result cannot award twice. |
| 4. Complete the Vue SPA | Vue owns screens and dialogs. A single session keeps the battlefield canvas and game loop across ordinary navigation. | [Stage 4 verification](../plans/VUE_MIGRATION_PLAN.md#stage-4-verification) records desktop and emulated-touch journeys, repeated restarts, listener counts, save deltas and both local launch comparisons. |
| 5. Host the release (owner) | Deploy the release build to a Render Static Site at `megare.epicvales.online`. Old-origin GitHub Pages saves are not migrated; the new origin starts fresh. | Owner's own work, outside the agent plan: deployment, DNS, HTTPS, backup restore and rollback checks. |
| 6. Build the installable package | Manifest, stable icons, head metadata, install guidance in Russian and standalone styles. | [Stage 6 verification](../plans/VUE_MIGRATION_PLAN.md#stage-6) records local builds and tests; installation on real phones is the owner's check. |
| 7. Offline play and safe updates | Build-generated asset list, scoped service worker, readiness status replacing the legacy toggle and an update notice accepted from the menu. | [Stage 7 verification](../plans/VUE_MIGRATION_PLAN.md#stage-7) records local builds and tests; airplane-mode and device checks are the owner's. |

Stages 1 and 2 can be explored independently. Hosting previews can begin with the first build. Keep production origin changes separate from changes to the save format. Each migrated screen should be releasable with the rest of the game still working.

## Questions for the technical specification

| Decision to make | Proposed default and what would change it |
| --- | --- |
| Where will players return? | Approved (D7): Render Static Site at `https://megare.epicvales.online`, built from the repository root with manual deploys from the EpicVales Studio Render account; the old game stays in `main` and old-origin saves are not migrated. Remaining: the owner's Render branch setting. |
| Which clients must be supported? | Approved (D3): web app with PWA installation where supported; desktop, iPhone Safari, Android Chrome, both orientations and a lower-end phone. The [proposed minimums](../plans/STAGE_0_BASELINE.md#device-matrix) are recorded. Checks on real phones are the owner's verification. Direct-file launch is retired (D2). |
| How much should work offline? | Approved (D8): the installed PWA includes the full asset set at install; the browser offers an explicit offline download, and a readiness status replaces the legacy toggle; a waiting worker updates after the player accepts a menu notice. Remaining: the worker and readiness UI in stage 7 with local asset-size measurements; quota checks on real phones are the owner's. |
| What happens to player data? | Approved (D5). Block a second tab sharing the same saves. Preview and confirm full replacement, keep shared legacy choices local and retain one rollback point until the next successful import. [Stage 2](../plans/VUE_MIGRATION_PLAN.md#stage-2) covers startup, storage limits and recovery tests. |
| What should navigation and interruptions do? | Approved (D6). Back in combat and backgrounding pause play. Resume requires player action. Stage 3 saves applied map changes automatically and renames in place. Stage 4 links all permanent screens. Live battles and drafts have no URL. Clean history URLs still require approval. |
| What is acceptable performance? | The migration uses local comparisons and lifecycle checks. Device-specific benchmarks and budget approval follow the release and installation of the complete PWA. Use logs collected by the owner for later optimization decisions. |
| Should local developer commands ship? | Approved (D4): console, gestures, `godMode`, maintenance panel, profiler and AI debug sit behind one development flag; a test/beta build enables it, the clean release build has none of it. The plan's developer registry lists the modules. |
| How will the Vue interface and the build be tested? | Approved (D1): keep `node:test`; browser checks run locally against the preview build before a manual deploy; Render provides the build from the repository root. No separate CI pipeline or smoke-test runner is planned. |

See the [decision register](../plans/VUE_MIGRATION_SPEC.md#2-approved-decisions-and-remaining-details) for the approved decisions and their remaining details. Use the [verification matrix](DEVELOPMENT.md#migration-verification) and [game rules](GAME_DESIGN.md) when reviewing results.

## Continuing game and platform goals

- After the PWA is released, complete the [separate physical-device profiling task](../plans/VUE_MIGRATION_PLAN.md#post-migration-performance-profiling). The agent adds the beta-only profiler commands and local log export; the owner measures the installed build on available hardware and the results decide budgets and optimizations.
- Keep improving [vehicle-specific bot tactics](GAME_DESIGN.md#ai-and-maps) independently of the UI migration.
- Preserve a simple, self-contained experience and keep desktop packaging as a separate objective. Desktop runtime and distribution remain open.
- Continue separating rules, physics and AI from rendering and browser services. An independent authoritative simulation and possible multiplayer remain longer-term objectives. Transport, server hosting and client/server responsibilities require separate design work.
