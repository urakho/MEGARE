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
    return (path === '/' || path === '/notifications') && view.loading.hidden && !view.playing && !view.result &&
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
    let installError;
    let requested = false;
    let installedApp = false;

    async function publishedBuild() {
        try {
            const response = await env.fetch(new URL('update.json', scope), { cache: 'no-store' });
            if (!response.ok) return;
            const { build } = await response.json();
            if (/^[a-f0-9]{64}$/.test(build)) return build;
        } catch { /* Keep the last known release when offline. */ }
    }

    async function lookForUpdate(activeBuild) {
        if (!installedApp || !navigator.onLine || state.downloading) return;
        const build = await publishedBuild();
        if (build && !state.downloading) state.release = build === activeBuild ? '' : build;
    }

    function fail(name) {
        state.busy = false;
        state.error = name === 'QuotaExceededError'
            ? 'Не хватает места. Освободите память, сохранив данные игры.'
            : name === 'ReleaseFileError'
                ? 'На сервере не хватает файлов этой версии или они ещё обновляются. Попробуйте позже.'
                : navigator.onLine === false
                    ? 'Нет подключения к интернету. Подключитесь к сети и повторите попытку.'
                    : 'Не удалось загрузить файлы игры. Попробуйте ещё раз.';
    }

    async function check(refresh = false) {
        const worker = registration?.active;
        if (!worker || state.busy) return;
        try {
            const result = await ask(worker, 'status');
            if (worker !== registration.active || state.busy) return;
            state.ready = !!result.ready;
            if (!state.ready) fail(result.error);
            if (refresh) await lookForUpdate(result.build);
        } catch {
            if (worker !== registration.active || state.busy) return;
            state.ready = false;
            fail();
        }
    }

    function track() {
        const worker = registration.installing;
        state.waiting = !!registration.waiting;
        if (!worker || worker === installing) return;
        if (registration.active && !state.downloading) return;
        installing = worker;
        installError = undefined;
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
                check(true);
            } else if (worker.state === 'redundant') {
                installing = null;
                if (!state.error) fail(installError);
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
            }
            const target = registration.active;
            const result = await ask(target, 'repair');
            state.busy = false;
            state.ready = !!result.ready;
            if (!state.ready) fail(result.error);
        } catch (error) { fail(error.name); }
    }

    async function start(installed) {
        if (!enabled) return;
        installedApp = installed;
        try {
            sw = navigator.serviceWorker;
            if (!sw) return;
            const reg = await sw.getRegistration(scope);
            if (reg && (reg.scope !== scope || [reg.active, reg.waiting, reg.installing]
                .some(worker => worker && worker.scriptURL !== url))) return;
            state.available = true;
            sw.addEventListener('message', ({ source, data }) => {
                if (source?.scriptURL !== url || data?.type !== 'megare-offline') return;
                if (data.error) {
                    if (source === installing && !registration?.active) installError = data.error;
                    else if (source === installing || source === registration?.active || source === registration?.waiting) fail(data.error);
                }
                if (data.missing) {
                    state.ready = false;
                    fail();
                }
                if (data.total && (source === installing || source === registration?.active || source === registration?.waiting)) {
                    state.progress = Math.floor(100 * data.done / data.total);
                }
            }, options);
            if (reg) {
                observe(reg);
                await check(true);
            }
            if (installed && !state.ready) await prepare();
            env.addEventListener('online', () => {
                if (!state.ready && (registration || requested)) prepare();
                else check(true);
            }, options);
        } catch { fail(); }
    }

    async function downloadUpdate() {
        if (!installedApp || !registration?.active || (!state.release && !registration.waiting) ||
            state.busy || state.downloading) return;
        state.downloading = true;
        state.progress = 0;
        state.error = state.notice = '';
        let approvals;
        let approvalURL;
        try {
            if (registration.waiting) {
                const result = await ask(registration.waiting, 'repair');
                if (!result.ready) {
                    fail(result.error);
                    throw new Error('Incomplete update');
                }
                state.updateNeedsRepair = false;
            } else {
                const build = await publishedBuild();
                if (build) state.release = build;
                approvals = await env.caches.open('megare-update:' + scope);
                approvalURL = new URL('update.json?approve=' + state.release, scope).href;
                await approvals.put(approvalURL, new Response(''));
                await registration.update();
                track();
                const worker = registration.installing;
                if (worker) await new Promise(resolve => {
                    function settled() {
                        if (worker.state === 'installing') return;
                        worker.removeEventListener('statechange', settled);
                        resolve();
                    }
                    worker.addEventListener('statechange', settled);
                    settled();
                });
                if (!registration.waiting) throw new Error('Update unavailable');
                state.waiting = true;
            }
        } catch (error) {
            if (!state.error) fail(error.name);
            state.notice = state.error;
        } finally {
            state.downloading = false;
            if (approvalURL) await approvals.delete(approvalURL).catch(() => {});
        }
    }

    async function update(safe) {
        const worker = registration?.waiting;
        if (!installedApp || !worker || state.busy || state.updating || !safe()) return;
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
                        location.reload();
                    }
                };
                worker.addEventListener('statechange', activated, options);
                activated();
                return;
            } else {
                fail(result.error);
                state.updateNeedsRepair = true;
                state.notice = 'Повторите загрузку обновления.';
            }
        } catch { state.notice = 'Не удалось обновить игру. Попробуйте ещё раз.'; }
        state.updating = false;
    }

    function setInstalled(installed) {
        installedApp = installed;
        if (!installed) return;
        if (state.ready) check(true);
        else prepare();
    }

    return { start, setInstalled, prepare, check, downloadUpdate, update, stop: () => lifetime.abort() };
}
