import { readKeyBindings } from './key-bindings.js';
import { readStickLayout } from './ui/stick-layout.js';

export const PROFILE_SAVE_KEYS = [
    'tankCoins','tankTokens','tankGems','tankParts','tankTrophies',
    'tankClaimedRewards','tankUnlockedTanks','tankUpgrades',
    'tankTrophiesData','tankSelected','achievementData','tankDevUnlocked',
    'tankAvatarUnlocks','tankBackgroundUnlocks','tankPromoUsed','tankSelectedAvatars',
    'playerTitle','playerTitleUnlocks','pendingFreeContainers','cosmeticShop','tankRoadProgress','secretLeagueVisible','inhumanLeagueVisible','megareAlphaRewardV2'
];

export const SETTINGS = ['settingEffects', 'settingImmersion', 'settingFullscreen', 'settingMobile', 'settingOffline', 'settingMusicVolume', 'settingKeyBindings', 'settingScreenShake', 'settingStickLayout'];

export function validSetting(key, value) {
    if (typeof value !== 'string') return false;
    if (key === 'settingStickLayout') {
        try { return readStickLayout(value) !== null; }
        catch { return false; }
    }
    if (key === 'settingScreenShake') return ['strong', 'normal', 'reduced', 'off'].includes(value);
    if (key === 'settingKeyBindings') {
        try { readKeyBindings(value); return true; }
        catch { return false; }
    }
    if (key === 'settingMusicVolume') return /^(0(\.\d+)?|1(\.0+)?)$/.test(value);
    return ['true', 'false'].includes(value);
}
const PROFILES = 'megare_profiles', ACTIVE = 'megare_activeProfile';
const PROFILE_FIELDS = [PROFILES, ACTIVE, ...PROFILE_SAVE_KEYS];
const LIVE = [...PROFILE_FIELDS, ...SETTINGS, 'me_maps'];
const historical = key => /^(trophyChoice_|tankChromatic_)/.test(key);
const GENERATION = 'megare_generation', STATE = 'megare_operation';
const SLOTS = ['megare_snapshot0', 'megare_snapshot1'];
const PROBE = 'megare_reserve';
export const RESERVE = 128 * 1024; // UTF-16 code units

const read = (store, keys) => Object.fromEntries(keys.map(k => [k, store.getItem(k)]));
const mirror = data => Object.fromEntries(PROFILE_SAVE_KEYS.map(k => [k, data[k] ?? null]));
const record = value => value && typeof value === 'object' && !Array.isArray(value);
class SaveDataError extends Error {}
function check(ok, field) {
    if (!ok) throw new SaveDataError('Ошибка данных сохранения — ' + field);
}

function write(store, values) {
    // Shrink first, so recovery also works at the quota boundary.
    const changes = Object.entries(values).map(([key, value]) => [key, value, store.getItem(key)]);
    const size = (k, v) => v === null ? 0 : k.length + v.length;
    const delta = ([k, v, old]) => size(k, v) - size(k, old);
    for (const [key, value, old] of changes.sort((a, b) => delta(a) - delta(b))) {
        if (old === value) continue;
        if (value === null) store.removeItem(key);
        else store.setItem(key, value);
    }
    for (const [key, value] of changes) check(store.getItem(key) === value, key);
}

function state(store) {
    const raw = store.getItem(STATE);
    if (raw === null) return { rollback: null };
    const value = JSON.parse(raw);
    check(record(value) && [null, 0, 1].includes(value.rollback) &&
        (value.pending === undefined || value.pending === 'reset' ||
        ([0, 1].includes(value.pending) && value.pending !== value.rollback)), STATE);
    return value;
}

// Detect damaged local copies before any recovery write.
function checksum(text) {
    let sum = 0;
    for (let i = 0; i < text.length; i++) sum = (Math.imul(sum, 31) + text.charCodeAt(i)) >>> 0;
    return sum;
}

