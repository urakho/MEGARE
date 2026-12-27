const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
const physics = fs.readFileSync(path.join(__dirname, '..', 'src', 'physics.js'), 'utf8');
const tanks = fs.readFileSync(path.join(__dirname, '..', 'src', 'tanks.js'), 'utf8');
const pause = fs.readFileSync(path.join(__dirname, '..', 'src', 'pause-menu.js'), 'utf8');

function section(source, start, end) {
    const from = source.indexOf(start);
    const to = source.indexOf(end, from + start.length);
    assert.ok(from >= 0 && to > from, `Missing section: ${start}`);
    return source.slice(from, to);
}

function storage() {
    const data = new Map();
    return {
        getItem: key => data.has(key) ? data.get(key) : null,
        setItem: (key, value) => data.set(key, String(value)),
        removeItem: key => data.delete(key)
    };
}

test('mech health display and war respawns use the actual maximum health', () => {
    const window = { mechMaxHpByType: { mechDiy: 420, mechShield: 600, mechRocket: 450 } };
    const tankMaxHpByType = { normal: 300 };
    const ctx = vm.createContext({ window, tankMaxHpByType });
    vm.runInContext(section(tanks, 'function getVehicleDisplayMaxHp(', '// Tank descriptions'), ctx);
    assert.equal(ctx.getVehicleDisplayMaxHp({ tankType: 'mechShield' }), 600);
    assert.equal(ctx.getVehicleDisplayMaxHp({ tankType: 'mechRocket', maxHp: 800 }), 800);
    assert.equal(ctx.getVehicleDisplayMaxHp({ tankType: 'normal' }), 300);

    const player = { alive: false, respawnTimer: 1, respawnCount: 0, maxHp: 470, w: 30, h: 30 };
    const ally = { alive: false, respawnTimer: 1, tankType: 'mechShield', team: 0, w: 30, h: 30 };
    const enemy = { alive: false, respawnTimer: 1, tankType: 'mechRocket', team: 1, w: 30, h: 30 };
    Object.assign(ctx, { currentMode: 'war', tank: player, tankType: 'mechDiy', allies: [ally], enemies: [enemy], warTeamSpawns: [{ x: 100, y: 100 }, { x: 300, y: 300 }], worldWidth: 500, worldHeight: 500, teamHasAliveMember: () => true, findFreeSpot: () => ({ x: 100, y: 100 }) });
    vm.runInContext(section(physics, "    // Respawn timers (War mode)", '    // Training mode:'), ctx);
    assert.equal(player.hp, 470);
    assert.equal(ally.hp, 600);
    assert.equal(enemy.hp, 450);
});

