const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'terrain.js'), 'utf8');
function terrain(type = 'forest') {
    const context = { window: { currentTerrain: type } };
    vm.runInNewContext(source, context);
    return context.window.GameTerrain;
}

test('disabled particle effects hide weather and stop driving particles without changing movement', () => {
    let paintCalls = 0;
    const paint = new Proxy({}, { get: (_target, name) => {
        if (name === 'save' || name === 'restore') return () => {};
        return () => { paintCalls++; };
    } });
    const context = { window: { currentTerrain: 'rain', effectsEnabled: true } };
    vm.runInNewContext(source, context);
    const t = context.window.GameTerrain;
    const player = { x: 0, y: 0, w: 38, h: 38, alive: true };
    t.updateMovement(player, [], [], 'normal');
    for (let tick = 0; tick < 10; tick++) { player.x += 3; t.updateMovement(player, [], [], 'normal'); }
    assert.ok(t.movementStats().particles > 0);
    const angle = t.getMotion(player).angle;
    context.window.effectsEnabled = false;
    for (const biome of ['rain', 'snow', 'desert', 'lava']) {
        t.drawAtmosphere(paint, { width: 800, height: 600 }, player, 0, 0, [], 100, biome);
        assert.equal(paintCalls, 0, biome + ' weather particles must be hidden');
    }
    for (let tick = 0; tick < 10; tick++) { player.x += 3; t.updateMovement(player, [], [], 'normal'); }
    assert.equal(t.movementStats().particles, 0);
    assert.ok(t.movementStats().marks > 0, 'ordinary ground tracks remain visible');
    assert.equal(player.x, 60);
    assert.equal(t.getMotion(player).angle, angle);
    assert.equal(t.speedFactor(), 0.95, 'rain movement penalty is independent of particles');
    context.window.effectsEnabled = true;
    for (let tick = 0; tick < 6; tick++) { player.x += 3; t.updateMovement(player, [], [], 'normal'); }
    assert.ok(t.movementStats().particles > 0, 'driving particles resume after enabling effects');
});

test('terrain penalties apply only to swamp and rain', () => {
    const t = terrain();
    for (const type of ['forest', 'snow', 'desert', 'night']) {
        assert.equal(t.speedFactor(type), 1);
        assert.equal(t.reloadFactor(type), 1);
    }
    assert.equal(t.speedFactor('swamp'), 0.9);
    assert.equal(t.reloadFactor('swamp'), 1);
    assert.equal(t.speedFactor('rain'), 0.95);
    assert.ok(Math.abs(t.reloadFactor('rain') - 1 / 1.05) < 1e-12);
    assert.equal(t.normalize('unknown'), 'forest');
});

test('rain and swamp water darkens with local oil volume and clears between battles', () => {
    for (const type of ['rain', 'swamp']) {
        const paint = new Proxy({}, { get: (_target, name) => name === 'createLinearGradient' || name === 'createRadialGradient'
            ? () => ({ addColorStop() {} }) : () => {} });
        const context = { window: { currentTerrain: type, effectsEnabled: true },
            document: { createElement: () => ({ getContext: () => paint }) } };
        vm.runInNewContext(source, context);
        const t = context.window.GameTerrain;
        let point;
        for (let y = 0; y < 768 && !point; y += 8) for (let x = 0; x < 768; x += 8) {
            if (t.addOilToWater(x, y, 0)) { point = { x, y }; break; }
        }
        assert.ok(point, type + ' should contain detectable water');
        const alpha = [], stack = [];
        const output = new Proxy({ globalAlpha: 1 }, { get(target, name) {
            if (name === 'createPattern') return () => ({});
            if (name === 'save') return () => stack.push({ ...target });
            if (name === 'restore') return () => Object.assign(target, stack.pop());
            if (name === 'fill') return () => { if (target.fillStyle === '#030807') alpha.push(target.globalAlpha); };
            if (name in target) return target[name];
            return () => {};
        } });
        const draw = () => { alpha.length = 0; t.drawGround(output, -100, -100, 1700, 1000); return [...alpha]; };
        assert.equal(draw().length, 0);
        assert.equal(t.addOilToWater(point.x, point.y, 12), true);
        const first = draw();
        t.addOilToWater(point.x, point.y, 100);
        const more = draw();
        assert.equal(first.length, 1);
        assert.ok(first[0] < 0.15, 'a small leak darkens water gradually');
        assert.ok(more[0] > first[0]);
        t.addOilToWater(point.x + 768, point.y, 12);
        assert.equal(draw().length, 2, 'repeated terrain tiles have separate contamination');
        t.resetBattle();
        assert.equal(draw().length, 0);
        context.window.currentTerrain = 'forest';
        assert.equal(t.addOilToWater(point.x, point.y, 100), false);
    }
});

test('random terrain skips the removed tropics and dedicated night and lava arenas', () => {
    const types = ['forest', 'snow', 'desert', 'swamp', 'rain', 'coast', 'steppe', 'tundra', 'mushroom', 'canyon', 'wasteland'];
    const selected = [];
    for (let i = 0; i < types.length; i++) {
        const context = { window: {}, Math: Object.assign(Object.create(Math), { random: () => (i + 0.5) / types.length }) };
        vm.runInNewContext(source, context);
        selected.push(context.window.GameTerrain.randomType());
    }
    assert.deepEqual(selected, types);
});

test('acid rain is rolled once per wasteland battle and keeps distant pools filled until restart', () => {
    let chance = 0.099, rolls = 0;
    const window = { currentTerrain: 'wasteland', effectsEnabled: false };
    const context = { window, Math: Object.assign(Object.create(Math), { random: () => { rolls++; return chance; } }) };
    vm.runInNewContext(source, context);
    const t = window.GameTerrain;
    const sample = (left, top) => {
        let count = 0;
        for (let y = top; y < top + 420; y += 20) {
            for (let x = left; x < left + 420; x += 20) {
                if (t.movementSpeed(1, { x, y, w: 0, h: 0 }) === 0.76) count++;
            }
        }
        return count;
    };
    const advance = ticks => { for (let i = 0; i < ticks; i++) t.updateMovement(null, [], [], 'normal'); };
    const spawns = [{ x: 100, y: 100, w: 38, h: 38 }, { x: 849, y: 490, w: 38, h: 38 }];
    const spawnsStayDry = () => {
        for (const spawn of spawns) for (const x of [spawn.x, spawn.x + spawn.w]) {
            for (const y of [spawn.y, spawn.y + spawn.h]) assert.equal(t.inAcid({ x, y, w: 0, h: 0 }), false);
        }
    };
    t.resetBattle();
    t.setBiomeSpawns(spawns[0], [spawns[1]], []);
    const dry = [sample(0, 0), sample(840, 420)];
    advance(680);
    assert.ok(sample(0, 0) > dry[0] + 60);
    assert.ok(sample(840, 420) > dry[1] + 60);
    spawnsStayDry();
    const flooded = [sample(0, 0), sample(840, 420)];
    advance(1200);
    assert.deepEqual([sample(0, 0), sample(840, 420)], flooded);
    spawnsStayDry();
    assert.equal(rolls, 3);
    chance = 0.1;
    t.resetBattle();
    const newDry = [sample(0, 0), sample(840, 420)];
    assert.notDeepEqual(newDry, dry);
    advance(680);
    assert.deepEqual([sample(0, 0), sample(840, 420)], newDry);
    assert.equal(rolls, 5);
    window.currentTerrain = 'canyon';
    t.resetBattle();
    assert.ok(!t.inAcid({ x: 100, y: 100, w: 0, h: 0 }));
    assert.equal(rolls, 6);
});

