const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8');

function makeNavigation(objects, width = 300, height = 250) {
    const context = vm.createContext({
        objects,
        worldWidth: width,
        worldHeight: height,
        navCell: 25,
        navCols: 0,
        navRows: 0,
        navGrid: null,
        navAgentW: 38,
        navAgentH: 38,
        navNeedsRebuild: true,
        globalPathBudget: 1,
        window: { frameCount: 0 },
        Date: { now: () => 0 },
        GameTerrain: { movementSpeed: speed => speed },
        allies: [], enemies: [], illusions: [],
        checkRectCollision: (a, b) =>
            a.x < b.x + b.w && a.x + a.w > b.x &&
            a.y < b.y + b.h && a.y + a.h > b.y
    });
    vm.runInContext(source, context, { filename: 'bot.js' });
    return context;
}

test('navigation grid matches the full collision scan', () => {
    const objects = [
        { x: 24, y: 40, w: 53, h: 24, type: 'wall' },
        { x: 130, y: 52, w: 30, h: 95, type: 'woodenWall' },
        { x: 210, y: 170, w: 40, h: 40, type: 'box' },
        { x: 75, y: 175, w: 35, h: 35, type: 'barrel' }
    ];
    const nav = makeNavigation(objects);
    nav.buildNavGrid();
    for (let j = 0; j < nav.navRows; j++) {
        for (let i = 0; i < nav.navCols; i++) {
            const rect = { x: (i + 0.5) * 25 - 19, y: (j + 0.5) * 25 - 19, w: 38, h: 38 };
            const expected = rect.x < 0 || rect.y < 0 || rect.x + rect.w > 300 || rect.y + rect.h > 250 ||
                objects.some(obj => nav.checkRectCollision(rect, obj));
            assert.equal(nav.navGrid[j * nav.navCols + i], Number(expected), `cell ${i},${j}`);
        }
    }
});

test('pathfinding routes around a wall and sees the changed map after rebuild', () => {
    const wall = { x: 125, y: 60, w: 25, h: 80, type: 'wall' };
    const nav = makeNavigation([wall], 300, 250);
    const pathAround = nav.findPath(50, 100, 250, 100);
    assert.ok(pathAround && pathAround.length > 1);
    for (const point of pathAround) {
        const rect = { x: point.x - 19, y: point.y - 19, w: 38, h: 38 };
        assert.equal(nav.checkRectCollision(rect, wall), false);
    }
    nav.objects.splice(0, 1);
    nav.buildNavGrid();
    const straightPath = nav.findPath(50, 100, 250, 100);
    assert.ok(straightPath);
    assert.ok(pathAround.some(point => point.y !== pathAround[0].y));
    assert.ok(straightPath.every(point => point.y === straightPath[0].y));
});

test('a bot drives out of a U-shaped wall without cutting corners', () => {
    const walls = [
        { x: 100, y: 100, w: 25, h: 225, type: 'wall' },
        { x: 275, y: 100, w: 25, h: 225, type: 'wall' },
        { x: 100, y: 300, w: 200, h: 25, type: 'wall' }
    ];
    const nav = makeNavigation(walls, 475, 475);
    const unit = { x: 181, y: 181, w: 38, h: 38, speed: 4 };
    const goal = { x: 200, y: 400 };
    let exited = false;
    let arrived = false;
    for (let tick = 1; tick < 300; tick++) {
        nav.window.frameCount = tick;
        nav.globalPathBudget = 1;
        const status = nav.botMoveTo(unit, goal, 0, walls);
        assert.ok(walls.every(wall => !nav.checkRectCollision(unit, wall)), `overlap at tick ${tick}`);
        if (unit.y + unit.h <= 100) exited = true;
        if (status === 'arrived') { arrived = true; break; }
    }
    assert.equal(exited, true);
    assert.equal(arrived, true);
});

