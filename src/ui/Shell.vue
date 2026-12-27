<script setup>
import CurrencyTotal from './CurrencyTotal.vue';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import NewsDialog from './NewsDialog.vue';
import InstallGame from './InstallGame.vue';
import { canUpdate } from '../offline.js';
import MapEditor from './MapEditor.vue';
import Combat from './Combat.vue';
import StickEditor from './StickEditor.vue';
import { readStickLayout } from './stick-layout.js';
import Rewards from './Rewards.vue';
import Profiles from './Profiles.vue';
import Shop from './Shop.vue';
import Collection from './Collection.vue';
import Achievements from './Achievements.vue';
import Trophies from './Trophies.vue';
import { bindDialogKeys } from './dialogs.js';
import { settingsDraft } from './settings.js';
import { assignBinding, isBindingKey, mouseBinding, readKeyBindings } from '../key-bindings.js';
import { enterFullscreen } from './landscape.js';

const { view } = defineProps({ view: Object });
const loading = view.loading;
const notifications = ref([]);
let nextNotification = 0;
view.notify = (text, color) => {
    const id = ++nextNotification;
    const timer = setTimeout(() => {
        notifications.value = notifications.value.filter(item => item.id !== id);
    }, 3000);
    notifications.value.push({ id, text, color, timer });
};
function clearNotifications() {
    for (const item of notifications.value) clearTimeout(item.timer);
    notifications.value = [];
}

watch(() => loading.retry, retry => {
    if (retry) nextTick(() => byId('gameLoadingRetry')?.focus());
});
watch(() => loading.hidden, hidden => {
    if (hidden && !entered.value) nextTick(() => byId('enterGame')?.focus());
});
const route = useRoute();
const router = useRouter();
const dialog = ref('');
const trial = ref(false);
const entered = ref(false);
const musicMuted = ref(false);
const gameVersion = '3.82';

function toggleMusic() {
    musicMuted.value = !musicMuted.value;
    window.musicMuted = musicMuted.value;
    window.applyMusicVolume(window.musicVolume);
}

function enterGame(event) {
    entered.value = true;
    nextTick(() => {
        const target = top() || (event.detail === 0 ? byId('startBtn') : null);
        target?.focus();
    });
}

let fullscreenPending = false;
async function handleFullscreenGesture(event) {
    if (!event.isTrusted || !entered.value || !loading.hidden || !window.autoFullscreen || fullscreenPending) return;
    if (event.type === 'pointerup' && (event.pointerType === 'mouse' || !view.playing || view.paused)) return;
    fullscreenPending = true;
    try { await enterFullscreen(window, window.autoFullscreen); }
    finally { fullscreenPending = false; }
}

function tryVehicle(mode) {
    if (window.launchTrial(mode)) trial.value = false;
}
const draft = ref({ volume: 0.5 });
const stickEditorOpen = ref(false);
const settingsSections = ['Видео', 'Управление', 'Звук', 'Сохранения', 'Установка'];
const settingsSection = ref('Видео');
const bindingAction = ref(null);
const bindingHint = ref('');
const bindingLabels = {
    KeyW: 'Вперёд', KeyS: 'Назад', KeyA: 'Влево', KeyD: 'Вправо',
    Space: 'Огонь', KeyE: 'Способность'
};
const turretLabels = { ArrowLeft: 'Влево', ArrowRight: 'Вправо', TurretClockwise: 'Вращение вправо' };
const keyLabels = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Пробел',
    MouseLeft: 'ЛКМ', MouseRight: 'ПКМ', MouseMiddle: 'СКМ', MouseWheel: 'Колесо' };

function keyLabel(code) {
    if (!code) return 'Добавить';
    return keyLabels[code] || code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ')
        .replace(/^Control/, 'Ctrl').replace(/(Left|Right)$/, ' $1');
}

function beginBinding(event, action, slot) {
    if (bindingAction.value === `${action}:${slot}` && event.detail) {
        captureBinding(event, action, slot, 'MouseLeft');
        return;
    }
    event.currentTarget.focus();
    bindingAction.value = `${action}:${slot}`;
    bindingHint.value = 'Нажми клавишу, кнопку мыши или прокрути колесо. Esc отменяет выбор';
}

function captureBinding(event, action, slot, code = event.code) {
    if (bindingAction.value !== `${action}:${slot}`) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (!isBindingKey(code)) {
        bindingHint.value = 'Браузер не распознал клавишу. Попробуй другую';
        return;
    }
    assignBinding(draft.value.bindings, action, slot, code);
    bindingAction.value = null;
}

function captureBindingWheel(event) {
    if (!bindingAction.value || !event.deltaY || event.ctrlKey) return;
    const [action, slot] = bindingAction.value.split(':');
    captureBinding(event, action, Number(slot), 'MouseWheel');
}

function bindingKeydown(event, action, slot) {
    if (!bindingAction.value && slot === 2 && event.code === 'Delete' && draft.value.bindings.secondary[action]) {
        event.preventDefault();
        delete draft.value.bindings.secondary[action];
        return;
    }
    captureBinding(event, action, slot);
}
const screens = {
    '/about': 'gameInfoModal', '/settings': 'settingsModal', '/privacy': 'privacyModal', '/modes': 'modeModal',
    '/shop': 'shopModal', '/collection': 'characterModal', '/profiles': 'profilesModal',
    '/trophies': 'trophyRoadModal', '/achievements': 'achievementsModal', '/notifications': 'notificationsScreen'
};
const buttons = {
    '/modes': 'startBtn', '/settings': 'settingsBtn', '/about': 'gameInfoBtn',
    '/shop': 'shopBtn', '/collection': 'characterBtn', '/profiles': 'profilesBtn',
    '/trophies': 'trophyRoadBtn', '/achievements': 'achievementsBtn', '/editor': 'mapEditorBtn',
    '/notifications': 'notificationsBtn'
};
const covers = ref({});
const lava = ['lava', ...Array.from({ length: 10 }, (_, i) => 'lava-' + String(i + 1).padStart(2, '0'))];

