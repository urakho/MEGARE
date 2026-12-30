const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
function section(start, end) {
    const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
    assert.ok(a >= 0 && b > a, start);
    return source.slice(a, b);
}

function setup() {
    const store = new Map();
    const random = [];
    const math = Object.create(Math);
    math.random = () => random.length ? random.shift() : 0;
    const gameStorage = {
        getItem: key => store.has(key) ? store.get(key) : null,
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: key => store.delete(key)
    };
    const ctx = vm.createContext({ Math: math, gameStorage, window: {},
        updateTankDetailButton() {}, escapeHtml: v => v,
        tankDescriptions: {}, getRandomInt: min => min });
    vm.runInContext("let coins=0, gems=0, parts=0, unlockedTanks=[];", ctx);
    vm.runInContext(section('const allTanksList =', '// Show reward modal'), ctx);
    vm.runInContext(section('function _isSmallEgg(av)', '// Get/set selected avatars per tank'), ctx);
    vm.runInContext(section('const PROFILE_BACKGROUNDS =', 'function renderProfilesList()'), ctx);
    vm.runInContext(section('const CONTAINER_REWARDS =', '// Open mini container'), ctx);
    return { ctx, random, gameStorage };
}

test('container slot and cosmetic tables total 100 percent', () => {
    const { ctx } = setup();
    const configs = vm.runInContext('CONTAINER_REWARDS', ctx);
    for (const config of Object.values(configs)) {
        assert.equal(config.rewards.reduce((sum, entry) => sum + entry[1], 0), 100);
        assert.equal(config.icons.reduce((a, b) => a + b, 0), 100);
        assert.equal(config.backgrounds.reduce((a, b) => a + b, 0), 100);
        if (config.tanks) assert.equal(Object.values(config.tanks).reduce((a, b) => a + b, 0), 100);
    }
    assert.deepEqual(Array.from(configs.bronze.backgrounds), [70, 30]);
    assert.deepEqual(Array.from(configs.legendary.backgrounds), [60, 40]);
    assert.deepEqual(Array.from(configs.mythic.backgrounds), [55, 45]);
    assert.deepEqual(Array.from(configs.mythic.icons), [47.5, 40, 12.5]);
    assert.deepEqual({ ...configs.mythic.tanks }, { rare: 42.5, super_rare: 30, epic: 17.5, legendary: 7.5, mythic: 1.25, chromatic: 1.25 });
    assert.deepEqual(Array.from(configs.omega.backgrounds), [50, 50]);
    assert.deepEqual(Array.from(configs.alpha.backgrounds), [50, 50]);
});

test('avatar names match the artwork used by the shared profile and reward renderer', () => {
    const { ctx } = setup();
    for (const [id, emoji, label] of [
        ['portrait:yeti', '🦍', 'Горилла'],
        ['portrait:armadillo', '🦔', 'Ёж'],
        ['new-icon:unique-pirate', '🏴‍☠️', 'Пиратский флаг']
    ]) {
        assert.equal(ctx.profileAvatarName(id), label);
        const markup = ctx.profileAvatarMarkup(id, 64);
        assert.ok(markup.includes(emoji));
        assert.ok(markup.includes('aria-label="' + label + '"'));
    }
    const tiers = vm.runInContext('PROFILE_AVATAR_TIERS', ctx);
    for (const id of Object.values(tiers).flat()) assert.notEqual(ctx.profileAvatarName(id), 'Иконка', id);
});

test('background drops and currency icons register generated artwork, and menu assets are present', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');
    const { ctx } = setup();
    const backgrounds = vm.runInContext('CONTAINER_RARE_BACKGROUNDS', ctx);
    const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'profile-background-art.js'), 'utf8');
    const drawing = new Proxy({}, { get(target, key) {
        if (key in target) return target[key];
        if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
        return () => {};
    } });
    let generatedStyle = '';
    const canvas = { getContext: () => drawing, toDataURL: type => 'data:' + type + ';base64,reward' };
    vm.runInNewContext(source, { document: {
        createElement: tag => tag === 'canvas' ? canvas : {},
        head: { appendChild: style => { generatedStyle = style.textContent; } }
    } });
    for (const name of backgrounds) {
        assert.ok(generatedStyle.includes('.profile-bg--' + name + '{--rare-art:url("data:image/jpeg'), name);
    }
    for (const name of vm.runInContext('CONTAINER_ORDINARY_BACKGROUNDS', ctx)) {
        assert.ok(generatedStyle.includes('.profile-bg--' + name + '{--ordinary-art:url("data:image/jpeg'), name);
    }
    const emblemSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'emblem-art.js'), 'utf8');
    let currencyStyle = '';
    vm.runInNewContext(emblemSource, { window: {}, Path2D: class {}, document: {
        createElement: tag => tag === 'canvas' ? canvas : {},
        head: { append: style => { currencyStyle = style.textContent; } }
    } });
    assert.doesNotMatch(css, /pictures\/svg\/currency-/);
    for (const kind of ['coin', 'token', 'gem', 'part', 'trophy']) {
        assert.ok(currencyStyle.includes('.currency-icon--' + kind + '{--currency-art:url("data:image/webp'), kind);
    }
    for (const file of ['drone-icon.jpg', 'mech-icon.jpg', 'tank-icon.jpg']) {
        assert.ok(fs.existsSync(path.join(__dirname, '..', 'pictures', 'png', 'icons-png', 'menu-icons', file)));
    }
});