function snapshot(store, slot, switching = false) {
    if (slot == null) return null;
    const raw = store.getItem(SLOTS[slot]);
    check(raw && raw.indexOf(':') > 0, 'копия');
    const text = raw.slice(raw.indexOf(':') + 1);
    check(String(checksum(text)) === raw.slice(0, raw.indexOf(':')), 'контрольная сумма копии');
    const values = JSON.parse(text);
    const keys = switching ? PROFILE_FIELDS : LIVE;
    // Snapshots from before keyboard remapping used the default bindings.
    if (!switching && record(values) && !Object.hasOwn(values, 'settingKeyBindings')) values.settingKeyBindings = null;
    if (!switching && record(values) && !Object.hasOwn(values, 'settingScreenShake')) values.settingScreenShake = null;
    if (!switching && record(values) && !Object.hasOwn(values, 'settingStickLayout')) values.settingStickLayout = null;
    check(record(values) && Object.keys(values).length === keys.length && keys.every(k =>
        values[k] === null || typeof values[k] === 'string'), 'копия');
    check(Array.isArray(JSON.parse(values[PROFILES])) && JSON.parse(values[PROFILES])[values[ACTIVE]], PROFILES);
    return values;
}

function cleanup(store, keep) {
    for (const key of [...SLOTS, PROBE]) {
        if (key !== SLOTS[keep] && store.getItem(key) !== null) store.removeItem(key);
    }
}

function resetKeys(store) {
    const keys = [...LIVE, ...SLOTS, PROBE, 'maintenanceBypassTime'];
    for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (historical(key)) keys.push(key);
    }
    return keys;
}

function finishReset(store) {
    for (const key of resetKeys(store)) store.removeItem(key);
    store.removeItem(STATE);
}

function beginReset(store) {
    write(store, { [STATE]: JSON.stringify({ rollback: null, pending: 'reset' }) });
    finishReset(store);
}

function unreadableSave(store, generation) {
    function raw() {
        check(store.getItem(GENERATION) === generation, 'владелец изменился');
        const values = read(store, [...resetKeys(store), STATE].sort());
        return JSON.stringify({ format: 'megare-raw', values });
    }
    return {
        raw,
        reset(file) {
            check(raw() === file, 'выберите только что скачанный файл исходных данных');
            beginReset(store);
        }
    };
}

// Caller holds the exclusive lock. A pending record is never a commit.
export function recover(store, manual = false) {
    const { pending, rollback, switching } = state(store);
    if (pending === 'reset') return finishReset(store);
    if (pending !== undefined) {
        const source = manual ? rollback : pending;
        check(source != null, 'копия');
        write(store, snapshot(store, source, switching && !manual));
        write(store, { [STATE]: JSON.stringify({ rollback }) });
    }
    cleanup(store, rollback);
}

export function recoveryCopy(store) {
    const { pending, rollback } = state(store);
    return typeof pending === 'number' && snapshot(store, rollback);
}

function replace(store, values, operation) {
    const switching = operation === 'switch';
    const reserve = switching ? 0 : RESERVE;
    const { rollback } = state(store);
    const pending = rollback === 0 ? 1 : 0;
    const keys = switching ? PROFILE_FIELDS : LIVE;
    const previous = read(store, keys);
    const destination = { ...previous, ...values };
    const delta = keys.reduce((total, k) => total +
        (destination[k] === null ? 0 : k.length + destination[k].length) -
        (previous[k] === null ? 0 : k.length + previous[k].length), 0);
    const text = JSON.stringify(previous);
    write(store, { [SLOTS[pending]]: checksum(text) + ':' + text });
    write(store, { [STATE]: JSON.stringify({ rollback, pending, switching }) });
    // Use real quota with the previous rollback, snapshot and state already present.
    store.setItem(PROBE, ' '.repeat(Math.max(0, delta) + reserve));
    store.removeItem(PROBE);
    write(store, destination);
    const keep = operation === 'import' ? pending : rollback;
    write(store, { [STATE]: JSON.stringify({ rollback: keep }) });
    cleanup(store, keep);
}

function parse(raw, key) {
    try { return JSON.parse(raw); }
    catch { throw new SaveDataError('Повреждены данные — ' + key); }
}

