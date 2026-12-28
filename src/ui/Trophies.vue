<script setup>
import CurrencyTotal from './CurrencyTotal.vue';
import { computed } from 'vue';
const props = defineProps({ view: Object, resources: Object });
const road = computed(() => props.view.trophyRoad);
defineEmits(['close']);
const game = window;
</script>

<template>
<!-- Trophy Road modal -->
<div id="trophyRoadModal" :style="{ '--league-color': road?.league.color }" v-show="$route.path === '/trophies'" class="modal-overlay compact-dialog" style="display:flex">
    <div class="modal-box">
        <button type="button" class="modal-close-btn" aria-label="Закрыть" @click="$emit('close')"><span class="close-mark" aria-hidden="true"></span></button>
        <div class="menu-modal-heading">
            <h2 class="modal-title"><span class="menu-art menu-art--trophy" aria-hidden="true"></span> Трофейная дорога</h2>
            <div class="trophy-road-balance">
                <CurrencyTotal kind="trophy" :value="resources.trophies" />
            </div>
        </div>

        <div id="trophyRoadContainer" class="dialog-scroll" style="width:100%; padding:10px;">
            <template v-if="road">
                <div class="trophy-league-summary">
                    <div class="league-emblem" v-html="road.emblem"></div>
                    <div class="league-caption">ВАША ЛИГА</div>
                    <strong>{{ road.league.name }}</strong>
                    <div>{{ resources.trophies }} / {{ road.target }} трофеев</div>
                    <div class="league-progress"><span :style="{ width: road.progress + '%' }"></span></div>
                    <small>{{ road.next ? 'Следующая лига: ' + road.next : 'Цель Трофейной дороги: ' + road.target + ' трофеев' }}</small>
                </div>
                <template v-for="row of road.rows" :key="row.index">
                    <div v-if="row.heading" class="trophy-stage trophy-league-stage" :style="{ '--league-color': row.color }">
                        <span v-html="row.emblem"></span><span>{{ row.heading }}</span>
                    </div>
                    <div class="trophy-item" :class="{ claimed: row.claimed, available: row.available }" :style="{ '--league-color': row.color }">
                        <div class="trophy-milestone">{{ row.reward.trophies }} <span class="currency-icon currency-icon--trophy" role="img" aria-label="трофеев"></span></div>
                        <div class="trophy-reward">
                            <div v-if="row.reward.type === 'container' || row.reward.type === 'containers'" class="container-reward-label">
                                <img class="container-thumbnail" :src="game.ContainerArt.thumbnail(row.reward.level)" alt="" width="60" height="50">
                                <span>{{ row.reward.reward }}</span>
                            </div>
                            <div v-else v-html="row.reward.reward"></div>
                        </div>
                        <button v-if="!row.start" class="trophy-claim" :disabled="!row.available" @click="game.claimTrophyReward(row.index)">
                            {{ row.claimed ? 'Получено' : row.available ? 'Получить' : 'Заблокировано' }}
                        </button>
                    </div>
                </template>
            </template>
        </div>

        <div class="road-footer dialog-close-footer">
            <button id="closeTrophyRoad" @click="$emit('close')" class="btn btn-secondary dialog-close-button" data-dialog-close>Закрыть</button>
        </div>
    </div>
</div>

