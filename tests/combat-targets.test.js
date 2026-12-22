const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// The multiline source marker below must also match Windows checkouts.
const physics = fs.readFileSync(path.join(__dirname, '..', 'src', 'physics.js'), 'utf8').replace(/\r\n/g, '\n');
const bot = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8');
const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');

function makeBattle() {
    const context = vm.createContext({
        tank: { x: 500, y: 500, w: 38, h: 38, hp: 300, team: 0, alive: true },
        tankType: 'normal', allies: [], enemies: [], playerDrones: [], enemyDrones: [],
        objects: [], bullets: [], flames: [], particles: [], illusions: [], soundWaves: [],
        worldWidth: 1200, worldHeight: 900, currentMode: 'single', gameState: 'playing',
        navNeedsRebuild: false, window: { effectsEnabled: false },
        FIRE_COOLDOWN: 20, GameTerrain: { reloadFactor: () => 1, speedFactor: () => 1 }
    });
    vm.runInContext(physics, context);
    context.spawnParticle = () => {};
    context.spawnExplosion = () => {};
    const start = physics.indexOf('    // Обновление пуль\n    for (let i = bullets.length');
    const end = physics.indexOf('    // Обновление звуковых волн', start);
    assert.ok(start >= 0 && end > start);
    vm.runInContext(`function runBulletTick() { const terrainIndex = null; ${physics.slice(start, end)} }`, context);
    return context;
}

function bullet(team, type = 'normal', damage = 100) {
    return { x: 110, y: 110, w: 8, h: 8, vx: 0, vy: 0,
        life: 20, team, owner: team === 1 ? 'enemy' : 'player', type, damage };
}

test('the first mushroom stops the shot before a second mushroom or target', () => {
    const battle = makeBattle();
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'terrain.js'), 'utf8'), battle);
    battle.GameTerrain = battle.window.GameTerrain;
    battle.window.currentTerrain = 'mushroom';
    const target = { ...battle.tank, x: 215, y: 158 };
    battle.enemies.push({ ...target, team: 1 });
    const shot = { ...bullet(0), x: 135, y: 176, vx: 96 };
    battle.bullets.push(shot);
    battle.runBulletTick();
    assert.equal(battle.bullets.length, 0);
    assert.ok(shot.x > 135 && shot.x < 180);
    assert.equal(battle.enemies[0].hp, target.hp);
    // A mushroom still absorbs another shot while its first cloud is active.
    battle.bullets.push({ ...shot, x: 135 });
    battle.runBulletTick();
    assert.equal(battle.bullets.length, 0);
});

test('rising tides extinguish wood and stop Pyro burn on flooded targets', () => {
    const battle = makeBattle();
    const terrain = fs.readFileSync(path.join(__dirname, '..', 'src', 'terrain.js'), 'utf8');
    vm.runInContext(terrain, battle);
    battle.GameTerrain = battle.window.GameTerrain;
    battle.window.currentTerrain = 'coast';
    const wall = { type: 'woodenWall', x: 100, y: 425, w: 50, h: 50, hp: 300 };
    const dryWall = { ...wall, y: 850 };
    const legionary = { x: 340, y: 450, w: 20, h: 20, romanSummon: 'legionary' };
    battle.igniteWoodenWall(wall);
    assert.equal(wall.burning, true);
    const terrainTick = () => battle.GameTerrain.updateMovement(battle.tank, [], [], 'normal');
    for (let i = 0; i < 1120; i++) terrainTick();
    battle.updateWoodenWallBurn(wall);
    assert.equal(wall.hp, 300);
    assert.equal(wall.burning, false);
    assert.equal(wall.burnTimer, 0);
    battle.igniteWoodenWall(wall);
    battle.igniteWoodenWall(dryWall);
    assert.equal(wall.burning, false);
    assert.equal(dryWall.burning, true);
    battle.bullets.push({ ...bullet(1, 'pyroBullet', 70), x: 514, y: 514 });
    battle.runBulletTick();
    assert.equal(battle.tank.hp, 230);
    assert.equal(battle.tank.burnTimer, 0);
    battle.applyPyroBurn(legionary);
    assert.equal(legionary.burnTimer, 0);
    for (let i = 1120; i < 2520; i++) terrainTick();
    battle.igniteWoodenWall(wall);
    battle.applyPyroBurn(battle.tank);
    assert.equal(wall.burning, true);
    assert.equal(battle.tank.burnTimer, 300);
});

test('allied groups damage other groups while every group stays friendly to the player', () => {
    for (const team of [0, -1, -2, 1]) {
        const battle = makeBattle();
        const ally = { x: 100, y: 100, w: 38, h: 38, hp: 500, maxHp: 500, team: -1, alive: true, tankType: 'normal' };
        battle.allies = [ally];
        battle.bullets.push({ ...bullet(team, 'normal', 20), owner: team < 0 ? 'ally' : 'player' });
        battle.runBulletTick();
        assert.equal(ally.hp, team === -2 || team === 1 ? 480 : 500, `projectile team ${team}`);
        battle.applyDamage(119, 119, 50, 100, team);
        assert.equal(ally.hp, team === -2 || team === 1 ? 380 : 500, `area damage team ${team}`);
    }
    for (const team of [-1, -2, -3, -4]) {
        const battle = makeBattle();
        Object.assign(battle.tank, { x: 100, y: 100 });
        battle.bullets.push({ ...bullet(team), owner: 'ally' });
        battle.runBulletTick();
        battle.explodeRocket({ x: 119, y: 119, team, damage: 200 });
        assert.equal(battle.tank.hp, 300, `allied team ${team} cannot hurt the player`);
    }
});

test('ally target selection includes rival ally groups and excludes friends', () => {
    const battle = makeBattle();
    const ally = { x: 100, y: 100, team: -1, alive: true };
    const friend = { ...ally }, rival = { ...ally, x: 150, team: -2 };
    const enemy = { ...ally, x: 200, team: 1 };
    battle.allies = [ally, friend, rival]; battle.enemies = [enemy];
    battle.GameTerrain.canSee = () => true;
    vm.runInContext(bot, battle);
    const selectedTargets = battle.filterTargetsByVision(ally, [...battle.allies, ...battle.enemies]);
    assert.equal(selectedTargets.includes(rival), true);
    assert.equal(selectedTargets.includes(enemy), true);
    assert.equal(selectedTargets.includes(friend), false);
    assert.equal(battle.isCombatTargetHostile(ally, battle.tank), false);
});

test('bots require line of sight, a clear shot, and a turret aligned within weapon range', () => {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    battle.GameTerrain.canSee = () => true;
    const unit = { x: 100, y: 100, w: 38, h: 38, turretAngle: 0, tankType: 'normal', team: 1 };
    const target = { ...unit, x: 270, team: 0 };
    const wall = { x: 200, y: 70, w: 25, h: 100, type: 'wall' };
    battle.objects.push(wall);
    assert.equal(battle.filterTargetsByVision(unit, [target]).length, 0);
    assert.equal(battle.botCanAttack(unit, target), false);
    battle.objects.pop();
    assert.equal(battle.botCanAttack(unit, target), true);
    unit.turretAngle = 0.4;
    assert.equal(battle.botCanAttack(unit, target), false);
    unit.turretAngle = 0;
    unit.tankType = 'buckshot';
    assert.equal(battle.botCanAttack(unit, target), false);
    unit.tankType = 'normal';
    battle.enemies.push({ ...unit, x: 185, alive: true });
    assert.equal(battle.botCanAttack(unit, target), false);
    target.x = 900;
    assert.equal(battle.filterTargetsByVision(unit, [target]).length, 0);
});

test('a bot completes the sidestep after its hull clears the projectile line', () => {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    battle.GameTerrain.movementSpeed = speed => speed;
    const unit = { x: 350, y: 280, w: 38, h: 38, turretAngle: 0, team: 1, speed: 3, dodgeAccuracy: 1 };
    const shot = { x: 203, y: 299, w: 8, h: 8, vx: 7, vy: 0, life: 70, team: 0 };
    battle.bullets.push(shot);
    battle.window.frameCount = 1;
    assert.equal(battle.tryDodgeIncoming(unit), true);
    const side = Math.sign(unit.y - 280);
    battle.bullets.length = 0;
    for (let tick = 2; tick < 9; tick++) {
        battle.window.frameCount = tick;
        assert.equal(battle.tryDodgeIncoming(unit), true);
    }
    assert.equal(Math.sign(unit.y - 280), side);
    assert.ok(Math.abs(unit.y - 280) > 27);
});

test('under fire a bot prefers a reachable sidestep behind a wall', () => {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    battle.GameTerrain.movementSpeed = speed => speed;
    const unit = { x: 350, y: 280, w: 38, h: 38, turretAngle: 0, team: 1, speed: 3, dodgeAccuracy: 1, fireCooldown: 30 };
    const shot = { x: 203, y: 299, w: 8, h: 8, vx: 7, vy: 0, life: 70, team: 0 };
    battle.objects.push({ x: 311, y: 210, w: 18, h: 80, type: 'wall' });
    battle.bullets.push(shot);
    for (let tick = 1; tick < 24; tick++) {
        battle.window.frameCount = tick;
        battle.tryDodgeIncoming(unit);
        shot.x += shot.vx;
    }
    assert.ok(unit.y < 280);
    assert.equal(battle.botBehindCover(unit, battle.botCenter(unit), { x: 203, y: 299 }, battle.objects), true);
    assert.equal(battle.holdBotCover(unit), true);
    unit.fireCooldown = 0;
    assert.equal(battle.holdBotCover(unit), false);
});

test('a standard bot keeps moving within its firing range', () => {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    battle.GameTerrain.movementSpeed = speed => speed;
    const unit = { x: 250, y: 500, w: 38, h: 38, turretAngle: 0, team: 1, speed: 3, tankType: 'normal' };
    battle.navCell = 25;
    for (let tick = 1; tick < 20; tick++) {
        battle.window.frameCount = tick;
        battle.moveBotInCombat(unit, battle.tank, null, 0, false);
    }
    assert.ok(Math.abs(unit.y - 500) > 25);
    const range = battle.botDistance(battle.botCenter(unit), battle.botCenter(battle.tank));
    assert.ok(range >= 175 && range <= 340);
});

test('a short-range bot closes the gap while a long-range bot backs away', () => {
    for (const type of ['buckshot', 'plasma']) {
        const battle = makeBattle();
        vm.runInContext(bot, battle);
        battle.GameTerrain.movementSpeed = speed => speed;
        const unit = { x: 335, y: 500, w: 38, h: 38, turretAngle: 0, team: 1, speed: 3, tankType: type };
        battle.navCell = 25;
        for (let tick = 1; tick <= 20; tick++) {
            battle.window.frameCount = tick;
            battle.moveBotInCombat(unit, battle.tank, null, 0, false);
        }
        if (type === 'buckshot') assert.ok(unit.x > 375);
        else assert.ok(unit.x < 295);
    }
});

test('a squad follows changes to the live player position and assigns different approach angles', () => {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    battle.GameTerrain.canSee = () => true;
    battle.currentMode = 'onevsall';
    const member = (x, y) => ({ x, y, w: 38, h: 38, team: 1, alive: true, speed: 3 });
    battle.enemies = [member(250, 500), member(225, 350), member(225, 650)];
    const [lead, left, right] = battle.enemies;
    assert.equal(battle.botSquad(lead, false).contact, undefined);
    battle.window.frameCount = 12;
    const squad = battle.botSquad(lead, true);
    assert.equal(squad.lead, lead);
    assert.equal(battle.botRoleAngle(lead, squad), null);
    assert.notEqual(battle.botRoleAngle(left, squad), battle.botRoleAngle(right, squad));
    const rememberedX = squad.contact.point.x;
    battle.tank.x += 200;
    battle.window.frameCount++;
    assert.equal(battle.botSquad(left, true).contact.point.x, rememberedX + 200);
    battle.enemies.splice(0, 1);
    assert.ok(battle.enemies.includes(battle.botSquad(left, false).lead));
    battle.enemies = [member(250, 500)];
    assert.equal(battle.botSquad(battle.enemies[0], false).contact, undefined);
});

test('enemy AI follows the live player around a wall before seeing or shooting them', () => {
    for (const mode of ['custom', 'onevsall']) {
        const battle = makeBattle();
        vm.runInContext(bot, battle);
        vm.runInContext('Math.random = () => 0', battle);
        battle.console = { error: (_message, error) => { throw error; } };
        battle.currentMode = mode;
        battle.GameTerrain.canSee = () => true;
        battle.GameTerrain.movementSpeed = speed => speed;
        Object.assign(battle, { navCell: 25, navAgentW: 38, navAgentH: 38, navGrid: null, allyPathReserve: 0 });
        const unit = { x: 100, y: 500, w: 38, h: 38, team: 1, hp: 300, maxHp: 300,
            tankType: 'normal', turretAngle: 0, speed: 3, dodgeAccuracy: 0, alive: true, fireCooldown: 0 };
        const wall = { x: 230, y: 0, w: 45, h: 645, type: 'wall' };
        battle.enemies.push(unit);
        battle.objects.push(wall);
        let fired = false;
        for (let tick = 1; tick <= 240; tick++) {
            battle.window.frameCount = tick;
            battle.globalPathBudget = 1;
            if (tick === 12) battle.tank.x += 110;
            const alreadyFired = battle.bullets.length;
            battle.updateEnemyAI();
            if (tick === 12 && mode === 'onevsall') assert.equal(battle.botSquad(unit, false).contact.point.x, 629);
            if (tick === 15) assert.equal(battle.getBotAI(unit).target, null);
            assert.ok(!battle.checkRectCollision(unit, wall), mode);
            if (battle.bullets.length > alreadyFired) {
                assert.equal(battle.filterTargetsByVision(unit, [battle.tank]).length, 1, mode);
                fired = true;
                break;
            }
        }
        assert.ok(unit.y > 610, mode);
        assert.equal(fired, true, mode);
    }
});

test('a bot clears a one-tile corner when it sees the player but the wall blocks its shot', () => {
    for (const mode of ['custom', 'onevsall']) {
        const battle = makeBattle();
        vm.runInContext(bot, battle);
        vm.runInContext('Math.random = () => 0', battle);
        battle.console = { error: (_message, error) => { throw error; } };
        battle.currentMode = mode;
        battle.GameTerrain.canSee = () => true;
        battle.GameTerrain.movementSpeed = speed => speed;
        Object.assign(battle, { navCell: 25, navAgentW: 38, navAgentH: 38, navGrid: null, allyPathReserve: 0 });
        Object.assign(battle.tank, { x: 158, y: 31 });
        const unit = { x: 306, y: 59, w: 38, h: 38, team: 1, hp: 200, maxHp: 200,
            tankType: 'air', turretAngle: Math.PI, speed: 2.5, dodgeAccuracy: 0, alive: true, fireCooldown: 0 };
        battle.enemies.push(unit);
        for (let y = 25; y <= 475; y += 50) {
            for (const x of y === 25 ? [100, 350] : y === 75 ? [100, 150, 200, 250, 350] : [100, 250, 350]) {
                battle.objects.push({ x, y, w: 50, h: 50, type: 'wall' });
            }
        }
        const target = battle.botCenter(battle.tank);
        const start = battle.botCenter(unit);
        assert.equal(battle.filterTargetsByVision(unit, [battle.tank]).length, 1, mode);
        assert.equal(battle.botHasShot(unit, battle.tank, battle.botAngle(start, target)), false, mode);
        assert.equal(battle.botRouteClear(unit, start, target, battle.objects), false, mode);

        let clearedCorner = false;
        for (let tick = 1; tick <= 90; tick++) {
            battle.window.frameCount = tick;
            battle.globalPathBudget = 1;
            const shots = battle.bullets.length;
            battle.updateEnemyAI();
            assert.ok(battle.objects.every(wall => !battle.checkRectCollision(unit, wall)), mode);
            if (battle.bullets.length > shots) assert.ok(battle.botHasShot(unit, battle.tank), mode);
            if (battle.botRouteClear(unit, battle.botCenter(unit), target, battle.objects)) clearedCorner = true;
            if (clearedCorner && battle.bullets.length) break;
        }
        assert.ok(clearedCorner, mode);
        assert.ok(battle.bullets.length > 0, mode);
    }
});

test('a flanker continues its maneuver across brief visibility changes and a new sighting', () => {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    battle.currentMode = 'onevsall';
    battle.GameTerrain.movementSpeed = speed => speed;
    battle.navCell = 25;
    battle.globalPathBudget = 1;
    const member = (x, y) => ({ x, y, w: 38, h: 38, tankType: 'normal', team: 1, speed: 3, alive: true });
    const lead = member(340, 500), flank = member(180, 320), opposite = member(170, 685);
    battle.enemies.push(lead, flank, opposite);
    battle.window.frameCount = 1;
    const squad = battle.botSquad(lead, true);
    const brain = battle.getBotAI(flank);
    battle.moveBotInCombat(flank, battle.tank, squad, 0, false);
    const order = brain.squadOrder;
    const destination = order.point;
    const before = battle.botDistance(battle.botCenter(flank), destination);
    for (let tick = 2; tick <= 18; tick++) {
        battle.window.frameCount = tick;
        if (tick === 8) {
            battle.tank.y += 170;
            battle.botSquad(lead, true);
        }
        if (tick % 2) battle.moveBotInCombat(flank, battle.tank, squad, 0, false);
        else battle.updateBotSearch(flank, brain, squad, 0, false);
        assert.equal(brain.squadOrder, order);
        assert.equal(order.point, destination);
    }
    assert.ok(battle.botDistance(battle.botCenter(flank), destination) < before - 25);
    assert.equal(squad.lead, lead);
    assert.ok(Math.sign(squad.flankSlots.get(flank)) !== Math.sign(squad.flankSlots.get(opposite)));
});

