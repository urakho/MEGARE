# Development

Follow [AGENTS.md](../AGENTS.md), especially KISS, preservation of existing gameplay, English code comments, and honest verification reporting.

## Run the game

Play the public version at [urakho.github.io/MEGARE](https://urakho.github.io/MEGARE/) without downloading the repository. It is hosted on GitHub Pages from `main`.

Use Node.js 24.24.0 and npm 11.21.1 on the migration branch. From the repository root, run `npm ci` with the checked-in [lockfile](../package-lock.json). Use the following [scripts](../package.json).

| Command | Purpose |
| --- | --- |
| `npm run dev` | Serve the source at the URL Vite prints (normally `http://localhost:5173/`). |
| `npm test` | Run the complete Node test suite. |
| `npm run build` | Generate the release in ignored `dist/` at base `/`. |
| `npm run build:beta` | Build with developer tools into the same `dist/`. Rebuild with the desired mode before preview. |
| `npm run preview` | Serve the last build (normally `http://localhost:4173/`). |

Use localhost or trusted HTTPS. Web Locks require a secure context in every build. Plain HTTP on a LAN IP should display the HTTPS warning with no game writes. On Android with USB debugging and an authorized device, run `adb reverse tcp:4173 tcp:4173` and open `http://localhost:4173/` on the phone while preview is running. Substitute the actual port for dev. Use a trusted HTTPS endpoint on iPhone. Direct-file launch is retired. Stop either server with Ctrl+C. The [Vite configuration](../vite.config.mjs) is an ES module. The tests still use CommonJS.

Bootstrap and the build share [classic-scripts.mjs](../classic-scripts.mjs). Keep version queries on requests and copy the bare file paths. See [ARCHITECTURE.md](ARCHITECTURE.md) before moving declarations or changing startup. `main.js` refers to functions supplied by later scripts and starts the frame loop on `megare-ready` after ownership, recovery and script loading.

Check the entry prompt with mobile controls on and off, keyboard activation, and a narrow touch viewport. With fullscreen disabled, entry and later taps stay windowed. With fullscreen enabled, test entry, a new gesture after leaving fullscreen, landscape lock on touch, and a browser that rejects the request. Check that menu buttons, scrolling areas, and settings navigation fit both the short browser viewport and the fullscreen viewport.

Keep a consistent scheme, host and port for local progress. Dev and preview normally have separate localStorage areas. Use an isolated browser profile for fixtures. Browser music may require a click. See the [stage 0 baseline](../plans/STAGE_0_BASELINE.md) for target devices and verification limits.

Both local servers use Vite's default ports and `Cache-Control: no-store`. Ordinary dev and preview never register a service worker or populate Cache Storage. HTTP headers alone cannot disable a previously registered service worker. If an old app appears, inspect its registration and remove only the unwanted worker from that origin. Projects served successively at the same origin share browser storage, so use an isolated browser profile when testing saved data.

Production PWA registration requires a release build running on `https://megare.epicvales.online`. For local offline tests use an isolated browser profile and the dedicated origin below.

```sh
npm run build -- --mode offline-test
npm run preview -- --host 127.0.0.1 --port 4717 --strictPort
```

Open `http://127.0.0.1:4717/`, install the game through the browser and open the installed app online. After its cache is populated, close the app, stop preview and reopen the app. To exercise repair, remove one cached track in that test profile, restart preview and relaunch the app online. Rebuild with `npm run build` before publishing. Only the dedicated test build enables that loopback origin. Beta omits the worker. Keep production headers independent of Vite's local settings.

To test offline preparation in a browser tab, open **Настройки → Установка** and choose **Скачать для игры без сети**. Switch settings tabs during the download and return to check progress. Wait for **Готово к игре без сети**, then reload the page with preview stopped.

Check that the sidebar bell opens notifications in both the browser and the installed app, including after entering fullscreen. For updates, launch the installed test app, then serve a second offline-test build at the same origin. Verify that the bell shows a red dot and opening notifications changes it to an arrow. Check that asset download starts on **Скачать**, retry after a network failure, and confirm the new build loads after **Перезапустить игру**. Let `update.json` revalidate like `sw.js`.

### Save transfer and recovery

In separate disposable contexts, seed only malformed JSON in `megare_profiles`, `tankUpgrades` or `me_maps` and an unrelated sentinel. Leave `megare_operation` absent. Verify that only the lock owner can download the raw values. Check the file excludes the sentinel. Try a different file and cancel a matching file before confirming a reset. Verify the original value survives both attempts, a confirmed reset opens the menu and the sentinel survives.

Use a disposable browser profile and synthetic data from [stage0.json](../tests/fixtures/stage0.json). Serialize object values as JSON strings. Run dev and preview on separate ports. Follow the [player steps](../README.md#transfer-saves-on-the-migration-branch) in both directions and compare re-exports without timestamps. Confirm cancel, invalid files, repeated import, inactive profiles, a second tab blocked before startup, retry after closure, and the same document and canvas after rollback. Repeat for beta and release. Check the classic list in the Network panel and `dist/src` (23 beta, 22 release).

For stage 4, keep a reference to the battlefield canvas across A → B → A, import, rollback and repeated starts. Check direct loads and refresh for every [hash route](ARCHITECTURE.md). Open News, press Alt+V, cycle Tab and Shift+Tab, then use Back and check badge focus. Exercise a second dialog over a profile or vehicle, cancel and confirm backup, then inject a quota error before the first frame. Verify inert input including pause, visible recovery after a late frame, retry and focus return. Use local desktop browsers and touch emulation for stage 4. Native checks on real phones are the owner's own verification.

A failed ordinary save stays in memory for **Повторить**. Keep the document open until it succeeds. A failed replacement requires a clean restart with the lock. Never clear the origin. Leave both snapshot slots and `megare_operation` intact. Automatic recovery runs before loading the game. If it fails, correct storage access or space and retry. When offered, **Восстановить копию** uses the verified previous rollback point after confirmation and loses newer progress. Preserve external backup files.

In dev and beta, confirming `/meg on` resets all MEGARE profiles, maps, settings, legacy flags and recovery records and reloads. Unrelated origin keys survive. Use only in a disposable profile. This is destructive and cannot recover a save.

## Publish updates

GitHub Pages publishes only the original game from `main` under `/MEGARE/`. Pushing to that branch triggers publication. Keep this migration branch separate.

The migration targets a Render Static Site at `https://megare.epicvales.online`, built from the repository root at base `/` with manual deployment from EpicVales Studio. Old-origin saves stay with the original game.

The Vite command and mode select the developer tools. Dev and beta inject `window.MEGARE_DEV` before classic scripts execute. For release the existing asset plugin strips paired `@dev` / `@enddev` blocks in HTML and classic scripts and emits direct calls for timed phases. It copies only scripts in the filtered manifest. Deployment and DNS belong to the owner and are not plan steps.

## Line endings

All tracked text files use LF in both the Git index and the working tree. [`.gitattributes`](../.gitattributes) applies `text=auto eol=lf` and preserves binary assets. [`.editorconfig`](../.editorconfig) sets LF for editors that support it.

For this repository, use `git config --local core.autocrlf false` and `git config --local core.eol lf`. These settings affect only the current clone. The committed attributes also enforce LF when another machine has `core.autocrlf=true`. Use `git ls-files --eol` to verify that tracked text has neither CRLF nor mixed line endings in the index or working tree.

Existing clones with CRLF files need a one-time normalization of tracked text while preserving local edits and binary assets. Future checkouts use LF automatically.

## Tests

Tests use Node.js with the built-in `node:test`, `node:assert/strict`, `node:fs`, `node:path`, and `node:vm` facilities.

From the repository root, run the complete suite once:

```text
npm test
```

This runs `node --test tests/*.test.js`. The [stage 0 baseline](../plans/STAGE_0_BASELINE.md) records the historical CRLF failures and both 409/409 reruns. Repository-wide LF now replaces the temporary source-read normalization and dual-checkout procedure.

For a focused check:

```text
node --test tests/startup.test.js
```

The [fixtures](../tests/fixtures/) use synthetic data. See the baseline for setup and expected results.

Tests in [tests/](../tests/) read source files and run complete scripts or selected functions/source sections in VM contexts with mocked game/browser globals. They cover startup and frame timing, movement and box pushing, navigation/collision indexing, targeting and damage, explosions, status effects, reloads, terrain, training, mech behavior and progression, maps, and specific vehicle abilities. They do not launch the full browser game.

The [stage 1 verification](../plans/VUE_MIGRATION_PLAN.md#stage-1-verification) records the release and beta checks, including browser input, focus, hot reload and first-frame timings.

Use the relevant existing regression tests when changing these systems:

| Area | Tests |
| --- | --- |
| Profiles, generation, injected storage errors, file boundaries and crash recovery | [saves.test.js](../tests/saves.test.js), [backup.test.js](../tests/backup.test.js) |
| Startup, script readiness and rotation | [startup.test.js](../tests/startup.test.js) |
| Release inventory, install icons, offline lifecycle, audio ranges and update gating | [pwa.test.js](../tests/pwa.test.js) builds in a temporary directory and runs the worker with mock browser storage. |
| Frame lifetime, failed writes and reward boundaries | [session.test.js](../tests/session.test.js), [results.test.js](../tests/results.test.js) |
| Profile changes, legacy saves, settings, one-time battle rewards and pause | [critical-fixes.test.js](../tests/critical-fixes.test.js) |
| Shops, containers and progression | [cosmetic-shop.test.js](../tests/cosmetic-shop.test.js), [container-rebalance.test.js](../tests/container-rebalance.test.js), [trophy-leagues.test.js](../tests/trophy-leagues.test.js), [league-rewards.test.js](../tests/league-rewards.test.js), [tank-road.test.js](../tests/tank-road.test.js) |
| Paralysis, ice freeze, mech power depletion | [paralysis.test.js](../tests/paralysis.test.js), [combat-targets.test.js](../tests/combat-targets.test.js) |
| Shared cooldowns, bursts, heat, reload bars, waterjet | [reload.test.js](../tests/reload.test.js) |
| Directional box contact, parallel rows, speed penalties, stable movement | [box-push.test.js](../tests/box-push.test.js) |
| Bot routes, search, firing decisions, and squad coordination | [navigation.test.js](../tests/navigation.test.js), [combat-targets.test.js](../tests/combat-targets.test.js) |
| Wood reactions, projectile embedding, poison, damage and explosion presentation, barrel chains | [combat-targets.test.js](../tests/combat-targets.test.js), [explosions.test.js](../tests/explosions.test.js) |
| Roman banners, escort behavior, centurions, placement and melee attacks | [roman-legion.test.js](../tests/roman-legion.test.js) |
| Biomes, sight, traces and terrain rendering | [terrain.test.js](../tests/terrain.test.js) |
| Resource-save guard and animation/frame-loop lifecycles | [resources.test.js](../tests/resources.test.js), [performance-loops.test.js](../tests/performance-loops.test.js), [background-loop.test.js](../tests/background-loop.test.js) |
| Battle resets and custom maps | [bug-fixes.test.js](../tests/bug-fixes.test.js), [critical-fixes.test.js](../tests/critical-fixes.test.js), [map-obstacles.test.js](../tests/map-obstacles.test.js) |

Shared mechanics should be checked for the player, AI allies and AI opponents as applicable, including hostile/friendly drones or summons when targeted. Exercise both `startGame` and `window.startCustomMapMode` when changing per-battle state, cooldowns or effects; a standard restart test does not establish that custom-map restart also resets them.

For bot changes, drive a custom battle with a U-shaped wall, a maze with several turns, a narrow opening offset from the navigation grid and moved cover. Check that enemies route toward the player from behind cover and hold fire until they have a clear shot. Exercise dodging in open space and behind cover. Test lead shots against lateral movement and a change of direction, as well as pressing after an observed shot and taking cover while reloading. Exercise an ability with windup. In One Against All, start on the full generated map and check that all seven bots leave their spawns before sighting the player. Test both flanks around a divider, a brief loss of sight during an approach, a shared choke point and a lead handoff. Check path requests against the shared per-step budget and repeat after restart.

For editor changes, also exercise rectangle/additive selection, selective group edits, `.meg` round-tripping, chosen biomes, and both custom restart paths. Check biome storage immediately on selection, before closing settings. Finish map settings with **Готово** and Escape, reload the page, and verify biome persistence for populated maps and empty drafts. Playing another saved map must keep the draft's biome unchanged; storage failures must leave settings open. Check all five bot slots, switching unsaved drafts, saving/reloading without using the map Save button, replacing a timer without duplicating it, disabled timer persistence, Cancel, undo persistence, and storage failures. Check four sequential timers, pause, one-shot execution, and continued targeting after a vehicle transformation. Legacy death triggers still require side-change/victory checks. `bug-fixes.test.js` covers these core settings and trigger behaviors; browser checks are still needed for layout, real input, and material previews.

For legacy map compatibility, verify that loading and importing a map removes neutral markers and their related trigger actions while preserving other objects, rules, biome, and messages. Verify saved maps are not rewritten until saved. Check separate message add/edit/delete, multiline text remaining one variant, legacy string import, and the correct victory/defeat pool after reload and transfer.

For custom factions, verify 50-ally placement/import limits, side-specific team controls, and saved/restarted `allyTeam` values. Use `combat-targets.test.js` for cross-group projectile/area damage. Check rival allies in actual AI combat and ensure every allied group spares the player; include projectiles, beams, flames, clouds, mines, healing, and summons when changing team relations. Check ally-only free play and victory after all enemies are defeated.

When adding a regression test:

1. Use or extend the relevant existing `*.test.js` file; use the existing built-in Node pattern without dependencies.
2. Supply the globals the tested code actually uses and test observable behavior, including the regression's boundary conditions.
3. When changing source markers or declaration layout, inspect tests that extract source slices. A test harness failure can reflect an extraction assumption.
4. Run the relevant checks and report the exact command, result and any untested behavior. Do not add tests that merely duplicate implementation details or test unrelated behavior.

## Browser verification

For changes affecting browser behavior, check startup/console errors, the relevant menu or battle mode, input, pause/restart, and the affected save/load path as appropriate. Exercise touch mode or audio interactions when changed. Node tests do not establish Canvas appearance, real event behavior, audio playback or browser storage compatibility.

No automated end-to-end browser workflow is configured in the repository. A successful HTTP response or matching HTML does not verify application startup or game behavior.

## Migration verification

Use these proposed checks for the [roadmap](ROADMAP.md) in addition to the existing suite. Record build revision, base URL, browser/OS, environment, viewport, input mode, starting save and network/cache state for each comparison. Keep real player data out of fixtures. The agent plan uses local browser checks, including emulated touch, and `npm test`. Installation, offline launch and other native functional checks on real phones, plus physical-device performance benchmarks and budget approval, are the owner's own verification.

| Area | Compare before and after each affected change |
| --- | --- |
| Bootstrap | Clean and returning profile, loading screen through first frame, menu exhibition, repeated open/close of previews and dialogs. Count active loops and listeners. Check for console errors and missing dynamic assets. |
| Combat | Run each [supported mode](GAME_DESIGN.md#battle-modes-and-objectives). Compare standard and custom restarts from pause and results. Exercise browser Back and the underlying `window.sessionBack()` command, including repeated Back while paused. Verify held input, release, hidden tab, trial restoration, training exit, valid target selection, time-based effects and absence of menu rewards. |
| Economy | Compare full before/after balances for normal and bonus wins, defeat floors, repeated result display and no-reward modes. Exercise purchases, upgrades, daily offers, pending containers, achievement and road claims. |
| Saves | Cover a legacy flat save, two profiles, equal balances with different selections, corrupt values, storage write failure, transfer to a fresh origin, a repeated import and rollback. Check `.meg` compatibility separately. |
| Navigation and editor | Count document loads across profile and screen changes, including Enter on results. Exercise Escape/Back and text fields. Repeat the editor checks above, including an unsaved draft, import, restart and undo. |
| Delivery | Serve production output at the approved root base `/`. Test refresh and a missing asset. Inspect the published files, response types and cache headers. Test a real update from a previous build. |
| Mobile and PWA (owner's check after stages 6–7) | Use real iPhone Safari and Android Chrome, in browser and after installation. Check touch, rotation, safe areas, background/resume, audio unlock, cold launch without network, interrupted downloads, save recovery and update deferral during play. |

For the [stage 4 journey](../plans/VUE_MIGRATION_PLAN.md#stage-4-verification), start with a fresh profile per input mode. Count document requests and retain the original battlefield canvas. Compare pending animation frames and Chrome DOM listener counts at the same idle menu after cycles 1, 5 and 10. Record session IDs and trophy deltas before and after repeated settlement. Press Enter on the initial result focus and verify that the menu returns without another battle. Label simulated outcomes explicitly.

At the baseline revision all 28 test files read files directly and 27 use `vm`. Module moves and changes in declaration order can break the harness. As logic becomes importable, port the corresponding assertions to call its public functions. Keep integration checks for the remaining classic entry point. Browser tests should exercise the built app as well as the development server.

## Performance diagnosis

In dev and beta, [src/main.js](../src/main.js) exposes an opt-in browser-console profiler for an actual game session:

```js
window.startGamePerformanceProfile();
// Play the scenario you want to measure, then run:
window.stopGamePerformanceProfile();
```

The start call resets and enables measurement. The stop call disables it and returns per-phase `count`, `averageMs`, and `maxMs`; it returns `null` if profiling was not active. Measured phases include `update`, `render`, `enemyAI` (also used for boss AI), `allyAI`, and `physics`. `count` is the number of calls, not the number of displayed frames: simulation can run several updates per render.

AI and physics measurements are nested inside `update`; do not add their times to `update` as though they were independent phases. These timings cover the instrumented JavaScript calls, not all browser work or end-to-end FPS. Compare the same map, vehicle, unit load and settings, and use browser performance tools for rendering, layout, audio or other costs outside those calls.

After release and installation of the complete PWA, the owner will run the [separate physical-device profiling task](../plans/VUE_MIGRATION_PLAN.md#post-migration-performance-profiling). Planned additions include admin commands accessible through the existing touch entry and local diagnostic log export in dev/beta under `MEGARE_DEV`. The owner will provide the logs and device context for later analysis and optimization decisions. These additions and benchmarks are deferred beyond migration.

Preserve the existing resource-change guard, navigation budget/indexing, cached graphics and visibility-aware animation lifecycles when optimizing; see [ARCHITECTURE.md](ARCHITECTURE.md). Historical FPS figures from development conversations are not current measurements or a performance guarantee. Record the actual scenario and measurement method before claiming an improvement. See the [stage 0 measurements](../plans/STAGE_0_BASELINE.md) for a desktop reference.

## Working conventions and assets

- CodeGraph is an optional global code-navigation tool for agents. Install `@colbymchenry/codegraph` globally, configure its `serve --mcp` command in Codex, and run `codegraph init --yes --local-only` in the repository to build a local, untracked index. Use `codegraph status` to inspect it; restart Codex after changing its MCP configuration.
- Inspect Git status first and preserve existing tracked and untracked work. Existing browser profile directories, screenshots and an icon archive under `tests/` are artifacts, not the test runner or dependencies; do not clean them up as an unrelated task.
- Keep existing script order and global naming conventions unless an intentional change requires otherwise. Inspect both standard and custom-map reset paths, and all player/enemy/ally paths when changing a shared mechanic.
- Prefer small JavaScript/HTML/CSS changes. No formatter, linter, CI workflow or desktop packaging procedure is configured.
- [pictures/png/](../pictures/png/) contains raster artwork, including profile and menu icons. [pictures/svg/](../pictures/svg/) includes currency artwork referenced from [style.css](../style.css). The mode picker also constructs paths to [WebP covers](../pictures/webp/mode-covers/) at runtime.
- [music/](../music/) contains the menu WAV and the battle tracks under `mp3/`. Much of the game artwork is drawn procedurally in Canvas. Register imported assets in the [external asset register](ASSET_SOURCES.md) for future credits.
- Developer commands are implemented in [src/admin.js](../src/admin.js), included in dev and beta. In the main menu, press A, D, M, I and N in order, or tap the MEGARE title five times with no more than two seconds between taps, to open the command dialog. Use `/chips N` to add tokens, or `/chips - N` and `/chips = N` to subtract or set the balance. `/icons rare`, `/icons epic`, `/icons animated`, and `/icons unique` unlock the selected profile icon category; `/icons all` unlocks all categories. Common icons are free. The original `/icons` continues to unlock epic and special icons. `/cosmetics` refreshes the current profile's cosmetic-shop offers and restarts their reveal. It uses the same [sale and gift roll](GAME_DESIGN.md#progression-economy-and-rewards) as the daily refresh. Add `?maintenance` to a dev or beta URL to exercise the [maintenance panel](../src/pause-menu.js). These are browser-side controls, not a server or access-control architecture.

## Documentation and cross-chat continuity

Start from `AGENTS.md`, then read only the documents relevant to the task. For every user request, assess and update affected documentation within the same task, including README files when present, relevant files in `docs/`, and other repository documentation, following the [documentation maintenance rules](../AGENTS.md#documentation-maintenance). Keep stable working rules in `AGENTS.md`; do not copy the documents into agent instructions or depend on prior conversations.

Reusable workflows belong in [.agents/skills/](../.agents/skills/) after a repeated need is demonstrated. Four skills cover recurring development work:

| Skill | Use |
| --- | --- |
| [game-visuals](../.agents/skills/game-visuals/SKILL.md) | Vehicle/projectile art, animation, materials, effects, containers, and visual UI consistency |
| [tank-mechanics](../.agents/skills/tank-mechanics/SKILL.md) | Balance, weapons, statuses, energy, AI combat, summons, and obstacle interactions |
| [bugfix-regression](../.agents/skills/bugfix-regression/SKILL.md) | Reproduction, root-cause correction, and focused regression checks |
| [performance-profiling](../.agents/skills/performance-profiling/SKILL.md) | Comparable measurements, optimization, and lifecycle verification |

Start with the defect or performance skill when that is the user's primary concern; consult subsystem references as needed. Each entry point links detailed scenarios without requiring the original development chat. Current source and tests remain authoritative for implementation and balance; historical examples are not new benchmark results or universal design requirements.

The [Vue migration specification](../plans/VUE_MIGRATION_SPEC.md) records the approved decisions D1–D8. Follow the [implementation plan](../plans/VUE_MIGRATION_PLAN.md) for stage-specific checks and release boundaries.
