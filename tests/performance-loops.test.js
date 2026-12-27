const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8');
const main = read('main.js'), mechs = read('mechs.js'), tanks = read('tanks.js');
function section(source, start, end) {
    const from = source.indexOf(start), to = source.indexOf(end, from + start.length);
    assert.ok(from >= 0 && to > from, `Missing section: ${start}`);
    return source.slice(from, to);
}

test('mech previews draw one frame and the shared stop cancels existing preview callbacks', () => {
    const requested = [], cancelled = [], drawn = [];
    const gradient = { addColorStop() {} };
    const canvas = { width: 100, height: 100, getContext: () => ({
        clearRect() {}, fillRect() {}, save() {}, restore() {}, createLinearGradient: () => gradient
    }) };
    const ctx = vm.createContext({
        window: { mechDiyAnimId: 1, mechShieldAnimId: 2, mechRocketAnimId: 3, characterPreviewsAnimId: 4 },
        requestAnimationFrame: fn => { requested.push(fn); return 5; },
        cancelAnimationFrame: id => { cancelled.push(id); },
        drawMechOn: () => drawn.push('diy'), drawMechShieldOn: () => drawn.push('shield'),
        drawMechRocketOn: () => drawn.push('rocket')
    });
    vm.runInContext(section(mechs, 'function drawMechDiyPreview(', '// ── Mech metadata'), ctx);
    vm.runInContext(section(mechs, 'function drawMechShieldPreview(', '// ── Shield active overlay'), ctx);
    vm.runInContext(section(mechs, 'function drawMechRocketPreview(', 'function showMechRocketModal('), ctx);
    ctx.drawMechDiyPreview(canvas, true);
    ctx.drawMechShieldPreview(canvas, true);
    ctx.drawMechRocketPreview(canvas, true);
    assert.deepEqual(drawn, ['diy', 'shield', 'rocket']);
    assert.equal(requested.length, 0);
    vm.runInContext(section(tanks, 'function stopCharacterPreviewAnimations()', 'function drawFrozenOverlay('), ctx);
    ctx.stopCharacterPreviewAnimations();
    assert.deepEqual(cancelled, [4, 1, 2, 3]);
});

test('mech detail stops drawing behind the mastery road and resumes afterward', () => {
    let roadOpen = false, draws = 0, nextFrame;
    const gradient = { addColorStop() {} };
    const canvas = { width: 100, height: 100 };
    const paint = { clearRect() {}, fillRect() {}, createLinearGradient: () => gradient };
    const ctx = vm.createContext({
        window: {}, document: { getElementById: id => id === 'rankModal' && roadOpen ? {} : null },
        requestAnimationFrame: fn => { nextFrame = fn; return 1; }, cancelAnimationFrame() {},
        drawTankOn: () => { draws++; }
    });
    vm.runInContext(section(mechs, 'function showMechDiyModal(', '// Make globally accessible'), ctx);
    ctx.showMechDiyModal(paint, canvas, { style: {} });
    assert.equal(draws, 1);
    roadOpen = true;
    for (let i = 0; i < 60; i++) nextFrame();
    assert.equal(draws, 1);
    roadOpen = false;
    nextFrame();
    assert.equal(draws, 2);
});