test('canyon rockfall produces one solid obstacle per landing away from initial spawns', () => {
    const t = terrain('canyon');
    t.resetBattle();
    const player = { x: 90, y: 80, w: 38, h: 38 };
    const enemy = { x: 650, y: 490, w: 38, h: 38 };
    t.setBiomeSpawns(player, [enemy], []);
    const obstacles = [];
    for (let i = 0; i < 810; i++) {
        const wall = t.stepCanyonRockfall(900, 700, obstacles);
        if (wall) obstacles.push(wall);
        t.updateMovement(null, [], [], 'normal');
    }
    assert.equal(obstacles.length, 1);
    const [rock] = obstacles;
    assert.equal(rock.type, 'wall');
    assert.equal(rock.canyonBoulder, true);
    assert.ok(rock.w >= 48 && rock.x >= 0 && rock.y >= 0 && rock.x + rock.w <= 900 && rock.y + rock.h <= 700);
    for (const unit of [player, enemy]) {
        assert.ok(rock.x >= unit.x + unit.w + 18 || rock.x + rock.w <= unit.x - 18 ||
            rock.y >= unit.y + unit.h + 18 || rock.y + rock.h <= unit.y - 18);
    }
    t.resetBattle();
    assert.equal(t.stepCanyonRockfall(900, 700, []), null);
});

test('mushroom spores conceal tanks, fill the view and dissipate', () => {
    const context = { window: { currentTerrain: 'mushroom', effectsEnabled: false } };
    vm.runInNewContext(source, context);
    const t = context.window.GameTerrain;
    const inside = { x: 161, y: 192, w: 38, h: 38 };
    const outside = { ...inside, x: -181 };
    const nearby = { ...inside, x: 135 };
    assert.equal(t.canSee(outside, inside, []), true);
    t.updateMovement(inside, [], [], 'normal');
    assert.equal(t.canSee(outside, inside, []), true);
    inside.x = nearby.x;
    t.updateMovement(inside, [], [], 'normal');
    assert.equal(t.canSee(outside, inside, []), true);
    inside.x = 161;
    t.updateMovement(inside, [], [], 'normal');
    assert.equal(t.canSee(outside, inside, []), true);
    t.hitMushrooms(220, 176, 140, 176);
    for (let i = 0; i < 35; i++) t.updateMovement(inside, [], [], 'normal');
    assert.equal(t.canSee(outside, inside, []), false);
    assert.equal(t.canSee(inside, outside, []), false);
    assert.equal(t.canSee(inside, nearby, []), true);
    const washes = [];
    const ctx = new Proxy({}, { get(_, prop) {
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => ({ addColorStop() {} });
        if (prop === 'fillRect') return (...rect) => washes.push(rect);
        return () => {};
    } });
    t.drawAtmosphere(ctx, { width: 800, height: 600 }, inside, 0, 0, [], 1);
    assert.ok(washes.some(rect => rect.join() === '0,0,800,600'));
    washes.length = 0;
    t.drawAtmosphere(ctx, { width: 800, height: 600 }, outside, 0, 0, [], 1);
    assert.ok(!washes.some(rect => rect.join() === '0,0,800,600'));
    washes.length = 0;
    t.drawBiomeImmersion(ctx, 800, 600, inside);
    assert.ok(washes.length > 0);
    for (let i = 0; i < 350; i++) t.updateMovement(inside, [], [], 'normal');
    assert.equal(t.canSee(outside, inside, []), true);
    t.resetBattle();
    washes.length = 0;
    t.drawBiomeImmersion(ctx, 800, 600, inside);
    assert.deepEqual(washes, []);
});

test('projectiles disturb mushrooms and puffballs release spores without traffic', () => {
    const context = { window: { currentTerrain: 'mushroom', effectsEnabled: false }, worldWidth: 420, worldHeight: 420 };
    vm.runInNewContext(source, context);
    const t = context.window.GameTerrain;
    const observer = { x: -200, y: 0, w: 38, h: 38 };
    const agarics = { x: 161, y: 192, w: 38, h: 38 };
    const puffballs = { x: 48, y: 60, w: 38, h: 38 };
    t.hitMushrooms(180, 176, 180, 176);
    assert.equal(t.canSee(observer, agarics, []), false);
    t.resetBattle();
    const smallPuffball = { x: 379, y: 165, w: 0, h: 0 };
    t.hitMushrooms(393, 152, 365, 152);
    assert.equal(t.canSee(observer, smallPuffball, []), true);
    t.hitMushrooms(105, 40, 61, 40);
    assert.equal(t.canSee(observer, { x: 81, y: 66, w: 0, h: 0 }, []), false);
    t.resetBattle();
    assert.equal(t.canSee(observer, puffballs, []), true);
    let released = false;
    for (let tick = 0; tick < 705; tick++) {
        t.updateMovement(null, [], [], 'normal');
        if (!t.canSee(observer, puffballs, [])) released = true;
        assert.equal(t.canSee(observer, agarics, []), true);
        assert.equal(t.canSee(observer, smallPuffball, []), true);
    }
    assert.equal(released, true);
});

test('wall overlap excludes mushrooms and the fifth hit breaks a mushroom into a longer-lived cloud', () => {
    const context = { window: { currentTerrain: 'mushroom' }, worldWidth: 420, worldHeight: 420,
        objects: [{ type: 'wall', x: 155, y: 155, w: 52, h: 62 }] };
    vm.runInNewContext(source, context);
    const t = context.window.GameTerrain;
    const hit = () => t.hitMushrooms(219, 176, 145, 176);
    assert.equal(hit(), null);
    context.objects.length = 0;
    for (let i = 0; i < 5; i++) assert.ok(hit());
    assert.equal(hit(), null);
    for (let i = 0; i < 225; i++) t.updateMovement(null, [], [], 'normal');
    const observer = { x: -1000, y: 169, w: 0, h: 0 };
    const opacity = x => t.vehicleVisibility(observer, { x, y: 169, w: 0, h: 0 }, []);
    const samples = Array.from({ length: 150 }, (_, i) => opacity(i * 5 - 200));
    assert.ok(samples.some(value => value > 0 && value < 1));
    assert.ok(samples.filter(value => value < 0.5).length > 50);
    for (let i = 0; i < 155; i++) t.updateMovement(null, [], [], 'normal');
    assert.equal(opacity(180), 1);
    t.resetBattle();
    assert.ok(hit());
});

