export function whenReady(doc, start) {
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
}

export async function withOwnership(secure, locks, run) {
    if (!secure) throw new Error('Для игры нужен HTTPS или localhost.');
    if (!locks) throw new Error('Браузер не поддерживает блокировку сохранений. Обновите браузер.');
    return locks.request('megare-saves', { mode: 'exclusive', ifAvailable: true }, lock => {
        if (!lock) throw new Error('Игра уже открыта в другой вкладке');
        return run();
    });
}

export function loadScripts(doc, urls, services) {
    return Promise.all(urls.map((url, index) => new Promise((resolve, reject) => {
        const script = doc.createElement('script');
        if (index === 0) script.services = services;
        script.async = false;
        script.src = url;
        script.onload = resolve;
        script.onerror = () => reject(new Error('Ошибка загрузки ' + url));
        doc.head.appendChild(script);
    })));
}
