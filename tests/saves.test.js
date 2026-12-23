const test = require('node:test');
const assert = require('node:assert/strict');
const Store = require('./save-store.cjs');
const fixtures = require('./fixtures/stage0.json');
const { PROFILE_SAVE_KEYS } = require('../src/saves.js');

test('unreadable saves require the exact raw file and current owner before reset', () => {
    for (const key of ['megare_profiles', 'tankUpgrades', 'me_maps']) {
        const store = new Store({ [key]: '{broken', unrelated: 'private', trophyChoice_5: 'a' });
        let recovery;
        assert.throws(() => store.open({ onUnreadable: actions => { recovery = actions; } }));
        const file = recovery.raw();
        assert.equal(JSON.parse(file).values[key], '{broken');
        assert.equal(JSON.parse(file).values.trophyChoice_5, 'a');
        assert.ok(!file.includes('private'));
        assert.throws(() => recovery.reset('{}'));
        store.setItem('tankCoins', '7');
        assert.throws(() => recovery.reset(file));
        store.removeItem('tankCoins');
        const stale = recovery;
        assert.throws(() => store.open({ onUnreadable: actions => { recovery = actions; } }));
        assert.throws(() => stale.reset(file));
        assert.equal(store.getItem(key), '{broken');
        assert.equal(store.getItem('megare_operation'), null);
        recovery.reset(file);
        assert.equal(store.getItem(key), null);
        assert.equal(store.getItem('unrelated'), 'private');
        store.open();
    }
});

test('flat migration runs twice and preserves historical choices, zero volume and inactive slots', () => {
    assert.equal(PROFILE_SAVE_KEYS.length, 24);
    for (const seed of [fixtures.fresh, fixtures.legacy, fixtures.historical, fixtures.profiles]) {
        const store = new Store(seed);
        const first = store.open().current();
        assert.deepEqual(store.open().current(), first);
        for (const [key, value] of Object.entries(seed)) {
            if (typeof value === 'string') assert.equal(store.getItem(key), value);
        }
    }
});

test('malformed or inaccessible storage is never treated as a first run', () => {
    for (const seed of [{megare_profiles:''}, {megare_profiles:'[]'}, {megare_profiles:'{'}, {tankUpgrades:'[]'},
        {me_maps:'null'}, {megare_activeProfile:'4'}, {tankCoins:''}, {settingEffects:'yes'}, {tankClaimedRewards:'null'}]) {
        const store = new Store(seed);
        assert.throws(() => store.open());
        for (const [key, raw] of Object.entries(seed)) assert.equal(store.getItem(key), raw);
    }
    const store = new Store(fixtures.profiles);
    store.getItem = () => { throw new Error('denied'); };
    assert.throws(() => store.open(), /denied/);
    assert.equal(store.log.length, 0);
});

test('deleting and reusing a slot revokes callbacks even with identical balances', () => {
    const store = new Store(fixtures.profiles);
    const a = store.open();
    const b = a.profiles()[1];
    assert.ok(a.activate([b], 0));
    const next = store.open();
    a.setItem('tankCoins', 99);
    assert.equal(next.getItem('tankCoins'), '200');
    assert.equal(next.getItem('tankSelected'), 'machinegun');
    next.setItem('secretLeagueVisible', true);
    next.close();
    next.setItem('secretLeagueVisible', false);
    assert.equal(store.open().getItem('secretLeagueVisible'), 'true');
});

for (const [label, fields] of Object.entries({
    upgrade: { tankParts: '50', tankUpgrades: '{"normal":{"hp":1}}' },
    shop: { tankCoins: '20', tankAvatarUnlocks: '["animated:lion"]', cosmeticShop: '{"period":1,"offers":[],"revealed":true}' },
    promo: { tankGems: '20', tankPromoUsed: '["used"]' },
    compensation: { pendingFreeContainers: '["alpha","alpha"]', megareAlphaRewardV2: 'true' },
    mastery: { tankRoadProgress: '{"normal":{"best":250,"claimed":[250]}}', tankCoins: '100' },
    container: { pendingFreeContainers: '[]', tankCoins: '400' },
    choice: { trophyChoice_1000: 'ice', tankUnlockedTanks: '["normal","ice"]', tankClaimedRewards: '[0,1,2]' }
})) test(label + ' survives failed save, retry and restart as one action', async () => {
    const store = new Store(fixtures.profiles);
    const writer = store.open();
    const original = writer.current();
    let once = true;
    store.afterWrite = key => {
        if (once && key === 'megare_profiles') { once = false; throw new Error('injected'); }
    };
    for (const [key, value] of Object.entries(fields)) writer.setItem(key, value);
    await Promise.resolve();
    assert.equal(store.getItem('megare_profiles'), original.megare_profiles);
    assert.equal(writer.activate(writer.profiles(), 1), false);
    assert.throws(() => writer.current());
    assert.ok(store.retry());
    const reopened = store.open();
    for (const [key, value] of Object.entries(fields)) assert.equal(reopened.getItem(key), value);
    assert.deepEqual(reopened.profiles()[1], JSON.parse(original.megare_profiles)[1]);
});

test('reset resumes after interruption and preserves unrelated keys', () => {
    const store = new Store({ ...fixtures.profiles, ...fixtures.historical, unrelated: 'stay' });
    const saves = store.open();
    saves.restore(saves.current(), saves.revision);
    const current = store.open();
    store.afterWrite = key => { if (key === 'megare_profiles') throw new Error('stop'); };
    assert.equal(current.reset(), false);
    store.afterWrite = null;
    assert.equal(store.open().profiles().length, 1);
    for (const key of ['me_maps','trophyChoice_1000','tankChromatic_ice','megare_operation','megare_snapshot1','megare_snapshot0'])
        assert.equal(store.getItem(key), null);
    assert.equal(store.getItem('unrelated'), 'stay');
});