function selectCovers() {
    for (const mode of ['single', 'team', 'duel', 'onevsall', 'bossfight']) {
        const options = mode === 'bossfight' ? lava : window.GameTerrain.randomBiomes;
        const paths = options.map(name => `pictures/webp/mode-covers/${mode}/${name}.webp?v=2`);
        const choices = paths.filter(path => path !== covers.value[mode]);
        covers.value[mode] = choices[Math.floor(Math.random() * choices.length)];
    }
}

function launch(mode) {
    window.startGame(mode);
}
const byId = id => document.getElementById(id);
let ready = false;
let unbind;
let leavingEditor = false;

const layers = computed(() => [
    stickEditorOpen.value && 'stickEditor',
    dialog.value && dialog.value + 'Modal',
    trial.value && 'tryModeModal',
    view.editingProfile && 'profileEditModal',
    view.deleteTarget && 'profileDeleteModal',
    view.road && 'rankModal',
    view.choice && 'choiceModal',
    view.reveal && 'tankRoadReveal',
    view.cosmetic && 'cosmeticItemModal',
    view.purchase && 'buyConfirmModal',
    view.container && 'containerFlowModal',
    view.mapSettings && 'meSettingsModal',
    view.mapList && 'meMapsModal',
    view.botSettings && 'meBotModal',
    view.confirmMap && 'meConfirmOverlay',
    view.reward && !view.inlineReward && 'rewardModal',
    view.negativeBalance && 'negResOverlay'
].filter(Boolean));
const openers = new Map();
function focusDialog(modal, preferred) {
    if (!modal) return;
    const first = modal.querySelector(preferred);
    const target = first?.getClientRects().length && !first.disabled ? first :
        [...modal.querySelectorAll('button:enabled')].find(button => button.getClientRects().length);
    target?.focus();
}
watch(layers, (stack, previous) => {
    view.dialogOpen = stack.length > 0;
    const id = stack.at(-1);
    const last = previous.at(-1);
    if (last === id) return;
    const restore = openers.get(last);
    if (!stack.includes(last)) openers.delete(last);
    if (id && !previous.includes(id)) {
        openers.set(id, document.activeElement);
        protectBack();
        nextTick(() => {
            const modal = byId(id);
            focusDialog(modal, '#profileEditName, #buyCancelBtn, #profileDeleteCancelBtn, #containerFlowPreview, #meMapName, #meBotTank, #meConfirmNo, #meMapsClose');
        });
    } else {
        nextTick(() => restore?.focus());
        if (!id && !leavingEditor && !view.playing && !window.GameLoading.preparing) releaseBack();
    }
});

function top() {
    if (loading.retry) return byId('gameLoading');
    if (view.negativeBalance) return byId('negResOverlay');
    if (view.paused) return byId('pauseMenu');
    if (view.result) return byId('resultOverlay');
    return document.querySelector('dialog[open]') || byId(layers.value.at(-1)) ||
        byId(route.params.vehicle ? 'tankDetailModal' : screens[route.path]);
}

watch(() => view.paused || view.result, visible => {
    nextTick(() => {
        if (view.result) byId('resultToMenu')?.focus();
        else if (visible) byId('pauseResumeBtn')?.focus();
        else if (view.playing) byId('gameCanvas').focus();
    });
});

watch(() => view.playing, (playing, wasPlaying) => {
    if (wasPlaying && !playing && history.state?.transient && !layers.value.length && !window.GameLoading.preparing) {
        releaseBack();
        nextTick(() => byId('startBtn').focus());
    }
});

function showScreen(path, previous) {
    if (!ready) return;
    leavingEditor = false;
    view.screen = path === '/' ? '' : path;
    if (previous?.startsWith('/collection/')) window.hideTankDetail();
    if (previous === '/shop') window.leaveShop();
    if (previous === '/collection') window.closeCharacterModal();
    if (path === '/modes') selectCovers();
    if (path === '/shop') window.prepareShop();
    if (route.name === 'collection') {
        if (route.params.vehicle) {
            const type = route.params.vehicle;
            if (!window.isCustomMapTankType(type)) return router.replace('/collection');
            window.closeCharacterModal();
            window.showTankDetail(type);
        } else nextTick(() => {
            if (route.path === '/collection') window.prepareCollection();
        });
    }
    if (path === '/profiles') window.renderProfilesList();
    if (path === '/achievements') window.renderAchievementsModal();
    if (path === '/trophies') window.generateTrophyRoad();
    if (path === '/editor') {
        window.openMapEditor();
    }
    if (path === '/settings' && !draft.value.save) {
        settingsSection.value = 'Видео';
        draft.value = settingsDraft(window, window.applyMusicVolume, window.applySettings);
    }
    if (path !== '/settings' && draft.value.cancel) {
        bindingAction.value = null;
        draft.value.cancel();
        draft.value = { volume: 0.5 };
    }
    nextTick(() => {
        if (path === '/' && !view.playing) byId(previous === '/editor' && view.mobile ? 'mapEditorMobileBtn' : buttons[previous])?.focus();
        else if (path === '/editor' && !view.mobile) byId('meSettingsBtn').focus();
        else focusDialog(top(), '[data-dialog-close]');
    });
}
watch(() => route.path, showScreen, { flush: 'post' });

async function battleStarted() {
    // The trial dialog or mobile map list may have left a same-URL history entry.
    if (route.path !== '/') await router.replace({ path: '/', state: { transient: false } });
    if (view.playing) {
        protectBack();
        byId('gameCanvas').focus();
    }
}

function protectBack() {
    if (!history.state?.transient) history.pushState({ ...history.state, transient: true }, '', location.href);
}

let releasing = false;
let afterRelease;
function editMap() {
    if (!history.state?.transient) return router.push('/editor');
    afterRelease = () => router.push('/editor');
    releaseBack();
}
function releaseBack() {
    if (!history.state?.transient || releasing) return;
    releasing = true;
    history.back();
}

function open(name) {
    if (!ready || view.playing || window.gameStorage.failed || top()) return;
    dialog.value = name;
}