test('each random slot follows the configured reward boundaries', () => {
    const { ctx, random } = setup();
    vm.runInContext("containerCosmeticReward = type => ({type}); containerTankReward = () => ({type:'tank'});", ctx);
    const cases = {
        bronze: [[0,'coins',15,25],[40,'coins',25,50],[70,'coins',50,80],[80,'gems',1,2],[87.5,'icon'],[95,'background']],
        legendary: [[0,'coins',50,100],[35,'coins',100,150],[60,'gems',2,4],[75,'icon'],[85,'background'],[92.5,'tank']],
        glitch: [[0,'coins',50,100],[30,'coins',100,150],[50,'gems',3,6],[65,'gems',6,10],[75,'icon'],[85,'background'],[92.5,'tank']],
        mythic: [[0,'coins',80,120],[32.25,'coins',120,180],[54.75,'gems',3,6],[67.25,'gems',6,8],[74.75,'icon'],[84.75,'background'],[92.25,'tank']],
        omega: [[0,'coins',100,150],[31,'coins',150,200],[52,'gems',4,8],[62.5,'gems',8,12],[70,'tank'],[80,'icon'],[92.5,'background']],
        alpha: [[0,'coins',150,200],[31.25,'coins',200,300],[52.5,'gems',6,8],[67.5,'icon'],[77.5,'background'],[87.5,'gems',8,12],[95,'tank']]
    };
    for (const [name, boundaries] of Object.entries(cases)) {
        for (const [value, type, amount, maximum] of boundaries) {
            random.push((value + .000001) / 100);
            const reward = ctx.rollContainerSlot(name, {});
            assert.equal(reward.type, type, `${name} ${value}%`);
            if (amount !== undefined) assert.equal(reward.amount, amount, `${name} ${value}%`);
            if (maximum !== undefined) {
                ctx.getRandomInt = (min, max) => max;
                random.push((value + .000001) / 100);
                assert.equal(ctx.rollContainerSlot(name, {}).amount, maximum, `${name} ${value}% maximum`);
                ctx.getRandomInt = min => min;
            }
        }
    }
});

test('glitch container count boundaries, single-slot table and multipliers', () => {
    for (const [roll, count] of [[0,2],[52.5,3],[82.5,4],[94.7,5],[98.7,8],[99.7,1],[99.9,10]]) {
        const { ctx, random } = setup();
        vm.runInContext("rollContainerSlot = () => ({type:'tank'})", ctx);
        random.push((roll + .00001) / 100, 0, 0);
        assert.equal(ctx.openGlitchRewards().length, count, String(roll));
    }
    for (const [roll, type, base] of [[0,'gems',5],[50,'gems',10],[80,'coins',100]]) {
        for (const [factorRoll, multiplier] of [[0,1],[85,2],[99,3]]) {
            const { ctx, random } = setup();
            random.push(.998, (roll + .00001) / 100, (factorRoll + .00001) / 100);
            const [reward] = ctx.openGlitchRewards();
            assert.equal(reward.type, type);
            assert.equal(reward.amount, base * multiplier);
            assert.equal(vm.runInContext(type, ctx), reward.amount);
            assert.equal(reward.multiplier || 1, multiplier);
        }
    }
    const { ctx, random } = setup();
    vm.runInContext("let slot = 0; rollContainerSlot = () => ++slot === 1 ? (coins += 50, {type:'coins',amount:50}) : (gems += 3, {type:'gems',amount:3});", ctx);
    random.push(0, .9, .995);
    const rewards = ctx.openGlitchRewards();
    assert.equal(rewards[0].amount, 100);
    assert.equal(rewards[1].amount, 9);
    assert.equal(vm.runInContext('coins', ctx), 100);
    assert.equal(vm.runInContext('gems', ctx), 9);
});

test('glitch artwork shows ERROR and only breaks during an animated opening', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'container-art.js'), 'utf8');
    const labels = [];
    const scanLines = [];
    const tornRows = [];
    const motion = { matches: false };
    let nextFrame;
    const drawing = new Proxy({}, { get(target, key) {
        if (key in target) return target[key];
        if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
        if (key === 'fillText') return text => labels.push(text);
        if (key === 'drawImage') return (...args) => tornRows.push(args);
        if (key === 'fillRect') return () => {
            if (target.fillStyle === '#68efce') scanLines.push(true);
        };
        return () => {};
    }});
    const canvas = { width: 240, height: 200, dataset: { containerArt: 'glitch' }, getContext: () => drawing };
    const ctx = vm.createContext({ gameSession: { signal: new AbortController().signal }, window: { matchMedia: () => motion },
        document: { querySelectorAll: () => [canvas], getElementById: () => canvas, addEventListener() {}, hidden: false },
        performance: { now: () => 1000 }, requestAnimationFrame(callback) { nextFrame = callback; return 1; }, cancelAnimationFrame() {} });
    vm.runInContext(source, ctx);
    ctx.window.ContainerArt.showShop();
    ctx.window.ContainerArt.showFlow('glitch');
    assert.deepEqual(labels, ['ERROR', 'ERROR']);
    assert.equal(scanLines.length, 0);
    ctx.window.ContainerArt.setFlowStage('open');
    nextFrame(1350);
    assert.ok(scanLines.length > 0);
    assert.ok(tornRows.some(([, sourceX, , , , destX]) => sourceX !== destX));
    scanLines.length = 0;
    tornRows.length = 0;
    nextFrame(2135);
    assert.equal(scanLines.length, 0);
    assert.equal(tornRows.length, 0);
    ctx.window.ContainerArt.hideFlow();
    motion.matches = true;
    nextFrame = null;
    ctx.window.ContainerArt.showFlow('glitch');
    ctx.window.ContainerArt.setFlowStage('open');
    assert.equal(nextFrame, null);
    assert.equal(scanLines.length, 0);
    assert.equal(tornRows.length, 0);
    ctx.window.ContainerArt.hideFlow();
});

