const test = require('node:test');
const assert = require('node:assert/strict');
const Store = require('./save-store.cjs');
const { MAX_BYTES, MAX_MAPS, MAX_NAME, exportBackup, readBackup } = require('../src/backup.js');
const { RESERVE } = require('../src/saves.js');
const { validateMegData } = require('../src/map-validation.js');
const fixtures = require('./fixtures/stage0.json');
const { defaultBindings, readKeyBindings, assignBinding, combatAction } = require('../src/key-bindings.js');
const { createStickLayouts, readStickLayout } = require('../src/ui/stick-layout.js');
const catalog = {
    vehicle: id => ['normal','ice','machinegun'].includes(id),
    background: id => ['forest','arctic'].includes(id),
    avatar: id => ['🎮','🎯'].includes(id),
    rewardCount: 100, offers: {},
    validateMap: data => validateMegData(data, {
        MEG_VERSION: 1, BIOMES: ['snow'], OBJ_TYPES: { wall: {}, player: {}, enemy: {} },
        MAX_OBJECTS: 750, MAX_ENEMIES: 75, MAX_ALLIES: 50, draft: true,
        validateCustomMapTriggers: rules => rules.length ? 'unexpected trigger' : null
    })
};
const blob = obj => new Blob([JSON.stringify(obj)]);
const encode = values => exportBackup(values, catalog, 'test');
const incoming = async name => {
    const store = new Store({ tankCoins: String(name.charCodeAt(0)) });
    const file = JSON.parse(await encode(store.open().current()).text());
    file.profiles[0].name = name;
    return readBackup(blob(file), catalog);
};

test('round trip keeps inactive slots, queue order and maps, filters service and local fields', async () => {
    const store = new Store({ ...fixtures.profiles, unrelated: 'x', trophyChoice_1000: 'ice' });
    const session = store.open();
    session.setItem('tankDevUnlocked', true);
    const bindings = JSON.stringify({ ...defaultBindings, KeyW: 'KeyI', turretSingle: true, secondary: { Space: 'MouseLeft' } });
    session.setItem('settingKeyBindings', bindings);
    session.setItem('settingScreenShake', 'strong');
    session.setItem('settingFullscreen', true);
    const stickLayout = JSON.stringify({ move: { x: 0.1, y: 0.2 }, attack: { x: 0.8, y: 0.7 }, ability: { x: 0.9, y: 0.4 } });
    session.setItem('settingStickLayout', stickLayout);
    const file = JSON.parse(await encode(session.current()).text());
    assert.doesNotMatch(JSON.stringify(file), /megare_generation|tankDevUnlocked|unrelated|trophyChoice/);
    Object.assign(file.profiles[0].data, { tankDevUnlocked: 'true', tankChromatic_ice: 'true' });
    file.maps.push(['Legacy', fixtures.legacyMap]);
    for (const key of ['constructor','__proto__','x'.repeat(32) + ' (импорт 2)','x'.repeat(MAX_NAME)])
        file.maps.push([key, { v: 1, name: key, objects: [] }]);
    const values = await readBackup(blob(file), catalog);
    assert.equal(values.settingMusicVolume, '0');
    assert.equal(values.settingKeyBindings, bindings);
    const legacyBindings = { ...defaultBindings, ArrowRight: 'KeyL', turretSingle: true };
    delete legacyBindings.TurretClockwise;
    const migrated = readKeyBindings(JSON.stringify(legacyBindings));
    assert.equal(migrated.TurretClockwise, 'MouseWheel');
    assert.equal(migrated.ArrowRight, 'KeyL');
    const wheelBindings = { ...readKeyBindings(null), secondary: {} };
    assignBinding(wheelBindings, 'Space', 2, 'MouseWheel');
    const storedWheelBindings = readKeyBindings(JSON.stringify(wheelBindings));
    assert.equal(storedWheelBindings.TurretClockwise, null);
    assert.equal(combatAction(storedWheelBindings, 'MouseWheel'), 'Space');
    assert.equal(combatAction(storedWheelBindings, 'Space'), 'Space');
    assert.equal(values.settingScreenShake, 'strong');
    assert.equal(values.settingFullscreen, 'true');
    assert.equal(values.settingStickLayout, stickLayout);
    const legacyLayout = JSON.parse(stickLayout);
    const migratedLayout = readStickLayout(stickLayout);
    assert.equal(migratedLayout.mode, 'common');
    assert.deepEqual(migratedLayout.withAbility, legacyLayout);
    assert.deepEqual(migratedLayout.withoutAbility, legacyLayout);
    const separate = createStickLayouts(legacyLayout);
    separate.mode = 'separate';
    separate.withoutAbility.move.x = 0.6;
    assert.equal(readStickLayout(JSON.stringify(separate)).withoutAbility.move.x, 0.6);
    assert.equal(readStickLayout(JSON.stringify(separate)).withAbility.move.x, 0.1);
    session.setItem('settingMobile', 'true');
    session.setItem('settingMobile', 'false');
    session.flush();
    assert.equal(session.getItem('settingStickLayout'), stickLayout);
    assert.equal(values.tankDevUnlocked, null);
    assert.equal(values.pendingFreeContainers, fixtures.profiles.megare_profiles[0].data.pendingFreeContainers);
    assert.deepEqual(JSON.parse(values.me_maps).Legacy.triggers, []);
    assert.equal(JSON.parse(values.me_maps).__proto__.v, 1);
    assert.ok(session.restore(values, session.revision));
    const restored = store.open();
    assert.equal(restored.getItem('settingStickLayout'), stickLayout);
    assert.equal(restored.getItem('settingFullscreen'), 'true');
    assert.equal(restored.profiles()[1].data.tankSelected, 'machinegun');
    assert.equal(store.getItem('trophyChoice_1000'), 'ice');
    assert.equal(store.getItem('tankChromatic_ice'), null);
    assert.deepEqual(await readBackup(encode(restored.current()), catalog), values);
});