test('a lucky truffle hit drops a pickup with ten seconds of boost', () => {
    let roll = 0.1;
    const context = { window: { currentTerrain: 'mushroom' }, Math: Object.assign(Object.create(Math), { random: () => roll }) };
    vm.runInNewContext(source, context);
    const t = context.window.GameTerrain;
    const unit = { x: 292, y: 289, w: 38, h: 38 };
    const hit = () => t.hitMushrooms(320, 305, 302, 305);
    assert.ok(hit());
    for (let i = 0; i < 20; i++) t.updateMovement(unit, [], [], 'normal');
    assert.equal(t.truffleBoost(unit), 1);
    roll = 0.099;
    assert.ok(hit());
    assert.equal(hit(), null);
    for (let i = 0; i < 16; i++) t.updateMovement(unit, [], [], 'normal');
    assert.equal(t.movementSpeed(10, unit), 11);
    for (let i = 0; i < 599; i++) t.updateMovement(unit, [], [], 'normal');
    assert.equal(t.truffleBoost(unit), 1.1);
    t.updateMovement(unit, [], [], 'normal');
    assert.equal(t.truffleBoost(unit), 1);
});

test('high tide floods most of coasts at different map sizes, holds and recedes', () => {
    for (const worldHeight of [700, 2800]) {
        const context = { window: { currentTerrain: 'coast' }, worldHeight };
        vm.runInNewContext(source, context);
        const t = context.window.GameTerrain;
        const inland = { x: 100, y: worldHeight * 0.86, w: 38, h: 38 };
        const dry = { ...inland, y: worldHeight * 0.96 };
        assert.equal(t.movementSpeed(3, inland), 3);
        let tick = 0;
        const advanceTo = end => {
            for (; tick < end; tick++) t.updateMovement(inland, [dry], [], 'normal');
        };
        advanceTo(720);
        assert.equal(t.movementSpeed(3, inland), 3);
        for (const peak of [1020, 1380, 1700]) {
            advanceTo(peak);
            assert.equal(t.movementSpeed(3, inland), 3 * 0.78);
            assert.equal(t.movementSpeed(3, dry), 3);
        }
        advanceTo(2520);
        assert.equal(t.movementSpeed(3, inland), 3);
        advanceTo(3540);
        assert.equal(t.movementSpeed(3, inland), 3 * 0.78);
        t.resetBattle();
        assert.equal(t.movementSpeed(3, inland), 3);
    }
});

test('ice vehicles leave temporary frozen water while moving during the tide', () => {
    const context = { window: { currentTerrain: 'coast', effectsEnabled: false }, worldHeight: 700 };
    vm.runInNewContext(source, context);
    const t = context.window.GameTerrain;
    const player = { x: 100, y: 250, w: 38, h: 38, alive: true };
    const bot = { x: 220, y: 250, w: 38, h: 38, alive: true, tankType: 'ice' };
    for (let tick = 0; tick < 1100; tick++) t.updateMovement(player, [bot], [], 'ice');
    for (let tick = 0; tick < 60; tick++) {
        player.x += 2; bot.x += 2;
        t.updateMovement(player, [bot], [], 'ice');
    }
    assert.equal(t.getMotion(player).coastIce, 1);
    assert.equal(t.getMotion(bot).coastIce, 1);
    const colors = [], floes = [];
    let firstPoint;
    const ctx = new Proxy({}, { get(target, key) {
        if (key === 'moveTo') return (x, y) => { firstPoint = [x, y]; };
        if (key === 'fill') return () => {
            colors.push(target.fillStyle);
            if (target.fillStyle === '#78bdcb') floes.push(firstPoint);
        };
        return target[key] ?? (() => {});
    } });
    t.drawMovement(ctx, 0, 0, 800, 700, player, []);
    assert.ok(colors.includes('#a9e4e5'), 'frozen patches are visible even with particles disabled');
    const before = floes.slice();
    assert.ok(before.length > 0);
    for (let tick = 0; tick < 15; tick++) t.updateMovement(player, [bot], [], 'ice');
    floes.length = 0;
    t.drawMovement(ctx, 0, 0, 800, 700, player, []);
    assert.ok(floes.length > 0);
    assert.notDeepEqual(floes, before, 'the trail floats while the vehicles are stationary');
    for (let tick = 0; tick < 400; tick++) t.updateMovement(player, [bot], [], 'ice');
    assert.equal(t.getMotion(player).coastIce, 0);
    colors.length = 0;
    t.drawMovement(ctx, 0, 0, 800, 700, player, []);
    assert.ok(!colors.includes('#a9e4e5'), 'patches melt after their lifetime');
    t.resetBattle();
    assert.equal(t.getMotion(bot).coastIce, undefined);
});

test('biome HUD labels match the editor names without describing effects', () => {
    const t = terrain();
    const index = fs.readFileSync(path.join(__dirname, '..', 'src/ui/MapEditor.vue'), 'utf8');
    const options = /<select id="meBiome"[^>]*>(.*?)<\/select>/s.exec(index)[1];
    assert.doesNotMatch(options, /tropics/);
    for (const [, type, name] of options.matchAll(/<option value="(\w+)">([^<]+)<\/option>/g)) {
        assert.equal(t.label(type), name);
    }
});

test('legacy battles that requested the removed tropics use forest', () => {
    assert.equal(terrain('tropics').current(), 'forest');
});

test('steppe gusts limit sight reversibly and tundra chill follows each unit', () => {
    const far = { x: 600, y: 0, w: 38, h: 38 };
    const near = { ...far, x: 0 };
    const steppe = terrain('steppe');
    assert.equal(steppe.canSee(near, far, []), true);
    for (let i = 0; i < 650; i++) steppe.updateMovement(near, [far], [], 'normal');
    assert.equal(steppe.canSee(near, far, []), false);
    assert.equal(steppe.canSee(near, { ...far, x: 400 }, []), true);
    for (let i = 0; i < 250; i++) steppe.updateMovement(near, [far], [], 'normal');
    assert.equal(steppe.canSee(near, far, []), true);
    const tundra = terrain('tundra');
    const moving = { ...far };
    const tick = () => { moving.x += 3; tundra.updateMovement(near, [far], [moving], 'normal'); };
    for (let i = 0; i <= 180; i++) tick();
    assert.equal(tundra.speedFactor(undefined, near), 1);
    for (let i = 0; i < 120; i++) tick();
    assert.ok(Math.abs(tundra.speedFactor(undefined, near) - 0.76) < 1e-10);
    assert.ok(Math.abs(tundra.speedFactor(undefined, far) - 0.76) < 1e-10);
    assert.equal(tundra.speedFactor(undefined, moving), 1);
    assert.ok(tundra.movementStats().marks > 0);
    for (let i = 0; i < 60; i++) { near.x += 2; tick(); }
    assert.equal(tundra.speedFactor(undefined, near), 1);
    tundra.resetBattle();
    assert.equal(tundra.speedFactor(undefined, far), 1);
    assert.equal(tundra.movementStats().marks, 0);
});

