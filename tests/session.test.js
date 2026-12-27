const test = require('node:test');
const assert = require('node:assert/strict');
const Store = require('./save-store.cjs');
const { createSession } = require('../src/session.js');

test('dialog keys consume Alt+V, close once and detach on remount', () => {
    const { bindDialogKeys } = require('../src/ui/dialogs.js');
    const target = new EventTarget();
    let closes = 0, versions = 0;
    const bind = () => bindDialogKeys(target, () => ({}), () => closes++, () => versions++);
    const key = props => target.dispatchEvent(Object.assign(new Event('keydown'), props));
    const dispose = bind();
    key({ code: 'KeyV', altKey: true });
    assert.equal(versions, 0);
    assert.equal(closes, 0);
    dispose();
    key({ key: 'Escape' });
    assert.equal(closes, 0);
    const stop = bind();
    key({ key: 'Escape' });
    assert.equal(closes, 1);
    stop();
});

test('Tab reaches a binding button during capture and moves focus otherwise', () => {
    const { bindDialogKeys } = require('../src/ui/dialogs.js');
    const target = new EventTarget();
    const button = { getClientRects: () => [1], focus() { target.activeElement = button; } };
    const next = { getClientRects: () => [1], focus() { target.activeElement = next; } };
    target.activeElement = button;
    let capturing = true;
    const stop = bindDialogKeys(target, () => ({ querySelectorAll: () => [button, next] }),
        () => {}, () => {}, () => capturing);
    const tab = () => Object.assign(new Event('keydown', { cancelable: true }), { key: 'Tab' });
    assert.equal(target.dispatchEvent(tab()), true);
    assert.equal(target.activeElement, button);
    capturing = false;
    assert.equal(target.dispatchEvent(tab()), false);
    assert.equal(target.activeElement, next);
    stop();
});

test('Back consumes dialogs, editor and pause, and waits for result presentation', () => {
    const main = require('node:fs').readFileSync('src/main.js', 'utf8');
    const window = { gameSession: {}, GameLoading: {}, gameState: 'menu' };
    window.window = window;
    require('node:vm').runInNewContext(main.match(/window\.sessionBack = [\s\S]*?\n};/)[0], window);
    assert.equal(window.sessionBack(), 'root');
    assert.equal(window.sessionBack(() => true), 'handled');
    window.editorBack = () => true;
    assert.equal(window.sessionBack(), 'handled');
    window.editorBack = () => false;
    window.gameState = 'playing';
    window.openPauseMenu = () => { window.paused = true; };
    window.GameLoading.preparing = true;
    assert.equal(window.sessionBack(), 'deferred');
    window.GameLoading.preparing = false;
    assert.equal(window.sessionBack(), 'handled');
    assert.equal(window.sessionBack(), 'handled');
    assert.equal(window.paused, true);
    window.gameState = 'lose';
    window.battleResult = { ready: false };
    assert.equal(window.sessionBack(), 'deferred');
    window.battleResult.ready = true;
    window.lastResultState = null;
    assert.equal(window.sessionBack(), 'deferred');
    window.lastResultState = 'lose';
    window.goToMenuNoReload = () => { window.gameState = 'menu'; };
    assert.equal(window.sessionBack(), 'handled');
    assert.equal(window.sessionBack(), 'root');
});

function setup() {
    const store = new Store();
    const writer = store.open();
    const session = createSession(writer, error => { store.error = error; }, {});
    return { store, writer, session };
}

test('ordinary write failure before the first battle frame keeps recovery visible', () => {
    const store = new Store();
    let flush;
    const writer = store.open({ schedule: fn => { flush = fn; } });
    const session = createSession(writer, assert.fail, {});
    const frames = [];
    const screen = {};
    const window = {};
    require('node:vm').runInNewContext(require('node:fs').readFileSync('src/game-loading.js', 'utf8'), {
        window, document: { currentScript: { services: { gameSession: session, loading: screen } } },
        requestAnimationFrame: fn => frames.push(fn)
    });
    const loader = window.GameLoading;
    loader.frameRendered();
    loader.run(() => writer.setItem('tankSelected', 'imitator'));
    frames.shift()();
    frames.shift()();
    store.limit = store.size;
    flush();
    assert.equal(writer.failed, true);
    assert.equal(session.blocked, true);
    loader.frameRendered();
    assert.equal(screen.hidden, false);
    assert.equal(store.retry(), false);
    store.limit = Infinity;
    assert.equal(store.retry(), true);
    assert.equal(session.blocked, false);
    loader.frameRendered();
    assert.equal(screen.hidden, true);
    assert.equal(store.getItem('tankSelected'), 'imitator');
});

test('a displaced writer offers recovery without a stale retry', () => {
    const { store, writer, session } = setup();
    writer.setItem('tankSelected', 'imitator');
    store.open();
    assert.equal(writer.flush(), false);
    assert.equal(session.blocked, true);
    assert.ok(store.error);
    assert.equal(store.retry, undefined);
    assert.notEqual(store.getItem('tankSelected'), 'imitator');
});

test('one scheduled frame, stop twice and discard a late callback', () => {
    let callback, cancellations = 0, renders = 0;
    const session = createSession({}, assert.fail, {
        requestAnimationFrame(fn) { callback = fn; return 0; },
        cancelAnimationFrame(id) { assert.equal(id, 0); cancellations++; }
    });
    session.schedule(() => renders++);
    session.schedule(assert.fail);
    callback();
    session.schedule(assert.fail);
    session.stop();
    session.stop();
    callback();
    assert.equal(renders, 1);
    assert.equal(cancellations, 1);
});

