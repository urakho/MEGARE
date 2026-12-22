// Daily cosmetic offers use the active profile's existing collection and currency.
(function () {
    const prices = { rareIcon: 500, epicIcon: 1200, animatedIcon: 2500, commonBackground: 400, rareBackground: 1500, title: 2000 };
    const categories = [
        { type: 'rareIcon', weight: 30, label: 'Редкая иконка', tier: 'rare' },
        { type: 'epicIcon', weight: 20, label: 'Эпическая иконка', tier: 'unique' },
        { type: 'animatedIcon', weight: 10, label: 'Анимированная иконка', tier: 'animated' },
        { type: 'commonBackground', weight: 20, label: 'Обычный фон' },
        { type: 'rareBackground', weight: 15, label: 'Редкий фон' },
        { type: 'title', weight: 5, label: 'Особое звание' }
    ];
    const iconNames = {};
    const oldIconNames = {
        rare: [
            'Боевые топоры', 'Стальной щит', 'Плазменный бластер', 'Бомба', 'Ракета',
            'Арбалет', 'Ледяной меч', 'Техническая отвёртка', 'Огненная шестерня', 'Грозовой трезубец',
            'Пришелец', 'Вертолёт', 'Самолёт', 'Бумеранг', 'Боевой шлем',
            'Динамик', 'Секундомер', 'Вихрь', 'Пиратский флаг', 'Радуга',
            'Огонь', 'Ледяной кристалл', 'Молния', 'Волна', 'Торнадо',
            'Вулкан', 'Радиация', 'Магнит', 'Грозовая туча', 'Солнце',
            'Хищное растение', 'Гриб', 'Микроб', 'Каменный страж', 'Ледяной страж',
            'Орёл', 'Лис', 'Волк', 'Осьминог-пират', 'Кальмар-механик'
        ],
        unique: [
            'Золотая корона', 'Робот', 'Бронированный кулак', 'Красный демон', 'Золотой лев',
            'Огненный дракон', 'Механический паук', 'Золотой скорпион', 'Кобра', 'Динозавр',
            'Акула-пират', 'Тёмный демон', 'Кубок', 'Кристалл', 'Золотая медаль',
            'Магический вихрь', 'Волшебная палочка', 'Зеркало', 'Фиолетовый реактор', 'Огненный реактор',
            'Космонавт', 'Фараон', 'Самурай', 'Горгулья', 'Рыцарь',
            'Феникс', 'Циклоп', 'Кабан', 'Йети', 'Ворон',
            'Броненосец', 'Череп дракона', 'Кристальный череп', 'Ворон-пират', 'Летучая мышь',
            'Командир', 'Лазерная пушка', 'Корона полководца', 'Фонарь', 'Сокровище'
        ],
        animated: ['Пламя', 'Молния', 'Вихрь', 'Кристалл', 'Робот', 'Комета', 'Лев', 'Призрак', 'Снежинка', 'Токсичный череп', 'Дракон', 'Корона']
    };
    for (const [tier, names] of Object.entries(oldIconNames)) {
        PROFILE_AVATAR_TIERS[tier].filter(id => !id.startsWith('new-icon:')).forEach((id, index) => { iconNames[id] = names[index]; });
    }
    Object.assign(iconNames, {
        'new-icon:rare-mask': 'Противогаз', 'new-icon:rare-helmet': 'Бронешлем', 'new-icon:rare-shells': 'Снаряды',
        'new-icon:rare-hawk': 'Боевой орёл', 'new-icon:rare-radar': 'Радар', 'new-icon:rare-drone': 'Боевой дрон',
        'new-icon:unique-wolf': 'Бронированный волк', 'new-icon:unique-samurai': 'Киберсамурай', 'new-icon:unique-scorpion': 'Механический скорпион',
        'new-icon:unique-pirate': 'Призрачный пират', 'new-icon:unique-bear': 'Бронированный медведь', 'new-icon:unique-skull': 'Огненный череп',
        'new-icon:animated-phoenix': 'Солнечный феникс', 'new-icon:animated-tiger': 'Грозовой тигр', 'new-icon:animated-owl': 'Ледяная сова',
        'new-icon:animated-golem': 'Лавовый голем', 'new-icon:animated-serpent': 'Киберзмей', 'new-icon:animated-eye': 'Космическое око'
    });
    const dayMs = 86400000, resetOffset = 8 * 3600000, offerCount = 8;
    let ticker = null, badgeTicker = null, revealTimer = null, visible = false, state = null, shown = 0, selected = -1, renderedOwnership = '';

    function periodAt(now) { return Math.floor((now - resetOffset) / dayMs); }
    function remainingAt(now) { return Math.max(0, (periodAt(now) + 1) * dayMs + resetOffset - now); }
    function formatRemaining(ms) {
        const seconds = Math.ceil(ms / 1000);
        return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
    }
    function pools() {
        const backgrounds = _getBackgroundUnlocks();
        const titles = _getUnlockedTitles();
        return {
            rareIcon: PROFILE_AVATAR_TIERS.rare.filter(id => !_isAvatarUnlocked(id)),
            epicIcon: PROFILE_AVATAR_TIERS.unique.filter(id => !_isAvatarUnlocked(id)),
            animatedIcon: PROFILE_AVATAR_TIERS.animated.filter(id => !_isAvatarUnlocked(id)),
            commonBackground: CONTAINER_ORDINARY_BACKGROUNDS.filter(id => !backgrounds.includes(id)),
            rareBackground: CONTAINER_RARE_BACKGROUNDS.filter(id => !backgrounds.includes(id)),
            title: Object.keys(COSMETIC_SHOP_TITLES).filter(id => !titles.includes(id))
        };
    }
    function applyAssortmentSale(offers) {
        const eligible = [];
        const alreadyUsed = offers.some(offer => offer && offer.purchased && offer.discount > 0);
        for (const offer of offers) {
            if (!offer) continue;
            if (offer.purchased) {
                if (offer.basePrice === undefined) offer.basePrice = offer.price;
                if (offer.discount === undefined) offer.discount = 0;
                continue;
            }
            offer.basePrice = offer.basePrice ?? offer.price;
            offer.discount = 0;
            offer.price = offer.basePrice;
            if (!owned(offer)) eligible.push(offer);
        }
        if (alreadyUsed || !eligible.length) return;
        const roll = Math.random();
        const discount = roll < .75 ? 0 : roll < .875 ? 50 : roll < .95 ? 80 : 100;
        if (!discount) return;
        const offer = eligible[Math.floor(Math.random() * eligible.length)];
        offer.discount = discount;
        offer.price = Math.round(offer.basePrice * (100 - discount) / 100);
    }
    function generate(period, existing = []) {
        const available = pools(), offers = existing.slice();
        for (const offer of offers) {
            if (offer && available[offer.type]) available[offer.type] = available[offer.type].filter(id => id !== offer.id);
        }
        for (let slot = offers.length; slot < offerCount; slot++) {
            const choices = categories.filter(category => available[category.type].length);
            if (!choices.length) { offers.push(null); continue; }
            const total = choices.reduce((sum, category) => sum + category.weight, 0);
            let roll = Math.random() * total;
            let chosen = choices[choices.length - 1];
            for (const category of choices) {
                roll -= category.weight;
                if (roll < 0) { chosen = category; break; }
            }
            const items = available[chosen.type];
            const id = items.splice(Math.floor(Math.random() * items.length), 1)[0];
            const offer = { type: chosen.type, id, price: prices[chosen.type], purchased: false };
            offers.push(offer);
        }
        applyAssortmentSale(offers);
        return { period, offers, revealed: false, revealedCount: 0, pricingVersion: 2 };
    }
    function persist() {
        gameStorage.setItem('cosmeticShop', JSON.stringify(state));
        if (typeof window.saveActiveProfile === 'function') window.saveActiveProfile();
    }
    function getState(now = Date.now()) {
        let saved;
        try { saved = JSON.parse(gameStorage.getItem('cosmeticShop') || 'null'); } catch (e) { saved = null; }
        const period = periodAt(now);
        if (saved && saved.period === period && Array.isArray(saved.offers) && saved.offers.length === 5) {
            state = generate(period, saved.offers);
            state.revealedCount = saved.revealed ? 5 : Math.min(saved.revealedCount || 0, 5);
            persist();
        } else if (!saved || saved.period !== period || !Array.isArray(saved.offers) || saved.offers.length !== offerCount) {
            state = generate(period);
            persist();
        } else {
            state = saved;
            if (state.pricingVersion !== 2) {
                applyAssortmentSale(state.offers);
                state.pricingVersion = 2;
                persist();
            }
        }
        return state;
    }
    function owned(offer) {
        if (offer.type.endsWith('Icon')) return _isAvatarUnlocked(offer.id);
        if (offer.type.endsWith('Background')) return _getBackgroundUnlocks().includes(offer.id);
        return _getUnlockedTitles().includes(offer.id);
    }
    function ownershipKey() {
        return state.offers.map(offer => offer && (offer.purchased || owned(offer)) ? '1' : '0').join('');
    }
    function nameOf(offer) {
        if (offer.type === 'title') return COSMETIC_SHOP_TITLES[offer.id].name;
        if (offer.type.endsWith('Background')) return 'Фон ' + (PROFILE_BACKGROUNDS[offer.id] || offer.id);
        return 'Иконка профиля ' + (iconNames[offer.id] || 'Неизвестная');
    }
    function offerBadge(offer) {
        if (offer.discount === 100) return '<span class="cosmetic-sale cosmetic-sale--gift">ПОДАРОК</span>';
        return offer.discount ? '<span class="cosmetic-sale">SALE ' + offer.discount + '%</span>' : '';
    }
    function offerPrice(offer) {
        if (offer.discount === 100) return 'Бесплатно';
        return (offer.discount ? '<s>' + offer.basePrice + '</s> ' : '') + offer.price + ' монет';
    }
    function preview(offer, size) {
        if (offer.type.endsWith('Icon')) return profileAvatarMarkup(offer.id, size);
        if (offer.type.endsWith('Background')) return '<span class="cosmetic-shop-background profile-background-option profile-bg--' + offer.id + '"></span>';
        return window.titleBadgeMarkup?.(offer.id, size) || '';
    }
    function purchase(index) {
        const previous = state && state.offers[index];
        const previousPeriod = state && state.period;
        const current = getState();
        const offer = current.offers[index];
        if (previousPeriod !== current.period) {
            if (visible) begin();
            return 'expired';
        }
        if (!offer || !previous || previous.type !== offer.type || previous.id !== offer.id || !current.revealed || offer.purchased || owned(offer)) return 'owned';
        if (coins < offer.price) return 'insufficient';
        const key = offer.type.endsWith('Icon') ? 'tankAvatarUnlocks' : offer.type.endsWith('Background') ? 'tankBackgroundUnlocks' : 'playerTitleUnlocks';
        const oldValue = gameStorage.getItem(key), oldShop = gameStorage.getItem('cosmeticShop'), oldCoins = coins;
        try {
            const unlocks = key === 'tankAvatarUnlocks' ? _getAvatarUnlocks() : key === 'tankBackgroundUnlocks' ? _getBackgroundUnlocks() : _getUnlockedTitles();
            unlocks.push(offer.id);
            gameStorage.setItem(key, JSON.stringify(unlocks));
            coins -= offer.price;
            offer.purchased = true;
            gameStorage.setItem('cosmeticShop', JSON.stringify(current));
            saveProgress();
            updateCoinDisplay();
            updateBadge();
            return 'ok';
        } catch (e) {
            coins = oldCoins;
            offer.purchased = false;
            try {
                if (oldValue === null) gameStorage.removeItem(key); else gameStorage.setItem(key, oldValue);
                if (oldShop === null) gameStorage.removeItem('cosmeticShop'); else gameStorage.setItem('cosmeticShop', oldShop);
                gameStorage.setItem('tankCoins', String(oldCoins));
            } catch (ignored) {}
            return 'error';
        }
    }
    function render(justRevealed = -1) {
        if (!state) return;
        renderedOwnership = ownershipKey();
        gameView.offers = state.offers.flatMap((offer, index) => {
            if (offer && (offer.purchased || owned(offer))) return [];
            if (index >= shown) return [{ index, hidden: true, next: index === shown }];
            if (!offer) return [{ index, empty: true }];
            return [{
                ...itemDetails(offer, 64), index, arriving: index === justRevealed,
                badge: offerBadge(offer), price: offerPrice(offer)
            }];
        });
        if (gameView.cosmetic && !gameView.cosmetic.success && state.revealed) {
            gameView.cosmetic = { ...gameView.cosmetic, disabled: false };
        }
    }
    function itemDetails(offer, size) {
        return {
            type: offer.type, name: nameOf(offer), art: preview(offer, size),
            rarity: categories.find(item => item.type === offer.type).label,
            disabled: !state.revealed, action: offer.discount === 100 ? 'Забрать' : 'Купить'
        };
    }
    function closeItem() {
        gameView.cosmetic = null;
        selected = -1;
    }
    function openItem(index) {
        const offer = state && state.offers[index];
        if (!offer || offer.purchased || owned(offer) || index >= shown) return;
        selected = index;
        gameView.cosmetic = {
            ...itemDetails(offer, 140),
            title: offer.discount === 100 ? 'ЗАБРАТЬ ПОДАРОК?' : 'КУПИТЬ ПРЕДМЕТ?',
            price: offerBadge(offer) + ' ' + offerPrice(offer), close: 'Отмена'
        };
    }
    function buySelected() {
        const offer = state && state.offers[selected];
        const result = purchase(selected);
        if (result === 'ok') {
            const item = gameView.cosmetic;
            gameView.cosmetic = {
                ...item, success: true, price: '', close: 'Отлично',
                title: offer.type === 'title' ? 'НОВОЕ ЗВАНИЕ!' : item.rarity.toUpperCase() + '!'
            };
            selected = -1;
        }
        else if (result === 'insufficient') showNotification('Недостаточно монет!', '#e74c3c');
        else if (result === 'expired') showNotification('Предложения обновились', '#f1c40f');
        else if (result === 'error') showNotification('Не удалось сохранить покупку', '#e74c3c');
        render();
    }
    function revealNext() {
        if (!visible || !state) return;
        shown++;
        state.revealedCount = shown;
        if (shown >= offerCount) { shown = offerCount; state.revealed = true; }
        persist();
        render(shown - 1);
        if (!state.revealed) revealTimer = setTimeout(revealNext, 450);
        else revealTimer = null;
    }
    function begin() {
        if (revealTimer !== null) clearTimeout(revealTimer);
        selected = -1;
        const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!state.revealed && reduced) { state.revealed = true; persist(); }
        shown = state.revealed ? offerCount : Math.min(state.revealedCount || 0, offerCount - 1);
        render();
        if (!state.revealed) revealTimer = setTimeout(revealNext, 450);
    }
    function tick() {
        if (!visible) return;
        const now = Date.now();
        if (!state || state.period !== periodAt(now)) { closeItem(); getState(now); begin(); }
        if (ownershipKey() !== renderedOwnership) { closeItem(); render(); updateBadge(); }
        gameView.shopTimer = 'Новые предложения через ' + formatRemaining(remainingAt(now));
    }
    function updateBadge() {
        if (!state || state.period !== periodAt(Date.now())) {
            getState();
            if (visible) { closeItem(); begin(); }
        }
        const available = state.offers.filter(offer => offer && !offer.purchased && !owned(offer));
        gameView.shopBadges = [100, 80, 50].filter(discount => available.some(offer => offer.discount === discount))
            .map(discount => offerBadge({ discount })).join('');
    }
    function showShop() {
        updateBadge();
        if (badgeTicker !== null) clearInterval(badgeTicker);
        badgeTicker = setInterval(updateBadge, 1000);
    }
    function hideShop() {
        close();
        if (badgeTicker !== null) clearInterval(badgeTicker);
        badgeTicker = null;
    }
    function open() {
        visible = true;
        getState(); begin(); tick(); updateBadge();
        if (ticker !== null) clearInterval(ticker);
        ticker = setInterval(tick, 1000);
    }
    function close() {
        visible = false;
        closeItem();
        if (ticker !== null) clearInterval(ticker);
        if (revealTimer !== null) clearTimeout(revealTimer);
        ticker = revealTimer = null;
    }
    function refresh() {
        closeItem();
        state = generate(periodAt(Date.now()));
        persist();
        if (visible) { begin(); tick(); }
        updateBadge();
    }
    window.CosmeticShop = { open, close, showShop, hideShop, openItem, closeItem, buySelected,
        refresh, getState, purchase, periodAt, remainingAt, formatRemaining };
})();