test('a bot leads a moving target with projectile speed and falls back when the forecast enters a wall', () => {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    battle.GameTerrain.canSee = () => true;
    const unit = { x: 280, y: 500, w: 38, h: 38, team: 1, tankType: 'normal', turretAngle: 0 };
    battle.window.frameCount = 1;
    battle.rememberBotTarget(unit, [battle.tank], null);
    battle.window.frameCount++;
    battle.tank.y += 2;
    battle.rememberBotTarget(unit, [battle.tank], null);
    const normalAim = battle.botAimHitbox(unit, battle.tank);
    assert.ok(normalAim.y > battle.tank.y + 55);
    unit.tankType = 'plasma';
    assert.ok(battle.botAimHitbox(unit, battle.tank).y < normalAim.y);
    unit.tankType = 'normal';
    unit.turretAngle = battle.botAngle(battle.botCenter(unit), battle.botCenter(normalAim));
    assert.equal(battle.botCanAttack(unit, battle.tank), true);
    battle.objects.push({ x: 480, y: 555, w: 100, h: 20, type: 'wall' });
    assert.equal(battle.botAimHitbox(unit, battle.tank), battle.tank);
    battle.objects.length = 0;
    battle.window.frameCount++;
    battle.tank.y -= 2;
    battle.rememberBotTarget(unit, [battle.tank], null);
    assert.ok(battle.botAimHitbox(unit, battle.tank).y < battle.tank.y);
});

test('a short-range bot presses only after seeing a shot and lets the inferred reload expire', () => {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    battle.GameTerrain.canSee = () => true;
    battle.GameTerrain.movementSpeed = speed => speed;
    battle.navCell = 25;
    const unit = { x: 400, y: 500, w: 38, h: 38, team: 1, tankType: 'fire', speed: 3, turretAngle: 0 };
    battle.tankType = 'plasma';
    const brain = battle.getBotAI(unit);
    battle.window.frameCount = 1;
    battle.rememberBotTarget(unit, [battle.tank], null);
    battle.moveBotInCombat(unit, battle.tank, null, 0, false);
    assert.equal(brain.intent, 'strafe');
    battle.bullets.push({ x: 483, y: 519, vx: -8, vy: 0, life: 200, owner: 'player', team: 0 });
    battle.window.frameCount++;
    battle.rememberBotTarget(unit, [battle.tank], null);
    battle.moveBotInCombat(unit, battle.tank, null, 0, false);
    assert.equal(brain.intent, 'press');
    const expiry = brain.enemyReload.until;
    battle.window.frameCount = expiry + 1;
    battle.rememberBotTarget(unit, [battle.tank], null);
    battle.moveBotInCombat(unit, battle.tank, null, 0, false);
    assert.equal(brain.enemyReload.until, expiry);
    assert.notEqual(brain.intent, 'press');
});

test('a wounded lead hands off to a healthy teammate while the other flank holds its assignment', () => {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    battle.currentMode = 'onevsall';
    battle.GameTerrain.movementSpeed = speed => speed;
    battle.navCell = 25;
    const member = (x, y) => ({ x, y, w: 38, h: 38, team: 1, hp: 300, maxHp: 300, alive: true, speed: 3 });
    const lead = member(370, 500), next = member(310, 430), flank = member(240, 620);
    battle.enemies.push(lead, next, flank);
    const squad = battle.botSquad(lead, true);
    assert.equal(squad.lead, lead);
    const angle = battle.botRoleAngle(flank, squad);
    lead.hp = 100;
    battle.botSquad(next, false);
    assert.equal(squad.lead, next);
    assert.equal(battle.botRoleAngle(flank, squad), angle);
    assert.equal(battle.botSupport(lead, battle.getBotAI(lead), squad, 0, [], false), true);
    assert.ok(lead.x < 370);
    lead.hp = 200;
    battle.botSquad(lead, false);
    assert.equal(squad.relieved.has(lead), false);
    assert.equal(squad.lead, next);
});

test('a ranged bot takes a reachable wall position while reloading and releases it when ready', () => {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    battle.GameTerrain.movementSpeed = speed => speed;
    battle.navCell = 25;
    const unit = { x: 350, y: 280, w: 38, h: 38, team: 1, tankType: 'plasma', fireCooldown: 100, speed: 3 };
    Object.assign(battle.tank, { x: 150, y: 280 });
    const wall = { x: 310, y: 150, w: 18, h: 140, type: 'wall' };
    battle.objects.push(wall);
    const brain = battle.getBotAI(unit);
    assert.equal(battle.botReloadCover(unit, brain, battle.tank, 0, [wall], null), true);
    assert.ok(unit.x > 350 && unit.y < 280);
    assert.ok(battle.botBehindCover(unit, brain.reloadCover.point, battle.botCenter(battle.tank), [wall]));
    unit.fireCooldown = 0;
    assert.equal(battle.botReloadCover(unit, brain, null, 0, [wall], null), false);
    assert.equal(brain.reloadCover, null);
});

function makeTacticalBattle() {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    vm.runInContext('Math.random = () => 0', battle);
    battle.console = { error: (_message, error) => { throw error; } };
    battle.currentMode = 'custom';
    battle.GameTerrain.canSee = () => true;
    battle.GameTerrain.movementSpeed = speed => speed;
    Object.assign(battle, { navCell: 25, navAgentW: 38, navAgentH: 38, navGrid: null, allyPathReserve: 0, medicalZones: [] });
    return battle;
}

test('a wounded bot retreats and a nearby teammate covers it from 20000 trophies', () => {
    for (const trophies of [19999, 20000]) {
        const battle = makeTacticalBattle();
        vm.runInContext('Math.random = () => 0.99', battle);
        battle.setBattleBotDifficulty(trophies);
        const wounded = { x: 275, y: 500, w: 38, h: 38, team: 1, hp: 90, maxHp: 300, alive: true,
            tankType: 'normal', speed: 3, turretAngle: 0, fireCooldown: 80, dodgeAccuracy: 0 };
        const guard = { ...wounded, x: 290, y: 568, hp: 300, fireCooldown: 0,
            turretAngle: battle.botAngle({ x: 309, y: 587 }, battle.botCenter(battle.tank)) };
        battle.enemies.push(wounded, guard);
        const start = battle.botCenter(wounded);
        battle.window.frameCount = 1;
        battle.globalPathBudget = 2;
        battle.updateEnemyAI();
        if (trophies < 20000) {
            assert.equal(battle.bullets.length, 0);
        } else {
            assert.ok(battle.botDistance(start, battle.botCenter(wounded)) > 2);
            assert.ok(wounded.x < 275);
            assert.ok(battle.bullets.some(shot => shot.sourceUnit === guard));
            const first = battle.botCenter(wounded);
            const obstacle = { x: first.x - 56, y: first.y - 23, w: 33, h: 46, type: 'wall' };
            battle.objects.push(obstacle);
            for (let frame = 2; frame <= 20; frame++) {
                battle.window.frameCount = frame;
                battle.globalPathBudget = 2;
                battle.updateEnemyAI();
                assert.equal(battle.checkRectCollision(wounded, obstacle), false);
            }
            assert.ok(battle.botDistance(first, battle.botCenter(wounded)) > 20);
        }
    }
});

test('a defending bot ducks and changes sides after a feint at 20000 trophies', () => {
    for (const fired of [false, true]) {
        const battle = makeTacticalBattle();
        vm.runInContext('Math.random = () => 0.99', battle);
        battle.setBattleBotDifficulty(20000);
        battle.tankType = 'plasma';
        Object.assign(battle.tank, { x: 450, y: 400 });
        const bot = { x: 250, y: 400, w: 38, h: 38, team: 1, hp: 300, maxHp: 300, alive: true,
            tankType: 'normal', speed: 3, turretAngle: 0, fireCooldown: 0, dodgeAccuracy: 0 };
        battle.enemies.push(bot);
        battle.getBotAI(bot).enemyReload = { target: battle.tank, seenAt: -120, until: -20 };
        const wall = { x: 310, y: 380, w: 55, h: 80, type: 'wall' };
        battle.objects.push(wall);
        let exposedAt = null;
        let duckedAt = null;
        let changedSide = false;
        for (let frame = 1; frame <= 145; frame++) {
            battle.window.frameCount = frame;
            battle.globalPathBudget = 2;
            battle.updateEnemyAI();
            const plan = battle.getBotAI(bot).wallFeint;
            if (!exposedAt && plan?.exposedAt !== undefined) {
                exposedAt = frame;
                if (fired) {
                    const player = battle.botCenter(battle.tank);
                    const angle = battle.botAngle(player, battle.botCenter(bot));
                    battle.bullets.push({ ...battle.botOffset(player, angle, 28), vx: Math.cos(angle) * 8,
                        vy: Math.sin(angle) * 8, life: 100, owner: 'player', team: 0, sourceUnit: battle.tank });
                }
            }
            if (plan?.phase === 'duck') duckedAt ??= frame;
            if (plan?.phase === 'flank' && Math.abs(bot.y - 400) > 5 && Math.sign(bot.y - 400) === -plan.side) changedSide = true;
            assert.equal(battle.checkRectCollision(bot, wall), false);
            if (changedSide) break;
        }
        assert.ok(exposedAt && duckedAt && changedSide, `bait ${fired}`);
        assert.equal(duckedAt - exposedAt, fired ? 1 : 20);
    }
});

test('a bot keeps pursuing without a suitable opening for a feint', () => {
    for (const tankType of ['normal', 'buckshot']) {
        const battle = makeTacticalBattle();
        battle.setBattleBotDifficulty(20000);
        Object.assign(battle.tank, { x: 450, y: 400 });
        const bot = { x: 250, y: 400, w: 38, h: 38, team: 1, hp: 300, maxHp: 300, alive: true,
            tankType, speed: 3, turretAngle: 0, fireCooldown: 0, dodgeAccuracy: 0 };
        battle.enemies.push(bot);
        const brain = battle.getBotAI(bot);
        if (tankType === 'buckshot') brain.enemyReload = { target: battle.tank, seenAt: -120, until: -20 };
        battle.objects.push({ x: 310, y: 380, w: 55, h: 80, type: 'wall' });
        for (let frame = 1; frame <= 40; frame++) {
            battle.window.frameCount = frame;
            battle.globalPathBudget = 2;
            battle.updateEnemyAI();
            assert.equal(brain.wallFeint, undefined, tankType);
        }
        assert.ok(bot.x > 250, tankType);
    }
});

test('pursuit and the squad stop updating the position of a concealed player', () => {
    for (const concealment of ['spores', 'burrow', 'blindness', 'darkness']) {
        for (const mode of ['custom', 'onevsall']) {
            const battle = makeTacticalBattle();
            battle.currentMode = mode;
            battle.setBattleBotDifficulty(10000);
            vm.runInContext('Math.random = () => 0.99', battle);
            Object.assign(battle.tank, { x: 315, y: 192 });
            const unit = { x: 25, y: 192, w: 38, h: 38, team: 1, hp: 300, alive: true,
                tankType: 'normal', turretAngle: 0, speed: 0, fireCooldown: 0, dodgeAccuracy: 0 };
            battle.enemies.push(unit);
            const tick = frame => {
                battle.window.frameCount = frame;
                battle.globalPathBudget = 2;
                battle.updateEnemyAI();
            };
            tick(1);
            const brain = battle.getBotAI(unit);
            const last = brain.contact;
            assert.equal(last.target, battle.tank);
            const squad = battle.botSquad(unit, false);
            const shared = squad?.contact;
            if (concealment === 'spores' || concealment === 'darkness') {
                battle.window.currentTerrain = concealment === 'spores' ? 'mushroom' : 'night';
                vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'terrain.js'), 'utf8'), battle);
                battle.GameTerrain = battle.window.GameTerrain;
                if (concealment === 'spores') {
                    Object.assign(battle.tank, { x: 161, y: 192 });
                    battle.GameTerrain.hitMushrooms(220, 176, 140, 176);
                    for (let i = 0; i < 35; i++) battle.GameTerrain.updateMovement(battle.tank, [], [], 'normal');
                } else {
                    battle.tank.x = 720;
                }
            } else if (concealment === 'burrow') {
                battle.tankType = 'burovoy';
                battle.tank.burovoyBurrowActive = true;
                battle.tank.y += 170;
            } else {
                unit.sandBlindTimer = 30;
                battle.tank.y += 170;
            }
            assert.equal(battle.filterTargetsByVision(unit, [battle.tank]).length, 0, concealment);
            tick(2);
            const location = brain.pursuitAnchor || squad?.contact.point;
            assert.ok(!location || location.x === last.point.x && location.y === last.point.y, `${mode} ${concealment}`);
            assert.equal(brain.target, null);
            assert.equal(brain.contact, last);
            if (squad) assert.equal(squad.contact, shared);
            assert.equal(battle.bullets.length, 0);
        }
    }
});

test('advanced bots close during an observed reload and fire back as soon as they have a shot', () => {
    for (const trophies of [9999, 10000]) for (const type of ['fire', 'normal']) {
        const battle = makeTacticalBattle();
        vm.runInContext('Math.random = () => 0.99', battle);
        battle.setBattleBotDifficulty(trophies);
        battle.tankType = 'plasma';
        const unit = { x: type === 'fire' ? 380 : 250, y: 500, w: 38, h: 38, team: 1, hp: 300,
            alive: true, tankType: type, speed: 3, turretAngle: 0, fireCooldown: 0, dodgeAccuracy: 0 };
        battle.enemies.push(unit);
        const shot = { x: 490, y: 519, w: 10, h: 10, vx: -8, vy: 0, life: 60, team: 0, owner: 'player' };
        battle.bullets.push(shot);
        const before = unit.x;
        battle.window.frameCount = 1;
        battle.globalPathBudget = 2;
        battle.updateEnemyAI();
        if (type === 'normal') {
            assert.equal(battle.bullets.some(bullet => bullet.sourceUnit === unit), trophies >= 10000);
        } else if (trophies >= 10000) {
            assert.ok(unit.x > before && battle.getBotAI(unit).position.x > unit.x + 19);
            const brain = battle.getBotAI(unit);
            battle.bullets.length = 0;
            battle.window.frameCount = brain.enemyReload.until + 1;
            battle.updateEnemyAI();
            assert.equal(brain.reloadAttack, null);
        }
    }
});

test('an advanced bot follows a spore flank after losing sight inside the cloud', () => {
    const battle = makeTacticalBattle();
    battle.setBattleBotDifficulty(10000);
    Object.assign(battle.tank, { x: 520, y: 500 });
    const unit = { x: 290, y: 500, w: 38, h: 38, team: 1, hp: 300, alive: true,
        tankType: 'normal', speed: 3, turretAngle: 0, fireCooldown: 100, dodgeAccuracy: 0 };
    const cloud = { x: 415, y: 435, radius: 52, remaining: 240 };
    battle.GameTerrain.forEachSporeCover = visit => visit(cloud);
    battle.GameTerrain.canSee = observer => battle.botDistance(battle.botCenter(observer), cloud) >= 35;
    battle.enemies.push(unit);
    let concealed = false;
    let crossed = false;
    for (let frame = 1; frame <= 95; frame++) {
        battle.window.frameCount = frame;
        battle.globalPathBudget = 2;
        battle.updateEnemyAI();
        const brain = battle.getBotAI(unit);
        const distance = battle.botDistance(battle.botCenter(unit), cloud);
        if (distance < 20 && !brain.target) concealed = true;
        if (concealed && distance > 50) {
            crossed = true;
            break;
        }
    }
    assert.ok(crossed);
});

test('advanced aiming leads slow shots and places poison at the fuse-time position', () => {
    for (const type of ['normal', 'toxic']) {
        const battle = makeTacticalBattle();
        const unit = { x: type === 'toxic' ? 150 : 115, y: 500, w: 38, h: 38,
            team: 1, tankType: type, turretAngle: 0 };
        battle.window.frameCount = 1;
        battle.rememberBotTarget(unit, [battle.tank]);
        battle.tank.y += 1.5;
        battle.window.frameCount++;
        const brain = battle.getBotAI(unit);
        battle.rememberBotTarget(unit, [battle.tank]);
        assert.equal(brain.targetVelocity.y, 1.5);
        battle.setBattleBotDifficulty(9999);
        const basic = battle.botAimHitbox(unit, battle.tank);
        battle.setBattleBotDifficulty(10000);
        const advanced = battle.botAimHitbox(unit, battle.tank);
        assert.ok(advanced.y > basic.y, type);
        if (type === 'toxic') assert.equal(advanced.y - battle.tank.y, 49 * 1.5);
        const heading = battle.botAngle(battle.botCenter(unit), battle.botCenter(advanced));
        assert.equal(battle.botHasShot(unit, battle.tank, heading, undefined, undefined, advanced), true);
    }
});

test('a wounded Burovoy emerges behind cover away from an ongoing fight', () => {
    for (const trophies of [9999, 10000]) {
        const battle = makeTacticalBattle();
        battle.setBattleBotDifficulty(trophies);
        Object.assign(battle.tank, { x: 335, y: 500 });
        const unit = { x: 250, y: 500, w: 38, h: 38, team: 1, hp: 140, maxHp: 600, alive: true,
            tankType: 'burovoy', speed: 2.3, turretAngle: 0, fireCooldown: 0, dodgeAccuracy: 0 };
        const wall = { x: 160, y: 380, w: 45, h: 260, type: 'wall' };
        const first = { ...unit, x: 75, team: 2, tankType: 'normal', isDummy: true };
        const second = { ...first, x: 120, team: 3 };
        battle.getBotAI(first).target = second;
        battle.getBotAI(second).target = first;
        battle.objects.push(wall);
        battle.enemies.push(unit, first, second);
        let burrowed = false;
        for (let frame = 1; frame <= 150; frame++) {
            battle.window.frameCount = frame;
            battle.globalPathBudget = 2;
            battle.updateEnemyAI();
            if (frame === 1 && trophies === 9999) {
                assert.equal(unit.burovoyBurrowActive, false);
                break;
            }
            burrowed ||= unit.burovoyBurrowActive;
            if (burrowed && !unit.burovoyBurrowActive) break;
        }
        if (trophies >= 10000) {
            assert.ok(burrowed);
            assert.equal(unit.burovoyBurrowActive, false);
            const exit = battle.botCenter(unit);
            assert.ok(battle.botBehindCover(unit, exit, battle.botCenter(battle.tank), [wall]));
            assert.ok(battle.botDistance(exit, battle.botCenter(first)) >= 98);
            assert.ok(battle.botDistance(exit, battle.botCenter(second)) >= 98);
        }
    }
});