test('settings cancel restores previewed music and discards edits; save persists them', () => {
    const { settingsDraft } = require('../src/ui/settings.js');
    const keyboard = require('../src/key-bindings.js');
    const gameStorage = storage();
    const handlers = {};
    const keys = { KeyW: true };
    const window = { effectsEnabled: true, immersionEnabled: false, deviceModeMobile: false, musicVolume: 0.5, keyboard,
        dispatchEvent() {}, addEventListener(type, handler) { handlers[type] = handler; }, releaseInputs() { keys.KeyW = false; } };
    const tracks = Object.fromEntries(['menuMusic', 'fightMusic', 'duelMusic', 'exfightMusic', 'teamMusic', 'tankMusic'].map(id => [id, { volume: 0.5 }]));
    let updates = 0;
    const context = vm.createContext({ window, gameStorage, document: { getElementById: () => null },
        ...tracks, particles: [], keys, gameState: 'playing', gameView: {}, gameSession: {},
        updateMusic() { updates++; }, Event: class {}, syncTouchMode() {} });
    vm.runInContext(section(main, 'function applyMusicVolume(', '    window.goToMenuNoReload ='), context);
    const draft = settingsDraft(window, context.applyMusicVolume, context.applySettings);
    assert.equal(draft.fullscreen, false);
    draft.fullscreen = true;
    draft.effects = false;
    draft.mobile = true;
    draft.shake = 'off';
    draft.bindings.KeyW = 'KeyI';
    draft.preview(0);
    assert.equal(window.musicVolume, 0);
    draft.cancel();
    assert.equal(window.musicVolume, 0.5);
    assert.equal(tracks.menuMusic.volume, 0.5);
    assert.equal(window.effectsEnabled, true);
    assert.equal(gameStorage.getItem('settingMobile'), null);
    assert.equal(gameStorage.getItem('settingFullscreen'), null);
    const next = settingsDraft(window, context.applyMusicVolume, context.applySettings);
    assert.equal(next.effects, true);
    assert.equal(next.mobile, false);
    assert.equal(next.shake, 'normal');
    assert.equal(next.bindings.KeyW, 'KeyW');
    assert.equal(next.bindings.turretSingle, true);
    assert.equal(next.volume, 0.5);
    next.mobile = true;
    next.fullscreen = true;
    next.shake = 'reduced';
    next.bindings.KeyW = 'KeyI';
    next.preview(0.25);
    next.save();
    assert.equal(gameStorage.getItem('settingMobile'), 'true');
    assert.equal(gameStorage.getItem('settingFullscreen'), 'true');
    assert.equal(window.autoFullscreen, true);
    assert.equal(gameStorage.getItem('settingMusicVolume'), '0.25');
    assert.equal(gameStorage.getItem('settingScreenShake'), 'reduced');
    assert.equal(JSON.parse(gameStorage.getItem('settingKeyBindings')).KeyW, 'KeyI');
    assert.equal(window.musicVolume, 0.25);
    assert.ok(updates >= 2);
    next.mobile = false;
    next.save();
    assert.equal(keys.KeyW, false);
    const input = section(main, 'function playerKey(', '// SETTINGS');
    vm.runInContext(input.replace(/^[ \t]*\/\/ @dev\r?\n[\s\S]*?^[ \t]*\/\/ @enddev[^\n]*\n/gm, ''), context);
    handlers.keydown({ code: 'KeyW' });
    assert.equal(keys.KeyW, false);
    handlers.keydown({ code: 'KeyI', preventDefault() {} });
    assert.equal(keys.KeyW, true);
    handlers.keyup({ code: 'KeyI' });
    assert.equal(keys.KeyW, false);
    for (const [code, modifier] of [['ShiftLeft', 'shiftKey'], ['ControlLeft', 'ctrlKey'], ['AltRight', 'altKey'], ['Tab'], ['Enter'], ['F5']]) {
        next.bindings.KeyW = code;
        next.save();
        window.keyBindings = keyboard.readKeyBindings(gameStorage.getItem('settingKeyBindings'));
        let prevented = false;
        const event = { code, preventDefault() { prevented = true; } };
        if (modifier) event[modifier] = true;
        handlers.keydown(event);
        assert.equal(keys.KeyW, true, code);
        assert.equal(prevented, true, code);
        handlers.keyup(event);
        assert.equal(keys.KeyW, false, code);
    }
    next.bindings.secondary.Space = 'MouseLeft';
    next.save();
    const event = { button: 0, preventDefault() {} };
    handlers.keydown({ code: 'Space', preventDefault() {} });
    handlers.mousedown(event);
    handlers.mouseup(event);
    assert.equal(keys.Space, true, 'releasing the mouse keeps the held spacebar active');
    handlers.keyup({ code: 'Space' });
    assert.equal(keys.Space, false);
    handlers.mousedown(event);
    assert.equal(keys.Space, true);
    handlers.mouseup(event);
    assert.equal(keys.Space, false);

    context.tank = { turretAngle: 0 };
    vm.runInContext(section(main, "window.addEventListener('wheel'", '// Preview canvas drawing'), context);
    const scroll = { deltaY: 100, preventDefault() {} };
    next.bindings.turretSingle = false;
    next.save();
    assert.equal(keyboard.readKeyBindings(gameStorage.getItem('settingKeyBindings')).turretSingle, false);
    handlers.wheel(scroll);
    assert.equal(context.tank.turretAngle, 0, 'the one-key wheel binding is inactive in two-key mode');
    next.bindings.turretSingle = true;
    next.save();
    handlers.wheel(scroll);
    assert.equal(context.tank.turretAngle, 0.15);
    handlers.wheel({ ...scroll, deltaY: -100 });
    assert.equal(context.tank.turretAngle, 0);
});

test('cosmetic shop provides twenty unique titles without reusing tank titles', () => {
    const ctx = vm.createContext({ window: {} });
    vm.runInContext(section(main, 'const COSMETIC_SHOP_TITLES =', '// Trophies threshold'), ctx);
    const shop = Object.values(ctx.window.COSMETIC_SHOP_TITLES).map(title => title.name);
    const tanks = Object.values(ctx.window.TANK_ATMOSPHERIC_TITLES).map(title => title.name);
    assert.equal(shop.length, 20);
    assert.equal(new Set(shop).size, 20);
    assert.ok(shop.every(name => !tanks.includes(name)));
    vm.runInContext(section(main, 'function _getAtmosphericTitle(', '// Unlock the tank-specific title'), ctx);
    assert.equal(ctx.window._getTitleLabel('shop-steel-storm'), '«Стальной шторм»');
    assert.equal(ctx.window._getAtmosphericTitleColor('shop-steel-storm'), '#9ebad1');
});

test('tank titles are restored from trophies and saved for the active profile', () => {
    const gameStorage = storage();
    gameStorage.setItem('tankTrophiesData', JSON.stringify({ normal: 7999, fire: 8000 }));
    gameStorage.setItem('playerTitleUnlocks', JSON.stringify(['shop-steel-storm']));
    const snapshots = [];
    const ctx = vm.createContext({ gameStorage, window: { saveActiveProfile() {
        snapshots.push(gameStorage.getItem('playerTitleUnlocks'));
    } }, console, escapeHtml: value => value, showNotification() {} });
    vm.runInContext(section(main, 'const COSMETIC_SHOP_TITLES =', 'function _profilesLoad()'), ctx);
    vm.runInContext(section(main, 'function _getUnlockedTitles()', 'function loseModeTrophies('), ctx);
    assert.deepEqual(JSON.parse(gameStorage.getItem('playerTitleUnlocks')), ['shop-steel-storm', 'fire']);
    assert.deepEqual(JSON.parse(snapshots[0]), ['shop-steel-storm', 'fire']);

    gameStorage.setItem('tankTrophiesData', JSON.stringify({ normal: 8000, fire: 8000 }));
    vm.runInContext(section(main, 'function profileTitleOptions()', 'function profileDraft('), ctx);
    const cards = ctx.profileTitleOptions();
    assert.deepEqual(JSON.parse(gameStorage.getItem('playerTitleUnlocks')), ['shop-steel-storm', 'fire', 'normal']);
    assert.deepEqual(JSON.parse(snapshots.at(-1)), ['shop-steel-storm', 'fire', 'normal']);
    assert.ok(cards.some(card => card.id === 'normal' && card.name.includes('Выживший')));
    assert.ok(cards.some(card => card.id === 'fire' && card.name.includes('Испепелитель')));
    assert.ok(cards.some(card => card.id === 'shop-steel-storm'));
});