test('containers keep the shop palette in the opening window', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'container-art.js'), 'utf8');
    const colors = [];
    const drawing = new Proxy({}, { get(target, key) {
        if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop: (_, color) => colors.push(color) });
        return () => {};
    }, set(target, key, value) {
        if ((key === 'fillStyle' || key === 'strokeStyle') && typeof value === 'string') colors.push(value);
        target[key] = value;
        return true;
    } });
    const canvas = { width: 240, height: 200, dataset: { containerArt: 'bronze' }, getContext: () => drawing };
    const ctx = vm.createContext({ gameSession: { signal: new AbortController().signal }, window: { matchMedia: () => ({ matches: true }) },
        document: { querySelectorAll: () => [canvas], getElementById: () => canvas, addEventListener() {}, hidden: false },
        performance: { now: () => 1000 }, requestAnimationFrame() {}, cancelAnimationFrame() {} });
    vm.runInContext(source, ctx);
    ctx.window.ContainerArt.showShop();
    const shopColors = colors.splice(0);
    assert.ok(shopColors.length > 0);
    ctx.window.ContainerArt.showFlow('bronze');
    assert.deepEqual(colors.slice(-shopColors.length), shopColors);
});

test('closed container armor covers the hidden tops of the base and lid trim', () => {
    const samples = [{ x: 147, y: 94 }, { x: 160, y: 148 }];
    let polygon;
    const drawing = new Proxy({
        beginPath() { polygon = []; },
        moveTo(x, y) { polygon.push([x, y]); },
        lineTo(x, y) { polygon.push([x, y]); },
        createLinearGradient() {
            return { stops: [], addColorStop(_, color) { this.stops.push(color); } };
        },
        fill() {
            for (const sample of samples) {
                if (polygon.every(([x, y], index) => {
                    const [nextX, nextY] = polygon[(index + 1) % polygon.length];
                    return (nextX - x) * (sample.y - y) - (nextY - y) * (sample.x - x) < 0;
                })) sample.paint = this.fillStyle;
            }
        }
    }, { get: (target, key) => target[key] ?? (() => {}) });
    const canvas = { width: 240, height: 200, dataset: { containerArt: 'mythic' }, getContext: () => drawing };
    const ctx = vm.createContext({
        window: {}, gameSession: { signal: new AbortController().signal },
        document: { getElementById: () => canvas, querySelectorAll: () => [canvas], addEventListener() {} }
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'container-art.js'), 'utf8'), ctx);
    ctx.window.ContainerArt.showShop();
    for (const { paint } of samples) {
        assert.ok(paint?.stops, 'the sampled armor is covered by a solid face');
        for (const color of paint.stops) {
            const red = parseInt(color.slice(1, 3), 16);
            const green = parseInt(color.slice(3, 5), 16);
            assert.ok(red > 2 * green, 'the red armor covers the gray metal underneath');
        }
    }
});

test('the parts crate opening frames complete gears inside the rim', () => {
    let polygon = [];
    let clip = null;
    const stack = [];
    const gears = [];
    const drawing = new Proxy({
        save() { stack.push(clip); },
        restore() { clip = stack.pop(); },
        beginPath() { polygon = []; },
        moveTo(x, y) { polygon.push([x, y]); },
        lineTo(x, y) { polygon.push([x, y]); },
        clip() { clip = polygon.slice(); },
        fill() {
            if (clip && polygon.length > 20) gears.push({ rim: clip, outline: polygon.slice() });
        },
        createLinearGradient() { return { addColorStop() {} }; },
        createRadialGradient() { return { addColorStop() {} }; }
    }, { get: (target, key) => target[key] ?? (() => {}) });
    const canvas = { width: 240, height: 200, getContext: () => drawing };
    const ctx = vm.createContext({
        window: { matchMedia: () => ({ matches: true }) }, gameSession: { signal: new AbortController().signal },
        document: { getElementById: () => canvas, addEventListener() {} },
        performance: { now: () => 1000 }
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'container-art.js'), 'utf8'), ctx);
    ctx.window.ContainerArt.showFlow('mechParts');
    ctx.window.ContainerArt.setFlowStage('open');
    assert.ok(gears.length >= 40, 'the pile includes both outlines for at least twenty gears');
    for (const { rim, outline } of gears) {
        for (const [sampleX, sampleY] of outline) {
            rim.forEach(([x, y], edge) => {
                const [nextX, nextY] = rim[(edge + 1) % rim.length];
                const width = nextX - x;
                const height = nextY - y;
                const clearance = (height * (sampleX - x) - width * (sampleY - y)) / Math.hypot(width, height);
                assert.ok(clearance >= .6, 'every tooth and its outline fit inside the rim');
            });
        }
    }
});

