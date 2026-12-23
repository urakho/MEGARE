const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
const start = source.indexOf('window.frameCount = 0;');
const end = source.indexOf('// Function to set selected tank', start);

test('game canvas follows viewport rotation without changing world dimensions', () => {
    const resize = source.slice(source.indexOf('function resizeGameCanvas()'), source.indexOf("window.addEventListener('resize', resizeGameCanvas"));
    assert.ok(resize.includes('canvas.width = width'));
    const canvas = { width: 390, height: 844, style: {} };
    const context = vm.createContext({ canvas, window: { innerWidth: 844, innerHeight: 390 }, DISPLAY_W: 390, DISPLAY_H: 844, worldWidth: 1200, worldHeight: 900 });
    vm.runInContext(resize, context);
    context.resizeGameCanvas();
    assert.deepEqual([canvas.width, canvas.height, canvas.style.width, canvas.style.height], [844, 390, '844px', '390px']);
    assert.deepEqual([context.worldWidth, context.worldHeight], [1200, 900]);
    canvas.style.width = 'unchanged';
    context.resizeGameCanvas();
    assert.equal(canvas.style.width, 'unchanged');
});

test('game loop waits until later scripts have loaded', () => {
    let onReady;
    let mobileHudUpdates = 0;
    const frames = [];
    const rendered = [];
    const context = vm.createContext({
        document: { addEventListener: (event, handler) => { if (event === 'megare-ready') onReady = handler; } },
        gameSession: { signal: new AbortController().signal, schedule: fn => frames.push(fn) }, window: { addEventListener() {},
            renderActiveGameFrame: () => rendered.push('frame'),
            GameLoading: { menuReady() {}, frameRendered: () => rendered.push('dismiss') }
        },
        performance: { now: () => 100 },
        requestAnimationFrame: handler => { frames.push(handler); },
        gameState: 'playing',
        _measureGamePhase: (name, action) => action(),
        update: () => {},
        updateMobileHud: () => { mobileHudUpdates++; },
        generateMap: () => {},
        drawCharacterPreviews: () => {},
        console
    });
    vm.runInContext(source.slice(start, end), context);
    assert.equal(frames.length, 0);
    onReady();
    assert.deepEqual(rendered, ['frame']);
    assert.equal(frames.length, 1);
    frames.shift()(101);
    assert.deepEqual(rendered, ['frame', 'frame', 'dismiss']);
    assert.equal(mobileHudUpdates, 1);
    assert.equal(frames.length, 1);
});

const { whenReady, withOwnership, loadScripts } = require('../src/startup.js');
const { classicScripts } = require('../classic-scripts.mjs');

test('early and late bootstrap start once and use ordered classic scripts', async () => {
    for (const readyState of ['loading','interactive','complete']) {
        const doc = Object.assign(new EventTarget(), { readyState });
        let calls = 0;
        whenReady(doc, () => calls++);
        assert.equal(calls, readyState === 'loading' ? 0 : 1);
        doc.dispatchEvent(new Event('DOMContentLoaded'));
        doc.dispatchEvent(new Event('DOMContentLoaded'));
        assert.equal(calls, 1);
    }
    for (const dev of [false,true]) {
        const urls = [];
        await loadScripts({ createElement: () => ({}), head: { appendChild(script) {
            assert.equal(script.async, false);
            urls.push(script.src);
            script.onload();
        } } }, classicScripts(dev));
        assert.equal(urls.length, dev ? 23 : 22);
        assert.equal(urls.includes('src/admin.js'), dev);
        assert.match(urls.at(-1), /ui-icons.js\?v=/);
    }
});

test('blocked and insecure sessions cannot start or write, retry acquires after release', async () => {
    let busy = false, started = 0, release;
    const locks = { async request(name, options, run) {
        assert.equal(name, 'megare-saves');
        assert.deepEqual(options, { mode: 'exclusive', ifAvailable: true });
        if (busy) return run(null);
        busy = true;
        try { return await run({}); } finally { busy = false; }
    } };
    const start = () => ++started;
    await assert.rejects(withOwnership(false, locks, start), /HTTPS/);
    await assert.rejects(withOwnership(true, null, start), /Браузер/);
    const owner = withOwnership(true, locks, () => new Promise(done => { release = done; }));
    await assert.rejects(withOwnership(true, locks, start), /другой вкладке/);
    assert.equal(started, 0);
    release();
    await owner;
    await withOwnership(true, locks, start);
    assert.equal(started, 1);
});