test('profile avatar artwork resolves saved presets and special icons without changing their identifiers', () => {
    const ctx = vm.createContext({ escapeHtml: value => value });
    vm.runInContext(section(main, 'function _isSmallEgg(av)', '// Get the tier of a preset avatar'), ctx);
    const emojiAvatars = vm.runInContext('[...PROFILE_AVATAR_TIERS.common, ...PROFILE_AVATAR_TIERS.rare, ...PROFILE_AVATAR_TIERS.unique]', ctx);
    assert.equal(emojiAvatars.length, 118);
    for (const id of emojiAvatars) {
        assert.match(ctx.profileAvatarMarkup(id, 36), /profile-avatar-emoji[^>]*>\p{Extended_Pictographic}/u, id);
    }
    const special = ['rome', 'time', 'imit', 'tank', 'red-egg', 'gre-egg', 'blu-egg', 'gold-egg', 'fire-egg', 'chik-egg', 'eas-rabbit', 'kulich', 'economy-veteran'];
    special.forEach((name, index) => {
        const markup = ctx.profileAvatarMarkup('img:' + name, 36);
        assert.ok(markup.includes('profile-avatar-special-image'));
        assert.ok(markup.includes(`background-position:${(index % 4) * 100 / 3}% ${Math.floor(index / 4) * 100 / 3}%`));
    });
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'pictures', 'png', 'icons-png', 'profile icons', 'profile-special-icons.png')));
    assert.ok(ctx.profileAvatarMarkup('img:legacy', 36).includes('png/icon-png/legacy.png'));
    const animated = vm.runInContext('PROFILE_AVATAR_TIERS.animated', ctx);
    assert.equal(animated.length, 18);
    const art = animated.map(id => ctx.profileAvatarMarkup(id, 36));
    assert.equal(new Set(art).size, 18);
    for (const markup of art) {
        assert.ok(markup.includes('profile-avatar-animated'));
        assert.ok(markup.includes('<svg'));
        assert.ok(!markup.includes('undefined'));
    }
});

function profileContext(store) {
    const window = {};
    const gameStorage = require('../src/saves.js').openSaves(store, {
        reload: () => window.location.replace('/'), schedule: callback => callback()
    });
    const context = vm.createContext({ gameStorage, window, console });
    vm.runInContext(section(main, 'function _profilesLoad()', '/** Switch to profile'), context);
    vm.runInContext(`let coins = Number(gameStorage.getItem('tankCoins') ?? 100), tokens = Number(gameStorage.getItem('tankTokens') ?? 0), gems = 0,
        parts = Number(gameStorage.getItem('tankParts') ?? 100), trophies = 0;
        let claimedRewards = [], unlockedTanks = ['normal'],
        tankUpgrades = JSON.parse(gameStorage.getItem('tankUpgrades') || '{}');`, context);
    vm.runInContext(section(main, 'const trophyRoadRewards = [', '// Unlocked tanks list'), context);
    vm.runInContext(section(main, 'function saveTankUpgrades()', '// Returns damage multiplier'), context);
    vm.runInContext(section(main, 'function saveProgress()', '// Camera follow flag'), context);
    return context;
}

test('profile reload preserves purchased upgrades and selected tank', () => {
    const gameStorage = storage();
    const ctx = profileContext(gameStorage);
    Object.assign(ctx, {
        document: { querySelectorAll: () => [], getElementById: () => null },
        tank: {}, setTankHP: () => {}, setTankSpeed: () => {}
    });
    vm.runInContext("let tankType = 'normal', tankColor = '';", ctx);
    vm.runInContext(section(main, 'window.setSelectedTank = function(selectedType)', '// Function to get current tank type'), ctx);
    vm.runInContext(`parts -= 50; gameStorage.setItem('tankParts', parts);
        tankUpgrades.normal = { hp: 1 }; saveTankUpgrades();
        window.setSelectedTank('ice');`, ctx);
    profileContext(gameStorage);
    assert.equal(gameStorage.getItem('tankParts'), '50');
    assert.deepEqual(JSON.parse(gameStorage.getItem('tankUpgrades')), { normal: { hp: 1 } });
    assert.equal(gameStorage.getItem('tankSelected'), 'ice');
});

