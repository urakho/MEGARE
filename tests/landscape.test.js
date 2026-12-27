const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { compile } = require('@vue/compiler-dom');
const vue = require('vue');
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

test('the settings Save click applies changes and is consumed before fullscreen can use it', () => {
    const source = readFileSync('src/ui/Shell.vue', 'utf8');
    const button = source.match(/<button id="settingsClose"[^>]*>[^<]+<\/button>/);
    const save = source.match(/function save\(\) \{[\s\S]*?\n\}/);
    const back = source.match(/function back\(\) \{[\s\S]*?\n\}/);
    assert.ok(button);
    assert.ok(save && back);
    const render = new Function('Vue', compile(button[0], { mode: 'function' }).code)(vue);
    const calls = [];
    const window = { autoFullscreen: false };
    const saveSettings = runInNewContext([save[0], back[0], 'save'].join('\n'), {
        window, document: {}, bindingAction: { value: null }, loading: {}, view: {},
        dismiss: () => false, route: { params: {} }, history: { state: { back: '/' } },
        router: { back: () => calls.push('close') },
        draft: { value: { fullscreen: true, save() {
            window.autoFullscreen = this.fullscreen;
            calls.push('save');
        } } }
    });
    const click = { stopPropagation() { calls.push('stop'); } };
    render({ save: saveSettings }, []).props.onClick(click);
    assert.deepEqual(calls, ['stop', 'save', 'close']);
    assert.equal(window.autoFullscreen, true);
});

test('the combat pause button works with either control scheme without firing a mouse binding', () => {
    const source = readFileSync('src/ui/Combat.vue', 'utf8');
    const button = source.match(/<button v-if="[^"]+"\s+id="battlePauseBtn"[\s\S]*?<\/button>/);
    assert.ok(button);
    const render = new Function('Vue', compile(button[0], { mode: 'function' }).code)(vue);
    for (const mobile of [false, true]) {
        const view = { playing: true, loading: { hidden: true }, paused: false, mobile };
        const game = { openPauseMenu() { view.paused = true; } };
        const vnode = render({ view, result: null, game }, []);
        let stopped = false;
        vnode.props.onMousedown({ stopPropagation() { stopped = true; } });
        assert.equal(stopped, true);
        vnode.props.onClick();
        assert.equal(view.paused, true);
        assert.equal(render({ view, result: null, game }, []).type, vue.Comment);
    }
});