test('character previews pause behind tank details and resume after closing them', () => {
    let draws = 0, nextFrame;
    const detail = { style: { display: 'none' } };
    const canvas = { width: 100, height: 100 };
    const gradient = { addColorStop() {} };
    const paint = { canvas, clearRect() {}, fillRect() {}, save() {}, restore() {}, createLinearGradient: () => gradient };
    const grid = { style: { display: 'grid' } };
    const modal = { style: { display: 'flex' }, querySelectorAll: () => [canvas] };
    const elements = { characterModal: modal, tankDetailModal: detail, charGridTanks: grid };
    const ctx = vm.createContext({
        window: {}, document: { getElementById: id => elements[id] || null },
        getComputedStyle: element => element.style,
        requestAnimationFrame: fn => { nextFrame = fn; return 1; }, cancelAnimationFrame() {},
        tankBgGradients: { air: ['green', 'blue'] }, unlockedTanks: ['air'],
        drawTankOn: () => { draws++; }, getPreviewTankTurretAngle: () => 0,
        getPreviewTankHeatState: () => null
    });
    for (const name of new Set(tanks.match(/\b\w+Tank(?:Ctx|Preview)\b/g))) ctx[name] = null;
    ctx.airTankCtx = paint;
    ctx.airTankPreview = canvas;
    vm.runInContext(section(tanks, 'function stopCharacterPreviewAnimations()', 'function drawFrozenOverlay('), ctx);
    vm.runInContext(section(tanks, 'function drawCharacterPreviews()', 'let poisonMistSprite'), ctx);
    ctx.drawCharacterPreviews();
    nextFrame(40);
    assert.equal(draws, 2);
    detail.style.display = 'flex';
    for (let i = 2; i <= 10; i++) nextFrame(i * 40);
    assert.equal(draws, 2);
    detail.style.display = 'none';
    nextFrame(440);
    assert.equal(draws, 3);
});

test('one loop renders and catches up after a slow frame, without simulating paused time', () => {
    let updates = 0, renders = 0, hudUpdates = 0, paused = false, now = 0;
    const frames = [], listeners = {};
    const ctx = vm.createContext({
        gameSession: { signal: new AbortController().signal, schedule: fn => frames.push(fn) }, window: { addEventListener() {}, isPaused: () => paused, deviceModeMobile: true, renderActiveGameFrame: () => { renders++; } },
        gameState: 'playing', gameView: { screen: '/settings' }, performance: { now: () => now },
        keys: {}, pendingInputPulses: new Set(), heldBattleInputs: new Map(),
        requestAnimationFrame: fn => { frames.push(fn); },
        document: { addEventListener: (event, fn) => { listeners[event] = fn; } },
        update: () => { if (!paused && ctx.gameState === 'playing') updates++; },
        updateMobileHud: () => { hudUpdates++; }, _measureGamePhase: (name, fn) => fn()
    });
    vm.runInContext(section(main, 'window.frameCount = 0;', "document.addEventListener('megare-ready'"), ctx);
    ctx.gameLoop(200);
    assert.ok(updates >= 11 && updates <= 12);
    assert.equal(renders, 1);
    assert.equal(frames.length, 1);
    ctx.gameLoop(220);
    assert.ok(updates >= 13);
    paused = true;
    const before = updates;
    ctx.gameLoop(1000);
    assert.equal(updates, before);
    paused = false;
    ctx.gameLoop(1017);
    assert.ok(updates <= before + 1);
    ctx.gameState = 'menu';
    const previousHud = hudUpdates;
    ctx.gameLoop(1034);
    assert.equal(hudUpdates, previousHud + 1);
    ctx.gameLoop(1051);
    assert.equal(hudUpdates, previousHud + 1);
    now = 5000;
    listeners.visibilitychange();
});

test('hidden menu battle rendering does not schedule another world loop', () => {
    let frames = 0, previews = 0;
    const objects = [];
    const ctx = vm.createContext({
        gameState: 'menu', mainMenu: { style: { display: 'flex' } }, canvas: { width: 800, height: 600 }, objects,
        menuBattleVisible: () => false, menuSpectator: {},
        drawPreview: () => { previews++; }, updateCoinDisplay: () => {}, requestAnimationFrame: () => { frames++; }
    });
    vm.runInContext(section(tanks, 'function renderGameFrame()', 'window.renderActiveGameFrame = renderGameFrame;'), ctx);
    ctx.renderGameFrame();
    assert.equal(previews, 1);
    assert.equal(frames, 0);
});

test('unchanged standard tank preview is drawn once, while animated previews keep updating', () => {
    let now = 0, draws = 0;
    const ctx = vm.createContext({
        gameState: 'menu', tankType: 'normal', tank: { color: 'green', turretAngle: 0 },
        previewCanvas: { width: 200, height: 200 }, previewCtx: { clearRect() {} },
        performance: { now: () => now }, drawTankOn: () => { draws++; }
    });
    vm.runInContext(section(tanks, 'let lastPreviewDrawAt =', 'function stopCharacterPreviewAnimations()'), ctx);
    for (let i = 0; i < 60; i++) { now = i * 1000 / 60; ctx.drawPreview(); }
    assert.equal(draws, 1);
    ctx.previewCanvas.width = 220;
    ctx.drawPreview();
    assert.equal(draws, 2);
    ctx.tankType = 'time';
    ctx.drawPreview();
    now += 40;
    ctx.drawPreview();
    assert.equal(draws, 4);
});