test('battle launch snapshots the shared trophy tier at every boundary', () => {
    const battle = makeTacticalBattle();
    Object.assign(battle, { restoreCombatForm() {}, document: {}, pauseAfterLoad: false, tankType: 'normal' });
    battle.window.renderActiveGameFrame = () => {};
    battle.window.GameLoading = { run: prepare => prepare() };
    const start = main.indexOf('function loadBattle(');
    const end = main.indexOf('function prepareBattle(', start);
    vm.runInContext(main.slice(start, end), battle);
    for (const [trophies, below] of [[0, 100], [99, 100], [100, 500], [499, 500], [500, 1000],
        [999, 1000], [1000, 1500], [1499, 1500], [1500, 2000], [1999, 2000], [2000, 3000],
        [2999, 3000], [3000, 5000], [4999, 5000], [5000, undefined], [8000, undefined]]) {
        battle.trophies = trophies;
        battle.loadBattle(() => {});
        assert.equal(battle.getBattleBotDifficulty()?.below, below, trophies);
    }
    battle.trophies = 0;
    assert.equal(battle.getBattleBotDifficulty(), null);
    battle.loadBattle(() => {});
    assert.equal(battle.getBattleBotDifficulty().below, 100);
});

test('a novice bot can ignore a projectile for its full flight', () => {
    const battle = makeTacticalBattle();
    const unit = { x: 350, y: 280, w: 38, h: 38, team: 1, tankType: 'normal', speed: 3, dodgeAccuracy: 1 };
    const shot = { x: 300, y: 299, w: 8, h: 8, vx: 7, vy: 0, life: 70, team: 0 };
    battle.bullets.push(shot);
    battle.setBattleBotDifficulty(100);
    vm.runInContext('Math.random = () => 0.5', battle);
    assert.equal(battle.tryDodgeIncoming(unit), false);
    vm.runInContext('Math.random = () => 0', battle);
    shot.x += shot.vx;
    assert.equal(battle.tryDodgeIncoming(unit), false);
    battle.bullets[0] = { ...shot };
    assert.equal(battle.tryDodgeIncoming(unit), true);
    assert.notEqual(unit.y, 280);
});

test('a hostile bot cuts ahead only at 10000 trophies and releases the plan on a reversal', () => {
    for (const trophies of [9999, 10000]) {
        const battle = makeTacticalBattle();
        battle.setBattleBotDifficulty(trophies);
        Object.assign(battle.tank, { x: 520, y: 500 });
        const unit = { x: 614, y: 420, w: 38, h: 38, team: 1, hp: 300, alive: true,
            tankType: 'normal', speed: 3, turretAngle: 0, fireCooldown: 100, dodgeAccuracy: 0 };
        battle.enemies.push(unit);
        const tick = frame => {
            battle.window.frameCount = frame;
            battle.globalPathBudget = 2;
            battle.updateEnemyAI();
        };
        tick(1);
        const before = unit.y;
        battle.tank.x += 3;
        tick(2);
        const brain = battle.getBotAI(unit);
        if (trophies === 9999) {
            assert.equal(brain.interceptPlan, undefined);
            assert.ok(unit.y < before);
            continue;
        }
        const plan = brain.interceptPlan;
        assert.ok(plan.point.x > battle.botCenter(battle.tank).x);
        assert.ok(unit.y > before);
        battle.tank.x += 3;
        tick(3);
        assert.equal(brain.interceptPlan, plan);
        battle.tank.x -= 3;
        tick(4);
        assert.equal(brain.interceptPlan, null);
    }
});

test('interception rejects a shortcut blocked by a wall and assigns at most one enemy', () => {
    for (const blocked of [false, true]) {
        const battle = makeTacticalBattle();
        battle.setBattleBotDifficulty(10000);
        Object.assign(battle.tank, { x: 520, y: 500 });
        const first = { x: 614, y: 420, w: 38, h: 38, team: 1, hp: 300, alive: true,
            tankType: 'normal', speed: 3, turretAngle: 0, fireCooldown: 100, dodgeAccuracy: 0 };
        const second = { ...first, y: 580 };
        battle.enemies.push(first, second);
        if (blocked) battle.objects.push({ x: 630, y: 475, w: 150, h: 20, type: 'wall' });
        for (let frame = 1; frame <= 2; frame++) {
            battle.window.frameCount = frame;
            battle.globalPathBudget = 2;
            battle.updateEnemyAI();
            battle.tank.x += 3;
        }
        assert.equal(!!battle.getBotAI(first).interceptPlan, !blocked);
        assert.equal(!!battle.getBotAI(second).interceptPlan, blocked);
    }
});

test('at 10000 trophies a bot learns a repeated peek and adapts when the player changes sides', () => {
    for (const trophies of [9999, 10000]) {
        const battle = makeTacticalBattle();
        vm.runInContext('Math.random = () => 0.99', battle);
        battle.setBattleBotDifficulty(trophies);
        const unit = { x: 200, y: 400, w: 38, h: 38, team: 1, hp: 300, alive: true,
            tankType: 'normal', speed: 0, turretAngle: 0, fireCooldown: 0, dodgeAccuracy: 0 };
        battle.enemies.push(unit);
        battle.objects.push({ x: 310, y: 360, w: 55, h: 120, type: 'wall' });
        battle.tank.x = 450;
        let frame = 0;
        const stay = (y, steps = 10) => {
            battle.tank.y = y;
            for (let step = 0; step < steps; step++) {
                battle.window.frameCount = ++frame;
                battle.globalPathBudget = 2;
                battle.updateEnemyAI();
            }
        };
        const lookAt = y => battle.botAngle(battle.botCenter(unit), { x: battle.tank.x + 19, y: y + 19 });
        stay(205);
        stay(400);
        stay(205);
        stay(400);
        assert.ok(battle.botAngleError(unit.turretAngle, lookAt(400)) < 0.08, 'one peek should be insufficient');
        stay(205);
        stay(400);
        const learned = trophies === 10000;
        const hiddenAim = learned ? 205 : 400;
        assert.ok(battle.botAngleError(unit.turretAngle, lookAt(hiddenAim)) < 0.12, trophies);
        assert.equal(battle.bullets.length, 0);
        stay(400, 28);
        assert.ok(battle.botAngleError(unit.turretAngle, lookAt(400)) < 0.08, 'waiting for a peek should expire');

        stay(615);
        stay(400);
        assert.ok(battle.botAngleError(unit.turretAngle, lookAt(400)) < 0.08, 'a peek on the opposite side resets the habit');
        stay(615);
        stay(400);
        assert.ok(battle.botAngleError(unit.turretAngle, lookAt(learned ? 615 : 400)) < 0.12, trophies);
        assert.equal(battle.bullets.length, 0);
    }
});

test('low trophies can draw ranged bots closer and tactical cover starts at 1000', () => {
    const battle = makeTacticalBattle();
    const unit = { x: 350, y: 280, w: 38, h: 38, team: 1, tankType: 'plasma', speed: 3, fireCooldown: 100 };
    Object.assign(battle.tank, { x: 150, y: 280 });
    const wall = { x: 310, y: 150, w: 18, h: 140, type: 'wall' };
    const brain = battle.getBotAI(unit);
    battle.setBattleBotDifficulty(0);
    battle.moveBotInCombat(unit, battle.tank, null, 0, false);
    assert.ok(unit.x < 350);
    unit.x = 350;
    unit.y = 280;
    battle.objects.push(wall);
    battle.setBattleBotDifficulty(999);
    assert.equal(battle.botReloadCover(unit, brain, battle.tank, 0, [wall], null), false);
    battle.setBattleBotDifficulty(1000);
    assert.equal(battle.botReloadCover(unit, brain, battle.tank, 0, [wall], null), true);
});

test('mid-tier bots can charge Ice too early, while full difficulty predicts the target', () => {
    for (const [trophies, early] of [[500, true], [4999, true], [5000, false]]) {
        const battle = makeTacticalBattle();
        const unit = { x: 350, y: 500, w: 38, h: 38, team: 1, tankType: 'ice', turretAngle: 0, fireCooldown: 0 };
        battle.setBattleBotDifficulty(trophies);
        battle.window.frameCount = 1;
        battle.rememberBotTarget(unit, [battle.tank], null);
        battle.window.frameCount++;
        battle.tank.x += 4;
        battle.rememberBotTarget(unit, [battle.tank], null);
        assert.equal(battle.tryBotAbility(unit, [battle.tank], 'enemy'), early, trophies);
        assert.equal(unit.ultimateTimer, early ? 30 : undefined, trophies);
    }
});

test('bots in ordinary and custom battles drive around another tank in the open', () => {
    for (const mode of ['single', 'team', 'custom', 'onevsall']) {
        const battle = makeTacticalBattle();
        battle.currentMode = mode;
        Object.assign(battle.tank, { x: 640, y: 310, hp: 20000 });
        const mover = { x: 185, y: 310, w: 38, h: 38, team: 1, hp: 300, alive: true,
            tankType: 'normal', speed: 3, turretAngle: 0, fireCooldown: 0, dodgeAccuracy: 0 };
        const blockingTank = { ...mover, x: 240, isDummy: true };
        battle.enemies.push(blockingTank, mover);
        let idle = 0;
        for (let tick = 1; tick <= 90 && mover.x < 290; tick++) {
            const before = battle.botCenter(mover);
            battle.window.frameCount = tick;
            battle.globalPathBudget = 2;
            battle.updateEnemyAI();
            idle = battle.botDistance(before, battle.botCenter(mover)) < 0.01 ? idle + 1 : 0;
            assert.ok(idle < 8, `${mode} at tick ${tick}`);
            assert.equal(battle.checkRectCollision(mover, blockingTank), false, mode);
        }
        assert.ok(mover.x >= 290, mode);
    }
});

test('a miner resumes movement on arriving at its retreat point', () => {
    const battle = makeTacticalBattle();
    Object.assign(battle.tank, { x: 385, y: 310 });
    const miner = { x: 240, y: 310, w: 38, h: 38, team: 1, hp: 300, alive: true,
        tankType: 'mine', speed: 3, turretAngle: 0, fireCooldown: 50 };
    const brain = battle.getBotAI(miner);
    brain.mineRetreatPoint = battle.botCenter(miner);
    brain.mineRetreatUntil = 42;
    battle.window.frameCount = 21;
    battle.moveBotInCombat(miner, battle.tank, null, 0, false);
    assert.equal(brain.mineRetreatUntil, 0);
    assert.ok(miner.x > 240);
});

test('a squad lead keeps moving around cover when its firing lane is blocked', () => {
    const battle = makeTacticalBattle();
    battle.currentMode = 'onevsall';
    Object.assign(battle.tank, { x: 630, y: 430, hp: 15000 });
    const lead = { x: 300, y: 425, w: 38, h: 38, team: 1, hp: 300, alive: true,
        tankType: 'normal', speed: 3, turretAngle: 0, fireCooldown: 0, dodgeAccuracy: 0 };
    battle.enemies.push(lead, { ...lead, x: 105, y: 280 }, { ...lead, x: 130, y: 620 });
    const wall = { x: 420, y: 225, w: 50, h: 430, type: 'wall' };
    battle.objects.push(wall);
    let idleTicks = 0;
    let crossed = false;
    for (let tick = 1; tick <= 240; tick++) {
        battle.globalPathBudget = 3;
        battle.window.frameCount = tick;
        const before = battle.botCenter(lead);
        battle.updateEnemyAI();
        assert.equal(battle.checkRectCollision(lead, wall), false);
        if (lead.x >= wall.x + wall.w) {
            crossed = true;
            break;
        }
        idleTicks = battle.botDistance(before, battle.botCenter(lead)) < 0.01 ? idleTicks + 1 : 0;
        assert.ok(idleTicks < 32, `stationary at tick ${tick}`);
    }
    assert.equal(crossed, true);
});

test('a pursuing bot aims at the player while its hull drives around a wall', () => {
    const battle = makeTacticalBattle();
    Object.assign(battle.tank, { x: 480, y: 250 });
    const unit = { x: 270, y: 250, w: 38, h: 38, team: 1, hp: 300, alive: true,
        tankType: 'normal', speed: 2.5, turretAngle: -Math.PI / 2, fireCooldown: 0, dodgeAccuracy: 0 };
    battle.enemies.push(unit);
    battle.objects.push({ x: 350, y: 0, w: 50, h: 440, type: 'wall' });
    for (let tick = 1; tick <= 35; tick++) {
        battle.globalPathBudget = 2;
        battle.window.frameCount = tick;
        battle.updateEnemyAI();
    }
    const headingToPlayer = battle.botAngle(battle.botCenter(unit), battle.botCenter(battle.tank));
    assert.equal(battle.filterTargetsByVision(unit, [battle.tank]).length, 0);
    assert.ok(unit.y > 275);
    assert.ok(battle.botAngleError(unit.baseAngle, headingToPlayer) > 0.5);
    assert.ok(battle.botAngleError(unit.turretAngle, headingToPlayer) < 0.08);
    assert.equal(battle.bullets.length, 0);
});

test('Burovoy can circle its target in melee without repeatedly driving into its hull', () => {
    const battle = makeTacticalBattle();
    Object.assign(battle.tank, { x: 620, y: 470, hp: 15000 });
    const unit = { x: 180, y: 440, w: 38, h: 38, team: 1, hp: 600, alive: true,
        tankType: 'burovoy', speed: 2.3, turretAngle: 0, fireCooldown: 0, dodgeAccuracy: 0 };
    battle.enemies.push(unit);
    let idleTicks = 0;
    for (let tick = 1; tick <= 300; tick++) {
        battle.globalPathBudget = 2;
        battle.window.frameCount = tick;
        const before = battle.botCenter(unit);
        battle.updateEnemyAI();
        idleTicks = battle.botDistance(before, battle.botCenter(unit)) < 0.01 ? idleTicks + 1 : 0;
        assert.ok(idleTicks < 10, `stationary at tick ${tick}`);
    }
    assert.ok(battle.tank.hp < 15000);
});

test('Burovoy crosses a wall to a free exit and saves its burrow for reachable exits', () => {
    const battle = makeTacticalBattle();
    const unit = { x: 270, y: 500, w: 38, h: 38, team: 1, hp: 600, alive: true,
        tankType: 'burovoy', speed: 2.3, turretAngle: 0, fireCooldown: 0, dodgeAccuracy: 0 };
    const wall = { x: 350, y: 350, w: 50, h: 300, type: 'wall' };
    battle.enemies.push(unit);
    battle.objects.push(wall);
    assert.equal(battle.filterTargetsByVision(unit, [battle.tank]).length, 0);
    let crossedUnderground = false;
    for (let tick = 1; tick <= 160; tick++) {
        battle.window.frameCount = tick;
        battle.globalPathBudget = 1;
        battle.updateEnemyAI();
        if (battle.checkRectCollision(unit, wall)) {
            assert.equal(unit.burovoyBurrowActive, true);
            crossedUnderground = true;
        }
        if (crossedUnderground && !unit.burovoyBurrowActive) break;
    }
    assert.ok(crossedUnderground);
    assert.equal(unit.burovoyBurrowActive, false);
    assert.ok(unit.x > wall.x + wall.w);
    assert.ok(unit.burovoyUltCooldown > 0);

    Object.assign(unit, { x: 270, burovoyUltCooldown: 0 });
    wall.w = 290;
    battle.tank.x = 665;
    battle.updateEnemyAI();
    assert.equal(unit.burovoyBurrowActive, false);
    assert.equal(unit.burovoyUltCooldown, 0);
});

test('Plasma spends a blast to open a drivable lane and saves it if another blocker remains', () => {
    const battle = makeTacticalBattle();
    const unit = { x: 270, y: 500, w: 38, h: 38, team: 1, hp: 300, alive: true,
        tankType: 'plasma', speed: 2.5, turretAngle: -Math.PI / 2, fireCooldown: 0, dodgeAccuracy: 0 };
    const wall = { x: 350, y: 400, w: 50, h: 250, type: 'wall' };
    const barrel = { x: 419, y: 494, w: 50, h: 50, type: 'barrel' };
    battle.enemies.push(unit);
    battle.objects.push(wall, barrel);
    assert.equal(battle.filterTargetsByVision(unit, [battle.tank]).length, 0);
    battle.globalPathBudget = 1;
    battle.updateEnemyAI();
    assert.equal(battle.bullets.length, 0);
    assert.equal(unit.plasmaBlastUsed, undefined);

    battle.objects.pop();
    Object.assign(wall, { y: 494, h: 50 });
    battle.globalPathBudget = 1;
    battle.updateEnemyAI();
    assert.equal(unit.plasmaBlastUsed, undefined);

    Object.assign(wall, { y: 400, h: 250 });
    for (let tick = 1; tick <= 22 && !battle.bullets.length; tick++) {
        battle.window.frameCount = tick;
        battle.globalPathBudget = 1;
        battle.updateEnemyAI();
    }
    assert.equal(unit.plasmaBlastUsed, 1);
    assert.equal(battle.bullets.length, 1);
    assert.equal(battle.bullets[0].type, 'plasmaBlast');
    assert.equal(battle.bullets[0].sourceUnit, unit);
    for (let i = 0; i < 16 && battle.objects.includes(wall); i++) battle.runBulletTick();
    assert.ok(!battle.objects.includes(wall));
    assert.equal(battle.navNeedsRebuild, true);
    assert.ok(battle.botRouteClear(unit, battle.botCenter(unit), battle.botCenter(battle.tank), battle.objects));
});

