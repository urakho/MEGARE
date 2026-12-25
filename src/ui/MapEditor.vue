<script setup>
import { reactive, computed, nextTick, ref, watch } from 'vue';

const { view } = defineProps({ view: Object });
const tool = computed(() => view.tool || 'wall');
const form = view.editorForm ??= reactive({ name: '', size: 'small', mode: 'group', biome: 'forest', bot: {}, checked: {}, enabled: false, seconds: 10 });
const editor = view.editor ??= {};
const fileInput = ref(null);

function importFile() {
    editor.importFile(fileInput.value.files[0]);
    fileInput.value.value = '';
}

watch(() => view.editorToast, (toast, previous, onCleanup) => {
    if (!toast) return;
    const timer = setTimeout(() => { view.editorToast = null; }, 2500);
    onCleanup(() => clearTimeout(timer));
});

function rename(event) {
    if (!['meSettingsClose', 'meSaveBtn'].includes(event.relatedTarget?.id)) editor.renameMap();
}
async function addMessage(kind) {
    const index = view.messages[kind].length;
    editor.changeMessage(kind, index, '');
    await nextTick();
    document.getElementById('me' + kind + 'Message' + index)?.focus();
}
function messageInput(event, kind, index) {
    if (!event.isComposing) editor.changeMessage(kind, index, event.target.value);
}
function answer(yes) {
    const prompt = view.confirmMap;
    view.confirmMap = null;
    if (yes) prompt?.onYes?.();
    else prompt?.onNo?.();
}
</script>

<template>
<div id="meToast" role="status" :style="{ opacity: view.editorToast ? 1 : 0, background: view.editorToast?.isError ? '#c0392b' : '#27ae60' }"
    style="position:fixed;bottom:30px;left:50%;transform:translateX(-50%);color:#fff;padding:10px 22px;border-radius:8px;font-size:14px;z-index:9999;transition:opacity .3s;pointer-events:none">{{ view.editorToast?.msg }}</div>
