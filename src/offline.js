// Keep the cache lifecycle independent of the save writer and the frame loop.
function ask(worker, command) {
    return new Promise((resolve, reject) => {
        const { port1, port2 } = new MessageChannel();
        const timeout = setTimeout(() => {
            port1.close();
            reject(new Error('Worker timeout'));
        }, command === 'repair' ? 300000 : 15000);
        port1.onmessage = ({ data }) => {
            clearTimeout(timeout);
            port1.close();
            resolve(data);
        };
        worker.postMessage(command, [port2]);
    });
}

export function canUpdate(view, path, layers) {
    return path === '/' && view.loading.hidden && !view.playing && !view.result &&
        !view.reward && !view.purchase && !view.container && !layers.length;
}

export function offlineManager(state, env, origin, base) {
    const { navigator, location } = env;
    const scope = new URL(base, location.href).href;
    const url = new URL('sw.js', scope).href;
    const enabled = origin && location.origin === origin && env.isSecureContext && 'caches' in env;
    let sw;
    const lifetime = new AbortController();
    const options = { signal: lifetime.signal };
    let registration;
    let installing;
    let requested = false;

    function fail(name) {
        state.busy = false;
        state.error = name === 'QuotaExceededError'
            ? 'Не хватает места. Освободите память, сохранив данные игры.'
            : 'Не удалось загрузить все файлы. Подключитесь к сети и повторите попытку.';
    }

    async function check(refresh = false) {
        const worker = registration?.active;
        if (!worker || state.busy) return;
        try {
            const result = await ask(worker, 'status');
            if (worker !== registration.active || state.busy) return;
            state.ready = !!result.ready;
            if (!state.ready) fail(result.error);
            if (refresh && navigator.onLine && !registration.waiting) {
                registration.update().catch(() => {});
            }
        } catch {
            state.ready = false;
            fail();
        }
    }

    function track() {
        const worker = registration.installing;
        state.waiting = !!registration.waiting;
        if (!worker || worker === installing) return;
        installing = worker;
        state.busy = true;
        state.progress = 0;
        state.error = '';
        worker.addEventListener('statechange', () => {
            if (worker !== installing) return;
            if (worker.state === 'installed' && registration.active) {
                state.waiting = true;
                state.busy = false;
                check();
            } else if (worker.state === 'activated') {
                state.waiting = state.busy = false;
                check();
            } else if (worker.state === 'redundant') {
                if (!state.error) fail();
            }
        }, options);
    }

    function observe(reg) {
        if (registration !== reg) {
            registration = reg;
            reg.addEventListener('updatefound', track, options);
        }
        track();
    }

    async function prepare() {
        if (!state.available || state.busy) return;
        requested = true;
        state.busy = true;
        state.error = '';
        state.progress = 0;
        try {
            navigator.storage?.persist?.().catch(() => {});
            navigator.storage?.estimate?.().then(({ quota, usage }) => {
                state.free = Math.floor((quota - usage) / 1e6);
            }).catch(() => {});
            if (!registration?.active) {
                observe(await sw.register(url, { scope, updateViaCache: 'none' }));
                if (registration.installing) return;
            } else {
                await registration.update();
                if (registration.installing) return;
            }
            const target = registration.waiting || registration.active;
            const result = await ask(target, 'repair');
            state.busy = false;
            if (target !== registration.active) {
                if (!result.ready) fail(result.error);
                else state.notice = '';
                return check();
            }
            state.ready = !!result.ready;
            if (!state.ready) fail(result.error);
        } catch (error) { fail(error.name); }
    }

    async function start(installed) {
        if (!enabled) return;
        try {
            sw = navigator.serviceWorker;
            if (!sw) return;
            const reg = await sw.getRegistration(scope);
            if (reg && (reg.scope !== scope || [reg.active, reg.waiting, reg.installing]
                .some(worker => worker && worker.scriptURL !== url))) return;
            state.available = true;
            sw.addEventListener('message', ({ source, data }) => {
                if (source?.scriptURL !== url || data?.type !== 'megare-offline') return;
                if (data.error) fail(data.error);
                if (data.missing) {
                    state.ready = false;
                    fail();
                }
                if (data.total) state.progress = Math.floor(100 * data.done / data.total);
            }, options);
            if (reg) {
                observe(reg);
                await check();
            }
            if (installed && !state.ready) await prepare();
            env.addEventListener('online', () => {
                if (!state.ready && (registration || requested)) prepare();
            }, options);
        } catch { fail(); }
    }

    async function update(safe) {
        const worker = registration?.waiting;
        if (!worker || state.busy || state.updating || !safe()) return;
        state.updating = true;
        state.notice = '';
        try {
            const result = await ask(worker, 'activate');
            if (result.busy) {
                state.notice = 'Закройте другие вкладки MEGARE.';
            } else if (result.ready) {
                const activated = () => {
                    if (worker.state === 'activated') {
                        state.waiting = state.updating = false;
                        if (safe()) location.reload();
                    }
                };
                worker.addEventListener('statechange', activated, options);
                activated();
                return;
            } else {
                fail(result.error);
                state.notice = 'Повторите загрузку в настройках.';
            }
        } catch { state.notice = 'Не удалось обновить игру. Попробуйте ещё раз.'; }
        state.updating = false;
    }

    return { start, prepare, check, update, stop: () => lifetime.abort() };
}