const savesOpen = computed(() => route.path === '/settings' && settingsSection.value === 'Сохранения');
watch([savesOpen, () => view.backup], ([open, backup], [, previousBackup]) => {
    if (open) backup?.open();
    else (previousBackup || backup)?.clear();
});

function selectBackup() {
    view.backup.clear();
    const file = byId('backupFile');
    file.value = '';
    file.click();
}

watch(() => view.backup?.status, status => {
    if (status && savesOpen.value) {
        nextTick(() => byId('backupStatus')?.parentElement.scrollIntoView({ block: 'nearest' }));
    }
});

function resetBalance() {
    window.resetNegativeBalance();
    if (view.negativeBalance) return;
    if (!history.state?.transient) return router.replace('/');
    afterRelease = () => router.replace('/');
    releaseBack();
}

function dismiss() {
    if (view.negativeBalance) return true;
    const backup = document.querySelector('dialog[open]');
    if (backup?.id === 'updateProgress' && backup.dataset.restarting === 'true') return true;
    if (backup) backup.close();
    else switch (layers.value.at(-1)) {
        case 'stickEditor': stickEditorOpen.value = false; break;
        case 'rankModal': view.road = null; break;
        case 'tankRoadReveal': view.reveal.next(); break;
        case 'tryModeModal': trial.value = false; break;
        case 'profileEditModal': view.editingProfile = false; break;
        case 'profileDeleteModal': view.deleteTarget = null; break;
        case 'buyConfirmModal': view.purchase = null; break;
        case 'choiceModal':
            if (view.choice.selected >= 0) window.cancelChoiceSelection();
            else view.choice = false;
            break;
        case 'cosmeticItemModal': window.CosmeticShop.closeItem(); break;
        case 'meMapsModal':
        case 'meSettingsModal':
        case 'meBotModal':
        case 'meConfirmOverlay': window.editorBack(); break;
        case 'containerFlowModal': window.cancelContainer(); break;
        case 'rewardModal': view.claimReward?.(); break;
        case 'newsModal':
        case 'versionModal': dialog.value = ''; break;
        default: return false;
    }
    return true;
}

function back() {
    if (bindingAction.value) {
        bindingAction.value = null;
        return;
    }
    if (loading.retry || window.GameLoading?.preparing || dismiss()) return;
    if (view.paused) return window.closePauseMenu();
    if (view.result) return window.sessionBack();
    if (route.params.vehicle && history.state?.back !== '/collection') return router.replace('/collection');
    if (history.state?.back) router.back();
    else router.replace('/');
}

function onPop(event) {
    if (releasing) {
        releasing = false;
        if (afterRelease) {
            const navigate = afterRelease;
            afterRelease = null;
            event.stopImmediatePropagation();
            navigate();
            return;
        }
        if (location.hash === router.resolve(route.fullPath).href) {
            event.stopImmediatePropagation();
            return;
        }
    }
    if (!ready || leavingEditor) return;
    const result = window.sessionBack(dismiss);
    if (result === 'root') return;
    if (leavingEditor && route.path === '/editor') return;
    event.stopImmediatePropagation();
    if (location.hash !== router.resolve(route.fullPath).href) {
        history.pushState(router.options.history.state, '', router.resolve(route.fullPath).href);
    }
    if (result === 'deferred' || view.playing || layers.value.length) protectBack();
}

function save() {
    bindingAction.value = null;
    const exitFullscreen = window.autoFullscreen && !draft.value.fullscreen;
    draft.value.save();
    if (exitFullscreen && document.fullscreenElement === document.documentElement) {
        document.exitFullscreen?.().catch(() => {});
    }
    draft.value = { volume: 0.5 };
    back();
}

function activate() {
    view.stickLayout = readStickLayout(window.gameStorage.getItem('settingStickLayout'));
    ready = true;
    if (route.path !== '/') showScreen(route.path);
    unbind = bindDialogKeys(document, top, back, () => open('version'),
        target => !!bindingAction.value && target?.classList?.contains('binding-key'));
}

function resetDraft() {
    view.stickLayout = readStickLayout(window.gameStorage.getItem('settingStickLayout'));
    clearNotifications();
    draft.value = { volume: window.musicVolume };
}

function requestVehicle(event) {
    router.push('/collection/' + event.detail);
}

function selectedVehicle() {
    if (history.state?.back === '/collection') router.go(-2);
    else router.replace('/');
}

function editorClosed() {
    if (route.path !== '/editor') return;
    leavingEditor = true;
    if (location.hash === '#/editor') {
        if (history.state?.back === '/') router.go(history.state.transient ? -2 : -1);
        else router.replace('/');
    }
}

onMounted(() => {
    document.addEventListener('megare-ready', activate, { once: true });
    window.addEventListener('popstate', onPop, true);
    window.addEventListener('click', handleFullscreenGesture);
    window.addEventListener('pointerup', handleFullscreenGesture);
    document.addEventListener('battle-started', battleStarted);
    document.addEventListener('profile-changed', resetDraft);
    document.addEventListener('editor-closed', editorClosed);
    document.addEventListener('vehicle-request', requestVehicle);
    document.addEventListener('vehicle-selected', selectedVehicle);
});
onUnmounted(() => {
    clearNotifications();
    unbind?.();
    document.removeEventListener('megare-ready', activate);
    window.removeEventListener('popstate', onPop, true);
    window.removeEventListener('click', handleFullscreenGesture);
    window.removeEventListener('pointerup', handleFullscreenGesture);
    document.removeEventListener('battle-started', battleStarted);
    document.removeEventListener('profile-changed', resetDraft);
    document.removeEventListener('editor-closed', editorClosed);
    document.removeEventListener('vehicle-request', requestVehicle);
    document.removeEventListener('vehicle-selected', selectedVehicle);
});
</script>

