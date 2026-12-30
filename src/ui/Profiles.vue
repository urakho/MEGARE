<script setup>
import { computed, ref } from 'vue';
defineEmits(['close']);
const { view } = defineProps({ view: Object });
const game = window;
const draft = ref(null);
const expanded = ref(false);
const selected = computed(() => draft.value?.titles.find(item => item.id === draft.value.title));
function edit(index) {
    expanded.value = false;
    draft.value = game.profileDraft(index);
    view.editingProfile = true;
}
function save() {
    if (!draft.value.name.trim()) return document.getElementById('profileEditName').focus();
    game.saveProfileEdit(draft.value);
}
function enter(index) {
    game.saveProgress();
    game.switchProfile(index);
}
function remove() {
    const target = view.deleteTarget;
    view.deleteTarget = null;
    if (target) game.deleteProfile(target.idx);
}
</script>

<template>
<!-- Profiles modal -->
<div id="profilesModal" v-show="$route.path === '/profiles'" class="modal-overlay compact-dialog" style="display:flex">
    <div class="modal-box profile-panel">
        <button type="button" class="modal-close-btn" aria-label="Закрыть" @click="$emit('close')"><span class="close-mark" aria-hidden="true"></span></button>
        <div class="profile-panel-heading"><h2 class="modal-title">Профили</h2></div>
        <div id="profilesList" class="dialog-scroll">
            <div v-for="p of view.profiles" :key="p.idx" class="profile-card" :class="['profile-bg--' + p.background, { 'profile-card--active': p.active }]">
                <div class="profile-card-avatar" data-keep-emoji v-html="p.avatarArt"></div>
                <div class="profile-card-info">
                    <div class="profile-card-name" data-keep-emoji>{{ p.name }}</div>
                    <span v-if="p.active" class="profile-active-label">АКТИВНЫЙ</span>
                    <div class="profile-card-stats">
                        <span v-if="p.label" :style="{ color: p.color, textShadow: '0 0 6px ' + p.color + '88' }" style="font-size:11px;font-weight:700">
                            <span v-html="p.badge"></span>{{ p.label }} ·
                        </span>
                        🏆 {{ p.trophies }} трофеев
                    </div>
                </div>
                <div class="profile-card-actions">
                    <button v-if="p.active" class="btn profile-card-edit" @click="edit(p.idx)">Изменить</button>
                    <button v-else class="btn profile-card-enter" @click="enter(p.idx)">Войти</button>
                    <button v-if="view.profiles.length > 1" class="btn profile-card-delete" @click="view.deleteTarget = p">Удалить</button>
                </div>
            </div>
        </div>
        <div class="dialog-actions">
            <button id="profileCreateBtn" @click="edit(-1)" class="btn btn-primary">Новый профиль</button>
            <button id="profilesCloseBtn" @click="$emit('close')" class="btn btn-secondary" data-dialog-close>Закрыть</button>
        </div>
    </div>
</div>

<!-- Profile delete confirmation modal -->
<div id="profileDeleteModal" v-show="view.deleteTarget" class="modal-overlay" style="display:flex;">
    <div class="modal-box" style="max-width:380px;width:92%;text-align:center;">
        <div style="font-size:48px;margin-bottom:10px;">🗑️</div>
        <h2 class="modal-title" style="margin-bottom:10px;">Удалить профиль?</h2>
        <p id="profileDeleteMsg" style="color:#ccc;font-size:14px;margin:0 0 14px;">Вы уверены, что хотите удалить профиль «{{ view.deleteTarget?.name }}»?</p>
        <p style="color:#e74c3c;font-size:13px;margin:0 0 22px;">⚠️ Весь прогресс этого аккаунта будет безвозвратно потерян!</p>
        <div style="display:flex;gap:12px;justify-content:center;">
            <button id="profileDeleteConfirmBtn" @click="remove" class="btn" style="background:linear-gradient(135deg,#c0392b,#e74c3c);color:#fff;padding:11px 24px;font-size:14px;border-radius:10px;">🗑 Удалить</button>
            <button id="profileDeleteCancelBtn" @click="view.deleteTarget = null" class="btn btn-secondary" style="padding:11px 20px;font-size:14px;border-radius:10px;">✕ Отмена</button>
        </div>
    </div>
</div>