<!-- ══════════════════════ MAP EDITOR MODAL ══════════════════════ -->
<div v-show="$route.path === '/editor' && !view.playing" id="mapEditorModal" class="modal-overlay" style="display:flex; z-index:300;">
  <div class="modal-box me-shell" style="padding:0; overflow:hidden; display:flex; flex-direction:column;">

    <!-- Header bar -->
    <div class="me-header" v-show="!view.mobile">
      <div class="me-header-top">
        <div class="me-heading"><span class="me-title">Редактор карт</span><span id="meMapSummary" class="me-subtitle">{{ view.mapSummary || 'my_map · 900×700' }}</span></div>
        <div class="me-primary-actions">
          <button id="meSaveBtn" @click="editor.handleSave()" class="btn me-btn me-btn-gold">Сохранить</button>
          <button id="mePlayBtn" @click="editor.handlePlay()" class="btn me-btn me-btn-green">▶ Испытать</button>
          <button id="meCloseBtn" v-show="!view.touch" @click="editor.closeEditor()" class="btn me-btn me-btn-gray dialog-close-button" title="Закрыть редактор">Закрыть</button>
        </div>
      </div>
      <div class="me-header-actions" aria-label="Файлы карты">
        <button id="meNewBtn" @click="editor.handleNew()"    class="btn me-btn me-btn-gray">➕ Новая</button>
        <button id="meMapsBtn" @click="editor.openMapsModal()"   class="btn me-btn me-btn-blue">📂 Мои карты</button>
        <button id="meImportBtn" @click="fileInput.click()" class="btn me-btn me-btn-gold">📥 Импорт .meg</button>
        <button id="meCloseBtnMobile" v-show="view.touch" @click="editor.closeEditor()" class="btn me-btn me-btn-gray" aria-label="Закрыть редактор"><span class="close-mark" aria-hidden="true"></span></button>
        <button id="meExportBtn" @click="editor.handleExport()" class="btn me-btn me-btn-orange">📤 Экспорт .meg</button>
      </div>
    </div>

    <!-- Main workspace -->
    <div class="me-workspace" v-show="!view.mobile">

      <!-- Left panel: tools -->
      <div class="me-tools-panel">
        <div class="me-panel-title">Препятствия</div>
        <div class="me-tool-grid" role="group" aria-label="Препятствия">
          <button class="me-tool-btn" data-tool="wall" @click="editor.setTool('wall')" :aria-pressed="tool === 'wall'" :class="{ active: tool === 'wall' }"><span><canvas class="me-tool-art" data-obstacle="wall" width="32" height="32" aria-hidden="true"></canvas>Стена</span><kbd>1</kbd></button>
          <button class="me-tool-btn" data-tool="woodenWall" @click="editor.setTool('woodenWall')" :aria-pressed="tool === 'woodenWall'" :class="{ active: tool === 'woodenWall' }"><span><canvas class="me-tool-art" data-obstacle="woodenWall" width="32" height="32" aria-hidden="true"></canvas>Дерево</span><kbd>2</kbd></button>
          <button class="me-tool-btn" data-tool="box" @click="editor.setTool('box')" :aria-pressed="tool === 'box'" :class="{ active: tool === 'box' }"><span><canvas class="me-tool-art" data-obstacle="box" width="32" height="32" aria-hidden="true"></canvas>Ящик</span><kbd>3</kbd></button>
          <button class="me-tool-btn" data-tool="barrel" @click="editor.setTool('barrel')" :aria-pressed="tool === 'barrel'" :class="{ active: tool === 'barrel' }"><span><canvas class="me-tool-art" data-obstacle="barrel" width="32" height="32" aria-hidden="true"></canvas>Бочка</span><kbd>4</kbd></button>
        </div>
        <div class="me-panel-title">Участники боя</div>
        <div class="me-tool-grid" role="group" aria-label="Участники боя">
          <button class="me-tool-btn" data-tool="player" @click="editor.setTool('player')" :aria-pressed="tool === 'player'" :class="{ active: tool === 'player' }"><span>Игрок</span><kbd>5</kbd></button>
          <button class="me-tool-btn" data-tool="enemy" @click="editor.setTool('enemy')" :aria-pressed="tool === 'enemy'" :class="{ active: tool === 'enemy' }"><span>Враг</span><kbd>6</kbd></button>
          <button class="me-tool-btn" data-tool="ally" @click="editor.setTool('ally')" :aria-pressed="tool === 'ally'" :class="{ active: tool === 'ally' }"><span>Союзник</span><kbd>7</kbd></button>
        </div>
        <hr class="me-sep">
        <div class="me-panel-title">Выделение ботов</div>
        <button class="me-tool-btn" data-tool="select" @click="editor.setTool('select')" :aria-pressed="tool === 'select'" :class="{ active: tool === 'select' }"><span>▧ Выделить рамкой</span><kbd>8</kbd></button>
        <div class="me-selection-actions" role="group" aria-label="Выбрать ботов">
          <button id="meSelectAll" @click="editor.selectBots()" class="me-view-btn">Все</button>
          <button id="meSelectEnemies" @click="editor.selectBots('enemy')" class="me-view-btn">Враги</button>
          <button id="meSelectAllies" @click="editor.selectBots('ally')" class="me-view-btn">Союзники</button>
        </div>
        <button id="meEditSelection" @click="editor.editSelection()" class="me-tool-btn" :disabled="!view.selectedBotCount">Настроить выбранных ({{ view.selectedBotCount || 0 }})</button>
        <hr class="me-sep">
        <div class="me-panel-title">Правка</div>
        <div class="me-tool-grid" role="group" aria-label="Правка и настройки">
          <button class="me-tool-btn" data-tool="erase" @click="editor.setTool('erase')" :aria-pressed="tool === 'erase'" :class="{ active: tool === 'erase' }"><span>Ластик</span><kbd>9</kbd></button>
          <button id="meUndoBtn" @click="editor.undo()" class="me-tool-btn" :disabled="view.undoDisabled" title="Отменить (Ctrl Z)"><span>Отменить</span><kbd>↶</kbd></button>
          <button id="meSettingsBtn" @click="editor.handleSettings()" class="me-tool-btn"><span>Настройки</span></button>
          <button id="meClearBtn" @click="editor.handleClear()" class="me-tool-btn me-danger"><span>Очистить</span></button>
        </div>
      </div>

      <!-- Canvas -->
      <div class="me-stage">
        <div class="me-stage-bar">
          <div class="me-current-tool"><strong id="meToolName">{{ view.toolName || 'Стена' }}</strong><span id="meToolHint">{{ view.toolHint || 'Зажми левую кнопку мыши, чтобы рисовать стены.' }}</span></div>
          <div class="me-view-actions" role="group" aria-label="Масштаб карты">
            <button id="meZoomOut" :disabled="view.zoomOutDisabled" @click="editor.zoomAt(0.85)" class="me-view-btn" title="Уменьшить масштаб" aria-label="Уменьшить масштаб">−</button>
            <output id="meZoomLevel" aria-label="Текущий масштаб">{{ view.zoomLevel || '100%' }}</output>
            <button id="meZoomIn" :disabled="view.zoomInDisabled" @click="editor.zoomAt(1.18)" class="me-view-btn" title="Увеличить масштаб" aria-label="Увеличить масштаб">+</button>
            <button id="meFitBtn" @click="editor.fitMap()" class="me-view-btn" title="Показать всю карту">⛶ Вся карта</button>
          </div>
        </div>
        <div class="me-canvas-wrap" id="meCanvasWrap">
          <canvas id="meCanvas" aria-label="Поле редактирования карты"></canvas>
        </div>
        <div class="me-statusbar">
          <div id="meObjectCount" class="me-counts"><span v-for="count in view.mapCounts" :key="count">{{ count }}</span></div>
          <span id="meCoords">{{ view.mapCoords || 'X: — · Y: —' }}</span>
        </div>
        <div class="me-help"><span><b>ЛКМ</b> — разместить / рисовать</span><span><b>ПКМ + движение</b> — сдвинуть карту</span><span><b>Колесо</b> — масштаб</span></div>
      </div>

    </div><!-- /me-workspace -->

  </div>