<template>
<Teleport to="#loadingHost">
    <div id="gameLoading" class="game-loading" :hidden="loading.hidden" :class="{ 'game-loading-error': loading.retry }">
        <div class="modal-box game-loading-panel">
            <strong class="megare-title game-loading-brand">MEGARE</strong>
            <p id="gameLoadingStatus" role="status">{{ loading.status }}</p>
            <div class="game-loading-track" aria-hidden="true"></div>
            <template v-if="loading.downloadRaw">
                <p>Скачайте исходные данные для поддержки. Этот файл нельзя импортировать в игру. Чтобы начать заново, выберите скачанный файл и подтвердите сброс.</p>
                <button id="downloadRaw" class="btn btn-primary" @click="loading.downloadRaw()">Скачать исходные данные</button>
                <input id="rawSaveFile" type="file" hidden @change="loading.resetRaw($event.target)">
                <button id="resetRaw" class="btn btn-secondary" @click="byId('rawSaveFile').click()">Выбрать файл для сброса</button>
            </template>
            <button id="recoverSave" class="btn btn-secondary" :hidden="!loading.recover" @click="loading.recover()">Восстановить копию</button>
            <button id="gameLoadingRetry" class="btn btn-secondary" :hidden="!loading.retry" @click="loading.retry()">{{ loading.label }}</button>
        </div>
    </div>
    <Transition name="entry">
    <button v-if="loading.hidden && !entered" id="enterGame" type="button" class="entry-overlay" @click="enterGame">
        <span class="entry-prompt">
            <span class="entry-label">Нажмите на экран</span>
            <span class="entry-icon-art" :class="{ 'entry-icon-art--touch': view.mobile }" aria-hidden="true"></span>
            <span class="entry-rotate">Для игры поверните телефон горизонтально</span>
        </span>
    </button>
    </Transition>
</Teleport>
<TransitionGroup leave-active-class="notification-exit">
    <div v-for="notice in notifications" :key="notice.id" class="game-notification" role="status" :style="{ color: notice.color }">{{ notice.text }}</div>
</TransitionGroup>
<canvas id="gameCanvas" tabindex="-1"></canvas>

<!-- Animated particle background for all modals -->


<!-- Game info modal -->
<div v-show="route.path === '/about'" id="gameInfoModal" @click.self="back" class="modal-overlay compact-dialog" style="display:flex;z-index:199;">
    <div class="modal-box">
        <button type="button" class="modal-close-btn" aria-label="Закрыть" @click="back"><span class="close-mark" aria-hidden="true"></span></button>
        <h2 class="modal-title"><span class="menu-art menu-art--game" aria-hidden="true"></span> Об игре MEGARE</h2>
        <div class="game-info-content dialog-scroll">
            <p><strong>MEGARE</strong> — игра о боях танков и мехов против ботов. Выбирай технику, изучай её оружие и способности, используй укрытия и побеждай на разных картах.</p>

            <p><strong>Техника и бой</strong><br>
            У машин разные характеристики и вооружение: от пушек и ракет до огнемётов, лучей и мин. Способности помогают защищаться, менять позицию или призывать союзников. Мехи расходуют восстанавливающуюся энергию при атаке. Ящики можно толкать, деревянные стены разрушать, а бочки взрывать.</p>

            <p><strong>Режимы</strong></p>
            <ul style="margin:6px 0;padding-left:20px;">
                <li><strong>Соло</strong> — бой против трёх ботов.</li>
                <li><strong>Команда</strong> — четыре команды по два участника; на твоей стороне бот-союзник.</li>
                <li><strong>Дуэль</strong> — бой один на один с сужающейся безопасной зоной.</li>
                <li><strong>Один против всех</strong> — сражение против семи ботов в одной команде.</li>
                <li><strong>Босс-файт</strong> — битва с боссом на лавовой арене.</li>
                <li><strong>Испытание и тренировка</strong> — возможность попробовать технику, даже если она ещё не открыта.</li>
                <li><strong>Свои карты</strong> — сражения на созданных или импортированных картах.</li>
            </ul>

            <p>В испытании, тренировке и на своих картах обычные награды за бой не выдаются, а трофеи за поражение не снимаются.</p>

            <p><strong>Прогресс</strong></p>
            <ul style="margin:6px 0;padding-left:20px;">
                <li><strong>Жетоны</strong> — награда за победы; нужны для открытия контейнеров.</li>
                <li><strong>Монеты</strong> — используются в магазине предметов для профиля.</li>
                <li><strong>Кристаллы</strong> — позволяют покупать закрытую технику.</li>
                <li><strong>Детали</strong> — нужны для улучшения техники.</li>
                <li><strong>Трофеи</strong> — открывают награды на трофейной дороге и дороге техники.</li>
            </ul>

            <p><strong>Управление</strong><br>
            По умолчанию WASD отвечают за движение, пробел стреляет, E включает способность, а Escape открывает паузу. Башня поворачивается стрелками в режиме «Двумя кнопками» и колесом мыши в режиме «Одной кнопкой». В разделе «Управление» можно изменить привязки или включить экранные джойстики.</p>

            <p><strong>Карты и сохранения</strong><br>
            Сражайся на картах с разными биомами или создай свою в редакторе. Карты можно сохранять и обменивать в формате .meg. Прогресс, профили, настройки и карты сохраняются в браузере; при очистке данных браузера они могут быть удалены. Онлайн-синхронизации нет.</p>
            <p>© <a href="https://epicvales.online" target="_blank" rel="noopener">EpicVales Studio</a> · <RouterLink to="/privacy">Политика конфиденциальности</RouterLink></p>
        </div>
        <button id="gameInfoCloseBtn" @click="back" class="btn btn-secondary dialog-close-button" data-dialog-close>Закрыть</button>
    </div>
</div>

