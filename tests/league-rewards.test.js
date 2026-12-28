const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const main = fs.readFileSync('src/main.js', 'utf8');
const leagueCode = fs.readFileSync('src/league-rewards.js', 'utf8');
function game(count, oldClaim = false) {
    const data = {};
    const context = vm.createContext({ trophies: count, claimedRewards: [], containerQueue: [], PROFILE_BACKGROUNDS: {},
        gameStorage: { getItem: key => data[key] ?? null, setItem: (key, value) => { data[key] = String(value); } },
        document: { createElement: () => ({}), head: { appendChild() {} } },
        _getBackgroundUnlocks: () => JSON.parse(data.tankBackgroundUnlocks || '[]'),
        _unlockAvatar(id) { const list = JSON.parse(data.tankAvatarUnlocks || '[]'); if (!list.includes(id)) list.push(id); data.tankAvatarUnlocks = JSON.stringify(list); },
        saveProgress() {}, updateCoinDisplay() {}, generateTrophyRoad() {},
        showProgressionRewards(items) { context.shown = items; },
        gameEmblemImage: (_, index) => 'data:image/webp,' + index,
        leagueBackgroundImage: index => 'data:image/webp,background' + index });
    vm.runInContext('window = globalThis', context);
    vm.runInContext(fs.readFileSync('src/progression-art.js', 'utf8'), context);
    vm.runInContext(main.slice(main.indexOf('const trophyRoadRewards = ['), main.indexOf('// Unlocked tanks list')), context);
    if (oldClaim) vm.runInContext('claimedRewards.push(trophyRoadRewards.findIndex(r => r.trophies === 10000 && r.level === "alpha"))', context);
    vm.runInContext(leagueCode, context);
    vm.runInContext(main.slice(main.indexOf('function claimTrophyReward(index)'), main.indexOf('// Simple notification system')), context);
    return { context, data };
}
test('league cosmetics are claimed once, stored in existing unlocks, and show two windows', () => {
    const { context, data } = game(100);
    const legacySlot = vm.runInContext('trophyRoadRewards.findIndex(r => r.retired && r.trophies === 100)', context);
    context.claimTrophyReward(legacySlot);
    assert.equal(context.claimedRewards.length, 0);
    const noviceSlot = vm.runInContext('trophyRoadRewards.findIndex(r => r.leagueId === 12)', context);
    context.claimTrophyReward(noviceSlot);
    assert.deepEqual(JSON.parse(data.tankAvatarUnlocks), ['league:12']);
    assert.deepEqual(JSON.parse(data.tankBackgroundUnlocks), ['league-12']);
    assert.equal(context.shown.length, 2);
    assert.ok(context.shown.every(item => item.leagueColor === undefined));
    assert.equal(context.shown[1].background, true);
    context.shown = null;
    context.claimTrophyReward(noviceSlot);
    assert.equal(context.shown, null);
    assert.equal(context.UNIQUE_LEAGUE_BACKGROUNDS.length, 15);
    assert.equal(context.leagueAvatarMarkup('league:1', 64), context.leagueInsignia({}, 1, 64));
    assert.match(context.leagueAvatarMarkup('league:7', 64), /data:image\/webp,7/);
    assert.equal(context.PROFILE_BACKGROUNDS['league-7'], 'Титановая Лига');
    assert.equal(context.shown, null);
});
test('secret cosmetics cannot be claimed on discovery and old alpha compensation runs once', () => {
    const { context, data } = game(20000, true);
    assert.equal(context.containerQueue.length, 2);
    vm.runInContext(leagueCode, context);
    assert.equal(context.containerQueue.length, 2);
    vm.runInContext('claimTrophyReward(trophyRoadRewards.findIndex(r => r.type === "league" && r.trophies === 50000))', context);
    assert.equal(data.tankAvatarUnlocks, undefined);
    context.trophies = 50000;
    vm.runInContext('claimTrophyReward(trophyRoadRewards.findIndex(r => r.type === "league" && r.trophies === 50000))', context);
    assert.deepEqual(JSON.parse(data.tankAvatarUnlocks), ['league:11']);
    vm.runInContext('claimTrophyReward(trophyRoadRewards.findIndex(r => r.leagueId === 15))', context);
    assert.deepEqual(JSON.parse(data.tankAvatarUnlocks), ['league:11']);
    context.trophies = 100000;
    vm.runInContext('claimTrophyReward(trophyRoadRewards.findIndex(r => r.leagueId === 15))', context);
    assert.deepEqual(JSON.parse(data.tankAvatarUnlocks), ['league:11', 'league:15']);
    assert.deepEqual(JSON.parse(data.tankBackgroundUnlocks), ['league-11', 'league-15']);
});
