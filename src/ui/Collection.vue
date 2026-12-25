<script setup>
import CurrencyTotal from './CurrencyTotal.vue';
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

const game = window;
const props = defineProps({ view: Object, resources: Object });
const detail = computed(() => props.view.detail || {});
const forms = { base: 'Начальная', body: 'Форма бота', eye: 'Глаз' };
const route = useRoute();
const mechs = ref(false);
watch(() => route.path, () => { mechs.value = false; });
watch(mechs, () => {
    if (route.path === '/collection') window.drawCharacterPreviews();
}, { flush: 'post' });
defineEmits(['close', 'try']);
</script>

<template>
<!-- Character modal (hidden by default) -->
<div id="characterModal" :class="{ 'mobile-controls-layout': view.mobile }" v-show="$route.name === 'collection'" class="modal-overlay compact-dialog" style="display:flex">
    <div class="modal-box">
        <button type="button" class="modal-close-btn" aria-label="Закрыть" @click="$emit('close')"><span class="close-mark" aria-hidden="true"></span></button>
        <div class="menu-modal-heading">
        <h2 class="modal-title">👤 Бронемашины</h2>
        <div class="menu-modal-balances" style="display:flex; justify-content:center; gap:20px; margin-bottom:15px; font-weight:bold; font-size:18px; background:rgba(0,0,0,0.3); padding:8px; border-radius:8px;">
            <CurrencyTotal kind="gem" :value="resources.gems" />
            <CurrencyTotal kind="part" :value="resources.parts" />
            </div>
        </div>
        <!-- Tab bar -->
        <div class="char-tabs">
            <button id="charTabTanks" class="char-tab-btn" :class="{ 'char-tab-active': !mechs }" @click="mechs = false">🛡️ Танки</button>
            <button id="charTabMechs" :class="{ 'char-tab-active': mechs }" @click="mechs = true"  class="char-tab-btn">🤖 Мехи</button>
        </div>
        <!-- Tanks panel -->
        <div id="charGridTanks" v-show="!mechs" style="display:grid" class="char-grid">
            <!-- COMMON -->
            <div :class="{ 'tank-selected': view.selectedVehicle === 'normal' }">
                <canvas id="normalTankPreview" width="150" height="150" style="border:2px solid #e74c3c; border-radius:8px;"></canvas>
                <button id="selectNormalTank" @click="$router.push('/collection/normal')" class="btn" :class="view.vehicleStyles?.normal || 'btn-primary'">Обычный</button>
            </div>
            <!-- RARE -->
            <div :class="{ 'tank-selected': view.selectedVehicle === 'machinegun' }">
                <canvas id="machinegunTankPreview" width="150" height="150" style="border:2px solid #2ecc71; border-radius:8px;"></canvas>
                <button id="selectMachinegunTank" @click="$router.push('/collection/machinegun')" class="btn" :class="view.vehicleStyles?.machinegun || 'btn-mode'">Пулемётчик</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'buckshot' }">
                <canvas id="buckshotTankPreview" width="150" height="150" style="border:2px solid #2ecc71; border-radius:8px;"></canvas>
                <button id="selectBuckshotTank" @click="$router.push('/collection/buckshot')" class="btn" :class="view.vehicleStyles?.buckshot || 'btn-mode'">Дробовой</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'pyro' }">
                <canvas id="pyroTankPreview" width="150" height="150" style="border:2px solid #2ecc71; border-radius:8px;"></canvas>
                <button id="selectPyroTank" @click="$router.push('/collection/pyro')" class="btn" :class="view.vehicleStyles?.pyro || 'btn-mode'">Зажигательный</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'air' }">
                <canvas id="airTankPreview" width="150" height="150" style="border:2px solid #2ecc71; border-radius:8px;"></canvas>
                <button id="selectAirTank" @click="$router.push('/collection/air')" class="btn" :class="view.vehicleStyles?.air || 'btn-mode'">Воздушный</button>
            </div>
            <!-- SUPER RARE -->
            <div :class="{ 'tank-selected': view.selectedVehicle === 'fire' }">
                <canvas id="fireTankPreview" width="150" height="150" style="border:2px solid #f1c40f; border-radius:8px;"></canvas>
                <button id="selectFireTank" @click="$router.push('/collection/fire')" class="btn" :class="view.vehicleStyles?.fire || 'btn-rare'">Огнемётчик</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'spartan' }">
                <canvas id="spartanTankPreview" width="150" height="150" style="border:2px solid #f1c40f; border-radius:8px;"></canvas>
                <button id="selectSpartanTank" @click="$router.push('/collection/spartan')" class="btn" :class="view.vehicleStyles?.spartan || 'btn-rare'">Спартанский</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'waterjet' }">
                <canvas id="waterjetTankPreview" width="150" height="150" style="border:2px solid #f1c40f; border-radius:8px;"></canvas>
                <button id="selectWaterjetTank" @click="$router.push('/collection/waterjet')" class="btn" :class="view.vehicleStyles?.waterjet || 'btn-rare'">Водомётчик</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'mine' }">
                <canvas id="mineTankPreview" width="150" height="150" style="border:2px solid #f1c40f; border-radius:8px;"></canvas>
                <button id="selectMineTank" @click="$router.push('/collection/mine')" class="btn" :class="view.vehicleStyles?.mine || 'btn-rare'">Минный</button>
            </div>
            <!-- EPIC -->
            <div :class="{ 'tank-selected': view.selectedVehicle === 'ice' }">
                <canvas id="iceTankPreview" width="150" height="150" style="border:2px solid #9b59b6; border-radius:8px;"></canvas>
                <button id="selectIceTank" @click="$router.push('/collection/ice')" class="btn" :class="view.vehicleStyles?.ice || 'btn-char'">Ледяной</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'buratino' }">
                <canvas id="buratinoTankPreview" width="150" height="150" style="border:2px solid #9b59b6; border-radius:8px;"></canvas>
                <button id="selectBuratinoTank" @click="$router.push('/collection/buratino')" class="btn" :class="view.vehicleStyles?.buratino || 'btn-char'">Буратино</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'musical' }">
                <canvas id="musicalTankPreview" width="150" height="150" style="border:2px solid #9b59b6; border-radius:8px;"></canvas>
                <button id="selectMusicalTank" @click="$router.push('/collection/musical')" class="btn" :class="view.vehicleStyles?.musical || 'btn-char'">Музыкальный</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'medical' }">
                <canvas id="medicalTankPreview" width="150" height="150" style="border:2px solid #9b59b6; border-radius:8px;"></canvas>
                <button id="selectMedicalTank" @click="$router.push('/collection/medical')" class="btn" :class="view.vehicleStyles?.medical || 'btn-char'">Медицинский</button>
            </div>
            <!-- LEGENDARY -->
            <div :class="{ 'tank-selected': view.selectedVehicle === 'toxic' }">
                <canvas id="toxicTankPreview" width="150" height="150" style="border:2px solid #1abc9c; border-radius:8px;"></canvas>
                <button id="selectToxicTank" @click="$router.push('/collection/toxic')" class="btn" :class="view.vehicleStyles?.toxic || 'btn-legendary'">Отравляющий</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'mirror' }">
                <canvas id="mirrorTankPreview" width="150" height="150" style="border:2px solid #1abc9c; border-radius:8px;"></canvas>
                <button id="selectMirrorTank" @click="$router.push('/collection/mirror')" class="btn" :class="view.vehicleStyles?.mirror || 'btn-legendary'">Зеркальный</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'egyptian' }">
                <canvas id="egyptianTankPreview" width="150" height="150" style="border:2px solid #1abc9c; border-radius:8px;"></canvas>
                <button id="selectEgyptianTank" @click="$router.push('/collection/egyptian')" class="btn" :class="view.vehicleStyles?.egyptian || 'btn-legendary'">Танк-фараон</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'robot' }">
                <canvas id="robotTankPreview" width="150" height="150" style="border:3px solid #1abc9c; border-radius:8px; background:#0d0d1e;"></canvas>
                <button id="selectRobotTank" @click="$router.push('/collection/robot')" class="btn" :class="view.vehicleStyles?.robot || 'btn-legendary'">Танк-робот</button>
            </div>
            <!-- MYTHIC -->
            <div :class="{ 'tank-selected': view.selectedVehicle === 'illuminat' }">
                <canvas id="illuminatTankPreview" width="150" height="150" style="border:2px solid #8b0000; border-radius:8px;"></canvas>
                <button id="selectIlluminatTank" @click="$router.push('/collection/illuminat')" class="btn" :class="view.vehicleStyles?.illuminat || 'btn-mythic'">👁 Иллюминат</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'plasma' }">
                <canvas id="plasmaTankPreview" width="150" height="150" style="border:2px solid #8b0000; border-radius:8px;"></canvas>
                <button id="selectPlasmaTank" @click="$router.push('/collection/plasma')" class="btn" :class="view.vehicleStyles?.plasma || 'btn-mythic'">Плазменный</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'electric' }">
                <canvas id="electricTankPreview" width="150" height="150" style="border:2px solid #8b0000; border-radius:8px;"></canvas>
                <button id="selectElectricTank" @click="$router.push('/collection/electric')" class="btn" :class="view.vehicleStyles?.electric || 'btn-mythic'">Электрический</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'burovoy' }">
                <canvas id="burovoyTankPreview" width="150" height="150" style="border:2px solid #8b0000; border-radius:8px;"></canvas>
                <button id="selectBurovoyTank" @click="$router.push('/collection/burovoy')" class="btn" :class="view.vehicleStyles?.burovoy || 'btn-mythic'">Буровой</button>
            </div>
            <!-- CHROMATIC -->
            <div :class="{ 'tank-selected': view.selectedVehicle === 'time' }">
                <canvas id="timeTankPreview" width="150" height="150" class="tank-preview-rainbow" style="border-radius:8px;"></canvas>
                <button id="selectTimeTank" @click="$router.push('/collection/time')" class="btn" :class="view.vehicleStyles?.time || 'btn-rainbow'">Временной</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'imitator' }">
                <canvas id="imitatorTankPreview" width="150" height="150" class="tank-preview-rainbow" style="border-radius:8px;"></canvas>
                <button id="selectImitatorTank" @click="$router.push('/collection/imitator')" class="btn" :class="view.vehicleStyles?.imitator || 'btn-rainbow'">Имитатор</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'roman' }">
                <canvas id="romanTankPreview" width="150" height="150" class="tank-preview-rainbow" style="border-radius:8px;"></canvas>
                <button id="selectRomanTank" @click="$router.push('/collection/roman')" class="btn" :class="view.vehicleStyles?.roman || 'btn-rainbow'">Римский</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'kvant' }">
                <canvas id="kvantTankPreview" width="150" height="150" class="tank-preview-rainbow" style="border-radius:8px;"></canvas>
                <button id="selectKvantTank" @click="$router.push('/collection/kvant')" class="btn" :class="view.vehicleStyles?.kvant || 'btn-rainbow'">Квант</button>
            </div>
            <!-- LIMITED -->
            <div id="kamikazeTankEntry" v-show="view.unlocked?.includes('kamikaze')">
                <canvas id="kamikazeTankPreview" width="150" height="150" style="border:2px solid #ff4400; border-radius:8px; box-shadow:0 0 10px #ff4400;"></canvas>
                <button id="selectKamikazeTank" @click="$router.push('/collection/kamikaze')" class="btn" :class="view.vehicleStyles?.kamikaze || 'btn-shop'" style="background:linear-gradient(90deg,#ff4400,#cc2200);border-color:#ff4400;box-shadow:0 0.375rem 0 rgba(120,20,0,0.85);">☠️ Камикадзе</button>
            </div>
            <div id="myasnoyTankEntry" v-show="view.unlocked?.includes('myasnoy')">
                <canvas id="myasnoyTankPreview" width="150" height="150" style="border:2px solid #ff4400; border-radius:8px; box-shadow:0 0 10px #ff4400;"></canvas>
                <button id="selectMyasnoyTank" @click="$router.push('/collection/myasnoy')" class="btn" :class="view.vehicleStyles?.myasnoy || 'btn-shop'" style="background:linear-gradient(90deg,#ff4400,#cc2200);border-color:#ff4400;box-shadow:0 0.375rem 0 rgba(120,20,0,0.85);"><span style="font-family:'Segoe UI Emoji','Noto Color Emoji','Apple Color Emoji',sans-serif;">&#129656;</span> Мясной</button>
            </div>
        </div>
        <!-- Mechs panel -->
        <div id="charGridMechs" v-show="mechs" class="char-grid" style="display:grid; align-items:center; justify-items:center;">
            <div :class="{ 'tank-selected': view.selectedVehicle === 'mechDiy' }">
                <canvas id="mechDiyPreview" width="150" height="150" style="border-radius:8px;"></canvas>
                <button id="selectMechDiy" @click="$router.push('/collection/mechDiy')" class="btn" :class="view.vehicleStyles?.mechDiy || 'btn-mode'">Штурмовой мех</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'mechShield' }">
                <canvas id="mechShieldPreview" width="150" height="150" style="border-radius:8px;"></canvas>
                <button id="selectMechShield" @click="$router.push('/collection/mechShield')" class="btn" :class="view.vehicleStyles?.mechShield || 'btn-shop'">Щитовой мех</button>
            </div>
            <div :class="{ 'tank-selected': view.selectedVehicle === 'mechRocket' }">
                <canvas id="mechRocketPreview" width="150" height="150" style="border-radius:8px;"></canvas>
                <button id="selectMechRocket" @click="$router.push('/collection/mechRocket')" class="btn" :class="view.vehicleStyles?.mechRocket || 'btn-shop'">Ракетный мех</button>
            </div>
        </div>
        <button id="characterCancel" @click="$emit('close')" class="btn btn-secondary dialog-close-button" data-dialog-close>Закрыть</button>
    </div>
