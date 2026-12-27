<script setup>
import { computed, onMounted, onUnmounted, ref, shallowReactive, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { offlineManager } from '../offline.js';

const props = defineProps({ canRestart: Boolean, installationOpen: Boolean });
defineEmits(['back']);
const route = useRoute();
const router = useRouter();
const display = matchMedia('(display-mode: standalone)');
const installed = ref(display.matches || navigator.standalone === true);
const installPrompt = shallowRef(null);
const installationSupported = location.origin === __PWA_ORIGIN__;
const state = shallowReactive({});
const offline = offlineManager(state, window, __PWA_ORIGIN__, import.meta.env.BASE_URL);
const screen = computed(() => route.path === '/notifications');
const pending = computed(() => state.updateNeedsRepair || (state.release && !state.waiting));
const seenKey = 'megare:update-seen';
const seen = ref('');
try { seen.value = localStorage.getItem(seenKey) || ''; } catch { /* Storage can be disabled. */ }
const unread = computed(() => pending.value && state.release !== seen.value);
const progress = ref(null);
const removeGuard = router.beforeEach(() => !state.updating);
let updateTimer;

watch([screen, () => state.release], ([open, release]) => {
    if (!open || !installed.value || !release) return;
    seen.value = release;
    try { localStorage.setItem(seenKey, release); } catch { /* Keep the current session's state. */ }
});

function changeDisplay() {
    // Entering browser fullscreen temporarily overrides the standalone media query.
    if (installed.value || !display.matches) return;
    installed.value = true;
    installPrompt.value = null;
    offline.setInstalled(true);
}
function offerInstall(event) {
    if (!installationSupported) return;
    event.preventDefault();
    installPrompt.value = event;
}
function confirmInstall() {
    installPrompt.value = null;
}
async function install() {
    const event = installPrompt.value;
    installPrompt.value = null;
    try {
        await event.prompt();
    } catch {
        // Browser menu instructions are available if the prompt fails.
    }
}
function start() {
    offline.start(installed.value);
}
function check() {
    if (installed.value && !document.hidden) offline.check(true);
}
function update() {
    offline.update(() => props.canRestart && screen.value && !document.querySelector('dialog[open]') &&
        !document.getElementById('gameRoot').inert && window.gameStorage.flush());
}
watch(() => route.path, path => {
    if (path === '/notifications') offline.check(true);
});
watch(() => props.installationOpen, open => {
    if (open) offline.check();
});
watch([screen, () => state.downloading, () => state.updating], ([open, downloading, updating]) => {
    if (open && (downloading || updating)) showProgress();
    else progress.value?.close();
}, { flush: 'post' });
function showProgress() {
    if (progress.value && !progress.value.open) progress.value.showModal();
}

onMounted(() => {
    window.addEventListener('beforeinstallprompt', offerInstall);
    window.addEventListener('appinstalled', confirmInstall);
    display.addEventListener('change', changeDisplay);
    document.addEventListener('megare-ready', start, { once: true });
    document.addEventListener('visibilitychange', check);
    updateTimer = window.setInterval(check, 60000);
});
onUnmounted(() => {
    window.removeEventListener('beforeinstallprompt', offerInstall);
    window.removeEventListener('appinstalled', confirmInstall);
    display.removeEventListener('change', changeDisplay);
    document.removeEventListener('megare-ready', start);
    document.removeEventListener('visibilitychange', check);
    removeGuard();
    window.clearInterval(updateTimer);
    offline.stop();
});
</script>

<template>
    <Teleport to="#installationSettingsHost">
        <section v-if="!installed" class="installation-card">
            <h3 class="settings-label">Веб-приложение MEGARE</h3>
            <p v-if="!installationSupported">Установка доступна на megare.epicvales.online.</p>
            <template v-else>
                <p>Браузер добавит значок MEGARE. Чтобы открыть игру в отдельном окне, запустите её через этот значок.</p>
                <button v-if="installPrompt" type="button" class="btn btn-primary" @click="install">Установить приложение</button>
                <template v-else>
                    <p><strong>Safari на iPhone и iPad</strong> · Поделиться → На экран «Домой»</p>
                    <p><strong>Chrome</strong> · Меню → Установить приложение</p>
                    <p>Если вы удалили приложение и пункта установки нет, обновите страницу.</p>
                </template>
                <p>Если прогресс не появился в приложении, перенесите его через раздел «Сохранения».</p>
            </template>
        </section>
        <section class="installation-card installation-card--offline">
            <h3 class="settings-label">Игра без сети</h3>
            <div role="status">
                <p v-if="!installationSupported">Загрузка игры без сети доступна на megare.epicvales.online.</p>
                <p v-else-if="!state.available">Браузер не предоставил хранилище для игры без сети.</p>
                <p v-else-if="state.busy && !state.downloading">Загружаем игру · {{ state.progress || 0 }}%</p>
                <p v-else-if="state.ready" class="installation-ready">Готово к игре без сети</p>
                <p v-else-if="state.error">{{ state.error }} <span v-if="state.free >= 0">Доступно около {{ state.free }} МБ.</span></p>
                <p v-else>Скачайте файлы игры, включая графику и музыку. Понадобится около 141 МБ.</p>
            </div>
            <progress v-if="state.busy && !state.downloading" :value="state.progress || 0" max="100" aria-label="Загрузка игры"></progress>
            <button v-if="state.available && !state.busy && !state.downloading && !state.ready"
                    type="button" class="btn btn-secondary" @click="offline.prepare">
                {{ state.error ? 'Продолжить загрузку' : 'Скачать для игры без сети' }}
            </button>
        </section>
    </Teleport>
    <Teleport to="#notificationsButtonHost">
        <button id="notificationsBtn" class="btn btn-sidebar" title="Уведомления" aria-haspopup="dialog"
                :aria-label="unread ? 'Уведомления: новая версия' : pending ? 'Уведомления: обновление доступно' : 'Уведомления'"
                @click="router.push('/notifications')">
            <span class="sidebar-icon notification-bell" aria-hidden="true"></span>
            <span v-if="unread" class="notification-badge notification-dot" aria-hidden="true"></span>
            <span v-else-if="pending" class="notification-badge" aria-hidden="true">↻</span>
        </button>
    </Teleport>
    <Teleport to="#notificationsScreenHost">
        <section v-show="screen" id="notificationsScreen" class="modal-overlay" role="dialog" aria-modal="true"
                 aria-labelledby="notificationsHeading" @click.self="$emit('back')">
            <div class="modal-box notifications-panel">
                <header class="notifications-header">
                    <h2 id="notificationsHeading">Уведомления</h2>
                    <button type="button" class="notifications-mobile-close responsive-close" aria-label="Закрыть уведомления"
                            title="Закрыть" @click="$emit('back')">
                        <span class="close-label">Закрыть</span>
                        <span class="close-mark" aria-hidden="true"></span>
                    </button>
                </header>
                <div class="notifications-content">
                    <article v-if="installed && (pending || state.waiting)" class="update-card">
                        <span class="notification-bell update-card-icon" aria-hidden="true"></span>
                        <div>
                            <h3>{{ state.waiting && !pending ? 'Обновление скачано' : 'Доступно обновление MEGARE' }}</h3>
                            <p>{{ state.waiting && !pending ? 'Перезапустите игру, чтобы применить новую версию.' : 'Скачайте новую версию приложения.' }}</p>
                            <p v-if="state.notice" role="status">{{ state.notice }}</p>
                            <button v-if="state.downloading" class="btn btn-secondary" @click="showProgress">Ход загрузки</button>
                            <button v-else-if="pending" class="btn btn-primary" :disabled="state.busy" @click="offline.downloadUpdate">
                                {{ state.notice ? 'Повторить загрузку' : 'Скачать' }}
                            </button>
                            <button v-else class="btn btn-primary" :disabled="!canRestart || state.updating || state.busy" @click="update">
                                Перезапустить игру
                            </button>
                        </div>
                    </article>
                    <div v-else class="notifications-empty">
                        <span class="notification-bell" aria-hidden="true"></span>
                        <p>Пока нет уведомлений</p>
                    </div>
                </div>
                <footer class="notifications-actions">
                    <button type="button" class="btn btn-secondary dialog-close-button" data-dialog-close @click="$emit('back')">Закрыть</button>
                </footer>
            </div>
            <dialog id="updateProgress" ref="progress" aria-labelledby="updateProgressHeading"
                    :data-restarting="state.updating === true" @cancel.prevent>
                <h3 id="updateProgressHeading">{{ state.updating ? 'Перезапускаем игру…' : 'Загружаем обновление…' }}</h3>
                <template v-if="!state.updating">
                    <progress :value="state.progress || 0" max="100" aria-label="Ход загрузки"></progress>
                    <span>{{ state.progress || 0 }}%</span>
                    <button class="btn btn-secondary" @click="progress.close()">Скрыть</button>
                </template>
            </dialog>
        </section>
    </Teleport>
</template>
