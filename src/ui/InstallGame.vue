<script setup>
import { computed, onMounted, onUnmounted, ref, shallowReactive, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { offlineManager } from '../offline.js';

const props = defineProps({ canRestart: Boolean });
defineEmits(['back']);
const route = useRoute();
const router = useRouter();
const display = matchMedia('(display-mode: standalone)');
const installed = ref(display.matches || navigator.standalone === true);
const prompt = shallowRef(null);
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

function offer(event) {
    prompt.value = event;
}
async function install() {
    const event = prompt.value;
    prompt.value = null;
    try { await event.prompt(); } catch { /* Manual instructions remain available. */ }
}
function clearPrompt() {
    prompt.value = null;
}
function changeDisplay() {
    // Entering browser fullscreen temporarily overrides the standalone media query.
    if (installed.value || !display.matches) return;
    installed.value = true;
    clearPrompt();
    offline.setInstalled(true);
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
    if (path === '/settings') offline.check();
    if (path === '/notifications') offline.check(true);
});
watch([screen, () => state.downloading, () => state.updating], ([open, downloading, updating]) => {
    if (open && (downloading || updating)) showProgress();
    else progress.value?.close();
}, { flush: 'post' });
function showProgress() {
    if (progress.value && !progress.value.open) progress.value.showModal();
}

onMounted(() => {
    window.addEventListener('beforeinstallprompt', offer);
    window.addEventListener('appinstalled', clearPrompt);
    display.addEventListener('change', changeDisplay);
    document.addEventListener('megare-ready', start, { once: true });
    document.addEventListener('visibilitychange', check);
    updateTimer = window.setInterval(check, 60000);
});
onUnmounted(() => {
    window.removeEventListener('beforeinstallprompt', offer);
    window.removeEventListener('appinstalled', clearPrompt);
    display.removeEventListener('change', changeDisplay);
    document.removeEventListener('megare-ready', start);
    document.removeEventListener('visibilitychange', check);
    removeGuard();
    window.clearInterval(updateTimer);
    offline.stop();
});
</script>

<template>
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
    <section class="install-game">
        <h3 class="settings-label">Игра без сети</h3>
        <div role="status">
            <span v-if="!state.available">В этой версии или браузере загрузка недоступна.</span>
            <span v-else-if="state.busy && !state.downloading">Загружаем игру · {{ state.progress }}%</span>
            <span v-else-if="state.ready" class="offline-ready">Готово к игре без сети</span>
            <span v-else-if="!state.error">Скачайте игру с графикой и музыкой (около 140 МБ).</span>
            <p v-if="state.error && !state.ready">{{ state.error }} <span v-if="state.free >= 0">Доступно около {{ state.free }} МБ.</span></p>
        </div>
        <button v-if="state.available && !state.busy && !state.downloading && !state.ready"
                class="btn btn-secondary" @click="offline.prepare">
            {{ state.error ? 'Повторить загрузку' : 'Скачать для игры без сети' }}
        </button>
        <template v-if="!installed">
            <h3 class="settings-label">Установка MEGARE</h3>
            <button v-if="prompt" class="btn btn-primary" @click="install">Установить приложение</button>
            <template v-else>
                <p><b>Safari</b> · Поделиться → На экран «Домой» → Добавить</p>
                <p><b>Chrome</b> · Меню → Установить приложение</p>
            </template>
            <p>Прогресс остаётся в браузере. Чтобы перенести его в приложение, скачайте копию в разделе «Сохранения» и восстановите её там.</p>
        </template>
    </section>
</template>
