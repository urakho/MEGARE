import { createSession } from './session.js';
import { resultDeltas } from './results.js';
import { MAX_MAPS, MAX_NAME } from './backup.js';
import { createApp, h, onMounted, onUnmounted } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import NewsDialog from './ui/NewsDialog.vue';

import { openSaves, recoveryCopy } from './saves.js';
import { loadScripts, whenReady, withOwnership } from './startup.js';
import * as mapRules from './map-validation.js';
import { bindBackup } from './backup-ui.js';

const router = createRouter({
    history: createMemoryHistory(),
    routes: [
        { path: '/', component: { render: () => null } },
        { path: '/news', component: NewsDialog }
    ]
});

const app = createApp({
    setup() {
        const badge = document.getElementById('newsBadge');
        const openNews = () => router.replace('/news');
        // The beta maintenance screen replaces the menu and its badge.
        onMounted(() => badge?.addEventListener('click', openNews));
        onUnmounted(() => badge?.removeEventListener('click', openNews));
        return () => h(RouterView);
    }
});

function mount() {
    app.use(router);
    app.mount('#newsApp');
}

const byId = id => document.getElementById(id);
let hidden = false, started = false;
let release;
const lifetime = new Promise(resolve => { release = resolve; });

window.addEventListener('pagehide', () => {
    hidden = true;
    byId('gameRoot').inert = true;
    try {
        window.finishMapGesture?.();
        window.stopGame?.();
        if (started) app.unmount();
    } finally {
        window.gameSession?.stop();
        try { window.gameStorage?.close(); } finally { release(); }
    }
});
window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
});

function block(error, retry, manual) {
    document.querySelector('dialog[open]')?.close();
    byId('gameRoot').inert = true;
    const screen = byId('gameLoading');
    screen.hidden = false;
    screen.classList.add('game-loading-error');
    byId('gameLoadingStatus').textContent = error.name === 'QuotaExceededError'
        ? 'Недостаточно места. Освободите место без удаления данных игры и повторите попытку.'
        : error.name === 'SecurityError' ? 'Браузер запретил доступ к сохранениям.'
        : error.name === 'Error' ? error.message : 'Не удалось прочитать или записать сохранения.';
    const button = byId('gameLoadingRetry');
    button.textContent = 'Повторить';
    button.hidden = false;
    button.onclick = () => {
        if (!retry) return location.reload();
        if (retry()) {
            if (!started) return location.reload();
            screen.hidden = true;
            screen.classList.remove('game-loading-error');
            button.hidden = true;
            button.onclick = () => location.reload();
            byId('gameRoot').inert = false;
        }
    };
    button.focus();
    if (manual) {
        const recover = byId('recoverSave');
        recover.hidden = false;
        recover.onclick = () => {
            if (confirm('Заменить данные копией до последнего импорта? Более поздний прогресс будет потерян.')) manual();
        };
    }
}

async function start(manual = false) {
    if (hidden) return;
    try {
        window.gameStorage = openSaves(localStorage, { manual, onError: (error, retry) => block(error, window.gameSession?.retry || retry) });
    } catch (error) {
        let fallback;
        try { if (recoveryCopy(localStorage)) fallback = () => start(true); } catch { /* No usable copy. */ }
        block(error, null, fallback);
        return;
    }
    byId('recoverSave').hidden = true;
    byId('gameLoadingRetry').hidden = true;
    byId('gameLoading').classList.remove('game-loading-error');
    byId('gameLoadingStatus').textContent = 'Загрузка игры…';
    window.gameSession = createSession(window.gameStorage, block);
    window.resultDeltas = resultDeltas;
    window.mapLimits = { MAX_MAPS, MAX_NAME };
    window.mapRules = mapRules;
    window.removeNeutralMapData = mapRules.removeNeutralMapData;
    let failed;
    const report = event => { if (event.error) failed = event.error; };
    window.addEventListener('error', report);
    try {
        await loadScripts(document, __CLASSIC_SCRIPTS__);
        if (hidden) return;
        if (failed) throw failed;
        if (window.gameStorage.failed) {
            block(new Error('Не удалось сохранить начальные данные. Освободите место и повторите попытку.'));
            return;
        }
        const info = byId('gameInfoModal');
        byId('gameInfoBtn')?.addEventListener('click', () => { info.style.display = 'flex'; });
        byId('gameInfoCloseBtn')?.addEventListener('click', () => { info.style.display = 'none'; });
        info.addEventListener('click', event => { if (event.target === info) info.style.display = 'none'; });
        bindBackup(window.gameStorage, window.saveCatalog());
        mount();
        document.dispatchEvent(new Event('megare-ready'));
        if (failed) throw failed;
        if (!window.gameStorage.failed && !window.GameLoading?.preparing) {
            started = true;
            byId('gameRoot').inert = false;
        }
    } catch (error) {
        console.error(error);
        block(new Error('Не удалось загрузить игру. Перезагрузите страницу.'));
    } finally {
        window.removeEventListener('error', report);
    }
}

whenReady(document, async () => {
    try {
        await withOwnership(window.isSecureContext, navigator.locks, async () => {
            await start();
            await lifetime;
        });
    } catch (error) { block(error); }
});