</div>


<!-- Tank Detail Modal (hidden by default) -->
<div id="tankDetailModal" v-show="$route.params.vehicle" class="modal-overlay" style="display:flex">
    <div class="modal-box" style="position:relative;">
        <header class="tank-detail-heading">
            <h2 id="tankDetailTitle" class="modal-title">{{ detail.name }}</h2>
            <button id="tankDetailClose" type="button" class="dialog-close-button responsive-close" data-dialog-close
                    @click="$emit('close')" aria-label="Закрыть">
                <span class="close-label">Закрыть</span>
                <span class="close-mark" aria-hidden="true"></span>
            </button>
        </header>
        <p id="tankDetailRarity" style="margin:0 0 4px 0; font-size:20px;"><span :style="detail.rarityStyle">{{ detail.rarityText }}</span></p>
        <div id="tankDetailTrio" v-if="detail.trio" :style="{ '--trio': detail.trio.color }">
            <span style="font-size:24px">{{ detail.trio.icon }}</span>
            <div>
                <strong style="font-size:12px;color:var(--trio);letter-spacing:.8px;text-transform:uppercase">{{ detail.trio.name }}</strong>
                <div style="display:flex;flex-wrap:wrap;gap:5px">
                    <span v-for="member in detail.members" :key="member.name" class="trio-chip" :style="member.style">{{ member.icon }} {{ member.name }}</span>
                </div>
            </div>
        </div>
        <div id="tankDetailTabs" v-if="detail.type === 'myasnoy'" style="display:flex; margin:0 0 12px 0; gap:8px; flex-wrap:wrap;">
            <button v-for="(name,key) of forms" :key="key" :data-myasnoy-tab="key" :aria-pressed="key === detail.tab"
                    @click="game.selectVehicleForm(key)">{{ name }}</button>
        </div>
        <div class="tank-detail-main" style="display:flex; align-items:flex-start; justify-content:space-between; margin-bottom:14px; gap:16px;">
            <canvas id="tankDetailCanvas" width="200" height="200" style="width:200px;height:200px;flex-shrink:0; border:2px solid #444; border-radius:8px;"></canvas>
            <div class="tank-detail-info" style="flex:1; display:flex; flex-direction:column; gap:10px; min-width:0;">
                <div id="tankDetailDescription" style="text-align:left; font-size:14px; line-height:1.5; color:#ddd; white-space:pre-line;">
                    {{ detail.description }}
                </div>
                <div id="tankDetailStats" style="background:rgba(0,0,0,0.35); border-radius:8px; padding:8px 12px; font-size:13px; line-height:1.8; color:#fff; text-align:left;">
                    <div v-for="row in detail.stats" :key="row.stat" class="vehicle-stat">
                        <strong style="width:80px;flex-shrink:0">{{ row.label }}</strong>
                        <div class="stat-bar"><div :style="{ width: row.percent + '%', background: row.color }"></div></div>
                        <span style="margin-left:4px;font-variant-numeric:tabular-nums">{{ row.value }}</span>
                        <span v-if="!detail.owned" style="font-size:12px;opacity:.6;margin-left:6px">🔒</span>
                        <strong v-else-if="!row.cost" style="font-size:11px;color:#f1c40f;margin-left:8px">MAX</strong>
                        <button v-else class="upgrade-btn" :data-type="detail.type" :data-stat="row.stat" :data-cost="row.cost"
                                :disabled="resources.parts < row.cost" @click="game.buyVehicleUpgrade(row)">
                            Ур.{{ row.level + 1 }} · {{ row.cost }}<span class="currency-icon currency-icon--part" aria-label="деталей"></span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
        <div class="tank-detail-actions" style="display:flex; gap:14px; justify-content:center; align-items:stretch;">
            <div id="tankDetailRank" style="flex:1; max-width:200px; min-height:44px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px; padding:6px 10px; background:linear-gradient(135deg,#2c3e50,#1a242f); border:1px solid #f1c40f; border-radius:6px; color:#fff;" role="button" tabindex="0" title="Открыть дорогу мастерства"
                 @click="game.showRankModal(detail.type)" @keydown.enter="game.showRankModal(detail.type)">
                <strong style="color:#f1c40f">Дорога мастерства</strong>
                <span style="font-size:12px;color:#ddd">{{ detail.count }} / {{ detail.next }} <span class="currency-icon currency-icon--trophy"></span></span>
            </div>
            <button id="tankDetailTry" @click="$emit('try')" class="btn btn-mode">⚔️ Испытать</button>
            <button id="tankDetailSelect" :class="view.vehicleAction?.classes" @click="game.selectOrBuyVehicle()">
                <template v-if="view.vehicleAction?.owned">Выбрать</template>
                <template v-else>Купить ({{ view.vehicleAction?.price }} <span class="currency-icon currency-icon--gem" aria-label="гемов"></span>)</template>
            </button>
        </div>
    </div>