test('profile backgrounds stay with their profile across creation, edits and reloads', () => {
    const gameStorage = storage();
    let ctx = profileContext(gameStorage);
    ctx.window.location = { pathname: '/index.html', replace() {} };
    vm.runInContext(section(main, 'window.createProfile =', 'let coins = parseInt'), ctx);
    assert.equal(ctx.window.getProfileList()[0].background, 'default');
    ctx.window.editProfile(0, 'First', '🎮', 'forest');
    ctx.window.createProfile('Second', '🎮', 'arctic');
    ctx = profileContext(gameStorage);
    ctx.window.location = { pathname: '/index.html', replace() {} };
    vm.runInContext(section(main, 'window.switchProfile =', '/** Create a new profile'), ctx);
    vm.runInContext(section(main, 'window.createProfile =', 'let coins = parseInt'), ctx);
    assert.equal(ctx.window.getProfileList()[0].background, 'forest');
    assert.equal(ctx.window.getProfileList()[1].background, 'arctic');
    ctx.window.switchProfile(0);
    ctx = profileContext(gameStorage);
    vm.runInContext(section(main, 'window.createProfile =', 'let coins = parseInt'), ctx);
    assert.equal(ctx.window.getProfileList()[0].background, 'forest');
    assert.equal(ctx.window.getProfileList()[1].background, 'arctic');
});

test('cosmetic offer state and purchased title stay with their profile across switches', () => {
    const gameStorage = storage();
    gameStorage.setItem('megare_profiles', JSON.stringify([
        { name: 'First', data: { tankCoins: '731', cosmeticShop: '{"period":42,"offers":[],"revealed":true}', playerTitleUnlocks: '["shop-collector"]', playerTitle: 'shop-collector' } },
        { name: 'Second', data: { tankCoins: '202' } }
    ]));
    let ctx = profileContext(gameStorage);
    assert.equal(gameStorage.getItem('playerTitle'), 'shop-collector');
    assert.equal(JSON.parse(gameStorage.getItem('cosmeticShop')).period, 42);
    ctx.window.location = { pathname: '/index.html', replace() {} };
    vm.runInContext(section(main, 'window.switchProfile =', '/** Create a new profile'), ctx);
    ctx.window.switchProfile(1);
    ctx = profileContext(gameStorage);
    assert.equal(gameStorage.getItem('cosmeticShop'), null);
    assert.equal(gameStorage.getItem('playerTitleUnlocks'), null);
    ctx.window.location = { pathname: '/index.html', replace() {} };
    vm.runInContext(section(main, 'window.switchProfile =', '/** Create a new profile'), ctx);
    ctx.window.switchProfile(0);
    profileContext(gameStorage);
    assert.equal(gameStorage.getItem('playerTitle'), 'shop-collector');
    assert.equal(JSON.parse(gameStorage.getItem('cosmeticShop')).period, 42);
    assert.deepEqual(JSON.parse(gameStorage.getItem('playerTitleUnlocks')), ['shop-collector']);
});

test('legacy selected backgrounds migrate without losing resources or moving between profiles', () => {
    const gameStorage = storage();
    gameStorage.setItem('megare_profiles', JSON.stringify([
        { name: 'First', background: 'forest', data: { tankCoins: '731', tankAvatarUnlocks: '["animated:lion"]' } },
        { name: 'Second', data: { tankCoins: '202', tankBackgroundUnlocks: '["ice"]' } }
    ]));
    let ctx = profileContext(gameStorage);
    assert.equal(gameStorage.getItem('tankCoins'), '731');
    assert.deepEqual(JSON.parse(gameStorage.getItem('tankBackgroundUnlocks')), ['forest']);
    assert.deepEqual(JSON.parse(gameStorage.getItem('tankAvatarUnlocks')), ['animated:lion']);
    ctx.window.location = { pathname: '/index.html', replace() {} };
    vm.runInContext(section(main, 'window.switchProfile =', '/** Create a new profile'), ctx);
    ctx.window.switchProfile(1);
    ctx = profileContext(gameStorage);
    assert.equal(gameStorage.getItem('tankCoins'), '202');
    assert.deepEqual(JSON.parse(gameStorage.getItem('tankBackgroundUnlocks')), ['ice']);
    assert.equal(gameStorage.getItem('tankAvatarUnlocks'), null);
});

test('background picker hides locked items and empty groups', () => {
    const gameStorage = storage();
    const ctx = vm.createContext({ gameStorage });
    vm.runInContext(section(main, 'const CONTAINER_ORDINARY_BACKGROUNDS =', 'function weightedContainerChoice'), ctx);
    vm.runInContext(section(main, 'const PROFILE_BACKGROUNDS =', 'function renderProfilesList()'), ctx);
    vm.runInContext(section(main, 'function profileBackgroundOptions(', 'function profileAvatarOptions('), ctx);
    const defaults = ctx.profileBackgroundOptions(true);
    assert.equal(defaults.length, 1);
    assert.equal(defaults[0].items[0].name, 'default');
    gameStorage.setItem('tankBackgroundUnlocks', '["steel","arctic"]');
    const groups = ctx.profileBackgroundOptions(true);
    assert.deepEqual(Array.from(groups, group => group.label), ['Обычные', 'Редкие']);
    assert.equal(groups[0].items.length, 2);
    assert.equal(groups[1].items[0].title, 'Сияние');
    assert.equal(ctx.profileBackgroundOptions(false).length, 1);
    assert.equal(ctx.profileBackgroundOptions(false)[0].items.length, 1);
});

