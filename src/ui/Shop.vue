<script setup>
import CurrencyTotal from './CurrencyTotal.vue';
import { computed, nextTick, ref, watch, watchPostEffect } from 'vue';
import { useRoute } from 'vue-router';

const game = window;
const route = useRoute();
const tab = ref('shopTabContainers');
const promo = ref('');
const result = ref({});
const props = defineProps({ view: Object, resources: Object });
const offerGrid = ref(null);
const offers = computed(() => (props.view.offers || []).filter(offer => !offer.empty));
const deck = computed(() => offers.value.filter(offer => offer.hidden));
const cardBack = computed(() => deck.value.length ? game.CosmeticShop.cardBackArt(props.view.shopCardBack) : null);
const slots = computed(() => {
    const stackIndex = props.view.shopStackIndex;
    const finalCard = offers.value.find(offer => offer.index === stackIndex);
    // The last card lands in the space freed by the stack.
    if (finalCard) return [finalCard, ...offers.value.filter(offer => offer !== finalCard)];
    if (deck.value.length) return [{ index: -1, hidden: true }, ...offers.value];
    return offers.value;
});
watchPostEffect(onCleanup => {
    if (tab.value !== 'shopTabCosmetics' || !deck.value.length || !offerGrid.value) return;
    const grid = offerGrid.value;
    const flight = grid.querySelector('.cosmetic-flight');
    if (!flight) return;
    const destination = flight.parentElement;
    const stack = grid.firstElementChild;
    function positionFlight() {
        flight.style.setProperty('--deal-x', (stack.offsetLeft - destination.offsetLeft) + 'px');
        flight.style.setProperty('--deal-y', (stack.offsetTop - destination.offsetTop) + 'px');
    }
    positionFlight();
    const resize = new ResizeObserver(positionFlight);
    resize.observe(grid);
    onCleanup(() => resize.disconnect());
    const pane = grid.parentElement;
    if (destination === stack) {
        pane.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
        const target = destination.getBoundingClientRect();
        const viewport = pane.getBoundingClientRect();
        if (target.top + target.height / 2 > viewport.bottom) {
            pane.scrollBy({ top: target.bottom - viewport.bottom + 8, behavior: 'smooth' });
        }
    }
});
watch(() => route.path, () => {
    tab.value = 'shopTabContainers';
    promo.value = '';
    result.value = {};
});
async function select(name) {
    if (tab.value === name) return;
    tab.value = name;
    await nextTick();
    if (name === 'shopTabCosmetics') game.CosmeticShop.open();
    else game.CosmeticShop.close();
}
function activate() {
    result.value = game.activatePromo(promo.value);
    if (result.value.ok) promo.value = '';
}
defineEmits(['close']);
</script>

