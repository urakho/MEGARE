<script setup>
defineEmits(['close']);
defineProps({ view: Object });
const game = window;
</script>

<template>
<!-- Achievements Modal -->
<div id="achievementsModal" v-show="$route.path === '/achievements'" class="modal-overlay compact-dialog" style="display:flex">
    <div class="modal-box">
        <button type="button" class="modal-close-btn" aria-label="Закрыть" @click="$emit('close')"><span class="close-mark" aria-hidden="true"></span></button>
        <h2 class="modal-title"><span class="menu-art menu-art--achievement" aria-hidden="true"></span> ДОСТИЖЕНИЯ</h2>
        <div id="achievementsList" class="dialog-scroll">
            <template v-for="(group, index) in view.achievements" :key="group.title">
                <div class="achievement-section-title" :style="{ marginTop: index ? '16px' : '' }">{{ group.title }}</div>
                <div v-for="a of group.cards" :key="a.id" class="achievement-card"
                     :class="a.claimed ? 'achievement-claimed' : a.locked ? 'achievement-locked' : a.completed ? 'achievement-ready' : ''">
                    <div class="achievement-icon">{{ a.icon }}</div>
                    <div class="achievement-body">
                        <div class="achievement-name">{{ a.name }}</div>
                        <div class="achievement-desc">{{ a.desc }}</div>
                        <template v-if="a.target && !a.claimed">
                            <div v-if="a.completed" class="achievement-progress-text" style="color:#f1c40f;">✔ Условие выполнено!</div>
                            <template v-else>
                                <div v-if="!a.locked" class="achievement-progress-wrap"><div class="achievement-progress-bar" :style="{ width: a.percent + '%' }"></div></div>
                                <div class="achievement-progress-text">{{ a.current }} / {{ a.target }} побед</div>
                            </template>
                        </template>
                        <div class="achievement-reward-label container-reward-label">
                            <img v-if="a.reward.type !== 'icon'" class="container-thumbnail" :src="game.ContainerArt.thumbnail(a.reward.type)" alt="" width="60" height="50">
                            <span>Награда: {{ a.rewardDesc }}</span>
                        </div>
                    </div>
                    <div class="achievement-action">
                        <div v-if="a.claimed" class="achievement-status claimed">✔ Получено</div>
                        <div v-else-if="a.locked" class="achievement-status locked">🔒</div>
                        <button v-else-if="a.completed" class="btn btn-achievements achievement-claim-btn" @click="game.claimAchievement(a.id)">Получить</button>
                        <div v-else class="achievement-status in-progress">В процессе</div>
                    </div>
                </div>
            </template>
        </div>
        <div class="dialog-close-footer" style="text-align:center; margin-top:14px; flex-shrink:0;">
            <button id="achievementsModalClose" @click="$emit('close')" class="btn btn-secondary dialog-close-button" data-dialog-close>Закрыть</button>
        </div>
    </div>
</div>
</template>