test('a short-range bot keeps approaching its cover after the player disappears behind it', () => {
    const battle = makeTacticalBattle();
    Object.assign(battle.tank, { x: 531, y: 431 });
    const unit = { x: 331, y: 431, w: 38, h: 38, team: 1, hp: 300, alive: true,
        tankType: 'fire', speed: 3, turretAngle: 0, fireCooldown: 0, dodgeAccuracy: 0 };
    const wall = { x: 480, y: 465, w: 25, h: 75, type: 'wall' };
    battle.enemies.push(unit);
    battle.objects.push(wall);
    battle.window.frameCount = 1;
    battle.globalPathBudget = 1;
    battle.updateEnemyAI();
    const brain = battle.getBotAI(unit);
    const point = brain.advanceCover;
    assert.ok(point);
    let continuedBehindCover = false;
    for (let tick = 2; tick <= 39; tick++) {
        battle.window.frameCount = tick;
        battle.globalPathBudget = 1;
        battle.updateEnemyAI();
        if (!brain.target && brain.advanceCover === point) continuedBehindCover = true;
        if (!brain.advanceCover) break;
    }
    assert.ok(continuedBehindCover);
    assert.ok(battle.botDistance(battle.botCenter(unit), point) < 10);
});

test('a Medic goes to a wounded teammate and deploys in healing range', () => {
    const battle = makeTacticalBattle();
    Object.assign(battle.tank, { x: 1000, y: 750 });
    const medic = { x: 200, y: 400, w: 38, h: 38, team: 1, hp: 300, maxHp: 300, alive: true,
        tankType: 'medical', speed: 3, turretAngle: 0, fireCooldown: 0, dodgeAccuracy: 0 };
    const patient = { ...medic, x: 450, hp: 100, tankType: 'normal', isDummy: true };
    battle.enemies.push(medic, patient);
    for (let tick = 1; tick <= 60 && !battle.medicalZones.length; tick++) {
        battle.window.frameCount = tick;
        battle.globalPathBudget = 1;
        battle.updateEnemyAI();
    }
    assert.ok(medic.x > 305);
    assert.equal(battle.medicalZones.length, 1);
    const [zone] = battle.medicalZones;
    assert.equal(zone.sourceUnit, medic);
    assert.ok(battle.botDistance(zone, battle.botCenter(patient)) <= zone.radius);
});

test('an overheated machinegun bot uses cover even without a reload timer', () => {
    const battle = makeTacticalBattle();
    const unit = { x: 350, y: 280, w: 38, h: 38, team: 1, tankType: 'machinegun',
        fireCooldown: 0, overheated: true, heat: 160, speed: 3 };
    Object.assign(battle.tank, { x: 150, y: 280 });
    const wall = { x: 310, y: 150, w: 18, h: 140, type: 'wall' };
    const brain = battle.getBotAI(unit);
    assert.equal(battle.botReloadCover(unit, brain, battle.tank, 0, [wall], null), true);
    assert.ok(battle.botBehindCover(unit, brain.reloadCover.point, battle.botCenter(battle.tank), [wall]));
    unit.overheated = false;
    assert.equal(battle.botReloadCover(unit, brain, battle.tank, 0, [wall], null), false);
});

test('search follows the last sighting and expires even if the live target moves', () => {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    battle.GameTerrain.canSee = () => true;
    battle.GameTerrain.movementSpeed = speed => speed;
    const unit = { x: 290, y: 500, w: 38, h: 38, team: 1, alive: true, speed: 3, turretAngle: 0 };
    battle.enemies.push(unit);
    battle.navCell = 25;
    battle.window.frameCount = 20;
    const visible = battle.filterTargetsByVision(unit, [battle.tank]);
    battle.rememberBotTarget(unit, visible, null);
    const brain = battle.getBotAI(unit);
    const savedPoint = brain.contact.point;
    battle.tank.x = 1040;
    const hidden = battle.filterTargetsByVision(unit, [battle.tank]);
    assert.equal(hidden.length, 0);
    battle.rememberBotTarget(unit, hidden, null);
    battle.updateBotSearch(unit, brain, null, 0, false);
    assert.equal(brain.goal, savedPoint);
    assert.equal(brain.goal.x, 519);
    assert.ok(unit.x > 290);

    battle.window.frameCount = 261;
    battle.updateBotSearch(unit, brain, null, 0, false);
    assert.equal(brain.contact.point, savedPoint);
    battle.window.frameCount = 741;
    battle.updateBotSearch(unit, brain, null, 0, false);
    assert.equal(brain.contact, null);
    assert.notEqual(brain.goal, savedPoint);
    unit.team = -2;
    assert.equal(battle.getBotAI(unit).contact, undefined);
});

test('Mirror waits for an unblocked incoming hit and Ice accounts for windup', () => {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    battle.GameTerrain.canSee = () => true;
    const unit = { x: 300, y: 300, w: 38, h: 38, turretAngle: 0, tankType: 'mirror', team: 1 };
    const shot = { x: 220, y: 319, vx: 6, vy: 0, life: 50, team: 0 };
    battle.bullets.push(shot);
    battle.objects.push({ x: 260, y: 300, w: 15, h: 80, type: 'wall' });
    battle.tickBotAbility(unit);
    assert.equal(!!unit.mirrorShieldActive, false);
    battle.objects.pop();
    shot.y = 255;
    battle.tickBotAbility(unit);
    assert.equal(!!unit.mirrorShieldActive, false);
    shot.y = 319;
    battle.tickBotAbility(unit);
    assert.equal(unit.mirrorShieldActive, true);

    unit.tankType = 'ice';
    const target = { ...unit, x: 450, team: 0 };
    battle.window.frameCount = 1;
    battle.rememberBotTarget(unit, [target], null);
    battle.window.frameCount++;
    target.x += 4;
    battle.rememberBotTarget(unit, [target], null);
    assert.equal(battle.tryBotAbility(unit, [target], 'enemy'), false);
    battle.window.frameCount++;
    battle.rememberBotTarget(unit, [target], null);
    assert.equal(battle.tryBotAbility(unit, [target], 'enemy'), true);
    assert.equal(unit.ultimateTimer, 30);
});

test('flamethrower hits mark presentation heat only after unblocked damage', () => {
    const start = physics.indexOf('    for (let i = flames.length - 1;');
    const end = physics.indexOf('    // Advance each barrage once', start);
    assert.ok(start >= 0 && end > start);
    for (const team of [0, 1]) for (const blocked of [false, true]) {
        const battle = makeBattle();
        battle.window.frameCount = 120;
        battle.tank.romanShieldActive = blocked;
        battle.flames.push({ x: 519, y: 519, vx: 0, vy: 0, life: 20, damage: 22, team, owner: team ? 'enemy' : 'ally' });
        vm.runInContext(`function hitFlame() { ${physics.slice(start, end)} }`, battle);
        battle.hitFlame();
        assert.equal(battle.tank.hp, blocked || team === 0 ? 300 : 278);
        assert.equal(battle.tank._immersionHeatFrame, blocked || team === 0 ? undefined : 120);
        assert.equal(battle.tank.burning, undefined, 'heat presentation does not add a burn status');
    }
});

test('player, ally and enemy flamethrowers deal 1 damage per flame', () => {
    const start = physics.indexOf('    for (let i = flames.length - 1;');
    const end = physics.indexOf('    // Advance each barrage once', start);
    assert.ok(start >= 0 && end > start);
    for (const owner of ['player', 'ally', 'enemy']) {
        const battle = makeBattle();
        battle.tank.turretAngle = 0;
        battle.Math = Object.assign(Object.create(Math), { random: () => 0.5 });
        if (owner === 'player') {
            battle.tankType = 'fire';
            battle.shoot();
            assert.equal(battle.flames.length, 7);
        } else {
            const suffix = owner === 'enemy' ? 'E' : 'A';
            const unit = { x: 100, y: 100, w: 38, h: 38, turretAngle: 0, team: owner === 'enemy' ? 1 : -1 };
            battle[owner] = unit;
            const first = bot.indexOf(`const flameCount${suffix} = 14;`);
            const last = bot.indexOf("} else if (tt === 'buratino')", first);
            assert.ok(first >= 0 && last > first);
            vm.runInContext(bot.slice(first, last), battle);
            assert.equal(battle.flames.length, 14);
        }
        assert.ok(battle.flames.every(flame => flame.damage === 1), owner);
        const flame = battle.flames[0];
        const target = owner === 'enemy' ? battle.tank
            : { x: 100, y: 100, w: 38, h: 38, hp: 300, alive: true, team: 1 };
        if (owner !== 'enemy') battle.enemies = [target];
        Object.assign(flame, { x: target.x + 19, y: target.y + 19, vx: 0, vy: 0 });
        battle.flames = [flame];
        vm.runInContext(`function hitFlame() { ${physics.slice(start, end)} }`, battle);
        battle.hitFlame();
        assert.equal(target.hp, 299, owner);
    }
});

test('flamethrower flames expire without leaving decorative trail particles', () => {
    const battle = makeBattle();
    const start = physics.indexOf('    for (let i = flames.length - 1;');
    const end = physics.indexOf('    // Advance each barrage once', start);
    assert.ok(start >= 0 && end > start);
    battle.window.effectsEnabled = true;
    let particlesSpawned = 0;
    battle.spawnParticle = () => { particlesSpawned++; };
    battle.flames.push({ x: 100, y: 100, vx: 1, vy: 0, life: 3, damage: 1, team: 0 });
    vm.runInContext(`function advanceFlames() { ${physics.slice(start, end)} }`, battle);
    for (let tick = 0; tick < 3; tick++) battle.advanceFlames();
    assert.equal(battle.flames.length, 0);
    assert.equal(particlesSpawned, 0);
});

test('own and allied projectiles cannot trigger player attack immersion statuses', () => {
    for (const owner of ['player', 'ally']) for (const type of ['ice', 'pyroBullet', 'electricBall']) {
        const battle = makeBattle();
        Object.assign(battle.tank, { x: 100, y: 100 });
        battle.window.frameCount = 100;
        battle.bullets.push({ ...bullet(0, type, 20), owner, homingStrength: 0.15 });
        battle.runBulletTick();
        assert.equal(battle.tank.hp, 300, `${owner} ${type}`);
        assert.equal(battle.tank.iceSlowed, undefined);
        assert.equal(battle.tank.burning, undefined);
        assert.equal(battle.tank._immersionElectricFrame, undefined);
    }
});

test('electric impacts record a cue only for a fresh unprotected hostile hit', () => {
    for (const protectedHit of [false, true]) {
        const battle = makeBattle();
        Object.assign(battle.tank, { x: 100, y: 100, hp: 1000, kamikazeInvincible: protectedHit });
        battle.window.frameCount = 100;
        battle.bullets.push({ ...bullet(1, 'electricBall', 150), homingStrength: 0.15 });
        battle.runBulletTick();
        assert.equal(battle.tank.hp, protectedHit ? 1000 : 850);
        assert.equal(battle.tank._immersionElectricFrame, protectedHit ? undefined : 100);
        battle.window.frameCount = 101; battle.runBulletTick();
        assert.equal(battle.tank._immersionElectricFrame, protectedHit ? undefined : 100, 'chain shots cannot repeatedly refresh one hit');
    }
});

test('musical and air hits cue immersion only after hostile unprotected damage', () => {
    for (const type of ['musical', 'airBullet']) for (const team of [0, 1]) for (const protectedHit of [false, true]) {
        const battle = makeBattle();
        Object.assign(battle.tank, { x: 100, y: 100, kamikazeInvincible: protectedHit });
        battle.window.frameCount = 120;
        battle.bullets.push({ ...bullet(team, type, 20), vx: 0, vy: 1 });
        battle.runBulletTick();
        const hit = team === 1 && !protectedHit;
        assert.equal(battle.tank.hp, hit ? 280 : 300);
        assert.equal(battle.tank._immersionMusicFrame, hit && type === 'musical' ? 120 : undefined);
        assert.equal(battle.tank._immersionAirFrame, hit && type === 'airBullet' ? 120 : undefined);
        assert.equal(battle.tank._immersionAirAngle, hit && type === 'airBullet' ? Math.PI / 2 : undefined);
    }
});

test('musical ultimate waves cue immersion only when they damage the hostile player', () => {
    for (const team of [0, 1]) for (const protectedHit of [false, true]) {
        const battle = makeBattle();
        Object.assign(battle.tank, { x: 100, y: 100, kamikazeInvincible: protectedHit });
        battle.window.frameCount = 140;
        battle.musicalSoundWaves = [{ x: 118, y: 118, vx: 1, vy: 0, radius: 6, life: 60, damage: 30, bounces: 0, maxBounces: 8, team }];
        battle.updateSpecialProjectiles();
        assert.equal(battle.tank.hp, team === 1 && !protectedHit ? 270 : 300);
        assert.equal(battle.tank._immersionMusicFrame, team === 1 && !protectedHit ? 140 : undefined);
    }
});

test('Buratino normal, ultimate, rocket and legacy barrages cue only hostile damage', () => {
    for (const mode of ['normal', 'ultimate', 'rocket', 'legacy']) for (const team of [0, 1]) for (const protectedHit of [false, true]) {
        const battle = makeBattle();
        Object.assign(battle.tank, { x: 100, y: 100, hp: 1000, kamikazeInvincible: protectedHit });
        battle.window.frameCount = 100;
        if (mode === 'normal' || mode === 'ultimate') {
            const ultimate = mode === 'ultimate'; battle.tank.x = ultimate ? 300 : 220;
            const source = { x: 0, y: 100, w: 38, h: 38, turretAngle: 0, team };
            const barrage = battle.createBuratinoBarrage(source, ultimate);
            for (let i = 0; i < 100; i++) battle.updateBuratinoBarrage(barrage);
        } else if (mode === 'rocket') battle.explodeRocket({ x: 119, y: 119, team });
        else {
            battle.buratinoBarrages = [{ x: 119, y: 119, vx: 0, vy: 0, radius: 5, life: 1, explosionRadius: 100, damage: 300, team }];
            battle.updateSpecialProjectiles();
        }
        assert.equal(battle.tank._immersionBarrageFrame, team === 1 && !protectedHit ? 100 : undefined, `${mode} team ${team}`);
        if (team === 1 && !protectedHit) assert.ok(battle.tank.hp < 1000);
    }
    const battle = makeBattle(); Object.assign(battle.tank, { x: 100, y: 100, hp: 5000 });
    for (const frame of [100, 101, 112]) {
        battle.window.frameCount = frame; battle.explodeRocket({ x: 119, y: 119, team: 1 });
        assert.equal(battle.tank._immersionBarrageFrame, frame === 101 ? 100 : frame, 'near-simultaneous blasts are coalesced');
    }
});

test('Kamikaze impact presentation requires direct contact with the player', () => {
    for (const contact of [false, true]) {
        const battle = makeBattle();
        Object.assign(battle.tank, { x: 100, y: 100, hp: 1000 });
        const unit = { x: contact ? 55 : 800, y: 100, w: 38, h: 38, hp: 300, alive: true, team: 1, tankType: 'kamikaze', turretAngle: 0 };
        battle.enemies.push(unit); battle.window.frameCount = 120;
        battle.startKamikazeDash(unit);
        if (!contact) unit.kamikazeDashTimer = 1;
        battle.updateKamikazeDash(unit);
        assert.equal(battle.tank._immersionImpactFrame, contact ? 120 : undefined);
        assert.equal(unit.kamikazeUltActive, false);
        assert.ok(contact ? battle.tank.hp < 1000 : battle.tank.hp === 1000);
    }
});

test('waterjet cue follows damage contact and respects shields', () => {
    const start = bot.indexOf('    function updateUnitWaterjet('), end = bot.indexOf('    // Waterjet: Player', start);
    assert.ok(start >= 0 && end > start);
    for (const team of [0, 1]) for (const blocked of [false, true]) {
        const battle = makeBattle();
        Object.assign(battle.tank, { x: 200, y: 100, romanShieldActive: blocked });
        battle.window.frameCount = 140; battle.moveSmallSteps = () => true;
        vm.runInContext(bot.slice(start, end), battle);
        battle.source = { x: 100, y: 100, w: 38, h: 38, hp: 300, team, tankType: 'waterjet', waterjetActive: true, waterjetTimer: 60, turretAngle: 0 };
        vm.runInContext('updateUnitWaterjet(source, [tank])', battle);
        assert.equal(battle.tank.hp, blocked || team === 0 ? 300 : 298.5);
        assert.equal(battle.tank._immersionWaterFrame, blocked || team === 0 ? undefined : 140);
    }
});

test('Illuminat immersion cue is recorded only when its ultimate reaches the player', () => {
    for (const team of [0, 1]) for (const inRange of [false, true]) {
        const battle = makeBattle();
        battle.window.frameCount = 240;
        battle.GameTerrain.canSee = () => true;
        battle.GameTerrain.activateIlluminatSuper = () => {};
        const unit = { x: inRange ? 400 : 0, y: 500, w: 38, h: 38, tankType: 'illuminat', team, turretAngle: 0 };
        const rival = { ...unit, x: unit.x + 50, team: 2, alive: true };
        battle.enemies.push(rival);
        vm.runInContext(bot, battle);
        const seen = battle.filterTargetsByVision(unit, [battle.tank, rival]);
        battle.rememberBotTarget(unit, seen, null);
        battle.tryBotAbility(unit, seen, 'enemy');
        assert.equal(battle.tank._immersionIlluminatFrame, inRange && team === 1 ? 240 : undefined);
        assert.equal(battle.tank.invertedControls, inRange && team === 1 ? 120 : undefined);
        assert.equal(rival.invertedControls, 120);
    }
});