test('only container openings schedule animation and static thumbnails reuse their cached image', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'container-art.js'), 'utf8');
    const scales = [];
    const drawing = new Proxy({}, { get(target, key) {
        if (key in target) return target[key];
        if (key === 'scale') return value => scales.push(value);
        if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
        return () => {};
    }});
    const canvas = { width: 240, height: 200, dataset: { containerArt: 'bronze' }, getContext: () => drawing };
    const frames = new Map();
    const session = new AbortController();
    let nextId = 0, now = 1000, thumbnailCount = 0, visibilityChanged;
    const document = {
        querySelectorAll: () => [canvas], getElementById: () => canvas, hidden: false,
        createElement: () => ({ getContext: () => drawing, toDataURL: () => 'image-' + ++thumbnailCount }),
        addEventListener: (_, listener) => { visibilityChanged = listener; }
    };
    const ctx = vm.createContext({
        document, window: { matchMedia: query => ({ matches: query.includes('pointer: coarse') }) },
        gameSession: { signal: session.signal }, performance: { now: () => now },
        requestAnimationFrame: callback => { frames.set(++nextId, callback); return nextId; },
        cancelAnimationFrame: id => frames.delete(id)
    });
    vm.runInContext(source, ctx);
    const art = ctx.window.ContainerArt;
    art.showShop();
    assert.equal(art.thumbnail('normal'), art.thumbnail('bronze'));
    assert.equal(thumbnailCount, 1);
    assert.equal(art.thumbnail('icon'), '');
    art.showFlow('bronze');
    assert.equal(frames.size, 0);
    art.setFlowStage('open');
    assert.equal(frames.size, 1);
    document.hidden = true;
    visibilityChanged();
    assert.equal(frames.size, 0);
    document.hidden = false;
    visibilityChanged();
    assert.equal(frames.size, 1);
    now += art.openingDuration;
    const [[id, paintFrame]] = frames;
    frames.delete(id);
    paintFrame(now);
    assert.ok(scales.length >= 2);
    assert.ok(scales.every(scale => scale === scales[0]), 'opening keeps the mobile crate at its initial scale');
    assert.equal(frames.size, 0);
    art.setFlowStage('open');
    session.abort();
    assert.equal(frames.size, 0);
});

test('glitch false reveal never awards the false resource', () => {
    const nodes = Object.fromEntries(['rewardModal','rewardClaimBtn','rewardAmount','rewardDesc','rewardTitle'].map(id => [id, { style: {}, classList: { add() {}, remove() {} } }]));
    nodes.containerFlowModal = { dataset: { containerType: 'glitch' }, style: {} };
    let timer;
    const shown = [];
    const ctx = vm.createContext({ window: {}, gameView: {}, Math: { random: () => 0, floor: Math.floor },
        document: { getElementById: id => nodes[id] || null, querySelector: () => ({ classList: { add() {}, remove() {} } }) },
        setTimeout: fn => { timer = fn; return 1; },
        showReward: (type, amount) => { shown.push([type, amount]); ctx.gameView.rewardLocked = false; } });
    vm.runInContext(section('function markUpcomingContainerReward(', 'function handleContainerConfirm()'), ctx);
    const rewards = [{ type: 'coins', amount: 150 }, { type: 'gems', amount: 3 }];
    ctx.showContainerRewards(rewards);
    assert.deepEqual(shown, [['gems', 5]]);
    assert.equal(ctx.gameView.rewardLocked, true);
    assert.equal(nodes.containerFlowModal.dataset.glitchReward, 'fake');
    timer();
    assert.deepEqual(shown, [['gems', 5], ['coins', 150]]);
    assert.equal(rewards[0].amount, 150);
    assert.equal(ctx.gameView.rewardLocked, false);
    assert.equal(nodes.containerFlowModal.dataset.glitchReward, 'even');
    ctx.Math.random = () => .75;
    ctx.gameView.claimReward();
    assert.deepEqual(shown.at(-1), ['gems', 3]);
    assert.equal(nodes.containerFlowModal.dataset.glitchReward, 'odd');
});

test('glitch false rewards can depict multiple currencies, tanks and cosmetics without granting them', () => {
    for (const [choice, expected, value] of [[0,'gems',5],[.2,'gems',15],[.3,'coins',100],[.55,'tank',''],[.7,'profileIcon',''],[.9,'profileBackground','']]) {
        const nodes = Object.fromEntries(['rewardModal','rewardClaimBtn','rewardAmount','rewardDesc','rewardTitle','rewardIcon'].map(id => [id, { style: {}, classList: { add() {}, remove() {} } }]));
        nodes.containerFlowModal = { dataset: { containerType: 'glitch' }, style: {} };
        const shown = [];
        let timer;
        const ctx = vm.createContext({ window: {}, gameView: {}, Math: { random: () => choice, floor: Math.floor },
            document: { getElementById: id => nodes[id] || null, querySelector: () => ({ classList: { add() {}, remove() {} } }) },
            setTimeout: fn => { timer = fn; return 1; }, profileAvatarMarkup: () => '<span>icon</span>',
            showReward: (type, amount) => { shown.push([type, amount]); ctx.gameView.rewardLocked = false; } });
        vm.runInContext(section('const PROFILE_AVATAR_NAMES =', 'const AVATAR_PALETTES ='), ctx);
        vm.runInContext(section('function markUpcomingContainerReward(', 'function handleContainerConfirm()'), ctx);
        const actual = { type: 'coins', amount: 150 };
        ctx.showContainerRewards([actual]);
        assert.deepEqual(shown[0], [expected, value]);
        timer();
        assert.deepEqual(shown[1], ['coins', 150]);
        assert.deepEqual(actual, { type: 'coins', amount: 150 });
    }
});

test('mini and parts container reward boundaries', () => {
    const { ctx, random } = setup();
    vm.runInContext(section('// Open mini container', '// Open bronze and legendary containers'), ctx);
    vm.runInContext(section('// Open Mechanic Parts Container', '// Open omega and alpha random slots'), ctx);
    for (const [roll, amount] of [[0,10],[80,20],[95,40],[98,60]]) {
        random.push(roll / 100);
        assert.equal(ctx.openMiniContainer({ suppressRewardModal: true }).amount, amount);
    }
    for (const [roll, type, amount, maximum] of [[0,'coins',50,100],[25,'coins',100,150],[42.5,'parts',80,100],[70,'parts',100,200],[92.5,'parts',200,300],[99.5,'parts',600,1000]]) {
        random.push(roll / 100);
        const reward = ctx.openMechPartsContainer({ suppressRewardModal: true });
        assert.equal(reward.type, type);
        assert.equal(reward.amount, amount);
        assert.equal(!!reward.jackpot, roll === 99.5);
        ctx.getRandomInt = (min, max) => max;
        random.push(roll / 100);
        assert.equal(ctx.openMechPartsContainer({ suppressRewardModal: true }).amount, maximum);
        ctx.getRandomInt = min => min;
    }
});

