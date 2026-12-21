import { PROFILE_SAVE_KEYS, SETTINGS } from './saves.js';
import { removeNeutralMapData } from './map-validation.js';

export const MAX_BYTES = 2 * 1024 * 1024, MAX_MAPS = 256, MAX_NAME = 128;
const portable = PROFILE_SAVE_KEYS.filter(key => key !== 'tankDevUnlocked');
const containers = ['mini','bronze','legendary','glitch','mythic','omega','alpha','mechParts'];
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const number = n => Number.isSafeInteger(n) && n >= 0;
const name = v => typeof v === 'string' && v.trim() && v.length <= MAX_NAME;
const pick = (source, keys) => Object.fromEntries(keys.filter(k => Object.hasOwn(source, k)).map(k => [k, source[k]]));
const every = (value, fn) => object(value) && Object.entries(value).every(([key, item]) => fn(item, key));
const list = (value, fn) => Array.isArray(value) && value.every(fn) && new Set(value).size === value.length;

function check(ok, field) {
    if (!ok) throw new Error('Проверьте поле «' + field + '» в копии.');
}

function parse(raw, key) {
    try { return JSON.parse(raw); }
    catch { throw new Error('Ошибка JSON — ' + key); }
}

function validField(key, raw, catalog) {
    if (typeof raw !== 'string') return false;
    if (key === 'tankSelected') return catalog.vehicle(raw);
    if (key === 'playerTitle') return catalog.title(raw);
    if (key.endsWith('Visible') || key === 'megareAlphaRewardV2') return ['true','false'].includes(raw);
    if (/^tank(Coins|Tokens|Gems|Parts|Trophies)$/.test(key)) return /^\d+$/.test(raw) && number(Number(raw));
    const value = parse(raw, key);
    const vehicles = fn => every(value, (item, id) => catalog.vehicle(id) && fn(item));
    switch (key) {
        case 'tankUnlockedTanks': return list(value, catalog.vehicle) && value.includes('normal');
        case 'tankTrophiesData': return vehicles(number);
        case 'tankClaimedRewards': return list(value, n => number(n) && n < catalog.rewardCount);
        case 'tankUpgrades': return vehicles(stats => every(stats, (n, stat) =>
            ['hp','spd','dmg','energy'].includes(stat) && number(n) && n <= 3));
        case 'tankPromoUsed': return list(value, name);
        case 'tankSelectedAvatars': return vehicles(id => typeof id === 'string' && catalog.avatar(id));
        case 'tankAvatarUnlocks': return list(value, id => typeof id === 'string' && catalog.avatar(id));
        case 'tankBackgroundUnlocks': return list(value, id => typeof id === 'string' && catalog.background(id));
        case 'playerTitleUnlocks': return list(value, id => typeof id === 'string' && catalog.title(id));
        case 'pendingFreeContainers': return Array.isArray(value) && value.every(item =>
            typeof item === 'string' ? containers.includes(item) : object(item) && containers.includes(item.type) &&
            typeof item.leagueColor === 'string' && /^#[a-f0-9]{6}$/i.test(item.leagueColor));
        case 'tankRoadProgress': return vehicles(entry => object(entry) && number(entry.best) &&
            list(entry.claimed, step => number(step) && step >= 250 && step <= Math.min(10000, entry.best) && step % 250 === 0));
        case 'achievementData': return every(value, (items, group) => {
            if (group === 'totalWins') return number(items);
            if (group === 'tankWins') return every(items, (wins, id) => catalog.vehicle(id) && number(wins));
            return ['completed','claimed'].includes(group) &&
                every(items, (flag, id) => catalog.achievement(id) && typeof flag === 'boolean');
        });
        case 'cosmeticShop': return object(value) && number(value.period) && Array.isArray(value.offers) &&
            value.offers.length <= 8 && typeof value.revealed === 'boolean' &&
            (value.revealedCount === undefined || number(value.revealedCount) && value.revealedCount <= 8) &&
            value.offers.every(offer => offer === null || object(offer) && typeof offer.type === 'string' &&
                Object.hasOwn(catalog.offers, offer.type) && catalog.offers[offer.type].includes(offer.id) &&
                number(offer.price) && typeof offer.purchased === 'boolean' &&
                (offer.basePrice === undefined || number(offer.basePrice)) &&
                (offer.discount === undefined || [0,50,80,100].includes(offer.discount)));
        default: return false;
    }
}

function profile(input, catalog) {
    check(object(input) && object(input.data) && name(input.name), 'профиль');
    if ('createdAt' in input) check(number(input.createdAt), 'createdAt');
    if ('avatar' in input) check(typeof input.avatar === 'string' && catalog.avatar(input.avatar), 'avatar');
    if ('background' in input) check(typeof input.background === 'string' && catalog.background(input.background), 'background');
    const data = pick(input.data, portable);
    for (const [key, raw] of Object.entries(data)) check(validField(key, raw, catalog), key);
    check(JSON.parse(data.tankUnlockedTanks ?? '["normal"]').includes(data.tankSelected ?? 'normal'), 'tankSelected');
    return { ...pick(input, ['name','avatar','background','createdAt']), data };
}

function validate(file, catalog) {
    check(object(file) && file.format === 'MEGARE', 'формат MEGARE');
    if (file.schemaVersion !== 1) throw new Error('Неподдерживаемая версия резервной копии.');
    check(name(file.sourceBuild) && typeof file.exportedAt === 'string' && Number.isFinite(Date.parse(file.exportedAt)), 'версия и дата');
    check(Array.isArray(file.profiles) && number(file.activeProfile) && file.activeProfile < file.profiles.length, 'activeProfile');
    const profiles = file.profiles.map(item => profile(item, catalog));
    check(object(file.settings), 'настройки');
    const settings = pick(file.settings, SETTINGS);
    for (const [key, value] of Object.entries(settings)) {
        check(typeof value === 'string' && (key === 'settingMusicVolume' ?
            /^(0(\.\d+)?|1(\.0+)?)$/.test(value) : ['true','false'].includes(value)), key);
    }
    check(Array.isArray(file.maps) && file.maps.length <= MAX_MAPS, 'карты (до 256)');
    const maps = Object.create(null);
    for (const pair of file.maps) {
        check(Array.isArray(pair) && pair.length === 2, 'карта');
        const [key, data] = pair;
        check(name(key) && !Object.hasOwn(maps, key) && key === data?.name, 'имя карты (до 128 символов, без повторов)');
        check(data.savedAt === undefined || number(data.savedAt), 'savedAt');
        const clean = removeNeutralMapData(data);
        const error = catalog.validateMap(clean);
        if (error) throw new Error('Карта «' + key + '» — ' + error);
        maps[key] = clean;
    }
    return {
        format: 'MEGARE', schemaVersion: 1, sourceBuild: file.sourceBuild, exportedAt: file.exportedAt,
        profiles, activeProfile: file.activeProfile, settings, maps: Object.entries(maps)
    };
}

function size(bytes) {
    if (bytes > MAX_BYTES) throw new Error('Размер копии превышает 2 МиБ.');
}

export function exportBackup(values, catalog, build) {
    const file = validate({
        format: 'MEGARE', schemaVersion: 1, sourceBuild: build, exportedAt: new Date().toISOString(),
        profiles: JSON.parse(values.megare_profiles), activeProfile: Number(values.megare_activeProfile),
        settings: Object.fromEntries(SETTINGS.filter(k => values[k] !== null).map(k => [k, values[k]])),
        maps: Object.entries(JSON.parse(values.me_maps ?? '{}'))
    }, catalog);
    const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
    size(blob.size);
    return blob;
}

export async function readBackup(blob, catalog) {
    size(blob.size);
    const file = validate(parse(await blob.text(), 'файл'), catalog);
    const active = file.profiles[file.activeProfile].data;
    return {
        megare_profiles: JSON.stringify(file.profiles), megare_activeProfile: String(file.activeProfile),
        me_maps: JSON.stringify(Object.fromEntries(file.maps)),
        ...Object.fromEntries(PROFILE_SAVE_KEYS.map(k => [k, active[k] ?? null])),
        ...Object.fromEntries(SETTINGS.map(k => [k, file.settings[k] ?? null]))
    };
}