<!-- Trophy road vehicle choice -->
<div id="choiceModal" v-if="view.choice" :style="{ '--league-color': view.choice.color }" class="modal-overlay" style="display:flex; z-index:200;">
    <div class="modal-box choice-box">
        <div class="choice-kicker">ДОРОГА ТРОФЕЕВ · ОСОБАЯ НАГРАДА</div>
        <h2 class="modal-title">ВЫБЕРИ ТЕХНИКУ</h2>
        <p class="choice-intro">Можно получить только один вариант. Выбор можно отложить.</p>
        <div class="choice-options">
            <button v-for="(unit,index) of view.choice.options" :key="unit.type" type="button"
                    :id="'choiceOption' + (index + 1)" class="choice-option" :class="{ 'is-selected': view.choice.selected === index }"
                    :aria-pressed="view.choice.selected === index" @click="game.selectChoiceOption(index)">
                <span class="choice-preview"><canvas :id="'choiceCanvas' + (index + 1)" width="120" height="120"
                    @vue:mounted="game.drawChoicePreview($event.el, unit.type)"></canvas></span>
                <strong :id="'choiceName' + (index + 1)">{{ unit.name }}</strong>
                <span :id="'choiceStatus' + (index + 1)" class="choice-status">{{ unit.owned ? 'Уже открыт · 50 гемов вместо танка' : 'Новая техника' }}</span>
                <span class="choice-option-action">ВЫБРАТЬ</span>
            </button>
        </div>
        <div v-if="view.choice.selected >= 0" id="choiceConfirmation" class="choice-confirmation" style="display:block">
             <h3 id="choiceConfirmTitle">Выбрать «{{ view.choice.options[view.choice.selected].name }}»?</h3>
             <p id="choiceConfirmDesc">{{ view.choice.options[view.choice.selected].owned ? 'Этот танк уже открыт. Вместо него вы получите 50 гемов.' : view.choice.options[view.choice.selected].description || 'После подтверждения второй вариант будет недоступен.' }}</p>
             <div class="choice-actions">
                <button id="choiceConfirmBtn" class="btn btn-gold" @click="game.confirmChoice()">ПОДТВЕРДИТЬ</button>
                <button class="btn btn-secondary" @click="game.cancelChoiceSelection()">Назад</button>
             </div>
        </div>
        <div v-else id="choiceCancelContainer" class="choice-cancel">
             <button class="btn btn-secondary" @click="view.choice = false">Позже</button>
        </div>
    </div>
</div>
<div v-if="view.road" id="rankModal" class="tank-road-overlay" @click.self="view.road = null">
    <div class="modal-box tank-road-box">
        <div class="tank-road-header">
            <button type="button" class="tank-road-close" aria-label="Закрыть" @click="view.road = null"><span class="close-mark" aria-hidden="true"></span></button>
            <div class="tank-road-kicker">ДОРОГА МАСТЕРСТВА</div>
            <h2 class="modal-title">{{ view.road.name }}</h2>
            <p>Трофеи: {{ view.road.current }} · Рекорд: {{ view.road.best }} / 10000</p>
            <div class="tank-road-progress"><span :style="{ width: Math.min(100, view.road.best / 100) + '%' }"></span></div>
        </div>
        <div class="tank-road-list">
            <div v-for="row in view.road.rows" :key="row.step" :data-step="row.step" class="tank-road-row"
                 :class="{ 'is-open': row.unlocked, 'is-major': row.isTitle, 'is-claimed': row.claimed }">
                <div class="tank-road-reward-text"><strong>{{ row.step }} 🏆</strong></div>
                <div class="tank-road-reward-icon" v-html="row.icon"></div>
                <div class="tank-road-reward-text"><span>{{ row.label }}</span><span v-html="row.title"></span></div>
                <button type="button" class="btn btn-gold" :disabled="!row.unlocked || row.claimed" @click="view.road.claim(row.step)">
                    {{ row.claimed ? 'Получено' : row.unlocked ? 'Получить' : 'Закрыто' }}
                </button>
            </div>
        </div>
        <div class="road-footer tank-road-footer"><button class="btn btn-secondary dialog-close-button" @click="view.road = null">Закрыть</button></div>
    </div>
</div>
<div v-if="view.reveal" id="tankRoadReveal" class="mastery-reveal" :class="{ 'trophy-reveal': view.reveal.leagueColor }"
     :style="{ '--league-color': view.reveal.leagueColor }">
    <div class="modal-box mastery-reveal-card">
        <div class="mastery-reveal-topline"><span>MEGARE • НАГРАДА</span><span>{{ view.reveal.index + 1 }} / {{ view.reveal.count }}</span></div>
        <p class="mastery-reveal-caption">{{ view.reveal.title }}</p>
        <div class="mastery-reveal-display" :class="{ 'mastery-reveal-display--background': view.reveal.background }">
            <div class="mastery-reveal-art" v-html="view.reveal.art"></div>
        </div>
        <h2>{{ view.reveal.label }}</h2>
        <div class="mastery-reveal-divider"></div>
        <p class="mastery-reveal-hint" :hidden="!view.reveal.hint">{{ view.reveal.hint }}</p>
        <button class="btn btn-gold" @click="view.reveal.next()">ПРОДОЛЖИТЬ</button>
    </div>
</div>
</template>