function initialValues(store) {
    const raw = store.getItem(PROFILES);
    const active = store.getItem(ACTIVE) ?? '0';
    const profiles = raw === null ? [{
        name: 'Игрок 1', avatar: '🎮', createdAt: Date.now(),
        data: Object.fromEntries(Object.entries(read(store, PROFILE_SAVE_KEYS)).filter(([, v]) => v !== null))
    }] : parse(raw, PROFILES);
    check(Array.isArray(profiles) && /^\d+$/.test(active) && profiles[Number(active)], ACTIVE);
    for (const key of SETTINGS) {
        const value = store.getItem(key);
        if (value !== null) check(validSetting(key, value), key);
    }
    const maps = parse(store.getItem('me_maps') ?? '{}', 'me_maps');
    check(record(maps) && Object.values(maps).every(map => Array.isArray(map?.objects)), 'me_maps');
    for (const profile of profiles) {
        check(record(profile?.data) && typeof profile.name === 'string' &&
            (profile.avatar === undefined || typeof profile.avatar === 'string') &&
            (profile.background === undefined || typeof profile.background === 'string'), PROFILES);
        const data = profile.data;
        for (const key of PROFILE_SAVE_KEYS) {
            if (!(key in data)) continue;
            const value = data[key];
            check(typeof value === 'string', key);
            if (/^tank(Coins|Tokens|Parts|Trophies|Gems)$/.test(key)) check(/^-?\d+$/.test(value), key);
            if (/Unlocks$|^tank(ClaimedRewards|UnlockedTanks|PromoUsed)$|^pendingFreeContainers$/.test(key))
                check(Array.isArray(parse(value, key)), key);
            if (['tankUpgrades','tankTrophiesData','achievementData','tankSelectedAvatars','cosmeticShop','tankRoadProgress'].includes(key))
                check(record(parse(value, key)), key);
        }
        data.tankTrophies ??= '0';
        data.tankTrophiesData ??= '{}';
        data.tankSelectedAvatars ??= '{}';
        if (profile.background && profile.background !== 'default') {
            const items = JSON.parse(data.tankBackgroundUnlocks ?? '[]');
            if (!items.includes(profile.background)) data.tankBackgroundUnlocks = JSON.stringify([...items, profile.background]);
        }
    }
    const slot = Number(active);
    return { ...mirror(profiles[slot].data), [ACTIVE]: String(slot), [PROFILES]: JSON.stringify(profiles) };
}

