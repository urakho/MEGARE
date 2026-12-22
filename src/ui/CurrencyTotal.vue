<script setup>
defineProps({ kind: String, value: Number });
const colors = { coin: '#f1c40f', token: '#64c9ec', gem: '#2ecc71', part: '#95a5a6', trophy: '#e67e22' };
const labels = { coin: 'Монеты', token: 'Жетоны', gem: 'Кристаллы', part: 'Детали', trophy: 'Трофеи' };
</script>

<template>
    <span class="currency-total" :style="{ color: colors[kind] }" :aria-label="labels[kind]">
        <span class="currency-icon" :class="'currency-icon--' + kind" aria-hidden="true"></span>
        <span :class="'currency-' + kind">{{ value ?? 0 }}</span>
    </span>
</template>
