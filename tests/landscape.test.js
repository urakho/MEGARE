const test = require('node:test');
const assert = require('node:assert/strict');
const { enterFullscreen } = require('../src/ui/landscape.js');

test('fullscreen requires the setting, works with mouse and touch, and locks orientation on touch', async () => {
    const calls = [];
    const target = {
        matchMedia: () => ({ matches: true }),
        document: { documentElement: { requestFullscreen: async () => { calls.push('fullscreen'); } } },
        screen: { orientation: { lock: async mode => { calls.push(mode); throw Error('unsupported'); } } }
    };
    await enterFullscreen(target, false);
    assert.deepEqual(calls, []);
    await enterFullscreen(target, true);
    assert.deepEqual(calls, ['fullscreen', 'landscape']);
    target.matchMedia = () => ({ matches: false });
    await enterFullscreen(target, true);
    assert.deepEqual(calls, ['fullscreen', 'landscape', 'fullscreen']);
    target.document.fullscreenElement = target.document.documentElement;
    await enterFullscreen(target, true);
    assert.equal(calls.length, 3);
});

test('unsupported or denied fullscreen does not attempt to lock orientation', async () => {
    const target = {
        matchMedia: () => ({ matches: true }),
        document: { documentElement: {} },
        screen: { orientation: { lock: () => assert.fail('lock requires fullscreen') } }
    };
    await enterFullscreen(target, true);
    target.document.documentElement.requestFullscreen = async () => { throw Error('denied'); };
    await enterFullscreen(target, true);
});
