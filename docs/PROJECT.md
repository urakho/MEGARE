# MEGARE

MEGARE is a top-down browser combat game built around player-controlled tanks and mechs fighting AI opponents. Players select a vehicle, fight on generated or custom maps, and earn progression rewards. The game UI is primarily Russian; this technical documentation is in English.

For a player-facing introduction, launch instructions, and basic controls, start with the root [README](../README.md).

The latest player-facing release notes are for **3.82**. They are stored newest first in `newsData` in [src/news.js](../src/news.js), with older announcements available below them. The main menu and version dialog display 3.82. Individual asset URLs have different cache versions. Use the Git revision to identify the build when comparing behavior.

## Availability and distribution

The game is publicly available at [urakho.github.io/MEGARE](https://urakho.github.io/MEGARE/). GitHub Pages publishes the static game files from the `main` branch of [urakho/MEGARE](https://github.com/urakho/MEGARE). Updates pushed to `main` are published automatically; no separate manual deployment, application installation, or game server is required. Use the [local Vite commands](DEVELOPMENT.md#run-the-game) on this migration branch.

Public web hosting serves the game files; combat simulation and saves still run in each player's browser. It does not provide multiplayer or shared progression. See [DEVELOPMENT.md](DEVELOPMENT.md) for the publishing workflow. The approved migration target is a separate Render Static Site at `https://megare.epicvales.online`, attributed to EpicVales Studio ([epicvales.online](https://epicvales.online)).

## Game concept and player experience

The core experience is learning different vehicles and using their strengths in combat. A battle combines movement, independent turret aiming, weapon timing, special abilities, and use of the surroundings. Players can work toward victory in standard matches, challenge a boss, practice unfamiliar equipment, or create their own scenarios.

The usual progression loop is to select an owned vehicle, enter a battle, earn rewards, and use those rewards to expand or improve the collection. Standard victories grant tokens and trophies. Defeats can cost trophies. Trial and training let players explore vehicles before unlocking them, while custom maps offer a separate space for experimentation. Those three activities have no normal battle rewards or trophy-loss penalties.

### Vehicles and fighting styles

Vehicles offer different ways to approach a fight rather than only different appearances. Cannons, rapid fire, spread shots, rockets, ricochets, beams, elemental attacks, and mines favor different distances and firing angles. Abilities can change positioning, provide protection, transform a vehicle, or bring drones and summoned fighters into combat. The three mech types add energy management alongside health.

This variety gives players reasons to try another vehicle and learn how to handle its opponents. Upgrades support continued investment in favorite vehicles; unlocks provide access to other fighting styles. Exact statistics, costs, and ability rules belong in the source and [GAME_DESIGN.md](GAME_DESIGN.md), rather than a second balance table here.

### Battlefields and modes

The environment contributes to combat. Boxes can be pushed, wooden walls can be destroyed and affected by fire or other attacks, and explosive barrels can trigger nearby barrels. Obstacles shape movement, cover, and lines of fire. Generated maps vary the layout and use forest, snow, desert, swamp, rain, coast, steppe, tundra, mushroom forest, canyon, or acid wasteland. Terrain can affect movement, reloads, sight, and vehicle health.

Solo, team, duel, and one-versus-all modes offer different arrangements of AI opponents and allies. Duels add a shrinking safe zone; the boss encounter uses a dedicated lava arena and phased attacks. Trial and training support learning and vehicle testing. All current battles run locally against bots, including the teammates in team mode; no online players are involved.

### Collection and local identity

Tokens pay for containers and coins pay for cosmetic shop items. Gems unlock vehicles and parts fund upgrades. Trophies unlock progression rewards. Ranks, achievements, avatars, and titles provide additional goals and ways to customize a local profile.

Profiles keep separate local progression and identity data. This branch supports [JSON transfer and local rollback](../README.md#transfer-saves-on-the-migration-branch) in Settings. They are browser-side profiles, with no online account or cloud synchronization. Settings and saved maps are stored separately from profile snapshots. Clearing browser storage can remove saved data, and changing the browser or origin/location can expose a different storage area.

### Custom scenarios

The map editor extends play beyond generated battles. Players can choose map sizes and biomes, place obstacles and player/enemy/ally spawns, configure enemy grouping and four allied groups, and write custom result messages. Up to 50 allies can be placed; rival allied groups fight each other while remaining friendly to the player. Biome selection saves immediately; victory and defeat messages use separate editable variant cards. Individual or selected groups of bots can receive vehicles, health, names, captions, and sides. Each bot has a starting-state slot and four optional timed changes; saving these slots immediately saves the map locally. Maps can also be imported or exported as `.meg` files to exchange scenarios. Touch mode opens My Maps, where the saved list scrolls while the import button remains visible.

## Current implementation

- Runs entirely in a browser using JavaScript, HTML, and CSS. Keyboard controls and a touch-control mode are implemented.
- Canvas 2D draws the battlefield, vehicles, effects, and previews. DOM elements and CSS provide menus, HUD, shops, and dialogs.
- Includes solo, team, duel, one-versus-all, boss, trial, and training play, plus a custom map editor and `.meg` map import/export.
- Provides vehicle unlocks, upgrades, containers, currencies, trophies, ranks, achievements, avatars, titles, and local profiles.
- Uses browser `Audio` objects for music and localStorage for progress, settings, profiles, and custom maps.
- Navigation and profile changes stay in the document. The migration branch supports touch controls, JSON save transfer, installation and [full offline downloads](../README.md#installation-and-offline-play-on-the-migration-branch).

The [entry module](../src/app.js) acquires an exclusive Web Lock, recovers local saves and loads the [classic scripts](../classic-scripts.mjs) in order. Node.js runs the Vite development server, static build, preview and regression tests. Vue Router selects hash routes in [Shell.vue](../src/ui/Shell.vue). The classic scripts still handle gameplay and some dynamic content inside the screen templates.

## Repository layout

| Location | Purpose |
| --- | --- |
| [index.html](../index.html), [style.css](../style.css) | Page structure, script loading, DOM UI, styling |
| [package.json](../package.json), [vite.config.mjs](../vite.config.mjs) | Local tools, pinned dependencies and static build |
| [public/](../public/), [offline-build.mjs](../offline-build.mjs), [src/sw.js](../src/sw.js) | Manifest, stable install icons, generated asset inventory and offline worker |
| [src/](../src/) | Shared state, gameplay, physics, AI, rendering, UI, persistence |
| [tests/](../tests/) | Node.js regression tests and existing browser/image artifacts |
| [music/](../music/) | Menu WAV and battle MP3s, listed in the [external asset register](ASSET_SOURCES.md) |
| [pictures/](../pictures/) | Raster artwork, WebP mode covers and vector assets, including profile and currency icons |
| [AGENTS.md](../AGENTS.md) | Shared Codex and Copilot working rules and knowledge entry point |
| [docs/](./) | Current project knowledge and confirmed direction |
| [.agents/skills/](../.agents/skills/), [plans/](../plans/) | Reusable development skills, the [Vue specification](../plans/VUE_MIGRATION_SPEC.md) and [migration plan](../plans/VUE_MIGRATION_PLAN.md) |

## Status and direction

This is an existing playable browser implementation with regression tests. Simulation, rendering, input, UI, and persistence remain coupled through global state. The [stage 0 baseline](../plans/STAGE_0_BASELINE.md) separates measured results from proposed device support.

The approved web direction is a Vue single-page interface around the existing Canvas game, followed by installation as a progressive web app on iOS and Android, hosted on a Render Static Site at `https://megare.epicvales.online` (EpicVales Studio). Decisions D1–D8 are recorded in the [technical specification](../plans/VUE_MIGRATION_SPEC.md); the [migration proposal](VUE_MIGRATION.md) explains how to preserve the game and saves. The [roadmap](ROADMAP.md) also retains longer-term desktop, independent simulation and possible multiplayer goals.

Use [ARCHITECTURE.md](ARCHITECTURE.md) to locate behavior, [GAME_DESIGN.md](GAME_DESIGN.md) for game rules, and [DEVELOPMENT.md](DEVELOPMENT.md) for running and verification.
