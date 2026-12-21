const { openSaves } = require('../src/saves.js');

class Store {
    constructor(seed = {}) {
        this.data = new Map(Object.entries(seed).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
        this.limit = Infinity;
        this.log = [];
    }
    get length() { return this.data.size; }
    get size() { return [...this.data].reduce((n, [k, v]) => n + k.length + v.length, 0); }
    key(i) { return [...this.data.keys()][i]; }
    getItem(k) { return this.data.get(k) ?? null; }
    setItem(k, v) {
        const old = this.data.get(k);
        if (this.size + v.length - (old === undefined ? -k.length : old.length) > this.limit)
            throw new DOMException('full', 'QuotaExceededError');
        this.data.set(k, v);
        this.capture(k);
    }
    removeItem(k) { this.data.delete(k); this.capture(k); }
    capture(k) { this.log.push(k); this.afterWrite?.(k); }
    open(options) {
        return openSaves(this, { reload() {}, onError: (error, retry) => {
            this.error = error;
            this.retry = retry;
        }, ...options });
    }
}
module.exports = Store;