test('Kvant overload does not affect a player on the same team', () => {
    for (const team of [0, 1]) {
        const battle = makeBattle();
        battle.GameTerrain.canSee = () => true;
        const unit = { x: 400, y: 500, w: 38, h: 38, tankType: 'kvant', team, turretAngle: 0 };
        const rival = { ...unit, x: 440, team: 2, alive: true };
        battle.enemies.push(rival);
        vm.runInContext(bot, battle);
        const seen = battle.filterTargetsByVision(unit, [battle.tank, rival]);
        battle.rememberBotTarget(unit, seen, null);
        battle.tryBotAbility(unit, seen, 'enemy');
        assert.equal(battle.tank._kvantOverload, team === 1 ? true : undefined);
        assert.equal(rival._kvantOverload, true);
    }
});

test('Kamikaze charges damage a direct target and nearby hostiles once, sparing friends', () => {
    for (const owner of ['player', 'ally', 'enemy']) {
        const battle = makeBattle();
        const team = owner === 'enemy' ? 1 : 0;
        Object.assign(battle.tank, { x: 800, y: 800 });
        const direct = { x: 100, y: 100, w: 20, h: 20, hp: 50, team: 1 - team, alive: true };
        const nearby = { ...direct, x: 130, hp: 300 };
        const outside = { ...nearby, x: 200 };
        const friend = { ...direct, hp: 300, team };
        battle.enemies.push(direct, nearby, outside, friend);
        const drone = { ...nearby, y: 115 };
        battle.enemyDrones.push(drone);
        const charge = bullet(team, 'kamikazeBullet');
        charge.owner = owner;
        battle.bullets.push(charge);
        battle.runBulletTick();
        assert.equal(battle.enemies.includes(direct), false, owner);
        assert.ok(nearby.hp < 300 && nearby.hp > 200, owner);
        assert.ok(drone.hp < 300, owner);
        assert.equal(outside.hp, 300, owner);
        assert.equal(friend.hp, 300, owner);
        assert.equal(battle.bullets.length, 0, owner);
        const hp = nearby.hp;
        battle.explodeKamikazeProjectile(charge);
        battle.runBulletTick();
        assert.equal(nearby.hp, hp, owner);
    }
});

test('Kamikaze charges explode at cover and expiry, and a mirror can reflect them', () => {
    const battle = makeBattle();
    const wall = { type: 'woodenWall', x: 100, y: 100, w: 30, h: 30, hp: 300 };
    battle.objects.push(wall);
    battle.bullets.push(bullet(0, 'kamikazeBullet'));
    battle.runBulletTick();
    assert.ok(wall.hp < 300);
    assert.equal(battle.bullets.length, 0);
    battle.objects.length = 0;
    const mirror = { x: 100, y: 100, w: 20, h: 20, hp: 300, team: 1, alive: true,
        tankType: 'mirror', mirrorShieldActive: true };
    battle.enemies.push(mirror);
    const charge = { ...bullet(0, 'kamikazeBullet'), vx: 1 };
    battle.bullets.push(charge);
    battle.runBulletTick();
    assert.equal(charge.team, 1);
    assert.equal(charge.vx, -1.5);
    assert.equal(charge.detonated, undefined);
    assert.equal(mirror.hp, 300);
    battle.enemies.length = 0;
    charge.life = 1;
    battle.runBulletTick();
    assert.equal(charge.detonated, true);
    assert.equal(battle.bullets.length, 0);
});

test('Kamikaze dash steers gradually, breaks cover and ends in one area blast', () => {
    const battle = makeBattle();
    battle.tankType = 'kamikaze';
    Object.assign(battle.tank, { x: 100, y: 100, turretAngle: 0 });
    const direct = { x: 150, y: 100, w: 38, h: 38, hp: 400, team: 1, alive: true };
    const nearby = { ...direct, x: 210 };
    const ally = { ...direct, team: 0 };
    battle.enemies.push(direct, nearby);
    battle.allies.push(ally);
    battle.objects.push({ type: 'wall', x: 138, y: 100, w: 6, h: 38 });
    assert.equal(battle.startKamikazeDash(battle.tank), true);
    assert.equal(battle.dealDamageToEntity(battle.tank, 100), 0);
    battle.updateKamikazeDash(battle.tank, Math.PI / 2);
    assert.ok(battle.tank.kamikazeDashAngle > 0 && battle.tank.kamikazeDashAngle <= 0.008);
    for (let i = 0; i < 10 && battle.tank.kamikazeUltActive; i++) battle.updateKamikazeDash(battle.tank);
    assert.equal(battle.tank.kamikazeUltActive, false);
    assert.equal(battle.tank.kamikazeInvincible, false);
    assert.equal(battle.tank.kamikazeRecoveryTimer, 45);
    assert.equal(battle.objects.some(obj => obj.type === 'wall'), false);
    assert.ok(direct.hp < nearby.hp && nearby.hp < 400);
    assert.equal(ally.hp, 400);
    assert.equal(battle.tank.hp, 300);
    const hp = direct.hp;
    battle.finishKamikazeDash(battle.tank);
    assert.equal(direct.hp, hp);
    assert.equal(battle.dealDamageToEntity(battle.tank, 10), 10);
    battle.shoot();
    assert.equal(battle.bullets.length, 0);
    battle.tank.kamikazeRecoveryTimer = 0;
    battle.shoot();
    assert.equal(battle.bullets[0].type, 'kamikazeBullet');
});

test('holding Kamikaze steering stays within twenty degrees of the launch direction', () => {
    for (const angle of [0, Math.PI / 2, Math.PI - 0.03, -Math.PI + 0.03]) {
        for (const sign of [-1, 1]) {
            const battle = makeBattle();
            battle.worldWidth = battle.worldHeight = 5000;
            Object.assign(battle.tank, { x: 2500, y: 2500, turretAngle: angle });
            battle.startKamikazeDash(battle.tank);
            for (let i = 0; i < 80; i++) {
                const previous = battle.tank.kamikazeDashAngle;
                battle.updateKamikazeDash(battle.tank, angle + sign * Math.PI / 2);
                const deviation = Math.atan2(Math.sin(battle.tank.kamikazeDashAngle - angle), Math.cos(battle.tank.kamikazeDashAngle - angle));
                assert.ok(Math.abs(deviation) <= Math.PI / 9 + 1e-9);
                assert.ok(Math.abs(battle.tank.kamikazeDashAngle - previous) <= 0.008 + 1e-9);
            }
            assert.ok(Math.abs(battle.tank.kamikazeDashAngle - angle - sign * Math.PI / 9) < 1e-9);
        }
    }
});

test('Kamikaze dash ends at the map edge, times out and is interrupted by paralysis', () => {
    for (const ending of ['edge', 'timeout', 'paralysis']) {
        const battle = makeBattle();
        battle.tankType = 'kamikaze';
        Object.assign(battle.tank, { x: ending === 'edge' ? 1160 : 100, y: 100, turretAngle: 0 });
        let blasts = 0;
        battle.spawnExplosion = () => { blasts++; };
        battle.startKamikazeDash(battle.tank);
        if (ending === 'timeout') battle.tank.kamikazeDashTimer = 1;
        if (ending === 'paralysis') battle.tank.paralyzed = true;
        battle.updateKamikazeDash(battle.tank);
        assert.equal(battle.tank.kamikazeUltActive, false, ending);
        assert.equal(battle.tank.kamikazeInvincible, false, ending);
        assert.equal(blasts, ending === 'paralysis' ? 0 : 1, ending);
        assert.ok(battle.tank.x <= 1162, ending);
        assert.equal(battle.startKamikazeDash(battle.tank), false, ending);
    }
});

test('allied and hostile Kamikaze bots use the shared weapon, dash and recovery', () => {
    for (const owner of ['ally', 'enemy']) {
        const battle = makeBattle();
        vm.runInContext(bot, battle);
        battle.Math = Object.assign(Object.create(Math), { random: () => 0 });
        battle.filterTargetsByVision = (_unit, targets) => targets;
        let retreatSpeed = 0;
        battle.moveParalyzedUnit = (_unit, _targets, speed) => { retreatSpeed = speed; };
        const unit = { x: 100, y: 100, w: 38, h: 38, hp: 300, speed: 3, alive: true,
            turretAngle: 0, tankType: 'kamikaze', team: owner === 'enemy' ? 1 : 0 };
        const target = { ...unit, x: 250, team: 1 - unit.team, tankType: 'normal' };
        const projectile = battle.createBotBasicProjectile(unit, owner);
        assert.equal(projectile.type, 'kamikazeBullet');
        assert.equal(projectile.damage, 100);
        assert.equal(projectile.life, 65);
        assert.equal(battle.tryBotKamikazeDash(unit, target), true);
        assert.equal(battle.dealDamageToEntity(unit, 100), 0);
        battle.tickBotKamikaze(unit);
        assert.equal(battle.handleBotKamikazeMovement(unit, [target]), true);
        assert.equal(unit.x, 109);
        assert.equal(unit.kamikazeUltCooldown, 599);
        unit.paralyzed = true;
        battle.tickBotKamikaze(unit);
        assert.equal(unit.kamikazeUltActive, false);
        assert.equal(unit.kamikazeInvincible, false);
        unit.paralyzed = false;
        assert.equal(battle.handleBotKamikazeMovement(unit, [target]), true);
        assert.equal(retreatSpeed, 0.65);
        unit.kamikazeRecoveryTimer = 0;
        assert.equal(battle.handleBotKamikazeMovement(unit, [target]), false);
    }
});

test('a bot can move away during Kamikaze recovery after hitting a surviving tank', () => {
    const battle = makeTacticalBattle();
    Object.assign(battle.tank, { x: 530, y: 310, hp: 20000, maxHp: 20000 });
    const unit = { x: 185, y: 310, w: 38, h: 38, hp: 300, speed: 3, alive: true, team: 1,
        turretAngle: 0, tankType: 'kamikaze', fireCooldown: 0, dodgeAccuracy: 0 };
    battle.enemies.push(unit);
    let impactX = null;
    for (let tick = 1; tick <= 55; tick++) {
        battle.window.frameCount = tick;
        battle.globalPathBudget = 2;
        battle.updateEnemyAI();
        if (unit.kamikazeRecoveryTimer === 45) impactX = unit.x;
        if (unit.kamikazeRecoveryTimer === 40) break;
    }
    assert.ok(impactX !== null);
    assert.ok(unit.x < impactX - 5);
    assert.ok(battle.tank.hp < 20000);
    assert.equal(battle.checkRectCollision(unit, battle.tank), false);
});

test('restarting battle clears Kamikaze dash, protection and recovery', () => {
    const battle = makeBattle();
    const start = main.indexOf('function resetTankMatchUltState(unit)');
    const end = main.indexOf('// Apply saved tank type properties', start);
    vm.runInContext(main.slice(start, end), battle);
    battle.startKamikazeDash(battle.tank);
    battle.finishKamikazeDash(battle.tank, false);
    battle.resetTankBattleEffects(battle.tank);
    battle.resetTankMatchUltState(battle.tank);
    assert.equal(battle.tank.kamikazeUltActive, false);
    assert.equal(battle.tank.kamikazeInvincible, false);
    assert.equal(battle.tank.kamikazeRecoveryTimer, 0);
    assert.equal(battle.tank.kamikazeUltCooldown, 0);
    assert.equal(battle.tank._kamikazeTrailThisTick, false);
});

test('wooden walls burn for five seconds normally and twenty percent less in rain', () => {
    for (const biome of ['forest', 'snow', 'desert', 'swamp', 'night', 'lava', 'rain']) {
        const battle = makeBattle();
        battle.GameTerrain.current = () => biome;
        const wall = { type: 'woodenWall', x: 100, y: 100, w: 100, h: 30, hp: 1000 };
        const ticks = biome === 'rain' ? 240 : 300;
        battle.igniteWoodenWall(wall, 300, 20, 110, 115);
        assert.equal(wall.burnTimer, ticks, biome);
        assert.equal(wall.woodBurnOrigin.x, 0.1);
        for (let i = 0; i < ticks - 1; i++) battle.updateWoodenWallBurn(wall);
        assert.equal(wall.burning, true, biome);
        battle.updateWoodenWallBurn(wall);
        assert.equal(wall.burning, false, biome);
        assert.equal(wall.burnTimer, 0, biome);
        assert.ok(Math.abs(wall.hp - (1000 - ticks * 20 / 60)) < 1e-8, biome);
        assert.ok(wall.woodCharAmount > 0.5, biome);
        const hp = wall.hp;
        battle.updateWoodenWallBurn(wall);
        assert.equal(wall.hp, hp, biome);
    }
});

test('pyro shots, flame streams and helper ignition all respect rainy wood burn duration', () => {
    for (const source of ['pyro', 'flame', 'helper']) {
        const battle = makeBattle();
        battle.GameTerrain.current = () => 'rain';
        const wall = { type: 'woodenWall', x: 100, y: 100, w: 100, h: 30, hp: 1000 };
        battle.objects.push(wall);
        if (source === 'pyro') {
            battle.bullets.push(bullet(0, 'pyroBullet', 70));
            battle.runBulletTick();
        } else if (source === 'flame') {
            const start = physics.indexOf('    for (let i = flames.length - 1; i >= 0; i--)');
            const end = physics.indexOf('    // Advance each barrage once', start);
            assert.ok(start >= 0 && end > start);
            vm.runInContext(`function runFlameTick() { ${physics.slice(start, end)} }`, battle);
            battle.flames.push({ x: 110, y: 110, vx: 0, vy: 0, life: 10, damage: 0.75, team: 0 });
            battle.runFlameTick();
        } else {
            battle.damageWoodenWall(wall, 5, { ignite: true });
        }
        assert.equal(wall.burnTimer, 240, source);
        for (let i = 0; i < 30; i++) battle.updateWoodenWallBurn(wall);
        battle.igniteWoodenWall(wall);
        assert.equal(wall.burnTimer, 240, source);
        assert.equal(wall.woodBurnAge, 30, source);
        assert.equal(wall.burnDps, 20, source);
    }
});

test('shield mech damages stone once per shot and breaks it on the sixth hit for every team', () => {
    for (const owner of ['player', 'ally', 'enemy']) {
        const battle = makeBattle();
        battle.window.effectsEnabled = true;
        const wall = { type: 'wall', x: 100, y: 100, w: 50, h: 50 };
        battle.objects.push(wall);
        for (let hit = 1; hit <= 6; hit++) {
            const shot = bullet(owner === 'enemy' ? 1 : 0, 'mechShield', 120);
            shot.owner = owner;
            battle.bullets.push(shot);
            battle.runBulletTick();
            assert.equal(wall.wallDamageCount, hit, owner);
            assert.equal(wall.wallHitPoints.length, hit, owner);
            assert.equal(battle.objects.includes(wall), hit < 6, owner);
            assert.equal(battle.bullets.length, 0, owner);
            battle.runBulletTick();
            assert.equal(wall.wallDamageCount, hit, 'the same shot cannot count again');
        }
        assert.equal(battle.navNeedsRebuild, true);
        const rubble = battle.objects.filter(obj => obj.type === 'terrainDebris');
        assert.equal(rubble.length, 6);
        assert.ok(rubble.every(obj => obj.material === 'stone'));
        assert.ok(rubble[5].fragments.length > rubble[0].fragments.length);
    }
});

test('wood breaks into splinters from a shield shot, standard damage and fire without duplicate debris', () => {
    for (const attack of ['shield', 'normal', 'fire']) {
        const battle = makeBattle();
        battle.window.effectsEnabled = true;
        const wall = { type: 'woodenWall', x: 100, y: 100, w: 80, h: 30, hp: 300 };
        battle.objects.push(wall);
        if (attack === 'shield') {
            battle.bullets.push(bullet(0, 'mechShield', 1));
            battle.runBulletTick();
        } else if (attack === 'normal') {
            battle.bullets.push(bullet(0, 'normal', 300));
            battle.runBulletTick();
        } else {
            wall.hp = 0;
            wall.burning = true;
            battle.destroyWoodenWall(wall);
        }
        assert.equal(battle.objects.includes(wall), false, attack);
        const debris = battle.objects.find(obj => obj.type === 'terrainDebris');
        assert.ok(debris, attack);
        assert.equal(debris.material, 'wood');
        assert.equal(debris.charred, attack === 'fire');
        assert.ok(debris.fragments.length <= 16);
        assert.equal(battle.isBlockingTerrainObject(debris), false);
        const count = battle.objects.length;
        assert.equal(battle.destroyWoodenWall(wall), false);
        assert.equal(battle.objects.length, count);
    }
});

test('wall debris and oil marks expire through the shared physics cleanup', () => {
    const battle = makeBattle();
    battle.window.effectsEnabled = true;
    battle.spawnTerrainDebris({ type: 'woodenWall', x: 0, y: 0, w: 50, h: 50 }, { destroyed: true });
    battle.objects.push({ type: 'tankOilTrail', life: 2100 });
    const start = physics.indexOf("        } else if (obj.type === 'explosion' || obj.type === 'terrainDebris' || obj.type === 'tankOilTrail') {");
    const end = physics.indexOf("        } else if (obj.type === 'shockwave') {", start);
    assert.ok(start >= 0 && end > start);
    vm.runInContext(`function tickDebris() { for (let i = objects.length - 1; i >= 0; i--) { const obj = objects[i]; if (false) { ${physics.slice(start, end)} } } }`, battle);
    for (let i = 0; i < 44; i++) battle.tickDebris();
    assert.equal(battle.objects.length, 1);
    assert.equal(battle.objects[0].type, 'tankOilTrail');
    for (let i = 44; i < 2099; i++) battle.tickDebris();
    assert.equal(battle.objects.length, 1);
    battle.tickDebris();
    assert.equal(battle.objects.length, 0);
});