test('invalid final fields, item IDs and conflicting names reject the entire preview without writes', async () => {
    const store = new Store(fixtures.profiles);
    const session = store.open();
    const raw = await encode(session.current()).text();
    const count = store.log.length;
    for (const change of [
        f => f.schemaVersion++, f => f.activeProfile = -1, f => f.settings.settingMusicVolume = '2',
        f => f.settings.settingKeyBindings = JSON.stringify({ ...defaultBindings, KeyW: 'KeyS' }),
        f => f.settings.settingScreenShake = 'invalid',
        f => f.settings.settingStickLayout = '{"move":{"x":2,"y":0}}',
        f => f.settings.settingStickLayout = JSON.stringify({ ...createStickLayouts(), mode: 'invalid' }),
        f => f.settings.settingKeyBindings = JSON.stringify({ ...defaultBindings, turretSingle: 'yes' }),
        f => f.profiles.at(-1).data.tankCoins = '-1', f => f.profiles.at(-1).data.tankSelected = 'ice',
        f => f.profiles[0].data.tankUpgrades = '{"unknown":{"hp":1}}', f => f.profiles[0].data.tankClaimedRewards = '[900]',
        f => f.profiles[0].data.pendingFreeContainers = '["unknown"]', f => f.profiles[0].data.tankRoadProgress = '{',
        f => f.maps.push(f.maps[0]), f => f.maps[0][1].name = 'bad',
        f => f.maps.push(['x'.repeat(MAX_NAME + 1), {name:'x'.repeat(MAX_NAME + 1), v:1, objects:[]}]),
        f => f.maps[0][1].terrainType = 'missing', f => f.maps[0][1].objects.push({type:'constructor'})
    ]) {
        const file = JSON.parse(raw);
        change(file);
        await assert.rejects(readBackup(blob(file), catalog));
    }
    assert.equal(store.log.length, count);
    const stale = session.revision;
    session.setItem('tankCoins', 250);
    assert.throws(() => session.current({ preview: true }), /несохранённые/);
    assert.equal(store.log.length, count);
    assert.throws(() => session.restore(session.current(), stale), /изменилось/);
});

test('UTF-8 file limits, map count and ordinary save reserve cover large map collections', async t => {
    const session = new Store(fixtures.profiles).open();
    const file = JSON.parse(await encode(session.current()).text());
    const pair = i => [String(i), { v:1, name:String(i), objects:[] }];
    file.maps = Array.from({length:MAX_MAPS}, (_, i) => pair(i));
    await readBackup(blob(file), catalog);
    file.maps.push(pair(MAX_MAPS));
    await assert.rejects(readBackup(blob(file), catalog));
    file.maps = Array.from({length:32}, (_, i) => pair(i));
    for (const [,map] of file.maps) map.objects = Array.from({length:750}, (_, i) =>
        ({type:'wall', x:i % 30 * 25, y:Math.floor(i/30)*25, w:20, h:20}));
    const large = blob(file);
    t.diagnostic('2 profiles and 32 full maps: ' + large.size + ' bytes, one map: ' + blob(file.maps[0]).size);
    assert.ok(blob(file.maps[0]).size < RESERVE);
    for (const n of [MAX_BYTES - 1, MAX_BYTES]) await readBackup(new Blob([large,' '.repeat(n-large.size)]), catalog);
    await assert.rejects(readBackup({size:MAX_BYTES+1, text:()=>assert.fail('read before size check')},catalog), /МиБ/);
    const live = await readBackup(large, catalog);
    const maps = JSON.parse(live.me_maps);
    for (let i=32; i<72; i++) maps[i] = {...maps[0], name:String(i)};
    assert.throws(() => encode({...live, me_maps:JSON.stringify(maps)}), /МиБ/);
});

