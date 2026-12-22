const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = fs.readFileSync('src/tank-road.js', 'utf8');
function game(initial = {}) {
    const data = { ...initial };
    const storage = { getItem: key => Object.hasOwn(data, key) ? data[key] : null, setItem: (key, value) => { data[key] = String(value); } };
    const elements = [];
    function element(tag) {
        const queries = {};
        const node = { tag, children: [], style: { setProperty(name, value) { this[name] = value; } }, dataset: {}, classList: { add() {} }, appendChild(child) { this.children.push(child); }, remove() { this.removed = true; }, addEventListener() {}, focus() {},
            querySelector(selector) { return queries[selector] ||= element(selector); },
            getContext() { return { fillRect() {}, beginPath() {}, arc() {}, stroke() {}, fillText() {} }; },
            toDataURL() { return 'data:image/png;base64,test'; } };
        elements.push(node); return node;
    }
    const document = { createElement: element, getElementById: id => elements.findLast(node => node.id === id && !node.removed) || null, body: element('body'), addEventListener() {}, removeEventListener() {} };
    const ctx = vm.createContext({ gameView: {}, gameStorage: storage, document, console, window: { TANK_ATMOSPHERIC_TITLES: {}, saveActiveProfile() {} },
        _getUnlockedTitles: () => JSON.parse(storage.getItem('playerTitleUnlocks') || '[]'),
        getTankTrophies: type => JSON.parse(storage.getItem('tankTrophiesData') || '{}')[type] || 0,
        _unlockAvatar: id => { let list = JSON.parse(storage.getItem('tankAvatarUnlocks') || '[]'); if (!list.includes(id)) list.push(id); storage.setItem('tankAvatarUnlocks', JSON.stringify(list)); },
        saveProgress() {}, updateCoinDisplay() {}, drawTankOn() {}, coins: 0, gems: 0, parts: 0 });
    vm.runInContext(code, ctx);
    return { ctx, data, storage, elements };
}
test('league reveal keeps its color through both windows and finishes once', () => {
    const { ctx: { window, gameView } } = game();
    let done = 0;
    window.showProgressionRewards([
        { title: 'Иконка', label: 'Лига', art: '', leagueColor: '#c35b70' },
        { title: 'Фон', label: 'Лига', art: '', leagueColor: '#c35b70' }
    ], () => { done++; });
    assert.equal(gameView.reveal.leagueColor, '#c35b70');
    gameView.reveal.next();
    assert.equal(gameView.reveal.leagueColor, '#c35b70');
    const next = gameView.reveal.next;
    next();
    next();
    assert.equal(gameView.reveal, null);
    assert.equal(done, 1);
});
test('container reward reveal has no profile-added message', () => {
    const { ctx } = game();
    ctx.window.showProgressionRewards([{ title: 'Ящик', label: 'Контейнер', art: '', leagueColor: '#9eacb5', hint: '' }]);
    assert.equal(ctx.gameView.reveal.hint, '');
});
test('vehicle road can be reopened without losing progress', () => {
    const { ctx, elements } = game({ tankTrophiesData: '{"normal":1000}' });
    ctx.window.showRankModal('normal');
    assert.equal(ctx.gameView.road.rows.length, 40);
    ctx.gameView.road = null;
    ctx.window.showRankModal('normal');
    assert.equal(ctx.gameView.road.best, 1000);
    assert.equal(JSON.parse(ctx.gameStorage.getItem('tankRoadProgress')).normal.best, 1000);
});
test('vehicle milestones unlock distinct titles and keep the best score after losses and reload', () => {
    const { ctx, storage, data } = game({ tankTrophiesData: JSON.stringify({ ice: 2500 }) });
    let unlocked = JSON.parse(storage.getItem('playerTitleUnlocks'));
    assert.deepEqual(unlocked, ['tank-title:ice:1000', 'tank-title:ice:2500']);
    assert.notEqual(ctx.window.getTankRoadTitle(unlocked[0]).name, ctx.window.getTankRoadTitle(unlocked[1]).name);
    ctx.window.recordTankRoadProgress('ice', 10000);
    ctx.window.recordTankRoadProgress('ice', 5);
    assert.equal(JSON.parse(storage.getItem('tankRoadProgress')).ice.best, 10000);
    assert.equal(JSON.parse(storage.getItem('playerTitleUnlocks')).length, 4);
    const reloaded = game(data);
    assert.equal(JSON.parse(reloaded.storage.getItem('tankRoadProgress')).ice.best, 10000);
    assert.equal(JSON.parse(reloaded.storage.getItem('playerTitleUnlocks')).length, 4);
});
test('resources show one modal and milestone rewards show resource then title without double grants', () => {
    const { ctx, elements } = game({ tankTrophiesData: '{"normal":1000}' });
    ctx.window.showRankModal('normal');
    const { gameView } = ctx;
    const claim = gameView.road.claim;
    claim(1000);
    assert.equal(ctx.gems, 20);
    assert.match(gameView.reveal.label, /20/);
    gameView.reveal.next();
    assert.equal(gameView.reveal.label, ctx.window.getTankRoadTitle('tank-title:normal:1000').name);
    gameView.reveal.next();
    assert.equal(gameView.reveal, null);
    assert.ok(gameView.road.rows.find(row => row.step === 1000).claimed);
    claim(1000);
    assert.equal(ctx.gems, 20);
    claim(250);
    assert.match(gameView.reveal.label, /100/);
    gameView.reveal.next();
    assert.equal(gameView.reveal, null);
});
test('different profile data keep separate vehicle roads and legacy titles', () => {
    const a = game({ tankTrophiesData: '{"fire":5000}', playerTitleUnlocks: '["fire"]' });
    const b = game({ tankTrophiesData: '{"ice":1000}' });
    assert.ok(JSON.parse(a.storage.getItem('playerTitleUnlocks')).includes('fire'));
    assert.ok(!JSON.parse(b.storage.getItem('playerTitleUnlocks')).includes('tank-title:fire:5000'));
    assert.equal(a.ctx.window.getTankRoadTitle('tank-title:fire:5000').threshold, 5000);
    assert.equal(a.ctx.window.getTankRoadTitle('tank-title:fire:9999'), null);
});
