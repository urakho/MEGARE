<script setup>
import { onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { newsData } from '../news.js';

const router = useRouter();
const closeButton = ref(null);
const content = ref(null);
const close = () => router.replace('/');

function handleKey(event) {
    // F5 also runs the game's normal return-to-menu handler.
    if (event.key === 'F5') {
        close();
        return;
    }
    event.stopPropagation();
    if (event.key === 'Escape') {
        event.preventDefault();
        close();
    } else if (event.key === 'Tab') {
        event.preventDefault();
        const next = document.activeElement === closeButton.value ? content.value : closeButton.value;
        next.focus();
    }
}

onMounted(() => {
    closeButton.value.focus();
    document.addEventListener('keydown', handleKey, true);
});
onUnmounted(() => {
    document.removeEventListener('keydown', handleKey, true);
    document.getElementById('newsBadge')?.focus();
});
</script>

<template>
    <div id="newsModal" class="modal-overlay compact-dialog" style="display:flex; z-index:220;"
         role="dialog" aria-modal="true" aria-labelledby="newsHeading"
         @click.self="close">
        <div class="modal-box">
            <h2 id="newsHeading" class="modal-title"><span class="menu-art menu-art--news" aria-hidden="true"></span> Новости</h2>
            <div id="newsContent" ref="content" class="dialog-scroll" tabindex="0">
                <div v-for="item in newsData" :key="item.title" class="news-item">
                    <p><strong>{{ item.title }}</strong></p>
                    <p class="news-date">{{ item.dateLabel || 'Дата' }}: {{ item.date }}</p>
                    <!-- Release notes ship with the game and contain authored inline markup. -->
                    <p v-for="(line, index) in item.content" :key="index" v-html="line"></p>
                </div>
            </div>
            <div class="news-actions">
                <button id="newsClose" ref="closeButton" type="button" class="btn btn-secondary" aria-label="Закрыть" @click="close">
                    <span class="close-label">Закрыть</span>
                    <span class="close-icon" aria-hidden="true">×</span>
                </button>
            </div>
        </div>
    </div>
</template>

<style scoped>
.news-item { background: rgba(255,255,255,0.05); padding: 12px; border-radius: 8px; margin-bottom: 12px; }
.news-date { margin: 6px 0; font-style: italic; color: #b0c4c9; }
.news-actions { margin-top: 12px; text-align: center; }
.close-icon { display: none; }
@media (max-width: 600px), (pointer: coarse) {
    .news-actions { position: absolute; top: 6px; right: 8px; margin: 0; z-index: 2; }
    #newsClose { width: 44px; height: 44px; padding: 0; border-radius: 50%; background: #293846; font-size: 24px; }
    .close-label { display: none; }
    .close-icon { display: inline; }
}
</style>