test('drawing starts and renders again when window is the global object', () => {
    let previews = 0, scheduled = 0;
    const objects = [];
    const ctx = vm.createContext({
        gameState: 'menu', mainMenu: { style: { display: 'flex' } }, canvas: { width: 800, height: 600 }, objects,
        menuBattleVisible: () => true, menuSpectator: null,
        drawPreview: () => { previews++; }, updateCoinDisplay: () => {}, requestAnimationFrame: () => { scheduled++; }
    });
    ctx.window = ctx;
    vm.runInContext(section(tanks, 'function renderGameFrame()', 'const UPGRADE_COSTS'), ctx);
    ctx.renderActiveGameFrame();
    assert.equal(previews, 1);
    ctx.renderActiveGameFrame();
    assert.equal(previews, 2);
    assert.equal(scheduled, 0);
});

test('blocked music waits for interaction before retrying', async () => {
    const listeners = {}, tracks = {};
    let allowed = false, attempts = 0;
    for (const name of ['menuMusic', 'fightMusic', 'duelMusic', 'teamMusic', 'tankMusic', 'exfightMusic', 'bossMusic', 'angryBossMusic']) {
        tracks[name] = {
            paused: true, volume: 1,
            pause() { this.paused = true; },
            play() {
                attempts++;
                if (!allowed) return Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }));
                this.paused = false;
                return Promise.resolve();
            }
        };
    }
    const ctx = vm.createContext({
        ...tracks, window: { musicVolume: 0.5 }, gameSession: { signal: new AbortController().signal }, gameState: 'menu', currentMode: 'single', enemies: [],
        performance: { now: () => 100 }, document: { addEventListener: (event, fn) => { listeners[event] = fn; } }
    });
    vm.runInContext(section(main, "let _lastMusicKey = '';", '// Opt-in measurements'), ctx);
    ctx.updateMusic();
    for (let i = 0; i < 100; i++) ctx.updateMusic();
    assert.equal(attempts, 1);
    await new Promise(resolve => setImmediate(resolve));
    for (let i = 0; i < 100; i++) ctx.updateMusic();
    assert.equal(attempts, 1);
    allowed = true;
    listeners.pointerdown({ repeat: false });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(attempts, 2);
    assert.equal(tracks.menuMusic.paused, false);
    ctx.gameState = 'playing';
    ctx.updateMusic();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(tracks.menuMusic.paused, true);
    assert.equal(tracks.tankMusic.paused, false);
    ctx.window.musicMuted = true;
    ctx.updateMusic();
    assert.equal(tracks.tankMusic.paused, true);
    assert.equal(ctx.window.musicVolume, 0.5);
    ctx.window.musicVolume = 0.25;
    ctx.updateMusic();
    assert.equal(tracks.tankMusic.paused, true);
    ctx.window.musicMuted = false;
    ctx.updateMusic();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(tracks.tankMusic.paused, false);
    assert.equal(tracks.tankMusic.volume, 0.25);
});

test('performance profiler is opt-in and reports phase counts and durations', () => {
    let now = 0;
    const ctx = vm.createContext({ window: {}, performance: { now: () => now } });
    vm.runInContext(section(main, 'let _gamePerformanceStats = null;', '// ========================'), ctx);
    assert.equal(ctx.window.stopGamePerformanceProfile(), null);
    ctx.window.startGamePerformanceProfile();
    ctx._measureGamePhase('physics', () => { now += 3; });
    ctx._measureGamePhase('physics', () => { now += 5; });
    const result = ctx.window.stopGamePerformanceProfile();
    assert.equal(result.physics.count, 2);
    assert.equal(result.physics.averageMs, 4);
    assert.equal(result.physics.maxMs, 5);
    assert.equal(ctx.window.stopGamePerformanceProfile(), null);
});
