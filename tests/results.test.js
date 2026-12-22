const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { resultDeltas } = require('../src/results.js');
const source = fs.readFileSync('src/win-lose.js', 'utf8');

test('speed precedes health and both thresholds are strict', () => {
    const ctx = { gameStartTime: 1, playerMaxHpAtStart: 100, tank: {}, Date: {} };
    vm.runInNewContext(source.slice(source.indexOf('function determineOutcomeType'), source.indexOf('// Message library')), ctx);
    for (const [mode, limit] of [['single', 30000], ['bossfight', 90000]]) {
        ctx.currentMode = mode;
        for (const [duration, hp, kind] of [[limit - 1, 100, 'fast'], [limit, 100, 'hard'],
            [limit, 101, 'hard'], [limit, 71, 'crushing'], [limit, 70, 'normal']]) {
            ctx.Date.now = () => duration + 1;
            ctx.tank.hp = hp;
            assert.equal(ctx.determineOutcomeType(true), kind);
        }
    }
});

test('team loss protects each balance independently', () => {
    const loss = (total, personal) => resultDeltas({ won: false, rewards: { loss: 3 }, total, personal, floor: 100 });
    assert.deepEqual(loss(110, 8), { total: -3, personal: -3, tokens: 0 });
    assert.deepEqual(loss(101, 8), { total: -1, personal: -3, tokens: 0 });
    assert.deepEqual(loss(110, 1), { total: -3, personal: -1, tokens: 0 });
    assert.equal(loss(100, 0).total, 0);
});