test('avatar picker shows only owned icons and omits empty tiers', () => {
    const ctx = vm.createContext({
        PROFILE_AVATAR_TIERS: { common: ['common'], rare: ['rare'], unique: ['epic'], animated: ['animated'] },
        _isAvatarUnlocked: av => av === 'rare', _getAvatarUnlocks: () => [], _getUnlockedSpecialIcons: () => [] });
    vm.runInContext(section(main, 'function profileAvatarOptions(', 'function profileAvatarColor('), ctx);
    const groups = ctx.profileAvatarOptions(true);
    assert.deepEqual(Array.from(groups, group => group.label), ['Обычные · бесплатно', 'Редкие · из ящиков']);
    assert.deepEqual(Array.from(groups, group => group.items[0]), ['common', 'rare']);
    ctx._getAvatarUnlocks = () => ['tank-road:ice:750', 'league:1'];
    ctx._getUnlockedSpecialIcons = () => ['tank'];
    const special = ctx.profileAvatarOptions(true).filter(group => group.special);
    assert.equal(special.length, 1);
    assert.deepEqual([...special[0].items], ['tank-road:ice:750', 'league:1', 'img:tank']);
    assert.equal(ctx.profileAvatarOptions(false).length, 1);
});

function containerContext(gameStorage) {
    const ctx = profileContext(gameStorage);
    Object.assign(ctx, {
        containerFlowType: null, containerFlowModal: { style: { setProperty(name, value) { this[name] = value; }, removeProperty(name) { delete this[name]; } }, dataset: {} },
        containerFlowText: { textContent: '' }, containerFlowPreview: {}, containerFlowCancel: { style: {} },
        containerDropArea: null,
        document: { querySelector: () => null, getElementById: () => null }, setTimeout: () => 1, clearTimeout: () => {},
        getRandomInt: () => 1, showNotification: () => {}, updateCoinDisplay: () => {},
        openMiniContainer: () => { vm.runInContext('coins += 10', ctx); return { type: 'coins', amount: 10 }; }
    });
    vm.runInContext(section(main, 'const CONTAINER_TOKEN_PRICES =', 'let gems ='), ctx);
    ctx.gameView = {};
    vm.runInContext(section(main, 'let containerDropTimers = [];', 'function cancelContainer()'), ctx);
    vm.runInContext('animateContainerDrops = () => {}', ctx);
    return ctx;
}

test('free containers survive cancellation and reload, and paid opening costs tokens', () => {
    const gameStorage = storage();
    gameStorage.setItem('tankTokens', '10');
    let ctx = containerContext(gameStorage);
    vm.runInContext("showFreeContainerFlow('mini', 2); closeContainerFlow(); showContainerFlow('mini'); handleContainerClick()", ctx);
    assert.equal(vm.runInContext('coins', ctx), 110);
    assert.equal(vm.runInContext('tokens', ctx), 0);
    assert.deepEqual(JSON.parse(gameStorage.getItem('pendingFreeContainers')), ['mini', 'mini']);
    ctx = containerContext(gameStorage);
    vm.runInContext('processNextContainer(); handleContainerClick()', ctx);
    assert.deepEqual(JSON.parse(gameStorage.getItem('pendingFreeContainers')), ['mini']);
    assert.equal(JSON.parse(gameStorage.getItem('megare_profiles'))[0].data.tankCoins, '120');
});

test('league container colors survive reload and do not leak to ordinary containers', () => {
    const gameStorage = storage();
    let ctx = containerContext(gameStorage);
    vm.runInContext("showFreeContainerFlow('mini', 2, true, '#c35b70')", ctx);
    assert.deepEqual(JSON.parse(gameStorage.getItem('pendingFreeContainers')), [
        { type: 'mini', leagueColor: '#c35b70' }, { type: 'mini', leagueColor: '#c35b70' }
    ]);
    ctx = containerContext(gameStorage);
    vm.runInContext('processNextContainer()', ctx);
    assert.equal(ctx.containerFlowModal.style['--league-color'], '#c35b70');
    assert.equal(ctx.containerFlowModal.dataset.leagueReward, 'true');
    vm.runInContext('closeContainerFlow()', ctx);
    assert.equal(ctx.containerFlowModal.dataset.leagueReward, undefined);
    vm.runInContext("showFreeContainerFlow('mini')", ctx);
    assert.equal(ctx.containerFlowModal.style['--league-color'], '#c35b70');
    vm.runInContext('handleContainerClick(); closeContainerFlow(); processNextContainer(); handleContainerClick(); closeContainerFlow(); processNextContainer()', ctx);
    assert.equal(ctx.containerFlowModal.dataset.leagueReward, undefined);
    assert.equal(ctx.containerFlowModal.style['--league-color'], undefined);
});