<!-- Main menu overlay -->
<div id="mainMenu" v-show="!view.playing" class="modal-overlay" style="display:flex;">
    <div class="modal-box">
        <div class="menu-sound">
            <div id="activeProfileName" title="Сменить профиль" role="button" tabindex="0" data-keep-emoji
                 @click="router.push('/profiles')" @keydown.enter="router.push('/profiles')">
                <span v-html="view.profile?.avatarArt"></span><span>{{ view.profile?.name }}</span>
            </div>
            <button type="button" class="menu-sound-button" :class="{ 'is-muted': musicMuted }"
                    :aria-label="musicMuted ? 'Включить музыку' : 'Выключить музыку'"
                    :aria-pressed="musicMuted" @click="toggleMusic">
                <svg viewBox="0 0 40 40" aria-hidden="true">
                    <path class="sound-speaker" d="M5.5 15h6l8-6v22l-8-6h-6z" />
                    <path class="sound-speaker-shine" d="M8 17h4l4-3" />
                    <g class="sound-wave">
                        <path class="sound-wave-outline" d="M24 14c3.5 3.3 3.5 8.7 0 12 M28 10c5.6 5.5 5.6 14.5 0 20" />
                        <path class="sound-wave-color" d="M24 14c3.5 3.3 3.5 8.7 0 12 M28 10c5.6 5.5 5.6 14.5 0 20" />
                    </g>
                    <g class="sound-cross">
                        <path class="sound-cross-outline" d="M24 15l9 10 M33 15l-9 10" />
                        <path class="sound-cross-color" d="M24 15l9 10 M33 15l-9 10" />
                    </g>
                </svg>
            </button>
            <span class="menu-version">v{{ gameVersion }}</span>
        </div>

        <!-- Top header: MEGARE title + currencies, spanning full width -->
        <div class="menu-header">
            <h1 class="megare-title" aria-label="MEGARE"><span aria-hidden="true">M</span><span aria-hidden="true">E</span><span aria-hidden="true">G</span><span aria-hidden="true">A</span><span aria-hidden="true">R</span><span aria-hidden="true">E</span></h1>
            <div class="menu-currency">
                <CurrencyTotal kind="coin" :value="view.resources.coins" />
                <CurrencyTotal kind="token" :value="view.resources.tokens" />
                <CurrencyTotal kind="gem" :value="view.resources.gems" />
                <CurrencyTotal kind="part" :value="view.resources.parts" />
                <CurrencyTotal kind="trophy" :value="view.resources.trophies" />
            </div>
        </div>

        <!-- Body row: preview | action buttons | utility sidebar -->
        <div class="menu-body">

            <!-- Preview column -->
            <div class="menu-preview">
                <canvas id="previewCanvas" width="300" height="220"></canvas>
                <div id="previewLabel">&#9654; Ваша бронемашина</div>
            </div>

            <!-- Action buttons column -->
            <div class="menu-actions">
                <button id="startBtn" @click="router.push('/modes')" class="btn btn-start" style="width:100%;margin:0;"><span class="action-icon action-icon--play" aria-hidden="true"></span><span>Играть</span></button>
                <button id="shopBtn" @click="router.push('/shop')" class="btn btn-game-shop" style="width:100%;margin:0;"><span class="action-icon action-icon--shop" aria-hidden="true"></span><span>Магазин</span></button>
                <button id="characterBtn" @click="router.push('/collection')" class="btn btn-game-char" style="width:100%;margin:0;"><span class="action-icon action-icon--vehicles" aria-hidden="true"></span><span>Бронемашины</span></button>
            </div>

            <!-- Right utility sidebar -->
            <div class="menu-sidebar">
                <button id="settingsBtn" @click="router.push('/settings')" class="btn btn-sidebar" title="Настройки" style="margin:0;"><span class="sidebar-icon" aria-hidden="true"></span></button>
                <button id="achievementsBtn" @click="router.push('/achievements')" class="btn btn-sidebar" title="Достижения" aria-label="Достижения" style="margin:0;"><span class="sidebar-icon" aria-hidden="true"></span></button>
                <button id="newsBadge" @click="open('news')" class="btn btn-sidebar" title="Новости" aria-label="Новости" style="margin:0;"><span class="sidebar-icon" aria-hidden="true"></span></button>
                <button id="trophyRoadBtn" @click="router.push('/trophies')" class="btn btn-sidebar btn-trophy" title="Трофейная дорога" style="margin:0;font-size:20px;"><span class="sidebar-icon" aria-hidden="true"></span></button>
                <button id="mapEditorMobileBtn" v-show="view.mobile" style="display:flex;margin:0;" @click="router.push('/editor')" class="btn btn-sidebar" title="Редактор карт" aria-label="Редактор карт"><span class="sidebar-icon" aria-hidden="true"></span></button>
                <button id="mapEditorBtn" v-show="!view.mobile" @click="router.push('/editor')" class="btn btn-sidebar" title="Редактор карт (ПК)" style="margin:0;"><span class="sidebar-icon" aria-hidden="true"></span></button>
                <button id="profilesBtn" @click="router.push('/profiles')" class="btn btn-sidebar" title="Профили / Аккаунты" style="margin:0;"><span class="sidebar-icon" aria-hidden="true"></span></button>
                <button id="gameInfoBtn" @click="router.push('/about')" class="btn btn-sidebar" title="Описание игры" style="margin:0;">
                    <span class="sidebar-icon" aria-hidden="true"></span>
                </button>

                <div id="notificationsButtonHost"></div>
                <div class="menu-sidebar-spacer" style="flex:1;"></div>
            </div>

        </div><!-- /menu-body -->
    </div>
