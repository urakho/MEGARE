const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
const start = source.indexOf('window.frameCount = 0;');
const end = source.indexOf('// Function to set selected tank', start);

test('game canvas follows viewport rotation without changing world dimensions', () => {
    const resize = source.slice(source.indexOf('function resizeGameCanvas()'), source.indexOf("window.addEventListener('resize', resizeGameCanvas)"));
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
        document: { addEventListener: (event, handler) => { if (event === 'DOMContentLoaded') onReady = handler; } },
        window: {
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
        draw: () => {},
        drawCharacterPreviews: () => {},
        console
    });
    vm.runInContext(source.slice(start, end), context);
    assert.equal(frames.length, 0);
    onReady();
    assert.equal(frames.length, 1);
    frames.shift()(101);
    assert.deepEqual(rendered, ['frame', 'dismiss']);
    assert.equal(mobileHudUpdates, 1);
    assert.equal(frames.length, 1);
});