test('wood chip effects are throttled while fractional projectile damage stays exact', () => {
    const battle = makeBattle();
    battle.window.effectsEnabled = true;
    const wall = { type: 'woodenWall', x: 100, y: 100, w: 80, h: 30, hp: 300 };
    battle.objects.push(wall);
    for (let frame = 0; frame < 12; frame++) {
        battle.window.frameCount = frame;
        battle.bullets.push(bullet(0, 'normal', 0.5));
        battle.runBulletTick();
    }
    assert.equal(wall.hp, 294);
    assert.equal(battle.objects.filter(obj => obj.type === 'terrainDebris').length, 2);
});

test('Buratino fires a mobile barrage that damages enemies once after the warning', () => {
    const battle = makeBattle();
    Object.assign(battle.tank, { x: 100, y: 100, turretAngle: 0, fireCooldown: 0, artilleryMode: false });
    battle.tankType = 'buratino';
    const enemy = { x: 320, y: 100, w: 38, h: 38, hp: 2000, team: 1, alive: true };
    const ally = { ...enemy, team: 0 };
    battle.enemies.push(enemy);
    battle.allies.push(ally);
    battle.shoot();
    const barrage = battle.objects.find(obj => obj.buratinoBarrage);
    assert.ok(barrage);
    assert.equal(battle.tank.artilleryMode, false);
    assert.equal(battle.tank.fireCooldown, battle.getTankShotCooldown('buratino'));
    assert.equal(battle.objects.filter(obj => obj.barrageVisual).length, 13);
    assert.equal(barrage.warningTicks, 100);
    assert.equal(barrage.impacts[0].length, 13);
    assert.equal(barrage.impacts[0].filter(point => Math.hypot(point.x - barrage.x, point.y - barrage.y) > barrage.radius * 0.7).length, 8);
    for (let i = 0; i < 99; i++) battle.updateBuratinoBarrage(barrage);
    assert.equal(enemy.hp, 2000);
    battle.updateBuratinoBarrage(barrage);
    assert.equal(enemy.hp, 1700);
    assert.equal(ally.hp, 2000);
    for (let i = 0; i < 15; i++) battle.updateBuratinoBarrage(barrage);
    assert.equal(enemy.hp, 1700);
    assert.equal(battle.objects.includes(barrage), false);
});

test('Buratino ultimate damages hostile units in three separate waves', () => {
    const battle = makeBattle();
    const attacker = { x: 100, y: 100, w: 38, h: 38, turretAngle: 0, team: 1, alive: true };
    Object.assign(battle.tank, { x: 400, y: 100, hp: 2000 });
    const friendly = { x: 400, y: 100, w: 38, h: 38, hp: 2000, team: 1, alive: true };
    battle.enemies.push(friendly);
    const barrage = battle.createBuratinoBarrage(attacker, true);
    assert.equal(battle.objects.filter(obj => obj.barrageVisual).length, 39);
    const rockets = battle.objects.filter(obj => obj.barrageVisual);
    for (let wave = 0; wave < 3; wave++) {
        for (const rocket of rockets.slice(wave * 13, (wave + 1) * 13)) {
            assert.equal(rocket.life + rocket.delay, 100 * (wave + 1));
        }
    }
    for (let wave = 0; wave < 3; wave++) {
        for (let i = 0; i < 99; i++) battle.updateBuratinoBarrage(barrage);
        assert.equal(battle.tank.hp, 2000 - wave * 300);
        battle.updateBuratinoBarrage(barrage);
        assert.equal(battle.tank.hp, 2000 - (wave + 1) * 300);
        assert.equal(friendly.hp, 2000);
    }
    for (let i = 0; i < 15; i++) battle.updateBuratinoBarrage(barrage);
    assert.equal(battle.objects.includes(barrage), false);
});

test('Buratino barrage resolves once when explosions remove nearby cover', () => {
    const battle = makeBattle();
    Object.assign(battle.tank, { x: 100, y: 100, turretAngle: 0, fireCooldown: 0 });
    battle.tankType = 'buratino';
    const enemy = { x: 320, y: 100, w: 38, h: 38, hp: 2000, team: 1, alive: true };
    battle.enemies.push(enemy);
    battle.objects.push({ type: 'box', x: 320, y: 100, w: 20, h: 20 });
    const start = physics.indexOf('    // Advance each barrage once before explosions can change the objects array.');
    const end = physics.indexOf('    for (const unit of [tank, ...allies, ...enemies])', start);
    assert.ok(start >= 0 && end > start);
    vm.runInContext(`function runBarrageObjects() { ${physics.slice(start, end)} }`, battle);
    battle.shoot();
    for (let i = 0; i < 115; i++) battle.runBarrageObjects();
    assert.equal(enemy.hp, 1700);
    assert.equal(battle.objects.some(obj => obj.type === 'box'), false);
    assert.equal(battle.objects.some(obj => obj.buratinoBarrage || obj.barrageVisual), false);
});

test('ice projectiles slow hostile player, ally, and enemy tanks without freezing them', () => {
    for (const targetKind of ['player', 'ally', 'enemy']) {
        const battle = makeBattle();
        const target = targetKind === 'player'
            ? battle.tank
            : { x: 100, y: 100, w: 38, h: 38, hp: 300, team: targetKind === 'ally' ? 0 : 1, alive: true, tankType: 'normal' };
        target.x = 100;
        target.y = 100;
        if (targetKind === 'ally') battle.allies.push(target);
        if (targetKind === 'enemy') battle.enemies.push(target);
        battle.bullets.push(bullet(targetKind === 'enemy' ? 0 : 1, 'ice', 20));
        battle.runBulletTick();
        assert.equal(target.iceSlowed, true, targetKind);
        assert.equal(target.iceSlowedTime, 240, targetKind);
        assert.equal(target.paralyzed, undefined, targetKind);
        assert.equal(target.frozenEffect, undefined, targetKind);
    }
});

test('ice ultimate immediately freezes targets in range before they can escape', () => {
    const battle = makeBattle();
    const enemy = { x: 100, y: 100, w: 38, h: 38, hp: 300, team: 1, alive: true, tankType: 'normal' };
    const friendly = { ...enemy, team: 0 };
    const iceTank = { ...enemy, tankType: 'ice' };
    const distant = { ...enemy, x: 600, y: 600 };
    battle.enemies.push(enemy, friendly, iceTank, distant);
    battle.createIceNova(120, 120, 80, 0);
    assert.equal(enemy.paralyzedTime, 240);
    assert.equal(enemy.frozenEffect, 240);
    assert.equal(friendly.paralyzed, undefined);
    assert.equal(iceTank.paralyzed, undefined);
    assert.equal(distant.paralyzed, undefined);
});

test('ice ultimate chooses sea ice only when cast in coastal water and keeps its radius', () => {
    const battle = makeBattle();
    const terrain = fs.readFileSync(path.join(__dirname, '..', 'src', 'terrain.js'), 'utf8');
    vm.runInContext(terrain, battle);
    battle.GameTerrain = battle.window.GameTerrain;
    battle.window.currentTerrain = 'coast';
    battle.createIceNova(250, 10, 220, 0);
    battle.createIceNova(250, 300, 220, 0);
    battle.window.currentTerrain = 'snow';
    battle.createIceNova(250, 10, 220, 0);
    const [sea, shore, snow] = battle.objects;
    assert.equal(sea.coastalIce, true);
    assert.equal(shore.coastalIce, false);
    assert.equal(snow.coastalIce, false);
    assert.ok(battle.objects.every(field => field.radius === 220));
    assert.deepEqual(sea.cells, snow.cells);
});

test('burovoy drill deals 40 damage per second and paralyzes only hostile tanks it touches', () => {
    const battle = makeBattle();
    const source = battle.tank;
    Object.assign(source, { x: 0, y: 0, tankType: 'burovoy', turretAngle: 0 });
    battle.tankType = 'burovoy';
    const target = { x: 55, y: 0, w: 38, h: 38, hp: 200, team: 1, alive: true, paralyzed: false };
    const friendly = { x: 55, y: 0, w: 38, h: 38, hp: 200, team: 0, alive: true, paralyzed: false };
    const drone = { x: 55, y: 0, w: 24, h: 24, hp: 200, team: 1, alive: true, paralyzed: false };
    battle.enemies.push(target);
    battle.allies.push(friendly);
    battle.enemyDrones.push(drone);
    for (let tick = 0; tick < 60; tick++) battle.updateBurovoyDrillAttack(source, true);
    assert.ok(Math.abs(target.hp - 160) < 1e-9);
    assert.equal(target.paralyzed, true);
    assert.equal(target.paralyzedTime, 12);
    assert.equal(friendly.hp, 200);
    assert.equal(friendly.paralyzed, false);
    assert.equal(drone.paralyzed, false);
    target.x = 200;
    battle.syncBurovoyDrillParalysis(target);
    assert.equal(target.paralyzed, false);
    assert.equal(target.paralyzedTime, 0);
    assert.equal(target.burovoyFireSlowTimer, 0);
});

test('drill release preserves a longer paralysis from another attack', () => {
    const battle = makeBattle();
    const source = battle.tank;
    Object.assign(source, { x: 0, y: 0, tankType: 'burovoy', turretAngle: 0 });
    battle.tankType = 'burovoy';
    const target = { x: 55, y: 0, w: 38, h: 38, hp: 200, team: 1, alive: true, paralyzed: true, paralyzedTime: 180 };
    battle.enemies.push(target);
    battle.applyBurovoyDrillDamage(source, 1);
    target.x = 200;
    battle.syncBurovoyDrillParalysis(target);
    assert.equal(target.paralyzed, true);
    assert.equal(target.paralyzedTime, 180);
});

test('drill release keeps the remaining time of a shorter independent paralysis', () => {
    const battle = makeBattle();
    const source = battle.tank;
    Object.assign(source, { x: 0, y: 0, tankType: 'burovoy', turretAngle: 0, burovoyDrillActive: true });
    battle.tankType = 'burovoy';
    const target = { x: 55, y: 0, w: 38, h: 38, hp: 200, team: 1, alive: true, paralyzed: true, paralyzedTime: 5 };
    battle.enemies.push(target);
    battle.applyBurovoyDrillDamage(source, 1);
    battle.syncBurovoyDrillParalysis(target);
    target.x = 200;
    battle.syncBurovoyDrillParalysis(target);
    assert.equal(target.paralyzed, true);
    assert.equal(target.paralyzedTime, 3);
});

test('player, ally and enemy projectiles damage hostile robot drones', () => {
    for (const { team, owner, group } of [
        { team: 0, owner: 'player', group: 'enemyDrones' },
        { team: 0, owner: 'ally', group: 'enemyDrones' },
        { team: 1, owner: 'enemy', group: 'playerDrones' }
    ]) {
        const battle = makeBattle();
        const drone = { x: 100, y: 100, w: 24, h: 24, hp: 150, team: team === 0 ? 1 : 0, alive: true };
        battle[group].push(drone);
        battle.bullets.push({ ...bullet(team), owner });
        battle.runBulletTick();
        assert.equal(drone.hp, 50, owner);
        assert.equal(battle.bullets.length, 0, owner);
    }
});

test('friendly drones are safe and piercing shots hit each hostile drone once', () => {
    const battle = makeBattle();
    const friendly = { x: 100, y: 100, w: 24, h: 24, hp: 150, team: 0, alive: true };
    const hostile = { x: 100, y: 100, w: 24, h: 24, hp: 150, team: 1, alive: true };
    battle.playerDrones.push(friendly);
    battle.enemyDrones.push(hostile);
    battle.bullets.push(bullet(0, 'railgun', 75));
    battle.runBulletTick();
    battle.runBulletTick();
    assert.equal(friendly.hp, 150);
    assert.equal(hostile.hp, 75);
});

test('machinegun bullets deal their 10 base damage to drones and wooden walls', () => {
    const battle = makeBattle();
    const drone = { x: 100, y: 100, w: 24, h: 24, hp: 150, team: 1, alive: true };
    battle.enemyDrones.push(drone);
    battle.bullets.push(bullet(0, 'machinegun', 10));
    battle.runBulletTick();
    assert.equal(drone.hp, 140);
    const wall = { x: 100, y: 100, w: 30, h: 30, type: 'woodenWall', hp: 300 };
    battle.objects.push(wall);
    battle.bullets.push(bullet(0, 'machinegun', 10));
    battle.runBulletTick();
    assert.equal(wall.hp, 290);
});

test('robot starts with a 65-damage railgun shot', () => {
    const battle = makeBattle();
    battle.tankType = 'robot';
    battle.tank.turretAngle = 0;
    battle.shoot();
    assert.equal(battle.bullets.length, 1);
    assert.equal(battle.bullets[0].type, 'railgun');
    assert.equal(battle.bullets[0].damage, 65);
});

test('basic bot weapons keep their tank-specific projectiles and damage wooden walls', () => {
    const start = bot.indexOf('function createBotBasicProjectile(');
    const end = bot.indexOf('function updateEnemyAI()', start);
    assert.ok(start >= 0 && end > start);
    const cases = {
        normal: 'normal', ice: 'ice', egyptian: 'egyptArrow',
        kamikaze: 'kamikazeBullet', pyro: 'pyroBullet',
        mechShield: 'mechShield', mechRocket: 'mechRocketBullet', ai: 'ai'
    };
    for (const owner of ['enemy', 'ally']) {
        for (const [tankType, projectileType] of Object.entries(cases)) {
            const battle = makeBattle();
            vm.runInContext(bot.slice(start, end), battle);
            const unit = { x: 40, y: 100, w: 38, h: 38, turretAngle: 0, team: owner === 'enemy' ? 1 : 0, tankType };
            const projectile = battle.createBotBasicProjectile(unit, owner);
            assert.equal(projectile.type, projectileType, `${owner} ${tankType}`);
            assert.equal(projectile.owner, owner);
            const wall = { x: 80, y: 100, w: 60, h: 40, type: 'woodenWall', hp: 300 };
            battle.objects.push(wall);
            battle.bullets.push(projectile);
            battle.runBulletTick();
            assert.ok(wall.hp < 300 || !battle.objects.includes(wall), `${owner} ${tankType} damages wood`);
        }
    }
});

test('mirror bots copy an Egyptian arrow with the right texture and damage', () => {
    const battle = makeBattle();
    const start = bot.indexOf('function createBotBasicProjectile(');
    const end = bot.indexOf('function updateEnemyAI()', start);
    vm.runInContext(bot.slice(start, end), battle);
    for (const owner of ['enemy', 'ally']) {
        const projectile = battle.createBotMirrorProjectile({
            x: 0, y: 0, w: 38, h: 38, turretAngle: 0,
            team: owner === 'enemy' ? 1 : 0,
            lastHitType: 'egyptArrow', lastHitTime: Date.now()
        }, owner);
        assert.equal(projectile.type, 'egyptArrow');
        assert.equal(projectile.damage, 100);
        assert.equal(projectile.w, 10);
        assert.equal(projectile.h, 4);
    }
});

test('allied DIY mech fires its three-shot burst and miner plants a mine', () => {
    const battle = makeBattle();
    battle.GameTerrain.canSee = () => true;
    battle.mines = [];
    vm.runInContext(bot, battle);
    const unit = { x: 100, y: 100, w: 38, h: 38, team: 0, tankType: 'mechDiy',
        turretAngle: 0, fireCooldown: 0, mechEnergy: 110, mechBurstCooldown: 0 };
    const target = { ...unit, x: 240, team: 1 };
    battle.updateBotMechBurst(unit, target, 'ally', false);
    assert.equal(battle.bullets.length, 1);
    assert.equal(unit.mechEnergy, 90);
    for (let tick = 0; tick < 52; tick++) battle.updateBotMechBurst(unit, target, 'ally', false);
    assert.equal(battle.bullets.length, 3);
    assert.ok(battle.bullets.every(shot => shot.type === 'mechDiy' && shot.damage === 40));

    Object.assign(unit, { tankType: 'mine', fireCooldown: 0 });
    battle.placeBotMine(unit);
    assert.equal(battle.mines.length, 1);
    assert.equal(battle.mines[0].team, 0);
    assert.equal(unit.fireCooldown, battle.getTankShotCooldown('mine'));
});

test('shots from all three sides destroy boxes and damage wooden walls', () => {
    for (const { team, owner } of [
        { team: 0, owner: 'player' }, { team: 0, owner: 'ally' }, { team: 1, owner: 'enemy' }
    ]) {
        const battle = makeBattle();
        const box = { x: 100, y: 100, w: 30, h: 30, type: 'box' };
        battle.objects.push(box);
        battle.bullets.push({ ...bullet(team), owner });
        battle.runBulletTick();
        assert.equal(battle.objects.includes(box), false);
        const wall = { x: 100, y: 100, w: 30, h: 30, type: 'woodenWall', hp: 300 };
        battle.objects.push(wall);
        battle.bullets.push({ ...bullet(team), owner });
        battle.runBulletTick();
        assert.equal(wall.hp, 200);
    }
});

test('special projectiles also break boxes and wooden walls', () => {
    for (const type of ['rocket', 'plasmaBlast', 'musical', 'romanBlade', 'mechRocketBullet']) {
        for (const objectType of ['box', 'woodenWall']) {
            const battle = makeBattle();
            const object = { x: 100, y: 100, w: 30, h: 30, type: objectType, hp: 300 };
            battle.objects.push(object);
            battle.bullets.push({ ...bullet(0, type, 150), bounces: 0, maxBounces: 3, explodeRadius: 50 });
            battle.runBulletTick();
            assert.ok(!battle.objects.includes(object) || object.hp < 300, `${type} against ${objectType}`);
        }
    }
});