test('tundra snow skips Ice tanks while the ambient chill still builds', () => {
    const t = terrain('tundra');
    const player = { x: 0, y: 0, w: 38, h: 38 };
    for (let i = 0; i < 350; i++) t.updateMovement(player, [], [], 'ice');
    assert.equal(t.speedFactor(undefined, player), 0.76);
    const drawing = fs.readFileSync(path.join(__dirname, '..', 'src', 'tanks.js'), 'utf8');
    const paintSnow = vm.runInNewContext(
        drawing.slice(drawing.indexOf('function drawTundraSnow('), drawing.indexOf('function drawIceSlowOverlay(')) + '\ndrawTundraSnow',
        { GameTerrain: t }
    );
    let fills = 0;
    const ctx = new Proxy({}, { get: (_, prop) => {
        if (prop === 'fill') return () => fills++;
        if (prop === 'createLinearGradient') return () => ({ addColorStop() {} });
        return () => {};
    } });
    paintSnow(ctx, player, 'ice');
    assert.equal(fills, 0);
    paintSnow(ctx, player, 'normal');
    assert.ok(fills > 0);
});

test('tundra preserves ice, fire, organic and hovering trail differences', () => {
    const context = { window: { currentTerrain: 'tundra', effectsEnabled: false } };
    vm.runInNewContext(source, context);
    const t = context.window.GameTerrain;
    function paintTrail(type, extra) {
        t.resetBattle();
        const tank = { x: 20, y: 80, w: 38, h: 38, ...extra };
        t.updateMovement(tank, [], [], type);
        for (let i = 0; i < 12; i++) { tank.x += 3; t.updateMovement(tank, [], [], type); }
        const painted = [];
        const ctx = new Proxy({}, { get(target, key) {
            if (key === 'fill' || key === 'stroke') return () => painted.push(target[key + 'Style']);
            return target[key] ?? (() => {});
        } });
        t.drawMovement(ctx, -100, -100, 300, 300, tank, []);
        return painted;
    }
    const regular = paintTrail('normal');
    assert.ok(regular.length);
    assert.notDeepEqual(paintTrail('ice'), regular);
    assert.notDeepEqual(paintTrail('kamikaze', { kamikazeUltActive: true }), regular);
    assert.notDeepEqual(paintTrail('myasnoy'), regular);
    assert.notDeepEqual(paintTrail('mechDiy'), paintTrail('mechRocket'));
    assert.equal(paintTrail('air').length, 0);
});

test('lava is a dedicated boss terrain without speed or reload penalties', () => {
    const t = terrain('lava');
    assert.equal(t.current(), 'lava');
    assert.equal(t.normalize('lava'), 'lava');
    assert.equal(t.speedFactor(), 1);
    assert.equal(t.reloadFactor(), 1);
    assert.equal(t.groundColor(), '#211715');
    assert.equal(t.label(), 'Лавовая арена');
});

test('boss fight selects lava while ordinary battles keep random biomes', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
    const start = main.indexOf("    window.currentTerrain = mode === 'bossfight'");
    const end = main.indexOf('    GameTerrain.resetBattle();', start);
    assert.ok(start >= 0 && end > start);
    const context = { window: {}, GameTerrain: { randomType: () => 'snow' } };
    vm.runInNewContext(`function choose(mode) { ${main.slice(start, end)} return window.currentTerrain; }`, context);
    assert.equal(context.choose('bossfight'), 'lava');
    assert.equal(context.choose('single'), 'snow');
});

test('lava ground, volcanic walls, and charred boxes render through cached canvas textures', () => {
    let surfaces = 0;
    const drawing = new Proxy({}, { get: (_target, name) => {
        if (name === 'createLinearGradient' || name === 'createRadialGradient') return () => ({ addColorStop() {} });
        return () => {};
    }, set: () => true });
    const context = { window: { currentTerrain: 'lava' }, document: {
        createElement: () => { surfaces++; return { getContext: () => drawing }; }
    } };
    vm.runInNewContext(source, context);
    const t = context.window.GameTerrain;
    const images = [];
    const output = { createPattern: image => image, fillRect() {}, drawImage: image => images.push(image) };
    t.drawGround(output, 0, 0, 400, 300);
    const wall = { type: 'wall', x: 50, y: 50, w: 50, h: 50, theme: 'hell' };
    const box = { type: 'box', x: 100, y: 100, w: 40, h: 40 };
    t.drawWallCover(output, wall);
    t.drawBox(output, box);
    assert.equal(images.length, 2);
    assert.equal(surfaces, 3);
    t.drawGround(output, 0, 0, 400, 300);
    t.drawWallCover(output, wall);
    t.drawBox(output, box);
    assert.equal(surfaces, 3, 'the boss terrain does not rebuild its textures every frame');
});

test('night detection has the same range and obstacle rules from both sides', () => {
    const t = terrain('night');
    const a = { x: 0, y: 0, w: 38, h: 38 };
    const b = { x: 200, y: 0, w: 38, h: 38 };
    assert.equal(t.canSee(a, b, []), true);
    assert.equal(t.canSee(b, a, []), true);
    const blockers = [{ type: 'wall', x: 100, y: -40, w: 30, h: 120 }];
    assert.equal(t.canSee(a, b, blockers), false);
    assert.equal(t.canSee(b, a, blockers), false);
    assert.equal(t.canSee(a, { ...b, x: t.NIGHT_VISION_RADIUS + 1 }, []), false);
    assert.equal(terrain('forest').canSee(a, { ...b, x: 1000 }, blockers), true);
});

test('bot target selection uses night sight instead of tracking hidden tanks', () => {
    const context = { window: { currentTerrain: 'night' }, objects: [
        { type: 'wall', x: 100, y: -40, w: 30, h: 120 }
    ] };
    vm.runInNewContext(source, context);
    context.GameTerrain = context.window.GameTerrain;
    const bot = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8');
    const combat = fs.readFileSync(path.join(__dirname, '..', 'src', 'physics.js'), 'utf8');
    vm.runInNewContext(combat.slice(0, combat.indexOf('function refreshBurovoyFireSlow(')), context);
    vm.runInNewContext(combat.slice(combat.indexOf('function combatTeamsMatch('), combat.indexOf('function isPlayerDamageProtected(')), context);
    vm.runInNewContext(bot.slice(0, bot.indexOf('function pathClearFor(')), context);
    const observer = { x: 0, y: 0, w: 38, h: 38 };
    const visible = { x: 0, y: 150, w: 38, h: 38 };
    const hidden = { x: 200, y: 0, w: 38, h: 38 };
    const distant = { x: 600, y: 0, w: 38, h: 38 };
    const result = context.filterTargetsByVision(observer, [visible, hidden, distant]);
    assert.equal(result.length, 1); assert.equal(result[0], visible);
});