<template>
<!-- Shop modal (hidden by default) -->
<div id="shopModal" :class="{ 'mobile-controls-layout': view.mobile }" v-show="$route.path === '/shop'" class="modal-overlay compact-dialog" style="display:flex">
    <div class="modal-box" :class="{ 'shop-box--cosmetics': tab === 'shopTabCosmetics' }">
        <button type="button" class="modal-close-btn" aria-label="Закрыть" @click="$emit('close')"><span class="close-mark" aria-hidden="true"></span></button>
        <div class="menu-modal-heading">
        <h2 class="modal-title">🛒 Магазин</h2>
        <div class="menu-modal-balances" style="display:flex; justify-content:center; gap:20px; margin-bottom:15px; font-weight:bold; font-size:18px; background:rgba(0,0,0,0.3); padding:8px; border-radius:8px;">
            <CurrencyTotal kind="coin" :value="resources.coins" />
            <CurrencyTotal kind="token" :value="resources.tokens" />
            <CurrencyTotal kind="gem" :value="resources.gems" />
            <CurrencyTotal kind="part" :value="resources.parts" />
        </div>
        </div>

        <!-- Shop tab buttons -->
        <div class="shop-tabs">
            <button class="shop-tab-btn" data-shop-tab="shopTabContainers" :class="{ 'shop-tab-active': tab === 'shopTabContainers' }" @click="select('shopTabContainers')">📦 Боксы</button>
            <button class="shop-tab-btn" data-shop-tab="shopTabCosmetics" :class="{ 'shop-tab-active': tab === 'shopTabCosmetics' }" @click="select('shopTabCosmetics')">
                <svg width="18" height="18" viewBox="0 0 28 28" aria-hidden="true" style="flex-shrink:0;overflow:visible;">
                    <path d="M14 2.5 25.5 14 14 25.5 2.5 14Z" fill="rgba(100,225,195,.14)" stroke="#61ddc1" stroke-width="1.6"/>
                    <path d="M14 6.5 16 12l5.5 2-5.5 2-2 5.5-2-5.5L6.5 14l5.5-2Z" fill="#92ffdb" stroke="#338c7a" stroke-width=".8"/>
                </svg>Косметика <span id="cosmeticShopBadges" v-html="view.shopBadges" class="cosmetic-shop-badges"></span>
            </button>
            <button class="shop-tab-btn" data-shop-tab="shopTabLimited" :class="{ 'shop-tab-active': tab === 'shopTabLimited' }" @click="select('shopTabLimited')" style="display:inline-flex;align-items:center;gap:6px;">
                <svg width="18" height="18" viewBox="0 0 28 28" style="flex-shrink:0;overflow:visible;">
                    <circle cx="14" cy="14" r="12" fill="rgba(233,30,99,0.15)" stroke="#e91e63" stroke-width="1.5"/>
                    <line x1="14" y1="3" x2="14" y2="5" stroke="#e91e63" stroke-width="1" stroke-linecap="round" opacity="0.6"/>
                    <line x1="14" y1="23" x2="14" y2="25" stroke="#e91e63" stroke-width="1" stroke-linecap="round" opacity="0.6"/>
                    <line x1="3" y1="14" x2="5" y2="14" stroke="#e91e63" stroke-width="1" stroke-linecap="round" opacity="0.6"/>
                    <line x1="23" y1="14" x2="25" y2="14" stroke="#e91e63" stroke-width="1" stroke-linecap="round" opacity="0.6"/>
                    <circle cx="14" cy="14" r="1.2" fill="#e91e63"/>
                    <g style="transform-origin:14px 14px;animation:rotateClock 12s linear infinite;">
                        <line x1="14" y1="14" x2="14" y2="9" stroke="#e91e63" stroke-width="1.2" stroke-linecap="round" opacity="0.8"/>
                    </g>
                    <g style="transform-origin:14px 14px;animation:rotateClock 4s linear infinite;">
                        <line x1="14" y1="14" x2="14" y2="5.5" stroke="#e91e63" stroke-width="1.2" stroke-linecap="round"/>
                    </g>
                </svg>
                Лимитированное
            </button>
            <button class="shop-tab-btn" data-shop-tab="shopTabOther" :class="{ 'shop-tab-active': tab === 'shopTabOther' }" @click="select('shopTabOther')">🎟️ Другое</button>
        </div>

        <!-- BOXES TAB -->
        <div id="shopTabContainers" v-show="tab === 'shopTabContainers'" class="shop-tab-pane" style="display:grid">
            <!-- Section: Контейнеры -->
            <p style="width:80%;text-align:left;margin:4px 0 8px 0;font-size:13px;font-weight:700;color:#aaa;letter-spacing:0.08em;text-transform:uppercase;">📦 Контейнеры</p>
            <div class="container-shop-card" data-container-type="mini">
                <canvas class="container-shop-art" data-container-art="mini" width="240" height="200" role="img" aria-label="Мини-контейнер"></canvas>
                <p class="container-shop-name">Мини-контейнер</p>
                <p style="margin:5px 0; font-size:14px;">Небольшой контейнер только с монетами.</p>
                <span class="container-shop-price">{{ view.containerPrices?.mini }} жетонов</span>
                <button id="buyMiniContainer" class="btn btn-secondary shop-buy-button" @click="game.showContainerFlow('mini')">Купить</button>
            </div>
            <div class="container-shop-card" data-container-type="bronze">
                <canvas class="container-shop-art" data-container-art="bronze" width="240" height="200" role="img" aria-label="Бронзовый контейнер"></canvas>
                <p class="container-shop-name">Бронзовый контейнер</p>
                <p style="margin:5px 0; font-size:14px;">Монеты, гемы, иконки и фоны. Танки не выпадают.</p>
                <span class="container-shop-price">{{ view.containerPrices?.bronze }} жетонов</span>
                <button id="buyContainer" class="btn btn-secondary shop-buy-button" @click="game.showContainerFlow('bronze')">Купить</button>
            </div>
            <div class="container-shop-card" data-container-type="glitch">
                <canvas class="container-shop-art" data-container-art="glitch" width="240" height="200" role="img" aria-label="Глючный контейнер"></canvas>
                <p class="container-shop-name"><span class="glitch-label">Глючный контейнер</span><span class="glitch-distortion" aria-hidden="true">Гл_чный к█нтейнер</span></p>
                <p style="margin:5px 0; font-size:14px;">Нестабильные награды и цифровые сбои.</p>
                <span class="container-shop-price">{{ view.containerPrices?.glitch }} жетонов</span>
                <button id="buyGlitchContainer" class="btn btn-secondary shop-buy-button" @click="game.showContainerFlow('glitch')"><span class="glitch-label">Купить</span><span class="glitch-distortion" aria-hidden="true">Ку█ить</span></button>
            </div>
            <div class="container-shop-card" data-container-type="legendary">
                <canvas class="container-shop-art" data-container-art="legendary" width="240" height="200" role="img" aria-label="Легендарный контейнер"></canvas>
                <p class="container-shop-name">Легендарный контейнер</p>
                <p style="margin:5px 0; font-size:14px;">Монеты, гемы, косметика и шанс на танк.</p>
                <span class="container-shop-price">{{ view.containerPrices?.legendary }} жетонов</span>
                <button id="buySuperContainer" class="btn btn-secondary shop-buy-button" @click="game.showContainerFlow('legendary')">Купить</button>
            </div>
            <div class="container-shop-card" data-container-type="mythic">
                <canvas class="container-shop-art" data-container-art="mythic" width="240" height="200" role="img" aria-label="Мифический контейнер"></canvas>
                <p class="container-shop-name">Мифический контейнер</p>
                <p style="margin:5px 0; font-size:14px;">Монеты, гемы, косметика и шанс на танк.</p>
                <span class="container-shop-price">{{ view.containerPrices?.mythic }} жетонов</span>
                <button id="buyMythicContainer" class="btn btn-secondary shop-buy-button" @click="game.showContainerFlow('mythic')">Купить</button>
            </div>
            <div class="container-shop-card" data-container-type="omega">
                <canvas class="container-shop-art" data-container-art="omega" width="240" height="200" role="img" aria-label="Омега-контейнер"></canvas>
                <p class="container-shop-name">Омега-контейнер</p>
                <p style="margin:5px 0; font-size:14px;">Монеты, гемы, косметика и шанс на танк.</p>
                <span class="container-shop-price">{{ view.containerPrices?.omega }} жетонов</span>
                <button id="buyOmegaContainer" class="btn btn-secondary shop-buy-button" @click="game.showContainerFlow('omega')">Купить</button>
            </div>
            <div class="container-shop-card" data-container-type="alpha">
                <canvas class="container-shop-art" data-container-art="alpha" width="240" height="200" role="img" aria-label="Альфа-контейнер"></canvas>
                <p class="container-shop-name">Альфа-контейнер</p>
                <p style="margin:5px 0; font-size:14px;">Гарантированный розыгрыш танка, монеты, гемы и косметика.</p>
                <span class="container-shop-price">{{ view.containerPrices?.alpha }} жетонов</span>
                <button id="buyAlphaContainer" class="btn btn-secondary shop-buy-button" @click="game.showContainerFlow('alpha')">Купить</button>
            </div>
            <!-- Section: Ящики -->
            <p style="width:80%;text-align:left;margin:14px 0 8px 0;font-size:13px;font-weight:700;color:#aaa;letter-spacing:0.08em;text-transform:uppercase;">🗃️ Ящики</p>
            <div class="container-shop-card" data-container-type="mechParts">
                <canvas class="container-shop-art" data-container-art="mechParts" width="240" height="200" role="img" aria-label="Ящик деталей"></canvas>
                <p class="container-shop-name">Ящик деталей</p>
                <p style="margin:5px 0; font-size:14px;">Ящик с монетами и деталями для улучшений.</p>
                <span class="container-shop-price">{{ view.containerPrices?.mechParts }} жетонов</span>
                <button id="buyMechPartsContainer" class="btn btn-secondary shop-buy-button" @click="game.showContainerFlow('mechParts')">
                    <svg class="parts-button-gears" viewBox="0 0 140 48" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                        <defs>
                            <symbol id="parts-button-gear" viewBox="0 0 24 24">
                                <path fill-rule="evenodd" d="M20.7 9.7 24 9.3v5.4l-3.3-.4-1 2.1 2.5 2.1-3.7 3.7-2.1-2.5-2.1 1 .4 3.3H9.3l.4-3.3-2.1-1-2.1 2.5-3.7-3.7 2.5-2.1-1-2.1-3.3.4V9.3l3.3.4 1-2.1-2.5-2.1 3.7-3.7 2.1 2.5 2.1-1L9.3 0h5.4l-.4 3.3 2.1 1 2.1-2.5 3.7 3.7-2.5 2.1z M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8z" />
                            </symbol>
                        </defs>
                        <use href="#parts-button-gear" width="41" height="41" x="-6" y="5" />
                        <use href="#parts-button-gear" width="31" height="31" x="29" y="-6" />
                        <use href="#parts-button-gear" width="42" height="42" x="49" y="16" />
                        <use href="#parts-button-gear" width="36" height="36" x="85" y="-4" />
                        <use href="#parts-button-gear" width="37" height="37" x="112" y="21" />
                    </svg>
                    <span>Купить</span>
                </button>
            </div>
        </div>

        <div id="shopTabCosmetics" v-show="tab === 'shopTabCosmetics'" class="shop-tab-pane cosmetic-shop" style="display:flex">
            <div class="cosmetic-shop-header">
                <div id="cosmeticShopTimer" class="cosmetic-shop-timer" role="timer">{{ view.shopTimer }}</div>
                <div v-if="deck.length" class="cosmetic-shop-count">Карт осталось: {{ deck.length }}</div>
            </div>
            <div id="cosmeticShopOffers" ref="offerGrid" class="cosmetic-shop-offers" :style="{ '--card-back': cardBack }">
                <div v-for="(offer, slot) of slots" :key="offer.index" class="cosmetic-slot" :class="{ 'cosmetic-slot--waiting': offer.hidden }">
                    <template v-if="slot === 0 && deck.length">
                        <span v-for="(card, layer) of deck.slice(1, 4)" :key="card.index"
                              class="cosmetic-card-back cosmetic-deck-layer" :style="{ '--layer': layer + 1 }" aria-hidden="true"></span>
                    </template>
                    <span v-if="tab === 'shopTabCosmetics' && deck[0]?.index === offer.index"
                          :key="'flight-' + view.shopDealRun" class="cosmetic-flight" aria-hidden="true">
                        <span class="cosmetic-deck-flip">
                            <span class="cosmetic-card-back cosmetic-deck-face"></span>
                            <span class="cosmetic-deck-face cosmetic-deck-mystery"><span class="cosmetic-question"></span></span>
                        </span>
                    </span>
                    <button v-if="!offer.hidden" type="button" class="cosmetic-offer"
                            :class="['cosmetic-offer--' + offer.type, { 'cosmetic-offer--arrive': offer.arriving }]"
                            @click="game.CosmeticShop.openItem(offer.index)">
                        <span v-if="offer.badge" class="cosmetic-offer-label" v-html="offer.badge"></span>
                        <span class="cosmetic-offer-art" v-html="offer.art"></span>
                        <strong>{{ offer.name }}</strong>
                        <span class="cosmetic-offer-rarity">{{ offer.rarity }}</span>
                        <span class="cosmetic-offer-price" v-html="offer.price"></span>
                        <span class="btn btn-secondary shop-buy-button cosmetic-offer-buy">{{ offer.action }}</span>
                    </button>
                </div>
            </div>
            <p v-if="!slots.length" class="cosmetic-shop-empty">На сегодня предложений больше нет</p>
        </div>

        <!-- LIMITED TAB -->
        <div id="shopTabLimited" v-show="tab === 'shopTabLimited'" class="shop-tab-pane" style="display:flex">


            <div style="display:flex; align-items:center; justify-content:center; gap:10px; margin-bottom:10px; padding:8px 16px;">
                <!-- Limited offers emblem -->
                <svg width="32" height="32" viewBox="0 0 28 28" style="vertical-align:middle;">
                    <!-- Outer glow circle -->
                    <circle cx="14" cy="14" r="12.5" fill="none" stroke="#e91e63" stroke-width="0.8" opacity="0.3"/>
                    <!-- Main circle -->
                    <circle cx="14" cy="14" r="12" fill="rgba(233,30,99,0.1)" stroke="#e91e63" stroke-width="1.5"/>
                    <!-- Hour markers -->
                    <line x1="14" y1="2.5" x2="14" y2="3.8" stroke="#e91e63" stroke-width="1" stroke-linecap="round" opacity="0.6"/>
                    <line x1="14" y1="24.2" x2="14" y2="25.5" stroke="#e91e63" stroke-width="1" stroke-linecap="round" opacity="0.6"/>
                    <line x1="2.5" y1="14" x2="3.8" y2="14" stroke="#e91e63" stroke-width="1" stroke-linecap="round" opacity="0.6"/>
                    <line x1="24.2" y1="14" x2="25.5" y2="14" stroke="#e91e63" stroke-width="1" stroke-linecap="round" opacity="0.6"/>
                    <!-- Center dot -->
                    <circle cx="14" cy="14" r="1.2" fill="#e91e63"/>
                    <!-- Hour hand (shorter, slower) -->
                    <g class="clock-hand" style="animation-duration: 12s;">
                        <line x1="14" y1="14" x2="14" y2="9" stroke="#e91e63" stroke-width="1.2" stroke-linecap="round" opacity="0.8"/>
                    </g>
                    <!-- Minute hand (longer, faster) -->
                    <g class="clock-hand">
                        <line x1="14" y1="14" x2="14" y2="5.5" stroke="#e91e63" stroke-width="1.2" stroke-linecap="round"/>
                    </g>
                </svg>

                <!-- Text -->
                <div>
                    <p style="margin:0; font-size:16px; font-weight:bold; color:#e91e63; letter-spacing:1px;">ЛИМИТИРОВАННОЕ</p>
                    <p style="margin:2px 0 0; font-size:11px; color:rgba(233,30,99,0.6); letter-spacing:0.5px;">Предложения с ограничением по времени</p>
                </div>
            </div>
            <div id="limitedItemsContainer" style="width:100%;display:flex;flex-wrap:wrap;justify-content:center;gap:12px;">
                <div style="background:linear-gradient(180deg,#2d0000 0%,#180000 100%);border:2px solid #ff4400;border-radius:14px;padding:14px;width:220px;text-align:center;box-shadow:0 0 20px rgba(255,68,0,0.24);">
                    <div style="margin-bottom:10px;font-size:11px;font-weight:900;letter-spacing:2px;color:#ffb08a;">ЛИМИТИРОВАННЫЙ</div>
                    <canvas id="myasnoyShopCanvas" width="150" height="150" style="display:block;margin:0 auto 10px;border:2px solid #ff4400;border-radius:8px;box-shadow:0 0 10px #ff4400;"></canvas>
                    <div style="margin:0 0 12px;font-size:22px;font-weight:900;color:#ff5a38;text-shadow:0 0 10px rgba(255,68,0,0.45);"><span style="font-family:'Segoe UI Emoji','Noto Color Emoji','Apple Color Emoji',sans-serif;">&#129656;</span> Мясной</div>
                    <button v-if="view.limited?.owned" @click="game.showTankDetail('myasnoy')" style="margin-top:12px;padding:8px 24px;background:#2d6a2d;border:2px solid #27ae60;border-radius:8px;color:#d9ffd9;font-weight:bold;font-size:14px;cursor:pointer;box-shadow:0 3px 0 rgba(18,70,18,0.85);">✓ В коллекции</button>
                    <button v-else-if="resources.gems >= view.limited?.price" @click="game._buyLimitedTank('myasnoy')" style="margin-top:12px;padding:8px 24px;background:linear-gradient(90deg,#b02020,#7a0000);border:2px solid #cc2020;border-radius:8px;color:#fff;font-weight:bold;font-size:14px;cursor:pointer;box-shadow:0 3px 0 rgba(80,0,0,0.8);">Купить за {{ view.limited?.price }} <span class="currency-icon currency-icon--gem"></span></button>
                    <button v-else disabled style="margin-top:12px;padding:8px 24px;background:#2a0a0a;border:2px solid #5a1a1a;border-radius:8px;color:#5a1a1a;font-weight:bold;font-size:14px;cursor:not-allowed;">Купить за {{ view.limited?.price }} <span class="currency-icon currency-icon--gem"></span></button>
                </div>
            </div>
        </div>

        <!-- OTHER TAB -->
        <div id="shopTabOther" v-show="tab === 'shopTabOther'" class="shop-tab-pane" style="display:flex">
            <div style="background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.15);border-radius:10px;padding:18px 20px;width:80%;flex-shrink:0;box-sizing:border-box;">
                <p style="margin:0 0 12px;font-size:16px;font-weight:bold;color:#f1c40f;">🎟️ Промокод</p>
                <p style="margin:0 0 12px;font-size:13px;color:rgba(255,255,255,0.6);">Введите промокод, чтобы получить бесплатные награды.</p>
                <div style="display:flex;gap:10px;justify-content:center;flex-direction:column;align-items:center;width:100%;max-width:340px;margin:0 auto;">
                    <input id="promoCodeInput" v-model="promo" @keydown.enter.prevent="activate" type="text" maxlength="16" placeholder="Введите промокод"
                        style="width:100%;box-sizing:border-box;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.25);border-radius:8px;padding:10px 14px;color:#fff;font-size:15px;outline:none;font-family:monospace;">
                    <button id="promoActivateBtn" @click="activate" class="btn" style="background:linear-gradient(135deg,#e67e22,#d35400);color:#fff;padding:10px 18px;font-size:14px;border-radius:8px;white-space:nowrap;min-width:170px;width:auto;align-self:center;">✅ Активировать</button>
                </div>
                <div id="promoResult" style="margin-top:8px;font-size:13px;min-height:18px;" :style="{ color: result.ok ? '#2ecc71' : '#e74c3c' }">{{ result.message }}</div>
            </div>
        </div>
        <div class="dialog-close-footer" style="margin-top: 15px; text-align: center;">
            <button id="shopCancel" @click="$emit('close')" class="btn btn-secondary dialog-close-button" data-dialog-close>Закрыть</button>
        </div>
    </div>
