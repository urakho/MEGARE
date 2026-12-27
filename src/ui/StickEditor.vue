<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { createStickLayouts, defaultStickLayout } from './stick-layout.js';

const props = defineProps({ view: Object });
const emit = defineEmits(['close']);
const layouts = ref(JSON.parse(JSON.stringify(props.view.stickLayout || createStickLayouts())));
const selected = ref(layouts.value.mode === 'common' ? 'common' : 'withAbility');
const layout = computed(() => layouts.value[selected.value]);
const field = ref(null);
const scene = ref(null);
let drag = null;
const draggingKey = ref(null);

function save() {
    const value = JSON.parse(JSON.stringify(layouts.value));
    window.gameStorage.setItem('settingStickLayout', JSON.stringify(value));
    props.view.stickLayout = value;
    window.gameStorage.flush();
}

function selectMode(mode) {
    if (drag || layouts.value.mode === mode) return;
    layouts.value.mode = mode;
    selected.value = mode === 'common' ? 'common' : 'withAbility';
    save();
}

function selectLayout(key) {
    if (!drag) selected.value = key;
}

function start(event, key) {
    if (drag || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag = { key, id: event.pointerId };
    draggingKey.value = key;
}

function move(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const bounds = field.value.getBoundingClientRect();
    layout.value[drag.key] = {
        x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
        y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))
    };
}

function end(event) {
    if (!drag || event.pointerId !== drag.id) return;
    drag = null;
    draggingKey.value = null;
    save();
}

function reset() {
    layouts.value[selected.value] = structuredClone(defaultStickLayout);
    save();
}

function drawScene() {
    window.drawStickEditorScene(scene.value);
}

onMounted(() => {
    drawScene();
    window.addEventListener('resize', drawScene);
});
onBeforeUnmount(() => {
    window.removeEventListener('resize', drawScene);
    if (drag) save();
});
</script>

<template>
    <div id="stickEditor" class="stick-editor" role="dialog" aria-modal="true" aria-labelledby="stickEditorTitle">
        <canvas ref="scene" class="stick-editor-scene" aria-hidden="true"></canvas>
        <div ref="field" class="stick-editor-field">
            <div v-for="(label, key) in { move: 'Движение', attack: 'Атака', ability: 'Способность' }" :key="key"
                 class="stick-editor-control" :class="['stick-editor-control--' + key, { 'is-dragging': draggingKey === key, 'is-hidden': key === 'ability' && selected === 'withoutAbility' }]"
                 :inert="key === 'ability' && selected === 'withoutAbility'"
                 :style="{ left: (layout[key].x * 100) + '%', top: (layout[key].y * 100) + '%' }"
                 @pointerdown="start($event, key)" @pointermove="move" @pointerup="end" @pointercancel="end" @lostpointercapture="end">
                <div class="stick-editor-base"><div class="stick-editor-knob"></div></div>
                <span>{{ label }}</span>
            </div>
        </div>
        <header class="stick-editor-header">
            <div class="stick-editor-heading">
                <h2 id="stickEditorTitle" class="modal-title"><span class="menu-art menu-art--settings" aria-hidden="true"></span> Настройка джойстиков</h2>
                <p>Перетащи элементы в удобные места</p>
            </div>
            <div class="stick-layout-options" role="group" aria-label="Режим расположения">
                <button v-for="(label, mode) in { common: 'Для всех', separate: 'По отдельности' }" :key="mode"
                        type="button" class="stick-layout-button" :aria-pressed="layouts.mode === mode"
                        @click="selectMode(mode)">{{ label }}</button>
            </div>
            <Transition name="stick-layout-reveal">
                <div v-show="layouts.mode === 'separate'" class="stick-layout-reveal" :inert="layouts.mode !== 'separate'">
                    <div>
                        <div class="stick-layout-options stick-layout-types" role="group" aria-label="Тип танка">
                            <button v-for="(label, key) in { withAbility: 'С ультой', withoutAbility: 'Без ульты' }" :key="key"
                                    type="button" class="stick-layout-button" :aria-pressed="selected === key"
                                    @click="selectLayout(key)">{{ label }}</button>
                        </div>
                    </div>
                </div>
            </Transition>
            <div><button class="btn btn-secondary" @click="reset">Сбросить расположение</button>
                <button class="btn btn-primary" @click="emit('close')">Готово</button></div>
        </header>
    </div>
</template>
