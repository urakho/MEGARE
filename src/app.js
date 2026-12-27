import { createSession } from './session.js';
import { resultDeltas } from './results.js';
import { MAX_MAPS, MAX_NAME } from './backup.js';
import { createApp, nextTick, shallowReactive } from 'vue';
import { createRouter, createWebHashHistory } from 'vue-router';
import Shell from './ui/Shell.vue';

import { openSaves, recoveryCopy } from './saves.js';
import { loadScripts, whenReady, withOwnership } from './startup.js';
import * as mapRules from './map-validation.js';
import * as keyboard from './key-bindings.js';
import { backupActions, downloadFile } from './backup-ui.js';

const router = createRouter({
    history: createWebHashHistory(),
    routes: [
        { path: '/collection/:vehicle?', name: 'collection', component: Shell },
        ...['/', '/settings', '/about', '/privacy', '/modes', '/shop',
            '/profiles', '/trophies', '/achievements', '/editor', '/notifications'].map(path => ({ path, component: Shell })),
        { path: '/:unknown(.*)*', redirect: '/' }
    ]
});
const loading = shallowReactive({ hidden: false, status: 'Загрузка игры…', retry: null, recover: null });
const view = shallowReactive({ loading, resources: {}, paused: false, training: false, result: null });
const app = createApp(Shell, { view });
app.use(router);
app.mount('#gameApp');

const byId = id => document.getElementById(id);
let gameSession;
let hidden = false, started = false;
let release;
const lifetime = new Promise(resolve => { release = resolve; });

window.addEventListener('pagehide', () => {
    hidden = true;
    byId('gameRoot').inert = true;
    try {
        window.finishMapGesture?.();
        window.stopGame?.();
        app.unmount();
    } finally {
        gameSession?.stop();
        try { window.gameStorage?.close(); } finally { release(); }
    }
});
window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
});

let previousFocus;
function block(error, retry, manual) {
    if (hidden) return;
    window.releaseInputs?.();
    if (!loading.retry) previousFocus = document.activeElement;
    document.querySelector('dialog[open]')?.close();
    byId('gameRoot').inert = true;
    loading.hidden = false;
    loading.status = error.name === 'QuotaExceededError'
        ? 'Недостаточно места. Освободите место без удаления данных игры и повторите попытку.'
        : error.name === 'SecurityError' ? 'Браузер запретил доступ к сохранениям.'
        : error.name === 'Error' ? error.message : 'Не удалось прочитать или записать сохранения.';
    loading.label = retry ? 'Повторить' : 'Перезагрузить игру';
    loading.retry = () => {
        if (!retry) return location.reload();
        if (!retry()) return;
        if (!started) return location.reload();
        loading.retry = null;
        loading.hidden = true;
        byId('gameRoot').inert = false;
        nextTick(() => {
            if (previousFocus?.isConnected) previousFocus.focus();
            if (document.activeElement === document.body) {
                const fallback = view.playing ? 'gameCanvas' : view.screen === '/editor' ? 'meSettingsBtn' : 'startBtn';
                byId(fallback).focus();
            }
            previousFocus = null;
        });
    };
    loading.recover = manual && (() => {
        if (confirm('Заменить данные копией до последнего импорта? Более поздний прогресс будет потерян.')) manual();
    });
}

function offerRawSave(recovery) {
    loading.downloadRaw = () => {
        if (hidden) return;
        try {
            downloadFile(new Blob([recovery.raw()], { type: 'application/json' }), 'megare-raw-');
        } catch { loading.status = 'Не удалось скачать данные. Проверьте доступ к хранилищу.'; }
    };
    loading.resetRaw = async input => {
        const file = input.files[0];
        input.value = '';
        if (!file || hidden) return;
        try {
            const raw = recovery.raw();
            if (file.size !== new Blob([raw]).size || await file.text() !== raw) {
                loading.status = 'Файл не совпадает с сохранением. Скачайте исходные данные и выберите этот файл.';
                return;
            }
            if (hidden || !confirm('Удалить все профили, прогресс, карты, настройки и локальные копии MEGARE? Вернуть их через импорт исходных данных нельзя.')) return;
            recovery.reset(raw);
            location.reload();
        } catch { loading.status = 'Не удалось завершить сброс. Сохраните скачанный файл и перезагрузите игру.'; }
    };
}

function openWriter(manual = false, onUnreadable) {
    return openSaves(localStorage, {
        manual, onUnreadable,
        reload: refreshProfile,
        onError: (error, retry) => block(error, retry && (gameSession?.retry || retry))
    });
}

function connectBackup(writer) {
    view.backup?.clear();
    const state = shallowReactive({});
    view.backup = Object.assign(state, backupActions(writer, window.saveCatalog(), state));
}

function refreshProfile() {
    const next = openWriter();
    gameSession.replaceWriter(next);
    window.gameStorage = next;
    byId('backupDialog').close();
    window.refreshProfileState();
    connectBackup(next);
    document.dispatchEvent(new Event('profile-changed'));
    const transient = history.state?.transient;
    if (transient) history.replaceState({ ...history.state, transient: false }, '', location.href);
    if (history.state?.back === '/') router.go(transient ? -2 : -1);
    else router.replace('/');
}

async function start(manual = false) {
    if (hidden) return;
    try {
        window.gameStorage = openWriter(manual, offerRawSave);
    } catch (error) {
        let fallback;
        try { if (recoveryCopy(localStorage)) fallback = () => start(true); } catch { /* No usable copy. */ }
        block(error, null, fallback);
        return;
    }
    loading.recover = loading.retry = null;
    loading.status = 'Загрузка игры…';
    gameSession = createSession(window.gameStorage, block);
    window.mapRules = mapRules;
    window.keyboard = keyboard;
    window.removeNeutralMapData = mapRules.removeNeutralMapData;
    let failed;
    const report = event => { if (event.error) failed = event.error; };
    window.addEventListener('error', report);
    try {
        await loadScripts(document, __CLASSIC_SCRIPTS__, {
            gameView: view, loading, gameSession, resultDeltas, mapLimits: { MAX_MAPS, MAX_NAME }
        });
        if (hidden) return;
        if (failed) throw failed;
        if (window.gameStorage.failed) {
            block(new Error('Не удалось сохранить начальные данные. Освободите место и повторите попытку.'));
            return;
        }
        await router.isReady();
        const direct = router.currentRoute.value.fullPath;
        if (history.state?.transient) history.replaceState({ ...history.state, transient: false }, '', location.href);
        if (direct !== '/' && !history.state?.back) {
            await router.replace('/');
            if (direct.startsWith('/collection/')) await router.push('/collection');
            await router.push(direct);
        }
        connectBackup(window.gameStorage);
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