test('movement effects require displacement, expire, stay bounded and reset between battles', () => {
    const t = terrain('snow');
    const player = { x: 0, y: 0, w: 38, h: 38, alive: true };
    const bots = Array.from({ length: 115 }, (_, i) => ({ x: i * 5, y: 60, w: 38, h: 38, alive: true, tankType: i % 2 ? 'mechDiy' : 'normal' }));
    for (let i = 0; i < 20; i++) t.updateMovement(player, bots, [], 'normal');
    assert.equal(t.movementStats().marks, 0);
    let peakParticles = 0;
    for (let i = 0; i < 300; i++) {
        player.x += 3;
        for (const bot of bots) bot.x += 3;
        t.updateMovement(player, bots, [], 'normal');
        const count = t.movementStats().particles;
        assert.ok(count <= 140); peakParticles = Math.max(peakParticles, count);
    }
    assert.ok(t.movementStats().marks > 0 && t.movementStats().marks <= 1600);
    assert.ok(peakParticles > 0);
    for (let i = 0; i < 115; i++) t.updateMovement(player, bots, [], 'normal');
    assert.equal(t.movementStats().marks, 0); assert.equal(t.movementStats().particles, 0);
    player.x += 20; t.updateMovement(player, bots, [], 'normal');
    assert.ok(t.movementStats().marks > 0);
    t.resetBattle();
    assert.equal(t.movementStats().marks, 0); assert.equal(t.movementStats().particles, 0);
});

test('mech movement sway follows actual travel and settles when movement stops', () => {
    const t = terrain('snow');
    const unit = { x: 0, y: 0, w: 38, h: 38, alive: true, speed: 3 };
    t.updateMovement(unit, [], [], 'mechShield');
    for (let i = 0; i < 10; i++) { unit.y += 2; t.updateMovement(unit, [], [], 'mechShield'); }
    const phase = t.getMotion(unit).phase;
    assert.ok(phase > 0); assert.ok(t.getMotion(unit).strength > 0.5);
    assert.ok(t.getMotion(unit).angle > 0 && t.getMotion(unit).angle < Math.PI / 2, 'movement direction turns gradually');
    assert.ok(t.movementStats().marks > 0, 'moving mechs leave footprints');
    assert.ok(t.movementStats().particles > 0, 'mechs still raise a little debris');
    for (let i = 0; i < 20; i++) t.updateMovement(unit, [], [], 'mechShield');
    assert.equal(t.getMotion(unit).phase, phase);
    assert.equal(t.getMotion(unit).strength, 0, 'a nonzero speed stat must not keep an idle mech walking');
});

test('mech footprints alternate sides, render and disappear after stopping', () => {
    for (const type of ['mechDiy', 'mechShield', 'mechRocket']) {
        const t = terrain('snow'), unit = { x: 0, y: 0, w: 38, h: 38, alive: true };
        t.updateMovement(unit, [], [], type);
        for (let i = 0; i < 24; i++) { unit.x += 3; t.updateMovement(unit, [], [], type); }
        for (let i = 0; i < 30; i++) t.updateMovement(unit, [], [], type);
        const footprints = [];
        const ctx = new Proxy({}, { get: (_target, name) => name === 'translate'
            ? (x, y) => footprints.push({ x, y }) : () => {}, set: () => true });
        t.drawMovement(ctx, -100, -100, 200, 200, unit, []);
        assert.ok(footprints.some(p => p.y < 19) && footprints.some(p => p.y > 19), `${type} leaves marks on both sides`);
        for (let i = 0; i < 60; i++) t.updateMovement(unit, [], [], type);
        assert.ok(t.movementStats().marks > 0, 'mech footprints remain a little longer than ordinary snow tracks');
        for (let i = 0; i < 30; i++) t.updateMovement(unit, [], [], type);
        assert.equal(t.movementStats().marks, 0, 'footprints fade away after movement stops');
    }
});

test('Myasnoy body leaves individual leg prints while the floating eye leaves none', () => {
    const t = terrain('forest');
    const unit = { x: 0, y: 0, w: 38, h: 38, alive: true };
    t.updateMovement(unit, [], [], 'myasnoy');
    for (let i = 0; i < 30; i++) { unit.x += 3; t.updateMovement(unit, [], [], 'myasnoy'); }
    const prints = [], colors = [];
    const ctx = new Proxy({}, { get: (target, name) => name === 'translate'
        ? (x, y) => prints.push({ x, y }) : name === 'fill' ? () => colors.push(target.fillStyle) : () => {},
        set: (target, name, value) => { target[name] = value; return true; } });
    t.drawMovement(ctx, -100, -100, 300, 200, unit, []);
    assert.ok(prints.some(p => p.y < 19) && prints.some(p => p.y > 19));
    assert.ok(colors.includes('#602822'), 'leg prints have their own organic appearance');
    t.resetBattle();
    unit.myasnoyUltActive = true;
    t.updateMovement(unit, [], [], 'myasnoy');
    for (let i = 0; i < 30; i++) { unit.x += 3; t.updateMovement(unit, [], [], 'myasnoy'); }
    assert.equal(t.movementStats().marks, 0, 'the floating eye does not leave leg prints');
    for (let i = 0; i < 100; i++) t.updateMovement(unit, [], [], 'myasnoy');
    assert.equal(t.movementStats().marks, 0);
});

test('Myasnoy steps on swamp water create ripples without solid footprints', () => {
    const context = { window: { currentTerrain: 'swamp' } };
    const start = source.indexOf('    function isSwampWater(');
    const end = source.indexOf('    const materials =', start);
    assert.ok(start >= 0 && end > start);
    // Use an all-water scene to isolate foot contacts from the random pool layout.
    vm.runInNewContext(source.slice(0, start) + '    function isSwampWater() { return true; }\n' + source.slice(end), context);
    const t = context.window.GameTerrain;
    const unit = { x: 0, y: 0, w: 38, h: 38, alive: true };
    t.updateMovement(unit, [], [], 'myasnoy');
    for (let i = 0; i < 30; i++) { unit.x += 3; t.updateMovement(unit, [], [], 'myasnoy'); }
    const fills = [], strokes = [];
    const ctx = new Proxy({}, { get: (target, name) => name === 'fill'
        ? () => fills.push(target.fillStyle) : name === 'stroke' ? () => strokes.push(target.strokeStyle) : () => {},
        set: (target, name, value) => { target[name] = value; return true; } });
    t.drawMovement(ctx, -100, -100, 300, 200, unit, []);
    assert.ok(strokes.includes('#94ab98'), 'foot contacts disturb the water');
    assert.equal(fills.includes('#602822'), false, 'solid organic footprints cannot remain on water');
    for (let i = 0; i < 30; i++) t.updateMovement(unit, [], [], 'myasnoy');
    assert.equal(t.movementStats().marks, 0, 'water ripples fade quickly');
});