test('cosmetics exclude owned items, redistribute categories and persist', () => {
    const { ctx, gameStorage } = setup();
    const rare = vm.runInContext('PROFILE_AVATAR_TIERS.rare', ctx);
    gameStorage.setItem('tankAvatarUnlocks', JSON.stringify(rare.slice(0, -1)));
    const icon = vm.runInContext("containerCosmeticReward('icon', CONTAINER_REWARDS.bronze)", ctx);
    assert.equal(icon.avatar, rare[rare.length - 1]);
    assert.ok(JSON.parse(gameStorage.getItem('tankAvatarUnlocks')).includes(icon.avatar));
    const next = vm.runInContext("containerCosmeticReward('icon', CONTAINER_REWARDS.bronze)", ctx);
    assert.equal(vm.runInContext('_getAvatarTier', ctx)(next.avatar), 'unique');
    const background = vm.runInContext("containerCosmeticReward('background', CONTAINER_REWARDS.bronze)", ctx);
    assert.equal(background.background, 'steel');
    assert.ok(JSON.parse(gameStorage.getItem('tankBackgroundUnlocks')).includes('steel'));
    assert.equal(ctx.profileBackgroundName('steel'), 'steel');
});

test('cosmetic rewards identify avatar rarity and background type', () => {
    const { ctx, random } = setup();
    for (const [roll, rarity] of [[0, 'rare'], [.65, 'epic'], [.99, 'animated']]) {
        random.push(roll);
        const reward = vm.runInContext("containerCosmeticReward('icon', CONTAINER_REWARDS.bronze)", ctx);
        assert.equal(reward.rarity, rarity);
        assert.equal(reward.desc, ctx.profileAvatarName(reward.avatar));
    }
    for (const [roll, label] of [[0, 'Обычный фон'], [.8, 'Редкий фон']]) {
        random.push(roll);
        const reward = vm.runInContext("containerCosmeticReward('background', CONTAINER_REWARDS.bronze)", ctx);
        assert.equal(reward.category, label);
        assert.equal(reward.desc, label);
    }
});

test('cosmetic reward screen applies the category color and icon backdrop', () => {
    const nodes = {
        rewardModal: {}, rewardClaimBtn: {}, rewardTitle: {},
        rewardAmount: { style: {} },
        rewardIcon: { classList: { add(name) { nodes.rewardIcon.added = name; } } }
    };
    const box = { classes: new Set(), classList: { add(name) { box.classes.add(name); } } };
    const ctx = vm.createContext({ gameView: {}, window: {}, document: { getElementById: id => nodes[id], querySelector: () => box },
        showReward(type, amount, desc) { ctx.gameView.rewardDesc = desc; },
        profileAvatarMarkup: () => '<span>icon</span>', PROFILE_BACKGROUNDS: { steel: 'Сталь' } });
    vm.runInContext(section('const PROFILE_AVATAR_NAMES =', 'const AVATAR_PALETTES ='), ctx);
    vm.runInContext(section('function markUpcomingContainerReward(', 'function handleContainerConfirm()'), ctx);
    for (const [rarity, avatar, name, caption] of [
        ['rare', '⚔️', 'Скрещённые мечи', 'Редкая иконка профиля'],
        ['epic', '👑', 'Золотая корона', 'Эпическая иконка профиля'],
        ['animated', 'animated:flame', 'Пламя', 'Анимированная иконка профиля']
    ]) {
        ctx.showContainerRewards([{ type: 'profileIcon', avatar, rarity, desc: name }]);
        assert.ok(box.classes.has('reward-cosmetic--' + rarity));
        assert.ok(box.classes.has('reward-icon-reveal'));
        assert.equal(nodes.rewardIcon.added, 'cosmetic-reward-icon');
        assert.equal(ctx.gameView.rewardTitle, name);
        assert.equal(ctx.gameView.rewardAmount, '');
        assert.equal(ctx.gameView.rewardDesc, caption);
    }
    for (const rarity of ['common', 'rare']) {
        ctx.showContainerRewards([{ type: 'profileBackground', background: 'steel', rarity }]);
        assert.ok(box.classes.has('reward-cosmetic--' + rarity));
        assert.ok(box.classes.has('reward-background-reveal'));
        assert.equal(ctx.gameView.rewardAmount, 'Сталь');
    }
});