<!-- Profile edit / create modal -->
<div id="profileEditModal" v-if="view.editingProfile && draft" class="modal-overlay compact-dialog" style="display:flex;">
    <div class="modal-box profile-panel profile-edit-panel">
        <button type="button" class="modal-close-btn" aria-label="Закрыть" @click="view.editingProfile = false"><span class="close-mark" aria-hidden="true"></span></button>
        <div class="profile-panel-heading"><h2 class="modal-title" id="profileEditTitle">{{ draft.index < 0 ? 'Новый профиль' : 'Редактирование профиля' }}</h2></div>
        <div class="profile-edit-content dialog-scroll">
            <div id="profileSelectedTank" class="profile-selected-tank">🎮 Выбранный танк: {{ draft.tank }}</div>

            <!-- Avatar preview -->
            <div class="profile-preview" :class="'profile-bg--' + draft.background">
                <div id="profileEditAvatarPreview" class="profile-preview-avatar" :style="{ background: game.profileAvatarColor(draft.avatar) }" v-html="game.profileAvatarMarkup(draft.avatar, 56)"></div>
                <strong>Иконка профиля</strong>
            </div>

            <!-- Predefined avatars grid -->
            <div id="profileAvatarGrid">
                <template v-for="tier of draft.avatars" :key="tier.label">
                    <div :class="tier.special ? 'tank-road-avatar-heading' : 'avatar-heading'" :style="{ color: tier.labelColor }">{{ tier.label }}</div>
                    <div :class="tier.special ? 'tank-road-avatar-grid' : 'avatar-row'">
                        <button v-for="av in tier.items" :key="av" class="profile-avatar-opt" :data-av="av"
                                :class="{ 'tank-road-avatar-option': tier.special }" :aria-pressed="av === draft.avatar"
                                :title="av === 'img:economy-veteran' ? 'Ветеран экономики' : tier.special ? undefined : game.profileAvatarName(av)"
                                :style="{ background: av === 'img:economy-veteran' ? game.profileAvatarColor(av) : tier.bg,
                                          borderColor: tier.border, outline: av === draft.avatar ? '3px solid #2ecc71' : 'none' }"
                                @click="draft.avatar = av" v-html="game.profileAvatarMarkup(av, tier.special ? 40 : 36)"></button>
                    </div>
                </template>
            </div>

            <div class="profile-background-field">
                <span>Фон профиля</span>
                <div id="profileBackgroundOptions">
                    <div v-for="group in draft.backgrounds" :key="group.label" class="profile-background-group">
                        <div class="profile-background-group-title">{{ group.label }}</div>
                        <div class="profile-background-options">
                            <button v-for="item in group.items" :key="item.name" class="profile-background-option"
                                    :class="'profile-bg--' + item.name" :title="item.title" :aria-label="item.title"
                                    :aria-pressed="draft.background === item.name" @click="draft.background = item.name"></button>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Nickname input -->
            <div class="profile-name-field">
                <label for="profileEditName">Никнейм</label>
                <input id="profileEditName" v-model="draft.name" type="text" maxlength="24" placeholder="Введите никнейм">
            </div>

            <!-- Title selection (populated by JS when titles are unlocked) -->
            <div v-if="draft.index >= 0" id="profileEditTitleSection">
                <button class="title-header" :aria-expanded="expanded" @click="expanded = !expanded">
                    👑 Звание
                    <span id="titleCurrentLabel" :style="{ color: selected?.color || '#888' }">{{ selected ? '«' + selected.name + '»' : draft.titles.length ? 'Без звания' : '🔒 Нет званий' }}</span>
                    <span id="titleChevron">{{ expanded ? '▲' : '▼' }}</span>
                </button>
                <div id="titleSelectBody" v-show="expanded">
                    <div v-if="!draft.titles.length" style="padding:10px;color:#888;font-size:12px">🔒 Наберите 8000 🏆 на любом танке, чтобы получить уникальное звание</div>
                    <template v-else>
                        <button data-title-id="none" :aria-pressed="draft.title === 'none'" @click="draft.title = 'none'">— Без звания</button>
                        <button v-for="item in draft.titles" :key="item.id" class="profile-title-option" :data-title-id="item.id"
                                :style="{ '--title-color': item.color }" :aria-pressed="draft.title === item.id" @click="draft.title = item.id">
                            <span v-html="item.badge"></span>
                            <span><strong class="profile-title-name">«{{ item.name }}»</strong><br><small>{{ item.source }}</small></span>
                        </button>
                    </template>
                </div>
            </div>
        </div>

        <div class="profile-actions">
            <button id="profileEditSave" @click="save" class="btn profile-primary">Сохранить</button>
            <button id="profileEditCancel" @click="view.editingProfile = false" class="btn btn-secondary" data-dialog-close>Отмена</button>
        </div>
    </div>
</div>
</template>

<style scoped>
.avatar-heading { width:100%; font-size:11px; text-align:left; padding:2px 2px 4px; letter-spacing:.03em; font-weight:600; }
.avatar-row { display:flex; flex-wrap:wrap; justify-content:center; gap:6px; margin-bottom:8px; }
.avatar-row button { position:relative; box-sizing:border-box; padding:0; width:40px; height:40px; border:1px solid; border-radius:4px; cursor:pointer; display:flex; align-items:center; justify-content:center; overflow:hidden; }
.title-header { display:flex; justify-content:space-between; padding:7px 10px; border:0; border-top:1px solid #f1c40f38; color:#f1c40f; background:#0003; font-size:12px; font-weight:700; }
#titleCurrentLabel { flex:1; text-align:right; padding-right:6px; }
#profileEditTitleSection button { width:100%; border-radius:8px; cursor:pointer; }
#titleSelectBody button { text-align:left; padding:8px 12px; margin-top:6px; border:2px solid #ffffff1f; background:#ffffff08; color:white; }
#titleSelectBody button[aria-pressed=true] { color:var(--title-color,#f1c40f); border-color:currentColor; background:color-mix(in srgb, currentColor 13%, transparent); }
#titleSelectBody small { color:#888; }
</style>