</div>

<!-- Per-bot vehicle selection -->
<div v-show="view.botSettings" id="meBotModal" :class="{ 'me-batch': view.batch }" @click.self="editor.closeBotSettings()" class="modal-overlay" style="display:flex; z-index:420;">
  <div class="modal-box">
    <h2 id="meBotTitle" class="modal-title">{{ view.botTitle }}</h2>
    <div class="me-trigger-slots" role="group" aria-label="Пять триггеров танка">
      <button v-for="(label, slot) of view.slotLabels" :key="slot" class="me-trigger-slot"
          :data-trigger-slot="slot" @click="editor.switchBotTriggerSlot(slot)"
          :aria-pressed="view.triggerSlot === slot" :class="{ active: view.triggerSlot === slot }">{{ slot + 1 }}<span>{{ label }}</span></button>
    </div>
    <p id="meTriggerSlotHint" class="me-panel-hint">{{ view.triggerHint }}</p>
    <div id="meTriggerTimeField" v-show="view.triggerSlot > 0">
      <label class="me-trigger-enabled"><input id="meTriggerEnabled" v-model="form.enabled" @change="editor.editTimer(false)" type="checkbox">Включить этот триггер</label>
      <label for="meTriggerTime" class="me-label">Через сколько секунд от начала боя</label>
      <input id="meTriggerTime" v-model="form.seconds" @input="editor.editTimer(true)" class="me-input" type="number" min="0.1" max="3600" step="0.1">
    </div>
    <p class="me-panel-hint me-batch-help">Отметь поля, которые нужно изменить у всех выбранных ботов. Остальные настройки сохранятся.</p>
    <div class="me-bot-fields">
      <div><div class="me-field-heading"><input id="meUseTank" v-model="form.checked.tankType" class="me-batch-toggle" type="checkbox" aria-label="Изменить технику"><label for="meBotTank">Техника</label></div>
        <select id="meBotTank" v-model="form.bot.tankType" @change="editor.editField('tankType')" class="me-input"><option value="">Случайная</option><option v-for="unit of view.botTypes" :key="unit.type" :value="unit.type">{{ unit.name }}</option></select></div>
      <div><div class="me-field-heading"><input id="meUseHealth" v-model="form.checked.health" class="me-batch-toggle" type="checkbox" aria-label="Изменить здоровье"><label for="meBotHealth">Здоровье</label></div>
        <input id="meBotHealth" v-model="form.bot.health" @input="editor.editField('health')" class="me-input" type="number" min="1" max="100000" step="1" placeholder="Стандартное для выбранной техники"></div>
      <div><div class="me-field-heading"><input id="meUseName" v-model="form.checked.customName" class="me-batch-toggle" type="checkbox" aria-label="Изменить имя"><label for="meBotName">Имя танка</label></div>
        <input id="meBotName" v-model="form.bot.customName" @input="editor.editField('customName')" class="me-input" maxlength="32" placeholder="Например: Командир"></div>
      <div><div class="me-field-heading"><input id="meUseLabel" v-model="form.checked.customLabel" class="me-batch-toggle" type="checkbox" aria-label="Изменить подпись"><label for="meBotLabel">Подпись над танком</label></div>
        <input id="meBotLabel" v-model="form.bot.customLabel" @input="editor.editField('customLabel')" class="me-input" maxlength="64" placeholder="Например: Охраняет базу"></div>
      <div><div class="me-field-heading"><input id="meUseSide" v-model="form.checked.type" @change="editor.updateBotTeamFields()" class="me-batch-toggle" type="checkbox" aria-label="Изменить сторону"><label for="meBotSide">Сторона</label></div>
        <select id="meBotSide" v-model="form.bot.type" @change="editor.editField('type')" class="me-input"><option value="enemy">Враг</option><option value="ally">Союзник игрока</option></select></div>
      <div id="meBotTeamField" v-show="view.enemyTeam"><div class="me-field-heading"><input id="meUseTeam" v-model="form.checked.team" class="me-batch-toggle" type="checkbox" aria-label="Изменить команду"><label for="meBotTeam">Команда врага</label></div>
        <select id="meBotTeam" v-model="form.bot.team" @change="editor.editField('team')" class="me-input"><option value="1">Красная</option><option value="2">Синяя</option><option value="3">Жёлтая</option><option value="4">Зелёная</option></select>
        <p class="me-panel-hint">Работает в режиме «Настраивать отдельно». Цвет — только обозначение команды, окраска танка не меняется.</p></div>
      <div id="meBotAllyTeamField" v-show="view.allyTeam"><div class="me-field-heading"><input id="meUseAllyTeam" v-model="form.checked.allyTeam" class="me-batch-toggle" type="checkbox" aria-label="Изменить команду союзника"><label for="meBotAllyTeam">Команда союзника</label></div>
        <select id="meBotAllyTeam" v-model="form.bot.allyTeam" @change="editor.editField('allyTeam')" class="me-input"><option value="1">Красная</option><option value="2">Синяя</option><option value="3">Жёлтая</option><option value="4">Зелёная</option></select>
        <p class="me-panel-hint">Разные команды союзников сражаются между собой. Для игрока все они дружественные.</p></div>
    </div>
    <div style="display:flex; flex-wrap:wrap; gap:12px; justify-content:center; margin-top:20px;">
      <button id="meBotApply" @click="editor.applyBotTank()" class="btn me-btn me-btn-gold">Сохранить все слоты</button>
      <button id="meBotCancel" @click="editor.closeBotSettings()" class="btn me-btn me-btn-gray">Отмена</button>
    </div>
  </div>