test('drop animation shows only mystery slots and stops on cleanup', () => {
    const timers = new Map();
    let nextId = 0, finished = false;
    const createNode = () => ({ style: { setProperty() {} }, children: [], attrs: {}, classList: {
        values: [], add(...names) { this.values.push(...names); }, remove() {}
    }, setAttribute(name, value) { this.attrs[name] = value; }, appendChild(child) { this.children.push(child); } });
    const area = createNode();
    const ctx = vm.createContext({ window: {}, containerFlowType: 'omega', containerDropArea: area, document: {
        querySelector: () => null, createElement: createNode
    }, setTimeout: fn => { timers.set(++nextId, fn); return nextId; },
    clearTimeout: id => timers.delete(id), requestAnimationFrame: fn => fn(),
    profileAvatarMarkup: () => '<span>icon</span>' });
    vm.runInContext(section('let containerDropTimers = []', 'function showContainerFlow('), ctx);
    ctx.animateContainerDrops([
        { type: 'profileIcon', avatar: 'icon', rarity: 'epic', desc: 'Эпическая иконка' },
        { type: 'tank', tankType: 'time', rarity: 'chromatic', desc: 'Время' }
    ], () => { finished = true; });
    assert.equal(area.children[0].textContent, '?');
    assert.equal(area.children[0].innerHTML, undefined);
    assert.equal(area.children[0].title, undefined);
    assert.equal(area.children[0].attrs['data-label'], undefined);
    assert.ok(!area.children[0].classList.values.includes('container-drop-item--epic'));
    const tank = area.children[1];
    assert.ok(!tank.classList.values.includes('container-drop-item--chromatic'));
    assert.equal(tank.textContent, '?');
    assert.equal(tank.title, undefined);
    assert.equal(tank.attrs['data-label'], undefined);
    const [finish] = timers.values();
    ctx.clearContainerDropTimers();
    assert.equal(timers.size, 0);
    finish();
    assert.equal(finished, false);
    ctx.animateContainerDrops([{ type: 'coins', amount: 10 }], () => { finished = true; });
    const [complete] = timers.values();
    complete();
    assert.equal(finished, true);
    assert.equal(timers.size, 0);
});

test('Glitch corrects the false slot count before showing the rewards', () => {
    const timers = new Map();
    let nextId = 0;
    const area = {
        children: [],
        set innerHTML(_) { this.children = []; },
        appendChild(child) { this.children.push(child); },
        classList: { add() {}, remove() {} }
    };
    const motion = { matches: false };
    const view = {};
    const ctx = vm.createContext({
        window: { matchMedia: () => motion }, gameView: view, containerFlowType: 'glitch', containerDropArea: area,
        document: { createElement: () => ({ style: { setProperty() {} }, setAttribute() {} }) },
        setTimeout(fn, delay) { timers.set(++nextId, { fn, delay }); return nextId; },
        clearTimeout: id => timers.delete(id)
    });
    vm.runInContext(section('let containerDropTimers = []', 'function showContainerFlow('), ctx);
    const rewards = [{ type: 'coins', amount: 150 }, { type: 'gems', amount: 3 }];
    let finished = false;
    ctx.animateContainerDrops(rewards, () => { finished = true; });
    assert.equal(view.containerText, 'Наград: 4');
    assert.equal(area.children.length, 4);
    const [correct, finish] = timers.values();
    assert.ok(correct.delay < finish.delay);
    correct.fn();
    assert.equal(view.containerText, 'Наград: 2');
    assert.equal(area.children.length, 2);
    assert.equal(finished, false);
    finish.fn();
    assert.equal(finished, true);

    motion.matches = true;
    finished = false;
    ctx.animateContainerDrops(rewards, () => { finished = true; });
    assert.equal(area.children.length, 2);
    assert.equal(timers.size, 0);
    assert.equal(finished, true);
});

test('upcoming tank and parts jackpot burn until revealed', () => {
    function slot() {
        let classes = new Set(['container-drop-item--mystery']);
        const item = { style: {}, setAttribute() {} };
        Object.defineProperty(item, 'className', { set: value => { classes = new Set(value.split(' ')); } });
        item.classList = { add: value => classes.add(value), contains: value => classes.has(value) };
        return item;
    }
    const items = [slot(), slot(), slot(), slot()];
    const ctx = vm.createContext({ document: { getElementById: () => ({ children: items }) } });
    vm.runInContext(section('function markUpcomingContainerReward(', 'function showContainerRewards('), ctx);
    const rewards = [{ type: 'coins' }, { type: 'tank' }, { type: 'parts', amount: 600, jackpot: true }, { type: 'profileIcon' }];
    ctx.markUpcomingContainerReward(rewards, 0);
    assert.ok(items[1].classList.contains('container-drop-item--fire'));
    assert.ok(!items[2].classList.contains('container-drop-item--fire'));
    ctx.markUpcomingContainerReward(rewards, 1);
    assert.ok(items[2].classList.contains('container-drop-item--fire'));
    ctx.markUpcomingContainerReward(rewards, 2);
    assert.ok(items[3].classList.contains('container-drop-item--special'));
    assert.ok(!items[3].classList.contains('container-drop-item--fire'));
    ctx.revealContainerStripReward(rewards[2], 2);
    assert.ok(!items[2].classList.contains('container-drop-item--fire'));
});

test('jackpot waits before revealing and respects reduced motion', () => {
    for (const reduced of [false, true]) {
        const nodes = { rewardModal: {}, rewardClaimBtn: {}, rewardAmount: {}, rewardDesc: {} };
        let reveal;
        const ctx = vm.createContext({ gameView: {}, window: { matchMedia: () => ({ matches: reduced }) },
            document: { getElementById: id => nodes[id] },
            setTimeout: fn => { reveal = fn; return 1; },
            showReward() { ctx.gameView.rewardAmount = '600'; ctx.gameView.rewardDesc = 'parts'; } });
        vm.runInContext(section('function markUpcomingContainerReward(', 'function handleContainerConfirm()'), ctx);
        ctx.showContainerRewards([{ type: 'parts', amount: 600, jackpot: true }]);
        if (reduced) {
            assert.equal(ctx.gameView.rewardAmount, '600');
            assert.equal(reveal, undefined);
        } else {
            assert.equal(ctx.gameView.rewardAmount, '???');
            assert.equal(ctx.gameView.rewardLocked, true);
            reveal();
            assert.equal(ctx.gameView.rewardAmount, '600');
            assert.equal(ctx.gameView.rewardLocked, false);
        }
    }
});

