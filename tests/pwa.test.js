const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { createHash } = require('node:crypto');
const vm = require('node:vm');
const { canUpdate, offlineManager } = require('../src/offline.js');
const origin = 'https://megare.epicvales.online';
const scope = origin + '/';

function digest(data) {
    return createHash('sha256').update(data).digest('hex');
}

test('release links stable base-relative install artwork and precaches every shipped file', async t => {
    const { build } = await import('vite');
    const temp = fs.mkdtempSync(join(tmpdir(), 'megare-pwa-'));
    t.after(() => fs.rmSync(temp, { recursive: true }));
    await build({ logLevel: 'error', build: { outDir: temp } });
    const read = file => fs.readFileSync(join(temp, file));
    const html = read('index.html').toString();
    const manifest = JSON.parse(read('manifest.webmanifest'));
    assert.equal(manifest.name, 'MEGARE');
    assert.equal(manifest.short_name, 'MEGARE');
    assert.equal(manifest.display, 'standalone');
    for (const key of ['scope', 'id', 'start_url']) {
        assert.equal(new URL(manifest[key], scope + 'manifest.webmanifest').href, scope);
    }
    assert.match(html, /rel="manifest" href="\/manifest.webmanifest"/);
    assert.match(html, /rel="apple-touch-icon" href="\/icons\/apple-touch-icon.png"/);
    assert.match(html, /viewport-fit=cover/);
    assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/);
    assert.ok(html.includes('name="theme-color" content="' + manifest.theme_color + '"'));
    assert.match(manifest.background_color, /^#[\da-f]{6}$/i);
    function png(file, size) {
        const data = read(file);
        assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
        assert.equal(data.readUInt32BE(16), size);
        assert.equal(data.readUInt32BE(20), size);
    }
    png('icons/apple-touch-icon.png', 180);
    for (const [purpose, size] of [['any', 192], ['any', 512], ['maskable', 512]]) {
        const icon = manifest.icons.find(item => item.purpose === purpose && item.sizes === size + 'x' + size);
        assert.equal(icon.type, 'image/png');
        png(icon.src, size);
    }
    const [version, list] = read('sw.js').toString().split('\n');
    const files = JSON.parse(list.slice('const files = '.length, -1));
    const paths = fs.readdirSync(temp, { recursive: true })
        .filter(file => !['sw.js', 'update.json'].includes(file) && fs.statSync(join(temp, file)).isFile())
        .map(file => file.replaceAll('\\', '/')).sort();
    assert.deepEqual(Object.keys(files), paths);
    for (const file of paths) assert.equal(files[file], digest(read(file)), file);
    assert.equal(version, 'const build = "' + digest(fs.readFileSync('src/sw.js', 'utf8') + JSON.stringify(files)) + '";');
    assert.equal(JSON.parse(read('update.json')).build, version.split('"')[1]);
    assert.equal(paths.filter(file => file.startsWith('music/')).length, 8);
    assert.ok(paths.filter(file => file.includes('/mode-covers/')).length >= 55);
    assert.ok(paths.some(file => file.endsWith('/vehicles-tier-5.png')));
    assert.doesNotMatch(paths.join('\n'), /admin\.js|^tests\/|^plans\//m);
    assert.doesNotMatch(html, /commandModal|MEGARE_DEV/);
    const script = read(html.match(/type="module" crossorigin src="\/(.*?)"/)[1]).toString();
    assert.ok(script.includes(origin));
    assert.doesNotMatch(script, /127\.0\.0\.1:4717/);
});

function workerFixture() {
    const listeners = {};
    const stores = new Map();
    const caches = {
        async open(name) {
            if (!stores.has(name)) {
                const contents = new Map();
                stores.set(name, {
                    keys: async () => [...contents.keys()].map(url => ({ url })),
                    put: async (url, response) => contents.set(url, response),
                    match: async url => contents.get(url)?.clone(),
                    delete: url => contents.delete(url)
                });
            }
            return stores.get(name);
        },
        async keys() { return [...stores.keys()]; },
        async delete(name) { stores.delete(name); }
    };
    const root = scope + 'game/';
    const files = { 'index.html': digest('page'), 'music/test song.mp3': digest('0123456789') };
    const windows = [{ id: 1, url: root, postMessage() {} }];
    const context = {
        self: {
            registration: { scope: root },
            clients: { matchAll: async () => windows },
            addEventListener(type, fn) { listeners[type] = fn; },
            skipWaiting() { context.accepted = true; }
        },
        URL, Response, crypto, caches, files, build: 'A',
        fetch: async url => new Response(url === root ? 'page' : '0123456789')
    };
    vm.runInNewContext(fs.readFileSync('src/sw.js', 'utf8') +
        '\nObject.assign(this, { cacheName, handleMessage, assetURL, serve, partialResponse });', context);
    function dispatch(type) {
        let pending;
        listeners[type]({ waitUntil(promise) { pending = promise; } });
        return pending;
    }
    return { context, dispatch, windows, root, caches };
}

test('only a complete candidate activates, cleanup respects other scopes, eviction is repairable', async () => {
    const { dispatch, context, root, caches } = workerFixture();
    await caches.open('megare:' + root + ':old');
    await caches.open('megare:' + scope + ':other');
    await caches.open('unrelated');
    await dispatch('install');
    const cache = await caches.open(context.cacheName);
    const status = async () => (await context.handleMessage({ data: 'status' })).ready;
    assert.equal(await status(), true);
    await dispatch('activate');
    assert.deepEqual(await caches.keys(), ['megare:' + scope + ':other', 'unrelated', 'megare:' + root + ':A', 'megare-update:' + root]);
    cache.delete(root + 'index.html');
    assert.equal(await status(), false);
    await context.handleMessage({ data: 'repair' });
    assert.equal(await status(), true);
});

test('network, bad HTTP, mixed revisions, quota and silent cache loss discard only the candidate', async () => {
    for (const problem of ['network', '404', 'changed', 'quota', 'evicted']) {
        const { dispatch, context, caches, root } = workerFixture();
        context.self.registration.active = {};
        const old = 'megare:' + root + ':old';
        await caches.open(old);
        const candidate = await caches.open(context.cacheName);
        if (problem === 'network') context.fetch = async () => { throw new Error('offline'); };
        if (problem === '404') context.fetch = async () => new Response('', { status: 404 });
        if (problem === 'changed') context.fetch = async () => new Response('different');
        if (problem === 'quota') candidate.put = async () => { throw new DOMException('', 'QuotaExceededError'); };
        if (problem === 'evicted') candidate.keys = async () => [];
        await assert.rejects(dispatch('install'), problem);
        assert.deepEqual(await caches.keys(), [old]);
    }
});

test('retrying a first download resumes from the verified files', async () => {
    const { dispatch, context, caches, root, windows } = workerFixture();
    const entry = root + 'index.html';
    const music = root + 'music/test%20song.mp3';
    const messages = [];
    windows[0].postMessage = message => messages.push(message);
    const get = context.fetch;
    context.fetch = async url => {
        if (url === music) throw new Error('Connection dropped');
        return get(url);
    };
    await assert.rejects(dispatch('install'), /Connection dropped/);
    assert.ok((await caches.keys()).includes(context.cacheName));
    const cache = await caches.open(context.cacheName);
    assert.equal(await (await cache.match(entry)).text(), 'page');
    assert.equal(await cache.match(music), undefined);
    assert.equal((await context.handleMessage({ data: 'status' })).ready, false);

    const downloads = [];
    context.fetch = async url => {
        downloads.push(url);
        return get(url);
    };
    await dispatch('install');
    assert.deepEqual(downloads, [music]);
    assert.ok(messages.some(message => message.done === 1 && message.total === 2));
    assert.equal((await context.handleMessage({ data: 'status' })).ready, true);
});

test('modern installs require one approval for the exact revision before downloading assets', async () => {
    const { dispatch, context, root, caches } = workerFixture();
    context.self.registration.active = {};
    const policy = await caches.open('megare-update:' + root);
    await policy.put(root + 'update.json?approve=other-build', new Response(''));
    const fetch = context.fetch;
    context.fetch = () => assert.fail('Downloaded assets before approval');
    await assert.rejects(dispatch('install'), /not requested/);
    assert.ok(!(await caches.keys()).includes(context.cacheName));
    const approval = root + 'update.json?approve=A';
    await policy.put(approval, new Response(''));
    context.fetch = fetch;
    await dispatch('install');
    assert.equal(await policy.match(approval), undefined);
    assert.equal((await context.handleMessage({ data: 'status' })).ready, true);
});

test('a new worker can update from the old cache without downloading unchanged files', async () => {
    const { dispatch, context, root, caches } = workerFixture();
    context.self.registration.active = {};
    const previous = await caches.open('megare:' + root + ':old');
    const music = root + 'music/test%20song.mp3';
    await previous.put(music, new Response('0123456789'));
    await previous.put(root + 'index.html', new Response('old page'));
    const approval = await caches.open('megare-update:' + root);
    await approval.put(root + 'update.json?approve=A', new Response(''));
    const downloads = [];
    context.fetch = async url => {
        downloads.push(url);
        if (url !== root) throw new Error('Unchanged file unavailable on the network');
        return new Response('page');
    };
    await dispatch('install');
    assert.deepEqual(downloads, [root]);
    assert.equal(await (await previous.match(root + 'index.html')).text(), 'old page');
    const candidate = await caches.open(context.cacheName);
    assert.equal(await (await candidate.match(music)).text(), '0123456789');
    assert.equal(await (await candidate.match(root + 'index.html')).text(), 'page');
});

test('route only the app document and known GET assets, serve byte ranges from cached music', async () => {
    const { dispatch, context, root } = workerFixture();
    const resolve = (path, mode = 'cors', method = 'GET') => context.assetURL({ url: new URL(path, root).href, method, mode });
    assert.equal(resolve('./', 'navigate'), root + 'index.html');
    assert.equal(resolve('index.html', 'navigate'), root + 'index.html');
    const music = root + 'music/test%20song.mp3';
    assert.equal(resolve('music/test song.mp3?v=3.2'), music);
    for (const path of ['../', 'https://elsewhere.test/', 'maps.meg', 'backup.json', 'music/test song.mp3?user=9']) {
        assert.equal(resolve(path), undefined);
        assert.equal(resolve(path, 'navigate'), undefined);
    }
    assert.equal(resolve(music, 'cors', 'POST'), undefined);
    assert.equal(resolve(music, 'navigate'), undefined);
    await dispatch('install');
    context.fetch = () => assert.fail('Unexpected network request');
    for (const [range, expected] of [['1-3', '123'], ['8-', '89'], ['-2', '89'], ['7-20', '789'], ['11-', '']]) {
        const response = await context.serve(new Request(music, { headers: { Range: 'bytes=' + range } }), music);
        assert.equal(response.status, expected ? 206 : 416);
        assert.match(response.headers.get('Content-Range'), /\/10$/);
        assert.equal(await response.text(), expected);
    }
});

test('an update waits for a safe menu and the last client', async () => {
    const view = { loading: { hidden: true } };
    assert.equal(canUpdate(view, '/', []), true);
    assert.equal(canUpdate(view, '/notifications', []), true);
    for (const key of ['playing', 'result', 'reward', 'purchase', 'container']) {
        assert.equal(canUpdate({ ...view, [key]: true }, '/', []), false);
    }
    for (const path of ['/editor', '/settings', '/shop']) assert.equal(canUpdate(view, path, []), false);
    assert.equal(canUpdate(view, '/', ['newsModal']), false);
    assert.equal(canUpdate({ loading: { hidden: false } }, '/', []), false);
    const { dispatch, context, root, windows } = workerFixture();
    const accept = () => context.handleMessage({ data: 'activate', source: windows[0] });
    assert.equal((await accept()).ready, false);
    await dispatch('install');
    windows.push({ id: 2, url: root + '#/editor' });
    assert.equal((await accept()).busy, true);
    assert.equal(context.accepted, undefined);
    windows.pop();
    await accept();
    assert.equal(context.accepted, true);
});

test('only the allowed origin opts in, legacy preferences never establish readiness', async () => {
    for (const [allowed, installed] of [['', true], [origin + '.invalid', true], [origin, false], [origin, true]]) {
        const sw = new EventTarget();
        let requests = 0;
        sw.getRegistration = async () => undefined;
        sw.register = async (url, options) => {
            requests++;
            assert.equal(url, scope + 'sw.js');
            assert.equal(options.scope, scope);
            return Object.assign(new EventTarget(), { installing: new EventTarget() });
        };
        const env = Object.assign(new EventTarget(), {
            isSecureContext: true, caches: {}, location: new URL(scope),
            navigator: { serviceWorker: sw }, localStorage: { settingOffline: 'true' }
        });
        const state = {};
        const manager = offlineManager(state, env, allowed, '/');
        await manager.start(installed);
        assert.equal(requests, allowed === origin && installed ? 1 : 0);
        assert.ok(!state.ready);
        await manager.prepare();
        assert.equal(requests, allowed === origin ? 1 : 0);
        assert.equal(env.localStorage.settingOffline, 'true');
        manager.stop();
    }
});

test('standalone checks the release without asking the worker to download it', async () => {
    const build = 'b'.repeat(64);
    const reg = Object.assign(new EventTarget(), {
        scope, update: () => assert.fail('Download started without confirmation'),
        active: {
            scriptURL: scope + 'sw.js',
            postMessage(command, [port]) {
                assert.equal(command, 'status');
                port.postMessage({ ready: true, build: 'a'.repeat(64) });
            }
        }
    });
    for (const installed of [false, true]) {
        const sw = Object.assign(new EventTarget(), { getRegistration: async () => reg });
        let checks = 0;
        const env = Object.assign(new EventTarget(), {
            isSecureContext: true, caches: {}, location: new URL(scope),
            navigator: { serviceWorker: sw, onLine: true },
            async fetch(url, options) {
                checks++;
                assert.equal(url.href, scope + 'update.json');
                assert.equal(options.cache, 'no-store');
                return Response.json({ build });
            }
        });
        const state = {};
        const manager = offlineManager(state, env, origin, '/');
        await manager.start(installed);
        assert.equal(state.release, installed ? build : undefined);
        assert.equal(checks, installed ? 1 : 0);
        manager.stop();
    }
});

test('a failed first installation allows retry once the worker settles', async () => {
    const sw = new EventTarget();
    const worker = Object.assign(new EventTarget(), { scriptURL: scope + 'sw.js', state: 'installing' });
    const registration = Object.assign(new EventTarget(), { scope, installing: worker });
    sw.getRegistration = async () => undefined;
    let registrations = 0;
    sw.register = async () => { registrations++; return registration; };
    const env = Object.assign(new EventTarget(), {
        isSecureContext: true, caches: {}, location: new URL(scope), navigator: { serviceWorker: sw }
    });
    const state = {};
    const manager = offlineManager(state, env, origin, '/');
    await manager.start(false);
    await manager.prepare();
    sw.dispatchEvent(Object.assign(new Event('message'), {
        source: worker, data: { type: 'megare-offline', error: 'QuotaExceededError' }
    }));
    await manager.prepare();
    assert.equal(registrations, 1);
    worker.state = 'redundant';
    registration.installing = null;
    worker.dispatchEvent(new Event('statechange'));
    assert.equal(state.busy, false);
    assert.match(state.error, /Не хватает места/);
    registration.installing = Object.assign(new EventTarget(), { scriptURL: worker.scriptURL, state: 'installing' });
    await manager.prepare();
    assert.equal(registrations, 2);
    assert.equal(state.busy, true);
    manager.stop();
});

test('the manager rechecks active files, repairs on reconnect and respects other registrations', async t => {
    const env = Object.assign(new EventTarget(), {
        isSecureContext: true, caches: {}, location: new URL(scope),
        navigator: { serviceWorker: new EventTarget(), storage: {
            async estimate() { return { quota: 300000000, usage: 50000000 }; },
            async persist() { return false; }
        } }
    });
    let complete = false;
    const reg = Object.assign(new EventTarget(), {
        scope, async update() {},
        active: {
            scriptURL: scope + 'sw.js',
            postMessage(command, [port]) {
                if (command === 'repair') complete = true;
                port.postMessage({ ready: complete });
            }
        }
    });
    env.navigator.serviceWorker.getRegistration = async () => reg;
    const state = {};
    const manager = offlineManager(state, env, origin, '/');
    await manager.start(false);
    assert.equal(state.ready, false);
    assert.ok(state.error);
    env.dispatchEvent(new Event('online'));
    await t.waitFor(() => assert.equal(state.ready, true));
    assert.equal(state.free, 250);
    complete = false;
    await manager.check();
    assert.equal(state.ready, false);
    manager.stop();
    reg.active.scriptURL = scope + 'other.js';
    const other = {};
    await offlineManager(other, env, origin, '/').start(true);
    assert.ok(!other.available);
    assert.equal(complete, false);
});
