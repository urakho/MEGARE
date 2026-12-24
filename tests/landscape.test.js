const test = require('node:test');
const assert = require('node:assert/strict');
const { enableLandscape } = require('../src/ui/landscape.js');

test('entry requests landscape on touch devices and tolerates unsupported fullscreen', async () => {
    const calls = [];
    const target = {
        matchMedia: () => ({ matches: true }),
        document: { documentElement: { requestFullscreen: async () => { calls.push('fullscreen'); throw Error('denied'); } } },
        screen: { orientation: { lock: async mode => { calls.push(mode); throw Error('unsupported'); } } }
    };
    await enableLandscape(target);
    assert.deepEqual(calls, ['fullscreen', 'landscape']);
    target.matchMedia = () => ({ matches: false });
    await enableLandscape(target);
    assert.deepEqual(calls, ['fullscreen', 'landscape']);
});