test('restart twice after each persisted import or rollback step respects the single commit point', async () => {
    const a = await incoming('A'), b = await incoming('B'), c = await incoming('C');
    for (const rollback of [false, true]) {
        const store = new Store();
        const first = store.open();
        first.restore(a, 0);
        store.open().restore(b, 0);
        const writer = store.open();
        const images = [];
        store.afterWrite = key => images.push([key, Object.fromEntries(store.data)]);
        assert.ok(writer.restore(c, 0, rollback));
        let committed = false;
        for (const [key, image] of images) {
            if (key === 'megare_operation' && JSON.parse(image[key]).pending === undefined) committed = true;
            const reboot = new Store(image);
            for (let i = 0; i < 2; i++) {
                const next = reboot.open();
                assert.equal(next.profiles()[0].name, committed ? rollback ? 'A' : 'C' : 'B', key);
                assert.equal(next.rollback().tankCoins, committed && !rollback ? b.tankCoins : a.tankCoins, key);
            }
        }
        assert.ok(committed);
        writer.setItem('tankCoins', '999');
        assert.notEqual(store.getItem('tankCoins'), '999');
    }
});

test('quota failure leaves B and rollback A, successful C reserves room for a purchase and map', async () => {
    const store = new Store({unrelated:'x'.repeat(3000)});
    const a = await incoming('A'), b = await incoming('B'), c = await incoming('C');
    store.open().restore(a, 0);
    store.open().restore(b, 0);
    const writer = store.open();
    store.limit = store.size + RESERVE - 1;
    assert.equal(writer.restore(c, 0), false);
    assert.equal(store.error.name, 'QuotaExceededError');
    const restored = store.open();
    assert.equal(restored.getItem('tankCoins'), b.tankCoins);
    assert.equal(restored.rollback().tankCoins, a.tankCoins);
    store.limit += 2000;
    assert.ok(restored.restore(c, 0));
    const session = store.open();
    session.setItem('tankCoins', 5);
    session.setItem('tankUnlockedTanks', '["normal","ice"]');
    session.setItem('me_maps', JSON.stringify({Draft:{v:1,name:'Draft',objects:[],customWinMsg:'x'.repeat(4000)}}));
    assert.ok(session.flush());
    const reopened = store.open();
    assert.equal(reopened.getItem('tankCoins'), '5');
    assert.equal(reopened.rollback().tankCoins, b.tankCoins);
});

test('damaged pending snapshot blocks startup until confirmed recovery from the retained copy', async () => {
    const store = new Store();
    store.open().restore(await incoming('B'), 0);
    const session = store.open();
    store.afterWrite = key => { if (key === 'megare_operation') throw new Error('stop'); };
    assert.equal(session.restore(await incoming('C'), 0), false);
    store.afterWrite = null;
    const state = store.getItem('megare_operation');
    const key = 'megare_snapshot' + JSON.parse(state).pending;
    store.setItem(key, store.getItem(key).replace('B','X'));
    assert.throws(() => store.open(), /сумма/);
    assert.equal(store.getItem('megare_operation'), state);
    assert.equal(store.open({manual:true}).profiles()[0].name, 'Игрок 1');
});

test('fail each storage mutation and verification read during replacement without losing either generation', async () => {
    const a = await incoming('A'), b = await incoming('B'), c = await incoming('C');
    const original = new Store();
    original.open().restore(a, 0);
    original.open().restore(b, 0);
    const seed = Object.fromEntries(original.data);
    // Include a removed key and a new setting, as well as a changed profile.
    seed.settingMobile = 'true';
    c.settingEffects = 'false';
    let count = 0;
    for (let stop = 0; stop <= count; stop++) {
        const store = new Store(seed);
        const writer = store.open();
        let operation = 0, committed = false;
        for (const method of ['getItem', 'setItem', 'removeItem']) {
            const real = store[method].bind(store);
            store[method] = (key, value) => {
                if (++operation === stop) throw new DOMException('injected', method === 'getItem' ? 'SecurityError' : 'QuotaExceededError');
                const result = real(key, value);
                if (method === 'setItem' && key === 'megare_operation' && !('pending' in JSON.parse(value))) committed = true;
                return result;
            };
        }
        assert.equal(writer.restore(c, 0), stop === 0);
        if (stop === 0) count = operation;
        const reboot = new Store(Object.fromEntries(store.data));
        for (let n = 0; n < 2; n++) {
            const session = reboot.open();
            assert.equal(session.profiles()[0].name, committed ? 'C' : 'B');
            assert.equal(session.getItem('settingMobile'), committed ? null : 'true');
            assert.equal(session.getItem('settingEffects'), committed ? 'false' : null);
            assert.equal(session.rollback().tankCoins, committed ? b.tankCoins : a.tankCoins);
        }
    }
    assert.ok(count > 50);
});
