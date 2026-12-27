// The release build prepends the file hashes and the revision of this worker.
const scope = self.registration.scope;
const prefix = 'megare:' + scope + ':';
const cacheName = prefix + build;
const updatePolicy = 'megare-update:' + scope;
const approvalURL = new URL('update.json?approve=' + build, scope).href;
const assets = new Map(Object.entries(files).map(([path, hash]) => [new URL(path, scope).href, hash]));
const entry = new URL('index.html', scope).href;

async function missingFiles(cache) {
    const stored = new Set((await cache.keys()).map(request => request.url));
    return [...assets.keys()].filter(url => !stored.has(url));
}

async function notify(status) {
    for (const client of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
        if (client.url.startsWith(scope)) client.postMessage({ type: 'megare-offline', ...status });
    }
}

async function matchesRelease(url, response) {
    const hash = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
    const hex = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
    return hex === assets.get(url);
}

async function download(url) {
    const response = await fetch(url === entry ? scope : url, { cache: 'no-store', redirect: 'error' });
    if (response.status !== 200) {
        const error = new Error('Missing file: ' + url);
        error.name = 'ReleaseFileError';
        throw error;
    }
    // A deployment can change unversioned classic scripts halfway through a download.
    if (!(await matchesRelease(url, response))) {
        const error = new Error('Wrong revision: ' + url);
        error.name = 'ReleaseFileError';
        throw error;
    }
    return response;
}

async function prepare(candidate) {
    const updating = candidate && !!self.registration.active;
    try {
        const cache = await caches.open(cacheName);
        const missing = await missingFiles(cache);
        const previousName = updating &&
            (await caches.keys()).find(name => name.startsWith(prefix) && name !== cacheName);
        const previous = previousName ? await caches.open(previousName) : null;
        const total = assets.size;
        if (missing.length && missing.length < total) await notify({ done: total - missing.length, total });
        while (missing.length) {
            // Limit memory while writing large audio and atlas files. Finish all writes before cleanup.
            const batch = missing.splice(0, 4);
            const results = await Promise.allSettled(batch.map(async url => {
                const stored = await previous?.match(url);
                const response = stored && await matchesRelease(url, stored) ? stored : await download(url);
                await cache.put(url, response);
            }));
            const failure = results.find(result => result.status === 'rejected');
            if (failure) throw failure.reason;
            await notify({ done: total - missing.length, total });
        }
        if ((await missingFiles(cache)).length) throw new Error('Incomplete cache');
    } catch (error) {
        if (updating) await caches.delete(cacheName);
        await notify({ error: error.name });
        throw error;
    }
}

self.addEventListener('install', event => event.waitUntil((async () => {
    // A worker from before manual updates must be able to install this feature once.
    if (self.registration.active && (await caches.keys()).includes(updatePolicy)) {
        const approvals = await caches.open(updatePolicy);
        if (!(await approvals.delete(approvalURL))) throw new Error('Update not requested');
    }
    await prepare(true);
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
    if ((await missingFiles(await caches.open(cacheName))).length) return;
    await caches.open(updatePolicy);
    for (const name of await caches.keys()) {
        if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
})()));

self.addEventListener('message', event => {
    const port = event.ports[0];
    if (!port) return;
    event.waitUntil(handleMessage(event).then(result => port.postMessage(result),
        error => port.postMessage({ error: error.name })));
});

async function handleMessage(event) {
    if (event.data === 'repair') await prepare(false);
    const ready = !(await missingFiles(await caches.open(cacheName))).length;
    if (event.data === 'activate' && ready) {
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        if (windows.some(client => client.id !== event.source.id && client.url.startsWith(scope))) {
            return { busy: true };
        }
        await self.skipWaiting();
    }
    return { ready, build };
}

function assetURL(request) {
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    url.hash = '';
    if (request.mode === 'navigate') {
        if (!url.search && (url.href === scope || url.href === entry)) return entry;
        return;
    }
    if (/^\?v=[\d.]+$/.test(url.search)) url.search = '';
    if (url.href !== entry && assets.has(url.href)) return url.href;
}

async function partialResponse(response, range) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
    if (!match || (!match[1] && !match[2])) return response;
    const blob = await response.blob();
    const start = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(Number(match[2]), blob.size - 1) : blob.size - 1;
    if (start > end) {
        return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + blob.size } });
    }
    return new Response(blob.slice(start, end + 1), {
        status: 206,
        headers: {
            'Accept-Ranges': 'bytes', 'Content-Type': blob.type,
            'Content-Length': String(end - start + 1),
            'Content-Range': `bytes ${start}-${end}/${blob.size}`
        }
    });
}

async function serve(request, url) {
    const cache = await caches.open(cacheName);
    let response = await cache.match(url);
    if (!response) {
        await notify({ missing: true });
        response = await download(url);
    }
    const range = request.headers.get('Range');
    return range ? partialResponse(response, range) : response;
}

self.addEventListener('fetch', event => {
    const url = assetURL(event.request);
    if (url) event.respondWith(serve(event.request, url));
});