test('tank reward remains hidden until the reveal completes', () => {
    const nodes = { rewardModal: {}, rewardClaimBtn: {}, rewardTitle: {}, rewardAmount: {}, rewardDesc: {} };
    const classes = new Set();
    const box = { classList: { add: value => classes.add(value), remove: value => classes.delete(value) } };
    let reveal, revealDuration;
    const ctx = vm.createContext({ gameView: {}, window: {}, document: { getElementById: id => nodes[id], querySelector: () => box },
        setTimeout: (fn, duration) => { reveal = fn; revealDuration = duration; return 1; },
        showReward() { ctx.gameView.rewardTitle = 'Танк'; ctx.gameView.rewardAmount = 'Время'; ctx.gameView.rewardDesc = 'Открыт'; } });
    vm.runInContext(section('function markUpcomingContainerReward(', 'function handleContainerConfirm()'), ctx);
    ctx.showContainerRewards([{ type: 'tank', tankType: 'time' }]);
    assert.equal(ctx.gameView.rewardAmount, '???');
    assert.equal(ctx.gameView.rewardLocked, true);
    assert.ok(classes.has('reward-tank-reveal'));
    assert.equal(revealDuration, 950);
    reveal();
    assert.equal(ctx.gameView.rewardAmount, 'Время');
    assert.equal(ctx.gameView.rewardLocked, false);
    assert.ok(!classes.has('reward-tank-reveal'));
});

test('container reward card stays inline and strip reveals only the viewed rewards', () => {
    function node() {
        const item = { style: { setProperty() {}, removeProperty() {} }, dataset: {}, children: [], attrs: {},
            appendChild(child) {
                if (child.parentElement) child.parentElement.children = child.parentElement.children.filter(value => value !== child);
                this.children.push(child); child.parentElement = this;
            },
            setAttribute(name, value) { this.attrs[name] = value; }
        };
        let classes = new Set();
        Object.defineProperty(item, 'className', { get: () => [...classes].join(' '), set: value => { classes = new Set(value.split(' ')); } });
        item.classList = { add: value => classes.add(value), remove: value => classes.delete(value), contains: value => classes.has(value),
            toggle: (value, enabled) => enabled ? classes.add(value) : classes.delete(value) };
        return item;
    }
    const ids = Object.fromEntries(['rewardModal','rewardTitle','rewardIconContainer','rewardIcon','rewardAmount','rewardDesc','rewardClaimBtn','containerRewardStage','containerDropArea','containerFlowModal'].map(id => [id,node()]));
    const box = node();
    ids.rewardModal.appendChild(box);
    ids.containerRewardStage.querySelector = () => box.parentElement === ids.containerRewardStage ? box : null;
    ids.containerFlowModal.style.display = 'flex';
    for (let i = 0; i < 3; i++) { const slot = node(); slot.className = 'container-drop-item--mystery'; slot.textContent = '?'; ids.containerDropArea.appendChild(slot); }
    let queued = 0;
    const ctx = vm.createContext({ window: {}, gameView: {}, containerFlowType: 'bronze', containerFlowModal: ids.containerFlowModal,
        containerDropArea: ids.containerDropArea, document: { getElementById: id => ids[id] || null, querySelector: selector => selector === '.reward-box' ? box : null, createElement: node },
        setTimeout: () => 1, clearTimeout() {}, processNextContainer() { queued++; },
        profileAvatarMarkup: () => '<span>icon</span>', PROFILE_BACKGROUNDS: { steel: 'Сталь' } });
    vm.runInContext(section('let containerDropTimers = []', 'function showContainerFlow('), ctx);
    vm.runInContext(section('function showReward(', 'function unlockRandomTank('), ctx);
    vm.runInContext(section('function markUpcomingContainerReward(', 'function handleContainerConfirm()'), ctx);
    vm.runInContext(section('const PROFILE_AVATAR_NAMES =', 'const AVATAR_PALETTES ='), ctx);
    ctx.processNextContainer = () => { queued++; };
    const rewards = [{ type: 'coins', amount: 20 }, { type: 'profileIcon', avatar: '⚔️', rarity: 'rare' }, { type: 'profileBackground', background: 'steel', rarity: 'common' }];
    ctx.showContainerRewards(rewards);
    assert.equal(ctx.gameView.inlineReward, true);
    assert.equal(ctx.gameView.reward, false);
    assert.ok(ids.containerDropArea.children[0].classList.contains('container-drop-item--revealed'));
    assert.ok(ids.containerDropArea.children[1].classList.contains('container-drop-item--special'));
    assert.ok(!ids.containerDropArea.children[2].classList.contains('container-drop-item--revealed'));
    ctx.gameView.claimReward();
    assert.equal(ctx.gameView.rewardTitle, 'Скрещённые мечи');
    assert.equal(ctx.gameView.rewardDesc, 'Редкая иконка профиля');
    assert.ok(ids.containerDropArea.children[1].classList.contains('container-drop-item--revealed'));
    assert.ok(ids.containerDropArea.children[2].classList.contains('container-drop-item--special'));
    ctx.gameView.claimReward();
    assert.ok(ids.containerDropArea.children.every(slot => slot.classList.contains('container-drop-item--revealed')));
    assert.equal(ctx.gameView.container, true);
    ctx.gameView.claimReward();
    assert.equal(ctx.gameView.container, false);
    assert.equal(ctx.gameView.inlineReward, false);
    assert.equal(queued, 1);
});

