<script setup>
import { computed } from 'vue';
const emit = defineEmits(['edit-map']);

const props = defineProps({ view: Object });
const result = computed(() => props.view.result);
const hud = computed(() => props.view.hud || {});
const layout = computed(() => {
    const saved = props.view.stickLayout;
    if (!saved) return null;
    return saved.mode === 'common' ? saved.common : saved[hud.value.visible ? 'withAbility' : 'withoutAbility'];
});
function stickPosition(key) {
    const point = layout.value?.[key];
    return point ? { left: (point.x * 100) + '%', top: (point.y * 100) + '%' } : {};
}
const ultStyle = computed(() => {
    const { active, ready } = hud.value;
    return {
        borderColor: active ? 'rgba(120,255,220,0.85)' : ready ? 'rgba(255,220,120,0.85)' : 'rgba(255,130,90,0.45)',
        boxShadow: active ? '0 0 1.2rem rgba(60,220,200,0.45)' : ready ? '0 0 1.2rem rgba(241,196,15,0.45)' : '0 0 0.9rem rgba(180,40,20,0.22)'
    };
});
const game = window;

function restart() {
    game.restartBattle(props.view.battleId);
}
function editMap() {
    if (!result.value?.custom || game.gameStorage.failed) return;
    game.goToMenuNoReload();
    emit('edit-map');
}
</script>

<template>
<button v-if="view.playing && view.loading.hidden && !view.paused && !result"
        id="battlePauseBtn" type="button" aria-label="Пауза" title="Пауза"
        @mousedown.stop @keydown.space.stop @keydown.enter.stop @click="game.openPauseMenu()">
    <span aria-hidden="true"></span><span aria-hidden="true"></span>
</button>
<div id="pauseMenu" class="modal-overlay" style="display:flex" v-show="view.paused" role="dialog" aria-modal="true" aria-labelledby="pauseTitle">
    <div class="pause-panel">
        <div class="pause-panel-header">
            <div class="pause-badge" aria-hidden="true"><span></span><span></span></div>
            <div class="pause-heading">
                <div class="pause-eyebrow">MEGARE <span>•</span> БОЙ</div>
                <h2 id="pauseTitle">ПАУЗА</h2>
                <p>Бой приостановлен</p>
            </div>
        </div>
        <div class="pause-actions">
            <button id="pauseResumeBtn" @click="game.closePauseMenu()" type="button" class="pause-action pause-resume"><span class="pause-action-icon" aria-hidden="true">▶</span><span>Продолжить</span><span class="pause-arrow" aria-hidden="true">›</span></button>
            <button id="pauseRestartBtn" @click="restart" type="button" class="pause-action pause-restart"><span class="pause-action-icon" aria-hidden="true">🔄</span><span>Перезапустить</span><span class="pause-arrow" aria-hidden="true">›</span></button>
            <button id="pauseMenuBtn" @click="game.goToMenuNoReload()" type="button" class="pause-action pause-exit"><span class="pause-action-icon" aria-hidden="true">🏠</span><span>Главное меню</span><span class="pause-arrow" aria-hidden="true">›</span></button>
        </div>
    </div>
</div>
<div v-if="result" id="resultOverlay" class="modal-overlay" style="display:flex;z-index:150">
    <div class="modal-box">
        <h2 id="resultStatus" class="modal-title" :style="{ color: result.isWin ? '#2ecc71' : '#e74c3c' }">{{ result.isWin ? 'ПОБЕДА' : 'ПОРАЖЕНИЕ' }}</h2>
        <div id="resultEmblem" style="font-size:64px;margin-bottom:10px">
            <span v-if="result.isWin" class="currency-icon currency-icon--trophy" aria-hidden="true"></span>
            <span v-else>☠️</span>
        </div>
        <h3 id="resultHeadline" style="margin:10px 0" :style="{ color: result.isWin ? '#fff' : '#e74c3c' }">{{ result.isWin ? 'ЗОНА ОЧИЩЕНА' : 'БОЙ ПРОИГРАН' }}</h3>
        <p id="resultMessage" style="color:#ccc;margin-bottom:20px">{{ result.message }}</p>
        <div id="resultReward" style="font-size:24px;margin-bottom:25px;font-weight:bold" :style="{ color: result.isWin ? '#f1c40f' : '#e74c3c' }">
            <span v-if="result.pile" v-html="result.pile"></span>{{ result.rewardText }}
        </div>
        <div style="display:flex;justify-content:center;gap:15px">
            <button id="resultRestart" class="btn btn-primary" @click="restart">Заново</button>
            <button v-if="result.custom" id="resultEditor" class="btn btn-secondary" @click="editMap">✏️ Редактор</button>
            <button id="resultToMenu" class="btn btn-secondary" @click="game.goToMenuNoReload()">В меню</button>
        </div>
        <div style="margin-top:15px;font-size:12px;color:#888;text-transform:uppercase">
            <span id="resultMode">{{ result.mode }}</span>
        </div>
    </div>
</div>
<button id="trainingExitBtn" v-show="view.training" @click="game.exitTraining()" style=" position:fixed; top:20px; left:50%; transform:translateX(-50%); z-index:600; background:rgba(90,100,110,0.92); color:#dde; border:none; border-radius:10px; padding:12px 32px; font-size:16px; font-weight:bold; cursor:pointer; box-shadow:0 4px 15px rgba(0,0,0,0.5);">🚪 Выйти из тренировки</button>
<!-- Mobile controls overlay -->
<div id="mobileControls" v-show="view.playing && hud.mobile" :class="{ 'mobile-controls--custom': view.stickLayout }" style="display:block">
    <!-- Left: move joystick -->
    <div id="joystickZone" :style="stickPosition('move')">
        <div id="joystickBase">
            <div id="joystickKnob"></div>
        </div>
        <span class="attack-label move-label">ДВИЖЕНИЕ</span>
    </div>
    <!-- Right: attack joystick -->
    <div id="attackZone" :style="stickPosition('attack')">
        <div id="attackBase">
            <div id="attackKnob"></div>
            <div id="attackArrow"></div>
        </div>
        <span id="attackLabel" class="attack-label">АТАКА</span>
    </div>
    <div id="ultZone" v-show="hud.visible" :style="stickPosition('ability')" style="display:flex">
        <div id="ultBase" :style="ultStyle">
            <div id="ultKnob"></div>
        </div>
        <span id="ultLabel" class="attack-label ult-label">УЛЬТА</span>
        <div id="ultChargeBar">
            <div id="ultChargeBarFill" :style="{ transform: 'scaleX(' + Math.max(0, Math.min(1, hud.charge || 0)) + ')' }"></div>
        </div>
        <span id="ultChargeText">{{ hud.ability }}</span>
    </div>
</div>
</template>
