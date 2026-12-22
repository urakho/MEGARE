const test = require('node:test');
const assert = require('node:assert/strict');
const Store = require('./save-store.cjs');
const { createSession } = require('../src/session.js');

function setup() {
    const store = new Store();
    const writer = store.open();
    const session = createSession(writer, error => { store.error = error; }, {});
    return { store, writer, session };
}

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
    const elements = { gameLoading: { classList: { add() {}, remove() {} } },
        gameLoadingStatus: {}, gameLoadingRetry: { focus() {} } };
    const ctx = { window: { gameSession: session }, console: { error() {} },
        document: { getElementById: key => elements[key] },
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
    elements.gameLoadingRetry.onclick();
    assert.equal(elements.gameLoading.hidden, true);
    assert.equal(loader.run(assert.fail), true);
    frames.get(3)();
    session.stop();
    assert.equal(frames.has(4), false);
});