</div>

<!-- Map Settings modal -->
<div v-show="view.mapSettings" id="meSettingsModal" class="modal-overlay" style="display:flex; z-index:410;">
  <div class="modal-box">
    <h2 class="modal-title"><span class="menu-art" aria-hidden="true"></span> Настройки карты</h2>

    <div style="display:flex; flex-direction:column; gap:12px; margin-top:10px;">

      <div>
        <label for="meMapName" class="me-label" style="display:block; margin-bottom:4px;">Название карты</label>
        <input id="meMapName" v-model="form.name" @blur="rename" @keydown.enter.prevent="$event.target.blur()" type="text" class="me-input" maxlength="32" placeholder="my_map" style="width:100%; box-sizing:border-box;">
      </div>

      <div>
        <label for="meMapSize" class="me-label" style="display:block; margin-bottom:4px;">Размер карты</label>
        <select id="meMapSize" v-model="form.size" @change="editor.changeSize()" class="me-input me-select" style="width:100%; box-sizing:border-box;">
          <option value="small">Маленькая (900×700)</option>
          <option value="medium">Средняя (1350×900)</option>
          <option value="large">Большая (1800×1100)</option>
          <option value="huge">Огромная (2700×1400)</option>
          <option value="ultra">Гигантская (3600×1800)</option>
        </select>
      </div>

      <div>
        <label for="meBiome" class="me-label">Биом</label>
        <select id="meBiome" v-model="form.biome" @change="editor.changeBiome()" class="me-input">
          <option value="forest">Лес</option><option value="snow">Снег</option><option value="desert">Пустыня</option><option value="swamp">Болото</option><option value="rain">Дождь</option><option value="night">Ночь</option><option value="lava">Лавовая арена</option>
          <option value="coast">Побережье</option><option value="steppe">Степь</option><option value="tundra">Тундра</option><option value="mushroom">Грибной лес</option>
          <option value="canyon">Каньон</option><option value="wasteland">Кислотные пустоши</option>
        </select>
      </div>
      <div>
        <label for="meEnemyMode" class="me-label">Как сражаются враги</label>
        <select id="meEnemyMode" v-model="form.mode" @change="editor.changeMode()" class="me-input" aria-describedby="meEnemyHint">
          <option value="group">Все вместе</option><option value="solo">Каждый за себя</option><option value="custom">Настраивать отдельно</option>
        </select>
        <p id="meEnemyHint" class="me-panel-hint">{{ view.enemyHint || 'Все враги в одной команде против игрока и союзников.' }}</p>
      </div>
      <div>
        <div class="me-panel-title">Триггеры во время боя</div>
        <p class="me-panel-hint">У танка 5 слотов: начало боя и 4 таймера. Открой танк или выдели группу, настрой слоты и нажми «Сохранить все слоты».</p>
        <div id="meTriggersList">
            <span v-if="!view.triggers?.length">Триггеров пока нет</span>
            <div v-for="(rule,index) in view.triggers" :key="index" class="me-trigger-row">
                <span>{{ rule }}</span>
                <button class="me-view-btn" @click="editor.editTrigger(index)">Изменить</button>
                <button class="me-view-btn" @click="editor.removeTrigger(index)">Удалить</button>
            </div>
        </div>
      </div>
      <hr class="me-sep">

      <div v-for="kind in ['Win', 'Lose']" :key="kind">
        <div class="me-label">{{ kind === 'Win' ? '🏆 Сообщения при победе' : '☠️ Сообщения при поражении' }}</div>
        <div :id="'me' + kind + 'Messages'" class="me-message-list">
          <p v-if="!view.messages?.[kind].length" class="me-panel-hint">Пока используются обычные сообщения игры.</p>
          <div v-for="(message,index) in view.messages?.[kind]" :key="index" class="me-message-card">
            <label :for="'me' + kind + 'Message' + index">Сообщение {{ index + 1 }}</label>
            <textarea :id="'me' + kind + 'Message' + index" class="me-input" rows="2" maxlength="200" :value="message"
                      :placeholder="kind === 'Win' ? 'Поздравляю, ты выиграл!' : 'Попробуй ещё раз!'"
                      @input="messageInput($event, kind, index)" @compositionend="messageInput($event, kind, index)"></textarea>
            <button class="me-view-btn" :aria-label="'Удалить сообщение ' + (index + 1)" @click="editor.changeMessage(kind, index, null)">Удалить</button>
          </div>
        </div>
        <button :id="'meAdd' + kind + 'Message'" class="me-view-btn" :disabled="view.messages?.[kind].length >= 20" @click="addMessage(kind)">+ Добавить сообщение</button>
      </div>
      <p class="me-panel-hint">Каждая карточка — отдельный вариант. В конце боя выбирается случайное сообщение для нужного исхода. До 20 вариантов по 200 символов; пустой список использует обычные сообщения игры.</p>

    </div>

    <div style="text-align:center; margin-top:18px;">
      <button id="meSettingsClose" @click="editor.handleSettingsClose()" class="btn me-btn me-btn-gold">Готово</button>
    </div>
  </div>