</div>
<div id="notificationsScreenHost"></div>
<div v-show="route.path === '/settings'" id="settingsModal" class="modal-overlay compact-dialog" style="display:flex;z-index:210;" @wheel.capture="captureBindingWheel">
    <div class="modal-box" style="text-align:left;">
        <button type="button" class="modal-close-btn" aria-label="Закрыть" @click="back"><span class="close-mark" aria-hidden="true"></span></button>
        <h2 class="modal-title" style="text-align:center;"><span class="menu-art menu-art--settings" aria-hidden="true"></span> Настройки</h2>

        <div class="settings-layout">
            <div class="settings-sidebar" role="group" aria-label="Разделы настроек">
                <button v-for="section in settingsSections" :key="section" type="button"
                        class="btn settings-side-button" :aria-pressed="settingsSection === section"
                        @click="settingsSection = section; bindingAction = null">
                    {{ section }}
                </button>
            </div>
            <div v-if="settingsSection !== 'Установка'" class="settings-content dialog-scroll" :key="settingsSection">
              <template v-if="settingsSection === 'Видео'">
                <div class="settings-row">
                    <div>
                        <label class="settings-label" for="settingFullscreen">Полноэкранный режим</label>
                        <div class="settings-desc">Включается при нажатии в игре</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="settingFullscreen" v-model="draft.fullscreen">
                        <span class="toggle-track"></span>
                    </label>
                </div>
                <div class="settings-row">
                    <div>
                        <label class="settings-label" for="settingEffects">Эффекты частиц</label>
                        <div class="settings-desc">Взрывы, дым, искры</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="settingEffects" v-model="draft.effects">
                        <span class="toggle-track"></span>
                    </label>
                </div>

                <div class="settings-row">
                    <div>
                        <label class="settings-label" for="settingImmersion">Эффекты погружения</label>
                        <div class="settings-desc">Погода, повреждения и реакции на атаки на экране</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="settingImmersion" v-model="draft.immersion">
                        <span class="toggle-track"></span>
                    </label>
                </div>
                <Transition name="immersion-settings">
                  <div v-show="draft.immersion" class="immersion-settings" :inert="!draft.immersion">
                    <div class="immersion-settings-inner">
                        <fieldset class="shake-settings">
                            <legend class="settings-label">Тряска экрана</legend>
                            <div class="shake-options">
                                <label class="shake-option shake-option--strong">
                                    <input v-model="draft.shake" type="radio" name="screenShake" value="strong">
                                    <span><i class="shake-meter" aria-hidden="true"><b></b><b></b><b></b></i>Сильная</span>
                                </label>
                                <label class="shake-option shake-option--normal">
                                    <input v-model="draft.shake" type="radio" name="screenShake" value="normal">
                                    <span><i class="shake-meter" aria-hidden="true"><b></b><b></b><b></b></i>Обычная</span>
                                </label>
                                <label class="shake-option shake-option--reduced">
                                    <input v-model="draft.shake" type="radio" name="screenShake" value="reduced">
                                    <span><i class="shake-meter" aria-hidden="true"><b></b><b></b><b></b></i>Слабая</span>
                                </label>
                                <label class="shake-option shake-option--off">
                                    <input v-model="draft.shake" type="radio" name="screenShake" value="off">
                                    <span><i class="shake-meter" aria-hidden="true"><b></b><b></b><b></b></i>Выключено</span>
                                </label>
                            </div>
                        </fieldset>
                    </div>
                  </div>
                </Transition>
              </template>
              <template v-else-if="settingsSection === 'Управление'">
                <div class="settings-row">
                    <div>
                        <label class="settings-label" for="settingMobile">Мобильное управление</label>
                        <div class="settings-desc">Сенсорные джойстики в бою после сохранения</div>
                    </div>
                    <label class="toggle-switch">
                        <input type="checkbox" id="settingMobile" v-model="draft.mobile" @change="bindingAction = null">
                        <span class="toggle-track"></span>
                    </label>
                </div>
                <button v-if="draft.mobile" type="button" class="btn btn-secondary" @click="stickEditorOpen = true">Настроить джойстики</button>

                <Transition name="keyboard-settings">
                  <div v-if="draft.bindings" v-show="!draft.mobile" class="keyboard-settings" :inert="draft.mobile">
                    <div class="keyboard-settings-inner">
                    <fieldset class="turret-settings">
                        <legend class="settings-label">Вращение башни</legend>
                        <div class="turret-options">
                            <label><input type="radio" name="turretMode" :checked="!draft.bindings.turretSingle" @change="draft.bindings.turretSingle = false"> Двумя кнопками</label>
                            <label><input type="radio" name="turretMode" :checked="!!draft.bindings.turretSingle" @change="draft.bindings.turretSingle = true"> Одной кнопкой</label>
                        </div>
                        <div v-for="(label, action) in turretLabels" v-show="!!draft.bindings.turretSingle === (action === 'TurretClockwise')" :key="action" class="settings-row">
                            <span class="settings-label">{{ label }}</span>
                            <div class="binding-slots">
                                <template v-for="slot in 2" :key="slot">
                                    <button type="button" class="btn btn-secondary binding-key"
                                            :title="slot === 2 && draft.bindings.secondary[action] ? 'Delete удаляет вторую привязку' : undefined"
                                            :aria-label="label + ', ' + slot + ': ' + keyLabel(slot === 1 ? draft.bindings[action] : draft.bindings.secondary[action])"
                                            @click="beginBinding($event, action, slot)" @blur="bindingAction = null"
                                            @keydown="bindingKeydown($event, action, slot)"
                                            @contextmenu="captureBinding($event, action, slot, 'MouseRight')"
                                            @auxclick="captureBinding($event, action, slot, mouseBinding($event.button))">
                                        {{ bindingAction === action + ':' + slot ? 'Выберите' : keyLabel(slot === 1 ? draft.bindings[action] : draft.bindings.secondary[action]) }}
                                    </button>
                                </template>
                            </div>
                        </div>
                    </fieldset>
                    <div v-for="(label, action) in bindingLabels" :key="action" class="settings-row">
                        <span class="settings-label">{{ label }}</span>
                        <div class="binding-slots">
                            <template v-for="slot in 2" :key="slot">
                                <button type="button" class="btn btn-secondary binding-key"
                                        :title="slot === 2 && draft.bindings.secondary[action] ? 'Delete удаляет вторую привязку' : undefined"
                                        :aria-label="label + ', ' + slot + ': ' + keyLabel(slot === 1 ? draft.bindings[action] : draft.bindings.secondary[action])"
                                        @click="beginBinding($event, action, slot)" @blur="bindingAction = null"
                                        @keydown="bindingKeydown($event, action, slot)"
                                        @contextmenu="captureBinding($event, action, slot, 'MouseRight')"
                                        @auxclick="captureBinding($event, action, slot, mouseBinding($event.button))">
                                    {{ bindingAction === action + ':' + slot ? 'Выберите' : keyLabel(slot === 1 ? draft.bindings[action] : draft.bindings.secondary[action]) }}
                                </button>
                            </template>
                        </div>
                    </div>
                    <button type="button" class="btn btn-secondary" @click="draft.bindings = { ...readKeyBindings(null), secondary: {} }; bindingAction = null">Сбросить клавиши</button>
                    <span class="settings-desc binding-status" role="status">{{ bindingAction ? bindingHint : '' }}</span>
                    </div>
                  </div>
                </Transition>
              </template>
              <template v-else-if="settingsSection === 'Звук'">
                <div class="settings-row">
                    <div>
                        <label class="settings-label" for="settingMusicVolume">Громкость музыки</label>
                        <div class="settings-desc">{{ Math.round(draft.volume * 100) }}%</div>
                    </div>
                    <input type="range" id="settingMusicVolume" min="0" max="100" :value="Math.round(draft.volume * 100)" @input="draft.preview($event.target.value / 100)" style="width:100px;">
                </div>

              </template>
              <template v-else>
                <div v-if="view.backup" class="backup-actions" data-keep-emoji>
                    <section class="backup-card">
                        <div>
                            <h3>Создать копию</h3>
                            <p>Профили, настройки и карты в одном файле</p>
                        </div>
                        <button id="downloadBackup" type="button" class="btn btn-primary" @click="view.backup.download(gameVersion)">Скачать копию</button>
                    </section>
                    <section class="backup-card">
                        <div>
                            <h3>Восстановить из файла</h3>
                            <p>Проверь копию перед заменой данных</p>
                        </div>
                        <button id="selectBackup" type="button" class="btn btn-secondary" @click="selectBackup">Выбрать файл</button>
                        <input id="backupFile" type="file" accept=".json,application/json" hidden
                               @change="$event.target.files[0] && view.backup.preview($event.target.files[0])">
                    </section>
                    <section class="backup-card">
                        <div>
                            <h3>Откат импорта</h3>
                            <p>{{ view.backup.rollback ? 'Вернуть данные до последнего импорта' : 'Доступен после импорта сохранений' }}</p>
                        </div>
                        <button id="rollbackBackup" type="button" class="btn btn-secondary" :disabled="!view.backup.rollback"
                                @click="view.backup.preview()">Откатить импорт</button>
                    </section>
                    <div v-show="view.backup.status" class="backup-review">
                        <p id="backupStatus" role="status">{{ view.backup.status }}</p>
                        <div v-if="view.backup.confirm" class="backup-confirm">
                            <button id="confirmBackup" type="button" class="btn btn-primary" @click="view.backup.confirm()">Заменить всё</button>
                            <button type="button" class="btn btn-secondary" @click="view.backup.clear()">Отмена</button>
                        </div>
                    </div>
                </div>
              </template>
            </div>
            <div v-show="settingsSection === 'Установка'" id="installationSettingsHost" class="settings-content dialog-scroll"></div>
        </div>
        <div class="dialog-actions">
            <button id="settingsClose" @click.stop="save" class="btn btn-primary">Сохранить</button>
            <button id="settingsCancel" @click="back" class="btn btn-secondary" data-dialog-close>Закрыть</button>
        </div>
    </div>