test('same map bytes stay pending until the original writer really flushes', () => {
    const { store, writer, session } = setup();
    const bytes = JSON.stringify({ Arena: { name: 'Arena', objects: [], savedAt: 1 } });
    store.limit = store.size;
    let accepted = 0;
    assert.equal(session.commit(() => writer.stageMaps(bytes), () => accepted++), false);
    const retry = session.retry;
    assert.equal(writer.getItem('me_maps'), bytes);
    assert.equal(store.getItem('me_maps'), null);
    assert.equal(session.commit(assert.fail, assert.fail), false);
    assert.equal(retry(), false);
    store.limit = Infinity;
    assert.equal(retry(), true);
    assert.equal(retry(), false);
    assert.equal(accepted, 1);
    assert.equal(store.open().getItem('me_maps'), bytes);
});

test('read failure retries preflight, write failure retries absolute values', () => {
    const { store, writer, session } = setup();
    const get = store.getItem.bind(store);
    let mutations = 0, accepted = 0;
    store.getItem = key => {
        if (key === 'tankTrophiesData') throw new Error('read');
        return get(key);
    };
    session.commit(() => writer.stageProfile(() => {
        mutations++;
        writer.setItem('tankTrophies', 7);
        writer.setItem('tankTokens', 10);
    }), () => accepted++);
    assert.equal(mutations, 0);
    store.getItem = get;
    const retry = session.retry;
    store.limit = store.size;
    assert.equal(retry(), false);
    assert.equal(accepted, 0);
    store.limit = Infinity;
    assert.equal(retry(), true);
    assert.equal(mutations, 1);
    assert.equal(accepted, 1);
    assert.equal(store.open().getItem('tankTrophies'), '7');
    assert.equal(JSON.parse(store.getItem('megare_profiles'))[0].data.tankTokens, '10');
});

test('battle settlement repeats only the failed write and keeps the original profile', () => {
    const { writer, session, store } = setup();
    const main = require('node:fs').readFileSync('src/main.js', 'utf8');
    let wins = 0;
    const ctx = {
        gameStorage: writer, gameSession: session, resultDeltas: require('../src/results.js').resultDeltas,
        gameState: 'win', currentMode: 'single', battleVehicle: 'normal', battleSessionId: 9,
        trophies: 0, tokens: 0, BATTLE_TROPHY_REWARDS: { single: { win: 7 } },
        VICTORY_TOKEN_REWARDS: { single: 10 }, getMinimumTrophyLevel: () => 0,
        determineOutcomeType: () => 'normal', window: { onBattleWin() { wins++; } },
        saveProgress() {
            writer.setItem('tankTrophies', ctx.trophies);
            writer.setItem('tankTokens', ctx.tokens);
        }
    };
    require('node:vm').runInNewContext(main.match(/function settleBattle\(won\)[\s\S]*?\n}/)[0], ctx);
    store.limit = store.size;
    ctx.settleBattle(true);
    const retry = session.retry;
    assert.equal(ctx.window.battleResult.ready, false);
    assert.equal(session.blocked, true);
    assert.equal(retry(), false);
    ctx.settleBattle(false);
    store.limit = Infinity;
    assert.equal(retry(), true);
    assert.equal(retry(), false);
    assert.equal(wins, 1);
    assert.equal(ctx.window.battleResult.ready, true);
    assert.equal(ctx.window.battleResult.won, true);
    const profile = JSON.parse(store.getItem('megare_profiles'))[writer.slot].data;
    assert.equal(profile.tankTokens, '10');
    assert.equal(profile.tankTrophies, '7');
    assert.deepEqual(JSON.parse(profile.tankTrophiesData), { normal: 7 });
});

test('a stale map retry cannot follow the user into another session', () => {
    const { store, writer, session } = setup();
    store.limit = store.size;
    session.commit(() => writer.stageMaps('{"A":{}}'), assert.fail);
    store.limit = Infinity;
    const next = store.open();
    assert.equal(session.retry(), false);
    assert.equal(next.getItem('me_maps'), null);
    session.stop();
    assert.equal(session.retry, null);
});

test('unchanged HUD fields retain snapshot identity until a real change', () => {
    const { session } = setup();
    session.publishHud({ hp: 30, charge: 1 });
    const original = session.hud;
    session.publishHud({ hp: 30, charge: 1 });
    assert.equal(session.hud, original);
    assert.ok(Object.isFrozen(original));
    session.publishHud({ hp: 29, charge: 1 });
    assert.notEqual(session.hud, original);
    session.stop();
    assert.equal(session.signal.aborted, true);
});

test('busy launch refuses duplicates, abort cancels preparation and failure allows return', () => {
    const vm = require('node:vm');
    const source = require('node:fs').readFileSync('src/game-loading.js', 'utf8');
    const { session } = setup();
    const frames = new Map();
    let id = 0;
    const loading = {};
    const ctx = { window: {}, console: { error() {} },
        document: { currentScript: { services: { gameSession: session, loading } } },
        requestAnimationFrame(fn) { frames.set(++id, fn); return id; },
        cancelAnimationFrame(key) { frames.delete(key); } };
    vm.runInNewContext(source, ctx);
    const loader = ctx.window.GameLoading;
    loader.frameRendered();
    assert.equal(loader.run(() => { throw new Error('draw'); }), true);
    assert.equal(loader.run(assert.fail), false);
    frames.get(1)();
    assert.equal(loader.run(assert.fail), false);
    frames.get(2)();
    assert.equal(loader.preparing, true);
    loading.retry();
    assert.equal(loading.hidden, true);
    assert.equal(loader.run(assert.fail), true);
    frames.get(3)();
    session.stop();
    assert.equal(frames.has(4), false);
});
