# MEGARE

**[Play MEGARE online](https://urakho.github.io/MEGARE/)** — open the game in your browser without downloading or installing it. GitHub Pages publishes the game from the `main` branch of [urakho/MEGARE](https://github.com/urakho/MEGARE); updates pushed to `main` are published automatically, with no separate manual deployment step.

MEGARE is a top-down browser combat game about tanks and mechs fighting bots. Choose a vehicle, learn its weapons and special abilities, and use movement and the battlefield to survive. Between battles, unlock more vehicles, upgrade your favorites, and build your own combat scenarios in the map editor.

The game focuses on trying different fighting styles: holding a firing line, attacking through ricochets, controlling enemies with elemental effects, or supporting an AI teammate. Its interface is primarily Russian; the repository documentation is in English.

## What you can do

- **Find your fighting style.** Tanks use cannons, machineguns, rockets, flamethrowers, beams, mines, and other weapons. Special abilities include shields, temporary transformations, drones, and summoned legionaries. Three mech types combine health with an energy resource used by their weapons.
- **Use the surroundings.** Push boxes, break or burn wooden walls, and trigger explosive barrels. Different attacks interact with obstacles in different ways, making positioning and firing angles part of the fight.
- **Fight across different environments.** Generated battles use eleven biomes, from the cliffs of the canyon to the acid pools of the wasteland. Take cover in spore clouds or adapt to changing terrain during an acid storm. The boss has a dedicated lava arena. [See biome rules](docs/GAME_DESIGN.md#ai-and-maps).
- **Develop a collection.** Earn tokens and trophies in standard battles, spend tokens on containers, claim progression rewards, unlock vehicles, and spend parts on upgrades. Containers unlock profile avatars and backgrounds; a daily cosmetic shop also offers profile items and titles for coins. Ranks and achievements add further customization.
- **Create your own battles.** Place obstacles and player, enemy, and ally spawns in the map editor. Save maps locally and exchange them as `.meg` files. Touch mode offers map loading/import rather than the full editor.

## Battle modes

All opponents and teammates are controlled by AI. Team mode does not require other players.

| Mode | Experience |
| --- | --- |
| Solo | Fight three bots on a generated map. |
| Team | Join an AI ally in a battle between four teams of two. |
| Duel | Face one bot while the safe zone shrinks. |
| One versus all | Take on seven bots fighting together against you. |
| Boss fight | Challenge a boss with multiple attack phases in a lava arena. |
| Vehicle trial | Test a vehicle, including one you have not unlocked, in a free-for-all battle. |
| Training | Practice with specialized targets and automatic recovery after death. Unowned vehicles can be tested here too. |
| Custom maps | Play scenarios created in the editor or imported from a `.meg` file. |

Trial, training, and custom maps provide no normal battle rewards or trophy-loss penalties. See [Game design](docs/GAME_DESIGN.md) for the current rules.

## Local development and builds

Use Node.js 24.24.0 and npm 11.21.1 on this migration branch. Install dependencies from the repository root:

```sh
npm ci
```

| Command | Purpose | Developer tools |
| --- | --- | --- |
| `npm run dev` | Start the development server with hot reload, normally at `http://localhost:5173/`. | Enabled |
| `npm run build` | Create the production release in `dist/`. | Removed from build output |
| `npm run build:beta` | Create a developer/test build in `dist/`. | Enabled |
| `npm run preview` | Serve the most recent build locally, normally at `http://localhost:4173/`. | Depends on the build |
| `npm test` | Run the automated regression tests. | — |

Tracked text files use LF on Windows, Linux and macOS. Git and EditorConfig enforce the same format. One normal test run is sufficient. See [development conventions](docs/DEVELOPMENT.md#line-endings).

To test the production release locally:

```sh
npm run build
npm run preview
```

To test the beta build locally:

```sh
npm run build:beta
npm run preview
```

Both build commands replace the same `dist/` directory. Rebuild with the desired mode before starting preview. Open the URL printed by Vite and use Ctrl+C to stop either local server. Both servers disable HTTP caching.

In development and beta builds:

- Open the developer console from the unobstructed main menu by pressing A, D, M, I, N in sequence or tapping the MEGARE title five times.
- In the browser console, call `window.startGamePerformanceProfile()` to begin measurement and `window.stopGamePerformanceProfile()` to obtain the results.
- Append `?maintenance` to the local game URL to open the maintenance screen.

See [Development](docs/DEVELOPMENT.md) for more details and [stage 2 verification](plans/VUE_MIGRATION_PLAN.md#stage-2-verification) for test results. Browser music playback may require an initial click. The public game on GitHub Pages needs no local tools.

## Controls and saves

| Input | Action |
| --- | --- |
| W / A / S / D | Move |
| Left / right arrow (two-key mode), mouse wheel (one-key mode) | Rotate the turret |
| Space | Fire |
| E | Use the vehicle's special ability, where available |
| Escape | Pause or resume during a battle |

Movement and turret aiming are separate controls. A touch-control mode provides on-screen movement, aiming/attack, and ability controls.

With mobile controls enabled in Settings, open **Настроить джойстики** to drag the movement, attack and ability controls with a mouse or touch. Choose **Для всех** for one shared layout or **По отдельности** for separate layouts. In separate mode, use **С ультой** and **Без ульты** to edit the two layouts selected automatically in battle. Each completed drag and mode selection is saved immediately. **Сбросить расположение** restores the layout currently being edited. The positions remain saved when mobile controls are turned off or the main settings dialog is closed without saving.

**Настройки → Видео → Полноэкранный режим** defaults to off. Saving returns to the previous screen. When enabled, the next tap or click in the game opens fullscreen on supported browsers, including on entry and after exiting fullscreen.

Open **Настройки → Управление** to enable touch controls or bind up to two keyboard or mouse inputs per action. For example, keep Space for firing and add the left mouse button in the second slot. Select a slot, then press a key, click the slot with the chosen mouse button, or scroll anywhere in Settings to capture the wheel. Selecting an already assigned input moves it to an empty slot or swaps it with an occupied slot. Focus the second slot and press Delete to clear it without opening binding capture. Escape cancels binding and opens pause during battle. The turret starts in one-key mode with the mouse wheel. Two-key mode uses Left and Right by default. Choose **Сохранить** to apply the changes.

In the desktop map editor, left-click or drag to place objects, right/middle drag to pan, and use the wheel or zoom buttons to change scale. **Вся карта** shows the whole map. Add a player and at least one bot before **Испытать**. Bots can be enemies or player allies (up to 50). Enemy and ally team settings are separate: rival allied groups fight each other, while every allied group stays friendly to the player. Teams use red, blue, yellow, and green labels. Each bot has five slots: its starting state and four optional timers, including changes of side/team. **Сохранить все слоты** immediately saves the map in the browser. **Выделить рамкой** (V) and the group selection buttons support batch edits; Ctrl/Shift-click adjusts selection and Ctrl/Cmd+Z undoes edits. Map settings include biomes, enemy grouping, and the trigger list. Biome selection saves immediately, including empty drafts. Map settings also provide separate victory/defeat message cards; Enter stays inside one message.

Progress, local profiles, settings, and saved maps use browser `localStorage`. Keep using the same browser and origin to access the same saves. Clearing browser storage can remove them. Development and preview normally use separate ports and therefore separate saves.

The published GitHub Pages game also saves progress in your browser. Saves from a local copy do not automatically transfer to the published game. Progress stays with the page it was saved on: the planned new address will start with fresh browser saves.

Training exit, battle results and profile changes return in the same document. A `.meg` export contains one map and excludes profiles and progression.

### Installation and offline play on the migration branch

The release targets `https://megare.epicvales.online`. The original GitHub Pages game and ordinary local previews do not offer this offline download.

1. Open **Настройки → Установка** for the install prompt or browser-specific instructions. Launch the web app from its icon to open it in its own window. Use **Сохранения** to [transfer progress](#transfer-saves-on-the-migration-branch) if the installed app opens with separate storage.
2. To play offline in a browser tab, choose **Скачать для игры без сети** in the same section and wait for **Готово к игре без сети**. If the first download stops, **Продолжить загрузку** reuses the verified files from the same build. The installed app starts this download automatically on its first online launch. Allow about 141 MB for the files and extra space for updates.
3. The bell in the main menu opens notifications on the website and in the installed app. In the installed app, the red dot marks an unread update and the circular arrow marks an update that still needs downloading. Choose **Скачать** and wait for the download to finish. Then close other game tabs and choose **Перезапустить игру**.

### Battles and map editing on the migration branch

Use the pause button in the upper-right corner during combat and choose **Продолжить** to resume. Both actions are available in fullscreen and windowed mode. Switching tabs also pauses combat and music. The game applies each battle result once, even if you reopen the result screen.

The desktop editor automatically saves strokes, undo, clearing, map settings, messages and applied bot changes in **Мои карты**. Renaming moves the existing map. An occupied name leaves both maps intact. If storage fills up, keep the tab open, free space and press **Повторить**. After recovery, start play or export again. Closing the tab can lose unconfirmed changes.

### Transfer saves on the migration branch

Open the game over HTTPS or localhost in a browser with Web Locks. Only one tab can use a save area. Close the first tab and press **Повторить** in the second to load the latest progress. For phones see [local device setup](docs/DEVELOPMENT.md#run-the-game).

If unreadable local data blocks startup, use **Скачать исходные данные**. Keep this private diagnostics file for support. It cannot be imported as a normal backup. To start over, use **Выбрать файл для сброса**, select that exact file and confirm. This deletes all local MEGARE profiles, maps, settings and rollback data. Cancel to keep them.

1. Save any settings changes first. Open **Настройки → Сохранения** and choose **Скачать копию**. Keep the downloaded JSON file. It includes every profile, the active slot, saved settings and named maps, including empty drafts.
2. On the destination, download its own backup first. In **Сохранения**, choose **Выбрать файл**. Select the source JSON and compare profile and map counts, active names and conflicts. **Отмена** leaves the destination unchanged.
3. **Заменить всё** replaces the destination and refreshes the active profile in place. It does not merge profiles or rename maps. Historical reward choices and chromatic flags stay on each device. The copies can diverge.
4. Use **Откатить импорт** and confirm to restore the state just before the last successful import. This discards later progress. The recovery point remains until the next successful import. The downloaded file is independent of browser storage.

Version 1 accepts up to 2 MiB, 256 maps and 128 UTF-16 code units per name. Import also needs local space for recovery. If a save fails, keep the tab open, free space without deleting game data and press **Повторить**. See [recovery checks](docs/DEVELOPMENT.md#save-transfer-and-recovery).

## Project and documentation

Vite builds this branch. Vue 3 mounts the game shell once. Vue Router uses hash links such as `#/settings`, `#/privacy`, `#/collection/normal` and `#/editor`. News, battles, pause and results leave no shareable state. Refreshing during combat opens the menu. Canvas 2D, audio, gameplay and parts of the dynamic UI remain in classic JavaScript. Developer tools are available in dev and with `npm run build:beta`.

| Document | Read it for |
| --- | --- |
| [Project overview](docs/PROJECT.md) | Game concept, current capabilities, technology, and repository layout |
| [Architecture](docs/ARCHITECTURE.md) | Script loading, shared state, and subsystem boundaries |
| [Game design](docs/GAME_DESIGN.md) | Implemented modes, combat, progression, and map rules |
| [Development](docs/DEVELOPMENT.md) | Running the game, tests, and working conventions |
| [External asset sources](docs/ASSET_SOURCES.md) | Music and artwork sources, authors, and licenses |
| [Vue migration](docs/VUE_MIGRATION.md) | Proposed Vue and Canvas boundaries, save transfer, hosting and mobile installation |
| [Roadmap](docs/ROADMAP.md) | Proposed milestones, acceptance checks and open decisions |
| [Technical specification](plans/VUE_MIGRATION_SPEC.md) and [implementation plan](plans/VUE_MIGRATION_PLAN.md) | Approved decisions D1–D8, step-by-step Vue SPA and PWA migration, verification and rollback |
| [Agent instructions](AGENTS.md) | Shared working rules for Codex and GitHub Copilot |

The migration branch builds a Vue single-page application and installable progressive web app targeting iOS and Android at `https://megare.epicvales.online` (Render, EpicVales Studio — [epicvales.online](https://epicvales.online)). The current public game stays on GitHub Pages until that release. Desktop packaging and possible multiplayer are separate long-term goals.