test('Kamikaze leaves fiery tracks during the ultimate, including its final dash tick', () => {
    const t = terrain('forest');
    const unit = { x: 0, y: 0, w: 38, h: 38, alive: true, kamikazeUltActive: true };
    t.updateMovement(unit, [], [], 'kamikaze');
    for (let i = 0; i < 5; i++) { unit.x += 9; t.updateMovement(unit, [], [], 'kamikaze'); }
    const colors = [];
    const ctx = new Proxy({}, { get: (target, name) => name === 'stroke'
        ? () => colors.push(target.strokeStyle) : () => {},
        set: (target, name, value) => { target[name] = value; return true; } });
    t.drawMovement(ctx, -100, -100, 300, 200, unit, []);
    assert.ok(colors.includes('#e65016') && colors.includes('#ffc45a'));
    t.resetBattle();
    unit.kamikazeUltActive = false;
    unit._kamikazeTrailThisTick = true;
    t.updateMovement(unit, [], [], 'kamikaze');
    unit.x += 9; t.updateMovement(unit, [], [], 'kamikaze');
    colors.length = 0;
    t.drawMovement(ctx, -100, -100, 300, 200, unit, []);
    assert.ok(colors.includes('#e65016'), 'the last dash step stays fiery after the ultimate ends');
    for (let i = 0; i < 90; i++) t.updateMovement(unit, [], [], 'kamikaze');
    assert.equal(t.movementStats().marks, 0);
});

test('chassis turns smoothly through the angle boundary and finishes turning when stopped', () => {
    for (const type of ['normal', 'mechDiy']) {
        const t = terrain();
        const unit = { x: 0, y: 0, w: 38, h: 38, baseAngle: Math.PI - 0.12 };
        t.updateMovement(unit, [], [], type);
        unit.x -= 3; unit.y -= 0.3;
        const start = t.getMotion(unit).angle;
        t.updateMovement(unit, [], [], type);
        const delta = Math.atan2(Math.sin(t.getMotion(unit).angle - start), Math.cos(t.getMotion(unit).angle - start));
        assert.ok(delta > 0 && delta < 0.04, 'crossing +/- pi uses a small turn along the shortest arc');
        for (let i = 0; i < 90; i++) t.updateMovement(unit, [], [], type);
        const target = Math.atan2(-0.3, -3);
        assert.ok(Math.abs(Math.atan2(Math.sin(target - t.getMotion(unit).angle), Math.cos(target - t.getMotion(unit).angle))) < 0.001);
        unit.x += 3;
        const beforeReverse = t.getMotion(unit).angle;
        t.updateMovement(unit, [], [], type);
        assert.ok(Math.abs(t.getMotion(unit).angle - beforeReverse) < 0.11, 'reversing must not snap the chassis');
    }
});

test('one moving tank emits sparse debris and its traces disappear within 1.5 seconds', () => {
    for (const type of ['forest', 'snow', 'desert', 'swamp', 'night', 'rain']) {
        const t = terrain(type), unit = { x: 0, y: 0, w: 38, h: 38 };
        t.updateMovement(unit, [], [], 'normal');
        for (let i = 0; i < 5; i++) { unit.x += 3; t.updateMovement(unit, [], [], 'normal'); }
        assert.equal(t.movementStats().particles, 0, 'no continuous shower for every few pixels');
        unit.x += 3; t.updateMovement(unit, [], [], 'normal');
        assert.equal(t.movementStats().particles, 2, 'one small piece of debris per track');
        for (let i = 0; i < 90; i++) t.updateMovement(unit, [], [], 'normal');
        assert.equal(t.movementStats().particles, 0); assert.equal(t.movementStats().marks, 0);
    }
});

test('hovering tanks leave no driving traces and illuminat leaves a lasting sign after three seconds', () => {
    const drawing = new Proxy({}, { get: (_target, name) => {
        if (name === 'createRadialGradient') return () => ({ addColorStop() {} });
        return () => {};
    }, set: () => true });
    const context = { window: { currentTerrain: 'forest' }, document: {
        createElement: () => ({ getContext: () => drawing })
    } };
    vm.runInNewContext(source, context);
    const t = context.window.GameTerrain, unit = { x: 0, y: 0, w: 38, h: 38, alive: true, turretAngle: 0.7 };
    let drawn = 0, stampAngle;
    const target = new Proxy({}, { get: (_target, name) => name === 'drawImage' ? () => { drawn++; }
        : name === 'rotate' ? angle => { stampAngle = angle; } : () => {}, set: () => true });
    t.updateMovement(unit, [], [], 'air');
    for (let i = 0; i < 150; i++) { unit.x += 2; t.updateMovement(unit, [], [], 'air'); }
    assert.equal(t.movementStats().marks, 0); assert.equal(t.movementStats().particles, 0);
    t.resetBattle();
    t.updateMovement(unit, [], [], 'illuminat');
    for (let i = 0; i < 179; i++) t.updateMovement(unit, [], [], 'illuminat');
    t.drawMovement(target, -1000, -1000, 1000, 1000, unit, []);
    assert.equal(drawn, 0, 'sign must not appear early');
    t.updateMovement(unit, [], [], 'illuminat');
    t.drawMovement(target, -1000, -1000, 1000, 1000, unit, []);
    assert.equal(drawn, 1, 'sign appears after three seconds');
    assert.ok(Math.abs(stampAngle - (unit.turretAngle + Math.PI / 2)) < 1e-10, 'sign points in the aiming direction');
    for (let i = 0; i < 600; i++) t.updateMovement(unit, [], [], 'illuminat');
    drawn = 0; t.drawMovement(target, -1000, -1000, 1000, 1000, unit, []);
    assert.equal(drawn, 1, 'one sign stays without fading or repeated stamping');
    unit.x += 40; t.updateMovement(unit, [], [], 'illuminat');
    for (let i = 0; i < 180; i++) t.updateMovement(unit, [], [], 'illuminat');
    drawn = 0; t.drawMovement(target, -1000, -1000, 1000, 1000, unit, []);
    assert.equal(drawn, 2, 'a later stop leaves another permanent sign');
    t.resetBattle(); drawn = 0; t.drawMovement(target, -1000, -1000, 1000, 1000, unit, []);
    assert.equal(drawn, 0, 'starting a battle clears the previous map');
});