test('a bot finishes a long maze route over several navigation steps', () => {
    const walls = [500, 1000, 1500, 2000, 2500].map((x, index) => ({
        x, y: index % 2 ? 150 : 0, w: 50, h: 1650, type: 'wall'
    }));
    const nav = makeNavigation(walls, 3200, 1800);
    const unit = { x: 90, y: 90, w: 38, h: 38, speed: 14 };
    const goal = { x: 3050, y: 170 };
    let arrived = false;
    let suspended = false;
    for (let tick = 1; tick <= 1000; tick++) {
        nav.window.frameCount = tick;
        nav.globalPathBudget = 1;
        const status = nav.botMoveTo(unit, goal, 0, walls);
        suspended ||= !!unit._botAI.pathSearch;
        assert.ok(nav.globalPathBudget >= 0);
        assert.ok(walls.every(wall => !nav.checkRectCollision(unit, wall)));
        if (status === 'arrived') { arrived = true; break; }
    }
    assert.equal(suspended, true);
    assert.equal(arrived, true);
});

test('navigation can refine the grid for an offset corridor that fits the hull', () => {
    const walls = [
        { x: 100, y: 0, w: 200, h: 150, type: 'wall' },
        { x: 100, y: 200, w: 200, h: 125, type: 'wall' }
    ];
    const nav = makeNavigation(walls, 450, 325);
    assert.equal(nav.findPath(60, 240, 340, 240), null);
    const unit = { x: 41, y: 221, w: 38, h: 38, speed: 4 };
    const goal = { x: 340, y: 240 };
    let arrived = false;
    for (let tick = 1; tick < 180; tick++) {
        nav.window.frameCount = tick;
        nav.globalPathBudget = 1;
        const status = nav.botMoveTo(unit, goal, 0, walls);
        assert.ok(walls.every(wall => !nav.checkRectCollision(unit, wall)), `overlap at tick ${tick}`);
        if (status === 'arrived') { arrived = true; break; }
    }
    assert.equal(arrived, true);
    assert.equal(nav.findPath(60, 240, 340, 240, 54, 54, walls, true), null);
});

test('a moving crate blocks the old route and the bot still reaches its destination', () => {
    const crate = { x: 170, y: 180, w: 45, h: 45, type: 'box' };
    const nav = makeNavigation([crate], 440, 325);
    nav.buildNavGrid();
    const unit = { x: 35, y: 100, w: 38, h: 38, speed: 4 };
    const goal = { x: 380, y: 119 };
    let arrived = false;
    for (let tick = 1; tick < 180; tick++) {
        nav.window.frameCount = tick;
        nav.globalPathBudget = 1;
        if (tick === 20) { crate.y = 97; nav.buildNavGrid(); }
        const status = nav.botMoveTo(unit, goal, 0, [crate]);
        assert.equal(nav.checkRectCollision(unit, crate), false);
        if (status === 'arrived') { arrived = true; break; }
    }
    assert.equal(arrived, true);
});

test('a bot lines up with a one-block opening between finer grid lines', () => {
    const walls = [
        { x: 150, y: 0, w: 100, h: 153, type: 'wall' },
        { x: 150, y: 193, w: 100, h: 137, type: 'wall' }
    ];
    const nav = makeNavigation(walls, 440, 330);
    const unit = { x: 45, y: 225, w: 38, h: 38, speed: 3 };
    const goal = { x: 355, y: 230 };
    let arrived = false;
    for (let tick = 1; tick < 210; tick++) {
        nav.window.frameCount = tick;
        nav.globalPathBudget = 1;
        const status = nav.botMoveTo(unit, goal, 0, walls);
        assert.ok(walls.every(wall => !nav.checkRectCollision(unit, wall)));
        if (status === 'arrived') { arrived = true; break; }
    }
    assert.equal(arrived, true);
});

