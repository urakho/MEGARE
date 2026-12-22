// Per-vehicle road. Legacy title IDs and global reward indices remain unchanged.
(() => {
    const titles = {
        normal: ['Первый выстрел','Стальной ветеран','Несокрушимый','Выживший'],
        fire: ['Искра','Огненный дозор','Хозяин пламени','Испепелитель'],
        ice: ['Иней','Снежный страж','Владыка метели','Вечная Мерзлота'],
        electric: ['Искровой разряд','Проводник грозы','Повелитель молний','Грозовой Удар'],
        plasma: ['Сгусток энергии','Плазменный охотник','Ядро реактора','Плазменный Убийца'],
        toxic: ['Едкий след','Химик фронта','Ядовитый шторм','Доктор Яд'],
        egyptian: ['Страж песков','Наследник пирамид','Проклятие фараона','Владыка'],
        mine: ['Минёр','Хранитель ловушек','Заклинатель взрывов','Минное Поле'],
        mirror: ['Блик','Зеркальный страж','Хозяин отражений','Отражение Гнева'],
        time: ['Миг','Страж секунд','Повелитель часов','Хронолог'],
        imitator: ['Подражатель','Мастер облика','Чужое лицо','Мимик II порядка'],
        robot: ['Протокол боя','Командир дронов','Железная логика','Боевой Разум'],
        roman: ['Легионер','Знаменосец Рима','Командир легиона','Центурион'],
        spartan: ['Гоплит','Щит Спарты','Защитник ущелья','Однажды в Фермопильском ущелье...'],
        illuminat: ['Наблюдатель','Тайный знак','Хранитель тайны','Всевидящее Oкo'],
        machinegun: ['Очередь','Пулемётчик','Свинцовый дождь','Шквал'],
        buckshot: ['Дробинка','Ближний бой','Стена картечи','Картечник'],
        waterjet: ['Капля','Страж потока','Девятый вал','Цунами'],
        buratino: ['Ракетчик','Залповый огонь','Огненный смерч','Буря Огня'],
        air: ['Порыв','Лётчик бури','Владыка ветров','Торнадо'],
        kamikaze: ['Доброволец','Последний рывок','Живой снаряд','За Императора!'],
        musical: ['Первая нота','Боевой дирижёр','Громкая симфония','Резонатор'],
        medical: ['Санитар','Полевой доктор','Спаситель отряда','Военный Хирург'],
        pyro: ['Уголёк','Огнемётчик','Танцующий в огне','Пироманьяк'],
        burovoy: ['Землекоп','Проходчик','Гроза подземелий','Бури, Детка! Бури!'],
        mechDiy: ['Сборщик','Железный пилот','Хранитель механизма','Механический Страж'],
        mechShield: ['Энергощит','Страж барьера','Непробиваемый бастион','Энергетическая Стена'],
        mechRocket: ['Ракетный пилот','Меткий пуск','Гроза укреплений','Гранатомётчик'],
        kvant: ['Импульс','Сбой системы','Разлом реальности','Квантовое Разрушение'],
        myasnoy: ['Нечто','Хищник арены','Неведомый ужас','Что это такое?']
    };
    const thresholds = [1000, 2500, 5000, 10000];
    const iconSteps = [750, 1750, 3500, 5000, 10000];
    const key = 'tankRoadProgress';
    function read() {
        try { const data = JSON.parse(gameStorage.getItem(key) || '{}'); return data && typeof data === 'object' && !Array.isArray(data) ? data : {}; }
        catch (_) { return {}; }
    }
    function save(data) {
        gameStorage.setItem(key, JSON.stringify(data));
        if (typeof window.saveActiveProfile === 'function') window.saveActiveProfile();
    }
    function titleId(type, threshold) { return `tank-title:${type}:${threshold}`; }
    function titleInfo(id) {
        const match = /^tank-title:([a-zA-Z]+):(1000|2500|5000|10000)$/.exec(id || '');
        if (!match || !titles[match[1]]) return null;
        const threshold = Number(match[2]);
        return { tank: match[1], threshold, name: titles[match[1]][thresholds.indexOf(threshold)], color: window.TANK_ATMOSPHERIC_TITLES?.[match[1]]?.color || '#e5c171' };
    }
    function record(type, count) {
        if (!titles[type] || window._isProfileSwitching) return;
        const data = read();
        const entry = data[type] || { best: 0, claimed: [] };
        const best = Math.max(Number(entry.best) || 0, Number(count) || 0);
        const unlocked = _getUnlockedTitles();
        let changed = !data[type] || best !== entry.best;
        entry.best = best;
        if (!Array.isArray(entry.claimed)) entry.claimed = [];
        for (const threshold of thresholds) {
            const id = titleId(type, threshold);
            if (best >= threshold && !unlocked.includes(id)) { unlocked.push(id); changed = true; }
        }
        data[type] = entry;
        if (changed) {
            gameStorage.setItem('playerTitleUnlocks', JSON.stringify(unlocked));
            save(data);
        }
    }
    function sync() {
        let trophies = {};
        try { trophies = JSON.parse(gameStorage.getItem('tankTrophiesData') || '{}'); } catch (_) {}
        for (const [type, count] of Object.entries(trophies)) record(type, count);
        if (gameStorage.getItem(key) === null) save({});
    }
    function avatarMarkup(id, size) {
        const match = /^tank-road:([a-zA-Z]+):(750|1750|3500|5000|10000)$/.exec(id);
        if (!match || !titles[match[1]]) return '';
        return window.vehicleInsignia ? window.vehicleInsignia(match[1], Number(match[2]), size) : '';
    }

    function claim(type, step) {
        record(type, getTankTrophies(type));
        const data = read(), entry = data[type];
        if (!entry || step < 250 || step > 10000 || step % 250 || entry.best < step || entry.claimed.includes(step)) return;
        entry.claimed.push(step);
        if (iconSteps.includes(step)) _unlockAvatar(`tank-road:${type}:${step}`);
        else if (step % 1000 === 0) gems += 20;
        else if (step % 500 === 0) parts += 100;
        else coins += 100;
        gameStorage.setItem(key, JSON.stringify(data));
        saveProgress();
        updateCoinDisplay();
        if (gameView.road?.type === type) show(type);
        const items = [];
        if (iconSteps.includes(step)) items.push({ title: 'НОВЫЙ ЗНАЧОК', label: step >= 5000 ? 'Значок мастерства' : 'Значок техники', art: avatarMarkup(`tank-road:${type}:${step}`, 190) });
        else {
            const kind = step % 1000 === 0 ? 'gem' : step % 500 === 0 ? 'part' : 'coin';
            items.push({ title: 'НАГРАДА ПОЛУЧЕНА', label: kind === 'gem' ? '20 гемов' : kind === 'part' ? '100 деталей' : '100 монет', art: window.rewardPileMarkup?.(kind, kind === 'gem' ? 20 : 100) });
        }
        if (thresholds.includes(step)) items.push({ title: 'НОВОЕ ЗВАНИЕ', label: titles[type][thresholds.indexOf(step)], art: window.titleBadgeMarkup?.(titleId(type, step), 136) || '' });
        showRewards(items);
    }
    function showRewards(items, index = 0, onComplete) {
        if (index >= items.length) {
            gameView.reveal = null;
            onComplete?.();
            return;
        }
        const item = items[index];
        gameView.reveal = {
            ...item, hint: item.hint ?? 'НАГРАДА ДОБАВЛЕНА В ПРОФИЛЬ',
            index, count: items.length, next
        };
        function next() {
            if (gameView.reveal?.next === next) showRewards(items, index + 1, onComplete);
        }
    }
    function show(type) {
        if (!titles[type]) return;
        record(type, getTankTrophies(type));
        const entry = read()[type], current = getTankTrophies(type);
        const name = window.tankDescriptions?.[type]?.name || window.mechDescriptions?.[type]?.name || type;
        const rows = [];
        for (let step = 250; step <= 10000; step += 250) {
            const unlocked = entry.best >= step, claimed = entry.claimed.includes(step);
            const isIcon = iconSteps.includes(step), isTitle = thresholds.includes(step);
            const label = isIcon ? (step >= 5000 ? 'Значок мастерства' : 'Значок техники') : step % 1000 === 0 ? '20 гемов' : step % 500 === 0 ? '100 деталей' : '100 монет';
            const resource = step % 1000 === 0 ? 'gem' : step % 500 === 0 ? 'part' : 'coin';
            const icon = isIcon ? avatarMarkup(`tank-road:${type}:${step}`, 86) : `<span class="currency-icon currency-icon--${resource}" aria-hidden="true"></span>`;
            const title = isTitle ? `<small>${window.titleBadgeMarkup?.(titleId(type, step), 22) || ''} Звание «${titles[type][thresholds.indexOf(step)]}»</small>` : '';
            rows.push({ step, unlocked, claimed, isTitle, label, icon, title });
        }
        gameView.road = { type, name, current, best: entry.best, rows, claim: step => claim(type, step) };
    }
    window.getTankRoadTitle = titleInfo;
    window.recordTankRoadProgress = record;
    window.syncTankRoadProgress = sync;
    window.tankRoadAvatarMarkup = avatarMarkup;
    window.showRankModal = show;
    window.showProgressionRewards = (items, onComplete) => showRewards(items, 0, onComplete);
    sync();
})();