test('each Illuminat keeps only the two newest signs', () => {
    const t = terrain();
    const unit = { x: 0, y: 0, w: 38, h: 38, alive: true, team: 0 };
    t.updateMovement(unit, [], [], 'illuminat');
    const stop = () => { for (let tick = 0; tick < 180; tick++) t.updateMovement(unit, [], [], 'illuminat'); };
    stop();
    unit.x += 55; t.updateMovement(unit, [], [], 'illuminat'); stop();
    unit.x += 55; t.updateMovement(unit, [], [], 'illuminat'); stop();
    const marks = [];
    t.forEachIlluminatMark(mark => marks.push(mark));
    assert.equal(marks.length, 2);
    assert.equal(marks[0].x, 74);
    assert.equal(marks[1].x, 129);
    assert.ok(marks.every(mark => mark.team === 0 && mark.owner === unit));
    t.resetBattle();
    const cleared = [];
    t.forEachIlluminatMark(mark => cleared.push(mark));
    assert.equal(cleared.length, 0);
});

test('Illuminat super ignites only its own marks for two simulated seconds', () => {
    const drawing = new Proxy({}, { get: (_target, name) => {
        if (name === 'createRadialGradient' || name === 'createLinearGradient') return () => ({ addColorStop() {} });
        return () => {};
    }, set: () => true });
    const context = { window: { currentTerrain: 'forest', frameCount: 0 }, document: {
        createElement: () => ({ getContext: () => drawing })
    } };
    vm.runInNewContext(source, context);
    const t = context.window.GameTerrain;
    const player = { x: 0, y: 0, w: 38, h: 38, alive: true };
    const enemy = { x: 150, y: 0, w: 38, h: 38, alive: true, tankType: 'illuminat' };
    t.updateMovement(player, [enemy], [], 'illuminat');
    for (let i = 0; i < 180; i++) t.updateMovement(player, [enemy], [], 'illuminat');
    let images = 0;
    const target = new Proxy({}, { get: (_target, name) => name === 'drawImage' ? () => { images++; } : () => {}, set: () => true });
    const draw = () => { images = 0; t.drawMovement(target, -1000, -1000, 1000, 1000, player, []); return images; };
    assert.equal(draw(), 2, 'both signs start without fire');
    t.activateIlluminatSuper(player);
    const firstFrame = t.illuminatSuperStrength(player);
    assert.ok(firstFrame > 0 && firstFrame < 0.1, 'the fire and eye begin fading in');
    assert.equal(draw(), 3, 'only the activating player’s sign burns');
    context.window.frameCount = 15;
    assert.equal(t.illuminatSuperStrength(player), 1, 'the effect reaches full strength gradually');
    context.window.frameCount = 60;
    t.activateIlluminatSuper(enemy);
    assert.equal(draw(), 4, 'both owners can ignite their own signs');
    context.window.frameCount = 120;
    assert.equal(t.isIlluminatSuperActive(player), false);
    assert.equal(t.isIlluminatSuperActive(enemy), true);
    assert.equal(draw(), 3, 'the first fire stops while the second remains');
    context.window.frameCount = 170;
    assert.ok(t.illuminatSuperStrength(enemy) > 0 && t.illuminatSuperStrength(enemy) < 1,
        'the eye and fire fade out before the ability ends');
    context.window.frameCount = 180;
    assert.equal(draw(), 2, 'both signs remain after the visual effect ends');
});

test('Egyptian wheel marks keep their sandy color on other terrains', () => {
    for (const type of ['forest', 'snow', 'rain', 'swamp']) {
        const t = terrain(type), unit = { x: 0, y: 0, w: 38, h: 38, alive: true };
        t.updateMovement(unit, [], [], 'egyptian');
        for (let i = 0; i < 5; i++) { unit.x += 3; t.updateMovement(unit, [], [], 'egyptian'); }
        const strokes = [];
        const ctx = new Proxy({}, { get: (target, name) => name === 'stroke'
            ? () => strokes.push(target.strokeStyle) : () => {}, set: (target, name, value) => { target[name] = value; return true; } });
        t.drawMovement(ctx, -100, -100, 200, 200, unit, []);
        assert.ok(strokes.includes('#85653b') && strokes.includes('#c6a16c'), `${type} uses sandy wheel marks`);
    }
});

test('wall coatings are cached per wall without cycling through shared variants', () => {
    let created = 0;
    const drawing = new Proxy({}, { get: (_target, name) => {
        if (name === 'createLinearGradient' || name === 'createRadialGradient') return () => ({ addColorStop() {} });
        return () => {};
    }, set: () => true });
    const context = { window: {}, document: { createElement: () => {
        created++;
        return { getContext: () => drawing };
    } } };
    vm.runInNewContext(source, context);
    const images = [];
    const output = { drawImage: image => images.push(image) };
    const walls = Array.from({ length: 160 }, (_, i) => ({ type: 'wall', x: i * 50, y: 100, w: 50, h: 50 }));
    for (const wall of walls) context.window.GameTerrain.drawWallCover(output, wall, 'snow');
    assert.equal(new Set(images).size, walls.length);
    for (const wall of walls) context.window.GameTerrain.drawWallCover(output, wall, 'snow');
    assert.equal(created, walls.length, 'revisiting more than 128 walls must reuse their coatings');
    for (let i = 0; i < walls.length; i++) assert.equal(images[i], images[i + walls.length]);
});

test('box textures differ by biome and remain stable when pushed', () => {
    let created = 0;
    const gradientColors = [];
    const fills = [];
    const drawing = new Proxy({}, { get: (target, name) => {
        if (name === 'createLinearGradient') return () => ({ addColorStop: (_stop, color) => gradientColors.push(color) });
        if (name === 'fillRect') return () => fills.push(target.fillStyle);
        return () => {};
    }, set: (target, name, value) => { target[name] = value; return true; } });
    const context = { window: {}, document: { createElement: () => {
        created++;
        return { getContext: () => drawing };
    } } };
    vm.runInNewContext(source, context);
    const images = [];
    const output = { drawImage: image => images.push(image) };
    const game = context.window.GameTerrain;
    const box = { type: 'box', x: 100, y: 150, w: 50, h: 50 };
    const baseColors = [];
    for (const type of ['forest', 'snow', 'desert', 'swamp', 'rain']) {
        const before = gradientColors.length;
        game.drawBox(output, box, type);
        baseColors.push(gradientColors[before]);
    }
    assert.equal(created, 5);
    assert.equal(new Set(baseColors.slice(0, 4)).size, 4, 'forest, snow, desert and swamp use distinct wood');
    assert.equal(baseColors[4], baseColors[0], 'rain uses the same oak wood as forest');
    assert.ok(fills.includes('rgba(28,39,37,0.32)'), 'rain adds a wet darkening layer');
    assert.equal(new Set(images).size, 5, 'each biome creates its own texture');
    box.x += 20;
    game.drawBox(output, box, 'rain');
    assert.equal(created, 5, 'pushing does not regenerate the texture');
    assert.equal(images[5], images[4]);
});