</div>

<div id="cosmeticItemModal" @click.self="game.CosmeticShop.closeItem()" v-show="view.cosmetic" class="modal-overlay" style="display:flex;z-index:180;">
    <div id="cosmeticItemBox" v-if="view.cosmetic" :data-item-type="view.cosmetic.type" :class="{ 'cosmetic-item-box--success': view.cosmetic.success }" class="modal-box cosmetic-item-box" role="dialog" aria-modal="true" aria-labelledby="cosmeticItemTitle">
        <div id="cosmeticItemTitle" class="cosmetic-item-title">{{ view.cosmetic.title }}</div>
        <div id="cosmeticItemArt" class="cosmetic-item-art" v-html="view.cosmetic.art"></div>
        <div id="cosmeticItemName" class="cosmetic-item-name">{{ view.cosmetic.name }}</div>
        <div id="cosmeticItemPrice" class="cosmetic-item-price" v-html="view.cosmetic.price"></div>
        <button id="cosmeticItemBuy" v-if="!view.cosmetic.success" :disabled="view.cosmetic.disabled" @click="game.CosmeticShop.buySelected()" class="btn btn-secondary shop-buy-button">{{ view.cosmetic.action }}</button>
        <button id="cosmeticItemClose" @click="game.CosmeticShop.closeItem()" class="btn btn-secondary dialog-close-button">{{ view.cosmetic.close }}</button>
    </div>
</div>
</template>
<style>
                @keyframes rotateClock { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
                .clock-hand { transform-origin: 50% 50%; animation: rotateClock 4s linear infinite; }
                .clock-hand-sec { transform-origin: 50% 50%; animation: rotateClock 1s linear infinite; }
            </style>
