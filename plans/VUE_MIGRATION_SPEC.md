# MEGARE technical specification for Vue 3, SPA and PWA

**Status** — Decisions D1–D8 approved by the project owner. The target is a Vue 3 single-page application followed by an installable progressive web app for iOS and Android at `https://megare.epicvales.online`. Stages 0–4 and the [installation](VUE_MIGRATION_PLAN.md#stage-6-verification) and [offline](VUE_MIGRATION_PLAN.md#stage-7-verification) implementation passed local checks. The [stage 0 target matrix](STAGE_0_BASELINE.md#device-matrix) and local baseline are recorded. Hosting, DNS, deployment and checks on real phones are the owner's own work and are not agent tasks. The owner has deferred physical-device performance measurements and numeric device budgets to a [separate task after PWA release](VUE_MIGRATION_PLAN.md#post-migration-performance-profiling). This document defines acceptance. The [implementation plan](VUE_MIGRATION_PLAN.md) defines the work and rollback order.

**Reference revision** — `cf7733c` for the classic runtime after the rebase. The original stage 0 comparison at `b7a408f` measured the earlier `d28406e` runtime. See the [architecture inventory](../docs/ARCHITECTURE.md#how-modular-is-the-game) and [stage 0 record](STAGE_0_BASELINE.md) for the classic inventory and historical benchmark. Use the [project overview](../docs/PROJECT.md), [game rules](../docs/GAME_DESIGN.md), [migration rationale](../docs/VUE_MIGRATION.md) and [roadmap](../docs/ROADMAP.md) together with the current source and tests. Record and resolve any conflict before changing affected behavior.

## 1. Scope and release boundaries

| Increment | Player-visible outcome | Required stages |
| --- | --- | --- |
| Internal pilot | The existing game boots from a reproducible static build. Vue owns the news dialog. | 0–1 |
| Local backup | The migrated game can export and restore a versioned local backup at another origin or installation. | 0 and 2 for verification, 4 for UI; deployment for release is the owner's |
| Web SPA | Normal navigation, profile changes, combat, rewards and map editing stay in one document. | 0–4; hosting and deployment are the owner's |
| Installed app | A player can launch the game from the Home Screen and transfer saves on supported phones. | 6 after stage 4 |
| Offline release | A prepared installation can cold-start, complete the agreed scenarios without a network and update safely. | 7 after stage 6 |

Preserve the Russian UI, existing assets, control scheme, combat balance, economy, AI, custom scenarios and local ownership of player data. Retain desktop browser play. Exclude visual redesign, new mechanics, multiplayer, accounts, cloud sync, a game server, desktop packaging, store distribution, native binaries, push notifications, direct-file launch and restoration of a live battle after process termination. These can be specified separately.

**Product identity.** Public web origin `https://megare.epicvales.online`, attributed to EpicVales Studio ([epicvales.online](https://epicvales.online)). A reference SPA with PWA support is [eco.epicvales.online](https://eco.epicvales.online). The game keeps its Russian UI and existing name.

## 2. Approved decisions and remaining details

All eight decisions were approved by the project owner. The approved column is binding. The last column lists details the implementer records in the named plan tasks; a remaining detail blocks only its dependent work.

| ID | Approved decision | Details to record |
| --- | --- | --- |
| D1 | Vue 3 with Single-File Components, Composition API, JavaScript, ES modules, Vite and npm; `node:test` stays. Start with local component state. Vue Router is added as early as possible: with the first Vue mount in task 1.4, and becomes the single screen-state owner by 4.1. Pinia and a UI test runner are not planned. | Pin Node/npm and dependency versions in 0.1; choose memory or hash history at 1.4 (clean history URLs need a Render rewrite); Render provides the build, browser checks are local. |
| D2 | No direct-file edition. Local runs use `npm run dev` and `npm run preview`; every stage is checked locally, optionally with browser automation. | Record the commands in [Development](../docs/DEVELOPMENT.md) in 0.1. |
| D3 | Web app at `https://megare.epicvales.online` with PWA installation where supported. Test desktop, iPhone Safari, Android Chrome, both orientations and a lower-end phone; no legacy browser target. | Record proposed minimum OS/browser versions in 0.7. Native installation and device behavior are the owner's checks after stages 6–7; physical-device performance is the owner's separate task. Attribution: EpicVales Studio, epicvales.online. |
| D4 | All developer, test and admin tooling — console, entry gestures, `godMode`, maintenance panel, profiler and AI debug — sits behind one development build flag. A test/beta build may enable the flag; the clean release build (`npm run build`) has no flag and none of that code. Promo codes and ordinary controls stay public. | Align tests with the flag in 1.3; the plan's [developer and test module registry](VUE_MIGRATION_PLAN.md#developer-and-test-module-registry) lists the modules. |
| D5 | Versioned local backup with preview and explicit full replacement. Block the second tab before game startup. Keep one local rollback point until the next successful import. Shared legacy choices stay local. | Verify the coordination mechanism, file limits and recovery format in [stage 2](VUE_MIGRATION_PLAN.md#stage-2). |
| D6 | Back in active combat and backgrounding both pause the battle. Resume by player action. Every permanent screen supports direct links in stage 4. Live battles, pause, results, pending transactions and drafts have no URL. | Keep memory history in stage 3. Connect commands to Vue Router in 4.1–4.2. Clean history URLs need separate approval. Save applied editor changes automatically and rename maps in place. |
| D7 | Host on a Render Static Site at `https://megare.epicvales.online` with Vite base `/`, built from the repository root. Deploys are manual from the EpicVales Studio Render account; the owner adds the `megare.epicvales.online` CNAME once the Render build works. The old game stays in `main` on GitHub Pages; the migration branch never builds or deploys to Pages. | Hosting, the Render branch setting, the CNAME and release checks are the owner's own work outside the plan. Old-origin saves are not migrated: the existing GitHub Pages game is not modified, and the new origin starts with fresh local saves. |
| D8 | The installed PWA includes the whole game asset set at install/first run, so everything works offline as soon as preparation finishes. In the ordinary browser an explicit control downloads everything for offline use (background top-up where the browser allows it), and the legacy `Оффлайн` toggle is replaced by an honest readiness status. A waiting worker updates after the player accepts it from a menu notice. | Record the worker, the download control and local asset sizes in stage 7; quota checks on real phones stay with the owner. |

WebKit's [storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/) gives Safari 17 and later, including a standalone Home Screen web app, an origin quota of up to 60% of disk space, and supports `navigator.storage.estimate()`, `persist()` and `persisted()`. Older releases used smaller fixed limits, so treat about 1 GB per origin as a conservative planning bound. The game's asset directories total about 130 MiB, which fits either bound; verify the actual quota and eviction behaviour on the target devices.

## 3. Architecture and ownership

| ID | Required behavior | Acceptance evidence |
| --- | --- | --- |
| A1 | Vue owns application screens, dialogs, HUD markup, focus and temporary edits. One owner writes each DOM subtree. Legacy observers, cached references and injected buttons must yield as each screen moves. | Open, close and remount each migrated view. One user action has one effect. No stale DOM writes or duplicate listeners. |
| A2 | A single long-lived game session controls the battlefield canvas and main animation loop across menu, combat, pause and results. The editor and previews keep their own canvases. | Canvas identity persists across transitions. One main loop runs after repeated restarts. Hidden previews stop. Teardown releases listeners, observers, timers, audio and callbacks. |
| A3 | Keep mutable units, arrays, projectiles, AI routes, world state, Canvas contexts and caches outside deep Vue reactivity. Publish only changed display values, at most once per rendered frame. Deliver discrete outcomes separately. | No full-world cloning or reactive traversal per tick. Idle UI and unchanged resources cause no repeated persistence. Catch-up steps cannot lose an outcome. |
| A4 | Keep world stepping, drawing, input, music, progression and storage callable independently at their boundaries. New modules take explicit inputs. Temporary globals have named callers and a removal step. | Final startup has one Vue root and one explicit game initialization path. Ordinary UI actions require neither global inline handlers nor a document reload. |

### Minimum interface contracts

Names are illustrative. Prefer existing functions where they already meet the contract. No application-wide event bus is required.

| Caller → owner | Input | Result and failure behavior |
| --- | --- | --- |
| App → session | Mounted canvas, current profile context, settings and UI callbacks | Initialize once, return teardown. A failed startup exposes a retry without leaving a live loop. |
| UI → session | Mode and vehicle, or a validated custom scenario with dimensions, objects, spawns, teams, biome, messages and triggers | Capture restart parameters, issue a fresh session ID and signal ready after the first rendered frame. Return an explicit refusal for a busy start. Leave the selected vehicle and both save representations unchanged if preparation or the first draw fails. |
| UI → session | Pause, resume, restart, exit or return to editor | Validate the current state, clear held input and return the resulting state. Ignore callbacks from obsolete sessions. |
| Session → UI | Screen state, HP, energy where applicable, charge, cooldowns, currency totals and other visible HUD values | Publish a small read-only snapshot. Reinitialize profile-dependent displays even when totals match. |
| Session → progression | Session ID, originating profile, mode, vehicle, outcome, elapsed time, starting and final HP and required battle metrics | Apply once. Return a result summary or a pending save error. Retry the write using the same computed result. |
| UI → storage | Profile or settings operation, map, versioned backup or restore candidate | Validate before mutation and report success or a recoverable error. Confirm a pending write with a successful flush by its original owner before updating the UI. Finish active map edits before closing the writer. |
| App → offline manager | Build ID, deployment base and required asset list | Expose preparation, readiness, failure, retry and waiting-update states independently of the game loop. |

### Session transitions

These are logical states. Keep the dialog stack, active profile and offline status separate. Existing mode identifiers and save keys remain valid.

| From | Action | Destination and invariant |
| --- | --- | --- |
| Startup | Restore data and mount canvas | Show the menu after the first frame, or the requested permanent screen from stage 4 onward. Offer retry on failure. Do not overwrite unreadable saves. |
| Menu or editor | Launch standard mode or validated map | Preparing, then playing. Reject a second launch. Preserve the editor draft if preparation fails. |
| Playing | Pause, Back or background interruption | Paused. Freeze combat time and release held actions. Resume the same battle without replaying missed ticks. |
| Playing | Resolve win or loss | Results after the applicable presentation delay. Training uses its recovery path. A pending save blocks switching profiles until resolved. |
| Paused or results | Restart | Preparing with the same mode or saved scenario parameters and a fresh session ID. |
| Battle or results | Exit through an available action | Menu or originating editor. Restore borrowed vehicle state, stop session callbacks and clear input. |
| Menu | Change profile, restore backup or roll back | Stage 2 reloads the document after verified replacement and reacquires ownership before reading saves. Stage 4 refreshes profile-derived state in the same document. |

## 4. Functional acceptance

### SPA and controls

| ID | Scenario and expected result |
| --- | --- |
| U1 | Cold launch with empty and populated storage. Show loading through preparation and first render, then the menu with the selected vehicle and four-bot exhibition. The hidden exhibition stops advancing and never grants rewards. Recover from a failed load with a visible action. |
| U2 | Open news, information, version, mode picker, settings, profiles, collection, vehicle details, shops, claims, editor and results. Preserve opening, dismissal, scrolling, Russian text, previews and random covers. Cancel a volume preview to restore the previous value. Save zero volume and verify it after relaunch. |
| U3 | Navigate menu → battle → pause → restart → result → menu, exit training, press Enter on a result and create, switch or delete a profile. Count one initial document load across ordinary transitions. Explicit retry after failure and accepted app updates may reload. Refresh restores persisted data and opens a valid permanent route or the menu. Never resume a battle from a URL. |
| U4 | Give the top dialog and focused form control priority over combat shortcuts. Preserve existing save/cancel behavior, including editor settings. Restore focus on close. Escape toggles combat pause. Where the app handles Back, dismiss the top UI first, protect dirty edits and avoid silent battle loss. During active combat Back requests pause. Exercise the [stage 3 navigation cases](VUE_MIGRATION_PLAN.md#stage-3) as commands before connecting browser history. At the root let platform navigation proceed. Test direct links to all permanent screens after 4.1. Test OS behavior separately. |
| U5 | Verify WASD, arrows, wheel, Space, E, Escape, editor shortcuts and simultaneous touch movement, aim/fire and ability. Resize or rotate without changing world dimensions. Clear held inputs on cancellation, blur, pause and exit. Preserve safe areas, readable labels, accessible actions and reduced-motion behavior. |
| U6 | Background active combat, wait and return. Resume only as agreed under D6, without catch-up damage, stuck actions or duplicate music. Preserve pause-adjusted clocks and autoplay recovery after a gesture. After OS termination restore committed saves and open the menu. |
| U7 | Show an About view and a Privacy Policy view in Russian, following the EpicVales Studio pattern: the copyright links to `epicvales.online`, and Privacy Policy and Privacy Settings links are reachable (reference: [Privacy Policy](https://eco.epicvales.online/#/privacy), [Privacy Settings](https://eco.epicvales.online/#/settings#privacy)). Mirror the reference sections: browser-only processing without accounts, analytics or tracking, local storage for saves and settings, cache storage for offline files and updates, managing preferences including the offline readiness status and local backup, Render hosting technical data with links to the Render Privacy Policy and Data Processing Addendum, third-party websites, data rights and a last-updated date. |

### Simulation, progression and editor

| ID | Scenario and expected result |
| --- | --- |
| G1 | Exercise `single`, `team`, `duel`, `onevsall`, `bossfight`, `trial`, `training` and `custom`. Preserve [mode rules](../docs/GAME_DESIGN.md#battle-modes-and-objectives), vehicle and mech abilities, collision, terrain, bots and summons. Keep the `leaderhunt` alias and leave legacy `war` branches outside the public mode picker. |
| G2 | Preserve the [frame sequence](../docs/ARCHITECTURE.md#state-and-frame-sequence), 60 Hz simulation step, catch-up bounds, navigation budgets, difficulty selection at launch and visibility-aware rendering. Exercise boss phases, timed effects, terrain changes and a custom trigger that changes the outcome on the same step. |
| G3 | Restart standard and custom battles from both pause and results. Each restart gets fresh transient state. Custom maps keep their scenario and trigger definitions. Verify Imitator → copied vehicle → menu → trial → exit restores the original selection. Preserve training recovery and return to the correct editor draft. |
| G4 | Settle a result once per battle. Check normal and special wins, simultaneous lethal effects, repeated completion, delayed defeat, reopening results and a failed save followed by retry. Compare global and vehicle trophies, tokens, loss floors and achievement counts to the [economy rules](../docs/GAME_DESIGN.md#progression-economy-and-rewards). A special solo victory grants 7 trophies and 10 tokens total. Attribute individual trophies, mastery, achievement wins and penalties to the selected vehicle even if Imitator is transformed at the end. Lethal enemy Kvant overload follows the same loss rules as other attacks. Trial, training, custom and exhibition grant no standard rewards or losses. |
| G5 | Verify purchases, insufficient funds, upgrades, promo redemption, cosmetic offers across the 08:00 UTC boundary, container queues and opening, compensation, mastery, leagues, achievements and deferred choices. Double activation, remount and reload must not repeat an award or payment. Preserve claimed reward indices and saved IDs. |
| G6 | Exercise desktop map creation, group editing, zoom, undo, biome autosave including empty drafts, four timed changes per bot, disabled slots, team changes and multiline messages. Verify existing limits and [map compatibility](../docs/GAME_DESIGN.md#custom-maps-and-local-progress). Automatically persist every applied edit, including undo and clearing the last object. Rename the existing map without overwriting a different one. Interrupt a stroke with mouseleave, hiding or pagehide. Verify one save, retry after a failed write, reopening after rename or deletion and backup round-trip. Touch mode retains saved-map selection and import. Keep invalid drafts editable without allowing invalid play or export. |

## 5. Saves and transfer

**S1 — Compatibility.** Use synthetic fixtures for an empty store, legacy flat keys, multiple profiles with equal balances and different inventories, old reward queues, incomplete data and valid custom maps. Preserve `megare_profiles`, active slot, profile metadata, selection, settings and `me_maps`. Keep per-profile and shared data separate. Legacy normalization and compensation must be repeatable without issuing duplicate rewards. Make write failures visible, including errors currently swallowed by `_profilesSave`.

**S2 — Portable backup.** [Version 1](../docs/ARCHITECTURE.md#file-and-recovery-protocol) contains a MEGARE backup format identifier, schema version, source build, export time, profile array with filtered metadata and data, active slot index, supported settings and named maps. A single-map `.meg` v1 remains a separate format. Flush and verify the current slot before export. Preserve snapshot field encoding at the storage boundary. Derive active flat keys from the selected snapshot on restore.

- Validate file size before parsing, then schema, types, value ranges, active index, item IDs, nested encoded fields, map count, name lengths and map structure. Treat map names as data throughout the editor and backup path. Reject unsupported versions and invalid input with actionable messages. Render user-controlled values as text.
- Allowlist profile fields and settings. Exclude developer and maintenance flags, unrelated keys, recovery records, cache contents and live combat state. Leave `trophyChoice_*` and `tankChromatic_*` on the source device. Ignore them in incoming files and preserve local values at the destination. Apply the [map rules](../docs/VUE_MIGRATION.md#restore-checks).
- Offer manual rollback to the state immediately before the last successful import. Retain that point through ordinary saves, cancelled imports, validation failures and interrupted replacements. Advance it only after verifying a new import.
- Preview destination changes, explain which historical choices stay local and require explicit confirmation before replacement. Validate all entries before the first write. Check capacity for the entire operation and subsequent ordinary saves. Never clear the origin, including during a developer reset.
- Commit by updating one state record after verifying the destination. On restart roll back a pending operation using its temporary snapshot. Keep committed data after a cleanup interruption. If recovery cannot be verified, block normal writes, retain the snapshots and offer retry or confirmed recovery from a verified copy.

**S3 — Isolation.** Switch A → B → A, edit and delete a non-final slot, then restart the app. Verify offers, inventory, cosmetics, selected vehicle and balances independently. Open a second tab sharing the same storage. Block it before initialization and offer retry. Switch or restore in the first tab, close it and verify that retry loads the latest state. Reject stale writes and results from previous sessions.

- Gate the classic script chain, Vue mount and input on exclusive ownership and completed recovery. In a blocked tab, only the startup message and recovery controls are accessible. Test unavailable coordination and return from the back/forward cache.
- Bind each write to a slot and a fresh generation that can never be restored from a file or snapshot. Revoking a writer must also invalidate pending callbacks when the same slot index becomes active again.

**S4 — Transfer paths.** Test isolated preview → new origin, Safari → Home Screen, installed app → browser and a second installation using an actual exported file. Verify download, file selection, import, restart and re-export. Document that copies can diverge. Old-origin GitHub Pages progress is not migrated; the new origin starts with fresh local saves.

## 6. Delivery, installation and offline behavior

| ID | Requirement and acceptance |
| --- | --- |
| B1 | From a clean checkout, install from the lockfile, run tests and build at the approved base `/`. Serve the production output. Verify entry, scripts, styles, dynamic art, encoded paths, lazy chunks and eight music tracks. Missing assets must not return the SPA HTML as successful content. Exclude tests, browser profiles, unused scripts, plans and development-only tools according to D4. Preserve [required notices](../docs/ASSET_SOURCES.md). |
| B2 | Use HTTPS at `https://megare.epicvales.online` (Render Static Site), a stable build identifier, correct content types and the approved root base. Verify refresh, any approved routes, old-save access and rollback on a preview. Keep immutable caching limited to content-addressed assets. Check effective response headers on the host. |
| B3 | Ordinary dev and preview use Vite's default ports and HTTP `Cache-Control: no-store`. Verify the entry and assets include the header, neither local origin registers a service worker or writes Cache Storage, and the stopped server cannot launch a fresh page offline. Gate production worker registration on the release build and exact `https://megare.epicvales.online` origin. Enable offline testing explicitly on a dedicated test origin and isolated browser profile. Preserve unrelated applications' registrations, caches and saves. |
| P1 | Provide stable manifest identity, names, standalone display, colors, base-aware launch URL and scope, 192×192 and 512×512 icons, maskable artwork and an Apple touch icon. Install and relaunch on actual iOS and Android devices. Verify standalone behavior, touch, safe areas, rotation, audio, Back and saves. Continue normal browser play when installation is unavailable or declined. |
| P2 | The installed PWA includes the full offline set at install/first run. In the ordinary browser provide an explicit offline download control with background top-up where supported. Label unavailable, preparing, ready, failed and update-pending states accurately and replace the legacy `Оффлайн` toggle with that readiness status. A manifest, worker registration or legacy `settingOffline` value alone cannot set readiness. |
| P3 | After successful preparation, close all clients, enable airplane mode and launch from the icon. Complete every supported mode with music and rewards, use the shop and editor, return to menu and relaunch offline. Repeat the same journey in an ordinary desktop browser after its offline download. A missing asset is a failed preparation with a visible recovery path, not a mid-play failure. No broken controls or continuous network retries. On a fresh unprepared device make no offline guarantee. |
| P4 | Reject incomplete cache installs. Test interrupted download, quota exhaustion, missing assets, cache eviction and reconnect. Check `navigator.storage.estimate()` and request persistence where supported. Preserve usable prior assets where present, offer online recovery and leave saves intact. Cache only intended requests within the app scope. |
| P5 | Deploy build B while A has a battle open and a second client has an editor draft. Keep A internally consistent. Announce B with a menu notice; the player accepts it to update. Repeat with a pending reward and restore operation. Wait for safe client closure, then launch B and verify the saved state. Exercise a corrective worker release using the previous good asset set. Remove only retired MEGARE caches. |

## 7. Quality and sign-off

**Q1 — Regression evidence.** Run `npm test` once from the repository's LF working tree. Use the [line ending policy](../docs/DEVELOPMENT.md#line-endings). Preserve behavioral coverage as source-slicing tests move to module imports. Record the exact command, runtime, counts and failure details. Use the [browser matrix](../docs/DEVELOPMENT.md#migration-verification) for real interactions. Node tests alone cannot establish visual or device acceptance.

**Q2 — Comparable measurements.** During migration, use the recorded stage 0 desktop baseline and available local browser measurements to identify regressions. Record the build, environment, viewport, input, scenario, settings, fixture and network/cache conditions. Preserve the single-loop and resource-lifetime requirements of A1–A4 and the offline correctness requirements of P2–P5.

| Measurement | Repeatable procedure | Migration evidence |
| --- | --- | --- |
| Startup and delivery | Five cold and five warm launches when comparing startup. Measure navigation to first usable menu frame and start command to first interactive battle frame. Record median timings and bytes transferred. | Compare with the local baseline and investigate material regressions under comparable conditions. |
| Frame pacing | Three 60-second foreground runs on the same saved bot-heavy map and menu exhibition when needed to investigate a local regression. Record p95 frame interval and available phase timings. | Preserve the simulation step and budgets. Record comparable local results when the change affects frame pacing. |
| Resource lifetime | Repeat menu → battle → restart → menu and gallery open/close ten times. Compare settled memory where measurable, live callbacks and listener counts. | No extra game loops, accumulating previews or retained sessions. |
| Offline footprint | Inventory the full offline set and measure download/cache usage where available during the offline implementation. | Verify readiness, enough storage for saves and rollback, and recovery from failed preparation under P4. |

Physical-device benchmarks, device-specific numeric limits and owner-approved performance tolerances are deferred until the Vue SPA and installed PWA have been released through stage 7. They do not block acceptance of stages 0–7. The owner will run the [post-migration profiling task](VUE_MIGRATION_PLAN.md#post-migration-performance-profiling) on available devices using built-in dev/beta tools and share the exported logs for analysis. Record unavailable metrics and their limitations. The existing [built-in profiler](../docs/DEVELOPMENT.md#performance-diagnosis) covers selected JS phases only. Installation, touch, saves, offline launch and other functional platform checks on real phones are the owner's checks.

**Q3 — Release evidence.** Each increment records requirement IDs, tested revision and artifact, command output, environments, applicable local measurements, visual comparisons, unresolved defects, recovery rehearsal and decision. Mark unexecuted in-scope scenarios as unverified and link deferred physical-device performance measurements to the post-migration task. Stop promotion for data loss, duplicate charges or awards, broken launch or input, a required scenario failure, an applicable exceeded budget or an untested rollback. Publish only the capabilities verified for that increment.