</div>
<InstallGame :can-restart="canUpdate(view, route.path, layers)"
             :installation-open="route.path === '/settings' && settingsSection === 'Установка'" @back="back" />
<div v-show="dialog === 'version'" id="versionModal" style="display:flex;z-index:225" @click.self="back" class="modal-overlay">
    <div class="modal-box">
        <h2 class="modal-title">MEGARE</h2>
        <p style="margin: 10px 0; font-size: 18px;">Версия: <span id="versionText" style="color: #2ecc71; font-weight: bold;">{{ gameVersion }}</span></p>
        <p style="margin: 10px 0; font-size: 14px; color: #bdc3c7;">Retro Tanks with Procedural Walls</p>
        <button id="versionClose" @click="back" class="btn btn-secondary dialog-close-button" style="margin-top:20px;">Закрыть</button>
    </div>
</div>
<NewsDialog v-if="dialog === 'news'" data-keep-emoji @close="back" />
<div v-if="route.path === '/privacy'" id="privacyModal" class="modal-overlay compact-dialog" style="display:flex;z-index:230">
    <div class="modal-box">
        <button type="button" class="modal-close-btn" aria-label="Закрыть" @click="back"><span class="close-mark" aria-hidden="true"></span></button>
        <h2 class="modal-title">Политика конфиденциальности</h2>
        <div class="game-info-content dialog-scroll" tabindex="0">
            <p>MEGARE работает в браузере без регистрации, аналитики и отслеживания. Профили существуют только на вашем устройстве.</p>
            <p>Браузер хранит прогресс, карты и настройки в localStorage. В разделе «Сохранения» можно скачать копию или восстановить данные из файла. При очистке данных сайта локальный прогресс удаляется.</p>
            <p>Для игры без сети браузер хранит файлы игры в Cache Storage. Загрузку можно начать в разделе «Установка». В приложении начальная загрузка запускается автоматически. Обновления установленного приложения скачиваются через меню «Уведомления».</p>
            <p>При загрузке сайта на Render хостинг может обрабатывать IP-адрес и технические сведения о запросах. Подробнее — <a href="https://render.com/privacy" target="_blank" rel="noopener">политика Render</a> и <a href="https://render.com/dpa" target="_blank" rel="noopener">соглашение об обработке данных</a>.</p>
            <p>Сторонние сайты применяют собственные правила. Вы можете просмотреть, скопировать и удалить локальные данные через браузер. По вопросам доступа и исправления данных обращайтесь в <a href="https://epicvales.online" target="_blank" rel="noopener">EpicVales Studio</a>.</p>
            <p>Обновлено 23 декабря 2026 г.</p>
        </div>
        <button class="btn btn-secondary dialog-close-button" data-dialog-close @click="back">Закрыть</button>
    </div>
