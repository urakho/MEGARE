# Current architecture

This describes the running game. See [Vue migration](VUE_MIGRATION.md) for proposed boundaries and [Roadmap](ROADMAP.md) for the order in which to test them.

## Hosting and distribution

GitHub Pages serves the original game at [urakho.github.io/MEGARE](https://urakho.github.io/MEGARE/) from `main` under `/MEGARE/`. The migration branch uses [Vite](../vite.config.mjs) at the root path `/` for local development and preview. Vite processes HTML, CSS and linked assets. The build copies the classic scripts listed by the mode-filtered manifest plus `music/` and `pictures/` for runtime lookups. Vite bundles the Vue shell. The dev server and beta build include developer features. The release build strips their markup and classic-script code before writing the output.

Simulation, input, rendering and persistence run in the browser. See [Development](DEVELOPMENT.md) for local commands and the separate Render target.

## How modular is the game?

MEGARE is one browser application with a single HTML document. Ordinary screen changes, profile switches and save imports stay in one document. Its files divide responsibilities, but the running game is one shared program. A function in a different file can read or replace the same arrays, call UI code and change the active profile without declaring those dependencies.

### Historical inventory before migration

The inventory at `cf7733c` counts physical lines including comments and blanks in [index.html](../index.html) and the files it loads.

| Surface | Size | Consequence |
| --- | ---: | --- |
| Deferred classic scripts | 24 files, 41,544 lines | No import graph or isolated module scope. Load order and the time of the first call both matter. |
| Five largest scripts | 32,600 lines, about 78% | `tanks.js` (11,331), `main.js` (8,176), `physics.js` (5,274), `bot.js` (3,965), `terrain.js` (3,854). UI and simulation meet in several of these files. |
| HTML and CSS | 1,210 and 3,933 lines | 49 static canvas elements include previews, editor tools and the battlefield. Five inline choice handlers and additional generated handlers expect browser globals. |
| Persistence | 8 scripts reference `localStorage` directly | Replacing `saveProgress` alone leaves other writers active. |

The files fall into three groups by how much state they share.

- **Local state with an explicit entry point.** `GameLoading`, `ContainerArt` and the editor use closures. Their public methods are visible on `window`. They still expect specific DOM elements and, for the editor, shared drawing and battle functions.
- **Reusable logic with implicit inputs.** Navigation, physics and map generation have few direct DOM dependencies. They read world arrays, clocks, vehicle tables and functions from other scripts. Terrain combines gameplay queries and Canvas caches in the same closure.
- **Shared orchestration.** `main.js` owns input, profiles, progression, audio and the loop. `tanks.js` renders and handles upgrades. At that revision `win-lose.js` both presented and granted rewards. Today `settleBattle` grants them and `Combat.vue` presents the snapshot. These files cannot be turned into independent components by renaming them.

The 25th tracked script, [profile-avatar-art.js](../src/profile-avatar-art.js), is absent from the entry page. At this revision `node --check` reports an unexpected end of input in that file. All 24 classic scripts loaded at that revision parsed individually. Use the actual entry list when packaging. Treat the unused file as a separate maintenance question.

## Loading and initialization

[index.html](../index.html) provides the app and loading hosts, SVG symbols and [style.css](../style.css). The [bootstrap](../src/app.js) mounts [Shell.vue](../src/ui/Shell.vue) once, with a stable battlefield canvas under the inert game root and a loading panel teleported outside it. The bootstrap waits for the DOM and requests the exclusive `megare-saves` Web Lock without queuing. Only the owner recovers saves, initializes the writer and requests [classic scripts](../classic-scripts.mjs) with ordered execution. Other tabs keep the game inert and offer retry. On `pagehide` the owner completes a pending editor stroke, stops input, audio and the frame scheduler, closes the writer and releases the lock. A restored page reloads on persisted `pageshow` to reacquire ownership. [src/game-loading.js](../src/game-loading.js) controls the screen through preparation and the first rendered frame. The remaining external scripts execute in this order:

1. `src/pause-menu.js`
2. `src/terrain.js`
3. `src/mode-map.js`
4. `src/admin.js` (dev and beta only)
5. `src/container-art.js`
6. `src/profile-background-art.js`, `src/title-art.js`, `src/emblem-art.js`, `src/league-background-art.js`, then `src/progression-art.js`
7. `src/main.js`
8. `src/cosmetic-shop.js`
9. `src/mechs.js`
10. `src/rank.js`
11. `src/tanks.js`
12. `src/tank-road.js`
13. `src/league-rewards.js`
14. `src/physics.js`
15. `src/bot.js`
16. `src/win-lose.js`
17. `src/mapeditor.js`
18. `src/ui-icons.js`

An inline script selects a random favicon. Vue Router uses hash history. Permanent paths are `/`, `/modes`, `/settings`, `/about`, `/privacy`, `/shop`, `/profiles`, `/collection/:vehicle?`, `/trophies`, `/achievements` and `/editor`. The shell tracks temporary dialogs and protects Back with same-address history entries. News consumes Alt+V. The session reports `root`, `handled` or `deferred` for Back. Reload never starts a battle.

The first ordered classic script receives session bindings from the bootstrap through its script element. The session, map limits and result calculation are lexical bindings. The mutable world and canvases stay outside Vue. The shallow view publishes resources, profile data, dialog state, HUD snapshots and results. Vue renders screens, dialogs, currency, rewards and notifications. The editor shares a reactive form with the classic editor through `gameView.editorForm`. Vue binds draft fields and file selection. The editor owns canvas gestures, map operations and validation.

The ordered scripts above still share game state, input, combat, rendering, economy and art functions in the classic global scope. The bootstrap supplies storage and map rules. Loading, session commands and frame rendering connect the shell to these scripts. Vue owns the preview canvases and dedicated reward and container animation hosts. Artists draw inside them and release subscriptions on session teardown. Developer overlays are limited to development and beta.

[src/main.js](../src/main.js) obtains the Canvas 2D context, creates shared state and music objects, reads the active mirror, initializes progression and settings, and binds UI/input. Its `megare-ready` handler renders once and schedules `gameLoop` through the session after the bootstrap finishes loading dependencies. The loop initializes the menu exhibition on the first simulation step. Standard and custom battles prepare the map and navigation grid while the loading screen is visible. [src/tanks.js](../src/tanks.js) exposes `window.renderActiveGameFrame`. The existing frame loop renders the first battle frame before dismissing the loading screen.

## State and frame sequence

`main.js` holds most shared mutable state: `tank`, `tankType`, `gameState`, `currentMode`, world dimensions, `keys`, `objects`, `enemies`, `allies`, projectiles, effects, drones, resources, and progression. Entities are mutable plain objects with type-specific fields. Top-level lexical bindings and explicitly exposed `window` properties coexist; they are not a single encapsulated state object.

`startGame(mode)` resets combat state, chooses terrain and world size, generates the mode's map and units, and sets `gameState` to `playing`. `window.startCustomMapMode` is a separate reset/launch path for editor maps. Changes to battle initialization must consider both paths.

Roman banners and soldiers share the existing `playerDrones` and `enemyDrones` arrays, distinguished by `romanSummon` (`banner` or `legionary`). Team and owner fields control allegiance; a soldier's `commander` identifies the tank it escorts. `castRomanBanner`, spawning, combat, and expiry run in `physics.js`; `drawRomanSummon` and `drawRomanRemnant` are in `tanks.js`. There is no separate legion script. Banner damage immunity and soldier targeting are handled by the shared combat paths as well as legion-specific helpers.

`gameLoop(now)` requests one outstanding frame through [session.js](../src/session.js). The bootstrap creates this session once per locked document. The session also holds the latest immutable HUD values and serializes pending save retries. During unpaused play, an accumulator advances simulation in `1000 / 60` millisecond steps. It caps backlog at 1,000 ms and runs at most 12 steps per frame, breaking after a step if elapsed work reaches 8 ms. It increments `window.frameCount` before each `update()`, then renders once and checks the mobile HUD. These limits do not guarantee 60 displayed frames per second.

During arena preparation the loop clears its backlog and reschedules without drawing. The visible menu runs `updateMenuBattle` with a separate four-step backlog cap. Other paused or inactive paths call `update()` for music and state guards. Hiding the document resets timing, drops held input, pauses music and opens pause during combat. Returning requires explicit resume. The in-memory Back command handles editor dialogs, pause and results. The shell consumes temporary history entries before allowing the router to change screens.

The game canvas follows viewport resize events, including phone rotation, while world dimensions remain unchanged. Screen-space overlays and camera bounds use the resized canvas dimensions.

After the first menu frame, the shell shows a tap or click prompt. Fullscreen defaults to off. When enabled in **Настройки → Видео**, the entry gesture and taps or clicks during play request fullscreen whenever the game is windowed. After fullscreen opens on a coarse-pointer device, the shell attempts a landscape orientation lock. Browsers can reject either request. The installed app manifest requests landscape orientation. The prompt appears once per page load and does not change the mobile-control setting.

Within `update()`, the main order is:

1. Music, pause/state guards, training and duel-zone updates.
2. AI path budget reset and navigation-grid rebuilding when required.
3. Player status, resources such as mech energy, movement, abilities, and shooting.
4. Autopilot evasion when active; `updateBossFight` or `updateEnemyAI`.
5. `updateAllyAI`, then `updateSpecialProjectiles`.
6. If still playing, `updateRomanLegion`, `updatePhysics`, and `GameTerrain.updateMovement`.

This order is observable behavior. It does not imply a browser-independent or deterministic simulation: some code also uses `Date.now()`, timers, and `Math.random()`.

```mermaid
flowchart TD
    Page[HTML page and classic scripts] --> Main[main.js: shared state and gameLoop]
    Input[Keyboard, wheel, touch and DOM events] --> Main
    Main --> Update[update: player and mode rules]
    Update --> AI[bot.js and mode-map.js: AI]
    Update --> Physics[physics.js: combat and collisions]
    Main --> Render[tanks.js, mechs.js, terrain.js: Canvas]
    Main <--> Storage[localStorage: profiles and progress]
    UI[DOM menus, editor and results] <--> Main
```

The arrows show main control paths; the scripts also read and mutate shared state directly.

## Subsystem responsibilities and dependencies

| Source | Current responsibilities and useful symbols |
| --- | --- |
| [src/game-loading.js](../src/game-loading.js), [src/main.js](../src/main.js) | `GameLoading.run` allows a paint before synchronous setup. `loadBattle` prepares difficulty, battle and grid. `gameLoop` signals `frameRendered`. Main also owns the menu exhibition, input, settings, profiles, rewards, containers and audio. |
| [src/profile-background-art.js](../src/profile-background-art.js), [src/title-art.js](../src/title-art.js), [src/emblem-art.js](../src/emblem-art.js), [src/league-background-art.js](../src/league-background-art.js) | Generate profile styles and expose `titleBadgeMarkup`, `gameEmblemImage` and `leagueBackgroundImage`. Some styles are injected into the document head during startup. |
| [src/mode-map.js](../src/mode-map.js) | `generateMap`, dedicated boss/training maps, mode spawning, `updateBossFight`; uses globals initialized in `main.js` and helpers from other scripts. |
| [src/physics.js](../src/physics.js) | `shoot`, `updatePhysics`, `updateSpecialProjectiles`, rectangle/segment/radius collision helpers, terrain collision indexing, damage, explosions, status effects, summons, and outcome transitions. Reports terminal events to settlement and the result view. |
| [src/bot.js](../src/bot.js) | Navigation grid and A*, bot perception and search, movement goals and squad positions, weapon and ability decisions, enemy and ally updates, and continuous beam/waterjet processing. |
| [src/terrain.js](../src/terrain.js) | IIFE exposing `window.GameTerrain`: biome choice, movement/reload modifiers, sight checks, terrain artwork, weather, traces, immersion overlays and rendering caches. Tides, dust gusts, spores, and acid rain use the per-battle simulation tick. Rendering and gameplay share acid-pool positions, which use a fresh seed and exclude finalized spawn points. Physics applies acid damage through regular object and vehicle cleanup. Per-unit motion state tracks tundra chill. |
| [src/tanks.js](../src/tanks.js) | `drawTankOn`, `renderGameFrame`, camera/world rendering, previews, descriptions, tank details, and upgrade UI. |
| [src/mechs.js](../src/mechs.js) | Mech renderers, projectiles, previews, detail presentation, energy and shield visuals. Mech simulation also lives in other scripts. |
| [src/win-lose.js](../src/win-lose.js) | `determineOutcomeType`, `syncResultOverlay`, result messages and restart/menu/editor buttons. Result presentation reads the confirmed outcome. |
| [src/mapeditor.js](../src/mapeditor.js) | Editor-local state in an IIFE, map validation, group selection, bot/trigger editing, save/load, `.meg` import/export; exposes `window.openMapEditor` and launches through `window.startCustomMapMode`. |
| [src/rank.js](../src/rank.js) | Legacy `getRankInfo` and rank presentation helpers. The vehicle detail entry opens the mastery road supplied by `tank-road.js`. |
| [src/tank-road.js](../src/tank-road.js), [src/progression-art.js](../src/progression-art.js) | Per-profile vehicle best scores, reward claims, milestone titles, mastery road/reveal UI, and shared ImageGen atlas markup. Progression avatar markup is available before `main.js` renders the saved profile header. `tankRoadProgress` belongs to `PROFILE_SAVE_KEYS`; original title IDs and global reward indices remain valid. |
| [src/league-rewards.js](../src/league-rewards.js) | League-only avatar/background catalogue, unique background patterns, and one-time compensation for the expanded MEGARE alpha reward. Uses existing avatar/background unlock keys and the road's sequential reward presentation. `secretLeagueVisible` and `megareAlphaRewardV2` are profile snapshot keys. |
| [src/pause-menu.js](../src/pause-menu.js) | Pause UI and `window.isPaused`, restart/menu actions, optional maintenance overlay. |
| [src/admin.js](../src/admin.js) | Local developer console and commands included in dev and beta builds; directly changes game/progress state. It is not server-side administration. |
| [src/container-art.js](../src/container-art.js) | `window.ContainerArt` draws the shop cards, progression thumbnails and opening scene. Reward generation lives in `main.js`. |
| [src/cosmetic-shop.js](../src/cosmetic-shop.js) | Per-profile daily cosmetic offers, 08:00 UTC refresh, selection of illustrated card backs, reveal UI, and purchases using existing progression state. |
| [src/news.js](../src/news.js), [src/ui-icons.js](../src/ui-icons.js) | Trusted release data for News and drawing helpers for currency piles. The shell owns version and news navigation. |

Normal and custom battle startup share `loadBattle`, which sets the bot difficulty and unlocks interception and peek tracking at 10000 global trophies. Both stay fixed until the next battle starts. Interception uses the bot's existing sighting and velocity estimate, checks the projected path for both hulls, and reserves one interceptor per battle at a time. Peek tracking stores recent reappearances at one wall per bot and adjusts the turret aim while the player is behind cover. The menu exhibition uses full bot tactics.

The 10000-trophy unlock also enables reload-based attacks, weapon-specific aim, spore flanks, and Burovoy retreats. Reload observations and temporary maneuver destinations stay on each bot. Terrain exposes the current positions and remaining duration of dense spores so the AI can plan an approach while the cloud lasts.

At 20000 trophies, bots can use the existing reload estimate to time a false peek and flank. Covered retreats share short-lived assignments between a wounded bot and a teammate. The battle loader resets the assignments on launch and restart.

Navigation checks travel between waypoints against the vehicle's collision rectangle. When two obstacles form a narrow opening on the way to a goal, the bot can use the opening's center as a route through both faces. Other routes use A* on the regular grid, with a finer grid on retry. Long searches retain their frontier between simulation steps and advance within the path-request budget and ally reserve in `main.js`. Moving or destroying cover requests a grid rebuild through `navNeedsRebuild`. Routes also check current obstacles before moving. When another tank blocks a step, bots can follow a short detour checked against current hull positions and terrain. Physics can build a terrain collision index for busy scenes.

`updateEnemyAI` and `updateAllyAI` share combat perception, target memory, patrol, route following, firing checks and ability decisions in `bot.js`. The shared location check in `physics.js` applies terrain visibility, sand blindness, and burrowing to pursuit, scripted attackers, summons, and homing projectiles. Regular enemies can track the player around solid cover when that check passes. Recent visible target positions supply the velocity estimate for lead shots. A bot infers an opponent's brief reload window from a projectile seen near its source. Evasion compares possible sidesteps with the incoming projectile tracks and keeps a destination until it is reached, blocked or becomes unsafe. Per-bot state lives on the battle unit and resets when its team changes. In One Against All, the enemy roster carries the last shared player contact, approach anchor and role assignments through a weak map. Each bot retains its waypoint between pursuit and combat updates and checks its own sight before attacking. New ordinary and custom battles create new bot units and rosters.

Burovoy stores a checked exit on the bot for the duration of a burrow. Plasma checks whether the walls a shot can remove would leave room for the hull, then fires through the normal projectile system. Wall destruction still updates navigation through the ordinary physics path.

## Screen transitions and side effects

Screen state is split between `gameState` (menu, playing, win, lose), `currentMode`, a private pause flag, editor state and the Vue Router path. Vue Router owns the permanent screens and the shell publishes the open screen through `gameView.screen`. For example, `menuBattleVisible()` checks that state together with document visibility, so the exhibition stops while any permanent screen is open.

| Action | Current path | Dependency to preserve |
| --- | --- | --- |
| Start or restart | `startGame` → `prepareBattle` or wrapped `startCustomMapMode` → `prepareCustomBattle`, both via `loadBattle` | Increment `battleSessionId`, reset the correct state, preserve custom parameters for both restart buttons, rebuild navigation and wait for first paint. |
| Resolve a battle | Combat paths in `physics.js` and `main.js` → `syncResultOverlay` in `win-lose.js`. Update and render also check the result. | `settleBattle` freezes the outcome for the current battle ID. [results.js](../src/results.js) computes both trophy changes and tokens. The session stages mastery, achievements and balances through the original writer before presenting results. `lastResultState` suppresses repeated presentation. Immersion can delay defeat. |
| Leave combat | Pause, result, training exit and Enter call `goToMenuNoReload`. | Restore combat form before restoring a borrowed selection. Clear transient HUD and result state. |
| Change profiles | The writer verifies the new slot and calls `refreshProfile`. | Replace the session writer, refresh profile-dependent data and rebind backup actions in place. |
| Open the editor | `openMapEditor` → editor or saved-map list, depending on touch mode | Separate editor canvas, input handlers, undo history, local drafts, import via `FileReader` and export via a Blob URL. |

### Installation and offline lifecycle

The [manifest](../public/manifest.webmanifest) uses a stable tank emblem. The browser favicon still rotates. [InstallGame.vue](../src/ui/InstallGame.vue) owns the installation settings, offline status and game update notifications. Its [offline manager](../src/offline.js) starts after `megare-ready` in the document with the save lock. Only the approved release origin or a dedicated [offline test build](DEVELOPMENT.md#run-the-game) can register. Players can start offline preparation from settings in a browser tab. Standalone launch starts it automatically.

After Vite and the classic asset copy finish, [offline-build.mjs](../offline-build.mjs) embeds the sorted file hashes and worker revision in `sw.js`. The [worker](../src/sw.js) verifies downloads in groups of four and checks the cache keys for completeness. It serves known GET paths, maps only the root and entry document to the app, and slices cached music for Range requests. Save data never enters this inventory.

An update installs in a separate cache. A menu action checks the game state, flushes the writer and asks the waiting worker to activate only when other app windows have closed. After activation the requesting page checks the menu again before reloading. Without explicit acceptance, the browser can activate after all controlled clients close. See [recovery and update behavior](VUE_MIGRATION.md#offline-contract-and-update-safety).

## Rendering, input, UI, and audio

`renderGameFrame` draws the visible world through camera offsets: terrain, obstacles, units, projectiles and effects, with helpers from tanks, mechs and terrain. It also updates previews, publishes displayed resources and presents results. Rendering therefore is not a pure read-only boundary. Preview and container animations have their own presentation timers/frame callbacks.

Existing optimizations preserve this architecture:

- World rendering skips off-screen objects. The main menu runs a four-bot exhibition through the fixed-step loop and regular enemy AI and physics. The selected vehicle stays outside the simulation, and the camera follows a surviving bot. The exhibition runs in menu state and yields no progression. It does not advance when the menu or tab is hidden. Terrain textures and effect sprites are cached.
- Vehicle damage presentation advances in `updateTankDamageEffects` and the shared object cleanup in `physics.js`. Fire follows `GameTerrain.getMotion`'s smoothed hull angle. Oil accumulation in rain/swamp puddles belongs to `GameTerrain.addOilToWater`; it keeps per-world-puddle volume separate from cached repeating ground textures and clears it in `resetBattle`.
- Tank death blasts use shared cached turbulent fire, ember, smoke, and dust sprites in `tanks.js`; world blast lifetimes advance only in physics. The same renderer supplies the immersion death blast, using its separate presentation clock.
- Optional screen immersion is drawn by `drawImmersionEffects` in `tanks.js` through the existing battlefield loop. Its session-bound presentation state advances rain beads, merging, weather fades, and screen-fire smoke from simulation frame deltas. Status immersion reads ice/slow, pyro burn, drill contact, and actual poison-cloud overlap. Enemy Illuminat ultimate contact, damaging electric/flamethrower/waterjet hits, and direct hostile Kamikaze dash contact record simulation-frame stamps on the player. Damaging musical/air hits and Buratino blast paths also record presentation stamps; Air stores its incoming angle. `resetTankBattleEffects` and war respawn clear them. Ice suppresses all immersion thermal layers and removes lingering smoke. Granular frost masks, crystal veins and connected drill-fracture artwork are cached for the current viewport. Drill contact transitions choose a presentation seed; the renderer retains only the current full-screen crack variant, without rerolling geometry while drawing. Pyro uses three cached turbulent plume textures animated in edge-local coordinates toward the viewport interior, with roots outside the view; its bounded smoke particles retain buoyancy. The Illuminat silhouette reuses vehicle artwork in a cached sprite, with presentation-only eased motion and afterimages. Frost/mud textures are cached for the current viewport; rain, smoke, swarm flies, and waterjet droplets are bounded and reset between battles. Fly flight/crawling transitions advance with the presentation state; eight small wing/leg frames are reused. Waterjet spray has a continuous simulation-time phase and stable seed during sustained contact. A local refracted impact feeds short-lived water webs and 130 analytic ballistic spray droplets using one cached 32-by-64 Canvas sprite. It does not load an external splash image or retain a full-screen film mask. Poison immersion checks cloud ownerTeam, matching combat ownership, with 6% mist for friendly clouds and full intensity for hostile clouds. Only the latest hit's seeded lightning geometry is retained, and drawing reveals and pulses its branches without rerolling them. `drawImmersionCombatEffects` uses one reusable Canvas snapshot for Kamikaze/Buratino screen recoil, musical vibration/wavefront refraction, Kvant edge/scan-band displacement and clipped water-droplet refraction, and Canvas difference compositing for partial color inversion. `drawImmersionMusic` draws pressure arcs, echoes and the lower-edge spectrum; `drawImmersionMusicDistortion` clips refraction from the existing scene snapshot to the two newest wavefronts. Musical hit pulses are capped at four; Buratino stamp coalescing and a separate grouped recoil clock prevent frequent blasts from sustaining strong shake. `drawImmersionImpactReactions` draws the musical layer, peripheral barrage dust/debris and directional Air gust with existing cached dust art. It reads overload and live hostile swarm overlap without mutating combat state. `win-lose.js` owns a separate death presentation clock because combat has already stopped, deferring the defeat window until its one-second blast completes. No delayed callbacks or additional animation loop are used. `settingImmersion` is off unless explicitly saved as `true`.
- Character cards use visibility tracking and a shared preview animation loop; closing the character menu calls `stopCharacterPreviewAnimations`. The mech card preview functions draw a single frame rather than starting separate perpetual loops. Character and detail previews skip drawing while the vehicle mastery road covers them, then resume when it closes. Detail/reward previews have separate lifecycles and must also stop when dismissed or replaced.
- The exhibition displays battlefield effects on the game canvas. `ContainerArt` draws shop cards once and schedules opening frames only during the reveal animation while the page is visible.

Container artwork projects shared 3D geometry onto Canvas 2D from a fixed camera. The opening lid rotates around the rear hinge in model coordinates. The Trophy Road and achievements reuse cached Canvas thumbnails. At startup `emblem-art.js` generates and caches currency artwork as Canvas data URLs for the interface and rewards. `ui-icons.js` supplies the currency pile markup used by rewards.

`profileAvatarMarkup` in `main.js` resolves saved IDs to emoji, inline animated SVG with reduced-motion CSS, special sprites, or league and vehicle insignia. The visible artwork determines the names used in the shop, profile picker and rewards. Unknown legacy image avatars use `profileIconPath`. Ordinary and rare shop backgrounds are illustrated once on Canvas in `profile-background-art.js` and shared by profile, shop and reward previews. CSS provides weather and light overlays. The title badge renderer in `title-art.js` caches Canvas artwork by title identifier.

`main.js` maps keyboard and mouse input to player actions in `keys`. Each action can have two bindings. Held inputs are tracked separately so releasing one binding leaves another held binding active. Mouse clicks and wheel actions can queue an input for the next simulation step. Touch controls provide movement, aim, firing, and ability actions. The on-screen pause button and Escape share the pause state in `pause-menu.js`. The editor has separate pointer/touch handlers.

Vue templates in `src/ui/` own the screens, dialogs, currency, rewards and notifications. `index.html` keeps the hosts, SVG symbols and developer markup; `style.css` holds the shared styles. Classic scripts still draw inside dedicated canvas and animation hosts and attach handlers to them. Container rewards temporarily mount the shared reward card in `containerRewardStage`; finishing restores it to the standalone reward overlay and clears reveal timers and previews. Music uses browser `Audio` objects pointing to local files in `music/`, with mode-based selection, saved volume, and retry after user interaction when autoplay is blocked.

The free-container queue stores container type strings. On load, legacy Trophy Road entries that include a league color are read by container type. Every opening uses the artwork palette for its container type.

## Persistence

### Save inventory

[src/saves.js](../src/saves.js) owns localStorage mutations. Classic callers use `gameStorage`. Its writer is bound to a slot and a random `megare_generation`. Reloads, profile changes, replacement and reset invalidate old writers. A separate in-memory revision invalidates previews after intervening changes. The service stages synchronous writes until a microtask, with read-through to pending changes. It writes the active snapshot with its flat mirror, verifies changes and attempts to restore old values on a write failure. Pending changes remain available to retry while the document is alive. Map edits flush synchronously so editor handlers can keep an unsaved draft open. Only the replacement operations below have a durable recovery journal.

`megare_profiles` is a JSON array of name, avatar, background, optional creation time and string-valued `data`. The numeric string `megare_activeProfile` defaults to index 0. On first use the service copies existing flat keys to a new profile. Thereafter the selected slot rebuilds the flat keys. Invalid JSON or a missing destination slot stops startup. The 24 keys below belong to each profile. The indicated subsystems read and write them through the service. All except `tankDevUnlocked` travel in v1. Missing values keep game defaults.

| Keys | Encoding and default | Readers, writers and compatibility |
| --- | --- | --- |
| `tankCoins`, `tankTokens`, `tankGems`, `tankParts`, `tankTrophies` | Decimal strings, zero | Main economy, shop, tank upgrades and rewards via `saveProgress`. Old profiles start with zero tokens. |
| `tankClaimedRewards`, `tankUnlockedTanks` | JSON arrays, empty claims and `["normal"]` | Main trophy road, shop and rewards. Indices are stable. Choices become claims on confirmation. |
| `tankUpgrades`, `tankTrophiesData` | JSON objects keyed by vehicle, empty | Main and tanks apply upgrades, battle results update individual counts and mastery reads them. |
| `tankSelected`, `achievementData` | Vehicle ID `normal`, JSON object initially empty | Selection, battle results, achievements and promo icons in main. |
| `tankAvatarUnlocks`, `tankBackgroundUnlocks`, `tankSelectedAvatars` | Two JSON arrays and a vehicle-to-avatar object, empty | Profiles, containers, mastery, leagues and cosmetic shop. Preserve legacy selected backgrounds as unlocked. |
| `tankPromoUsed` | JSON array, empty | Main records codes with rewards. |
| `playerTitle`, `playerTitleUnlocks` | ID `none` and JSON array, empty | Main migrates `ai` to `kvant`. Mastery and shop add titles. |
| `pendingFreeContainers`, `megareAlphaRewardV2` | Ordered JSON array, empty, and boolean string, initially absent | Main reads type strings and colored entries. League startup queues Alpha compensation with its marker. |
| `cosmeticShop`, `tankRoadProgress` | JSON objects, generated offers and empty mastery | Cosmetic shop rolls at 08:00 UTC. Tank road stores each best and claimed steps. |
| `secretLeagueVisible`, `inhumanLeagueVisible` | Boolean strings, initially absent | Main preserves discoveries after trophy loss. |
| `tankDevUnlocked` | Legacy flag, absent or `false` | Profile creation can write it. No gameplay reader. Excluded from files. |

Main reads shared settings. Particles default to on, immersion and mobile controls default to off, and music volume defaults to 0.5 on a 0–1 scale. `settingKeyBindings` stores a JSON map from the default combat key codes to the chosen physical keys. The keyboard handler translates these codes before writing input state in desktop battles. Older saves and rollback snapshots use the default bindings. Backup also preserves the legacy `settingOffline` key independently of offline readiness. Shared settings and the editor's `me_maps` JSON dictionary travel separately from profiles. The trophy road's unscoped `trophyChoice_*` and `tankChromatic_*` remain local. Backup and rollback leave them untouched. Maintenance uses a local expiry timestamp in dev/beta. Confirmed developer reset enumerates owned keys, including history and recovery records, and finishes on restart if interrupted.

### File and recovery protocol

After journal recovery, a validation failure while reading initial values exposes raw diagnostics to the lock owner. The `megare-raw` JSON file preserves the original storage strings for game keys, including history and rollback data. It is separate from the import format. A reset requires selecting an exact match and confirming deletion. The service rechecks the writer generation and current values before recording the existing pending reset. Interrupted resets finish on restart. Lock, quota and storage access failures do not enable this path.

[backup-ui.js](../src/backup-ui.js) connects Settings to [backup.js](../src/backup.js). JSON v1 carries `format: "MEGARE"`, `schemaVersion: 1`, `sourceBuild`, `exportedAt`, `profiles`, `activeProfile`, `settings` and `maps`. Maps travel as name/data pairs so duplicate and mismatched names can be rejected. The editor uses null-prototype dictionaries. Both paths use [map-validation.js](../src/map-validation.js) and the game catalogs. Backup permits empty and obstructed drafts. Play checks obstacles and spawns. Single-map import alone renames collisions.

The 2 MiB UTF-8 limit covers a measured 1,097,371-byte fixture with two profiles and 32 maps of 750 walls each. Limit collections to 256 maps and names to 128 UTF-16 code units, allowing imported suffixes beyond the 32-character editor input. Limits reject the entire file. Actual capacity is checked separately.

`megare_operation` selects the rollback slot and tracks pending work. Under the lock the service writes and verifies exact previous strings or nulls plus a damage checksum in the spare `megare_snapshot0` or `megare_snapshot1`. It records pending state and probes quota with `megare_reserve` for positive net growth plus 131,072 code units (one measured map occupied 34,261 bytes). This includes existing origin usage, old rollback, new snapshot, state and active mirror. Shrinking keys first bounds mixed live size by the larger endpoint. Actual writes can still fail. After live verification, one state write commits the import and selects its previous data. Startup restores a pending operation before loading any game code and removes unreferenced slots after commit. Manual rollback keeps the original point selected. Profile changes journal only profile fields. All three use the same in-place refresh after verification. Service keys never enter portable files or snapshot payloads.

`updateCoinDisplay()` compares coins, tokens, gems, trophies and parts with `_lastDisplayedResources` before updating cached DOM nodes. Resource rendering performs no writes. Changes to unlocks, upgrades or other saved data still depend on their explicit save calls.

Settings use separate `setting...` keys. Custom maps use `me_maps` in `mapeditor.js` and can be transferred as version-1 `.meg` JSON files. Optional map fields include `terrainType` and `triggers`; bot markers may contain `id`, `tankType`, `health`, `customName`, `customLabel`, `allyTeam` (1-4), and an enemy `team` (1–4). `isCustomMapTankType` in `main.js` validates the playable-type boundary, excluding the dedicated boss. `validateCustomMapTriggers` checks rule structure, actions, marker references, the four-rule limit per bot, and unique optional slot numbers 2-5. Initial settings are stored on the marker; timed rules optionally store `slot` and `enabled`. The editor keeps drafts for five slots in the bot dialog and writes the candidate objects/rules to localStorage before committing an edit. A failed write blocks interaction until the same pending bytes pass verification. All applied undo operations persist. Renaming updates the key and nested name together. The active key changes only on confirmation. Legacy maps are cleaned on load, import, or launch: neutral markers and related trigger actions are removed while other objects and valid actions remain. Loading does not rewrite the saved map until it is saved. `startCustomMapMode` preserves all parameters for both restart paths and creates `_customMapTriggerState` with cloned rules, a simulation tick counter, fired-rule indices, and marker-ID-to-unit references. `updateCustomMapTriggers` runs in `updatePhysics` before victory checks, so a death-triggered side change can affect that same check. Custom allies use runtime teams -1 to -4, the player uses 0, enemies use positive IDs. `combatTeamsMatch` in `physics.js` makes all allied groups friendly to team 0 while keeping rival groups hostile. `isCombatTargetHostile` applies these team rules to AI targeting. The custom trigger state tracks whether the scenario has had opponents for victory checks. Disabled timers are skipped. Removed source units remain referenced for legacy death conditions; the new editor creates timed slots only, and ordinary battles clear the state. The editor and battle share `GameTerrain.drawWall`, the existing other obstacle renderers, and `drawCustomBotLabel` in `tanks.js`. Biome changes write the editor map immediately. Finishing map settings also saves empty drafts and reports storage failures. `customWinMsg` and `customLoseMsg` now store arrays of separate multiline variants; legacy newline-separated strings are normalized on load/import/launch. Saved-map play passes its settings explicitly and leaves the editor draft intact. These settings and maps are outside the profile snapshot list. There is no cloud persistence or server validation.

The main settings dialog has Video, Controls, Sound and Saves buttons in a left sidebar. The selected settings appear in the right panel. Video shows screen shake strength when immersion is enabled, stored as `settingScreenShake` with strong, normal, reduced, or off values. It scales immersion recoil independently of the other visuals. Keyboard turret control uses separate bindings for one-key and two-key modes. The joystick layout editor saves normalized positions in `settingStickLayout` after each drag, layout selection or reset, independently of the settings draft. It stores a shared layout and separate layouts for vehicles with and without an ability. Legacy single layouts populate all three. Layouts travel in backups and apply to touch zones during battle. Other settings changes are saved when confirmed. Music volume is previewed immediately and restored when changes are cancelled.

## Limitations and future direction

- Shared state and cross-script calls couple simulation, rendering, UI, storage and audio; filenames do not define strict subsystem boundaries.
- Trophy-road reward indices are persisted in profiles, so existing entries must retain their order when adding rewards. The global loss floor is the higher of the current league threshold and highest claimed milestone. Battle resets, type-specific behavior and reward paths are distributed. Combat paths call the same settlement function before result presentation.
- Browser globals, timers and storage prevent running the full game as an independent Node.js simulation. Existing tests isolate functions or source fragments with mocks.
- Runtime branches for `war` remain, but the current `startGame` dispatcher and mode menu do not provide a dedicated War launch path. Do not treat every branch as a supported mode.

The bootstrap owns the session. Classic scripts retain the game loop and simulation. The [roadmap](ROADMAP.md) tracks deployment, mobile verification and longer-term desktop and multiplayer work. Known non-blocking debt and verification follow-ups are collected in [TECH_DEBT.md](TECH_DEBT.md).