test('legacy profiles start without tokens and preserve other progress', () => {
    const gameStorage = storage();
    gameStorage.setItem('tankCoins', '731');
    gameStorage.setItem('tankParts', '42');
    gameStorage.setItem('tankUpgrades', '{"normal":{"hp":2}}');
    let ctx = profileContext(gameStorage);
    assert.equal(vm.runInContext('tokens', ctx), 0);
    vm.runInContext('tokens = 37; saveProgress()', ctx);
    ctx = profileContext(gameStorage);
    assert.equal(vm.runInContext('tokens', ctx), 37);
    assert.equal(gameStorage.getItem('tankCoins'), '731');
    assert.equal(gameStorage.getItem('tankParts'), '42');
    assert.deepEqual(JSON.parse(gameStorage.getItem('tankUpgrades')), { normal: { hp: 2 } });
});

test('switching profiles keeps token balances and promo history separate', () => {
    const gameStorage = storage();
    gameStorage.setItem('megare_profiles', JSON.stringify([
        { name: 'Old', data: { tankCoins: '100', tankPromoUsed: '[]' } },
        { name: 'New', data: { tankCoins: '200', tankTokens: '80', tankPromoUsed: '["ECONOMY2026"]' } }
    ]));
    let ctx = profileContext(gameStorage);
    ctx.window.location = { pathname: '/index.html', replace() {} };
    vm.runInContext(section(main, 'window.switchProfile =', '/** Create a new profile'), ctx);
    vm.runInContext('tokens = 25; saveProgress(); window.switchProfile(1)', ctx);
    ctx = profileContext(gameStorage);
    assert.equal(vm.runInContext('tokens', ctx), 80);
    assert.equal(gameStorage.getItem('tankCoins'), '200');
    assert.deepEqual(JSON.parse(gameStorage.getItem('tankPromoUsed')), ['ECONOMY2026']);
    ctx.window.location = { pathname: '/index.html', replace() {} };
    vm.runInContext(section(main, 'window.switchProfile =', '/** Create a new profile'), ctx);
    ctx.window.switchProfile(0);
    ctx = profileContext(gameStorage);
    assert.equal(vm.runInContext('tokens', ctx), 25);
    assert.equal(gameStorage.getItem('tankCoins'), '100');
    assert.deepEqual(JSON.parse(gameStorage.getItem('tankPromoUsed')), []);
});

test('every paid container checks tokens at opening and confirmation', () => {
    for (const [type, price] of Object.entries({ mini: 10, bronze: 40, legendary: 220, glitch: 180, mythic: 380, omega: 650, alpha: 2000, mechParts: 180 })) {
        const gameStorage = storage();
        gameStorage.setItem('tankTokens', String(price - 1));
        const ctx = containerContext(gameStorage);
        for (const fn of ['openContainer', 'openSuperContainer', 'openMythicContainer', 'openOmegaContainer', 'openMechPartsContainer', 'openAlphaContainer', 'openAlphaGuaranteedSlot']) {
            ctx[fn] = () => ({ type: 'coins', amount: 1 });
        }
        ctx.openGlitchRewards = () => [{ type: 'coins', amount: 1 }];
        vm.runInContext(`showContainerFlow('${type}')`, ctx);
        assert.equal(ctx.containerFlowType, null, type);
        vm.runInContext(`tokens = ${price}; showContainerFlow('${type}'); closeContainerFlow()`, ctx);
        assert.equal(vm.runInContext('tokens', ctx), price, type);
        vm.runInContext(`showContainerFlow('${type}'); tokens--; handleContainerConfirm()`, ctx);
        assert.equal(vm.runInContext('tokens', ctx), price - 1, type);
        vm.runInContext(`tokens = ${price}; showContainerFlow('${type}'); handleContainerConfirm()`, ctx);
        assert.equal(vm.runInContext('tokens', ctx), 0, type);
        assert.equal(gameStorage.getItem('tankTokens'), '0', type);
    }
});

test('paid and free glitch openings use their reward generator', () => {
    for (const isFree of [false, true]) {
        const gameStorage = storage();
        gameStorage.setItem('tankTokens', '180');
        const ctx = containerContext(gameStorage);
        let calls = 0;
        ctx.openGlitchRewards = () => { calls++; return Array.from({ length: 10 }, () => ({ type: 'coins', amount: 1 })); };
        if (isFree) vm.runInContext("showFreeContainerFlow('glitch'); handleFreeContainerConfirm()", ctx);
        else vm.runInContext("showContainerFlow('glitch'); handleContainerConfirm()", ctx);
        assert.equal(calls, 1);
        assert.equal(ctx.containerFlowModal.dataset.glitchBurst, 'strong');
        assert.equal(vm.runInContext('tokens', ctx), isFree ? 180 : 0);
    }
});

test('paid and free mythic openings generate four to six rewards', () => {
    for (const isFree of [false, true]) {
        for (const useMax of [false, true]) {
            const gameStorage = storage();
            gameStorage.setItem('tankTokens', '600');
            const ctx = containerContext(gameStorage);
            let rewards = 0;
            ctx.getRandomInt = (min, max) => useMax ? max : min;
            ctx.openMythicContainer = () => { rewards++; return { type: 'coins', amount: 1 }; };
            if (isFree) vm.runInContext("showFreeContainerFlow('mythic'); handleFreeContainerConfirm()", ctx);
            else vm.runInContext("showContainerFlow('mythic'); handleContainerConfirm()", ctx);
            assert.equal(rewards, useMax ? 6 : 4);
        }
    }
});

