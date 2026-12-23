const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
const start = main.indexOf('// Vehicle selection and purchase');
const end = main.indexOf('function launchTrial(mode)', start);
assert.ok(start >= 0 && end > start);

function purchaseScreen(initialGems) {
    const saved = [], rewards = [], selected = [];
    const context = vm.createContext({
        gameView: {},
        window: {
            mechGemPrices: { mechDiy: 150, mechShield: 300, mechRocket: 600 },
            mechDescriptions: { mechDiy: { name: 'Штурмовой мех' }, mechShield: { name: 'Щитовой мех' }, mechRocket: { name: 'Ракетный мех' } }
        },
        unlockedTanks: ['normal'], gems: initialGems, tankGemPrices: { ice: 300 },
        tankDescriptions: { ice: { name: 'Ледяной танк' } },
        saveProgress: () => saved.push({ gems: context.gems, unlocked: [...context.unlockedTanks] }),
        updateCoinDisplay() {}, updateShopButtonStyles() {}, drawCharacterPreviews() {},
        showReward: (...args) => rewards.push(args), selectTank: type => selected.push(type), hideTankDetail() {}
    });
    vm.runInContext(main.slice(start, end), context);
    return { context, saved, rewards, selected,
        open: type => context.window.setCurrentTankDetail(type),
        click: () => context.selectOrBuyVehicle() };
}

for (const [type, name, price] of [
    ['mechDiy', 'Штурмовой мех', 150], ['mechShield', 'Щитовой мех', 300], ['mechRocket', 'Ракетный мех', 600]
]) {
    test(`${name}: confirmation, cancellation, purchase and selection`, () => {
        const screen = purchaseScreen(1000);
        screen.open(type); screen.click();
        assert.ok(screen.context.gameView.purchase.canBuy);
        assert.equal(screen.context.gameView.purchase.message, `Купить ${name} за ${price} гемов?`);
        screen.context.gameView.purchase = null;
        assert.equal(screen.context.gems, 1000);
        assert.deepEqual(screen.context.unlockedTanks, ['normal']);
        screen.click(); screen.context.gameView.purchase.confirm();
        assert.equal(screen.context.gems, 1000 - price);
        assert.deepEqual(screen.context.unlockedTanks, ['normal', type]);
        assert.deepEqual(screen.saved, [{ gems: 1000 - price, unlocked: ['normal', type] }]);
        assert.equal(screen.context.gameView.vehicleAction.owned, true);
        assert.equal(screen.rewards[0][3], type);
        screen.click();
        assert.deepEqual(screen.selected, [type]);
    });
}

test('insufficient gems do not purchase a mech', () => {
    const screen = purchaseScreen(149);
    screen.open('mechDiy'); screen.click();
    assert.equal(screen.context.gameView.purchase.title, 'Недостаточно гемов');
    assert.equal(screen.context.gameView.purchase.canBuy, false);
    assert.equal(screen.context.gems, 149);
    assert.deepEqual(screen.context.unlockedTanks, ['normal']);
    assert.equal(screen.saved.length, 0);
});

test('ordinary tank confirmation still uses the tank name', () => {
    const screen = purchaseScreen(300);
    screen.open('ice'); screen.click();
    assert.equal(screen.context.gameView.purchase.message, 'Купить Ледяной танк за 300 гемов?');
});