test('poison projectile creates its damaging cloud when it strikes a wooden wall', () => {
    const battle = makeBattle();
    const wall = { x: 100, y: 100, w: 30, h: 30, type: 'woodenWall', hp: 300 };
    battle.objects.push(wall);
    battle.bullets.push({ ...bullet(0, 'toxic', 0), explodeTimer: 45, spawned: 0 });
    battle.runBulletTick();
    assert.equal(wall.hp, 300);
    assert.equal(wall.woodPoisonTimer, 180);
    for (let tick = 0; tick < 60; tick++) battle.updateWoodenWallRot(wall);
    assert.ok(Math.abs(wall.hp - 256) < 1e-8);
    assert.equal(battle.bullets.length, 0);
    assert.ok(battle.objects.some(obj => obj.type === 'gas'));
});

test('toxic bots shoot immediately through stone when the timed cloud can reach the target', () => {
    for (const owner of ['enemy', 'ally']) for (const material of ['wall', 'woodenWall']) {
        const battle = makeTacticalBattle();
        vm.runInContext('Math.random = () => 0.99', battle);
        Object.assign(battle.tank, { x: 560, y: 310 });
        const unit = { x: 195, y: 310, w: 38, h: 38, team: owner === 'enemy' ? 1 : -1, hp: 300, alive: true,
            tankType: 'toxic', speed: 3, turretAngle: 0, fireCooldown: 0, dodgeAccuracy: 0 };
        const target = owner === 'enemy' ? battle.tank : { ...battle.tank, team: 1, tankType: 'normal' };
        const wall = { x: 345, y: 240, w: 35, h: 150, type: material, hp: 300 };
        battle.objects.push(wall);
        battle.globalPathBudget = 2;
        battle.window.frameCount = 1;
        assert.equal(battle.filterTargetsByVision(unit, [target]).length, 0);
        if (owner === 'enemy') {
            battle.enemies.push(unit);
            battle.updateEnemyAI();
        } else {
            battle.tank.x = 750;
            battle.enemies.push(target);
            battle.allies.push(unit);
            battle.updateAllyAI();
        }
        if (material === 'woodenWall') {
            assert.equal(battle.bullets.length, 0);
        } else {
            assert.equal(battle.bullets.length, 1);
            assert.equal(battle.bullets[0].type, 'toxic');
            assert.equal(battle.bullets[0].owner, owner);
            assert.equal(battle.getBotAI(unit).contact, undefined);
            for (let tick = 0; tick < 49; tick++) battle.runBulletTick();
            const cloud = battle.objects.find(object => object.type === 'gas');
            assert.ok(cloud.x > wall.x + wall.w);
            assert.ok(battle.botDistance(cloud, battle.botCenter(target)) < cloud.radius);
        }
    }
});

test('electric nova from an enemy damages player and allies but spares its team', () => {
    const battle = makeBattle();
    battle.novaZones = [];
    battle.electricRays = [];
    const ally = { x: 520, y: 500, w: 38, h: 38, hp: 200, team: 0, alive: true };
    const enemy = { x: 510, y: 500, w: 38, h: 38, hp: 200, team: 1, alive: true };
    battle.allies.push(ally);
    battle.enemies.push(enemy);
    battle.createElectricNova(519, 519, 200, 50, 1);
    assert.ok(battle.electricRays.some(ray => ray.toX === 519 && ray.toY === 519));
    for (let tick = 0; tick < 10; tick++) battle.updateNovaZones();
    assert.equal(battle.tank.hp, 250);
    assert.equal(ally.hp, 150);
    assert.equal(enemy.hp, 200);
});

test('Illuminat signs deal ten damage per second only to hostile units standing on them', () => {
    const battle = makeBattle();
    const enemy = { x: 100, y: 100, w: 38, h: 38, hp: 200, team: 1, alive: true };
    const ally = { x: 100, y: 100, w: 38, h: 38, hp: 200, team: 0, alive: true };
    battle.enemies.push(enemy);
    battle.allies.push(ally);
    let marks = [{ x: 119, y: 119, size: 55, team: 0 }];
    battle.GameTerrain = { forEachIlluminatMark: callback => marks.forEach(callback) };
    for (let tick = 0; tick < 60; tick++) battle.updateIlluminatMarkDamage();
    assert.ok(Math.abs(enemy.hp - 190) < 1e-8);
    assert.equal(ally.hp, 200);
    assert.equal(battle.tank.hp, 300);

    ally.x = 500; ally.y = 500;
    marks = [{ x: 519, y: 519, size: 55, team: 1 }];
    for (let tick = 0; tick < 60; tick++) battle.updateIlluminatMarkDamage();
    assert.ok(Math.abs(battle.tank.hp - 290) < 1e-8);
    assert.ok(Math.abs(ally.hp - 190) < 1e-8);
    assert.ok(Math.abs(enemy.hp - 190) < 1e-8);
    battle.tank.romanShieldActive = true;
    for (let tick = 0; tick < 60; tick++) battle.updateIlluminatMarkDamage();
    assert.ok(Math.abs(battle.tank.hp - 285) < 1e-8, 'shield reduces fractional damage without erasing it');
    battle.tank.romanShieldActive = false;
    battle.tank.hp = 0.1;
    battle.loseModeTrophies = () => {};
    battle.syncResultOverlay = () => {};
    battle.updateIlluminatMarkDamage();
    assert.equal(battle.gameState, 'lose', 'a lethal sign ends the match');
});

test('explosions and gas reach hostile drones and destructible cover', () => {
    const battle = makeBattle();
    const friendly = { x: 100, y: 100, w: 24, h: 24, hp: 150, team: 0, alive: true };
    const hostile = { x: 100, y: 100, w: 24, h: 24, hp: 150, team: 1, alive: true };
    const wall = { x: 100, y: 100, w: 30, h: 30, type: 'woodenWall', hp: 300 };
    const box = { x: 120, y: 100, w: 30, h: 30, type: 'box' };
    battle.playerDrones.push(friendly);
    battle.enemyDrones.push(hostile);
    battle.objects.push(wall, box);
    battle.explodeRocket(bullet(0, 'rocket', 200));
    assert.equal(friendly.hp, 150);
    assert.equal(battle.enemyDrones.length, 0);
    assert.ok(wall.hp < 300);
    assert.equal(battle.objects.includes(box), false);
    const gasWall = { x: 100, y: 100, w: 30, h: 30, type: 'woodenWall', hp: 300 };
    battle.objects.push(gasWall);
    battle.explodeGas(bullet(0, 'toxic', 50));
    assert.equal(gasWall.hp, 300);
    for (let tick = 0; tick < 60; tick++) battle.updateWoodenWallRot(gasWall);
    assert.ok(Math.abs(gasWall.hp - 256) < 1e-8);
});

test('player and enemy beams damage hostile drones and break cover', () => {
    const battle = makeBattle();
    const start = bot.indexOf('    function updateUnitBeam(unit, targets) {');
    const end = bot.indexOf('    // Illuminat beam logic (Player)', start);
    assert.ok(start >= 0 && end > start);
    vm.runInContext(bot.slice(start, end), battle);
    for (const team of [0, 1]) {
        const unit = { x: 0, y: 0, w: 38, h: 38, team, turretAngle: 0,
            beamActive: true, beamStartTime: Date.now(), beamIntensity: 1, beamCooldown: 0 };
        const drone = { x: 95, y: 7, w: 24, h: 24, hp: 150,
            team: team === 0 ? 1 : 0, alive: true };
        (team === 0 ? battle.enemyDrones : battle.playerDrones).push(drone);
        battle.updateUnitBeam(unit, [drone]);
        assert.ok(Math.abs(drone.hp - (150 - 75 / 60)) < 1e-9,
            'a fully charged Illuminat beam deals 75 HP per second');
        const wall = { x: 75, y: 8, w: 20, h: 24, type: 'woodenWall', hp: 300 };
        battle.objects.push(wall);
        battle.updateUnitBeam(unit, [drone]);
        assert.ok(wall.hp < 300);
        const droneHp = drone.hp;
        unit.paralyzed = true;
        unit.beamActive = true;
        unit.beamIntensity = 1;
        battle.updateUnitBeam(unit, [drone]);
        assert.equal(unit.beamActive, false);
        assert.equal(unit.beamIntensity, 0);
        assert.equal(drone.hp, droneHp);
        battle.objects.length = 0;
    }
});

test('poison gas damages enemy drones and leaves friendly drones safe', () => {
    const battle = makeBattle();
    const start = physics.indexOf('    // Apply gas effects: check entities entering gas clouds');
    const end = physics.indexOf('    // Respawn timers (War mode)', start);
    assert.ok(start >= 0 && end > start);
    vm.runInContext(`function runGasTick() { ${physics.slice(start, end)} }`, battle);
    const friendly = { x: 100, y: 100, w: 24, h: 24, hp: 150, team: 0, alive: true };
    const hostile = { x: 100, y: 100, w: 24, h: 24, hp: 150, team: 1, alive: true };
    battle.playerDrones.push(friendly);
    battle.enemyDrones.push(hostile);
    battle.objects.push({ type: 'gas', x: 110, y: 110, radius: 90, ownerTeam: 0 });
    battle.runGasTick();
    assert.equal(friendly.hp, 150);
    assert.equal(hostile.poisonTimer, 179);
    assert.ok(hostile.hp < 150);
});

test('poison projectiles deal no contact damage while clouds deal 44 HP per second', () => {
    for (const target of ['enemy', 'ally', 'player', 'drone']) {
        const battle = makeBattle();
        const hostileTeam = target === 'enemy' || target === 'drone' ? 0 : 1;
        const victim = target === 'player' ? battle.tank :
            { x: 100, y: 100, w: 24, h: 24, hp: 150, team: hostileTeam === 0 ? 1 : 0, alive: true };
        if (target === 'enemy') battle.enemies.push(victim);
        if (target === 'ally') battle.allies.push(victim);
        if (target === 'drone') battle.enemyDrones.push(victim);
        const shot = { ...bullet(hostileTeam, 'toxic', 50),
            x: target === 'player' ? 519 : 110, y: target === 'player' ? 519 : 110,
            explodeTimer: 45, spawned: 0 };
        battle.bullets.push(shot);
        battle.runBulletTick();
        assert.equal(victim.hp, target === 'player' ? 300 : 150, target);
        assert.ok(!victim.hitFlashTime, `${target} must not flash as if damaged`);
        assert.equal(battle.bullets.length, 1, 'the poison projectile keeps flying');
    }
    const battle = makeBattle();
    const start = physics.indexOf('    // Apply gas effects: check entities entering gas clouds');
    const end = physics.indexOf('    // Respawn timers (War mode)', start);
    vm.runInContext(`function runGasTick() { ${physics.slice(start, end)} }`, battle);
    const victim = { x: 100, y: 100, w: 24, h: 24, hp: 150, team: 1, alive: true };
    battle.enemies.push(victim);
    battle.objects.push({ type: 'gas', x: 110, y: 110, radius: 90, ownerTeam: 0 });
    battle.runGasTick();
    assert.ok(Math.abs(victim.hp - (150 - 44 / 60)) < 1e-9);
});

test('mines from any team can damage drones, boxes and wooden walls', () => {
    const start = main.indexOf('        // Update mines — check collisions and trigger explosions');
    const end = main.indexOf('        // Update combat drones (robot tank ultimate)', start);
    assert.ok(start >= 0 && end > start);
    for (const team of [0, 1]) {
        const battle = makeBattle();
        battle.mines = [{ x: 110, y: 110, radius: 18, team, damage: 150 }];
        const drone = { x: 100, y: 100, w: 24, h: 24, hp: 150, team: team === 0 ? 1 : 0, alive: true };
        (team === 0 ? battle.enemyDrones : battle.playerDrones).push(drone);
        const box = { x: 120, y: 100, w: 20, h: 20, type: 'box' };
        const wall = { x: 100, y: 125, w: 30, h: 20, type: 'woodenWall', hp: 300 };
        battle.objects.push(box, wall);
        vm.runInContext(`function runMines() { ${main.slice(start, end)} }`, battle);
        battle.runMines();
        assert.equal(battle.mines.length, 0);
        assert.equal(battle.objects.includes(box), false);
        assert.ok(wall.hp < 300);
        assert.ok(drone.hp < 150);
    }
});


test('gas rots wooden cover over time without burst damage, stacking or mechanical splinters', () => {
    const battle = makeBattle();
    battle.window.effectsEnabled = true;
    const wall = { type: 'woodenWall', x: 100, y: 100, w: 80, h: 40, hp: 300, maxHp: 300 };
    const farWall = { type: 'woodenWall', x: 900, y: 900, w: 40, h: 40, hp: 300 };
    battle.objects.push(wall, farWall);
    battle.explodeGas({ x: 105, y: 115, owner: 'player', team: 0 });
    assert.equal(wall.hp, 300);
    const cloud = battle.objects.find(obj => obj.type === 'gas');
    for (let tick = 0; tick < 60; tick++) {
        battle.poisonWoodInGas(cloud);
        battle.poisonWoodInGas(cloud);
        battle.updateWoodenWallRot(wall);
    }
    assert.ok(Math.abs(wall.hp - 256) < 1e-8, 'overlapping poison must tick once, at 44 HP per second');
    assert.equal(farWall.woodPoisonTimer, undefined);
    assert.ok(wall.woodRotAmount > 0.14);
    assert.equal(wall.woodHitPoints, undefined);
    assert.equal(battle.objects.some(obj => obj.type === 'terrainDebris'), false);
    for (let tick = 0; tick < 180; tick++) battle.updateWoodenWallRot(wall);
    const hpAfterPoison = wall.hp;
    battle.updateWoodenWallRot(wall);
    assert.equal(wall.hp, hpAfterPoison, 'decay stops when the remaining poison expires');
    assert.ok(wall.woodRotAmount > 0, 'the rotten surface persists after damage stops');
    while (wall.hp > 0) {
        battle.poisonWoodenWall(wall, wall.x, wall.y + 15);
        battle.updateWoodenWallRot(wall);
    }
    assert.equal(battle.objects.includes(wall), false);
    const decay = battle.objects.find(obj => obj.type === 'woodDecay');
    assert.ok(decay);
    assert.equal(battle.isBlockingTerrainObject(decay), false);
    assert.equal(battle.objects.some(obj => obj.type === 'terrainDebris'), false);
});

test('ice on wood grows and cracks before revealing a chip, then expires without generic splinters', () => {
    const battle = makeBattle();
    battle.window.effectsEnabled = true;
    const wall = { type: 'woodenWall', x: 100, y: 100, w: 80, h: 40, hp: 300 };
    battle.objects.push(wall);
    battle.bullets.push({ ...bullet(0, 'ice', 100), x: 102, y: 120, vx: 2 });
    battle.runBulletTick();
    assert.equal(wall.hp, 200);
    const impact = battle.objects.find(obj => obj.type === 'woodIceImpact');
    assert.ok(impact);
    assert.equal(impact.mark.active, false);
    assert.equal(battle.objects.some(obj => obj.type === 'terrainDebris'), false);
    for (let i = 0; i < 25; i++) assert.equal(battle.updateWoodIceImpact(impact), true);
    assert.equal(impact.mark.active, false);
    battle.updateWoodIceImpact(impact);
    assert.equal(impact.mark.active, true);
    for (let i = 26; i < 58; i++) battle.updateWoodIceImpact(impact);
    assert.equal(impact.life, 0);
    assert.equal(wall.hp, 200, 'ice animation must not deal damage again');
});

test('historical projectiles lodge at the entry surface with original dimensions and stop flying', () => {
    const dimensions = { romanBlade: [14, 14], egyptArrow: [10, 4], spartanSpear: [5, 5] };
    for (const [type, [w, h]] of Object.entries(dimensions)) {
        for (const targetKind of ['wood', 'player', 'ally', 'enemy']) {
            const battle = makeBattle();
            const target = { x: 100, y: 100, w: 50, h: 40, hp: 300, alive: true, team: targetKind === 'enemy' ? 1 : 0, tankType: 'normal' };
            if (targetKind === 'wood') { target.type = 'woodenWall'; battle.objects.push(target); }
            else if (targetKind === 'player') battle.tank = target;
            else battle[targetKind === 'ally' ? 'allies' : 'enemies'].push(target);
            const projectile = { ...bullet(targetKind === 'player' || targetKind === 'ally' ? 1 : 0, type, 80),
                x: 99, y: 120, vx: 3, vy: 0, w, h, bounces: 0, maxBounces: 1 };
            battle.bullets.push(projectile);
            battle.runBulletTick();
            assert.equal(target.hp, 220, type + ' vs ' + targetKind);
            assert.equal(battle.bullets.length, 0, 'an embedded weapon must stop flying');
            assert.equal(target.embeddedProjectiles.length, 1);
            const mark = target.embeddedProjectiles[0];
            assert.equal(mark.w, w); assert.equal(mark.h, h); assert.equal(mark.type, type);
            assert.equal(mark.angle, 0);
            assert.ok(mark.x <= -target.w / 2 + 10, 'entry should be at the outer surface, including chipped edges');
            assert.equal(battle.addEmbeddedProjectile(target, projectile), false, 'the same projectile cannot leave duplicate copies');
            for (let tick = 0; tick < 59; tick++) battle.updateEmbeddedProjectiles(target);
            assert.equal(target.embeddedProjectiles.length, 1);
            battle.updateEmbeddedProjectiles(target);
            assert.equal(target.embeddedProjectiles.length, targetKind === 'wood' ? 1 : 0);
            if (targetKind === 'wood') {
                for (let tick = 0; tick < 3600; tick++) battle.updateEmbeddedProjectiles(target);
                assert.equal(target.embeddedProjectiles.length, 1, 'wood retains its lodged weapon for the wall lifetime');
                battle.destroyWoodenWall(target);
                assert.equal(target.embeddedProjectiles.length, 0);
            }
        }
    }
});