test('paid and free alpha openings have one guaranteed and four to seven regular slots', () => {
    for (const isFree of [false, true]) {
        for (const useMax of [false, true]) {
            const gameStorage = storage();
            gameStorage.setItem('tankTokens', '3000');
            const ctx = containerContext(gameStorage);
            let guaranteed = 0, regular = 0;
            ctx.getRandomInt = (min, max) => useMax ? max : min;
            ctx.openAlphaGuaranteedSlot = () => { guaranteed++; return { type: 'coins', amount: 1 }; };
            ctx.openAlphaContainer = () => { regular++; return { type: 'coins', amount: 1 }; };
            if (isFree) vm.runInContext("showFreeContainerFlow('alpha'); handleFreeContainerConfirm()", ctx);
            else vm.runInContext("showContainerFlow('alpha'); handleContainerConfirm()", ctx);
            assert.equal(guaranteed, 1);
            assert.equal(regular, useMax ? 7 : 4);
        }
    }
});

test('promotions award once and retain their use on reload', () => {
    const gameStorage = storage();
    function setup() {
        const ctx = profileContext(gameStorage);
        Object.assign(ctx, { achievementData: { claimed: {} }, saveAchievements() {}, updateCoinDisplay() {} });
        vm.runInContext(section(main, 'const _PROMO_CODES =', '// ────────────────────────────────────────────────────────────────────────────'), ctx);
        return ctx;
    }
    let ctx = setup();
    assert.ok(ctx.activatePromo('EM5p7#89').ok);
    assert.ok(!ctx.activatePromo('EM5p7#89').ok);
    assert.equal(vm.runInContext('tokens', ctx), 50);
    assert.equal(vm.runInContext('gems', ctx), 15);
    assert.ok(ctx.activatePromo('ECONOMY2026').ok);
    assert.equal(vm.runInContext('tokens', ctx), 150);
    assert.equal(ctx.achievementData.claimed.icon_economy_veteran, true);
    ctx = setup();
    assert.ok(!ctx.activatePromo('ECONOMY2026').ok);
    assert.equal(vm.runInContext('tokens', ctx), 150);
});

test('standard victory awards trophies and tokens once, while trial and custom maps do not', () => {
    const start = physics.indexOf('// Training mode: intercept any premature game-over');
    const end = physics.indexOf('// Clamp all entities back inside world bounds', start);
    assert.ok(start >= 0 && end > start);
    const rewards = { single: [10, 5], team: [15, 8], duel: [5, 2], onevsall: [25, 20], bossfight: [100, 40], trial: [0, 0], custom: [0, 0] };
    for (const [mode, [expectedTokens, expectedTrophies]] of Object.entries(rewards)) {
        const vehicleAwards = [];
        const ctx = vm.createContext({
            currentMode: mode, gameState: 'playing', tank: { alive: true, hp: 100 },
            tankType: 'normal', enemies: [], coins: 0, trophies: 0, tokens: 0,
            window: { _customMapActive: mode === 'custom', _customMapTriggerState: { hadHostiles: true } },
            saveProgress() {}, syncResultOverlay() {},
            addIndividualTankTrophies: (type, amount) => vehicleAwards.push([type, amount])
        });
        vm.runInContext(section(main, 'const VICTORY_TOKEN_REWARDS =', 'let gems ='), ctx);
        Object.assign(ctx, {
            battleSessionId: 1, battleVehicle: 'normal', determineOutcomeType: () => 'normal',
            getMinimumTrophyLevel: () => 0,
            gameStorage: { stageProfile: fn => fn(), getItem: () => null,
                setItem: (_, value) => vehicleAwards.push(['normal', JSON.parse(value).normal]) }
        });
        ctx.window.onBattleWin = () => {};
        Object.assign(ctx, { resultDeltas: require('../src/results.js').resultDeltas,
            gameSession: { commit(stage, done) { stage(); done(); } } });
        vm.runInContext(section(main, 'function settleBattle(won)', '// Battle metrics tracking'), ctx);
        vm.runInContext(`function finishBattle() { ${physics.slice(start, end)} }`, ctx);
        ctx.finishBattle();
        ctx.finishBattle();
        assert.equal(ctx.tokens, expectedTokens, mode);
        assert.equal(ctx.trophies, expectedTrophies, mode);
        assert.deepEqual(vehicleAwards, expectedTrophies ? [['normal', expectedTrophies]] : [], mode);
        assert.equal(ctx.coins, 0, mode);
    }
});