export function openSaves(store, { reload = () => location.reload(), onError = console.error,
    schedule = queueMicrotask, manual = false, onUnreadable } = {}) {
    const rotate = () => {
        const id = crypto.randomUUID();
        write(store, { [GENERATION]: id });
        return id;
    };
    const generation = rotate();
    recover(store, manual);
    let values;
    try { values = initialValues(store); }
    catch (error) {
        if (error instanceof SaveDataError) onUnreadable?.(unreadableSave(store, generation));
        throw error;
    }
    const old = read(store, Object.keys(values));
    try { write(store, values); }
    catch (error) { write(store, old); throw error; }
    const slot = Number(values[ACTIVE]);
    let closed = false, queued = false, failed = false, revision = 0;
    const pending = new Map();
    function owner() {
        if (closed) return false;
        if (store.getItem(GENERATION) === generation && store.getItem(ACTIVE) === String(slot)) return true;
        closed = failed = true;
        onError(new Error('Сохранение открыто в другой вкладке. Перезагрузите игру.'));
        return false;
    }
    let staging = null;
    // Read first so a failed read can retry without partially applying rewards.
    function stageProfile(apply) {
        const snapshot = read(store, PROFILE_SAVE_KEYS);
        for (const key of ['tankTrophiesData', 'achievementData', 'tankRoadProgress']) {
            if (snapshot[key] !== null) check(record(JSON.parse(snapshot[key])), key);
        }
        if (snapshot.playerTitleUnlocks !== null) check(Array.isArray(JSON.parse(snapshot.playerTitleUnlocks)), 'playerTitleUnlocks');
        staging = snapshot;
        try { apply(); } finally { staging = null; }
    }
    function stageMaps(value) {
        if (value === getItem('me_maps')) return;
        pending.set('me_maps', value);
        revision++;
    }
    function getItem(key) {
        if (pending.has(key)) return pending.get(key);
        if (staging && Object.hasOwn(staging, key)) return staging[key];
        return store.getItem(key);
    }
    function profiles() {
        const list = JSON.parse(getItem(PROFILES));
        for (const [key, value] of pending) {
            if (!PROFILE_SAVE_KEYS.includes(key)) continue;
            if (value === null) delete list[slot].data[key];
            else list[slot].data[key] = value;
        }
        return list;
    }
    function flush() {
        queued = false;
        let before;
        try {
            if (!owner()) return false;
            if (!pending.size) {
                failed = false;
                return true;
            }
            const changes = Object.fromEntries(pending);
            if ([...pending.keys()].some(k => PROFILE_SAVE_KEYS.includes(k))) changes[PROFILES] = JSON.stringify(profiles());
            before = read(store, Object.keys(changes));
            write(store, changes);
            pending.clear();
            failed = false;
            return true;
        } catch (error) {
            failed = true;
            try { if (before) write(store, before); } catch (restoreError) { console.error(restoreError); }
            onError(error, flush);
            return false;
        }
    }
    function enqueue() {
        if (queued || failed || !pending.size) return;
        queued = true;
        schedule(() => { if (queued) flush(); });
    }
    function setItem(key, value) {
        if (closed) return;
        check(PROFILE_SAVE_KEYS.includes(key) || SETTINGS.includes(key) || historical(key) ||
            [PROFILES, 'me_maps', 'maintenanceBypassTime'].includes(key), key);
        const next = value === null ? null : String(value);
        try {
            if ((!staging && !owner()) || getItem(key) === next) return;
        } catch (error) {
            // Keep this action in memory. Only a verified owner may flush it.
            failed = true;
            onError(error, flush);
        }
        pending.set(key, next);
        revision++;
        // The editor commits its draft only once the map write succeeds.
        if (key === 'me_maps') check(!failed && flush(), key);
        else enqueue();
    }
    function transition(action) {
        if (failed || !flush()) return false;
        closed = true;
        try {
            rotate();
            action();
            reload();
            return true;
        } catch (error) {
            onError(error);
            return false;
        }
    }
    return {
        get failed() { return failed; },
        slot, profiles, stageMaps, stageProfile, getItem, setItem, removeItem: key => setItem(key, null), schedule: enqueue, flush,
        get revision() { return revision; },
        close() { try { flush(); } finally { closed = true; } },
        activate(list, index) {
            if (!Number.isInteger(index) || !list[index]) return false;
            return transition(() => replace(store, {
                [PROFILES]: JSON.stringify(list), [ACTIVE]: String(index), ...mirror(list[index].data)
            }, 'switch'));
        },
        ...(typeof __DEVELOPER_TOOLS__ === 'undefined' || __DEVELOPER_TOOLS__ ? {
            reset() {
                return transition(() => beginReset(store));
            }
        } : {}),
        current({ preview = false } = {}) {
            check(!failed && (preview ? owner() && !pending.size : flush()), 'есть несохранённые изменения');
            const values = read(store, LIVE);
            const active = JSON.parse(values[PROFILES])[slot].data;
            check(PROFILE_SAVE_KEYS.every(k => values[k] === (active[k] ?? null)), 'активный профиль');
            return values;
        },
        rollback() { return snapshot(store, state(store).rollback); },
        restore(values, expectedRevision, rollback = false) {
            check(expectedRevision === revision, 'сохранение изменилось, повторите просмотр');
            const data = rollback ? this.rollback() : values;
            check(data && LIVE.every(k => Object.hasOwn(data, k)), 'копия');
            return transition(() => replace(store, Object.fromEntries(LIVE.map(k => [k, data[k]])), rollback ? 'rollback' : 'import'));
        }
    };
}
