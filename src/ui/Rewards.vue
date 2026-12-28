<script setup>
import { nextTick, watch } from 'vue';

const props = defineProps({ view: Object });
const game = window;
watch(() => props.view.container && props.view.containerIntro, async intro => {
    if (intro) {
        await nextTick();
        if (props.view.container && props.view.containerIntro) document.getElementById('containerFlowPreview')?.focus();
    }
});
watch(() => props.view.container && props.view.inlineReward && !props.view.rewardLocked, async ready => {
    if (ready) {
        await nextTick();
        if (props.view.inlineReward && !props.view.rewardLocked) document.getElementById('rewardClaimBtn')?.focus();
    }
});

function openContainer(event) {
    if (props.view.containerIntro && !event.repeat) game.handleContainerClick();
}

function ignoreRepeatedRewardKey(event) {
    if (props.view.inlineReward && event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
}
</script>

<template>
<!-- Container reveal flow -->
<div id="containerFlowModal" v-show="view.container" @click.self="game.cancelContainer()" class="modal-overlay" style="display:flex;z-index:170">
    <div class="container-flow-box">
        <div class="container-flow-content">
            <canvas id="containerFlowPreview" @click="openContainer" @keydown.enter.prevent="openContainer" @keydown.space.prevent="openContainer" class="container-flow-img" width="300" height="250" role="button" :tabindex="view.containerIntro ? 0 : -1" :aria-disabled="!view.containerIntro" aria-label="Открыть контейнер"></canvas>
            <div class="container-flow-text-group">
                <p id="containerFlowText" @click="openContainer" class="container-flow-text">{{ view.containerText }}</p>
                <p class="container-flow-hint" v-show="view.containerIntro">👆 Нажми на контейнер, чтобы его открыть</p>
            </div>
            <div id="containerRewardStage" class="container-reward-stage" :hidden="!view.inlineReward"></div>
            <div id="containerDropArea" class="container-drop-area"></div>
            <button id="containerFlowCancel" v-show="view.containerIntro" :disabled="!view.containerIntro" @click="game.closeContainerFlow()" class="btn btn-secondary container-flow-cancel">Отмена</button>
        </div>
    </div>
</div>
<!-- Reward Modal -->
<div id="rewardModal" v-show="view.reward" style="display:flex" class="reward-overlay">
    <Teleport to="#containerRewardStage" :disabled="!view.inlineReward">
        <div class="reward-box">
        <div class="reward-title" id="rewardTitle" :style="{ color: view.chromatic ? '#f1c40f' : view.rewardColor }">{{ view.rewardTitle }}</div>
        <div id="rewardIconContainer"></div>
        <div class="reward-amount" id="rewardAmount" :style="{ color: view.rewardColor }"
            :class="{ 'reward-glitch-multiplier': view.multiplier, 'reward-rainbow': view.chromatic }">{{ view.rewardAmount }}</div>
        <div class="reward-desc" id="rewardDesc" :style="{ color: view.chromatic ? '#bdc3c7' : '' }">{{ view.rewardDesc }}</div>
        <button class="reward-btn" id="rewardClaimBtn" :disabled="view.rewardLocked" @keydown="ignoreRepeatedRewardKey" @click="view.claimReward?.()">{{ view.rewardLabel }}</button>
    </div>
    </Teleport>
</div>
</template>

<style scoped>
.reward-rainbow {
    background: linear-gradient(to right, red, #ff7f00, yellow, lime, blue, #4b0082, #8b00ff);
    background-size: 200% auto;
    background-clip: text;
    -webkit-text-fill-color: transparent;
    animation: rainbowText 2s linear infinite;
    text-shadow: none;
}
</style>