</div>
<div id="modeModal" v-show="route.path === '/modes'" style="display:flex" class="modal-overlay compact-dialog">
    <div class="modal-box">
        <button type="button" class="modal-close-btn" aria-label="Закрыть" @click="back"><span class="close-mark" aria-hidden="true"></span></button>
        <div class="mode-picker">
            <div class="mode-heading">
                <h2 class="modal-title">Выберите режим</h2>
                <button id="modeCancel" @click="back" class="btn btn-secondary" data-dialog-close><span aria-hidden="true">←</span> В меню</button>
            </div>
            <div class="mode-grid dialog-scroll">
                <button id="modeSingle" @click="launch('single')" class="btn mode-card">
                    <img data-cover-mode="single" :src="covers.single" width="640" height="340" alt="" loading="lazy" decoding="async">
                    <span class="mode-card-label"><strong>Одиночный режим</strong><span>Каждый за себя</span></span>
                </button>
                <button id="modeTeam" @click="launch('team')" class="btn mode-card">
                    <img data-cover-mode="team" :src="covers.team" width="640" height="340" alt="" loading="lazy" decoding="async">
                    <span class="mode-card-label"><strong>Командный режим</strong><span>4 команды по 2</span></span>
                </button>
                <button id="modeDuel" @click="launch('duel')" class="btn mode-card">
                    <img data-cover-mode="duel" :src="covers.duel" width="640" height="340" alt="" loading="lazy" decoding="async">
                    <span class="mode-card-label"><strong>Дуэль</strong><span>1 на 1 · зона сужается</span></span>
                </button>
                <button id="modeOneVsAll" @click="launch('onevsall')" class="btn mode-card">
                    <img data-cover-mode="onevsall" :src="covers.onevsall" width="640" height="340" alt="" loading="lazy" decoding="async">
                    <span class="mode-card-label"><strong>Один против всех</strong><span>1 против 7</span></span>
                </button>
                <button id="modeBossFight" @click="launch('bossfight')" class="btn mode-card">
                    <img data-cover-mode="bossfight" :src="covers.bossfight" width="640" height="340" alt="" loading="lazy" decoding="async">
                    <span class="mode-card-label"><strong>Босс-файт</strong><span>Против Адского танка</span></span>
                </button>
            </div>
        </div>
    </div>
</div>
<Profiles :view="view" @close="back" />
<Shop :view="view" :resources="view.resources" @close="back" />
<Collection :view="view" @try="trial = true" :resources="view.resources" @close="back" />
<Achievements :view="view" @close="back" />
<Trophies :view="view" :resources="view.resources" @close="back" />
<MapEditor :view="view" />
<div id="negResOverlay" v-show="view.negativeBalance" class="modal-overlay" style="display:flex; z-index:99999;" role="alertdialog" aria-modal="true">
        <div class="modal-box" style="background:#0d0000;border:2px solid #e74c3c;max-width:min(32rem,95vw);text-align:center;">
            <div style="font-size:2.5rem;margin-bottom:1rem;">⛔</div>
            <h2 class="modal-title" style="color:#e74c3c;font-size:1.3rem;letter-spacing:0.1rem;">
                Нарушение целостности аккаунта
            </h2>
            <p style="color:#ddd;font-size:0.9rem;line-height:1.7;margin:0 0 0.75rem 0;">
                На вашем аккаунте обнаружены
                <strong style="color:#e74c3c;">отрицательные ресурсы</strong>.
                Приобретение контента за отрицательный баланс является нарушением правил игры.
            </p>
            <p style="color:#aaa;font-size:0.82rem;line-height:1.6;margin:0 0 1.5rem 0;
                border:1px solid rgba(231,76,60,0.25);border-radius:0.5rem;
                padding:0.75rem 1rem;background:rgba(231,76,60,0.07);">
                В целях восстановления баланса ваш аккаунт будет полностью очищен.
                Все танки, ресурсы и улучшения будут сброшены до начальных значений.
            </p>
            <button id="negResDismiss" @click="resetBalance" class="btn btn-primary" style="width:100%;">
                Закрыть
            </button>
        </div>
</div>
<Combat :view="view" @edit-map="editMap" />
<StickEditor v-if="stickEditorOpen" :view="view" @close="back" />
<Rewards :view="view" />
<!-- Try Mode Modal (shown when clicking "Испытать") -->
<div id="tryModeModal" v-show="trial" style="display:flex" class="modal-overlay">
    <div class="modal-box">
        <h2 class="modal-title">⚔️ Испытать танк</h2>
        <div style="display:flex; flex-direction:column; gap:14px; align-items:center; margin-top:10px;">
            <button id="tryModeBattle" @click="tryVehicle('trial')" class="btn btn-mode" style="width:80%; font-size:18px; padding:14px;">⚔️ Бой</button>
            <button id="tryModeTraining" @click="tryVehicle('training')" class="btn btn-mode" style="width:80%; font-size:18px; padding:14px; background:linear-gradient(135deg,#27ae60,#2ecc71);">🎯 Тренировка</button>
            <button id="tryModeCancel" @click="trial = false" class="btn btn-secondary" style="width:80%; margin-top:4px;">Отмена</button>
        </div>
    </div>
</div>
<!-- Buy confirmation modal (styled) -->
<div id="buyConfirmModal" class="modal-overlay" v-show="view.purchase" style="display:flex; z-index:160;">
    <div class="modal-box" style="text-align:center;">
        <h2 id="buyConfirmTitle" class="modal-title">{{ view.purchase?.title }}</h2>
        <p id="buyConfirmMessage" style="margin:12px 0 18px 0; color:#eee; font-size:16px;">{{ view.purchase?.message }}</p>
        <div style="display:flex; justify-content:center; gap:12px;">
            <button id="buyConfirmBtn" v-show="view.purchase?.canBuy" @click="view.purchase.confirm()" class="btn btn-primary">Купить</button>
            <button id="buyCancelBtn" @click="dismiss" class="btn btn-secondary">Отмена</button>
        </div>
    </div>
</div>
</template>

<style scoped>
.game-notification {
    position: fixed;
    top: 50px;
    right: 20px;
    background: rgba(0,0,0,0.9);
    padding: 15px 20px;
    border-radius: 8px;
    font-weight: bold;
    z-index: 9999;
    box-shadow: 0 4px 15px rgba(0,0,0,0.5);
    animation: slideIn 0.3s ease;
}
.notification-exit { animation: slideOut 0.3s ease; }
</style>