</div>
</template>

<style scoped>
#tankDetailTrio { margin:0 0 10px; border:1px solid color-mix(in srgb,var(--trio) 33%,transparent); border-left:3px solid var(--trio); border-radius:8px; padding:8px 12px; display:flex; align-items:center; gap:10px; background:linear-gradient(135deg,color-mix(in srgb,var(--trio) 9%,transparent),color-mix(in srgb,var(--trio) 3%,transparent)); }
.trio-chip { display:inline-flex; gap:4px; border:1px solid; border-radius:20px; padding:3px 9px 3px 7px; font-size:12px; }
#tankDetailTabs button { padding:7px 12px; border-radius:999px; border:1px solid #ff785a47; background:#32080885; color:#d8b3ad; font-size:12px; font-weight:600; cursor:pointer; }
#tankDetailTabs button[aria-pressed=true] { background:linear-gradient(135deg,#7a0000eb,#c42a18e0); color:#fff4ef; border-color:#ff7a44; font-weight:700; }
#tankDetailRank { cursor:pointer; }
.vehicle-stat { display:flex; align-items:center; }
.vehicle-stat + .vehicle-stat { margin-top:9px; }
.stat-bar { width:90px; height:8px; background:#333; border-radius:4px; overflow:hidden; flex-shrink:0; }
.stat-bar div { height:100%; border-radius:4px; }
.upgrade-btn { margin-left:auto; min-width:48px; padding:2px 4px; font-size:10px; border-radius:4px; background:#3498db40; border:1px solid #3498db; color:white; }
.upgrade-btn:disabled { background:#5050502e; border-color:#555; color:#888; }
</style>
