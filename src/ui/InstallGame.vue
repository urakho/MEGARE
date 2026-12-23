<script setup>
import { onMounted, onUnmounted, ref, shallowReactive, shallowRef, watch } from 'vue';
import { offlineManager } from '../offline.js';

const props = defineProps({ menu: Boolean, settings: Boolean });
const display = matchMedia('(display-mode: standalone)');
const installed = ref(display.matches || navigator.standalone === true);
const prompt = shallowRef(null);
const state = shallowReactive({});
const offline = offlineManager(state, window, __PWA_ORIGIN__, import.meta.env.BASE_URL);

function offer(event) {
    event.preventDefault();
    prompt.value = event;
}
async function install() {
    const event = prompt.value;
    prompt.value = null;
    try { await event.prompt(); } catch { /* Manual instructions remain available. */ }
}
function installedApp(event) {
    if (event.matches === false) return;
    installed.value = true;
    prompt.value = null;
    if (!state.ready) offline.prepare();
}
function start() {
    offline.start(installed.value);
}
function check() {
    if (!document.hidden) offline.check(true);
}
function update() {
    offline.update(() => props.menu && !document.querySelector('dialog[open]') &&
        !document.getElementById('gameRoot').inert && window.gameStorage.flush());
}
watch(() => props.settings, open => { if (open) offline.check(); });
watch(() => state.updating, updating => {
    document.getElementById('mainMenu').inert = updating;
});

onMounted(() => {
    window.addEventListener('beforeinstallprompt', offer);
    window.addEventListener('appinstalled', installedApp);
    display.addEventListener('change', installedApp);
    document.addEventListener('megare-ready', start, { once: true });
    document.addEventListener('visibilitychange', check);
});
onUnmounted(() => {
    window.removeEventListener('beforeinstallprompt', offer);
    window.removeEventListener('appinstalled', installedApp);
    display.removeEventListener('change', installedApp);
    document.removeEventListener('megare-ready', start);
    document.removeEventListener('visibilitychange', check);
    offline.stop();
});
</script>

<template>
    <Teleport to="#updateNotice">
        <div v-if="menu && state.waiting" class="update-bar" role="status">
            <span>{{ state.notice || 'Новая версия готова' }}</span>
            <button class="btn btn-primary" :disabled="state.updating || state.busy" @click="update">
                {{ state.updating ? 'Обновляем…' : 'Обновить' }}
            </button>
        </div>
    </Teleport>
    <section class="install-game">
        <h3 class="settings-label">Игра без сети</h3>
        <div role="status">
            <span v-if="!state.available">В этой версии или браузере загрузка недоступна.</span>
            <span v-else-if="state.busy">{{ state.ready ? 'Загружаем обновление' : 'Загружаем игру' }} · {{ state.progress }}%</span>
            <span v-else-if="state.ready" class="offline-ready">Готово к игре без сети</span>
            <span v-else-if="!state.error">Скачайте игру с графикой и музыкой (около 140 МБ).</span>
            <p v-if="state.error">{{ state.error }} <span v-if="state.free >= 0">Доступно около {{ state.free }} МБ.</span></p>
            <p v-if="state.waiting">Обновление доступно в главном меню.</p>
        </div>
        <button v-if="state.available && !state.busy && (!state.ready || state.error)"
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