</div>

<!-- My Maps popup -->
<div v-show="view.mapList" id="meMapsModal" class="modal-overlay compact-dialog" style="display:flex; z-index:400;">
  <div class="modal-box me-maps-box">
        <button type="button" class="modal-close-btn" aria-label="Закрыть" @click="editor.handleMapsClose()"><span class="close-mark" aria-hidden="true"></span></button>
    <h2 class="modal-title">&#128194; Мои карты</h2>
    <div id="meMapsList" class="dialog-scroll">
      <div v-if="!view.mapList?.length" style="color:#aaa;text-align:center;padding:20px;">Нет сохранённых карт</div>
      <div v-for="entry of view.mapList" :key="entry.name" class="me-map-card">
        <span class="me-map-details"><b>{{ entry.name }}</b><small>{{ entry.map.objects.length }} объектов{{ entry.date ? ' · ' + entry.date : '' }}</small></span>
        <div class="me-map-card-actions">
          <button v-if="!view.mobile" class="btn me-btn me-btn-blue" @click="editor.editMap(entry)">✏️ Изменить</button>
          <button class="btn me-btn me-btn-green" @click="editor.playMap(entry)">▶ Играть</button>
          <button class="btn me-btn me-btn-gray" :aria-label="'Удалить карту «' + entry.name + '»'" @click="editor.deleteMap(entry.name)">🗑️</button>
        </div>
      </div>
    </div>
    <div class="me-maps-actions">
      <label id="meMapsUploadBtn" class="btn me-btn me-btn-blue">&#128229; Импорт<input ref="fileInput" id="meFileInput" @change="importFile" type="file" accept=".meg" style="display:none;"></label>
      <button id="meMapsClose" @click="editor.handleMapsClose()" class="btn me-btn me-btn-gray dialog-close-button" data-dialog-close>Закрыть</button>
    </div>
  </div>
</div>
<!-- hidden file input for .meg import is now inside meMapsUploadBtn label -->

<!-- Map editor confirm dialog -->
<div v-show="view.confirmMap" id="meConfirmOverlay" class="modal-overlay" style="display:flex; z-index:500;">
  <div class="modal-box">
    <p id="meConfirmMsg" style="font-size:18px; margin:0 0 24px; color:#f0f0f0;">{{ view.confirmMap?.msg }}</p>
    <div style="display:flex; gap:12px; justify-content:center;">
      <button id="meConfirmYes" @click="answer(true)" class="btn me-btn me-btn-red" style="min-width:90px;">Да</button>
      <button id="meConfirmNo" @click="answer(false)"  class="btn me-btn me-btn-gray" style="min-width:90px;">Отмена</button>
    </div>
  </div>
</div>
</template>