test('projectile entry points follow the incoming direction on every side', () => {
    const battle = makeBattle();
    const target = { x: 100, y: 100, w: 50, h: 40 };
    for (const [x, y, vx, vy, expectedX, expectedY] of [
        [102, 120, 4, 0, -25, 0], [148, 120, -4, 0, 25, 0],
        [125, 102, 0, 4, 0, -20], [125, 138, 0, -4, 0, 20]
    ]) {
        const entry = battle.projectileSurfaceEntry(target, { x, y, vx, vy });
        assert.ok(Math.abs(entry.x - expectedX) < 1e-8);
        assert.ok(Math.abs(entry.y - expectedY) < 1e-8);
    }
});


test('wood retains every lodged weapon even when more than eight have accumulated', () => {
    const battle = makeBattle();
    const wall = { type: 'woodenWall', x: 100, y: 100, w: 80, h: 40, hp: 10000 };
    battle.objects.push(wall);
    for (let i = 0; i < 12; i++) {
        battle.addEmbeddedProjectile(wall, { type: 'egyptArrow', x: 102, y: 102 + i * 3, vx: 4, vy: 0, w: 10, h: 4 });
    }
    for (let tick = 0; tick < 600; tick++) battle.updateEmbeddedProjectiles(wall);
    assert.equal(wall.embeddedProjectiles.length, 12);
    battle.destroyWoodenWall(wall);
    assert.equal(wall.embeddedProjectiles.length, 0);
});


test('toxic wave launches a forward fan once per battle and becomes available after restart', () => {
    const battle = makeBattle();
    battle.tankType = 'toxic';
    battle.tank.turretAngle = Math.PI / 2;
    battle.keys = { KeyE: true };
    const start = main.indexOf('        // Toxic wave replaces');
    const end = main.indexOf('        // Plasma blast ability', start);
    vm.runInContext(`function pressToxicUlt() { ${main.slice(start, end)} }`, battle);
    battle.pressToxicUlt();
    assert.equal(battle.keys.KeyE, false);
    assert.equal(battle.tank.megaGasUsed, true);
    assert.equal(battle.bullets.length, 5);
    const angles = battle.bullets.map(shot => Math.atan2(shot.vy, shot.vx));
    assert.ok(angles.every(angle => angle > 0 && angle < Math.PI), 'every node must travel in front of the turret');
    assert.ok(Math.abs(angles[0] + angles[4] - Math.PI) < 1e-9);
    assert.ok(battle.bullets.every(shot => shot.toxicWave && shot.type === 'toxic' && shot.team === 0));
    battle.keys.KeyE = true;
    battle.pressToxicUlt();
    assert.equal(battle.bullets.length, 5);
    const resetStart = main.indexOf('function resetTankMatchUltState(unit)');
    const resetEnd = main.indexOf('// Apply saved tank type properties', resetStart);
    vm.runInContext(main.slice(resetStart, resetEnd), battle);
    battle.resetTankMatchUltState(battle.tank);
    assert.equal(battle.activateToxicWave(battle.tank), true);
    assert.equal(battle.bullets.length, 10);
    for (const state of [{ paralyzed: true }, { frozenEffect: 10 }, { alive: false }, { hp: 0 }]) {
        const unit = { x: 0, y: 0, w: 38, h: 38, hp: 300, alive: true, tankType: 'toxic', ...state };
        assert.equal(battle.activateToxicWave(unit, 'enemy'), false);
        assert.ok(!unit.megaGasUsed);
    }
    assert.equal(battle.activateToxicWave({ ...battle.tank, megaGasUsed: false, tankType: 'roman' }), false);
});

test('enemy and allied toxic AI trigger the shared wave with the correct team', () => {
    for (const owner of ['enemy', 'ally']) {
        const battle = makeBattle();
        battle.Math = Object.assign(Object.create(Math), { random: () => 0 });
        const unit = { x: 100, y: 100, w: 38, h: 38, hp: 300, alive: true, tankType: 'toxic', team: owner === 'enemy' ? 1 : 0, turretAngle: 0 };
        const target = { ...unit, x: 320, team: 1 - unit.team };
        battle.GameTerrain.canSee = () => true;
        vm.runInContext(bot, battle);
        const seen = battle.filterTargetsByVision(unit, [target]);
        battle.rememberBotTarget(unit, seen, null);
        battle.tryBotAbility(unit, seen, owner);
        assert.equal(battle.bullets.length, 5);
        assert.ok(battle.bullets.every(shot => shot.owner === owner && shot.team === unit.team));
        battle.tryBotAbility(unit, seen, owner);
        assert.equal(battle.bullets.length, 5);
    }
});

test('toxic wave does no contact damage and overlapping clouds apply poison once per tick', () => {
    for (const owner of ['player', 'enemy']) {
        const battle = makeBattle();
        const team = owner === 'enemy' ? 1 : 0;
        const source = owner === 'player' ? battle.tank : { ...battle.tank, tankType: 'toxic', team, turretAngle: 0 };
        if (owner === 'player') battle.tankType = 'toxic';
        const victim = owner === 'player' ? { x: 715, y: 509, w: 20, h: 20, hp: 150, team: 1, alive: true } : battle.tank;
        if (owner === 'enemy') Object.assign(victim, { x: 715, y: 509, w: 20, h: 20, hp: 150 });
        else battle.enemies.push(victim);
        const friend = { x: 715, y: 509, w: 20, h: 20, hp: 150, team, alive: true };
        battle.allies.push(friend);
        const drone = { x: 715, y: 509, w: 20, h: 20, hp: 150, team: 1 - team, alive: true };
        battle.enemyDrones.push(drone);
        battle.activateToxicWave(source, owner);
        for (let tick = 0; tick < 40; tick++) battle.runBulletTick();
        assert.equal(battle.bullets.length, 0);
        assert.equal(victim.hp, 150, 'only clouds may damage a target');
        const clouds = battle.objects.filter(obj => obj.type === 'gas');
        assert.equal(clouds.length, 5);
        assert.equal(battle.objects.some(obj => obj.type === 'explosion'), false, 'the wave must not spawn five explosion flashes');
        for (const cloud of clouds) for (let tick = 0; tick < 22; tick++) battle.updatePoisonCloud(cloud);
        assert.ok(clouds.filter(cloud => Math.hypot(cloud.x - 725, cloud.y - 519) < cloud.radius).length >= 2);
        const start = physics.indexOf('    // Apply gas effects: check entities entering gas clouds');
        const end = physics.indexOf('    // Respawn timers (War mode)', start);
        vm.runInContext(`function tickPoison() { ${physics.slice(start, end)} }`, battle);
        const wood = { type: 'woodenWall', x: 715, y: 509, w: 20, h: 20, hp: 1000, maxHp: 1000 };
        battle.objects.push(wood);
        for (let tick = 0; tick < 60; tick++) {
            for (const cloud of clouds) { battle.updatePoisonCloud(cloud); battle.poisonWoodInGas(cloud); }
            battle.updateWoodenWallRot(wood);
            battle.tickPoison();
        }
        assert.ok(Math.abs(victim.hp - 106) < 1e-8, owner + ' poison must remain 44 HP/sec');
        assert.ok(Math.abs(drone.hp - 106) < 1e-8);
        assert.equal(friend.hp, 150);
        assert.ok(Math.abs(wood.hp - 956) < 1e-8);
    }
});

test('wave nodes open on cover and their clouds expand, disperse and expire', () => {
    const battle = makeBattle();
    battle.tankType = 'toxic';
    battle.activateToxicWave(battle.tank);
    battle.objects.push({ type: 'wall', x: 550, y: 400, w: 30, h: 240 });
    for (let tick = 0; tick < 20; tick++) battle.runBulletTick();
    assert.equal(battle.bullets.length, 0);
    const clouds = battle.objects.filter(obj => obj.type === 'gas');
    assert.equal(clouds.length, 5);
    assert.ok(clouds.every(cloud => cloud.x < 580));
    const cloud = clouds[0];
    assert.equal(cloud.radius, 28);
    for (let tick = 0; tick < 22; tick++) battle.updatePoisonCloud(cloud);
    assert.equal(cloud.radius, 105);
    while (cloud.life > 90) battle.updatePoisonCloud(cloud);
    const full = cloud.radius;
    while (cloud.life > 30) battle.updatePoisonCloud(cloud);
    assert.ok(cloud.radius < full * 0.4);
    while (cloud.life > 1) battle.updatePoisonCloud(cloud);
    assert.equal(battle.updatePoisonCloud(cloud), false);
    assert.equal(cloud.radius, 0);
});


test('Kamikaze charges and mech rockets detonate barrels on impact for all owners', () => {
    for (const type of ['kamikazeBullet', 'mechRocketBullet']) for (const owner of ['player', 'ally', 'enemy']) {
        const battle = makeBattle();
        const styles = [];
        battle.spawnExplosion = (_x, _y, _r, style) => styles.push(style);
        const root = { type: 'barrel', x: 100, y: 100, w: 60, h: 60 };
        const neighbor = { type: 'barrel', x: 240, y: 100, w: 60, h: 60 };
        const safe = { type: 'barrel', x: 450, y: 100, w: 60, h: 60 };
        battle.objects.push(root, neighbor, safe);
        battle.bullets.push({ ...bullet(owner === 'enemy' ? 1 : 0, type, 150), owner,
            x: 96, y: 130, vx: 1, vy: 0, w: 12, h: 8, explodeRadius: 50 });
        battle.runBulletTick();
        assert.equal(battle.objects.includes(root), false, type + ' ' + owner);
        assert.equal(battle.objects.includes(neighbor), true);
        assert.equal(neighbor.barrelFuseTicks, 15);
        assert.equal(styles.filter(style => style === 'barrel').length, 1);
        for (let tick = 0; tick < 14; tick++) battle.updateBarrelFuses();
        assert.equal(battle.objects.includes(neighbor), true);
        battle.updateBarrelFuses();
        assert.equal(battle.objects.includes(neighbor), false);
        assert.equal(battle.objects.includes(safe), true);
        assert.equal(styles.filter(style => style === 'barrel').length, 2, 'each barrel must show its own blast');
        assert.equal(battle.bullets.length, 0);
    }
});

test('a chain reaction cannot skip or damage the wrong neighboring cover through shifted array indices', () => {
    const battle = makeBattle();
    const barrel = { type: 'barrel', x: 100, y: 100, w: 60, h: 60 };
    const neighbor = { type: 'barrel', x: 220, y: 100, w: 60, h: 60 };
    const wood = { type: 'woodenWall', x: 90, y: 90, w: 60, h: 60, hp: 300 };
    const box = { type: 'box', x: 110, y: 110, w: 40, h: 40 };
    const safeBox = { type: 'box', x: 400, y: 400, w: 40, h: 40 };
    battle.objects.push(wood, barrel, box, neighbor, safeBox);
    battle.applyDamage(110, 110, 55, 100, 0);
    assert.equal(wood.hp, 200, 'wood must take one original impact rather than repeated or skipped damage');
    assert.equal(battle.objects.includes(barrel), false);
    assert.equal(battle.objects.includes(neighbor), true);
    assert.equal(neighbor.barrelFuseTicks, 15);
    for (let tick = 0; tick < 15; tick++) battle.updateBarrelFuses();
    assert.equal(battle.objects.includes(neighbor), false);
    assert.equal(battle.objects.includes(box), false);
    assert.equal(battle.objects.includes(safeBox), true);
});


test('a direct shot detonates an already burning barrel immediately', () => {
    for (const type of ['normal', 'kamikazeBullet', 'mechRocketBullet', 'rocket']) {
        const battle = makeBattle();
        const root = { type: 'barrel', x: 100, y: 100, w: 50, h: 50 };
        const pending = { type: 'barrel', x: 220, y: 100, w: 50, h: 50 };
        battle.objects.push(root, pending);
        battle.explodeBarrel(root);
        assert.equal(pending.barrelFuseTicks, 15);
        battle.bullets.push({ ...bullet(0, type, 150), x: 216, y: 125, vx: 1, vy: 0, w: 12, h: 8, explodeRadius: 50 });
        battle.runBulletTick();
        assert.equal(battle.objects.includes(pending), false, type);
    }
});

test('bots evade hostile sustained beams without any projectile in flight', () => {
    for (const active of ['beamActive', 'waterjetActive']) {
        const battle = makeBattle();
        vm.runInContext(bot, battle);
        battle.GameTerrain.movementSpeed = speed => speed;
        Object.assign(battle.tank, { x: 200, y: 280, turretAngle: 0, [active]: true });
        const unit = { x: 350, y: 280, w: 38, h: 38, hp: 300, team: 1, speed: 3, dodgeAccuracy: 1 };
        battle.enemies.push(unit);
        assert.equal(battle.tryDodgeIncoming(unit), true);
        assert.notEqual(unit.y, 280);
        assert.equal(battle.bullets.length, 0);
    }
});

test('duel bots move away from a shrinking edge and reject outward steps', () => {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    battle.GameTerrain.movementSpeed = speed => speed;
    battle.currentMode = 'duel';
    battle.duelState = { minX: 300, minY: 100, maxX: 800, maxY: 800 };
    const unit = { x: 285, y: 350, w: 38, h: 38, hp: 300, team: 1, speed: 3 };
    battle.enemies.push(unit);
    assert.equal(battle.moveSmallSteps(unit, Math.PI, 3), false);
    assert.equal(battle.moveBotFromDuelEdge(unit), true);
    assert.ok(unit.x > 285);
});

test('imitator returns with absolute missing HP and can die on reverting', () => {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    for (const [hp, expected] of [[400,150],[200,0]]) {
        const unit = { tankType: 'normal', maxHp: 500, hp, originalMaxHp: 250,
            imitatorActive: true, imitatorTimer: 1, _botImitatorSpeed: 3 };
        battle.tickBotAbility(unit);
        assert.equal(unit.maxHp, 250);
        assert.equal(unit.hp, expected);
        assert.equal(unit.tankType, 'imitator');
    }
});

test('player imitator preserves missing HP on copying and on returning', () => {
    const battle = makeBattle();
    battle.tankType = 'imitator';
    Object.assign(battle.tank, { maxHp: 250, hp: 150 });
    battle.enemies.push({ x: 600, y: 500, w: 38, h: 38, alive: true, tankType: 'normal' });
    battle.keys = { KeyE: true };
    battle.setTankSpeed = () => {};
    battle.setTankHP = type => {
        battle.tank.maxHp = type === 'imitator' ? 250 : 500;
        battle.tank.hp = battle.tank.maxHp;
    };
    const begin = main.indexOf("        if (tankType === 'imitator' && !tank.imitatorActive)");
    const end = main.indexOf('        if (tank.imitatorCooldown > 0) tank.imitatorCooldown--;', begin);
    assert.ok(begin >= 0 && end > begin);
    vm.runInContext('function tickImitator() {' + main.slice(begin, end) + '}', battle);
    battle.tickImitator();
    assert.equal(battle.tank.hp, 400);
    assert.equal(battle.tank.maxHp, 500);
    battle.tank.hp = 200;
    battle.tank.imitatorTimer = 1;
    battle.tickImitator();
    assert.equal(battle.tank.hp, 0);
    assert.equal(battle.tank.maxHp, 250);
    assert.equal(battle.tankType, 'imitator');
});

test('tracked beams cause a sustained retreat past their damage range', () => {
    for (const active of ['beamActive', 'waterjetActive']) {
        const battle = makeBattle();
        vm.runInContext(bot, battle);
        battle.GameTerrain.movementSpeed = speed => speed;
        Object.assign(battle.tank, { x: 200, y: 280, turretAngle: 0, [active]: true });
        const unit = { x: 350, y: 280, w: 38, h: 38, hp: 300, team: 1, speed: 3, dodgeAccuracy: 1 };
        battle.enemies.push(unit);
        for (let tick = 1; tick <= 90; tick++) {
            battle.window.frameCount = tick;
            battle.tank.turretAngle = battle.botAngle(battle.botCenter(battle.tank), battle.botCenter(unit));
            battle.tryDodgeIncoming(unit);
        }
        const range = active === 'beamActive' ? 300 : 282;
        assert.ok(battle.botDistance(battle.botCenter(unit), battle.botCenter(battle.tank)) > range + unit.w / 2);
    }
});

test('a bot struck by the Illuminat beam escapes even after missing its initial dodge', () => {
    const battle = makeBattle();
    vm.runInContext(bot, battle);
    battle.GameTerrain.movementSpeed = speed => speed;
    battle.setBattleBotDifficulty(0);
    Object.assign(battle.tank, { x: 200, y: 280, turretAngle: 0,
        beamActive: true, beamStart: Date.now(), beamIntensity: 1, beamCooldown: 0 });
    const unit = { x: 350, y: 280, w: 38, h: 38, hp: 300, team: 1,
        alive: true, tankType: 'normal', speed: 3, dodgeAccuracy: 1 };
    battle.enemies.push(unit);
    const start = bot.indexOf('    function updateUnitBeam(unit, targets) {');
    const end = bot.indexOf('    // Illuminat beam logic (Player)', start);
    vm.runInContext(bot.slice(start, end), battle);
    battle.updateUnitBeam(battle.tank, [unit]);
    assert.ok(unit.hp < 300);
    assert.ok(unit.disoriented > 0);
    assert.equal(battle.getBotAI(unit).beamDodgeSource, battle.tank);
    Object.assign(battle.getBotAI(unit), { beamDodgeAllowed: false, beamDodgeRollUntil: 100 });
    battle.window.frameCount = 1;
    assert.equal(battle.tryDodgeIncoming(unit), true);
    assert.ok(unit.x !== 350 || unit.y !== 280);
});

test('player beam damage is applied only by the shared beam update', () => {
    assert.equal(physics.includes('Math.cos(tank.beamAngle) * beamLength'), false);
    assert.ok(bot.includes('function updateUnitBeam(unit, targets)'));
});