test('wooden wall textures match biome wood and reuse their cached base after damage', () => {
    let created = 0;
    const colors = [];
    const drawing = new Proxy({}, { get: (_target, name) => {
        if (name === 'createLinearGradient') return () => ({ addColorStop: (_stop, color) => colors.push(color) });
        return () => {};
    }, set: () => true });
    const context = { window: {}, document: { createElement: () => {
        created++;
        return { getContext: () => drawing };
    } } };
    vm.runInNewContext(source, context);
    const images = [];
    const output = { drawImage: image => images.push(image) };
    const wall = { type: 'woodenWall', x: 100, y: 150, w: 50, h: 120, hp: 300 };
    const baseColors = [];
    for (const type of ['forest', 'snow', 'desert', 'swamp', 'rain', 'lava']) {
        const before = colors.length;
        context.window.GameTerrain.drawWoodenWall(output, wall, type);
        baseColors.push(colors[before]);
    }
    assert.equal(new Set(baseColors.slice(0, 4)).size, 4);
    assert.equal(baseColors[4], baseColors[0], 'rain uses the same wood as forest');
    assert.notEqual(baseColors[5], baseColors[0], 'lava uses charred wood');
    assert.equal(created, 6);
    wall.hp = 80;
    wall.burning = true;
    context.window.GameTerrain.drawWoodenWall(output, wall, 'lava');
    assert.equal(created, 6, 'damage does not regenerate the base texture');
    assert.equal(images[6], images[5]);
});

test('wood fire uses stable animated roots and cached sprites, retaining scorch after extinguishing', () => {
    let surfaces = 0;
    const spriteContext = new Proxy({}, { get: (_target, name) => name === 'createRadialGradient'
        ? () => ({ addColorStop() {} }) : () => {} });
    const context = { window: { effectsEnabled: true }, document: { createElement: () => {
        surfaces++; return { getContext: () => spriteContext };
    } } };
    vm.runInNewContext(source, context);
    const wall = { type: 'woodenWall', x: 100, y: 100, w: 150, h: 30, burning: true,
        burnTimer: 180, woodBurnAge: 120, woodCharAmount: 0.3, woodBurnSpread: 1 };
    const savedWall = JSON.stringify(wall);
    const calls = [], stack = [];
    const state = { globalAlpha: 1, globalCompositeOperation: 'source-over' };
    const output = new Proxy(state, { get(target, name) {
        if (name === 'save') return () => stack.push({ ...target });
        if (name === 'restore') return () => Object.assign(target, stack.pop());
        if (name in target) return target[name];
        return (...args) => calls.push({ name, args });
    } });
    const draw = frame => {
        calls.length = 0;
        context.window.GameTerrain.drawWoodenWallBurn(output, wall, frame);
        assert.equal(stack.length, 0);
        assert.equal(state.globalAlpha, 1);
        assert.equal(state.globalCompositeOperation, 'source-over');
        return calls.filter(call => call.name === 'bezierCurveTo').map(call => call.args);
    };
    const first = draw(60);
    assert.ok(first.length > 0);
    assert.deepEqual(draw(60), first, 'paused simulation must not flicker');
    assert.notDeepEqual(draw(90), first, 'flames must animate as simulation advances');
    assert.equal(surfaces, 2, 'smoke and scorch sprites are created once');
    assert.equal(JSON.stringify(wall), savedWall, 'drawing must not update burn duration or damage');
    calls.length = 0;
    context.window.GameTerrain.drawWoodenWallBurn(output, wall, 60,
        [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }, { x: 0, y: 5 }]);
    assert.equal(calls.filter(call => call.name === 'bezierCurveTo').length, 0, 'flames cannot rise from chipped-away wood');
    wall.burning = false;
    assert.equal(draw(100).length, 0);
    assert.ok(calls.some(call => call.name === 'drawImage'), 'scorch remains after extinguishing');
});

test('night sight stops at walls, boxes and barrels and reaches its radius in the open', () => {
    const t = terrain();
    const open = t.visibilityPolygon(0, 0, 320, []);
    const east = points => points.find(p => Math.abs(p.y) < 0.001 && p.x > 0);
    assert.ok(Math.abs(east(open).x - 320) < 0.001);
    for (const type of ['wall', 'woodenWall', 'box', 'barrel']) {
        const blocked = t.visibilityPolygon(0, 0, 320, [{ type, x: 80, y: -30, w: 30, h: 60 }]);
        assert.ok(Math.abs(east(blocked).x - 80) < 0.001, `${type} should block sight`);
    }
    const front = { type: 'wall', x: 80, y: -30, w: 30, h: 60 };
    const hidden = { type: 'box', x: 160, y: -10, w: 20, h: 20 };
    const visibleBlockers = new Set();
    t.visibilityPolygon(0, 0, 320, [front, hidden], visibleBlockers);
    assert.ok(visibleBlockers.has(front));
    assert.ok(!visibleBlockers.has(hidden), 'an obstacle behind a wall must stay hidden');
    const dense = [];
    for (let y = -350; y < 350; y += 25) {
        for (let x = -350; x < 350; x += 25) {
            dense.push({ type: 'wall', x, y, w: 20, h: 20 });
        }
    }
    assert.ok(t.visibilityPolygon(0, 0, 320, dense).length <= 384);
});


test('ignited snow-biome wood permanently loses its snow coating', () => {
    let drawn = 0;
    const drawing = new Proxy({}, { get: (_target, name) => {
        if (name === 'createLinearGradient' || name === 'createRadialGradient') return () => ({ addColorStop() {} });
        return () => {};
    }, set: () => true });
    const context = { window: { currentTerrain: 'snow' }, document: {
        createElement: () => ({ getContext: () => drawing })
    } };
    vm.runInNewContext(source, context);
    const gameTerrain = context.window.GameTerrain;
    const out = { drawImage() { drawn++; } };
    const wall = { type: 'woodenWall', x: 100, y: 100, w: 90, h: 30, hp: 300 };
    gameTerrain.drawWallCover(out, wall);
    assert.equal(drawn, 1);
    context.GameTerrain = gameTerrain;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'physics.js'), 'utf8'), context);
    context.igniteWoodenWall(wall);
    assert.equal(wall.woodSnowMelted, true);
    gameTerrain.drawWallCover(out, wall);
    assert.equal(drawn, 1, 'fresh fire must remove the snow');
    for (let i = 0; i < 300; i++) context.updateWoodenWallBurn(wall);
    assert.equal(wall.burning, false);
    gameTerrain.drawWallCover(out, wall);
    assert.equal(drawn, 1, 'the snow must not return after the fire expires');
});