test('tank strip previews use vehicle rarity backgrounds and fit inside circular slots', () => {
    const item = { style: {}, classList: { add() {} }, setAttribute() {}, appendChild(child) { this.preview = child; } };
    const draws = [];
    const ctx = vm.createContext({ window: {
        tankBgGradients: { ice: ['#9b59b6', '#8e44ad'], toxic: ['#40f6d1', '#11a89c'] },
        tankBaseColors: { ice: '#54d1e8' }
    }, document: {
        getElementById: () => ({ children: [item] }),
        createElement: () => ({ style: {}, getContext: () => ({}) })
    }, drawTankOn: (...args) => draws.push(args) });
    vm.runInContext(section('function revealContainerStripReward(', 'function showContainerRewards('), ctx);
    for (const [tankType, rarity, color] of [['ice', 'epic', '#9b59b6'], ['toxic', 'legendary', '#40f6d1'], ['time', 'chromatic', '#ff0044']]) {
        ctx.revealContainerStripReward({ type: 'tank', tankType, rarity }, 0);
        assert.ok(item.style.background.includes(color));
        assert.equal(item.preview.className, 'container-strip-tank');
        const draw = draws.at(-1);
        assert.equal(draw[1], item.preview.width / 2);
        assert.equal(draw[2], item.preview.height / 2);
        assert.ok(draw[3] <= item.preview.width * .35);
        assert.equal(draw[8], tankType);
    }
    const html = fs.readFileSync(path.join(__dirname, '..', 'src/ui/Rewards.vue'), 'utf8');
    assert.match(html, /<Teleport to="#containerRewardStage" :disabled="!view.inlineReward">/);
    assert.ok(html.indexOf('id="containerRewardStage"') < html.indexOf('id="containerDropArea"'));
    const css = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');
    assert.match(css, /\.container-strip-tank\s*\{[^}]*background:\s*transparent/);
    assert.match(css, /\.container-strip-tank\s*\{[^}]*border-radius:\s*50%/);
});

test('ordinary gems can drop repeatedly and exhausted cosmetics reroll without tanks', () => {
    const { ctx, random, gameStorage } = setup();
    random.push(.81, .81);
    const opening = {};
    assert.equal(ctx.rollContainerSlot('bronze', opening).type, 'gems');
    assert.equal(ctx.rollContainerSlot('bronze', opening).type, 'gems');
    const avatars = vm.runInContext('[...PROFILE_AVATAR_TIERS.rare,...PROFILE_AVATAR_TIERS.unique,...PROFILE_AVATAR_TIERS.animated]', ctx);
    gameStorage.setItem('tankAvatarUnlocks', JSON.stringify(avatars));
    random.push(.80, 0);
    assert.equal(ctx.rollContainerSlot('legendary', {}).type, 'coins');
    gameStorage.setItem('tankBackgroundUnlocks', JSON.stringify(vm.runInContext('[...CONTAINER_ORDINARY_BACKGROUNDS,...CONTAINER_RARE_BACKGROUNDS]', ctx)));
    random.push(.9, 0);
    assert.equal(ctx.rollContainerSlot('legendary', {}).type, 'coins');
});

test('duplicate tanks reroll without tanks and new random tanks reduce later chance', () => {
    const { ctx, random } = setup();
    vm.runInContext("unlockedTanks.push('machinegun')", ctx);
    random.push(.72, 0, 0);
    const opening = {};
    assert.equal(ctx.rollContainerSlot('omega', opening).type, 'coins');
    assert.equal(opening.randomTanks, undefined);
    vm.runInContext('unlockedTanks = []', ctx);
    random.push(.72, 0);
    assert.equal(ctx.rollContainerSlot('omega', opening).type, 'tank');
    assert.equal(opening.randomTanks, 1);
    random.push(.71);
    assert.notEqual(ctx.rollContainerSlot('omega', opening).type, 'tank');
    vm.runInContext('unlockedTanks = []', ctx);
    random.push(.72, 0);
    assert.equal(ctx.rollContainerSlot('omega', {}).type, 'tank');
});

test('alpha guaranteed slot picks only new tanks and compensates a complete collection', () => {
    const { ctx, random } = setup();
    vm.runInContext("unlockedTanks.push('fire')", ctx);
    random.push(0);
    const newTank = ctx.openAlphaGuaranteedSlot();
    assert.equal(newTank.type, 'tank');
    assert.equal(newTank.rarity, 'super_rare');
    assert.notEqual(newTank.tankType, 'fire');
    vm.runInContext("unlockedTanks = allTanksList.filter(t => tankRarityMap[t] === 'super_rare')", ctx);
    random.push(0);
    assert.equal(ctx.openAlphaGuaranteedSlot().rarity, 'epic');
    vm.runInContext("unlockedTanks = allTanksList.filter(t => tankRarityMap[t] !== 'rare')", ctx);
    random.push(0);
    const rare = ctx.openAlphaGuaranteedSlot();
    assert.equal(rare.type, 'tank');
    assert.equal(rare.rarity, 'rare');
    vm.runInContext('unlockedTanks = [...allTanksList]', ctx);
    for (const [roll, type, amount] of [[0, 'coins', 300], [.5, 'coins', 350], [.75, 'gems', 10], [.95, 'gems', 20]]) {
        random.push(roll);
        const reward = ctx.openAlphaGuaranteedSlot();
        assert.equal(reward.type, type);
        assert.equal(reward.amount, amount);
    }
    vm.runInContext('unlockedTanks = []', ctx);
    random.push(0);
    assert.equal(ctx.openAlphaGuaranteedSlot().type, 'tank');
    const opening = {};
    random.push(.96, 0);
    assert.equal(ctx.rollContainerSlot('alpha', opening).type, 'tank');
    assert.equal(opening.randomTanks, 1);
});