test('all seven bots leave their spawns while patrolling a large map with limited path searches', () => {
    const cover = [
        { x: 2750, y: 0, w: 50, h: 2250, type: 'wall' },
        { x: 2450, y: 400, w: 50, h: 2400, type: 'wall' },
        { x: 3050, y: 1420, w: 550, h: 50, type: 'wall' }
    ];
    const nav = makeNavigation(cover, 3600, 2800);
    nav.currentMode = 'onevsall';
    for (let i = 0; i < 7; i++) {
        nav.enemies.push({ x: 3150, y: 700 + i * 200, w: 38, h: 38, speed: 2.5, team: 1, alive: true, turretAngle: 0 });
    }
    const spawn = nav.enemies.map(nav.botCenter);
    for (let tick = 1; tick <= 60; tick++) {
        nav.window.frameCount = tick;
        nav.globalPathBudget = 1;
        for (const unit of nav.enemies) nav.updateBotSearch(unit, nav.getBotAI(unit), nav.botSquad(unit, false), 0, false);
        assert.ok(nav.globalPathBudget >= 0);
    }
    for (const [i, unit] of nav.enemies.entries()) {
        assert.ok(nav.botDistance(spawn[i], nav.botCenter(unit)) > 70, `bot ${i} must leave its spawn`);
        assert.ok(cover.every(wall => !nav.checkRectCollision(unit, wall)));
    }
});

test('path obstacle prefilter keeps nearby objects and drops distant ones', () => {
    const near = { x: 65, y: 40, w: 20, h: 20, type: 'wall' };
    const far = { x: 250, y: 200, w: 20, h: 20, type: 'wall' };
    const nav = makeNavigation([near, far]);
    const candidates = nav.getPathObstacleCandidates({ x: 40, y: 40, w: 38, h: 38 }, 0, 80);
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0], near);
});

test('path obstacle prefilter does not miss sampled collisions', () => {
    const objects = [];
    for (let i = 0; i < 60; i++) {
        objects.push({ x: (i * 61) % 300, y: (i * 43) % 250, w: 12 + i % 20, h: 10 + i % 15 });
    }
    const nav = makeNavigation(objects);
    const entity = { x: 110, y: 105, w: 38, h: 38 };
    for (let step = 0; step < 24; step++) {
        const angle = step * Math.PI / 12;
        const distance = 80;
        const candidates = nav.getPathObstacleCandidates(entity, angle, distance, 2);
        for (let sample = 0; sample <= 8; sample++) {
            const rect = {
                x: entity.x + Math.cos(angle) * distance * sample / 8 - 2,
                y: entity.y + Math.sin(angle) * distance * sample / 8 - 2,
                w: 42, h: 42
            };
            for (const obj of objects) {
                if (nav.checkRectCollision(rect, obj)) assert.ok(candidates.includes(obj));
            }
        }
    }
});

test('steering chooses the same direction as scanning all objects for each angle', () => {
    const objects = [];
    for (let i = 0; i < 300; i++) {
        objects.push({ x: (i * 79) % 900, y: (i * 113) % 700, w: 10 + i % 40, h: 12 + i % 25 });
    }
    const nav = makeNavigation(objects, 900, 700);
    const offsets = [0, Math.PI/12, -Math.PI/12, Math.PI/8, -Math.PI/8,
        Math.PI/6, -Math.PI/6, Math.PI/4, -Math.PI/4, Math.PI/3, -Math.PI/3,
        Math.PI/2, -Math.PI/2, 2*Math.PI/3, -2*Math.PI/3];
    for (let i = 0; i < 100; i++) {
        const unit = { x: 20 + (i * 59) % 820, y: 20 + (i * 47) % 620, w: 38, h: 38 };
        const angle = i * 0.17, dist = 2 + i % 20, lookDist = Math.max(dist * 4, 50);
        let bestAngle = angle, bestScore = -Infinity, bestClear = 0;
        for (const off of offsets) {
            const clear = nav.clearanceAhead(unit, angle + off, lookDist);
            const score = clear - Math.abs(off) * 25 * 0.4;
            if (score > bestScore) { bestScore = score; bestAngle = angle + off; bestClear = clear; }
        }
        const expectedDist = bestClear < lookDist * 0.3 ? Math.max(bestClear * 0.6, dist * 0.4) : dist;
        const result = nav.steerAroundObstacles(unit, angle, dist);
        assert.equal(result.angle, bestAngle, `angle for unit ${i}`);
        assert.equal(result.dist, expectedDist, `distance for unit ${i}`);
        objects[i].x += 20; // A moved object must be visible on the next call.
    }
});
