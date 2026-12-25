# Migrating MEGARE to Vue and an installable web app

**Status** — Design rationale for the [technical specification](../plans/VUE_MIGRATION_SPEC.md) and [step-by-step plan](../plans/VUE_MIGRATION_PLAN.md); decisions D1–D8 are approved. The target origin is `https://megare.epicvales.online` (EpicVales Studio). The migration branch passed [local SPA verification](../plans/VUE_MIGRATION_PLAN.md#stage-4-verification) and [PWA checks](../plans/VUE_MIGRATION_PLAN.md#stage-6-verification). Hosting, DNS and checks on real phones belong to the owner. See [Architecture](ARCHITECTURE.md) for its boundary and the [roadmap](ROADMAP.md) for remaining stages.

## What changes for the player?

| Goal | What it adds to MEGARE | How to recognize success |
| --- | --- | --- |
| Vue single-page application (SPA) | Components own the menus, dialogs and HUD. The game keeps its Canvas renderer. | A player can change profiles, play, restart, return to the menu and edit a map in one document, without stale state or duplicate rewards. |
| Static hosting | A build produces only the files that the browser needs. The approved host is a Render Static Site at `https://megare.epicvales.online`. | A clean deployment opens at its URL, loads dynamic art and audio, and can be rolled back. Existing players have a tested way to keep their data. |
| Progressive web app (PWA) | A stable app identity, Home Screen launch and a defined set of capabilities without a network connection. | On supported iOS and Android devices a player can install, close, relaunch, play the promised offline modes and update safely. |

These are separate releases if useful. The Vue migration and the host change are separate stages. Installation can work before offline play is ready. A Home Screen web app runs with browser capabilities. Producing native iOS/Android binaries or submitting to stores would be a separate project.

## Recommended architecture

Use Vue 3 with JavaScript, Single-File Components and Vite for new UI. Keep game code in plain JavaScript and introduce ES modules as responsibilities move. The [Vue quick start](https://vuejs.org/guide/quick-start.html) describes this toolchain. The current game has no server data dependency that would justify server rendering, an API or a database. Defer TypeScript and Pinia until there is a specific need. Vue Router is approved from the first Vue mount in stage 1 of the [plan](../plans/VUE_MIGRATION_PLAN.md#stage-1).

```mermaid
flowchart LR
    UI["Vue menus, dialogs and HUD"] -->|commands| App["Session and screen transitions"]
    App -->|small snapshots| UI
    App -->|start, pause, restart| Game["Plain JS game loop and world"]
    Input["Keyboard, wheel and touch"] -->|held input| Game
    Game -->|frame| Canvas["Canvas 2D renderer"]
    Game -->|outcome| App
    App -->|apply once| Progress["Progression and rewards"]
    Progress --> Saves["Profile storage"]
    App --> Audio["Music"]
    UI --> Editor["Map editor and its canvas"]
    Editor -->|validated scenario| App
    Editor --> Maps["Map storage and .meg files"]
```

The boxes describe ownership. They can start as functions in existing files. Introduce a new file only when its callers and tests can use a clear interface.

| Owner | Inputs and outputs | What stays private |
| --- | --- | --- |
| Vue application | Screen, modal stack, user actions, settings drafts, accessible controls, result summary | Component state, focus, scroll and temporary form edits |
| Game session | Start by mode or validated custom scenario, pause, resume, restart, return to menu. Publish readiness, changed HUD values and a final outcome. | Active session ID, timing, current mode, held input and lifecycle of the main loop |
| World and renderer | Step the world in the current order. Draw from the same world using the mounted canvas. | Units, projectiles, effects, AI paths, navigation budget, camera, terrain and sprite caches |
| Progression and storage | Apply a purchase, claim or outcome once. Return a summary and expose save errors. | Save format, legacy keys, profile restoration, compensation rules, queue and trophy indices |
| Browser integrations | Deliver input, resize and visibility changes. Play a requested track. Report update readiness. | Event listeners, audio objects, timers, observers, service worker and cache configuration |

### Frame and component lifecycle

- Keep one stable battlefield canvas for the entire app, including the menu exhibition. Today the classic scripts own it. After extracting startup, pass its Vue template ref to the game on mount. Changing screens must not start a second frame loop or replace the canvas.
- Keep held input on the game path. Publish only changed values the UI actually needs, such as HP, ability charge, currencies, mode and pause state. For several simulation steps in one frame, publish the latest HUD values once. Deliver discrete outcomes separately so a short-lived event cannot disappear between frames.
- Keep entities and Canvas contexts outside deep reactivity. A small immutable UI snapshot in a [Vue shallow ref](https://vuejs.org/guide/extras/reactivity-in-depth.html#integration-with-external-state-systems) is sufficient. Replace it on change. Avoid per-frame serialization, storage writes and watchers over the world.
- On teardown cancel owned frame callbacks and timers, remove listeners, disconnect observers and stop playback. Stop hidden previews even if their component remains mounted. Test remount and development hot reload. See [Vue lifecycle hooks](https://vuejs.org/api/composition-api-lifecycle.html).
- Preserve the existing pause clock adjustments in [pause-menu.js](../src/pause-menu.js). For mobile suspension, propose pausing active play, clearing held keys/touches and resetting the accumulator. Resume on player action. Decide separately whether to restore an interrupted match after OS termination. The existing saves contain progression and maps, not a resumable battle.

### Screen and result flow

[Shell.vue](../src/ui/Shell.vue) uses hash history for permanent screens. Only the active document holds battles and dialogs. The shell delegates browser Back to the session before allowing route changes. Backgrounding pauses combat. See [Architecture](ARCHITECTURE.md) for current ownership.

Give every permanent screen a direct link. Keep battles, pause, results, pending purchases and draft contents outside the route table. [Memory or hash history](https://router.vuejs.org/guide/essentials/history-mode.html#hash-mode) needs no server rules and is the default; the reference Epic Eco app uses hash history. Clean history URLs require a [rewrite](https://render.com/docs/redirects-rewrites) on Render and explicit approval. A URL alone cannot reconstruct a running match, an uncommitted purchase or an unsaved editor draft.

The session now settles battle rewards before showing the dialog. For example, the current single-player victory grants 5 trophies and 10 tokens. A qualifying special victory adds 2 trophies. The new flow must produce **7 trophies and 10 tokens exactly once** for that special victory, including after closing and reopening the dialog.

1. Let combat decide the outcome after the current mode and custom trigger checks. Capture the session, profile, vehicle, mode, elapsed time and HP used for classification.
2. Use a single completion function guarded by the session ID. Apply base rewards, bonuses, trophy floors, achievements and saves together. Ignore repeated calls for that session. Keep delayed defeat animation independent of accounting.
3. Display the saved summary. If persistence fails, retain the pending result and retry the write without repeating the award. Do not apply the previous session's result to a newly selected profile.

## How to introduce Vue without breaking startup

**First working slice** — a production build of the existing game with the news dialog owned by Vue. It tests packaging, component state, event ownership, styling and disposal without changing battle rules or saves.

1. Stage 0 uses the pinned [npm dependencies](../package.json), a lockfile and a [module-format Vite config](../vite.config.mjs) with the Vue plugin. Keep CommonJS test loading intact. Git ignores `node_modules/` and `dist/`.
2. Stage 0 recorded 24 deferred scripts. The build preserves the relative order of the remaining classic scripts and copies their dynamic assets. The unused `profile-avatar-art.js` stays outside the build.
3. The news component mounts separately from game startup and the canvas. It imports [release data](../src/news.js), binds the existing badge once and uses memory history. Imported map and profile text remain separate from the trusted news markup.
4. Exclude the Vue subtree from `ui-icons.js` text replacement, modal scans and close-button injection. Reuse the existing stylesheet initially. Check desktop, touch, focus return, repeated opening/closing and menu animation in the built app. The old game stays in `main` on GitHub Pages; this migration branch does not deploy to Pages.
5. Move the next screen only after its legacy listeners, cached DOM references and direct writes have an explicit replacement. Remove temporary globals as each last caller moves. Finish with one Vue root and one game startup path.

Simply changing script tags to `type="module"` changes scope and strictness. Top-level `let` values such as `gameState` are already distinct from `window` properties. Inline choice buttons and generated reward buttons require global functions. A lazily loaded module can also miss `DOMContentLoaded`. Replace these dependencies with explicit imports, event bindings and initialization functions as each part moves. See [JavaScript modules](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules).

| Next area | Extract before handing its DOM to Vue | Regression to catch |
| --- | --- | --- |
| Settings, menu and mode picker | Draft/confirm/cancel behavior, music preview, loading state and explicit menu visibility | Cancel commits volume, hidden exhibition keeps running or preparation finishes before first frame |
| Profiles and collection | Load/save functions and profile change lifecycle, preview start/stop and upgrade actions | A new slot inherits unlocks, a preview leaks or an upgrade spends parts twice |
| Shop, mastery and trophy roads | Claims, daily refresh, container queue and reward presentation | Reopening repeats a claim, loses a pending choice or changes a persisted index |
| Battle HUD, pause and results | Session commands, input cleanup, result completion and resource notifications | Stale `_domCache`, repeated awards, lost touch release or changed timing |
| Map editor | Keep the existing editor canvas and validation. Separate dialogs and file/storage operations incrementally. | Lost undo, triggers, draft or restarted scenario. Touch mode must retain the saved-map/import path. |

### Developer tools in the built game

The public page loads [admin.js](../src/admin.js) with `ADMIN_ENABLED = 'on'`. In the unobstructed main menu, [main.js](../src/main.js) accepts either the A, D, M, I, N key sequence or five touch taps on the title, at most two seconds apart. The `/meg on` command opens a warning. Confirming it calls `localStorage.clear()`, writes a fresh profile and reloads. Never reuse that operation for save recovery.

Stage 1 implements D4 with a build-time filter for the console, entry gestures, `godMode`, maintenance and performance instrumentation. Dev and beta retain those tools. The unused AI debug drawing path was removed. See the [build commands](DEVELOPMENT.md#run-the-game) and the [registry](../plans/VUE_MIGRATION_PLAN.md#developer-and-test-module-registry).

The migration relies on local browser verification and the recorded desktop baseline. After the complete PWA is released and installed, the owner will collect actual-device performance logs using the planned dev/beta admin profiler and local export. Device-specific budgets and optimizations are a [separate follow-up](../plans/VUE_MIGRATION_PLAN.md#post-migration-performance-profiling). The owner verifies native installation and airplane-mode launches on real devices.

## Save continuity before any public move

[Browser storage is scoped to the origin](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage). Within one browser storage area, replacing the build at `https://urakho.github.io/MEGARE/` keeps the same origin. Changing the path alone does not isolate a test build. A Render preview, `https://megare.epicvales.online` and the current GitHub Pages host each have separate storage. Redirects cannot move the saves. Existing saves at the GitHub Pages origin stay in players' browsers there and are not migrated; the new origin starts with fresh local saves.

Installation adds a second boundary. [WebKit documents](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/) that copying cookies to a new Home Screen app does not copy local storage. Treat Safari, the installed app and another installation as potentially separate save locations. Test transfer on the target OS versions even if hosting never changes.

**[Transfer on the migration branch](../README.md#transfer-saves-on-the-migration-branch)**

1. Version 1 is available in Settings on this branch. The existing GitHub Pages game is not modified; its local saves are not migrated. Flush the active slot and verify the write. Export a versioned file containing `megare_profiles` with metadata and snapshot data, `megare_activeProfile`, supported `setting...` keys and `me_maps`. Preserve legacy flat saves through the existing profile migration. Keep `.meg` as the single-map format.
2. Allowlist game data. Exclude maintenance, developer access flags and unrelated origin keys. Validate file size, schema version, value types, identifiers, references and maps before writing. Reuse map validation. Preserve saved reward indices and distinguish an unclaimed reward from an empty value.
3. Preview all profiles and maps that will be replaced and require confirmation. Keep one local rollback point until the next successful import. Protect both the current data and the earlier rollback point while a replacement is in progress. See the [stage 2 recovery checks](../plans/VUE_MIGRATION_PLAN.md#stage-2).
4. Rebuild profile state in place after verified import or manual rollback. Test A → B → A, identical balances across different profiles, old saves, one-time compensation and repeated import. Keep settings and `me_maps` independent of profile changes.
5. Keep the backup and restore instructions available on the new site and the old site reachable while players still use it. Test export in Safari and in the installed app, including whether a backup file downloads from a Home Screen app, and import in both. Warn players that two copies can diverge. A backup is a snapshot, with no ongoing synchronization.

### Restore checks

- **Profile isolation.** Filter `tankDevUnlocked` from each profile's nested `data` on export and import. Keep `trophyChoice_*` and `tankChromatic_*` local because they have no slot identifier. Check unlocked vehicles, compensation balances and claimed indices in each profile.
- **Two tabs.** Block a second tab sharing the same saves before startup writes. Show “Игра уже открыта в другой вкладке” and “Повторить”. Switch profiles or restore a backup in the owning tab. After it closes, retry in the second tab and verify the new state. Reject delayed writes from older sessions.
- **Startup.** The [Vite plugin](../vite.config.mjs) and bootstrap share the [ordered manifest](../classic-scripts.mjs). Gate all classic execution and Vue mounting on ownership and recovery. Use trusted HTTPS or a localhost forward on phones. Reacquire ownership after a cached page is restored. See [Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) and [secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts).
- **Maps.** Preserve empty editor drafts as well as playable maps. Both file paths use [shared validation and neutral cleanup](../src/map-validation.js). Calling `importMeg` for each entry would save and rename maps during preview.
- **Storage limits.** Budget the peak size of live data, temporary snapshot, existing rollback, metadata and room for ordinary saves. Verify a subsequent purchase and map save on a nearly full destination. See [Web Storage quotas](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria#web_storage).

Stage 2 keeps live data and two alternating snapshot slots in `localStorage`. Until the single commit record changes, a pending replacement must roll back on restart. After commit, finish cleanup while preserving the verified result. If the measured capacity cannot support recovery, reassess storage before enabling replacement. The migration branch’s dev/beta reset targets MEGARE keys only. See the [storage inventory](ARCHITECTURE.md#save-inventory).

## Build and hosting

**Local builds.** Run `npm ci` and `npm run build`, then serve the release with `npm run preview`. Use `npm run dev` for source changes and `npm run build:beta` for a local preview with developer tools.

| Target | Base and entry | Publication and navigation |
| --- | --- | --- |
| Current GitHub Pages | `/MEGARE/`, repository HTML | Current public game only; a push to `main` still publishes there. No built Pages workflow is planned (D7). Its origin keeps separate saves. |
| Approved target: Render Static Site | Vite `base: '/'` at the host root, `https://megare.epicvales.online` | Use a [Static Site](https://render.com/docs/static-sites) built from the repository root with the approved branch, build command and `dist` publish directory. Deploys are manual from the EpicVales Studio Render account; the owner adds the CNAME once the build works. HTTPS is provided. Keep previews isolated from production saves. |

Attribution: EpicVales Studio ([epicvales.online](https://epicvales.online)). A reference SPA with PWA support is [eco.epicvales.online](https://eco.epicvales.online).

- Build at the approved root base. Import statically known assets through Vite. Resolve generated URLs against [`import.meta.env.BASE_URL`](https://vite.dev/guide/build.html#public-base-path) in modules and pass a resolved base into legacy code where needed. Verify CSS URLs, random favicons, avatar paths with spaces, vehicle atlases, the 55 random mode covers and eight music URLs. Remove manual `?v=` keys only as versioned output replaces them.
- If history URLs are approved, use a [rewrite](https://render.com/docs/redirects-rewrites) from the selected app routes to `/index.html`. The common `/*` rule can mask missing files. Verify response content types and missing-asset handling for chunks, profiles, music, manifest and worker. Keep navigation fallback out of asset requests.
- Set [cache headers](https://render.com/docs/static-site-headers) so the entry document, manifest, worker and stable-name assets can revalidate. Reserve long immutable caching for content-hashed URLs. Do not ship browser profiles, tests, plans, unused scripts or retired artwork. Inspect the output and preserve the [asset notices](ASSET_SOURCES.md).
- Keep the last known-good artifact and a compatible save reader. Rehearse rollback before switching the public URL. A server rollback alone cannot immediately replace an installed worker. Use a new worker revision with a known-good asset set and verify upgrade from the faulty build.

See [Vite deployment examples](https://vite.dev/guide/static-deploy.html). The approved origin is `https://megare.epicvales.online`; old-origin saves are not migrated, so tell players that the new origin starts fresh. See [Development](DEVELOPMENT.md) for current commands.

## Mobile installation and offline play

Ordinary Vite dev and preview use the default ports with `Cache-Control: no-store`. Register a service worker only in a release build on the exact production HTTPS origin. Explicit offline tests may enable it on a dedicated test origin with an isolated browser profile. Never register solely because a build has production mode, since local preview also serves production builds. Do not remove other applications' workers or caches. See [local development](DEVELOPMENT.md#run-the-game).

### Installation

The [manifest](../public/manifest.webmanifest) resolves its identity, scope, launch URL and icons relative to the deployed base. MEGARE launches standalone with a dark blue theme and a stable tank emblem. The release registers `/sw.js` at the approved root origin `https://megare.epicvales.online`. The document keeps the random favicon separate from the 180 px Apple touch icon and the regular and maskable manifest icons.

| Platform | Player path to test | Important checks |
| --- | --- | --- |
| iPhone / Safari | Share → Add to Home Screen → Open as Web App where offered → Add. See [Apple's instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27). | Launch from the icon, confirm standalone display, import a save and export a backup, rotate with a notch, suspend during multi-touch, resume audio after a gesture and relaunch. |
| Android / Chrome | Use the browser's install action. See [Chrome Help](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en). | Verify installation versus a shortcut, system Back, touch cancellation, orientation, app switching and a cold launch. |

Offer platform instructions when no install event is available. Only show a programmatic prompt when supported and eligible. Keep the browser game usable without installation. Verify [installability criteria](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable) separately from offline readiness.

### Offline contract and update safety

**Approved offline promise (D8)** — The installed PWA includes the whole game asset set, including art and music, at install/first run. Once preparation finishes, a cold launch from the icon works without a network: all supported modes, rewards, shop, editor and local progress. In the ordinary browser an explicit control downloads the same set for offline use, with background top-up where the browser allows it; an honest readiness status replaces the legacy `Оффлайн` toggle. Installation alone does not establish readiness.

WebKit's [storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/) gives Safari 17 and later, including a standalone Home Screen web app, an origin quota of up to 60% of disk space and supports `navigator.storage.estimate()` and `persist()`. Older releases used smaller fixed limits, so keep about 1 GB per origin as a conservative bound; Android browsers are limited mainly by free device storage. The game's assets total about 135 MiB. Verify quota and eviction on the target devices.

The legacy `settingOffline` preference survives backup and restore. Ordinary navigation is independent of it. Derive readiness from the active build's required cached files. Neither an imported `settingOffline=true` nor [an active service worker](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/ready) establishes that those files are available.

### Shipped offline set

The [build step](../offline-build.mjs) runs after the classic scripts and assets are copied. The generated worker includes hashes for every other release file. Its revision covers both the file list and the worker source. The [stage 7 measurement](../plans/VUE_MIGRATION_PLAN.md#stage-7-verification) uses decimal MB. Gzip figures sum individually compressed files and do not predict host transfer or device quota.

| Release files | Count | File bytes | Gzip bytes |
| --- | ---: | ---: | ---: |
| `pictures/` including all covers and atlases | 118 | 96,501,479 | 93,898,267 |
| `music/` including the WAV and seven MP3s | 8 | 40,540,795 | 39,500,230 |
| Full set including entry, scripts, styles, Vite assets, icons, manifest and notices | 160 | 141,470,070 | 135,770,321 |

### Preparation, recovery and updates

- [Settings](../src/ui/InstallGame.vue) shows availability, file progress, readiness, errors and retry. In standalone mode preparation begins automatically. Browser players use **Скачать для игры без сети**. The worker keeps the install event alive while downloading, subject to browser limits. A reconnect can restart an incomplete request while the page remains open.
- The [worker](../src/sw.js) checks HTTP status and SHA-256 before storing each file, then checks all required URLs. Reopening settings or returning to the app rechecks the active cache. If preparation fails, reconnect, free space if needed and choose **Повторить загрузку**. The manager requests persistent storage and estimates available space where supported. Keep a backup of saves before managing browser storage.
- The worker serves cached app documents, versioned classic scripts, bundles and media, including single audio byte ranges. During an update it reuses files from the previous cache when their hashes match the new build and downloads the rest. Missing assets must match the expected revision before being used online. Cache cleanup is restricted to the current MEGARE scope.
- The sidebar bell opens the **Уведомления** dialog over the main menu on the website and in the installed app, including fullscreen. Close it with **Закрыть** on desktop, the × button on a touch screen, or Escape. The installed app checks the generated, network-only `update.json` for a new build. Opening notifications marks the revision read. **Скачать** starts the asset download. The worker requires approval for that build before caching its files. A one-time upgrade from the older automatic worker installs through the old update flow. Ordinary browser settings keep the separate offline preparation control.
- An update temporarily needs space for two builds. A failed installation discards the candidate and lets the player retry in notifications. A successful one waits while the current version runs. **Перезапустить игру** flushes saves and requires other game tabs to close before activation and reload. Closing all controlled tabs also permits normal browser activation after the download.
- For rollback, publish a corrective worker with known-good assets. Preserve the save origin. Test interrupted installation, eviction, two clients, quota pressure, offline relaunch and rollback on the target devices.