test('two lethal effects in one battle apply the mode penalty once, and the next battle can deduct again', () => {
    const deductions = [];
    const ctx = vm.createContext({ currentMode: 'duel', battleSessionId: 1, battleVehicle: 'imitator',
        gameState: 'lose', trophies: 50, tokens: 0, getMinimumTrophyLevel: () => 0,
        determineOutcomeType: () => 'normal', saveProgress() {},
        gameStorage: { stageProfile: fn => fn(), getItem: () => '{"imitator":50}',
            setItem: (_, value) => deductions.push(50 - JSON.parse(value).imitator) },
        window: {}, resultDeltas: require('../src/results.js').resultDeltas,
            gameSession: { commit(stage, done) { stage(); done(); } } });
    vm.runInContext(section(main, 'const VICTORY_TOKEN_REWARDS =', 'let gems ='), ctx);
    vm.runInContext(section(main, 'function settleBattle(won)', '// Battle metrics tracking'), ctx);
    vm.runInContext(section(main, 'function loseModeTrophies()', 'function saveProgress()'), ctx);
    ctx.loseModeTrophies();
    ctx.loseModeTrophies();
    ctx.battleSessionId++;
    ctx.currentMode = 'onevsall';
    ctx.loseModeTrophies();
    assert.deepEqual(deductions, [1, 5]);
});

test('damage protection prevents lethal hits and special projectiles update independently of drawing', () => {
    let losses = 0;
    const ctx = vm.createContext({
        tank: { x: 100, y: 100, w: 20, h: 20, hp: 10, team: 0, kamikazeInvincible: true },
        tankType: 'kamikaze', currentMode: 'single', gameState: 'playing',
        window: { frameCount: 100 },
        objects: [], enemies: [], allies: [], worldWidth: 1000, worldHeight: 1000,
        buratinoBarrages: [{ x: 300, y: 300, vx: 3, vy: 0, life: 5, radius: 5 }],
        musicalSoundWaves: [{ x: 110, y: 110, vx: 0, vy: 0, life: 5, radius: 5, damage: 50, team: 1, bounces: 0, maxBounces: 5 }],
        electricRays: [{ life: 3 }],
        isBurovoyBurrowActive: e => e.tankType === 'burovoy' && !!e.burovoyBurrowActive,
        spawnParticle: () => {}, spawnExplosion: () => {}, loseModeTrophies: () => { losses++; },
        syncResultOverlay: () => { losses++; }
    });
    vm.runInContext(section(physics, 'function applyTargetDamageModifiers(', 'function refreshSandstormDebuff('), ctx);
    vm.runInContext(section(physics, 'function applyPharaohSwarmDamage(', 'function updatePharaohSwarm('), ctx);
    vm.runInContext(section(physics, 'function updateSpecialProjectiles()', 'function updatePhysics()'), ctx);
    vm.runInContext('dealDamageToEntity(tank, 100); applyPharaohSwarmDamage(tank, 100); updateSpecialProjectiles()', ctx);
    assert.equal(ctx.tank.hp, 10);
    assert.equal(ctx.gameState, 'playing');
    assert.equal(losses, 0);
    assert.equal(ctx.buratinoBarrages[0].x, 303);
    assert.equal(ctx.electricRays[0].life, 2);
    vm.runInContext("tank.kamikazeInvincible = false; tankType = 'burovoy'; tank.burovoyBurrowActive = true; dealDamageToEntity(tank, 100)", ctx);
    assert.equal(ctx.tank.hp, 10);
    vm.runInContext('tank.burovoyBurrowActive = false; dealDamageToEntity(tank, 5)', ctx);
    assert.equal(ctx.tank.hp, 5);
    vm.runInContext('updateSpecialProjectiles()', ctx);
    assert.equal(ctx.gameState, 'lose');
    assert.equal(losses, 2);
});

test('pause stops simulation, preserves ability timers and returns to menu', () => {
    const listeners = {};
    const elements = Object.fromEntries(['pauseMenu', 'pauseResumeBtn', 'pauseRestartBtn', 'pauseMenuBtn', 'mainMenu'].map(id => [id, {
        style: { display: id === 'mainMenu' ? 'none' : '' },
        addEventListener: (type, fn) => { listeners[id + ':' + type] = fn; }
    }]));
    elements.gameRoot = { insertAdjacentHTML() {} };
    let now = 1000, musicUpdates = 0;
    const ctx = vm.createContext({
        document: { body: { insertAdjacentHTML: () => {} }, getElementById: id => elements[id] || null, addEventListener: (type, fn) => { listeners[type] = fn; } },
        gameStorage: storage(), window: {},
        Date: { now: () => now }, gameSession: {}, gameView: {}, gameState: 'playing', gameStartTime: 500,
        tank: { beamStart: 800, lastHitTime: 900 }, enemies: [], allies: [], keys: { w: true },
        updateMusic: () => { musicUpdates++; }
    });
    vm.runInContext(pause, ctx);
    vm.runInContext(section(main, 'function update() {', 'let _lastDisplayedResources'), ctx);
    ctx.window.openPauseMenu();
    ctx.update();
    assert.equal(musicUpdates, 1);
    assert.equal(ctx.keys.w, false);
    now = 3000;
    assert.equal(ctx.gameView.paused, true);
    ctx.window.closePauseMenu();
    assert.equal(ctx.gameStartTime, 2500);
    assert.equal(ctx.tank.beamStart, 2800);
    ctx.window.openPauseMenu();
    vm.runInContext(section(main, '    window.goToMenuNoReload =', '// Apply initial music volume'), ctx);
    ctx.restoreCombatForm = () => {};
    ctx.document.querySelectorAll = () => [];
    ctx.window.goToMenuNoReload();
    assert.equal(ctx.gameState, 'menu');
    assert.equal(ctx.window.isPaused(), false);
});
