// bot.js  pathfinding, navigation grid, enemy AI, ally AI

// Smooth turret rotation: interpolate current angle toward target
function smoothTurretRotation(entity, targetAngle, rotateSpeed = 0.12) {
    if (!entity.turretAngle) entity.turretAngle = 0;
    const current = entity.turretAngle;
    let diff = targetAngle - current;
    // Wrap diff to [-π, π] for shortest path
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    // Interpolate toward target
    if (Math.abs(diff) < rotateSpeed) {
        entity.turretAngle = targetAngle;
    } else {
        entity.turretAngle += Math.sign(diff) * rotateSpeed;
    }
}

const BOT_SIGHT_RANGE = 650;
const BOT_SEARCH_TICKS = 720;

function isBurovoyHiddenFromAI(target) {
    if (!target || target.isLastSeenPlayer) return false;
    const targetType = (typeof tank !== 'undefined' && target === tank && typeof tankType !== 'undefined') ?
        tankType : (target.tankType || 'normal');
    return targetType === 'burovoy' && target.burovoyBurrowActive === true;
}

function filterTargetsByVision(unit, targets) {
    const origin = botCenter(unit);
    const cover = objects.filter(isBotCover);
    return targets.filter(target => {
        if (!isCombatTargetHostile(unit, target)) return false;
        const point = botCenter(target);
        return Math.hypot(point.x - origin.x, point.y - origin.y) <= BOT_SIGHT_RANGE &&
            canCombatUnitLocate(unit, target, true) && botLineClear(origin, point, cover);
    });
}

function canAimPoisonAt(unit, target, origin, cover) {
    if (!isCombatTargetHostile(unit, target) || !canCombatUnitLocate(unit, target, true)) return false;
    return botHasShot(unit, target, botAngle(origin, botCenter(target)), origin, cover);
}

function addPoisonTargets(unit, visible, candidates) {
    if (unit.tankType !== 'toxic') return visible;
    const cover = objects.filter(isBotCover);
    const origin = botCenter(unit);
    return visible.concat(candidates.filter(target => !visible.includes(target) && canAimPoisonAt(unit, target, origin, cover)));
}

function botCenter(unit) {
    return { x: unit.x + (unit.w || 0) / 2, y: unit.y + (unit.h || 0) / 2 };
}

function isBotCover(object) {
    return object.type === 'wall' || object.type === 'woodenWall' || object.type === 'box' || object.type === 'barrel';
}

// Entry fraction of a segment into an optionally expanded rectangle.
function botSegmentHit(from, to, rect, padX = 0, padY = padX) {
    let near = 0;
    let far = 1;
    for (const [start, delta, min, max] of [
        [from.x, to.x - from.x, rect.x - padX, rect.x + rect.w + padX],
        [from.y, to.y - from.y, rect.y - padY, rect.y + rect.h + padY]
    ]) {
        if (Math.abs(delta) < 1e-9) {
            if (start < min || start > max) return Infinity;
            continue;
        }
        const first = (min - start) / delta;
        const last = (max - start) / delta;
        near = Math.max(near, Math.min(first, last));
        far = Math.min(far, Math.max(first, last));
        if (near > far) return Infinity;
    }
    return near;
}

function botLineClear(from, to, cover, padX = 0, padY = padX) {
    const left = Math.min(from.x, to.x) - padX, right = Math.max(from.x, to.x) + padX;
    const top = Math.min(from.y, to.y) - padY, bottom = Math.max(from.y, to.y) + padY;
    return !cover.some(object => object.x <= right && object.x + object.w >= left &&
        object.y <= bottom && object.y + object.h >= top && botSegmentHit(from, to, object, padX, padY) < Infinity);
}

function botRouteClear(unit, from, to, cover) {
    const halfW = unit.w / 2;
    const halfH = unit.h / 2;
    return to.x >= halfW && to.y >= halfH && to.x <= worldWidth - halfW && to.y <= worldHeight - halfH &&
        botLineClear(from, to, cover, halfW - 0.001, halfH - 0.001);
}

function botGapRoute(unit, start, goal, cover) {
    const left = Math.min(start.x, goal.x) - unit.w / 2, right = Math.max(start.x, goal.x) + unit.w / 2;
    const top = Math.min(start.y, goal.y) - unit.h / 2, bottom = Math.max(start.y, goal.y) + unit.h / 2;
    const between = cover.filter(wall => wall.x <= right && wall.x + wall.w >= left && wall.y <= bottom &&
        wall.y + wall.h >= top && botSegmentHit(start, goal, wall, unit.w / 2, unit.h / 2) < Infinity);
    for (const axis of ['x', 'y']) {
        const cross = axis === 'x' ? 'y' : 'x';
        const depth = axis === 'x' ? 'w' : 'h';
        const span = axis === 'x' ? 'h' : 'w';
        for (const wall of between) {
            for (const other of cover) {
                if (other === wall || wall[axis] >= other[axis] + other[depth] || other[axis] >= wall[axis] + wall[depth]) continue;
                const first = wall[cross] < other[cross] ? wall : other;
                const second = first === wall ? other : wall;
                const gap = second[cross] - first[cross] - first[span];
                if (gap < unit[span] || gap >= unit[span] + navCell) continue;
                const half = unit[depth] / 2;
                const left = Math.min(wall[axis], other[axis]) - half - 1;
                const right = Math.max(wall[axis] + wall[depth], other[axis] + other[depth]) + half + 1;
                const forward = start[axis] < goal[axis];
                if (Math.min(start[axis], goal[axis]) >= left || Math.max(start[axis], goal[axis]) <= right) continue;
                const center = second[cross] - gap / 2;
                const entry = { [axis]: forward ? left : right, [cross]: center };
                const exit = { [axis]: forward ? right : left, [cross]: center };
                if (botRouteClear(unit, start, entry, cover) && botRouteClear(unit, entry, exit, cover) &&
                    botRouteClear(unit, exit, goal, cover)) return [entry, exit];
            }
        }
    }
    return null;
}

function pathClearFor(entity, angle, dist, samples = 4) {
    // use entity center for sampling so narrow passages are tested correctly
    const cx = entity.x + (entity.w || 0) / 2;
    const cy = entity.y + (entity.h || 0) / 2;
    const nearbyObjects = getPathObstacleCandidates(entity, angle, dist, 2);
    for (let s = 1; s <= samples; s++) {
        const t = s / samples;
        const sampleCx = cx + Math.cos(angle) * dist * t;
        const sampleCy = cy + Math.sin(angle) * dist * t;
        const tx = sampleCx - (entity.w || 0) / 2;
        const ty = sampleCy - (entity.h || 0) / 2;
        const inflate = 2;
        const rect = { x: tx - inflate, y: ty - inflate, w: (entity.w || 0) + inflate * 2, h: (entity.h || 0) + inflate * 2 };
        for (const obj of nearbyObjects) {
            if (checkRectCollision(rect, obj)) return false;
        }
    }
    // также проверка границ канвы по конечной позиции центра
    const endCx = cx + Math.cos(angle) * dist;
    const endCy = cy + Math.sin(angle) * dist;
    const endX = endCx - (entity.w || 0) / 2;
    const endY = endCy - (entity.h || 0) / 2;
    if (endX < 0 || endY < 0 || endX + entity.w > worldWidth || endY + entity.h > worldHeight) return false;
    return true;
}

// Keep the exact collision tests, but scan distant objects only once per path.
function getPathObstacleCandidates(entity, angle, dist, inflate = 0, candidates = objects) {
    const endX = entity.x + Math.cos(angle) * dist;
    const endY = entity.y + Math.sin(angle) * dist;
    const left = Math.min(entity.x, endX) - inflate;
    const top = Math.min(entity.y, endY) - inflate;
    const right = Math.max(entity.x, endX) + (entity.w || 0) + inflate;
    const bottom = Math.max(entity.y, endY) + (entity.h || 0) + inflate;
    return candidates.filter(obj =>
        obj.x < right && obj.x + obj.w > left &&
        obj.y < bottom && obj.y + obj.h > top
    );
}

// Быстрая оценка свободного расстояния вперед по траектории
function clearanceAhead(entity, angle, maxDist, step = 8, candidates = objects) {
    const cx = entity.x + (entity.w || 0) / 2;
    const cy = entity.y + (entity.h || 0) / 2;
    const effStep = Math.max(6, Math.min(step, (entity.w || 16) * 0.4));
    const nearbyObjects = getPathObstacleCandidates(entity, angle, maxDist, 0, candidates);
    let lastFree = 0;
    for (let d = effStep; d <= maxDist; d += effStep) {
        const px = cx + Math.cos(angle) * d;
        const py = cy + Math.sin(angle) * d;
        const rect = { x: px - (entity.w || 0) / 2, y: py - (entity.h || 0) / 2, w: entity.w, h: entity.h };
        // Canvas bounds
        if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > worldWidth || rect.y + rect.h > worldHeight) return lastFree;
        let hit = false;
        for (const obj of nearbyObjects) {
            if (checkRectCollision(rect, obj)) { hit = true; break; }
        }
        if (hit) return lastFree;
        lastFree = d;
    }
    return Math.min(maxDist, lastFree || maxDist);
}

// Подруливание: выбираем угол с наибольшей свободной дистанцией рядом с целевым
function steerAroundObstacles(entity, desiredAngle, dist) {
    // Always look at least 2 navCells ahead so steering can anticipate walls early
    const lookDist = Math.max(dist * 4, navCell * 2);
    const left = entity.x - lookDist, top = entity.y - lookDist;
    const right = entity.x + (entity.w || 0) + lookDist;
    const bottom = entity.y + (entity.h || 0) + lookDist;
    const candidates = objects.filter(obj => obj.x < right && obj.x + obj.w > left &&
        obj.y < bottom && obj.y + obj.h > top);
    // Denser sampling for smoother avoidance
    const samples = [0, Math.PI/12, -Math.PI/12, Math.PI/8, -Math.PI/8,
                     Math.PI/6, -Math.PI/6, Math.PI/4, -Math.PI/4,
                     Math.PI/3, -Math.PI/3, Math.PI/2, -Math.PI/2,
                     2*Math.PI/3, -2*Math.PI/3];
    let bestAng = desiredAngle;
    let bestScore = -Infinity;
    let bestClear = 0;
    for (const off of samples) {
        const a = desiredAngle + off;
        const clear = clearanceAhead(entity, a, lookDist, 8, candidates);
        // Prefer angles close to desired direction
        const devPenalty = Math.abs(off) * navCell * 0.4;
        const score = clear - devPenalty;
        if (score > bestScore) {
            bestScore = score;
            bestAng = a;
            bestClear = clear;
        }
    }
    // Slow down only when very close to a wall
    const trimmedDist = bestClear < lookDist * 0.3 ? Math.max(bestClear * 0.6, dist * 0.4) : dist;
    return { angle: bestAng, dist: trimmedDist };
}

function botIncomingShots(unit, cover, ticks) {
    const threats = [];
    const center = botCenter(unit);
    for (const shot of bullets) {
        if (!shot || shot.team === undefined || combatTeamsMatch(shot.team, unit.team) || (!shot.vx && !shot.vy)) continue;
        const lifetime = Math.min(ticks, shot.life ?? ticks);
        if (lifetime <= 0) continue;
        const end = { x: shot.x + shot.vx * lifetime, y: shot.y + shot.vy * lifetime };
        const splash = shot.explodeRadius || (shot.type === 'kamikazeBullet' ? 55 : 0);
        const padX = Math.max((shot.w || 0) / 2, splash);
        const padY = Math.max((shot.h || 0) / 2, splash);
        if (center.x < Math.min(shot.x, end.x) - unit.w / 2 - padX ||
            center.x > Math.max(shot.x, end.x) + unit.w / 2 + padX ||
            center.y < Math.min(shot.y, end.y) - unit.h / 2 - padY ||
            center.y > Math.max(shot.y, end.y) + unit.h / 2 + padY) continue;
        const hit = botSegmentHit(shot, end, unit, padX, padY) * lifetime;
        if (hit === Infinity) continue;
        const impact = { x: shot.x + shot.vx * hit, y: shot.y + shot.vy * hit };
        if (botLineClear(shot, impact, cover)) threats.push({ shot, lifetime, padX, padY, hit });
    }
    return threats.sort((first, second) => first.hit - second.hit).slice(0, 4);
}

function botDodgeRisk(unit, start, goal, speed, threats) {
    const distance = botDistance(start, goal);
    let risk = 0;
    for (const { shot, lifetime, padX, padY } of threats) {
        const travel = Math.min(distance / speed, lifetime);
        const ratio = distance ? travel * speed / distance : 0;
        const dx = (goal.x - start.x) * ratio;
        const dy = (goal.y - start.y) * ratio;
        const relative = { x: shot.x + shot.vx * travel - dx, y: shot.y + shot.vy * travel - dy };
        const hitWhileMoving = botSegmentHit(shot, relative, unit, padX, padY);
        if (hitWhileMoving < Infinity) {
            risk += 1 / (2 + hitWhileMoving * travel);
        } else if (travel < lifetime) {
            const end = { x: shot.x + shot.vx * lifetime - dx, y: shot.y + shot.vy * lifetime - dy };
            const hitWhileStopped = botSegmentHit(relative, end, unit, padX, padY);
            if (hitWhileStopped < Infinity) risk += 1 / (2 + travel + hitWhileStopped * (lifetime - travel));
        }
    }
    return risk;
}

function botBehindCover(unit, point, from, cover) {
    if (botLineClear(from, point, cover)) return false;
    const angle = botAngle(from, point) + Math.PI / 2;
    const side = Math.min(unit.w, unit.h) * 0.4;
    return !botLineClear(from, botOffset(point, angle, side), cover) &&
        !botLineClear(from, botOffset(point, angle, -side), cover);
}

const BOT_TROPHY_DIFFICULTIES = [
    { below: 100, dodgeTicks: 12, dodgeChance: 0.05, dodgeError: 0.65, closeDodgeBonus: 0.12,
        rangeError: 0.8, rangeScale: 0.45, abilityChance: 0.28, abilityError: 0.45, cover: false, squad: false },
    { below: 500, dodgeTicks: 16, dodgeChance: 0.28, dodgeError: 0.45,
        rangeError: 0.55, rangeScale: 0.6, abilityChance: 0.42, abilityError: 0.4, cover: false, squad: false },
    { below: 1000, dodgeTicks: 21, dodgeChance: 0.55, dodgeError: 0.28,
        rangeError: 0.33, rangeScale: 0.72, abilityChance: 0.60, abilityError: 0.35, cover: false, squad: false },
    { below: 1500, dodgeTicks: 25, dodgeChance: 0.72, dodgeError: 0.22,
        rangeError: 0.23, rangeScale: 0.78, abilityChance: 0.72, abilityError: 0.28, cover: true, squad: false },
    { below: 2000, dodgeTicks: 28, dodgeChance: 0.84, dodgeError: 0.13,
        rangeError: 0.13, rangeScale: 0.84, abilityChance: 0.83, abilityError: 0.17, cover: true, squad: true },
    { below: 3000, dodgeTicks: 31, dodgeChance: 0.93, dodgeError: 0.07,
        rangeError: 0.07, rangeScale: 0.90, abilityChance: 0.92, abilityError: 0.08, cover: true, squad: true },
    { below: 5000, dodgeTicks: 35, dodgeChance: 0.98, dodgeError: 0.025,
        rangeError: 0.025, rangeScale: 0.96, abilityChance: 0.98, abilityError: 0.025, cover: true, squad: true }
];

let battleBotDifficulty = null;
let battleAllowsAdvancedTactics = false;
let battleAllowsCoverTactics = false;
let battleInterceptor = null;
const botRetreats = new Map();

function setBattleBotDifficulty(totalTrophies) {
    battleBotDifficulty = BOT_TROPHY_DIFFICULTIES.find(level => totalTrophies < level.below) || null;
    battleAllowsAdvancedTactics = totalTrophies >= 10000;
    battleAllowsCoverTactics = totalTrophies >= 20000;
    battleInterceptor = null;
    botRetreats.clear();
}

function getBattleBotDifficulty() {
    return typeof gameState !== 'undefined' && gameState === 'menu' ? null : battleBotDifficulty;
}

function duelBotClearance(point) {
    if (typeof currentMode === 'undefined' || currentMode !== 'duel' ||
        typeof duelState === 'undefined' || !duelState) return Infinity;
    return Math.min(point.x - duelState.minX, duelState.maxX - point.x,
        point.y - duelState.minY, duelState.maxY - point.y);
}

function moveBotFromDuelEdge(unit) {
    const start = botCenter(unit);
    if (duelBotClearance(start) === Infinity) return false;
    const margin = Math.max(unit.w, unit.h) / 2 + 35 + (duelState?.shrinkTimer > duelState?.shrinkInterval - 35 ? duelState.stepSize : 0);
    if (duelBotClearance(start) >= margin) return false;
    const cover = objects.filter(isBotCover);
    const center = { x: (duelState.minX + duelState.maxX) / 2, y: (duelState.minY + duelState.maxY) / 2 };
    const goal = {
        x: Math.max(duelState.minX + margin + 20, Math.min(duelState.maxX - margin - 20, start.x)),
        y: Math.max(duelState.minY + margin + 20, Math.min(duelState.maxY - margin - 20, start.y))
    };
    const candidates = [goal, center];
    for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        candidates.push(botOffset(goal, angle, 55));
    }
    const safe = candidates.filter(point => duelBotClearance(point) >= margin && botPositionFree(unit, point, cover));
    const brain = getBotAI(unit);
    const destination = safe.find(point => botRouteClear(unit, start, point, cover)) ||
        (brain.duelEscapePoint && duelBotClearance(brain.duelEscapePoint) >= margin &&
            botPositionFree(unit, brain.duelEscapePoint, cover) ? brain.duelEscapePoint : safe[0]);
    if (!destination) return false;
    brain.duelEscapePoint = destination;
    if (botMoveTo(unit, destination, 0, cover) === 'moving') return true;
    brain.duelEscapePoint = null;
    return false;
}

function dodgeBotContinuousAttack(unit) {
    const start = botCenter(unit);
    const sources = [typeof tank !== 'undefined' ? tank : null, ...enemies, ...allies].filter(source =>
        source && source !== unit && source.alive !== false && source.hp > 0 &&
        !combatTeamsMatch(source.team, unit.team) &&
        (source.beamActive || source.beamIntensity > 0 || source.waterjetActive));
    const cover = sources.length ? objects.filter(isBotCover) : [];
    const attacks = [];
    for (const source of sources) {
        const origin = botCenter(source);
        const range = source.waterjetActive ? 282 : 300;
        let beamLength = range;
        for (const obstacle of cover) {
            const fraction = botSegmentHit(origin, botOffset(origin, source.turretAngle, range), obstacle);
            if (fraction < Infinity) beamLength = Math.min(beamLength, range * fraction);
        }
        const end = botOffset(origin, source.turretAngle, beamLength);
        const hit = botSegmentHit(origin, end, unit, 14, 14);
        const tracking = source._botAI?.target === unit || unit._botAI?.beamDodgeSource === source;
        if ((hit === Infinity && (!tracking || botDistance(origin, start) > range + unit.w / 2 + 30)) ||
            !botLineClear(origin, start, cover)) continue;
        attacks.push({ source, origin, range, angle: source.turretAngle });
    }
    if (!attacks.length) {
        if (unit._botAI) {
            unit._botAI.beamDodgeSource = null;
            unit._botAI.beamDodgePoint = null;
        }
        return false;
    }
    const difficulty = getBattleBotDifficulty();
    const brain = getBotAI(unit);
    const tick = botTick();
    if (brain.beamDodgeRollUntil === undefined || tick >= brain.beamDodgeRollUntil) {
        brain.beamDodgeRollUntil = tick + 24;
        brain.beamDodgeAllowed = !difficulty || Math.random() < difficulty.dodgeChance;
    }
    if (!brain.beamDodgeAllowed && !(unit.disoriented > 0 || unit.invertedControls > 0)) return false;
    const speed = GameTerrain.movementSpeed(unit.speed || 0, unit) * 1.33;
    if (speed <= 0) return false;
    const previous = brain.beamDodgePoint;
    if (brain.beamDodgeSource === attacks[0].source && previous && botDistance(start, previous) > 4 &&
        botRouteClear(unit, start, previous, cover) && duelBotClearance(previous) >= 20) {
        const angle = botAngle(start, previous);
        if (moveSmallSteps(unit, angle, Math.min(speed, botDistance(start, previous)))) {
            unit.baseAngle = angle;
            return true;
        }
    }
    brain.beamDodgePoint = null;
    let best = null;
    let bestScore = -Infinity;
    for (const turn of [0.5, -0.5, 0.25, -0.25, 0, 0.75, -0.75, 1]) {
        const angle = botAngle(attacks[0].origin, start) + turn * Math.PI;
        const point = botOffset(start, angle, 64);
        if (duelBotClearance(point) < 20 || !botPositionFree(unit, point, cover) || !botRouteClear(unit, start, point, cover)) continue;
        let score = 0;
        for (const attack of attacks) {
            const distance = botDistance(point, attack.origin);
            const offset = Math.abs(Math.sin(botAngle(attack.origin, point) - attack.angle) * distance);
            score += Math.min(65, offset) + (distance - botDistance(start, attack.origin)) * 1.2;
            if (!botLineClear(attack.origin, point, cover)) score += 150;
            if (distance > attack.range + unit.w / 2) score += 120;
        }
        if (score > bestScore) {
            bestScore = score;
            best = { angle, point };
        }
    }
    if (!best || !moveSmallSteps(unit, best.angle, speed)) return false;
    brain.beamDodgeSource = attacks[0].source;
    brain.beamDodgePoint = best.point;
    unit.baseAngle = best.angle;
    return true;
}

function tryDodgeIncoming(unit) {
    const accuracy = unit.dodgeAccuracy ?? DODGE_BASE_ACCURACY;
    if (accuracy <= 0) return false;
    if (dodgeBotContinuousAttack(unit)) return true;
    const start = botCenter(unit);
    const speed = GameTerrain.movementSpeed(unit.speed ?? 2.5, unit) * 1.33;
    if (speed <= 0) return false;
    const tick = botTick();
    const brain = getBotAI(unit);
    if (!bullets.length && !brain.dodge) return false;
    const cover = objects.filter(isBotCover);
    const difficulty = getBattleBotDifficulty();
    const horizon = 24 + Math.round(accuracy * 12);
    let threats = botIncomingShots(unit, cover, Math.min(horizon, difficulty?.dodgeTicks ?? horizon));
    if (threats.length && brain.target && (battleAllowsAdvancedTactics || botWeapon(unit)[1] <= 205) &&
        filterTargetsByVision(unit, [brain.target]).length) {
        observeBotTargetShot(unit, brain, brain.target, botCenter(brain.target), tick);
    }
    let dodge = brain.dodge;
    if (dodge && (tick > dodge.until || botDistance(start, dodge.point) < 2 || !botRouteClear(unit, start, dodge.point, cover))) {
        if (dodge.from && botBehindCover(unit, start, dodge.from, cover)) brain.coverWait = { from: dodge.from, until: tick + 20 };
        brain.dodge = dodge = null;
    }
    let roughDodge = false;
    if (difficulty && threats.length) {
        const rolls = brain.dodgeRolls ??= new WeakMap();
        const closeBonus = botWeapon(unit)[1] <= 205 ? difficulty.closeDodgeBonus || 0 : 0;
        const chance = difficulty.dodgeChance + closeBonus;
        threats = threats.filter(({ shot }) => {
            if (!rolls.has(shot)) rolls.set(shot, Math.random());
            return rolls.get(shot) < chance;
        });
        roughDodge = threats.length > 0 && rolls.get(threats[0].shot) < chance * difficulty.dodgeError;
    }
    const currentRisk = dodge ? botDodgeRisk(unit, start, dodge.point, speed, threats) :
        threats.reduce((sum, threat) => sum + 1 / (2 + threat.hit), 0);
    if (currentRisk > 0 && (!roughDodge || !dodge)) {
        const shot = threats[0].shot;
        const angle = Math.atan2(shot.vy, shot.vx);
        const from = { x: shot.x, y: shot.y };
        let best = Infinity;
        let choice = null;
        const turns = roughDodge ? [0.25, -0.25, 0.75, -0.75] : [0.5, -0.5, 0.32, -0.32, 0.67, -0.67, 0, 1];
        const distances = roughDodge ? [24, 32] : [48, 72, 30];
        for (const turn of turns) {
            for (const distance of distances) {
                const point = botOffset(start, angle + turn * Math.PI, distance);
                if (!botRouteClear(unit, start, point, cover) || duelBotClearance(point) < 20) continue;
                const x = point.x - unit.w / 2, y = point.y - unit.h / 2;
                if (typeof isEntityPlacementFree === 'function' && !isEntityPlacementFree(unit, x, y)) continue;
                const risk = botDodgeRisk(unit, start, point, speed, threats);
                if (!roughDodge && risk >= currentRisk) continue;
                const sheltered = difficulty?.cover !== false && botBehindCover(unit, point, from, cover);
                const score = risk * (roughDodge ? 1 : 10) + distance / 400 - (sheltered ? 0.55 : 0);
                if (score >= best) continue;
                best = score;
                choice = { point, from: sheltered ? from : null, until: tick + Math.ceil(distance / speed) + 2 };
            }
        }
        if (choice) brain.dodge = dodge = choice;
    }
    if (!dodge) return false;
    const angle = botAngle(start, dodge.point);
    const distance = Math.min(speed, botDistance(start, dodge.point));
    if (!moveSmallSteps(unit, angle, distance)) {
        brain.dodge = null;
        return false;
    }
    unit.baseAngle = angle;
    return true;
}

function holdBotCover(unit) {
    const wait = unit._botAI?.coverWait;
    if (!wait || botTick() >= wait.until) return false;
    if (unit.fireCooldown <= 0) return false;
    return botBehindCover(unit, botCenter(unit), wait.from, objects.filter(isBotCover));
}

function buildNavGrid(cellSize = navCell) {
    navCell = cellSize;
    navCols = Math.ceil(worldWidth / navCell);
    navRows = Math.ceil(worldHeight / navCell);
    navGrid = new Array(navCols * navRows).fill(0);
    for (let j = 0; j < navRows; j++) {
        for (let i = 0; i < navCols; i++) {
            const x = (i + 0.5) * navCell - navAgentW / 2;
            const y = (j + 0.5) * navCell - navAgentH / 2;
            if (x < 0 || y < 0 || x + navAgentW > worldWidth || y + navAgentH > worldHeight) {
                navGrid[j * navCols + i] = 1;
            }
        }
    }
    // Visit only cells close enough to overlap each solid obstacle.
    for (const obj of objects) {
        if (!isBotCover(obj)) continue;
        const firstCol = Math.max(0, Math.floor((obj.x - navAgentW / 2) / navCell) - 1);
        const lastCol = Math.min(navCols - 1, Math.ceil((obj.x + obj.w + navAgentW / 2) / navCell));
        const firstRow = Math.max(0, Math.floor((obj.y - navAgentH / 2) / navCell) - 1);
        const lastRow = Math.min(navRows - 1, Math.ceil((obj.y + obj.h + navAgentH / 2) / navCell));
        for (let j = firstRow; j <= lastRow; j++) {
            for (let i = firstCol; i <= lastCol; i++) {
                const agentRect = {
                    x: (i + 0.5) * navCell - navAgentW / 2,
                    y: (j + 0.5) * navCell - navAgentH / 2,
                    w: navAgentW, h: navAgentH
                };
                if (checkRectCollision(agentRect, obj)) navGrid[j * navCols + i] = 1;
            }
        }
    }
}

function worldToCell(x, y) {
    const ci = Math.max(0, Math.min(navCols - 1, Math.floor(x / navCell)));
    const rj = Math.max(0, Math.min(navRows - 1, Math.floor(y / navCell)));
    return { ci, rj };
}

function findPath(sx, sy, gx, gy, width = navAgentW, height = navAgentH, cover = objects.filter(isBotCover), fine = false, brain = null) {
    if (!navGrid) {
        buildNavGrid();
        navNeedsRebuild = false;
    }
    if (!brain) {
        const search = searchBotPath(sx, sy, gx, gy, width, height, cover, fine);
        let result = search.next();
        while (!result.done) result = search.next();
        return result.value;
    }
    if (!brain.pathSearch) {
        brain.pathSearch = {
            iterator: searchBotPath(sx, sy, gx, gy, width, height, cover, fine),
            start: { x: sx, y: sy }
        };
    }
    const result = brain.pathSearch.iterator.next();
    if (!result.done) return undefined;
    brain.pathSearch = null;
    return result.value;
}

function* searchBotPath(sx, sy, gx, gy, width, height, cover, fine) {
    const grid = navGrid;
    const step = fine ? navCell / 2 : navCell;
    const cols = fine ? Math.floor(worldWidth / step) + 1 : navCols;
    const rows = fine ? Math.floor(worldHeight / step) + 1 : navRows;
    const offset = fine ? 0 : 0.5;
    const centerAt = (i, j) => ({ x: (i + offset) * step, y: (j + offset) * step });
    const gridCell = fine ? (x, y) => ({ ci: Math.round(x / step), rj: Math.round(y / step) }) : worldToCell;
    const start = gridCell(sx, sy);
    const goal = gridCell(gx, gy);
    const unit = { w: width, h: height };
    const standardSize = !fine && width === navAgentW && height === navAgentH;
    const checked = new Map();
    function cellFree(i, j) {
        if (i < 0 || j < 0 || i >= cols || j >= rows) return false;
        const index = j * cols + i;
        if (standardSize) return !grid[index];
        if (!checked.has(index)) {
            const center = centerAt(i, j);
            checked.set(index, botRouteClear(unit, center, center, cover));
        }
        return checked.get(index);
    }

    function connectToGrid(cell, point) {
        const center = centerAt(cell.ci, cell.rj);
        if (cellFree(cell.ci, cell.rj) && botRouteClear(unit, point, center, cover)) return true;
        let distance = Infinity;
        let nearest = null;
        for (let j = Math.max(0, cell.rj - 4); j <= Math.min(rows - 1, cell.rj + 4); j++) {
            for (let i = Math.max(0, cell.ci - 4); i <= Math.min(cols - 1, cell.ci + 4); i++) {
                const candidate = centerAt(i, j);
                const d = Math.hypot(candidate.x - point.x, candidate.y - point.y);
                if (d >= distance || !cellFree(i, j) || !botRouteClear(unit, point, candidate, cover)) continue;
                distance = d;
                nearest = { ci: i, rj: j };
            }
        }
        if (!nearest) return false;
        Object.assign(cell, nearest);
        return true;
    }
    if (!connectToGrid(start, { x: sx, y: sy }) || !connectToGrid(goal, { x: gx, y: gy })) return null;

    const startIndex = start.rj * cols + start.ci;
    const goalIndex = goal.rj * cols + goal.ci;
    const gScore = new Map();
    const cameFrom = new Map();
    const closed = new Set();
    const open = [];
    const heuristic = (i, j) => {
        const dx = Math.abs(i - goal.ci), dy = Math.abs(j - goal.rj);
        return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
    };
    const pushOpen = node => {
        let pos = open.length;
        open.push(node);
        while (pos > 0) {
            const parent = (pos - 1) >> 1;
            if (open[parent].f <= node.f) break;
            open[pos] = open[parent];
            pos = parent;
        }
        open[pos] = node;
    };
    const popOpen = () => {
        const first = open[0];
        const last = open.pop();
        if (open.length) {
            let pos = 0;
            while (pos * 2 + 1 < open.length) {
                let child = pos * 2 + 1;
                if (child + 1 < open.length && open[child + 1].f < open[child].f) child++;
                if (last.f <= open[child].f) break;
                open[pos] = open[child];
                pos = child;
            }
            open[pos] = last;
        }
        return first;
    };
    gScore.set(startIndex, 0);
    pushOpen({ index: startIndex, i: start.ci, j: start.rj, g: 0, f: heuristic(start.ci, start.rj) });

    const neigh = [ [1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1] ];
    let work = 0;
    let started = Date.now();
    while (open.length) {
        if (work >= 700 || (work > 0 && work % 32 === 0 && Date.now() - started >= 3)) {
            yield;
            work = 0;
            started = Date.now();
        }
        work++;

        const curNode = popOpen();
        const curIndex = curNode.index;
        if (closed.has(curIndex) || curNode.g !== gScore.get(curIndex)) continue;
        if (curIndex === goalIndex) {
            const path = [];
            let index = curIndex;
            while (index !== undefined) {
                path.push(centerAt(index % cols, Math.floor(index / cols)));
                index = cameFrom.get(index);
            }
            path.reverse();
            return path;
        }
        closed.add(curIndex);

        for (const d of neigh) {
            const ni = curNode.i + d[0], nj = curNode.j + d[1];
            if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
            const nextIndex = nj * cols + ni;
            if (closed.has(nextIndex) || !cellFree(ni, nj)) continue;
            const nearCorner = d[0] && d[1] && (!cellFree(ni, curNode.j) || !cellFree(curNode.i, nj));
            if ((nearCorner || width < step || height < step) &&
                !botRouteClear(unit, centerAt(curNode.i, curNode.j), centerAt(ni, nj), cover)) continue;
            const tentativeG = curNode.g + ((d[0] && d[1]) ? Math.SQRT2 : 1);
            if (tentativeG >= (gScore.get(nextIndex) ?? Infinity)) continue;
            cameFrom.set(nextIndex, curIndex);
            gScore.set(nextIndex, tentativeG);
            pushOpen({ index: nextIndex, i: ni, j: nj, g: tentativeG, f: tentativeG + heuristic(ni, nj) });
        }
    }
    return null;
}

// Проверить, можно ли поместить `entity` в позицию x,y без пересечений со стенами

function moveSmallSteps(entity, angle, dist, forced = false) {
    // Optimization: Check the full distance first if short, otherwise step by entity size
    // Walls are grid based (usually > 20px), bullets are small but tanks are huge (38px).
    // Stepping by 1px is too slow. Stepping by 1/2 tank size is safe enough.
    if (!(dist > 0)) return true;
    const step = Math.min(dist, 10);
    const steps = Math.ceil(dist / step);
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const canPhaseWalls = (typeof canBurovoyPhaseThroughWalls === 'function') && canBurovoyPhaseThroughWalls(entity);
    
    // Optimization: Pre-screen destination to avoid loop if possible
    // Only if no physics interaction (pushing) is needed, but we need to push boxes.
    // So we iterate steps.

    for (let i = 0; i < steps; i++) {
        const stepDistance = Math.min(step, dist - i * step);
        const dxStep = dirX * stepDistance;
        const dyStep = dirY * stepDistance;
        const nx = entity.x + dxStep;
        const ny = entity.y + dyStep;

        // Быстрая проверка на стены/границы
        // Check map bounds first (cheaper)
        if (nx < 0 || ny < 0 || nx + entity.w > worldWidth || ny + entity.h > worldHeight) return false;
        if (!forced && typeof currentMode !== 'undefined' && currentMode === 'duel' && entity !== tank) {
            const clearance = duelBotClearance({ x: nx + entity.w / 2, y: ny + entity.h / 2 });
            if (clearance < 20 && clearance < duelBotClearance(botCenter(entity))) return false;
        }

        let blocked = false;
        let collider = null;

        // Single loop to find collision
        for (const obj of objects) {
            // Check collision with wall or box
            if (nx < obj.x + obj.w && nx + entity.w > obj.x &&
                ny < obj.y + obj.h && ny + entity.h > obj.y) {
                    if (obj.type === 'wall' || obj.type === 'woodenWall') {
                        if (canPhaseWalls) continue;
                        blocked = true;
                        break;
                    }
                    if (obj.type === 'box' || obj.type === 'barrel') {
                        if (canPhaseWalls) continue;
                        collider = obj;
                        break;
                    } // Hit first box and handle
            }
        }
        
        if (blocked) return false;

        // Проверяем, не пересекается ли с ящиком — тогда попробуем его сдвинуть
        if (collider) {
            if (!pushObstacleChain(entity, dxStep, dyStep, true)) return false;
            continue;
        }

        // Перед окончательным перемещением проверяем пересечение с другими танками
        const testRect = { x: nx, y: ny, w: entity.w, h: entity.h };
        if (!canPhaseWalls) {
            if (typeof tank !== 'undefined' && tank !== entity && tank.alive !== false &&
                !isBurovoyHiddenFromAI(tank) && checkRectCollision(testRect, tank)) return false;
            for (const a of allies) {
                if (a && a.alive !== false && a !== entity && !isBurovoyHiddenFromAI(a) && checkRectCollision(testRect, a)) return false;
            }
            for (const e of enemies) {
                if (!e || e.alive === false || e === entity) continue;
                // Burrowed burovoy is underground — doesn't physically block other bots
                if (e.tankType === 'burovoy' && e.burovoyBurrowActive === true) continue;
                if (checkRectCollision(testRect, e)) return false;
            }
            for (const il of illusions) { if (il && il.life > 0 && il !== entity && checkRectCollision(testRect, il)) return false; }
        }

        // Наконец, двигаем сущность на шаг
        entity.x = nx; entity.y = ny;
    }
    return true;
}

// Добавляем функцию для рисования отладочных линий
function drawDebugLines() {
    for (const l of debugLines) {
        ctx.beginPath();
        ctx.strokeStyle = l.color || 'red';
        ctx.lineWidth = l.width || 2;
        ctx.moveTo(l.x1, l.y1);
        ctx.lineTo(l.x2, l.y2);
        ctx.stroke();
    }
    // очищаем после рисования
    debugLines = [];
}


function moveParalyzedUnit(unit, candidates, speedFactor = 1, fallbackAngle = null) {
    if (speedFactor === 1 && tryDodgeIncoming(unit)) return;
    const targets = filterTargetsByVision(unit, candidates.filter(target => target && target !== unit && target.alive !== false && !combatTeamsMatch(target.team, unit.team)));
    let nearest = null;
    let nearestDistance = Infinity;
    const centerX = unit.x + unit.w / 2;
    const centerY = unit.y + unit.h / 2;
    for (const target of targets) {
        const dx = centerX - (target.x + (target.w || 0) / 2);
        const dy = centerY - (target.y + (target.h || 0) / 2);
        const distance = dx * dx + dy * dy;
        if (distance < nearestDistance) { nearest = target; nearestDistance = distance; }
    }
    const angle = nearest ?
        Math.atan2(centerY - (nearest.y + (nearest.h || 0) / 2), centerX - (nearest.x + (nearest.w || 0) / 2)) : fallbackAngle;
    if (angle === null) return;
    const speed = GameTerrain.movementSpeed(unit.speed || 2.5, unit) * speedFactor;
    for (const offset of [0, -Math.PI / 4, Math.PI / 4, -Math.PI / 2, Math.PI / 2]) {
        if (moveSmallSteps(unit, angle + offset, speed)) {
            unit.baseAngle = angle + offset;
            return;
        }
    }
}

function tickBotKamikaze(unit) {
    unit.kamikazeUltCooldown = Math.max(0, (unit.kamikazeUltCooldown || 0) - 1);
    unit.kamikazeRecoveryTimer = Math.max(0, (unit.kamikazeRecoveryTimer || 0) - 1);
    unit._kamikazeTrailThisTick = !!unit.kamikazeUltActive;
    if (unit.paralyzed && unit.kamikazeUltActive) finishKamikazeDash(unit, false);
}

function handleBotKamikazeMovement(unit, candidates) {
    if ((unit.kamikazeUltActive || (unit.kamikazeRecoveryTimer || 0) > 0) && unit.iceSlowed) {
        unit.iceSlowedTime--;
        if (unit.iceSlowedTime <= 0) unit.iceSlowed = false;
    }
    if (unit.kamikazeUltActive) {
        const targets = filterTargetsByVision(unit, candidates.filter(target => target && target !== unit && target.alive !== false && !combatTeamsMatch(target.team, unit.team)));
        let nearest = null, distance = Infinity;
        const x = unit.x + unit.w / 2, y = unit.y + unit.h / 2;
        for (const target of targets) {
            const d = Math.hypot(target.x + target.w / 2 - x, target.y + target.h / 2 - y);
            if (d < distance) { nearest = target; distance = d; }
        }
        const angle = nearest ? Math.atan2(nearest.y + nearest.h / 2 - y, nearest.x + nearest.w / 2 - x) : unit.kamikazeDashAngle;
        updateKamikazeDash(unit, angle);
        return true;
    }
    if ((unit.kamikazeRecoveryTimer || 0) > 0) {
        moveParalyzedUnit(unit, candidates, unit.iceSlowed ? 0.325 : 0.65, (unit.kamikazeDashAngle || 0) + Math.PI);
        return true;
    }
    return false;
}

function tryBotKamikazeDash(unit, target) {
    if (unit.tankType !== 'kamikaze' || (unit.kamikazeUltCooldown || 0) > 0) return false;
    const dx = target.x + target.w / 2 - unit.x - unit.w / 2;
    const dy = target.y + target.h / 2 - unit.y - unit.h / 2;
    const distance = Math.hypot(dx, dy);
    const difference = Math.atan2(Math.sin(Math.atan2(dy, dx) - unit.turretAngle), Math.cos(Math.atan2(dy, dx) - unit.turretAngle));
    return distance > 70 && distance < 340 && Math.abs(difference) < 0.18 &&
        !unit.sandNoShootTimer && botRouteClear(unit, botCenter(unit), botCenter(target), objects.filter(isBotCover)) &&
        startKamikazeDash(unit);
}

function createBotBasicProjectile(unit, owner) {
    const type = unit.tankType || 'normal';
    if (type === 'kamikaze') return createKamikazeProjectile(unit, owner);
    const angle = unit.turretAngle || 0;
    const centerX = unit.x + unit.w / 2;
    const centerY = unit.y + unit.h / 2;
    let offset = 25, speed = 5, life = 100, width = 9, height = 9;
    let projectileType = type, damage = 100;
    if (type === 'ice') { width = height = 8; }
    else if (type === 'egyptian') { offset = 24; speed = 7.2; life = 110; width = 10; height = 4; projectileType = 'egyptArrow'; }
    else if (type === 'pyro') { offset = 22; speed = 5.5; life = 90; projectileType = 'pyroBullet'; damage = 70; }
    else if (type === 'mechShield') { offset = 26; speed = 5.5; life = 110; width = height = 14; damage = 120; }
    else if (type === 'mechRocket') { offset = 26; speed = 5.5; life = 110; width = height = 12; projectileType = 'mechRocketBullet'; damage = 150; }
    else if (type === 'ai') { damage = 80; }
    else if (type !== 'normal') return null;
    const projectile = {
        x: centerX + Math.cos(angle) * offset,
        y: centerY + Math.sin(angle) * offset,
        w: width, h: height,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life, owner, team: unit.team, sourceUnit: unit,
        type: projectileType, damage
    };
    if (type === 'mechRocket') projectile.explodeRadius = 50;
    return projectile;
}

function createBotMirrorProjectile(unit, owner) {
    const angle = unit.turretAngle || 0;
    const recentType = unit.lastHitType && Date.now() - (unit.lastHitTime || 0) < 3000
        ? unit.lastHitType : 'mirror';
    const projectile = {
        x: unit.x + unit.w / 2 + Math.cos(angle) * 25,
        y: unit.y + unit.h / 2 + Math.sin(angle) * 25,
        vx: Math.cos(angle) * 6, vy: Math.sin(angle) * 6,
        life: 100, owner, team: unit.team, sourceUnit: unit,
        type: recentType, w: 8, h: 8, damage: 100
    };
    if (recentType === 'plasma' || recentType === 'purple') {
        Object.assign(projectile, { w: 10, h: 10, damage: 350, piercing: true });
    } else if (recentType === 'fire') {
        Object.assign(projectile, { w: 5, h: 5, damage: 22 });
    } else if (recentType === 'toxic') {
        Object.assign(projectile, { w: 6, h: 6, explodeTimer: 45, spawned: 5 });
    } else if (recentType === 'musical') {
        Object.assign(projectile, { w: 12, h: 12, damage: 200, bounces: 0, maxBounces: 3 });
    } else if (recentType === 'ice') {
        Object.assign(projectile, { w: 8, h: 8, vx: Math.cos(angle) * 5, vy: Math.sin(angle) * 5 });
    } else if (recentType === 'egyptArrow') {
        Object.assign(projectile, { w: 10, h: 4, life: 110, vx: Math.cos(angle) * 7.2, vy: Math.sin(angle) * 7.2 });
    } else if (recentType === 'machinegun') {
        Object.assign(projectile, { w: 7, h: 7, damage: MACHINEGUN_BULLET_DAMAGE });
    } else if (recentType === 'mechRocketBullet') {
        Object.assign(projectile, { w: 12, h: 12, damage: 150, explodeRadius: 50, vx: Math.cos(angle) * 9, vy: Math.sin(angle) * 9 });
    }
    restoreMirrorProjectileSize(unit, projectile);
    return projectile;
}

const BOT_TOXIC_SHOT = { speed: 7, muzzle: 25, fuse: 45, spawnDelay: 5 };

function botToxicImpactTick(origin, angle, cover) {
    const { speed, muzzle, fuse, spawnDelay } = BOT_TOXIC_SHOT;
    const flight = fuse + spawnDelay - 1;
    const start = botOffset(origin, angle, muzzle);
    const landing = botOffset(start, angle, speed * flight);
    let impactTick = flight;
    for (const wall of cover) {
        if (wall.type !== 'woodenWall') continue;
        const hit = botSegmentHit(start, landing, wall, 3);
        if (hit === Infinity) continue;
        const tick = Math.max(1, Math.floor(hit * flight) + 1);
        if (tick >= impactTick) continue;
        const sample = botOffset(start, angle, speed * tick);
        if (checkRectCollision({ x: sample.x - 3, y: sample.y - 3, w: 6, h: 6 }, wall)) impactTick = tick;
    }
    return impactTick;
}

function createBotToxicShot(unit, owner) {
    const { speed, muzzle, fuse, spawnDelay } = BOT_TOXIC_SHOT;
    const angle = unit.turretAngle;
    const origin = botOffset(botCenter(unit), angle, muzzle);
    return { ...origin, w: 6, h: 6, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: 500, owner, team: unit.team, sourceUnit: unit, type: 'toxic', explodeTimer: fuse, spawned: spawnDelay };
}

// Preferred minimum, preferred maximum, attack reach from hull center, muzzle offset, projectile clearance.
const BOT_WEAPONS = {
    normal: [175, 340, 525, 25, 4.5], ai: [175, 340, 525, 25, 4.5], ice: [125, 250, 525, 25, 4],
    fire: [65, 110, 198, 18, 4], buckshot: [48, 77, 98, 20, 3], burovoy: [54, 76, 92, 0, 0],
    myasnoy: [75, 140, 240, 18, 2.5], waterjet: [100, 205, 282, 22, 4], mine: [38, 64, 75, 0, 0],
    buratino: [185, 250, 320, 0, 0], illuminat: [155, 245, 300, 0, 0], toxic: [288, 400, 458, 25, 3],
    plasma: [260, 460, 1777, 25, 5], musical: [200, 385, 1027, 25, 6], mirror: [165, 300, 520, 25, 5],
    egyptian: [230, 405, 816, 24, 5], machinegun: [140, 290, 595, 35, 3.5], electric: [120, 250, 745, 25, 5],
    robot: [270, 485, 1285, 25, 3], medical: [210, 350, 625, 25, 5], roman: [145, 295, 870, 25, 5],
    kvant: [190, 340, 560, 26, 6], pyro: [165, 310, 517, 22, 4.5], air: [215, 385, 772, 22, 5],
    time: [180, 325, 525, 25, 7], spartan: [115, 250, 1066, 26, 2.5], imitator: [180, 325, 525, 25, 4.5],
    kamikaze: [105, 205, 415, 25, 5], mechDiy: [190, 380, 822, 22, 5],
    mechShield: [150, 295, 631, 26, 7], mechRocket: [225, 400, 631, 26, 6]
};

const BOT_SHOT_SPEED = {
    normal: 5, ai: 5, ice: 5, fire: 4.1, buckshot: 6, myasnoy: 5.25, toxic: 7,
    plasma: 8, musical: 6, egyptian: 7.2, machinegun: 7, electric: 4, robot: 18,
    medical: 5, roman: 6.5, kvant: 5.5, pyro: 5.5, air: 6, time: 5, spartan: 8,
    imitator: 5, kamikaze: 6, mechDiy: 10, mechShield: 5.5, mechRocket: 5.5
};

const botSquads = new WeakMap();

function getBotAI(unit) {
    if (!unit._botAI || unit._botAI.team !== unit.team) unit._botAI = { team: unit.team };
    return unit._botAI;
}

function botTick() {
    return typeof window === 'undefined' ? 0 : window.frameCount || 0;
}

function botDistance(point, other) {
    return Math.hypot(point.x - other.x, point.y - other.y);
}

function botAngle(point, other) {
    return Math.atan2(other.y - point.y, other.x - point.x);
}

function botOffset(point, angle, distance) {
    return { x: point.x + Math.cos(angle) * distance, y: point.y + Math.sin(angle) * distance };
}

function botWeapon(unit) {
    if (unit.tankType === 'myasnoy' && unit.myasnoyUltActive) return [42, 70, unit.w * 2.2, 0, 0];
    return BOT_WEAPONS[unit.tankType] || BOT_WEAPONS.normal;
}

function botPreferredRange(unit, target) {
    const [min, max] = botWeapon(unit);
    const difficulty = getBattleBotDifficulty();
    if (!difficulty || max <= 205) return [min, max];
    const brain = getBotAI(unit);
    const tick = botTick();
    let plan = brain.rangePlan;
    if (!plan || plan.target !== target || plan.weapon !== unit.tankType || tick >= plan.until) {
        plan = brain.rangePlan = {
            target, weapon: unit.tankType, until: tick + 120,
            scale: Math.random() < difficulty.rangeError ? difficulty.rangeScale : 1
        };
    }
    return [min * plan.scale, max * plan.scale];
}

function botHasShot(unit, target, angle = unit.turretAngle, origin = botCenter(unit), cover = objects.filter(isBotCover), hitbox = target) {
    let [, , reach, muzzle, padding] = botWeapon(unit);
    const type = unit.tankType;
    if (type === 'mirror') {
        const shot = createBotMirrorProjectile(unit, 'enemy');
        const lifetime = shot.type === 'toxic' ? shot.explodeTimer : shot.life;
        reach = muzzle + Math.hypot(shot.vx, shot.vy) * lifetime;
        padding = Math.max(shot.w, shot.h) / 2;
    }
    const start = botOffset(origin, angle, muzzle);
    if (type === 'toxic') {
        const impactTick = botToxicImpactTick(origin, angle, cover);
        const cloud = botOffset(start, angle, BOT_TOXIC_SHOT.speed * impactTick);
        return botDistance(cloud, botCenter(hitbox)) < 90;
    }
    const end = botOffset(origin, angle, reach);
    const targetPoint = botCenter(target);
    if (type === 'buratino') {
        return botDistance(botOffset(origin, angle, 220), targetPoint) <= 100 && botLineClear(origin, targetPoint, cover);
    }
    if (type === 'mine') return botDistance(origin, targetPoint) <= reach && botLineClear(origin, targetPoint, cover);
    if (type === 'burovoy') {
        const shape = getBurovoyDrillHitShape({ x: origin.x - unit.w / 2, y: origin.y - unit.h / 2, w: unit.w, h: unit.h }, { angle });
        return !unit.burovoyBurrowActive && botLineClear(origin, targetPoint, cover) &&
            (drillIntersectsRect(shape.startX, shape.startY, shape.endX, shape.endY, shape.drillWidth, target) ||
                circleIntersectsRect(shape.endX, shape.endY, shape.tipRadius, target));
    }
    if (type === 'mechDiy') {
        const lateral = (unit.mechBurstCannon || 0) % 2 === 0 ? 5 : -5;
        const offset = botOffset({ x: 0, y: 0 }, angle + Math.PI / 2, lateral);
        start.x += offset.x; start.y += offset.y;
        end.x += offset.x; end.y += offset.y;
    }
    const hit = botSegmentHit(start, end, hitbox, padding);
    if (hit === Infinity) return false;
    const impact = { x: start.x + (end.x - start.x) * hit, y: start.y + (end.y - start.y) * hit };
    if (!botLineClear(origin, impact, cover, padding)) return false;
    return [tank, ...allies, ...enemies, ...playerDrones, ...enemyDrones].every(other =>
        !other || other === unit || other === target || other.alive === false || isBurovoyHiddenFromAI(other) ||
        !combatTeamsMatch(unit.team, other.team) || botSegmentHit(origin, impact, other, padding) === Infinity);
}

function botAimHitbox(unit, target, origin = botCenter(unit)) {
    const brain = unit._botAI;
    const velocity = brain?.targetVelocity;
    if (brain?.target !== target || !velocity || (!velocity.x && !velocity.y) || botTick() - (brain.contact?.tick ?? -Infinity) > 2 ||
        (unit.tankType === 'myasnoy' && unit.myasnoyUltActive)) return target;
    const mirrorShot = unit.tankType === 'mirror' ? createBotMirrorProjectile(unit, 'enemy') : null;
    const speed = mirrorShot ? Math.hypot(mirrorShot.vx, mirrorShot.vy) : BOT_SHOT_SPEED[unit.tankType || 'normal'];
    if (!speed) return target;
    const [, , reach, muzzle] = botWeapon(unit);
    const point = botCenter(target);
    const cover = objects.filter(isBotCover);
    const advanced = battleAllowsAdvancedTactics && gameState === 'playing';
    let time;
    if (advanced && unit.tankType === 'toxic') {
        time = botToxicImpactTick(origin, botAngle(origin, point), cover);
        const projected = { x: point.x + velocity.x * time, y: point.y + velocity.y * time };
        time = botToxicImpactTick(origin, botAngle(origin, projected), cover);
    } else {
        // Advanced aim solves for the muzzle on the final intercept bearing.
        const start = advanced ? origin : botOffset(origin, botAngle(origin, point), muzzle);
        const dx = point.x - start.x, dy = point.y - start.y;
        const a = speed ** 2 - velocity.x ** 2 - velocity.y ** 2;
        const b = dx * velocity.x + dy * velocity.y - (advanced ? muzzle * speed : 0);
        const c = dx * dx + dy * dy - (advanced ? muzzle * muzzle : 0);
        const discriminant = b * b + a * c;
        if (discriminant < 0) return target;
        const denominator = Math.sqrt(discriminant) - b;
        if (denominator <= 0) return target;
        time = c / denominator;
        const lifetime = mirrorShot ? (mirrorShot.explodeTimer || mirrorShot.life) : (reach - muzzle) / speed;
        if (time > Math.min(lifetime, advanced ? 120 : 65) || time < 1) return target;
    }
    const future = { x: target.x + velocity.x * time, y: target.y + velocity.y * time, w: target.w, h: target.h };
    const forecast = botCenter(future);
    if (!botRouteClear(target, point, forecast, cover) || !botHasShot(unit, target, botAngle(origin, forecast), origin, cover, future)) return target;
    return future;
}

function botCanAttack(unit, target) {
    return !!target && !target.kamikazeInvincible && !unit.paralyzed && !unit.sandNoShootTimer && !unit.confused && !unit.disoriented && !unit.invertedControls &&
        (filterTargetsByVision(unit, [target]).length > 0 ||
            (unit.tankType === 'toxic' && canAimPoisonAt(unit, target, botCenter(unit), objects.filter(isBotCover)))) &&
        botHasShot(unit, target, unit.turretAngle, undefined, undefined, botAimHitbox(unit, target));
}

function chooseBotTankDetour(unit, start, step, waypoint, cover) {
    const blockers = [
        typeof tank === 'undefined' ? null : tank,
        ...allies,
        ...enemies,
        ...illusions.filter(other => other?.life > 0)
    ].filter(other => other && other !== unit && other.alive !== false && !isBurovoyHiddenFromAI(other));
    if (botRouteClear(unit, start, step, blockers)) return null;

    const heading = botAngle(start, waypoint);
    const distance = Math.max(unit.w, unit.h) + 14;
    for (const turn of [60, -60, 90, -90, 120, -120]) {
        const point = botOffset(start, heading + turn * Math.PI / 180, distance);
        if (botRouteClear(unit, start, point, cover) && botRouteClear(unit, start, point, blockers)) return point;
    }
    return null;
}

function moveBotTowardWaypoint(unit, brain, start, waypoint, cover, speed, inverted) {
    let detour = brain.tankDetour;
    if (detour && (inverted || botDistance(detour.waypoint, waypoint) > navCell ||
        botDistance(start, detour.point) < 4 || !botRouteClear(unit, start, detour.point, cover))) {
        brain.tankDetour = detour = null;
    }
    const destination = detour?.point || waypoint;
    const angle = botAngle(start, destination);
    const distance = Math.min(speed, botDistance(start, destination));
    unit.baseAngle = angle;
    if (moveSmallSteps(unit, angle + (inverted ? Math.PI : 0), distance) || inverted) return;

    brain.tankDetour = null;
    const current = botCenter(unit);
    const remaining = speed - botDistance(start, current);
    if (remaining <= 0) return;
    const point = chooseBotTankDetour(unit, current, botOffset(start, angle, distance), waypoint, cover);
    if (!point) return;
    const turn = botAngle(current, point);
    if (moveSmallSteps(unit, turn, Math.min(remaining, botDistance(current, point)))) {
        brain.tankDetour = { point, waypoint };
        unit.baseAngle = turn;
    }
}

function botMoveTo(unit, goal, reserve, cover, inverted = false, squad = null) {
    const brain = getBotAI(unit);
    const tick = botTick();
    const start = botCenter(unit);
    const speed = GameTerrain.movementSpeed(unit.speed || 0, unit);
    const distance = botDistance(start, goal);
    if (distance < 5) {
        brain.tankDetour = null;
        return 'arrived';
    }
    const direct = botRouteClear(unit, start, goal, cover);
    if (!brain.routeGoal || (!brain.crossingGap && botDistance(brain.routeGoal, goal) > navCell) || direct) {
        brain.routeGoal = goal;
        brain.route = null;
        brain.pathSearch = null;
        brain.routeIndex = 0;
        brain.finePath = false;
        brain.crossingGap = false;
    }
    if (!direct && !brain.route && tick >= (brain.retryPathAt || 0)) {
        if (globalPathBudget <= reserve) return 'moving';
        globalPathBudget--;
        brain.retryPathAt = tick + 10;
        if (brain.pathSearch && botDistance(start, brain.pathSearch.start) > navCell) brain.pathSearch = null;
        const passage = brain.pathSearch ? null : botGapRoute(unit, start, goal, cover);
        brain.crossingGap = !!passage;
        brain.routeGoal = goal;
        const path = passage || findPath(start.x, start.y, goal.x, goal.y, unit.w, unit.h, cover, brain.finePath, brain);
        if (path === undefined) {
            brain.retryPathAt = tick + (squad ? 7 : 3);
            return 'moving';
        }
        brain.route = path;
        brain.routeIndex = 0;
        if (!brain.route) {
            if (brain.finePath) {
                brain.routeGoal = null;
                return 'blocked';
            }
            brain.finePath = true;
            return 'moving';
        }
    }
    if (!direct && !brain.route) return 'moving';

    let waypoint = goal;
    if (!direct) {
        const path = brain.route;
        // Skip a waypoint only when the whole hull can reach the following point from here.
        const next = path[brain.routeIndex + 1];
        if (next && botDistance(start, path[brain.routeIndex]) < navCell && botRouteClear(unit, start, next, cover)) brain.routeIndex++;
        waypoint = path[brain.routeIndex];
        if (!next && botDistance(start, waypoint) < 0.05) {
            if (!brain.crossingGap) return 'blocked';
            brain.crossingGap = false;
            brain.route = null;
            return 'moving';
        }
        if (!botRouteClear(unit, start, waypoint, cover)) {
            brain.route = null;
            brain.crossingGap = false;
            return 'moving';
        }
    }
    moveBotTowardWaypoint(unit, brain, start, waypoint, cover, speed, inverted);
    if (inverted) return 'moving';
    const progress = botDistance(start, botCenter(unit));
    brain.stalled = progress > 0.12 ? 0 : (brain.stalled || 0) + 1;
    if (brain.stalled < 10) return 'moving';
    brain.stalled = 0;
    brain.route = null;
    brain.crossingGap = false;
    return 'blocked';
}

function botSquad(unit, tracksPlayer) {
    if (getBattleBotDifficulty()?.squad === false) return null;
    if (typeof currentMode === 'undefined' || currentMode !== 'onevsall' || !enemies.includes(unit)) return null;
    let squad = botSquads.get(enemies);
    if (!squad || squad.team !== unit.team) {
        squad = { team: unit.team, flankSlots: new Map(), relieved: new Set() };
        botSquads.set(enemies, squad);
    }
    if (tracksPlayer) squad.contact = { target: tank, point: botCenter(tank), tick: botTick() };
    if (squad.contact && botTick() - squad.contact.tick >= BOT_SEARCH_TICKS) {
        squad.contact = squad.lead = squad.anchor = null;
        squad.relieved.clear();
        squad.flankSlots.clear();
    }
    if (squad.contact) {
        const point = squad.contact.point;
        const members = enemies.filter(bot => bot?.alive && (bot.hp ?? 1) > 0 && !bot.isMyasnoyBody && combatTeamsMatch(bot.team, unit.team));
        const lead = squad.lead;
        for (const bot of squad.relieved) {
            if (!members.includes(bot) || bot.hp >= bot.maxHp * 0.55) squad.relieved.delete(bot);
        }
        const wounded = members.includes(lead) && lead.hp <= lead.maxHp * 0.35;
        const fresh = members.filter(bot => !squad.relieved.has(bot) && !(bot.hp <= bot.maxHp * 0.35));
        if (wounded && fresh.length) squad.relieved.add(lead);
        if (!members.includes(lead) || (wounded && fresh.length)) {
            const candidates = fresh.length ? fresh : members;
            squad.lead = candidates.reduce((best, bot) => !best || botDistance(botCenter(bot), point) < botDistance(botCenter(best), point) ? bot : best, null);
            if (squad.lead) squad.relieved.delete(squad.lead);
        }
        const moved = squad.anchor ? botDistance(squad.anchor, point) : Infinity;
        if (squad.lead && (moved > 350 || (moved > 155 && botTick() - squad.plannedAt >= 120))) {
            squad.direction = botAngle(point, botCenter(squad.lead));
            squad.anchor = point;
            squad.plannedAt = botTick();
        }
        for (const bot of squad.flankSlots.keys()) {
            if (!members.includes(bot) || bot === squad.lead || squad.relieved.has(bot)) squad.flankSlots.delete(bot);
        }
        for (const flank of [1.25, -1.25]) {
            if ([...squad.flankSlots.values()].includes(flank)) continue;
            const entrance = botOffset(squad.anchor, squad.direction + flank * 0.65, 380);
            let nearest = null;
            let bestDistance = Infinity;
            for (const bot of members) {
                if (bot === squad.lead || squad.relieved.has(bot) || Math.abs(squad.flankSlots.get(bot)) === 1.25) continue;
                const distance = botDistance(botCenter(bot), entrance);
                if (distance < bestDistance) {
                    bestDistance = distance;
                    nearest = bot;
                }
            }
            if (nearest) squad.flankSlots.set(nearest, flank);
        }
        for (const bot of members) {
            if (bot === squad.lead || squad.relieved.has(bot) || squad.flankSlots.has(bot)) continue;
            const used = [...squad.flankSlots.values()];
            const angles = [0.65, -0.65, 1.9, -1.9].filter(angle => !used.includes(angle));
            const heading = botAngle(squad.anchor, botCenter(bot));
            angles.sort((a, b) => botAngleError(squad.direction + a, heading) - botAngleError(squad.direction + b, heading));
            squad.flankSlots.set(bot, angles[0] ?? 0.65);
        }
    }
    return squad;
}

function botRoleAngle(unit, squad) {
    if (!squad?.lead?.alive || unit === squad.lead) return null;
    const offset = squad.flankSlots.get(unit);
    return offset === undefined ? null : squad.direction + offset;
}

function botSupport(unit, brain, squad, reserve, cover, inverted) {
    if (!squad?.relieved.has(unit) || !squad.contact || inverted) {
        brain.support = null;
        return false;
    }
    const origin = botCenter(unit), threat = squad.contact.point;
    if (!brain.support || botDistance(brain.support.threat, threat) > 100) {
        const rear = botAngle(threat, origin);
        let fallback;
        let shelter;
        for (const distance of [145, 75]) {
            for (const offset of [0.5, -0.5, 0, 0.85, -0.85]) {
                const point = botOffset(origin, rear + offset, distance);
                if (!botPositionFree(unit, point, cover, squad) || !botRouteClear(unit, origin, point, cover)) continue;
                fallback ??= point;
                if (botBehindCover(unit, point, threat, cover)) { shelter = point; break; }
            }
            if (shelter) break;
        }
        if (!shelter && !fallback) return false;
        brain.support = { threat, point: shelter || fallback };
    }
    brain.position = brain.support.point;
    if (botMoveTo(unit, brain.support.point, reserve, cover) === 'blocked') brain.support = null;
    return true;
}

function chooseSquadPoint(unit, squad, order, cover) {
    const anchor = squad.anchor;
    const start = botCenter(unit);
    const [min, max] = botPreferredRange(unit, squad.contact?.target);
    const angle = squad.direction + order.offset;
    const preferred = order.offset === 0 ? min + (max - min) * 0.45 : min + (max - min) * 0.7;
    const radius = Math.max(unit.w + 16, preferred);
    if (order.approach) {
        const entrance = botOffset(anchor, squad.direction + order.offset * 0.65, radius + 150);
        if (botPositionFree(unit, entrance, cover, squad) && botDistance(start, entrance) > 32) return entrance;
        order.approach = false;
    }
    const side = Math.sign(order.offset) || order.side;
    const offsets = [0, 0.3, -0.3, 0.58, -0.58, 0.85];
    let bestPoint = null;
    let bestScore = Infinity;
    for (const distance of [radius, radius + 55, radius * 0.75]) {
        for (const turn of offsets) {
            const point = botOffset(anchor, angle + turn * side, distance);
            if (botDistance(start, point) < 22 || !botPositionFree(unit, point, cover, squad) ||
                !botLineClear(point, anchor, cover, 3) ||
                order.blocked.some(blocked => botDistance(blocked, point) < 38)) continue;
            const canDriveThere = botRouteClear(unit, start, point, cover);
            const score = botDistance(start, point) * 0.24 + Math.abs(turn) * 65 + Math.abs(distance - radius) * 0.65 +
                (canDriveThere ? 0 : 65);
            if (score < bestScore) {
                bestPoint = point;
                bestScore = score;
            }
        }
    }
    return bestPoint;
}

function moveBotWithSquad(unit, brain, squad, visible, reserve, cover, inverted) {
    if (!squad?.contact || !squad.anchor || inverted) {
        brain.squadOrder = null;
        return false;
    }
    const offset = squad.flankSlots.get(unit) ?? 0;
    const start = botCenter(unit);
    const tick = botTick();
    let order = brain.squadOrder;
    if (!order || order.anchor !== squad.anchor || order.offset !== offset || order.weapon !== unit.tankType) {
        const approach = Math.abs(offset) === 1.25 && botDistance(start, squad.anchor) > 250 &&
            botAngleError(botAngle(squad.anchor, start), squad.direction + offset) > 0.6;
        brain.squadOrder = order = { anchor: squad.anchor, offset, weapon: unit.tankType, approach,
            side: enemies.indexOf(unit) % 2 ? -1 : 1, point: null, blocked: [] };
    }
    const [min, max] = botPreferredRange(unit, squad.contact.target);
    const range = visible ? botDistance(start, botCenter(visible)) : Infinity;
    if (unit === squad.lead && visible && botWeapon(unit)[1] <= 205 && range > min + 25 &&
        brain.enemyReload?.target === visible && brain.enemyReload.until > tick) return false;
    const viableShot = visible && range >= min - 15 && range <= max + 20 &&
        botHasShot(unit, visible, botAngle(start, botCenter(visible)), start, cover);
    const canHoldShot = viableShot && (order.settled || unit === squad.lead);
    if (!order.point && !order.approach && canHoldShot) {
        brain.position = start;
        return true;
    }
    order.point ||= chooseSquadPoint(unit, squad, order, cover);
    const travelGoal = order.point || squad.anchor;
    if (!order.departed && botDistance(start, travelGoal) > 720) {
        order.departed = true;
        const departure = chooseSquadTravelLeg(unit, travelGoal, order.side, cover, squad, false);
        if (departure && botDistance(start, departure) >= navCell * 2 &&
            botRouteClear(unit, start, departure, cover)) order.departure = departure;
    }
    if (order.departure) {
        brain.position = order.departure;
        if (botMoveTo(unit, order.departure, reserve, cover, false, squad) === 'moving') return true;
        order.departure = null;
    }
    // Use pursuit or ordinary combat if the assigned angle offers no firing position.
    if (!order.point) return false;
    brain.position = order.point;
    const result = botPositionFree(unit, order.point, cover, squad) ? botMoveTo(unit, order.point, reserve, cover, false, squad) : 'blocked';
    if (result !== 'moving') {
        if (result === 'blocked') {
            order.blocked.push(order.point);
            if (order.blocked.length > 3) order.blocked.shift();
        }
        if (!order.approach) {
            order.settled = result === 'arrived';
        }
        order.approach = false;
        order.point = null;
        brain.position = start;
    }
    return true;
}

function botPositionFree(unit, point, cover, squad) {
    const zone = typeof duelState !== 'undefined' && typeof currentMode !== 'undefined' && currentMode === 'duel' && duelState;
    if (zone && (point.x < zone.minX || point.y < zone.minY || point.x > zone.maxX || point.y > zone.maxY)) return false;
    return botRouteClear(unit, point, point, cover) && (!squad || enemies.every(other =>
        other === unit || !other?.alive || !other._botAI?.position || botDistance(other._botAI.position, point) >= Math.max(55, unit.w)));
}

function moveBotMedic(unit, target, reserve, cover, squad) {
    if (unit.tankType !== 'medical' || unit.medicalZoneCooldown > 0) return false;
    const start = botCenter(unit);
    const threat = target && botCenter(target);
    if (threat && botDistance(start, threat) < 140) return false;
    let patient = null;
    let bestScore = Infinity;
    for (const other of [tank, ...allies, ...enemies]) {
        if (!other?.alive || other === unit || other.hp <= 0 || !combatTeamsMatch(other.team, unit.team)) continue;
        const missing = other.maxHp - other.hp;
        if (!(missing >= 65)) continue;
        const point = botCenter(other);
        const distance = botDistance(start, point);
        if (distance < 135 || distance > 360) continue;
        const score = distance - Math.min(160, missing) * 0.5;
        if (score < bestScore) {
            bestScore = score;
            patient = point;
        }
    }
    if (!patient) return false;
    const angle = botAngle(patient, start);
    const seekCover = getBattleBotDifficulty()?.cover !== false && threat;
    let destination = null;
    let bestPosition = Infinity;
    for (const turn of [0, 0.65, -0.65, 1.25, -1.25]) {
        const point = botOffset(patient, angle + turn, 96);
        if (!botPositionFree(unit, point, cover, squad) || (threat && botDistance(point, threat) < 125)) continue;
        const score = botDistance(start, point) + (botRouteClear(unit, start, point, cover) ? 0 : 100) +
            (seekCover && !botBehindCover(unit, point, threat, cover) ? 125 : 0);
        if (score < bestPosition) {
            bestPosition = score;
            destination = point;
        }
    }
    if (!destination || botMoveTo(unit, destination, reserve, cover, false, squad) !== 'moving') return false;
    getBotAI(unit).position = destination;
    return true;
}

function botPatrolPoint(unit, brain, squad) {
    const index = brain.patrolIndex = (brain.patrolIndex || 0) + 1;
    brain.patrolSeed ??= squad ? Math.max(0, enemies.indexOf(unit)) : Math.floor(unit.x / 50) + Math.floor(unit.y / 50);
    const slot = brain.patrolSeed + index - 1;
    const zone = typeof duelState !== 'undefined' && typeof currentMode !== 'undefined' && currentMode === 'duel' && duelState;
    const left = zone ? zone.minX : 0, top = zone ? zone.minY : 0;
    const right = zone ? zone.maxX : worldWidth, bottom = zone ? zone.maxY : worldHeight;
    const x = left + ((slot * 5) % 9 + 0.5) * (right - left) / 9;
    const y = top + ((slot * 3 + Math.floor(slot / 9)) % 7 + 0.5) * (bottom - top) / 7;
    return { x: Math.max(unit.w / 2, Math.min(worldWidth - unit.w / 2, x)), y: Math.max(unit.h / 2, Math.min(worldHeight - unit.h / 2, y)) };
}

function botSquadPatrolLeg(unit, brain, squad, cover) {
    const start = botCenter(unit);
    if (!brain.patrolDestination || botDistance(start, brain.patrolDestination) < 28 || brain.patrolFailures >= 3) {
        brain.patrolDestination = botPatrolPoint(unit, brain, squad);
        brain.patrolFailures = 0;
    }
    if (brain.patrolFailures === 2 && botPositionFree(unit, brain.patrolDestination, cover, squad)) return brain.patrolDestination;
    const side = (brain.patrolSeed % 2 === 0 ? 1 : -1) * (brain.patrolFailures % 2 === 0 ? 1 : -1);
    return chooseSquadTravelLeg(unit, brain.patrolDestination, side, cover, squad, !brain.patrolFailures);
}

function chooseSquadTravelLeg(unit, destination, side, cover, squad, preferRoute) {
    const start = botCenter(unit);
    const remaining = botDistance(start, destination);
    const heading = botAngle(start, destination);
    const distance = Math.min(240, remaining);
    let openPoint, routedPoint;
    let openProgress = -Infinity, routedProgress = 0;
    for (const scale of [1, 0.58, 0.28]) {
        for (const turn of [0, 0.42, -0.42, 0.84, -0.84, 1.4, -1.4, 1.7, -1.7, Math.PI]) {
            const point = botOffset(start, heading + turn * side, distance * scale);
            if (!botPositionFree(unit, point, cover, squad)) continue;
            const progress = remaining - botDistance(point, destination);
            if (botRouteClear(unit, start, point, cover)) {
                if (turn === 0 && scale === 1) return point;
                if (progress > openProgress) {
                    openProgress = progress;
                    openPoint = point;
                }
            } else if (progress > routedProgress) {
                routedProgress = progress;
                routedPoint = point;
            }
        }
    }
    if (preferRoute && routedProgress > Math.max(openProgress + 45, 55)) return routedPoint;
    return openPoint || routedPoint || null;
}

function moveBotAroundCorner(unit, target, reserve, cover, squad) {
    const brain = getBotAI(unit);
    const start = botCenter(unit), point = botCenter(target);
    const distance = botDistance(start, point);
    const [, max, , , padding] = botWeapon(unit);
    const continuing = brain.cornerTarget === target;
    if (cover.length && (continuing || distance <= max)) {
        const angle = botAngle(start, point);
        const ahead = botOffset(start, angle, Math.min(distance, Math.max(unit.w, unit.h)));
        // Keep the route until the hull clears the corner, even if a shot opens sooner.
        const needsRoute = continuing ? !botRouteClear(unit, start, point, cover) :
            !botRouteClear(unit, start, ahead, cover) && !botLineClear(start, point, cover, padding) &&
            !botHasShot(unit, target, angle, start, cover);
        if (needsRoute && botPositionFree(unit, point, cover, null) &&
            botMoveTo(unit, point, reserve, cover, false, squad) === 'moving') {
            brain.position = point;
            brain.cornerTarget = target;
            return true;
        }
    }
    brain.cornerTarget = null;
    return false;
}

function moveBotToInterceptPlayer(unit, brain, squad, reserve, cover) {
    if (!battleAllowsAdvancedTactics || gameState !== 'playing') return false;
    const tick = botTick();
    if (battleInterceptor?.unit !== unit && battleInterceptor?.unit.alive && battleInterceptor.until >= tick) return false;
    const sighting = brain.contact;
    const velocity = brain.targetVelocity;
    const age = tick - (sighting?.tick ?? -Infinity);
    const eligible = sighting?.target === tank && age <= 18 &&
        Math.hypot(velocity?.x ?? 0, velocity?.y ?? 0) >= 0.65 &&
        isCombatTargetHostile(unit, tank) && canCombatUnitLocate(unit, tank, true) &&
        (unit !== squad?.lead || !squad.flankSlots.size) && !squad?.relieved.has(unit);
    const plan = brain.interceptPlan;
    const start = botCenter(unit);
    if (plan && eligible && tick < plan.until) {
        const remaining = plan.until - sighting.tick;
        const expected = { x: sighting.point.x + velocity.x * remaining, y: sighting.point.y + velocity.y * remaining };
        const movingTowardPoint = (plan.point.x - sighting.point.x) * velocity.x + (plan.point.y - sighting.point.y) * velocity.y > 0;
        if (movingTowardPoint && botDistance(expected, plan.point) <= 24 && botPositionFree(unit, plan.point, cover, squad) &&
            botRouteClear(tank, sighting.point, plan.point, cover) &&
            botRouteClear(unit, start, plan.point, cover) && botMoveTo(unit, plan.point, reserve, cover, false, squad) === 'moving') {
            brain.position = plan.point;
            battleInterceptor = { unit, until: tick + 3 };
            return true;
        }
    }
    if (plan) {
        brain.interceptPlan = null;
        brain.retryInterceptAt = tick + 20;
        if (battleInterceptor?.unit === unit) battleInterceptor = null;
    }
    if (!eligible || age !== 0 || brain.target !== tank || tick < (brain.retryInterceptAt || 0)) return false;
    brain.retryInterceptAt = tick + 8;
    const speed = GameTerrain.movementSpeed(unit.speed, unit);
    if (!(speed > 0)) return false;
    const distanceToPlayer = botDistance(start, sighting.point);
    for (const horizon of [24, 36, 48, 60]) {
        const point = { x: sighting.point.x + velocity.x * horizon, y: sighting.point.y + velocity.y * horizon };
        const travel = botDistance(start, point);
        if (travel < unit.w || travel > distanceToPlayer || travel / speed + 5 > horizon - age ||
            !botPositionFree(unit, point, cover, squad) || !botRouteClear(unit, start, point, cover) ||
            !botRouteClear(tank, sighting.point, point, cover)) continue;
        if (botMoveTo(unit, point, reserve, cover, false, squad) !== 'moving') continue;
        brain.interceptPlan = { point, until: sighting.tick + horizon };
        brain.position = point;
        battleInterceptor = { unit, until: tick + 3 };
        return true;
    }
    return false;
}

function observeBotPlayerPeek(unit, brain, playerVisible) {
    if (!battleAllowsAdvancedTactics) return;
    const tick = botTick();
    const peek = brain.playerPeek ??= {};
    if (peek.pattern && (tick - peek.pattern.tick > 360 || !objects.includes(peek.pattern.wall))) peek.pattern = null;
    if (playerVisible) {
        const hiding = peek.hiding;
        if (hiding && tick - hiding.since >= 8 && tick - hiding.since <= 120 && objects.includes(hiding.wall)) {
            const point = botCenter(tank);
            const wallPoint = botCenter(hiding.wall);
            const tangent = botAngle(botCenter(unit), wallPoint) + Math.PI / 2;
            const side = Math.sign((point.x - wallPoint.x) * Math.cos(tangent) + (point.y - wallPoint.y) * Math.sin(tangent));
            const pattern = peek.pattern;
            const repeated = pattern?.wall === hiding.wall && pattern.side === side && botDistance(pattern.point, point) < 100;
            peek.pattern = { wall: hiding.wall, side, point, aim: botOffset(point, tangent, side * 12),
                count: repeated ? pattern.count + 1 : 1, tick };
        }
        peek.seenAt = tick;
        peek.hiding = null;
        return;
    }
    if (peek.hiding || tick - peek.seenAt > 2 || peek.seenAt === undefined) return;
    const origin = botCenter(unit);
    const point = botCenter(tank);
    let closest = Infinity;
    for (const wall of objects) {
        if (wall.type !== 'wall' && wall.type !== 'woodenWall') continue;
        const hit = botSegmentHit(origin, point, wall);
        if (hit >= closest) continue;
        closest = hit;
        peek.hiding = { wall, since: tick };
    }
}

function holdBotAtLearnedPeek(unit, brain, squad, start, cover) {
    const peek = brain.playerPeek;
    const pattern = peek?.pattern;
    if (!battleAllowsAdvancedTactics || !pattern || pattern.count < 2 || peek.hiding?.wall !== pattern.wall ||
        botTick() - peek.hiding.since >= 28 || (squad && unit !== squad.lead) || unit.fireCooldown > 12 ||
        unit.confused || unit.disoriented || unit.sandNoShootTimer || unit.tankType === 'mine' || unit.tankType === 'burovoy') return false;
    const angle = botAngle(start, pattern.aim);
    const expected = { x: pattern.aim.x - tank.w / 2, y: pattern.aim.y - tank.h / 2, w: tank.w, h: tank.h };
    if (!botHasShot(unit, expected, angle, start, cover)) return false;
    smoothTurretRotation(unit, angle);
    brain.position = start;
    return true;
}

function chooseBotRetreatPoint(unit, start, threat, cover, squad, allowDetour = false) {
    const distance = botDistance(start, threat);
    const heading = botAngle(threat, start);
    let best = null;
    let bestScore = -Infinity;
    for (const step of [65, 105, 155]) {
        for (const turn of [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.75, -1.75]) {
            const point = botOffset(start, heading + turn, step);
            const gain = botDistance(point, threat) - distance;
            if (gain < 24 || !botPositionFree(unit, point, cover, squad) ||
                (!allowDetour && !botRouteClear(unit, start, point, cover))) continue;
            const score = botBehindCover(unit, point, threat, cover) ? 400 - step : gain - step * 0.55;
            if (score > bestScore) {
                best = point;
                bestScore = score;
            }
        }
    }
    return best;
}

function assignBotRetreatCover(unit, start, target, threat, cover) {
    const lane = botOffset(threat, botAngle(threat, start), Math.min(70, botDistance(start, threat) / 2));
    const hitbox = { x: lane.x - target.w / 2, y: lane.y - target.h / 2, w: target.w, h: target.h };
    let assignment = null;
    let nearest = 320;
    for (const ally of [...allies, ...enemies]) {
        if (ally === unit || !ally?.alive || ally.isDummy || ally.paralyzed || ally.burovoyBurrowActive ||
            !(ally.hp > ally.maxHp * 0.55) || !combatTeamsMatch(unit.team, ally.team) ||
            [...botRetreats.values()].some(retreat => retreat.guard === ally)) continue;
        const origin = botCenter(ally);
        const distance = botDistance(start, origin);
        if (distance >= nearest) continue;
        const heading = botAngle(origin, lane);
        const points = [origin, ...[0, 0.65, -0.65, 1.25, -1.25].map(turn => botOffset(origin, heading + turn, 65))];
        const point = points.find(point => botPositionFree(ally, point, cover, null) &&
            botRouteClear(ally, origin, point, cover) && botHasShot(ally, target, botAngle(point, lane), point, cover, hitbox));
        if (point) {
            nearest = distance;
            assignment = { guard: ally, guardPoint: point };
        }
    }
    return assignment;
}

function moveBotWithCoveredRetreat(unit, brain, target, threat, reserve, cover, squad) {
    const tick = botTick();
    const start = botCenter(unit);
    let retreat = botRetreats.get(unit);
    if (retreat && (retreat.until <= tick || unit.hp > unit.maxHp * 0.55 || !isCombatTargetHostile(unit, retreat.target) ||
        retreat.target.hp <= 0 || retreat.team !== unit.team)) {
        botRetreats.delete(unit);
        retreat = null;
    }
    if (retreat && botDistance(start, retreat.point) < 5) {
        botRetreats.delete(unit);
        brain.retreatRetryAt = tick + 45;
        brain.goal = brain.pursuitGoal = brain.squadOrder = null;
        return false;
    }
    if (!retreat && unit.hp > 0 && unit.hp <= unit.maxHp * 0.35 && target && threat &&
        tick >= (brain.retreatRetryAt || 0) && botDistance(start, threat) <= 290) {
        const direct = chooseBotRetreatPoint(unit, start, threat, cover, squad);
        const point = direct || chooseBotRetreatPoint(unit, start, threat, cover, squad, true);
        if (point) {
            retreat = { team: unit.team, target, threat, point, routing: !direct, until: tick + 140,
                ...assignBotRetreatCover(unit, start, target, threat, cover) };
            botRetreats.set(unit, retreat);
            brain.wallFeint = null;
        }
    }
    if (retreat) {
        if (target === retreat.target && threat) retreat.threat = threat;
        if ((!retreat.routing && !botRouteClear(unit, start, retreat.point, cover)) ||
            botMoveTo(unit, retreat.point, reserve, cover, false, squad) === 'blocked') {
            const origin = botCenter(unit);
            const direct = chooseBotRetreatPoint(unit, origin, retreat.threat, cover, squad);
            retreat.point = direct || chooseBotRetreatPoint(unit, origin, retreat.threat, cover, squad, true);
            retreat.routing = !direct;
            if (!retreat.point || botMoveTo(unit, retreat.point, reserve, cover, false, squad) !== 'moving') {
                botRetreats.delete(unit);
                return false;
            }
        }
        brain.position = retreat.point;
        return true;
    }
    for (const [wounded, order] of botRetreats) {
        if (order.until <= tick || wounded.alive === false || wounded.hp <= 0 ||
            wounded.team !== order.team || order.target.hp <= 0) {
            botRetreats.delete(wounded);
            continue;
        }
        if (order.guard !== unit || !combatTeamsMatch(unit.team, order.team) || unit.hp <= unit.maxHp * 0.55) continue;
        if (!botRouteClear(unit, start, order.guardPoint, cover) ||
            botMoveTo(unit, order.guardPoint, reserve, cover, false, squad) === 'blocked') {
            order.guard = null;
            continue;
        }
        brain.position = order.guardPoint;
        brain.coveringRetreat = order.target;
        return true;
    }
    return false;
}

function chooseBotFeintEdge(unit, start, target, threat, cover, squad, side = 0) {
    const heading = botAngle(start, threat);
    const reach = GameTerrain.movementSpeed(unit.speed, unit) * 40;
    const hitbox = { x: threat.x - target.w / 2, y: threat.y - target.h / 2, w: target.w, h: target.h };
    for (const step of [35, 60, 90, 115]) {
        if (step > reach) break;
        for (const turn of side ? [side * Math.PI / 2, side * 1.95] : [Math.PI / 2, -Math.PI / 2, 1.95, -1.95]) {
            const point = botOffset(start, heading + turn, step);
            if (botPositionFree(unit, point, cover, squad) && botRouteClear(unit, start, point, cover) &&
                botLineClear(threat, point, cover, 4) &&
                botHasShot(unit, target, botAngle(point, threat), point, cover, hitbox)) return { point, side: Math.sign(turn) };
        }
    }
    return null;
}

function moveBotWithFeint(unit, brain, target, threat, reserve, cover, squad) {
    const tick = botTick();
    const start = botCenter(unit);
    let plan = brain.wallFeint;
    if (!plan) {
        const lastShot = brain.enemyReload;
        if (target !== tank || !canCombatUnitLocate(unit, tank, true) || tick < (brain.feintRetryAt || 0) ||
            unit.hp <= unit.maxHp * 0.35 || botDistance(start, threat) < 95 || botDistance(start, threat) > 380 ||
            lastShot?.target !== target || tick - lastShot.seenAt > 360 ||
            isBotReloadWindowOpen(brain, target) || !botBehindCover(unit, start, threat, cover) ||
            botHasShot(unit, target, botAngle(start, threat), start, cover)) return false;
        brain.feintRetryAt = tick + 240;
        const edge = chooseBotFeintEdge(unit, start, target, threat, cover, squad);
        if (!edge || !chooseBotFeintEdge(unit, start, target, threat, cover, squad, -edge.side)) return false;
        brain.wallFeint = plan = { target, threat, hide: start, ...edge, phase: 'show', began: tick, until: tick + 100 };
    }
    if (target !== plan.target || !threat || botDistance(threat, plan.threat) > 85 || tick >= plan.until ||
        !botBehindCover(unit, plan.hide, threat, cover)) {
        brain.wallFeint = null;
        return false;
    }
    if (plan.phase === 'show' && (brain.enemyReload?.target === target && brain.enemyReload.seenAt > plan.began ||
        plan.exposedAt !== undefined && tick - plan.exposedAt >= 20)) plan.phase = 'duck';
    if (plan.phase === 'duck' && botDistance(start, plan.hide) < 5) {
        const other = chooseBotFeintEdge(unit, start, target, threat, cover, squad, -plan.side);
        brain.goal = brain.squadOrder = null;
        brain.strafeSide = -plan.side;
        if (!other) {
            brain.wallFeint = null;
            return false;
        }
        plan.phase = 'flank';
        plan.point = other.point;
        const reload = brain.enemyReload;
        plan.until = reload?.target === target && reload.seenAt > plan.began ? reload.until : tick + 55;
    }
    const point = plan.phase === 'duck' ? plan.hide : plan.point;
    const movement = botRouteClear(unit, start, point, cover) ? botMoveTo(unit, point, reserve, cover, false, squad) : 'blocked';
    if (movement === 'moving' || movement === 'arrived' && plan.phase === 'show') {
        if (movement === 'arrived') plan.exposedAt ??= tick;
        brain.position = point;
        return true;
    }
    brain.wallFeint = null;
    return false;
}

function moveBotWithCoverTactics(unit, brain, target, threat, reserve, cover, squad, inverted) {
    if (!battleAllowsCoverTactics || gameState !== 'playing' || inverted) return false;
    brain.coveringRetreat = null;
    return moveBotWithCoveredRetreat(unit, brain, target, threat, reserve, cover, squad) ||
        (!!target && !!threat && moveBotWithFeint(unit, brain, target, threat, reserve, cover, squad));
}

function pursueBotPlayer(unit, brain, squad, reserve, inverted) {
    const cover = objects.filter(isBotCover);
    const start = botCenter(unit);
    const point = botCenter(tank);
    const distance = botDistance(start, point);
    if (!brain.crossingGap && moveBotWithCoverTactics(unit, brain, tank, point, reserve, cover, squad, inverted)) {
        aimBotAtTarget(unit, tank, false);
        return;
    }
    if (!inverted && !brain.crossingGap && moveBotDuringEnemyReload(unit, brain, tank, reserve, cover, squad)) {
        aimBotAtTarget(unit, tank, false);
        return;
    }
    if (!inverted && !brain.crossingGap && holdBotAtLearnedPeek(unit, brain, squad, start, cover)) return;
    aimBotAtTarget(unit, tank, inverted);
    if (brain.crossingGap && brain.route && botMoveTo(unit, brain.routeGoal, reserve, cover, inverted, squad) === 'moving') return;
    if (!inverted && brain.cornerTarget === tank && moveBotAroundCorner(unit, tank, reserve, cover, squad)) return;
    if (!inverted && brain.advanceTarget === tank && followBotAdvanceCover(unit, brain, point, reserve, cover, squad)) return;
    if (!inverted && moveBotMedic(unit, null, reserve, cover, squad)) return;
    if (botSupport(unit, brain, squad, reserve, cover, inverted) || (!inverted && botReloadCover(unit, brain, null, reserve, cover, squad))) return;
    if (!inverted && moveBotThroughSpores(unit, brain, tank, reserve, cover, squad)) return;
    if (!inverted && moveBotToInterceptPlayer(unit, brain, squad, reserve, cover)) return;
    if (moveBotWithSquad(unit, brain, squad, null, reserve, cover, inverted)) return;

    const spacing = Math.hypot(unit.w + tank.w, unit.h + tank.h) / 2 + 4;
    if (distance <= spacing && botRouteClear(unit, start, point, cover)) {
        brain.position = start;
        return;
    }
    const anchorChanged = !brain.pursuitAnchor || botDistance(brain.pursuitAnchor, point) > 90;
    if (anchorChanged) {
        brain.pursuitAnchor = point;
        brain.pursuitAttempt = 0;
        // Let a pending search finish if the player only shifts within the same area.
        if (!brain.pathSearch || !brain.pursuitGoal || botDistance(brain.pursuitGoal, point) > 200) brain.pursuitGoal = null;
    }
    if (!brain.pursuitGoal) {
        const angle = botAngle(point, start);
        const offsets = [0, 0.75, -0.75, 1.5, -1.5, Math.PI];
        for (let i = 0; i < offsets.length; i++) {
            const offset = offsets[(brain.pursuitAttempt + i) % offsets.length];
            const candidate = offset === 0 && botPositionFree(unit, point, cover, squad) ? point : botOffset(point, angle + offset, spacing);
            if (botPositionFree(unit, candidate, cover, squad)) {
                brain.pursuitGoal = candidate;
                break;
            }
        }
    }
    if (!brain.pursuitGoal) return;
    brain.position = brain.pursuitGoal;
    if (botMoveTo(unit, brain.pursuitGoal, reserve, cover, inverted, squad) !== 'moving') {
        brain.pursuitAttempt++;
        brain.pursuitGoal = null;
        brain.position = null;
    }
}

function updateBotSearch(unit, brain, squad, reserve, inverted) {
    const tick = botTick();
    const shared = squad?.contact;
    if (shared && shared.tick > (brain.contact?.tick ?? brain.searchedAt ?? -1)) brain.contact = shared;
    let contact = brain.contact;
    if (contact && (tick - contact.tick >= BOT_SEARCH_TICKS || contact.target.hp <= 0 || !isCombatTargetHostile(unit, contact.target))) {
        brain.searchedAt = contact.tick;
        brain.contact = contact = null;
    }
    const cover = objects.filter(isBotCover);
    if (brain.crossingGap && brain.route && botMoveTo(unit, brain.routeGoal, reserve, cover, inverted, squad) === 'moving') return;
    if (moveBotWithCoverTactics(unit, brain, contact?.target, contact?.point, reserve, cover, squad, inverted)) return;
    if (!inverted && contact && moveBotDuringEnemyReload(unit, brain, contact.target, reserve, cover, squad)) return;
    if (!inverted && contact && moveBotThroughSpores(unit, brain, contact.target, reserve, cover, squad)) return;
    if (!inverted && contact && brain.advanceTarget === contact.target &&
        followBotAdvanceCover(unit, brain, contact.point, reserve, cover, squad)) return;
    if (!inverted && moveBotMedic(unit, null, reserve, cover, squad)) return;
    if (botSupport(unit, brain, squad, reserve, cover, inverted) || (!inverted && botReloadCover(unit, brain, null, reserve, cover, squad))) return;
    if (moveBotWithSquad(unit, brain, squad, null, reserve, cover, inverted)) return;
    if (brain.searchContact?.target !== contact?.target ||
        (contact && botDistance(brain.searchContact.point, contact.point) > 65)) {
        brain.searchContact = contact;
        brain.searchStep = 0;
        brain.goal = null;
    }
    if (brain.goalKind === 'combat') {
        brain.goal = null;
        brain.searchStep = 0;
    }
    brain.goalKind = 'search';
    if (!brain.goal) {
        if (contact) {
            const role = botRoleAngle(unit, squad);
            const step = brain.searchStep++;
            if (step >= 4) {
                brain.searchedAt = contact.tick;
                brain.contact = null;
                return;
            }
            const heading = contact.heading ?? botAngle(botCenter(unit), contact.point);
            const angle = role ?? heading;
            const offsets = role === null ? [0, 0, 0.85, -0.85] : [0, 0.65, -0.65, 1.2];
            brain.goal = step === 0 && role === null ? contact.point :
                botOffset(contact.point, angle + offsets[step], role === null ? 100 : 145);
        } else {
            brain.goal = squad ? botSquadPatrolLeg(unit, brain, squad, cover) : botPatrolPoint(unit, brain, squad);
            if (squad) brain.patrolLegStart = botCenter(unit);
        }
    }
    brain.position = brain.goal;
    const movement = brain.goal && botPositionFree(unit, brain.goal, cover, squad) ?
        botMoveTo(unit, brain.goal, reserve, cover, inverted, squad) : 'blocked';
    if (movement !== 'moving') {
        if (squad && !contact && brain.patrolDestination && brain.patrolLegStart) {
            const progress = botDistance(brain.patrolLegStart, brain.patrolDestination) - botDistance(botCenter(unit), brain.patrolDestination);
            brain.patrolFailures = movement === 'arrived' && progress > 18 ? 0 : (brain.patrolFailures || 0) + 1;
        }
        brain.position = brain.goal = null;
    }
    aimBotAtTarget(unit, null, inverted);
}

function chooseBotFiringPoint(unit, target, role, squad, cover, attempt, intent) {
    const start = botCenter(unit), point = botCenter(target);
    const [min, max] = botPreferredRange(unit, squad?.contact?.target || target);
    const angle = role ?? botAngle(point, start);
    const offsets = [0, 0.55, -0.55, 1.05, -1.05, 1.6, -1.6, Math.PI];
    const spacing = Math.hypot(unit.w + target.w, unit.h + target.h) / 2 + 3;
    const distance = Math.max(intent === 'press' ? min + 8 : (min + max) / 2, spacing);
    const options = [];
    for (const offset of offsets) {
        if (intent === 'strafe' && role !== null && Math.abs(offset) > 0.56) continue;
        const position = botOffset(point, angle + offset, distance);
        if (botDistance(start, position) > 12 && botPositionFree(unit, position, cover, squad) &&
            botHasShot(unit, target, botAngle(position, point), position, cover)) options.push(position);
    }
    if (options.length) return options[attempt % options.length];
    if (intent === 'strafe') return null;
    const heading = intent === 'retreat' ? botAngle(point, start) : botAngle(start, point);
    for (const offset of offsets) {
        if (Math.abs(offset) > 1.6 && intent !== 'flank') continue;
        const shortStep = botOffset(start, heading + offset, 62);
        if (botPositionFree(unit, shortStep, cover, squad) && botRouteClear(unit, start, shortStep, cover)) return shortStep;
    }
    return null;
}

function chooseBotStrafePoint(unit, target, squad, cover, side, role) {
    const start = botCenter(unit), center = botCenter(target);
    const [min, max] = botPreferredRange(unit, squad?.contact?.target || target);
    const spacing = Math.hypot(unit.w + target.w, unit.h + target.h) / 2 + 3;
    const distance = Math.max(spacing, min + 3, Math.min(botDistance(start, center), max - 2));
    const angle = botAngle(center, start);
    for (const offset of [0.35 * side, 0.25 * side, -0.35 * side, -0.25 * side]) {
        if (role !== null && botAngleError(angle + offset, role) > 0.56) continue;
        const point = botOffset(center, angle + offset, distance);
        if (botPositionFree(unit, point, cover, squad) && botRouteClear(unit, start, point, cover) &&
            botHasShot(unit, target, botAngle(point, center), point, cover)) return point;
    }
    return null;
}

function chooseBotAdvanceCover(unit, start, target, squad, cover) {
    const angle = botAngle(start, target);
    const distance = botDistance(start, target);
    const [min] = botWeapon(unit);
    for (const step of [110, 65]) {
        for (const turn of [0.55, -0.55, 0.95, -0.95]) {
            const point = botOffset(start, angle + turn, step);
            const remaining = botDistance(point, target);
            if (remaining >= distance - 25 || remaining < min ||
                !botPositionFree(unit, point, cover, squad) || !botRouteClear(unit, start, point, cover) ||
                !botBehindCover(unit, point, target, cover)) continue;
            return point;
        }
    }
    return null;
}

function followBotAdvanceCover(unit, brain, threat, reserve, cover, squad) {
    const point = brain.advanceCover;
    if (point && botDistance(brain.advanceAnchor, threat) <= 50 && botBehindCover(unit, point, threat, cover) &&
        botMoveTo(unit, point, reserve, cover, false, squad) === 'moving') {
        brain.position = point;
        return true;
    }
    brain.advanceCover = null;
    return false;
}

function moveBotInCombat(unit, target, squad, reserve, inverted) {
    const brain = getBotAI(unit);
    brain.coveringRetreat = null;
    const cover = objects.filter(isBotCover);
    const start = botCenter(unit), point = botCenter(target);
    const distance = botDistance(start, point);
    const [min, max] = botPreferredRange(unit, squad?.contact?.target || target);
    const shortRange = botWeapon(unit)[1] <= 205;
    if (unit.tankType === 'mine' && brain.mineRetreatUntil > botTick()) {
        if (botMoveTo(unit, brain.mineRetreatPoint, reserve, cover, inverted, squad) === 'moving') return;
        brain.mineRetreatUntil = 0;
    }
    if (brain.crossingGap && brain.route && botMoveTo(unit, brain.routeGoal, reserve, cover, inverted, squad) === 'moving') return;
    if (moveBotWithCoverTactics(unit, brain, target, point, reserve, cover, squad, inverted)) return;
    if (botSupport(unit, brain, squad, reserve, cover, inverted)) return;
    if (!inverted && moveBotAroundCorner(unit, target, reserve, cover, squad)) return;
    if (!inverted && moveBotDuringEnemyReload(unit, brain, target, reserve, cover, squad)) return;
    if (!inverted && botReloadCover(unit, brain, target, reserve, cover, squad)) return;
    if (!inverted && moveBotMedic(unit, target, reserve, cover, squad)) return;
    if (!inverted && moveBotThroughSpores(unit, brain, target, reserve, cover, squad)) return;
    if (battleAllowsAdvancedTactics && !inverted && target === tank && enemies.includes(unit) &&
        moveBotToInterceptPlayer(unit, brain, squad, reserve, cover)) return;
    const role = botRoleAngle(unit, squad);
    const onSide = role === null || Math.cos(botAngle(point, start) - role) > 0.84;
    const canStrafe = !inverted && onSide && botPositionFree(unit, start, cover, squad) &&
        botHasShot(unit, target, botAngle(start, point), start, cover);
    const press = !inverted && onSide && shortRange && distance > min + 25 &&
        brain.enemyReload?.target === target && brain.enemyReload.until > botTick();
    let intent = distance < min - 2 ? 'retreat' : distance > max + 2 ? 'approach' : canStrafe ? 'strafe' : 'flank';
    if (press) intent = 'press';
    const advance = !inverted && onSide && shortRange && intent === 'approach' && cover.length &&
        getBattleBotDifficulty()?.cover !== false;
    if (advance) {
        if (brain.advanceTarget !== target || !brain.advanceAnchor || botDistance(brain.advanceAnchor, point) > 50) {
            brain.advanceTarget = target;
            brain.advanceAnchor = point;
            brain.advanceCover = null;
        }
        brain.advanceCover ||= chooseBotAdvanceCover(unit, start, point, squad, cover);
        if (followBotAdvanceCover(unit, brain, point, reserve, cover, squad)) return;
    }
    brain.advanceCover = null;
    if (moveBotWithSquad(unit, brain, squad, target, reserve, cover, inverted)) return;
    const previous = brain.goalKind === 'combat' && brain.combatTarget === target && brain.weaponType === unit.tankType && brain.role === role;
    if (!previous || brain.intent !== intent || !brain.goalAnchor || botDistance(brain.goalAnchor, point) > 75) {
        brain.goal = null;
        brain.positionAttempt = 0;
    }
    brain.goalKind = 'combat';
    brain.combatTarget = target;
    brain.weaponType = unit.tankType;
    brain.role = role;
    brain.intent = intent;
    if (!brain.goal) {
        brain.strafeSide ??= unit.x < target.x ? 1 : -1;
        brain.goal = intent === 'strafe' ? chooseBotStrafePoint(unit, target, squad, cover, brain.strafeSide, role) :
            chooseBotFiringPoint(unit, target, role, squad, cover, brain.positionAttempt || 0, intent);
        if (!brain.goal && intent === 'strafe' && max > 110) {
            brain.goal = chooseBotFiringPoint(unit, target, role, squad, cover, brain.positionAttempt || 0, intent);
        }
        brain.goalAnchor = point;
    }
    brain.position = brain.goal || (canStrafe ? start : null);
    if (!brain.goal) return;
    const movement = botPositionFree(unit, brain.goal, cover, squad) ? botMoveTo(unit, brain.goal, reserve, cover, inverted, squad) : 'blocked';
    if (movement !== 'moving') {
        if (intent === 'strafe' && movement === 'blocked') brain.strafeSide *= -1;
        brain.position = brain.goal = null;
        brain.positionAttempt = (brain.positionAttempt || 0) + 1;
    }
}

function moveBotThroughSpores(unit, brain, target, reserve, cover, squad) {
    if (!battleAllowsAdvancedTactics || gameState !== 'playing' || !GameTerrain.forEachSporeCover) return false;
    const tick = botTick();
    const start = botCenter(unit);
    let plan = brain.sporeFlank;
    if (plan && (target !== plan.target || tick >= plan.until)) brain.sporeFlank = plan = null;
    if (!plan && tick >= (brain.sporeFlankRetryAt || 0) && brain.contact?.target === target && brain.contact.tick === tick) {
        const threat = brain.contact.point;
        const distance = botDistance(start, threat);
        const speed = GameTerrain.movementSpeed(unit.speed, unit);
        if (!(speed > 0) || distance < 95 ||
            (unit.fireCooldown <= 0 && botHasShot(unit, target, botAngle(start, threat), start, cover))) return false;
        brain.sporeFlankRetryAt = tick + 30;
        let best = Infinity;
        GameTerrain.forEachSporeCover(cloud => {
            const approach = botDistance(start, cloud);
            if (approach < 12 || approach > 180 || approach / speed + 42 > cloud.remaining ||
                !botRouteClear(unit, start, cloud, cover) ||
                !botPositionFree(unit, cloud, cover, squad)) return;
            const heading = botAngle(cloud, threat);
            for (const turn of [0.9, -0.9]) {
                const exit = botOffset(cloud, heading + turn, Math.max(55, cloud.radius + 8));
                const remaining = botDistance(exit, threat);
                const score = approach + remaining;
                if (remaining > distance + 30 || remaining < 60 || score >= best ||
                    !botPositionFree(unit, exit, cover, squad) || !botRouteClear(unit, cloud, exit, cover)) continue;
                plan = { target, entry: { x: cloud.x, y: cloud.y }, exit, until: tick + 160 };
                best = score;
            }
        });
        if (plan) {
            brain.sporeFlank = plan;
            brain.sporeFlankRetryAt = tick + 160;
        }
    }
    if (!plan) return false;
    if (plan.entry && botDistance(start, plan.entry) < 6) plan.entry = null;
    const point = plan.entry || plan.exit;
    if (botRouteClear(unit, start, point, cover) && botMoveTo(unit, point, reserve, cover, false, squad) === 'moving') {
        brain.position = point;
        return true;
    }
    brain.sporeFlank = null;
    return false;
}

function isBotReloadWindowOpen(brain, target) {
    return battleAllowsAdvancedTactics && gameState === 'playing' &&
        brain.enemyReload?.target === target && brain.enemyReload.until > botTick();
}

function moveBotDuringEnemyReload(unit, brain, target, reserve, cover, squad) {
    if (!isBotReloadWindowOpen(brain, target)) {
        if (brain.reloadAttack) {
            brain.reloadAttack = null;
            brain.goal = brain.squadOrder = null;
        }
        return false;
    }
    const [min, max] = botWeapon(unit);
    const shortRange = max <= 205;
    if (!shortRange && unit.fireCooldown > 0) return false;
    const start = botCenter(unit);
    const visible = brain.target === target && brain.contact?.target === target && brain.contact.tick === botTick();
    const center = visible ? botCenter(target) : brain.contact?.point;
    if (brain.contact?.target !== target || !center) return false;
    const hitbox = { x: center.x - target.w / 2, y: center.y - target.h / 2, w: target.w, h: target.h };
    const until = brain.enemyReload.until;
    if (!shortRange && visible && botHasShot(unit, target, botAngle(start, center), start, cover)) {
        brain.reloadAttack = { until, center, point: start };
        brain.position = start;
        return true;
    }
    if (brain.reloadAttack?.until !== until || botDistance(brain.reloadAttack.center, center) > 45) {
        const speed = GameTerrain.movementSpeed(unit.speed, unit);
        const budget = speed * Math.max(0, until - botTick() - 4);
        const radius = shortRange ? Math.max(min + 8, Math.hypot(unit.w + target.w, unit.h + target.h) / 2 + 4) :
            Math.max(min, Math.min(botDistance(start, center), max));
        const angle = botAngle(center, start);
        let destination = null;
        let best = budget;
        for (const turn of [0, 0.42, -0.42, 0.8, -0.8]) {
            const point = botOffset(center, angle + turn, radius);
            const travel = botDistance(start, point);
            if (travel < 8 || travel >= best || !botPositionFree(unit, point, cover, squad) ||
                !botRouteClear(unit, start, point, cover) || !botHasShot(unit, target, botAngle(point, center), point, cover, hitbox)) continue;
            destination = point;
            best = travel;
        }
        if (!destination && shortRange) {
            const shelter = chooseBotAdvanceCover(unit, start, center, squad, cover);
            if (shelter && botDistance(start, shelter) < budget) destination = shelter;
        }
        brain.reloadAttack = { until, center, point: destination };
    }
    const point = brain.reloadAttack.point;
    if (!point || !botRouteClear(unit, start, point, cover) ||
        botMoveTo(unit, point, reserve, cover, false, squad) !== 'moving') return false;
    brain.position = point;
    return true;
}

function observeBotTargetShot(unit, brain, target, point, tick) {
    const type = getEntityTankType(target);
    if (['fire', 'myasnoy', 'mechDiy', 'machinegun', 'waterjet', 'illuminat', 'burovoy', 'mine'].includes(type)) return;
    const reload = getTankShotCooldown(type);
    if (reload < 30) return;
    brain.observedShots ??= new WeakSet();
    const cover = objects.filter(isBotCover);
    const origin = botCenter(unit);
    for (const shot of bullets) {
        const shooter = shot.sourceUnit || (shot.owner === 'player' ? tank : null);
        if (shooter !== target || brain.observedShots.has(shot) || (shot.life ?? 1) <= 0 ||
            (shot.x - point.x) * shot.vx + (shot.y - point.y) * shot.vy <= 0 ||
            botDistance(point, shot) > 38 + Math.hypot(shot.vx, shot.vy) * 2 || !botLineClear(origin, shot, cover)) continue;
        brain.observedShots.add(shot);
        const reactionTicks = battleAllowsAdvancedTactics && gameState === 'playing'
            ? Math.min(96, Math.floor(reload / Math.max(1, getEntityFireCooldownStep(target))) - 8)
            : Math.min(48, Math.floor(reload / 2));
        brain.enemyReload = { target, seenAt: tick, until: tick + reactionTicks };
    }
}

function botReloadCover(unit, brain, target, reserve, cover, squad) {
    if (getBattleBotDifficulty()?.cover === false) return false;
    const cooling = unit.tankType === 'machinegun' && unit.overheated;
    const recovery = cooling ? unit.heat / MACHINEGUN_COOL_RATE : unit.fireCooldown;
    if (!(recovery > 0)) {
        brain.reloadCover = null;
        brain.coverTried = false;
        return false;
    }
    if (!brain.reloadCover && !brain.coverTried && target && recovery >= 23 && botWeapon(unit)[0] >= 140 && cover.length) {
        brain.coverTried = true;
        const start = botCenter(unit), threat = botCenter(target);
        const rear = botAngle(threat, start);
        for (const turn of [0.7, -0.7, 1.2, -1.2, 0]) {
            const distance = Math.min(100, GameTerrain.movementSpeed(unit.speed, unit) * recovery * 0.65);
            const point = botOffset(start, rear + turn, distance);
            if (distance < 24 || !botPositionFree(unit, point, cover, squad) || !botRouteClear(unit, start, point, cover) ||
                !botBehindCover(unit, point, threat, cover)) continue;
            brain.reloadCover = { point, threat };
            break;
        }
    }
    const safe = brain.reloadCover;
    if (!safe) return false;
    const threat = target ? botCenter(target) : safe.threat;
    if (!botBehindCover(unit, safe.point, threat, cover) ||
        botMoveTo(unit, safe.point, reserve, cover, false, squad) === 'blocked') {
        brain.reloadCover = null;
        return false;
    }
    brain.position = safe.point;
    return true;
}

function rememberBotTarget(unit, targets, visible = targets) {
    const brain = getBotAI(unit);
    const start = botCenter(unit);
    let chosen = null;
    let best = Infinity;
    for (const target of targets) {
        const score = botDistance(start, botCenter(target)) - (brain.contact?.target === target ? 30 : 0);
        if (score < best) {
            best = score;
            chosen = target;
        }
    }
    brain.target = chosen;
    const observed = chosen && (!visible || targets === visible || visible.includes(chosen));
    if (chosen && !observed && brain.contact?.target !== chosen) brain.targetVelocity = { x: 0, y: 0 };
    if (observed) {
        const point = botCenter(chosen);
        const tick = botTick();
        const previous = brain.contact;
        const elapsed = tick - (previous?.tick ?? tick);
        if (previous?.target === chosen && elapsed > 0 && elapsed < 10 && botDistance(point, previous.point) <= elapsed * 12) {
            brain.targetVelocity = { x: (point.x - previous.point.x) / elapsed, y: (point.y - previous.point.y) / elapsed };
        } else {
            brain.targetVelocity = { x: 0, y: 0 };
        }
        const velocity = brain.targetVelocity;
        const heading = Math.hypot(velocity.x, velocity.y) > 0.4 ? Math.atan2(velocity.y, velocity.x) :
            (previous?.target === chosen ? previous.heading : undefined);
        brain.contact = { target: chosen, point, tick, heading };
        if ((battleAllowsAdvancedTactics || botWeapon(unit)[1] <= 205) && bullets.length) observeBotTargetShot(unit, brain, chosen, point, tick);
    } else if (battleAllowsAdvancedTactics && brain.contact && botTick() - brain.contact.tick <= 20 && bullets.length) {
        observeBotTargetShot(unit, brain, brain.contact.target, brain.contact.point, botTick());
    }
}

function aimBotAtTarget(unit, target, inverted) {
    if (unit.confused > 0) {
        unit.confused--;
        unit.turretAngle += (Math.random() - 0.5) * 1.2;
    } else {
        const aim = target && !inverted ? botAimHitbox(unit, target) : target;
        const angle = aim ? botAngle(botCenter(unit), botCenter(aim)) : (unit.baseAngle || 0);
        smoothTurretRotation(unit, angle + (inverted ? Math.PI : 0), 0.12);
    }
    if (unit.disoriented > 0) unit.disoriented--;
}

function botProjectileThreat(unit, ticks) {
    const cover = objects.filter(isBotCover);
    return bullets.some(bullet => {
        if (!bullet || !bullet.life || combatTeamsMatch(bullet.team, unit.team)) return false;
        const end = { x: bullet.x + bullet.vx * Math.min(ticks, bullet.life), y: bullet.y + bullet.vy * Math.min(ticks, bullet.life) };
        const hit = botSegmentHit(bullet, end, unit, (bullet.w || 0) / 2, (bullet.h || 0) / 2);
        if (hit === Infinity) return false;
        const impact = { x: bullet.x + (end.x - bullet.x) * hit, y: bullet.y + (end.y - bullet.y) * hit };
        return botLineClear(bullet, impact, cover);
    });
}

const BOT_ABILITY_COOLDOWNS = {
    mirror: 'mirrorShieldCooldown', egyptian: 'egyptianSwarmCooldown', burovoy: 'burovoyUltCooldown',
    kvant: 'kvantUltCooldown', medical: 'medicalZoneCooldown', buratino: 'barrageCooldown',
    musical: 'soundRicochetCooldown', robot: 'robotDroneCooldown', time: 'teleportCooldown',
    imitator: 'imitatorCooldown', mechRocket: 'mechRocketUltCooldown',
    electric: 'ultimateCooldown', ice: 'ultimateCooldown', myasnoy: 'myasnoyUltCooldown'
};

function botAbilityDecision(unit) {
    const difficulty = getBattleBotDifficulty();
    if (!difficulty) return 'ready';
    const brain = getBotAI(unit);
    const tick = botTick();
    if (!brain.abilityPlan || tick >= brain.abilityPlan.until || brain.abilityPlan.weapon !== unit.tankType) {
        const roll = Math.random();
        let decision = 'ready';
        if (roll >= difficulty.abilityChance) decision = 'wait';
        else if (roll < difficulty.abilityChance * difficulty.abilityError) decision = 'early';
        brain.abilityPlan = { decision, until: tick + 60, weapon: unit.tankType };
    }
    return brain.abilityPlan.decision;
}

function tickBotAbility(unit) {
    const type = unit.tankType;
    const cooldown = BOT_ABILITY_COOLDOWNS[type];
    if (type === 'kvant' && unit.kvantUltCooldown === undefined) unit.kvantUltCooldown = 240;
    if (unit[cooldown] > 0) unit[cooldown]--;
    if (type === 'mirror') {
        if (unit.mirrorShieldActive && --unit.mirrorShieldTimer <= 0) unit.mirrorShieldActive = false;
        if (!unit.mirrorShieldActive && !unit.mirrorShieldCooldown && !unit.sandNoShootTimer &&
            botProjectileThreat(unit, 18) && botAbilityDecision(unit) !== 'wait') {
            unit.mirrorShieldActive = true;
            unit.mirrorShieldTimer = 120;
            unit.mirrorShieldCooldown = 840;
        }
    }
    if (type === 'egyptian' && unit.egyptianSwarmActive && --unit.egyptianSwarmTimer <= 0) unit.egyptianSwarmActive = false;
    if (unit.imitatorActive && --unit.imitatorTimer <= 0) {
        if (unit._botEyeForm) finishBotMyasnoyEye(unit);
        unit.imitatorActive = false;
        const missingHp = Math.max(0, unit.maxHp - unit.hp);
        unit.maxHp = unit.originalMaxHp;
        unit.hp = Math.max(0, unit.maxHp - missingHp);
        unit.tankType = 'imitator';
        unit.speed = unit._botImitatorSpeed;
        unit.imitatorCooldown = 900;
        unit.mechBurstShots = 0;
        unit.beamActive = unit.waterjetActive = unit.mirrorShieldActive = false;
    }
    if (type === 'time') {
        const brain = getBotAI(unit);
        if (!brain.history) brain.history = [];
        if (botTick() % 30 === 0) {
            brain.history.push({ x: unit.x, y: unit.y, turretAngle: unit.turretAngle, baseAngle: unit.baseAngle });
            if (brain.history.length > 11) brain.history.shift();
        }
    }
    if (type === 'myasnoy' && unit.myasnoyUltActive) tickBotMyasnoyEye(unit);
}

function tickBotNova(unit) {
    if (!unit.isUltimateActive) return false;
    unit.ultimateTimer--;
    if (unit.ultimateTimer <= 0) {
        const point = botCenter(unit);
        if (unit.iceUltimate) createIceNova(point.x, point.y, 220, unit.team);
        else createElectricNova(point.x, point.y, 200, 200, unit.team, unit);
        for (let i = 0; i < 40; i++) spawnParticle(point.x + (Math.random() - 0.5) * 240,
            point.y + (Math.random() - 0.5) * 240, unit.iceUltimate ? '#d6f4ff' : '#00f2ff', 0.9);
        unit.isUltimateActive = unit.iceUltimate = false;
    }
    return true;
}

function tryBotRewind(unit) {
    if (unit.tankType !== 'time' || unit.teleportCooldown > 0 || unit.sandNoShootTimer || unit.confused) return false;
    const brain = getBotAI(unit);
    if (!(brain.history?.length >= 6) || !botProjectileThreat(unit, 12)) return false;
    const old = brain.history[0];
    if (Math.hypot(old.x - unit.x, old.y - unit.y) <= 90 || !isEntityPlacementFree(unit, old.x, old.y) ||
        botAbilityDecision(unit) === 'wait') return false;
    botAreaEffect(unit, 'implosion', 45, '#00ffff');
    Object.assign(unit, old);
    botAreaEffect(unit, 'explosion', 60, '#ff00ff');
    brain.history = [];
    brain.route = null;
    unit.teleportCooldown = 600;
    return true;
}

function botAreaEffect(unit, type, radius, color) {
    const point = botCenter(unit);
    objects.push({ ...point, type, radius, life: 18, maxLife: 18, speed: 12, color });
    for (let i = 0; i < 16; i++) spawnParticle(point.x + (Math.random() - 0.5) * radius, point.y + (Math.random() - 0.5) * radius, color, 0.8);
}

function botAngleError(angle, desired) {
    return Math.abs(Math.atan2(Math.sin(angle - desired), Math.cos(angle - desired)));
}

function separateBotMyasnoy(unit, owner) {
    const angle = unit.turretAngle + Math.PI;
    const spot = findFreeSpot(unit.x + Math.cos(angle) * unit.w * 1.4, unit.y + Math.sin(angle) * unit.h * 1.4,
        unit.w, unit.h, 85, 8, null, 0);
    if (!spot) return false;
    const maxHp = roundMyasnoyFormHp(unit.maxHp * (300 / 320), 10);
    const body = { ...spot, w: unit.w, h: unit.h, speed: 3.2, turretAngle: unit.turretAngle, baseAngle: unit.baseAngle,
        tankType: 'myasnoy', color: unit.color, alive: true, team: unit.team, maxHp,
        hp: Math.min(maxHp, roundMyasnoyFormHp(unit.hp * (300 / 320), 1)), isMyasnoyBody: true, fireCooldown: 0 };
    unit._botEyeForm = { maxHp: unit.maxHp, speed: unit.speed };
    unit.myasnoyBodyBot = body;
    unit.myasnoyUltActive = true;
    unit.myasnoyEyeUltCooldown = 0;
    unit.myasnoyBurstFrames = 0;
    unit.myasnoyReloading = false;
    unit.maxHp = unit.hp = roundMyasnoyFormHp(unit.maxHp * (180 / 320), 10);
    unit.speed = 3.6;
    (owner === 'enemy' ? enemies : allies).push(body);
    botAreaEffect(unit, 'shockwave', 8, '#8a0000');
    return true;
}

function finishBotMyasnoyEye(unit) {
    unit.hp = Math.max(1, Math.round(unit._botEyeForm.maxHp * unit.hp / unit.maxHp));
    unit.maxHp = unit._botEyeForm.maxHp;
    unit.speed = unit._botEyeForm.speed;
    unit._botEyeForm = null;
    unit.myasnoyUltActive = false;
    unit.myasnoyBodyBot = null;
    unit.myasnoyAttackTimer = unit.myasnoyHypnoBeamTimer = 0;
    unit.myasnoyUltCooldown = 720;
}

function tickBotMyasnoyEye(unit) {
    const body = unit.myasnoyBodyBot;
    if (!body || body.alive === false || body.hp <= 0 || (!allies.includes(body) && !enemies.includes(body))) {
        finishBotMyasnoyEye(unit);
        return;
    }
    if (unit.myasnoyEyeUltCooldown > 0) unit.myasnoyEyeUltCooldown--;
    if (unit.myasnoyHypnoBeamTimer > 0) unit.myasnoyHypnoBeamTimer--;
    if (unit.myasnoyAttackTimer > 0) {
        if (!unit.paralyzed) updateMyasnoyEyeAttackSweep(unit);
        unit.myasnoyAttackTimer--;
    }
}

function tryBotEyeHypnosis(unit, visible) {
    if (unit.myasnoyEyeUltCooldown > 0) return false;
    const point = botCenter(unit);
    const caught = visible.filter(target => (target === tank || allies.includes(target) || enemies.includes(target)) &&
        botDistance(point, botCenter(target)) <= unit.w * 1.65 &&
        botAngleError(unit.turretAngle, botAngle(point, botCenter(target))) < Math.PI * 0.48);
    if (!caught.length) return false;
    for (const target of caught) {
        target.myasnoyHypnoTimer = 300;
        target.myasnoyHypnoSource = unit;
        if (target._botAI) target._botAI.route = null;
    }
    unit.myasnoyEyeUltCooldown = 480;
    unit.myasnoyHypnoBeamTimer = 24;
    botAreaEffect(unit, 'shockwave', 6, '#b86cff');
    return true;
}

function moveHypnotizedBot(unit) {
    if (!(unit.myasnoyHypnoTimer > 0)) return false;
    unit.myasnoyHypnoTimer--;
    const source = unit.myasnoyHypnoSource || tank;
    if (filterTargetsByVision(unit, [source]).length) {
        const start = botCenter(unit), point = botCenter(source);
        const angle = botAngle(start, point);
        unit.baseAngle = angle;
        smoothTurretRotation(unit, angle, 0.08);
        if (botDistance(start, point) > unit.w) moveSmallSteps(unit, angle, GameTerrain.movementSpeed(unit.speed / 1.5, unit));
    }
    return true;
}

function startBotEyeAttack(unit, canAttack) {
    if (!canAttack || unit.fireCooldown > 0 || unit.myasnoyAttackTimer > 0) return;
    unit.fireCooldown = 30;
    unit.myasnoyAttackTimer = MYASNOY_EYE_ATTACK_DURATION;
    unit.myasnoyAttackAngle = unit.turretAngle;
    unit.myasnoyAttackHitTargets = new Set();
}

function updateBotMechBurst(unit, target, owner, inverted) {
    if (inverted || !botCanAttack(unit, target)) {
        unit.mechBurstShots = 0;
        return;
    }
    if (!unit.mechBurstShots && !unit.mechBurstCooldown && unit.mechEnergy >= 20) {
        unit.mechEnergy -= 20;
        unit.mechBurstShots = 3;
        unit.mechBurstDelay = 0;
        unit.mechBurstCannon = 0;
        unit.mechBurstCooldown = 60;
    }
    if (!unit.mechBurstShots) return;
    if (unit.mechBurstDelay > 0) {
        unit.mechBurstDelay--;
        return;
    }
    const angle = unit.turretAngle;
    const muzzle = botOffset(botCenter(unit), angle, 22);
    const point = botOffset(muzzle, angle + Math.PI / 2, unit.mechBurstCannon === 0 ? 5 : -5);
    bullets.push({ ...point, w: 10, h: 10, vx: Math.cos(angle) * 10, vy: Math.sin(angle) * 10,
        life: 80, owner, team: unit.team, sourceUnit: unit, type: 'mechDiy', damage: 40 });
    unit.mechBurstShots--;
    unit.mechBurstCannon = 1 - unit.mechBurstCannon;
    unit.mechBurstDelay = 25;
}

function placeBotMine(unit, target) {
    const point = botCenter(unit);
    const brain = getBotAI(unit);
    if (target) {
        const from = botCenter(target), velocity = brain.targetVelocity;
        const speedSquared = velocity.x ** 2 + velocity.y ** 2;
        if (speedSquared < 0.09) return;
        const arrival = ((point.x - from.x) * velocity.x + (point.y - from.y) * velocity.y) / speedSquared;
        if (arrival < 0 || arrival > 28 || Math.hypot(point.x - from.x - velocity.x * arrival,
            point.y - from.y - velocity.y * arrival) >= 18 + target.w / 2) return;
    }
    if (!canPlaceMineAt(point.x, point.y, 18)) return;
    mines.push({ ...point, radius: 18, team: unit.team, sourceUnit: unit, damage: 150 });
    unit.fireCooldown = getTankShotCooldown('mine');
    if (target) {
        brain.mineRetreatPoint = botOffset(point, botAngle(botCenter(target), point), 85);
        brain.mineRetreatUntil = botTick() + 42;
    }
}

function moveBotBurrow(unit) {
    if (!unit.burovoyBurrowActive || unit.tankType !== 'burovoy') return false;
    const brain = getBotAI(unit);
    const start = botCenter(unit);
    const speed = GameTerrain.movementSpeed(unit.speed, unit);
    let exit = brain.burrowExit;
    if (!exit) {
        if (isEntityPlacementFree(unit, unit.x, unit.y)) unit.burovoyBurrowTimer = 1;
        return true;
    }
    if (botDistance(start, exit) <= speed &&
        !isEntityPlacementFree(unit, exit.x - unit.w / 2, exit.y - unit.h / 2)) {
        const angle = botAngle(start, exit);
        const alternate = [Math.PI / 2, -Math.PI / 2, 0, Math.PI].map(turn => botOffset(exit, angle + turn, unit.w + 4))
            .find(point => botDistance(start, point) < speed * (unit.burovoyBurrowTimer - 1) &&
                isEntityPlacementFree(unit, point.x - unit.w / 2, point.y - unit.h / 2));
        exit = brain.burrowExit = alternate || exit;
    }
    brain.position = exit;
    const angle = botAngle(start, exit);
    const distance = botDistance(start, exit);
    if (distance > 0.1) {
        unit.baseAngle = angle;
        moveSmallSteps(unit, angle, Math.min(distance, speed));
    }
    if (distance <= speed && isEntityPlacementFree(unit, unit.x, unit.y)) unit.burovoyBurrowTimer = 1;
    return true;
}

function botHasShortDetour(unit, start, point, cover) {
    const angle = botAngle(start, point) + Math.PI / 2;
    const offset = Math.max(unit.w, unit.h) * 2;
    for (const side of [-offset, offset]) {
        const entry = botOffset(start, angle, side);
        const exit = botOffset(point, angle, side);
        if (botRouteClear(unit, start, entry, cover) && botRouteClear(unit, entry, exit, cover) &&
            botRouteClear(unit, exit, point, cover)) return true;
    }
    return false;
}

function startBotBurrowTo(unit, brain, exit) {
    brain.burrowExit = exit;
    castBurovoyUltimate(unit);
    unit.burovoyUltCooldown = 720;
    return moveBotBurrow(unit);
}

function tryBotBurrowRetreat(unit, brain, start, threat, visible, group) {
    if (!battleAllowsAdvancedTactics || gameState !== 'playing' || !(unit.hp <= unit.maxHp * 0.35)) return false;
    const distance = botDistance(start, threat);
    const travel = GameTerrain.movementSpeed(unit.speed / 1.25, unit) * 145;
    if (distance > 240 || !(travel > 45)) return false;
    const cover = objects.filter(isBotCover);
    if (distance > 100 && botBehindCover(unit, start, threat, cover)) return false;
    const fights = group.flatMap(other => {
        const target = other?._botAI?.target;
        if (!other?.alive || other === unit || !target?.alive || target === unit ||
            !isCombatTargetHostile(other, target) || botDistance(botCenter(other), botCenter(target)) > 230) return [];
        return [botCenter(other), botCenter(target)];
    });
    const dangers = visible.filter(other => isCombatTargetHostile(unit, other)).map(botCenter);
    const heading = botAngle(threat, start);
    let best = -Infinity;
    let exit = null;
    for (const length of [90, 140, 195]) {
        if (length > travel) continue;
        for (const turn of [0, 0.6, -0.6, 1.15, -1.15, 1.65, -1.65]) {
            const point = botOffset(start, heading + turn, length);
            const clearance = botDistance(point, threat);
            if (clearance < distance + 28 || fights.some(fighter => botDistance(fighter, point) < 100) ||
                dangers.some(other => botDistance(other, point) < 90) || !botPositionFree(unit, point, cover, null) ||
                !isEntityPlacementFree(unit, point.x - unit.w / 2, point.y - unit.h / 2)) continue;
            const sheltered = botBehindCover(unit, point, threat, cover);
            const score = clearance - length * 0.6 + (sheltered ? 220 : 0);
            if (score > best) {
                best = score;
                exit = point;
            }
        }
    }
    return exit ? startBotBurrowTo(unit, brain, exit) : false;
}

function tryBotBurrow(unit, brain, start, point) {
    const speed = GameTerrain.movementSpeed(unit.speed / 1.25, unit);
    const travel = speed * 145;
    const cover = objects.filter(isBotCover);
    if (botDistance(start, point) > travel + 65 || botRouteClear(unit, start, point, cover) ||
        botHasShortDetour(unit, start, point, cover)) return false;
    const angle = botAngle(point, start);
    for (const turn of [0, 0.45, -0.45, 0.9, -0.9, 1.5, -1.5, Math.PI]) {
        const exit = botOffset(point, angle + turn, 56);
        if (botDistance(start, exit) > travel || !botPositionFree(unit, exit, cover, null) ||
            !isEntityPlacementFree(unit, exit.x - unit.w / 2, exit.y - unit.h / 2) ||
            !botLineClear(exit, point, cover) || botRouteClear(unit, start, exit, cover)) continue;
        return startBotBurrowTo(unit, brain, exit);
    }
    return false;
}

function tryBotPlasmaBlast(unit, target, start, point, owner, visible) {
    if ((unit.plasmaBlastUsed || 0) >= 2 || unit.fireCooldown > 0 || botDistance(start, point) >= 450 ||
        target.kamikazeInvincible) return false;
    const directShot = visible && botHasShot(unit, target);
    if (!directShot) {
        const angle = botAngle(start, point);
        const muzzle = botOffset(start, angle, 25);
        const cover = objects.filter(isBotCover);
        const remaining = cover.filter(object => object.type === 'barrel' ||
            botSegmentHit(muzzle, point, object, 4.5) === Infinity);
        const hitbox = { x: point.x - target.w / 2, y: point.y - target.h / 2, w: target.w, h: target.h };
        if (remaining.length === cover.length || botRouteClear(unit, start, point, cover) ||
            !botRouteClear(unit, start, point, remaining) ||
            botHasShortDetour(unit, start, point, cover) ||
            !botHasShot(unit, target, angle, start, remaining, hitbox)) return false;
        smoothTurretRotation(unit, angle);
        if (botAngleError(unit.turretAngle, angle) > 0.0001) return true;
    }
    const angle = unit.turretAngle;
    const muzzle = botOffset(start, angle, 25);
    bullets.push({ ...muzzle, w: 10, h: 10, vx: Math.cos(angle) * 10, vy: Math.sin(angle) * 10, life: 300,
        owner, team: unit.team, sourceUnit: unit, type: 'plasmaBlast', damage: 600, piercing: true, destroysWalls: true });
    unit.plasmaBlastUsed = (unit.plasmaBlastUsed || 0) + 1;
    unit.fireCooldown = 60;
    return !directShot;
}

function tryBotAbility(unit, visible, owner, trackedPlayer = null) {
    const type = unit.tankType;
    if (unit.sandNoShootTimer || unit.paralyzed || unit.confused || unit.disoriented || unit.invertedControls ||
        (unit[BOT_ABILITY_COOLDOWNS[type]] || 0) > 0) return false;
    const brain = getBotAI(unit);
    const target = brain.target;
    const usesAbility = BOT_ABILITY_COOLDOWNS[type] || ['kamikaze', 'plasma', 'toxic', 'illuminat'].includes(type);
    const decision = usesAbility ? botAbilityDecision(unit) : 'ready';
    if (decision === 'wait') return false;
    const point = botCenter(unit);
    const group = [tank, ...allies, ...enemies];
    if (type === 'medical') {
        const wounded = group.some(other => other?.alive && combatTeamsMatch(unit.team, other.team) &&
            other.maxHp - other.hp >= 65 && botDistance(point, botCenter(other)) < 135);
        if (wounded) {
            medicalZones.push({ ...point, radius: 150, life: 300, maxLife: 300, healRate: 1.5, team: unit.team, sourceUnit: unit });
            unit.medicalZoneCooldown = 720;
            unit.fireCooldown = Math.max(60, unit.fireCooldown || 0);
        }
        return false;
    }
    if (type === 'burovoy' || type === 'plasma') {
        const current = target || trackedPlayer;
        const recent = brain.contact && botTick() - brain.contact.tick < 90 ? brain.contact : null;
        const quarry = current || recent?.target;
        if (!isCombatTargetHostile(unit, quarry) || !canCombatUnitLocate(unit, quarry, true)) return false;
        const destination = current ? botCenter(current) : recent.point;
        if (type === 'burovoy') return !unit.burovoyBurrowActive &&
            (tryBotBurrowRetreat(unit, brain, point, destination, visible, group) || tryBotBurrow(unit, brain, point, destination));
        return tryBotPlasmaBlast(unit, quarry, point, destination, owner, !!target);
    }
    if (!target) return false;
    const targetPoint = botCenter(target);
    const distance = botDistance(point, targetPoint);
    const angle = unit.turretAngle;
    const aimError = botAngleError(angle, botAngle(point, targetPoint));
    const velocity = brain.targetVelocity;
    const predicted = ticks => ({ x: targetPoint.x + velocity.x * ticks, y: targetPoint.y + velocity.y * ticks });
    switch (type) {
        case 'kamikaze': return tryBotKamikazeDash(unit, target);
        case 'toxic':
            if (!unit.megaGasUsed && distance < 310 && aimError < 0.22 &&
                botLineClear(point, targetPoint, objects.filter(isBotCover), 5)) activateToxicWave(unit, owner);
            break;
        case 'illuminat':
        case 'kvant': {
            const illuminat = type === 'illuminat';
            const radius = illuminat ? 350 : 250;
            if (illuminat && ((unit.inversionUsed || 0) >= 2 || unit.fireCooldown > 0)) break;
            if (!visible.some(other => group.includes(other) && botDistance(point, botCenter(other)) <= radius &&
                (illuminat ? !other.invertedControls : !other._kvantOverload))) break;
            for (const other of group) {
                if (!isCombatTargetHostile(unit, other) || botDistance(point, botCenter(other)) > radius) continue;
                if (illuminat) {
                    other.invertedControls = other.confused = 120;
                    if (other === tank) other._immersionIlluminatFrame = botTick();
                } else {
                    other._kvantOverload = true;
                    other._kvantOverloadTimer = 300;
                    other._kvantBaseSpeed ||= other.speed;
                }
            }
            if (illuminat) {
                unit.inversionUsed = (unit.inversionUsed || 0) + 1;
                GameTerrain.activateIlluminatSuper(unit);
            } else unit.kvantUltCooldown = 480;
            botAreaEffect(unit, illuminat ? 'explosion' : 'shockwave', illuminat ? radius : 12, illuminat ? '#8e44ad' : '#00e5ff');
            unit.fireCooldown = Math.max(unit.fireCooldown || 0, illuminat ? 60 : 30);
            break;
        }
        case 'electric':
        case 'ice': {
            const ice = type === 'ice';
            const charge = ice ? 30 : 60;
            const radius = ice ? 220 : 200;
            if (distance > radius - 20 || (decision !== 'early' && botDistance(point, predicted(charge)) > radius - 12) ||
                target.frozenEffect > charge) break;
            unit.isUltimateActive = true;
            unit.ultimateTimer = charge;
            unit.ultimateCooldown = ice ? 600 : 480;
            unit.iceUltimate = ice;
            unit.fireCooldown = Math.max(unit.fireCooldown || 0, ice ? 45 : 60);
            for (let i = 0; i < 24; i++) spawnParticle(point.x + (Math.random() - 0.5) * unit.w, point.y + (Math.random() - 0.5) * unit.h, ice ? '#a8e6ff' : '#00d4ff', 1);
            return true;
        }
        case 'egyptian':
            if (!unit.egyptianSwarmActive && distance < 365) {
                unit.egyptianSwarmActive = true;
                unit.egyptianSwarmTimer = 300;
                unit.egyptianSwarmCooldown = 900;
                createPharaohSwarm(unit, 300);
                unit.fireCooldown = Math.max(unit.fireCooldown || 0, 60);
            }
            break;
        case 'roman':
            if (distance < 350) castRomanBanner(unit, owner);
            break;
        case 'buratino':
            if (distance > 150 && distance < 420 &&
                botDistance(botOffset(point, angle, 300), decision === 'early' ? targetPoint : predicted(70)) < 125) {
                createBuratinoBarrage(unit, true);
                unit.barrageCooldown = 900;
                unit.fireCooldown = Math.max(unit.fireCooldown || 0, getTankShotCooldown('buratino'));
            }
            break;
        case 'musical':
            if (distance < 130 || visible.filter(other => botDistance(point, botCenter(other)) < 220).length >= 2) {
                for (let i = 0; i < 8; i++) {
                    const waveAngle = i * Math.PI / 4;
                    musicalSoundWaves.push({ ...point, vx: Math.cos(waveAngle) * 5, vy: Math.sin(waveAngle) * 5,
                        radius: 6, life: 300, maxLife: 300, team: unit.team, sourceUnit: unit, damage: 75, bounces: 0, maxBounces: 8 });
                }
                unit.soundRicochetCooldown = 1200;
                unit.fireCooldown = Math.max(unit.fireCooldown || 0, 60);
            }
            break;
        case 'robot':
            if (distance < 350) {
                const drones = owner === 'enemy' ? enemyDrones : playerDrones;
                const previousCount = drones.length;
                for (let i = 0; i < 3; i++) {
                    const spot = botOffset(point, angle + i * Math.PI * 2 / 3, 52);
                    const drone = { x: spot.x - 12, y: spot.y - 12, w: 24, h: 24, speed: 2.5, hp: 150, maxHp: 150,
                        life: 600, maxLife: 600, fireCooldown: 0, turretAngle: angle, alive: true,
                        team: unit.team, sourceUnit: unit, owner: unit, commander: unit, isEnemyDrone: owner === 'enemy' };
                    if (isEntityPlacementFree(drone, drone.x, drone.y)) drones.push(drone);
                }
                if (drones.length > previousCount) {
                    unit.robotDroneCooldown = 600;
                    unit.fireCooldown = Math.max(unit.fireCooldown || 0, 60);
                }
            }
            break;
        case 'imitator': {
            const copiedType = getEntityTankType(target);
            if (copiedType === 'imitator' || !BOT_WEAPONS[copiedType] || !group.includes(target)) break;
            const missingHp = Math.max(0, unit.maxHp - unit.hp);
            unit.originalMaxHp = unit.maxHp;
            unit.maxHp = tankMaxHpByType[copiedType] || window.mechMaxHpByType?.[copiedType] || target.maxHp || unit.maxHp;
            unit.hp = Math.max(0, unit.maxHp - missingHp);
            unit._botImitatorSpeed = unit.speed;
            unit.speed = tankMaxSpeedByType[copiedType] || window.mechMaxSpeedByType?.[copiedType] || unit.speed;
            unit.imitatorActive = true;
            unit.imitatorTimer = 360;
            unit.tankType = copiedType;
            if (copiedType === 'mechDiy' || copiedType === 'mechShield' || copiedType === 'mechRocket') {
                unit.mechEnergy = unit.mechMaxEnergy = copiedType === 'mechDiy' ? 110 : copiedType === 'mechShield' ? 130 : 150;
                if (copiedType === 'mechShield') unit.mechShieldHP = unit.mechShieldMaxHP = 300;
            }
            botAreaEffect(unit, 'explosion', 45, '#a981ff');
            break;
        }
        case 'mechRocket':
            if (unit.mechEnergy >= 80 && (distance < 200 || visible.length >= 2) && botHasShot(unit, target)) {
                launchMechRocketUltimate(unit, owner);
                unit.fireCooldown = Math.max(unit.fireCooldown || 0, 30);
            }
            break;
        case 'myasnoy':
            if (unit.myasnoyUltActive) return tryBotEyeHypnosis(unit, visible);
            if (!unit.isMyasnoyBody && distance < 185 && unit.hp <= unit.maxHp * 0.72) return separateBotMyasnoy(unit, owner);
            break;
    }
    return false;
}

function updateEnemyAI() {
    
    // AI для врагов: выбирать ближайшую цель (игрок или другой враг) и действовать
    for (let enemy of enemies) {
      let machinegunHeatUpdated = false;
      try {
        if (!enemy || !enemy.alive) continue;
        // Training dummies: skip all AI, just stand still
        if (enemy.isDummy) continue;
        updateMechPower(enemy);
        if (enemy.tankType === 'kamikaze') tickBotKamikaze(enemy);
        if (enemy.fireCooldown > 0) {
            enemy.fireCooldown = Math.max(0, enemy.fireCooldown - getEntityFireCooldownStep(enemy));
        }
        if (enemy.tankType === 'burovoy' && typeof syncBurovoyState === 'function') {
            syncBurovoyState(enemy);
        }
        if (enemy.paralyzed) {
            const frozenByIce = (enemy.frozenEffect || 0) > 0;
            enemy.paralyzedTime--;
            if (enemy.paralyzedTime <= 0) enemy.paralyzed = false;
            if (enemy.frozenEffect) enemy.frozenEffect--;
            if (enemy.paralyzed) {
                if (enemy.tankType === 'burovoy') updateBurovoyDrillAttack(enemy, false);
                if (!frozenByIce && !(enemy.mechPowerStunTime > 0)) moveParalyzedUnit(enemy, [tank, ...allies, ...enemies, ...playerDrones, ...enemyDrones]);
                continue;
            }
        }
        // Ice slow: 50% speed by skipping every other AI tick
        if (enemy.tankType === 'kamikaze' && handleBotKamikazeMovement(enemy, [tank, ...allies, ...enemies])) continue;
        if (enemy.iceSlowed) {
            enemy.iceSlowedTime--;
            if (enemy.iceSlowedTime <= 0) enemy.iceSlowed = false;
            enemy._iceSkipFlip = !enemy._iceSkipFlip;
            if (enemy._iceSkipFlip) continue;
        }

        // Wind knockback: smooth decaying push from air bullet
        if (enemy.windPushVx || enemy.windPushVy) {
            if (typeof canPlaceAt === 'function' && canPlaceAt(enemy, enemy.x + enemy.windPushVx, enemy.y)) {
                enemy.x += enemy.windPushVx;
            } else {
                enemy.windPushVx *= -0.5;
            }
            if (typeof canPlaceAt === 'function' && canPlaceAt(enemy, enemy.x, enemy.y + enemy.windPushVy)) {
                enemy.y += enemy.windPushVy;
            } else {
                enemy.windPushVy *= -0.5;
            }
            enemy.windPushVx *= 0.78;
            enemy.windPushVy *= 0.78;
            if (Math.abs(enemy.windPushVx) < 0.3 && Math.abs(enemy.windPushVy) < 0.3) {
                enemy.windPushVx = 0;
                enemy.windPushVy = 0;
            } else if (Math.random() > 0.6) {
                // Trailing wind particles during push
                spawnParticle(enemy.x + enemy.w/2, enemy.y + enemy.h/2, '#a0ffe8', 0.5);
            }
        }
        
        tickBotAbility(enemy);
        if (enemy.hp <= 0) continue;
        if (tickBotNova(enemy)) continue;
        if (moveHypnotizedBot(enemy) || tryBotRewind(enemy)) continue;
        const tracksPlayer = gameState === 'playing' && isCombatTargetHostile(enemy, tank) &&
            canCombatUnitLocate(enemy, tank, true);
        if (moveBotFromDuelEdge(enemy)) {
            if (tracksPlayer) aimBotAtTarget(enemy, tank, false);
            continue;
        }
        if (!enemy.burovoyBurrowActive) {
            if (enemy.mirrorShieldActive ? dodgeBotContinuousAttack(enemy) : tryDodgeIncoming(enemy)) {
                if (enemy.invertedControls > 0) enemy.invertedControls--;
                if (tracksPlayer) aimBotAtTarget(enemy, tank, enemy.invertedControls > 0 || enemy.disoriented > 0);
                else if (enemy.disoriented > 0) enemy.disoriented--;
                continue;
            }
            if (holdBotCover(enemy)) continue;
        }

        // Handle Inverted Controls (AI) and disorientation affecting movement
        let invertAI = false;
        if (enemy.invertedControls > 0) {
            enemy.invertedControls--;
            invertAI = true;
            if (Math.random() > 0.9) spawnParticle(enemy.x+enemy.w/2, enemy.y+enemy.h/2, '#8e44ad');
        }
        // If disoriented, also invert movement (but don't decrement here since turret logic handles disoriented decrement)
        if (enemy.disoriented > 0) {
            invertAI = true;
        }

        // If in artillery mode, countdown and skip normal AI movement/actions
        if (enemy.artilleryMode) {
            enemy.artilleryTimer = (enemy.artilleryTimer || 0) - 1;
            if (enemy.artilleryTimer <= 0) enemy.artilleryMode = false;
            continue;
        }

        // Check if enemy is in poison gas and escape if it's enemy poison
        let inEnemyPoison = false;
        let poisonGasPos = null;
        for (const obj of objects) {
            if (obj.type === 'gas' && obj.owner !== 'enemy') { // enemy poison = created by player/ally
                const dist = Math.hypot((enemy.x + enemy.w/2) - obj.x, (enemy.y + enemy.h/2) - obj.y);
                if (dist <= obj.radius) {
                    inEnemyPoison = true;
                    poisonGasPos = { x: obj.x, y: obj.y, radius: obj.radius };
                    break;
                }
            }
        }
        
        // If in enemy poison, try to escape
        if (inEnemyPoison && poisonGasPos) {
            // Move away from poison center
            const ex = enemy.x + enemy.w/2;
            const ey = enemy.y + enemy.h/2;
            const escapeAngle = Math.atan2(ey - poisonGasPos.y, ex - poisonGasPos.x);
            
            const baseDist = GameTerrain.movementSpeed(enemy.speed, enemy) * 0.6;
            let escaped = false;
            
            if (moveSmallSteps(enemy, escapeAngle, baseDist)) {
                enemy.baseAngle = escapeAngle;
                escaped = true;
            } else {
                // Try sidesteps if blocked
                const sideAngles = [escapeAngle + Math.PI/3, escapeAngle - Math.PI/3, escapeAngle + Math.PI/6, escapeAngle - Math.PI/6];
                for (const a of sideAngles) {
                    if (moveSmallSteps(enemy, a, baseDist * 0.7)) {
                        enemy.baseAngle = a;
                        escaped = true;
                        break;
                    }
                }
            }
            
            // Skip normal AI behavior while escaping
            if (escaped && tracksPlayer) aimBotAtTarget(enemy, tank, invertAI);
            continue;
        }
        
        if (moveBotBurrow(enemy)) {
            if (tracksPlayer) aimBotAtTarget(enemy, tank, invertAI);
            continue;
        }
        const potentialTargets = [tank, ...allies, ...enemies, ...illusions.filter(i => i.life > 0),
            ...playerDrones.filter(d => d && d.alive && d.romanSummon !== 'banner'),
            ...enemyDrones.filter(d => d && d.alive && d.romanSummon !== 'banner')];
        const visible = filterTargetsByVision(enemy, potentialTargets);
        const targets = addPoisonTargets(enemy, visible, potentialTargets);
        const brain = getBotAI(enemy);
        const squad = botSquad(enemy, tracksPlayer);
        if (tracksPlayer && battleAllowsAdvancedTactics) observeBotPlayerPeek(enemy, brain, visible.includes(tank));
        rememberBotTarget(enemy, targets, visible);
        if (targets.length === 0) {
            if (enemy.tankType === 'burovoy') updateBurovoyDrillAttack(enemy, false, { damagePerSecond: 40 });
            if (!invertAI && tryBotAbility(enemy, targets, 'enemy', tracksPlayer ? tank : null)) continue;
            if (tracksPlayer) pursueBotPlayer(enemy, brain, squad, allyPathReserve, invertAI);
            else updateBotSearch(enemy, brain, squad, allyPathReserve, invertAI);
            continue;
        }
        const nearest = brain.target;
        aimBotAtTarget(enemy, nearest, invertAI);
        if (!invertAI && tryBotAbility(enemy, targets, 'enemy')) continue;

        // mechShield: shield state tracking.
        if (enemy.tankType === 'mechShield') {


            // Shield active when energy >= 100
            const _prevShield = enemy.mechShieldActive;
            enemy.mechShieldActive = enemy.mechEnergy >= 100;
            if (_prevShield && !enemy.mechShieldActive) {
                enemy.mechShieldFadeTimer = 30;
            }
            if ((enemy.mechShieldFadeTimer || 0) > 0) enemy.mechShieldFadeTimer--;

            // Gradually decay shield damage visual over 60 frames
            if ((enemy.mechShieldDamagePercent || 0) > 0) {
                enemy.mechShieldDamagePercent -= 1.67;
                if (enemy.mechShieldDamagePercent < 0) enemy.mechShieldDamagePercent = 0;
            }

        }

        moveBotInCombat(enemy, nearest, squad, allyPathReserve, invertAI);
        if (enemy.tankType === 'mechDiy') {
            if (enemy.mechBurstCooldown > 0) enemy.mechBurstCooldown--;
            updateBotMechBurst(enemy, nearest, 'enemy', invertAI);
        }
        const canAttack = !invertAI && botCanAttack(enemy, nearest);
        if (enemy.tankType === 'myasnoy' && enemy.myasnoyUltActive) {
            startBotEyeAttack(enemy, canAttack);
            continue;
        }

        if (enemy.tankType === 'mine' && canAttack && enemy.fireCooldown <= 0) placeBotMine(enemy, nearest);
        const shootProb = (nearest.team !== undefined && !combatTeamsMatch(nearest.team, enemy.team)) ? 0.12 : 0.04;
        const enemyDisarmed = (enemy.sandNoShootTimer || 0) > 0;
        
        // --- AI MACHINEGUN HEAT LOGIC (exact same as player) ---
        const tt = enemy.tankType || 'normal';
        if (tt === 'machinegun') {
            machinegunHeatUpdated = true;
            enemy.heat = enemy.heat || 0;
            const HEAT_MAX = MACHINEGUN_MAX_HEAT;
            const COOL_RATE = MACHINEGUN_COOL_RATE;
            if (enemy.overheated) {
                // Overheated: cool down, can't shoot
                enemy.heat = Math.max(0, enemy.heat - COOL_RATE);
                if (enemy.heat <= 0) { enemy.heat = 0; enemy.overheated = false; }
                if (Math.random() > 0.5) spawnParticle(enemy.x + enemy.w/2, enemy.y + enemy.h/2, '#555', 0.5);
            } else if (enemyDisarmed || !canAttack) {
                enemy.heat = Math.max(0, enemy.heat - COOL_RATE);
            } else {
                // heat++ every frame — identical to player holding Space
                enemy.heat++;
                if (enemy.heat >= HEAT_MAX) {
                    enemy.heat = HEAT_MAX;
                    enemy.overheated = true;
                    for(let i=0; i<10; i++) spawnParticle(enemy.x + enemy.w/2, enemy.y + enemy.h/2, '#fff', 1);
                }
            }
        } else { enemy.heat = 0; enemy.overheated = false; }
        // --------------------------------

        const feintShot = brain.wallFeint?.phase === 'show' && brain.wallFeint.target === nearest;
        const reply = (botWeapon(enemy)[1] > 205 && isBotReloadWindowOpen(brain, nearest)) ||
            brain.coveringRetreat === nearest || feintShot;
        const mgShootProb = (tt === 'machinegun' || tt === 'waterjet' || tt === 'toxic' || reply) ? 1.0 : (tt === 'myasnoy') ? 0.55 : shootProb;
        const burovoyTargetClose = tt === 'burovoy' && !enemy.burovoyBurrowActive && nearest && Math.hypot(
            (nearest.x + (nearest.w || 0) / 2) - (enemy.x + enemy.w / 2),
            (nearest.y + (nearest.h || 0) / 2) - (enemy.y + enemy.h / 2)
        ) <= 92;
        if (tt === 'burovoy' && typeof updateBurovoyDrillAttack === 'function') {
            updateBurovoyDrillAttack(enemy, burovoyTargetClose && canAttack && !enemy.overheated && !enemyDisarmed, { damagePerSecond: 40 });
            enemy.fireCooldown = 0;
        }
        if (canAttack && tt !== 'burovoy' && tt !== 'mechDiy' && tt !== 'mine' && !(tt === 'waterjet' && enemy.waterjetActive) && enemy.fireCooldown <= 0 && Math.random() < mgShootProb && !enemy.overheated && !enemyDisarmed) {
            // No extra heat here — heat is managed per-frame above based on fireCooldown state

            let b = null;
            if (tt === 'plasma') {
                b = { x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 25, y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 25, w:10, h:10, vx:Math.cos(enemy.turretAngle)*8, vy:Math.sin(enemy.turretAngle)*8, life:219, owner:'enemy', team: enemy.team, sourceUnit: enemy, type:'plasma', damage:350, piercing:true };
            } else if (tt === 'toxic') {
                b = createBotToxicShot(enemy, 'enemy');
            } else if (tt === 'fire') {
                // Fire-type enemy uses flamethrower cone: spawn multiple flame particles
                const flameCountE = 14;
                const baseAngE = enemy.turretAngle;
                const spreadE = 0.7;
                for (let f = 0; f < flameCountE; f++) {
                    const t = flameCountE <= 1 ? 0.5 : f / (flameCountE - 1);
                    const ang = baseAngE + (t - 0.5) * spreadE + (Math.random() - 0.5) * 0.06;
                    const sx = enemy.x + enemy.w/2 + Math.cos(ang) * 18;
                    const sy = enemy.y + enemy.h/2 + Math.sin(ang) * 18;
                    const speed = 3.5 + Math.random() * 1.2;
                    flames.push({ x: sx, y: sy, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, life: 28 + Math.floor(Math.random() * 17), damage: 1, team: enemy.team, sourceUnit: enemy, owner: 'enemy' });
                }
            } else if (tt === 'buratino') {
                createBuratinoBarrage(enemy);
            } else if (tt === 'illuminat') {
                if (!enemy.beamActive && (!enemy.beamCooldown || enemy.beamCooldown <= 0)) {
                    enemy.beamActive = true;
                    enemy.beamStartTime = Date.now();
                    enemy.fireCooldown = 240;
                }
            } else if (tt === 'waterjet') {
                startWaterjetBurst(enemy);
            } else if (tt === 'buckshot') {
                // Buckshot: 5 pellets in a spread pattern
                const speed = 6;
                const life = 12; // 0.2 second lifetime
                const baseAng = enemy.turretAngle;
                const spreadAngle = 0.6; // total spread in radians (~34 degrees)
                const startXE = enemy.x + enemy.w/2 + Math.cos(baseAng) * 20;
                const startYE = enemy.y + enemy.h/2 + Math.sin(baseAng) * 20;
                
                // Fire 5 pellets in a spread
                for (let i = 0; i < 5; i++) {
                    const pelletAngle = baseAng + (i - 2) * (spreadAngle / 4) + (Math.random() - 0.5) * 0.08;
                    bullets.push({
                        x: startXE + Math.cos(pelletAngle) * 2 * i,
                        y: startYE + Math.sin(pelletAngle) * 2 * i,
                        w: 6, h: 6,
                        vx: Math.cos(pelletAngle) * speed,
                        vy: Math.sin(pelletAngle) * speed,
                        life: life,
                        owner: 'enemy',
                        team: enemy.team, sourceUnit: enemy,
                        type: 'buckshot',
                        damage: BUCKSHOT_PELLET_DAMAGE
                    });
                }
                enemy.fireCooldown = getTankShotCooldown(tt);
            } else if (tt === 'mirror') {
                b = createBotMirrorProjectile(enemy, 'enemy');
            } else if (tt === 'myasnoy') {
                // Enemy vessels use the same base damage and spread as the body bot.
                const count = 14;
                for (let index = 0; index < count; index++) {
                    const spread = (index / (count - 1) - 0.5) * 0.70;
                    const angle = enemy.turretAngle + spread + (Math.random() - 0.5) * 0.08;
                    const speed = 4.5 + Math.random() * 1.5;
                    bullets.push({
                        x: enemy.x + enemy.w / 2 + Math.cos(angle) * 18,
                        y: enemy.y + enemy.h / 2 + Math.sin(angle) * 18,
                        w: 5, h: 5,
                        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
                        life: 42, owner: 'enemy', team: enemy.team, sourceUnit: enemy,
                        type: 'myasnoyBio', damage: 2,
                        veinSeed: Math.random() * Math.PI * 2,
                        veinTwist: 0.8 + Math.random() * 0.9
                    });
                }
                b = null;
            } else if (tt === 'machinegun') {
                // Machine gun: rapid fire with low damage (match player projectile)
                const speed = 7;
                const life = 80;
                const ang = enemy.turretAngle + (Math.random() - 0.5) * 0.05;
                b = { x: enemy.x + enemy.w/2 + Math.cos(ang) * 35, y: enemy.y + enemy.h/2 + Math.sin(ang) * 35, w:7, h:7, vx:Math.cos(ang)*speed, vy:Math.sin(ang)*speed, life:life, owner:'enemy', team: enemy.team, sourceUnit: enemy, type: 'machinegun', damage: MACHINEGUN_BULLET_DAMAGE };
            } else if (tt === 'musical') {
                // Enemy musical: sound wave projectile that ricochets
                const speed = 6;
                b = { x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 25, y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 25, w: 12, h: 12, vx: Math.cos(enemy.turretAngle) * speed, vy: Math.sin(enemy.turretAngle) * speed, life: 167, team: enemy.team, sourceUnit: enemy, type: 'musical', damage: 200, bounces: 0, maxBounces: 3 };
            } else if (tt === 'time') {
                // Time tank: regular high-damage shot
                b = { x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 25, y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 25, w: 14, h: 14, vx:Math.cos(enemy.turretAngle)*5, vy:Math.sin(enemy.turretAngle)*5, life:100, owner:'enemy', team: enemy.team, sourceUnit: enemy, type: 'time', damage: 100 };
            } else if (tt === 'imitator') {
                // Imitator base form: same 100-damage shot as the player
                b = { x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 25, y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 25, w: 9, h: 9, vx:Math.cos(enemy.turretAngle)*5, vy:Math.sin(enemy.turretAngle)*5, life:100, owner:'enemy', team: enemy.team, sourceUnit: enemy, type: 'imitator', damage: 100 };
            } else if (tt === 'electric') {
                // Enemy electric: fire electric homing ball
                b = {
                    x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 25,
                    y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 25,
                    w: 12, h: 12,
                    vx: Math.cos(enemy.turretAngle) * 4,
                    vy: Math.sin(enemy.turretAngle) * 4,
                    life: 180,
                    maxLife: 180,
                    owner: 'enemy',
                    team: enemy.team, sourceUnit: enemy,
                    type: 'electricBall',
                    damage: 150,
                    homingStrength: 0.15,
                    hitChain: []
                };
            } else if (tt === 'robot') {
                // Enemy Robot: fire railgun bolt
                b = {
                    x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 28,
                    y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 28,
                    w: 6, h: 6,
                    vx: Math.cos(enemy.turretAngle) * 18,
                    vy: Math.sin(enemy.turretAngle) * 18,
                    life: 70,
                    owner: 'enemy',
                    team: enemy.team, sourceUnit: enemy,
                    type: 'railgun',
                    damage: 65,
                    piercing: true
                };
            } else if (tt === 'medical') {
                // Medical tank: fires healing pulses that damage enemies and heal allies
                b = {
                    x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 25,
                    y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 25,
                    w: 8, h: 8,
                    vx: Math.cos(enemy.turretAngle) * 5,
                    vy: Math.sin(enemy.turretAngle) * 5,
                    life: 120,
                    owner: 'enemy',
                    team: enemy.team, sourceUnit: enemy,
                    type: 'medicalPulse',
                    damage: 75
                };
            } else if (tt === 'roman') {
                // Roman throwing blade: 200 dmg, ricochet 1 time
                b = {
                    x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 22,
                    y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 22,
                    w: 14, h: 14,
                    vx: Math.cos(enemy.turretAngle) * 6.5,
                    vy: Math.sin(enemy.turretAngle) * 6.5,
                    life: 130,
                    owner: 'enemy', team: enemy.team, sourceUnit: enemy,
                    type: 'romanBlade',
                    damage: 125,
                    bounces: 0, maxBounces: 1, spinAngle: 0
                };
            } else if (tt === 'kvant') {
                // Квант enemy: morphing orb (kvantMain) like the player
                const _kAng = enemy.turretAngle, _kSpd = 5.5;
                const _kSX = enemy.x + enemy.w/2 + Math.cos(_kAng)*24;
                const _kSY = enemy.y + enemy.h/2 + Math.sin(_kAng)*24;
                const _kFcd = enemy._kvantOverload ? 130 : 65;
                bullets.push({ x:_kSX, y:_kSY, w:12, h:12, vx:Math.cos(_kAng)*_kSpd, vy:Math.sin(_kAng)*_kSpd, life:220, owner:'enemy', team:enemy.team, sourceUnit: enemy, type:'kvantMain', damage:100, morphTimer:90 });
                enemy.fireCooldown = _kFcd;
                b = null;
            } else if (tt === 'pyro') {
                // Pyro: incendiary shell that sets targets on fire
                b = {
                    x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 22,
                    y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 22,
                    w: 9, h: 9,
                    vx: Math.cos(enemy.turretAngle) * 5.5,
                    vy: Math.sin(enemy.turretAngle) * 5.5,
                    life: 90,
                    owner: 'enemy', team: enemy.team, sourceUnit: enemy,
                    type: 'pyroBullet',
                    damage: 70
                };
            } else if (tt === 'air') {
                // Air tank: wind gust that knocks back target
                b = {
                    x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 22,
                    y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 22,
                    w: 10, h: 10,
                    vx: Math.cos(enemy.turretAngle) * 6,
                    vy: Math.sin(enemy.turretAngle) * 6,
                    life: 125,
                    owner: 'enemy', team: enemy.team, sourceUnit: enemy,
                    type: 'airBullet',
                    damage: 80
                };
            } else if (tt === 'mechShield') {
                // mechShield: fire single dense slow shot only if energy > 50
                const mechShieldThreshold = 50;
                if ((enemy.mechEnergy || 0) > mechShieldThreshold) {
                    enemy.mechEnergy -= 20;
                    b = {
                        x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 26,
                        y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 26,
                        w: 14, h: 14,
                        vx: Math.cos(enemy.turretAngle) * 5.5,
                        vy: Math.sin(enemy.turretAngle) * 5.5,
                        life: 110, owner: 'enemy', team: enemy.team, sourceUnit: enemy,
                        type: 'mechShield', damage: 120
                    };
                } else {
                    b = null; // not enough energy
                }
            } else if (tt === 'mechRocket') {
                // mechRocket: fire AOE rocket only if energy > 50
                const mechRocketThreshold = 50;
                if ((enemy.mechEnergy || 0) > mechRocketThreshold) {
                    enemy.mechEnergy -= 20;
                    b = {
                        x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 26,
                        y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 26,
                        w: 12, h: 12,
                        vx: Math.cos(enemy.turretAngle) * 5.5,
                        vy: Math.sin(enemy.turretAngle) * 5.5,
                        life: 110, owner: 'enemy', team: enemy.team, sourceUnit: enemy,
                        type: 'mechRocketBullet', damage: 150, explodeRadius: 50
                    };
                } else {
                    b = null;
                }
            } else if (tt === 'spartan') {
                // Spartan: thrown spear
                b = {
                    x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 26,
                    y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 26,
                    w: 5, h: 5,
                    vx: Math.cos(enemy.turretAngle) * 8,
                    vy: Math.sin(enemy.turretAngle) * 8,
                    life: 130,
                    owner: 'enemy', team: enemy.team, sourceUnit: enemy,
                    type: 'spartanSpear',
                    damage: 80,
                    hitEntities: []
                };
            } else {
                b = createBotBasicProjectile(enemy, 'enemy');
            }
            // Apply Квант overload: -20% damage to bullets fired by debuffed enemies
            if (b && enemy._kvantOverload && b.damage) b.damage = Math.round(b.damage * 0.8);
            if (b) bullets.push(b);
            if (tt === 'fire') advanceFlamethrowerBurst(enemy, 9, 10);
            else if (tt === 'myasnoy') advanceMyasnoyBurst(enemy);
            else enemy.fireCooldown = getTankShotCooldown(tt);
            // Spartan speed boost when below 50% HP
            if (tt === 'spartan') {
                const spartanBaseSpd = (typeof tankMaxSpeedByType !== 'undefined' ? (tankMaxSpeedByType['spartan'] || 3.0) : 3.0);
                enemy.speed = (enemy.hp < (enemy.maxHp || 320) * 0.5) ? spartanBaseSpd + 0.3 : spartanBaseSpd;
            }
        }
      } catch (err) {
        console.error('Enemy AI Error:', err);
      } finally {
        if (!machinegunHeatUpdated && enemy?.tankType === 'machinegun') coolMachinegunHeat(enemy);
      }
    }
}

function updateAllyAI() {

    // AI для союзников — действуют как враги, но цель у них — враги
    for (let ally of allies) {
      let machinegunHeatUpdated = false;
      try {
        if (!ally || !ally.alive) continue;
        updateMechPower(ally);
        if (ally.tankType === 'kamikaze') tickBotKamikaze(ally);
        if (ally.fireCooldown > 0) {
            ally.fireCooldown = Math.max(0, ally.fireCooldown - getEntityFireCooldownStep(ally));
        }
        if (ally.tankType === 'mechDiy' || ally.tankType === 'mechShield' || ally.tankType === 'mechRocket') {
            if ((ally.mechBurstCooldown || 0) > 0) ally.mechBurstCooldown--;
        }
                if (ally.tankType === 'burovoy' && typeof syncBurovoyState === 'function') {
                        syncBurovoyState(ally);
                }
        if (ally.paralyzed) {
            const frozenByIce = (ally.frozenEffect || 0) > 0;
            ally.paralyzedTime--;
            if (ally.paralyzedTime <= 0) ally.paralyzed = false;
            if (ally.frozenEffect) ally.frozenEffect--;
            if (ally.paralyzed) {
                if (ally.tankType === 'burovoy') updateBurovoyDrillAttack(ally, false);
                if (!frozenByIce && !(ally.mechPowerStunTime > 0)) moveParalyzedUnit(ally, [...enemies, ...enemyDrones]);
                continue;
            }
        }
        // Ice slow: 50% speed by skipping every other AI tick
        if (ally.tankType === 'kamikaze' && handleBotKamikazeMovement(ally, enemies)) continue;
        if (ally.iceSlowed) {
            ally.iceSlowedTime--;
            if (ally.iceSlowedTime <= 0) ally.iceSlowed = false;
            ally._iceSkipFlip = !ally._iceSkipFlip;
            if (ally._iceSkipFlip) continue;
        }
        // Try dodge incoming projectiles first (all ally types should dodge)
        tickBotAbility(ally);
        if (ally.hp <= 0) continue;
        if (tickBotNova(ally)) continue;
        if (moveHypnotizedBot(ally) || tryBotRewind(ally)) continue;
        if (!ally.burovoyBurrowActive && (ally.mirrorShieldActive ? dodgeBotContinuousAttack(ally) : tryDodgeIncoming(ally))) {
            if (ally.invertedControls > 0) ally.invertedControls--;
            if (ally.disoriented > 0) ally.disoriented--;
            continue;
        }
        if (!ally.burovoyBurrowActive && holdBotCover(ally)) continue;
        // If in artillery mode, countdown and skip normal AI movement/actions
        if (ally.artilleryMode) {
            ally.artilleryTimer = (ally.artilleryTimer || 0) - 1;
            if (ally.artilleryTimer <= 0) ally.artilleryMode = false;
            continue;
        }
        if (moveBotBurrow(ally)) {
            if (ally.invertedControls > 0) ally.invertedControls--;
            continue;
        }
        const potentialTargets = [...enemies.filter(e => e && e.alive), ...allies.filter(a => a && a !== ally && a.alive),
            ...enemyDrones.filter(d => d && d.alive && d.romanSummon !== 'banner'), ...playerDrones.filter(d => d && d.alive && d.romanSummon !== 'banner'), ...illusions.filter(i => i.life > 0)];
        const visible = filterTargetsByVision(ally, potentialTargets);
        const targets = addPoisonTargets(ally, visible, potentialTargets);
        const brain = getBotAI(ally);
        rememberBotTarget(ally, targets, visible);
        const invertAlly = (ally.disoriented > 0) || (ally.invertedControls > 0);
        if (targets.length === 0) {
            if (ally.tankType === 'burovoy') updateBurovoyDrillAttack(ally, false, { damagePerSecond: 40 });
            if (ally.invertedControls > 0) ally.invertedControls--;
            if (!invertAlly && tryBotAbility(ally, targets, 'ally')) continue;
            updateBotSearch(ally, brain, null, 0, invertAlly);
            continue;
        }
        const nearest = brain.target;
        aimBotAtTarget(ally, nearest, invertAlly);

        if (ally.invertedControls > 0) ally.invertedControls--;
        if (!invertAlly && tryBotAbility(ally, targets, 'ally')) continue;

        moveBotInCombat(ally, nearest, null, 0, invertAlly);
        const canAttack = !invertAlly && botCanAttack(ally, nearest);
        {
            // Shoot at target occasionally with cooldown
            const shootProb = 0.06;
            
            // --- ALLY MACHINEGUN HEAT LOGIC (exact same as player) ---
            const tt = ally.tankType || 'normal';
            const allyDisarmed = (ally.sandNoShootTimer || 0) > 0;
            if (tt === 'mine' && canAttack && ally.fireCooldown <= 0) placeBotMine(ally, nearest);
            if (tt === 'mechDiy') updateBotMechBurst(ally, nearest, 'ally', invertAlly);
            if (tt === 'myasnoy' && ally.myasnoyUltActive) {
                startBotEyeAttack(ally, canAttack);
                continue;
            }
            if (tt === 'machinegun') {
                machinegunHeatUpdated = true;
                ally.heat = ally.heat || 0;
                const HEAT_MAX = MACHINEGUN_MAX_HEAT;
                const COOL_RATE = MACHINEGUN_COOL_RATE;
                if (ally.overheated) {
                    ally.heat = Math.max(0, ally.heat - COOL_RATE);
                    if (ally.heat <= 0) { ally.heat = 0; ally.overheated = false; }
                    if (Math.random() > 0.5) spawnParticle(ally.x + ally.w/2, ally.y + ally.h/2, '#555', 0.5);
                } else if (allyDisarmed || !canAttack) {
                    ally.heat = Math.max(0, ally.heat - COOL_RATE);
                } else {
                    // heat++ every frame — identical to player holding Space
                    ally.heat++;
                    if (ally.heat >= HEAT_MAX) {
                        ally.heat = HEAT_MAX;
                        ally.overheated = true;
                        for(let i=0; i<10; i++) spawnParticle(ally.x + ally.w/2, ally.y + ally.h/2, '#fff', 1);
                    }
                }
            } else { ally.heat = 0; ally.overheated = false; }
            // --------------------------------

        const reply = (botWeapon(ally)[1] > 205 && isBotReloadWindowOpen(brain, nearest)) || brain.coveringRetreat === nearest;
        const mgShootProbA = (tt === 'machinegun' || tt === 'waterjet' || tt === 'toxic' || reply) ? 1.0 : (tt === 'myasnoy') ? 0.55 : shootProb;
        const burovoyTargetCloseA = tt === 'burovoy' && !ally.burovoyBurrowActive && nearest && Math.hypot(
            (nearest.x + (nearest.w || 0) / 2) - (ally.x + ally.w / 2),
            (nearest.y + (nearest.h || 0) / 2) - (ally.y + ally.h / 2)
        ) <= 92;
            if (tt === 'burovoy' && typeof updateBurovoyDrillAttack === 'function') {
                updateBurovoyDrillAttack(ally, burovoyTargetCloseA && canAttack && !ally.overheated && !allyDisarmed, { damagePerSecond: 40 });
                ally.fireCooldown = 0;
            }
            if (canAttack && tt !== 'burovoy' && tt !== 'mechDiy' && tt !== 'mine' && !(tt === 'waterjet' && ally.waterjetActive) && ally.fireCooldown <= 0 &&
                ((tt !== 'mechShield' && tt !== 'mechRocket') || ally.mechEnergy >= 20) &&
                Math.random() < mgShootProbA && !ally.overheated && !allyDisarmed) {
                // Heat managed per-frame above

                let b = null;
                if (tt === 'plasma') {
                    b = { x: ally.x + ally.w/2 + Math.cos(ally.turretAngle)*25, y: ally.y + ally.h/2 + Math.sin(ally.turretAngle)*25, w:10, h:10, vx:Math.cos(ally.turretAngle)*8, vy:Math.sin(ally.turretAngle)*8, life:219, owner:'ally', team: ally.team, sourceUnit: ally, type:'plasma', damage:350, piercing:true };
                } else if (tt === 'time' || tt === 'imitator') {
                    b = { x: ally.x + ally.w/2 + Math.cos(ally.turretAngle)*25, y: ally.y + ally.h/2 + Math.sin(ally.turretAngle)*25,
                        w: tt === 'time' ? 14 : 9, h: tt === 'time' ? 14 : 9,
                        vx: Math.cos(ally.turretAngle)*5, vy: Math.sin(ally.turretAngle)*5,
                        life: 100, owner: 'ally', team: ally.team, sourceUnit: ally, type: tt, damage: 100 };
                } else if (tt === 'robot') {
                    b = { x: ally.x + ally.w/2 + Math.cos(ally.turretAngle)*28, y: ally.y + ally.h/2 + Math.sin(ally.turretAngle)*28,
                        w:6, h:6, vx:Math.cos(ally.turretAngle)*18, vy:Math.sin(ally.turretAngle)*18,
                        life:70, owner:'ally', team:ally.team, sourceUnit: ally, type:'railgun', damage:65, piercing:true };
                } else if (tt === 'toxic') {
                    b = createBotToxicShot(ally, 'ally');
                } else if (tt === 'fire') {
                    // Ally fire-type uses flamethrower: spawn flame particles
                        const flameCountA = 14;
                    const baseAngA = ally.turretAngle;
                    const spreadA = 0.7;
                    for (let f = 0; f < flameCountA; f++) {
                        const t = flameCountA <= 1 ? 0.5 : f / (flameCountA - 1);
                        const ang = baseAngA + (t - 0.5) * spreadA + (Math.random() - 0.5) * 0.06;
                        const sx = ally.x + ally.w/2 + Math.cos(ang) * 18;
                        const sy = ally.y + ally.h/2 + Math.sin(ang) * 18;
                        const speed = 3.5 + Math.random() * 1.2;
                        flames.push({ x: sx, y: sy, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, life: 28 + Math.floor(Math.random() * 17), damage: 1, team: ally.team, sourceUnit: ally, owner: 'ally' });
                    }
                } else if (tt === 'buratino') {
                    createBuratinoBarrage(ally);
                } else if (tt === 'musical') {
                        // Ally musical: sound wave projectile that ricochets
                        const speed = 6;
                        b = { x: ally.x + ally.w/2 + Math.cos(ally.turretAngle) * 25, y: ally.y + ally.h/2 + Math.sin(ally.turretAngle) * 25, w: 12, h: 12, vx: Math.cos(ally.turretAngle) * speed, vy: Math.sin(ally.turretAngle) * speed, life: 167, team: ally.team, sourceUnit: ally, type: 'musical', damage: 200, bounces: 0, maxBounces: 3 };
                    } else if (tt === 'illuminat') {
                        // Ally illuminat: activate beam
                        if (!ally.beamActive && (!ally.beamCooldown || ally.beamCooldown <= 0)) {
                            ally.beamActive = true;
                            ally.beamStartTime = Date.now();
                            ally.fireCooldown = 240;
                        }
                    } else if (tt === 'electric') {
                        // Ally electric: fire electric homing ball
                        b = {
                            x: ally.x + ally.w/2 + Math.cos(ally.turretAngle) * 25,
                            y: ally.y + ally.h/2 + Math.sin(ally.turretAngle) * 25,
                            w: 12, h: 12,
                            vx: Math.cos(ally.turretAngle) * 4,
                            vy: Math.sin(ally.turretAngle) * 4,
                            life: 180,
                            maxLife: 180,
                            owner: 'ally',
                            team: ally.team, sourceUnit: ally,
                            type: 'electricBall',
                            damage: 150,
                            homingStrength: 0.15,
                            hitChain: []
                        };
                    } else if (tt === 'machinegun') {
                        // Ally machinegun: rapid fire with low damage (match player projectile)
                        const speedA = 7;
                        const lifeA = 80;
                        const angA = ally.turretAngle + (Math.random() - 0.5) * 0.05;
                        b = { x: ally.x + ally.w/2 + Math.cos(angA) * 35, y: ally.y + ally.h/2 + Math.sin(angA) * 35, w:7, h:7, vx:Math.cos(angA)*speedA, vy:Math.sin(angA)*speedA, life:lifeA, owner:'ally', team: ally.team, sourceUnit: ally, type: 'machinegun', damage: MACHINEGUN_BULLET_DAMAGE };
                    } else if (tt === 'waterjet') {
                        startWaterjetBurst(ally);
                    } else if (tt === 'buckshot') {
                        // Ally buckshot: 5 pellets in a spread pattern
                        const speed = 6;
                        const life = 120;
                        const baseAng = ally.turretAngle;
                        const spreadAngle = 0.6;
                        const startXA = ally.x + ally.w/2 + Math.cos(baseAng) * 20;
                        const startYA = ally.y + ally.h/2 + Math.sin(baseAng) * 20;
                        
                        for (let i = 0; i < 5; i++) {
                            const pelletAngle = baseAng + (i - 2) * (spreadAngle / 4) + (Math.random() - 0.5) * 0.08;
                            b = { x: startXA + Math.cos(pelletAngle) * 2 * i, y: startYA + Math.sin(pelletAngle) * 2 * i, w: 6, h: 6, vx: Math.cos(pelletAngle) * speed, vy: Math.sin(pelletAngle) * speed, life: life, owner: 'ally', team: ally.team, sourceUnit: ally, type: 'buckshot', damage: BUCKSHOT_PELLET_DAMAGE };
                            if (b) bullets.push(b);
                        }
                        ally.fireCooldown = getTankShotCooldown(tt);
                        b = null; // prevent double push
                    } else if (tt === 'medical') {
                        // Ally medical: fires healing pulses
                        b = {
                            x: ally.x + ally.w/2 + Math.cos(ally.turretAngle) * 25,
                            y: ally.y + ally.h/2 + Math.sin(ally.turretAngle) * 25,
                            w: 8, h: 8,
                            vx: Math.cos(ally.turretAngle) * 5,
                            vy: Math.sin(ally.turretAngle) * 5,
                            life: 120,
                            owner: 'ally',
                            team: ally.team, sourceUnit: ally,
                            type: 'medicalPulse',
                            damage: 75
                        };
                    } else if (tt === 'roman') {
                        // Ally roman: throwing blade
                        b = {
                            x: ally.x + ally.w/2 + Math.cos(ally.turretAngle) * 22,
                            y: ally.y + ally.h/2 + Math.sin(ally.turretAngle) * 22,
                            w: 14, h: 14,
                            vx: Math.cos(ally.turretAngle) * 6.5,
                            vy: Math.sin(ally.turretAngle) * 6.5,
                            life: 130,
                            owner: 'ally', team: ally.team, sourceUnit: ally,
                            type: 'romanBlade',
                            damage: 125,
                            bounces: 0, maxBounces: 1, spinAngle: 0
                        };
                    } else if (tt === 'kvant') {
                        // Квант ally: morphing orb (kvantMain) like the player
                        const _kAng = ally.turretAngle, _kSpd = 5.5;
                        const _kSX = ally.x + ally.w/2 + Math.cos(_kAng)*24;
                        const _kSY = ally.y + ally.h/2 + Math.sin(_kAng)*24;
                        bullets.push({ x:_kSX, y:_kSY, w:12, h:12, vx:Math.cos(_kAng)*_kSpd, vy:Math.sin(_kAng)*_kSpd, life:220, owner:'ally', team:ally.team, sourceUnit: ally, type:'kvantMain', damage:120, morphTimer:90 });
                        ally.fireCooldown = 65;
                        b = null;
                    } else if (tt === 'spartan') {
                        // Ally Spartan: thrown spear
                        b = {
                            x: ally.x + ally.w/2 + Math.cos(ally.turretAngle) * 26,
                            y: ally.y + ally.h/2 + Math.sin(ally.turretAngle) * 26,
                            w: 5, h: 5,
                            vx: Math.cos(ally.turretAngle) * 8,
                            vy: Math.sin(ally.turretAngle) * 8,
                            life: 130,
                            owner: 'ally', team: ally.team, sourceUnit: ally,
                            type: 'spartanSpear',
                            damage: 80,
                            hitEntities: []
                        };
                    } else if (tt === 'myasnoy') {
                        // Body bot: bio-spray particles, don't use flames (no wood burning)
                        const _myasnoyBodyDmg = 2 * ((ally.isMyasnoyBody && typeof getPlayerDmgMult === 'function') ? getPlayerDmgMult() : 1);
                        const _mbSpread = 0.70;
                        const _mbCount = 14;
                        for (let _mbi = 0; _mbi < _mbCount; _mbi++) {
                            const t = _mbCount <= 1 ? 0.5 : _mbi / (_mbCount - 1);
                            const ang = ally.turretAngle + (t - 0.5) * _mbSpread + (Math.random() - 0.5) * 0.08;
                            const spd = 4.5 + Math.random() * 1.5;
                            bullets.push({
                                x: ally.x + ally.w/2 + Math.cos(ang)*18,
                                y: ally.y + ally.h/2 + Math.sin(ang)*18,
                                w: 5, h: 5,
                                vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
                                life: 42, owner: 'ally', team: ally.team, sourceUnit: ally,
                                type: 'myasnoyBio', damage: _myasnoyBodyDmg,
                                veinSeed: Math.random() * Math.PI * 2,
                                veinTwist: 0.8 + Math.random() * 0.9
                            });
                        }
                        b = null;
                    } else if (tt === 'mirror') {
                        b = createBotMirrorProjectile(ally, 'ally');
                    } else if (tt === 'air') {
                        // Ally air: knockback wind gust
                        b = {
                            x: ally.x + ally.w/2 + Math.cos(ally.turretAngle) * 22,
                            y: ally.y + ally.h/2 + Math.sin(ally.turretAngle) * 22,
                            w: 10, h: 10,
                            vx: Math.cos(ally.turretAngle) * 6,
                            vy: Math.sin(ally.turretAngle) * 6,
                            life: 125,
                            owner: 'ally', team: ally.team, sourceUnit: ally,
                            type: 'airBullet',
                            damage: 80
                        };
                    } else {
                        b = createBotBasicProjectile(ally, 'ally');
                        if (b && (tt === 'mechShield' || tt === 'mechRocket')) ally.mechEnergy -= 20;
                    }
                if (b) bullets.push(b);
                if (tt === 'fire') advanceFlamethrowerBurst(ally, 9, 10);
                else if (tt === 'myasnoy') advanceMyasnoyBurst(ally);
                else ally.fireCooldown = getTankShotCooldown(tt);
            }
        }
      } catch (err) { console.error('Ally AI Error:', err); }
      finally {
          if (!machinegunHeatUpdated && ally?.tankType === 'machinegun') coolMachinegunHeat(ally);
      }
    }

    // Generic Helper for beam update (Player, Ally, Enemy)
    function updateUnitBeam(unit, targets) {
        const damagePerTick = 75 / 60;
        if (unit.paralyzed) {
            unit.beamActive = false;
            unit.beamIntensity = 0;
            return;
        }
        if (typeof unit.beamIntensity === 'undefined') unit.beamIntensity = 0;

        // Manage active state & intensity
        if (unit.beamActive) {
            const elapsed = (Date.now() - (unit.beamStartTime || unit.beamStart)) / 1000;
            if (elapsed < 5) {
                // Fade in
                unit.beamIntensity = Math.min(1, unit.beamIntensity + 0.05);
            } else {
                // Time up
                unit.beamActive = false;
                unit.beamCooldown = 180;
            }
        } else {
            // Fade out
            unit.beamIntensity = Math.max(0, unit.beamIntensity - 0.05);
        }

        // Apply effect if visible
        const botTarget = unit !== tank && unit._botAI?.target;
        if (unit !== tank && unit._botAI && !botCanAttack(unit, botTarget)) unit.beamIntensity = 0;
        if (unit.beamIntensity > 0) {
            let beamLength = 300;
            const beamX = unit.x + unit.w/2;
            const beamY = unit.y + unit.h/2;
            
            // Raycast for obstacles first (walls, boxes) to stop beam
            // Simple check: iterate objects, find closest intersection
            let closestDist = beamLength;
            let closestObj = null;
            const rayEndX = beamX + Math.cos(unit.turretAngle) * beamLength;
            const rayEndY = beamY + Math.sin(unit.turretAngle) * beamLength;

            for (const obj of objects) {
                 // Check if line intersects object rect
                 // We reuse lineIntersectsRect logic but need point of intersection for distance
                 // Since lineIntersectsRect is boolean, let's just do a rough check or precise one if needed.
                 // For now, let's step along the ray to find the blockage point if boolean check hits.
                 if (lineIntersectsRect(beamX, beamY, rayEndX, rayEndY, obj.x, obj.y, obj.w, obj.h)) {
                      // Found an obstacle in the path. Find accurate distance.
                      // Approximating by checking multiple points along the ray or geometric intersection
                      // Geometric intersection with rectangle:
                      // Line: P = beam + t*Dir, t in [0, 1]
                      // Intersect with 4 lines of rect. Find min positive t.
                      // Simplified: Helper function to get distance
                      const d = getRayRectDistance(beamX, beamY, unit.turretAngle, beamLength, obj);
                      if (d < closestDist) {
                          closestDist = d;
                          closestObj = obj;
                      }
                 }
            }
            
            // Handle destruction of obstacles by beam
            if (closestObj) { // Found something the beam hit
                if (closestObj.type === 'box') {
                    // Instantly destroy box
                    for(let k=0; k<8; k++) spawnParticle(closestObj.x+closestObj.w/2, closestObj.y+closestObj.h/2);
                    const idx = objects.indexOf(closestObj);
                    if (idx !== -1) objects.splice(idx, 1);
                    navNeedsRebuild = true;
                } else if (closestObj.type === 'barrel') {
                    explodeBarrel(closestObj);
                } else if (closestObj.type === 'woodenWall' && typeof damageWoodenWall === 'function') {
                    const beamDamage = damagePerTick * unit.beamIntensity * ((unit === tank && typeof getPlayerDmgMult === 'function') ? getPlayerDmgMult() : 1);
                    closestObj.beamDamageCarry = (closestObj.beamDamageCarry || 0) + beamDamage;
                    const wholeDamage = Math.floor(closestObj.beamDamageCarry + 1e-9);
                    if (wholeDamage > 0) {
                        closestObj.beamDamageCarry -= wholeDamage;
                        damageWoodenWall(closestObj, wholeDamage, { hitColor: '#8e44ad', hitParticles: 2, destroyColor: '#6c3483',
                            hitX: beamX + Math.cos(unit.turretAngle) * closestDist, hitY: beamY + Math.sin(unit.turretAngle) * closestDist });
                    }
                }
            }
            
            // Update beam length based on obstacles
            beamLength = closestDist;
            // Store actual length for renderer to use (attach property to unit so renderer knows where to stop)
            unit.actualBeamLength = beamLength; 
            
            const endX = beamX + Math.cos(unit.turretAngle) * beamLength;
            const endY = beamY + Math.sin(unit.turretAngle) * beamLength;
            
            // Allow checking player as target (wrapped)
            const checkList = targets; // targets is array

            // helper: distance from point to beam segment
            const distToSegment = (px, py, x1, y1, x2, y2) => {
                const dx = x2 - x1;
                const dy = y2 - y1;
                const lenSq = dx*dx + dy*dy || 1;
                const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
                const projX = x1 + t * dx;
                const projY = y1 + t * dy;
                return Math.hypot(px - projX, py - projY);
            };

            for (let j = checkList.length - 1; j >= 0; j--) {
                const e = checkList[j];
                // Skip invalid, dead, or same team
                if (!e || e.romanSummon === 'banner' || (e.alive === false && e !== tank) || (e.team !== undefined && combatTeamsMatch(e.team, unit.team))) continue;

                // Mirror Shield Protection from Beams (works for any tank)
                if (e.mirrorShieldActive) continue;
                // Roman shield: fully blocks illuminati beam damage
                if (e.romanShieldActive) continue;

                // Hit check by distance to beam segment (more reliable than rect intersection)
                const cx = e.x + (e.w||0)/2;
                const cy = e.y + (e.h||0)/2;
                const hitRadius = Math.max(e.w||0, e.h||0) * 0.55 + 4; // small padding
                const dist = distToSegment(cx, cy, beamX, beamY, endX, endY);
                if (dist <= hitRadius) {
                    // Damage scaled by beam intensity, boosted by upgrade if player
                    const _beamUpgMult = (unit === tank && typeof getPlayerDmgMult === 'function') ? getPlayerDmgMult() : 1;
                    const dmg = damagePerTick * unit.beamIntensity * _beamUpgMult;
                    const isDrone = playerDrones.includes(e) || enemyDrones.includes(e);
                    const dealt = isDrone ? damageCombatDrone(e, dmg) : dealDamageToEntity(e, dmg, unit.team, unit);
                    if (dealt <= 0) continue;
                    e.hitFlashTime = Date.now();
                    // Apply strong disorientation/inversion + confusion so AI reacts
                    if (e !== tank && !isDrone) getBotAI(e).beamDodgeSource = unit;
                    e.disoriented = Math.max(e.disoriented || 0, 60);
                    e.invertedControls = Math.max(e.invertedControls || 0, 120);
                    e.confused = Math.max(e.confused || 0, 90);
                    // small visual feedback
                    for (let p = 0; p < 6; p++) spawnParticle(cx + (Math.random()-0.5)*10, cy + (Math.random()-0.5)*10, '#8e44ad');

                    if (e.hp <= 0) {
                        if (isDrone) continue;
                        // Handle death
                        if (e === tank) {
                            if (currentMode === 'war') { 
                                tank.alive = false; tank.respawnTimer = 600; 
                            } else { 
                                gameState = 'lose'; 
                                loseModeTrophies();
                                syncResultOverlay('lose');
                            }
                            spawnExplosion(tank.x+tank.w/2, tank.y+tank.h/2, 70, 'tank', tank);
                        } else {
                            if (currentMode === 'war') { 
                                e.alive = false; e.respawnTimer = 600; 
                                spawnExplosion(e.x+e.w/2, e.y+e.h/2, 65, 'tank', e);
                            } else {
                                // Check list existence before splicing
                                const idxE = enemies.indexOf(e);
                                if (idxE !== -1) { enemies.splice(idxE, 1); }
                                const idxA = allies.indexOf(e);
                                if (idxA !== -1) { allies.splice(idxA, 1); }
                                
                                spawnExplosion(e.x+e.w/2, e.y+e.h/2, 65, 'tank', e);
                            }
                        }
                    }
                }
            }
        }
        if (unit.beamCooldown > 0) unit.beamCooldown--;
    }

    // Illuminat beam logic (Player)
    if (tank.tankType === 'illuminat' || tankType === 'illuminat') { // handle global and obj property
        // Prepare target list for player (Enemies)
        updateUnitBeam(tank, [...enemies, ...enemyDrones]);
    }

    // Illuminat beam logic for allies
    for (let i = allies.length - 1; i >= 0; i--) {
        const ally = allies[i];
        if (ally.tankType === 'illuminat') updateUnitBeam(ally, [...enemies, ...allies.filter(a => a !== ally), ...playerDrones, ...enemyDrones]);
    }

    // Illuminat beam logic for enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
        const enemy = enemies[i];
        if (enemy.tankType === 'illuminat') updateUnitBeam(enemy, [tank, ...allies, ...enemies, ...playerDrones, ...enemyDrones]);
    }

    // ── Waterjet stream physics ────────────────────────────────────────
    function updateUnitWaterjet(unit, targets) {
        const isPlayer = unit === tank;
        const activeType = isPlayer ? tankType : (unit.tankType || 'normal');
        if (activeType !== 'waterjet') return;
        if (!unit.waterjetActive) { unit.waterjetBeamLen = 0; return; }
        if (unit.paralyzed || (isPlayer && (!keys['Space'] || tank.alive === false)) || unit.waterjetTimer <= 0) {
            stopWaterjetBurst(unit);
            return;
        }
        unit.waterjetTimer--;
        if (!isPlayer && unit._botAI && !botCanAttack(unit, unit._botAI.target)) {
            unit.waterjetBeamLen = 0;
            return;
        }
        const maxLen = 260;
        const cx0 = unit.x + unit.w / 2;
        const cy0 = unit.y + unit.h / 2;
        const angle = unit.turretAngle;
        // Start beam from barrel tip (22px forward) so very-close targets are still hit
        const barrelOffset = 22;
        const startX = cx0 + Math.cos(angle) * barrelOffset;
        const startY = cy0 + Math.sin(angle) * barrelOffset;
        const rayEndX = cx0 + Math.cos(angle) * (maxLen + barrelOffset);
        const rayEndY = cy0 + Math.sin(angle) * (maxLen + barrelOffset);
        // Raycast: stop at walls AND boxes/barrels
        let beamLen = maxLen;
        const _wjMult = (isPlayer && typeof getPlayerDmgMult === 'function') ? getPlayerDmgMult() : 1;
        let hitBox = null;
        let hitObstacle = null;
        for (const obj of objects) {
            if (obj.type !== 'box' && obj.type !== 'barrel' && obj.type !== 'wall' && obj.type !== 'woodenWall') continue;
            if (lineIntersectsRect(startX, startY, rayEndX, rayEndY, obj.x, obj.y, obj.w, obj.h)) {
                const d = getRayRectDistance(startX, startY, angle, maxLen, obj);
                if (d < beamLen) {
                    beamLen = d;
                    hitObstacle = obj;
                    hitBox = (obj.type === 'box' || obj.type === 'barrel') ? obj : null;
                }
            }
        }
        // Destroy box at impact point
        if (hitBox) {
            hitBox._waterjetDmg = (hitBox._waterjetDmg || 0) + 1;
            if (hitBox._waterjetDmg >= 8) { // ~8 ticks = destroy
                if (hitBox.type === 'barrel') {
                    explodeBarrel(hitBox);
                } else {
                    for (let k = 0; k < 6; k++) spawnParticle(hitBox.x + hitBox.w/2, hitBox.y + hitBox.h/2);
                    const idxB = objects.indexOf(hitBox);
                    if (idxB !== -1) objects.splice(idxB, 1);
                    navNeedsRebuild = true;
                }
            }
        } else if (hitObstacle && hitObstacle.type === 'woodenWall' && typeof damageWoodenWall === 'function') {
            damageWoodenWall(hitObstacle, 1.5 * _wjMult, { hitColor: '#4db8ff', hitParticles: 2, destroyColor: '#2e86c1',
                hitX: startX + Math.cos(angle) * beamLen, hitY: startY + Math.sin(angle) * beamLen });
        }
        unit.waterjetBeamLen = beamLen;
        // Track whether beam stopped at a wall (not a box/barrel) for visual splash
        unit.waterjetHitWall = (beamLen < maxLen && hitObstacle && hitObstacle.type !== 'box' && hitObstacle.type !== 'barrel');
        unit.waterjetHitTarget = false;
        const endX = startX + Math.cos(angle) * beamLen;
        const endY = startY + Math.sin(angle) * beamLen;
        // Use center origin for hit-detection so very-close targets (< barrelOffset) are always covered
        const hitStartX = cx0;
        const hitStartY = cy0;

        const distToSeg = (px, py, x1, y1, x2, y2) => {
            const dx = x2 - x1, dy = y2 - y1;
            const lenSq = dx * dx + dy * dy || 1;
            const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
            return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
        };

        for (let j = targets.length - 1; j >= 0; j--) {
            const e = targets[j];
            if (!e || e.romanSummon === 'banner' || (e.alive === false && e !== tank)) continue;
            if (combatTeamsMatch(e.team, unit.team)) continue;
            if (e.mirrorShieldActive) continue;
            // Roman shield blocks waterjet beam damage
            if (e.romanShieldActive) continue;
            const cx = e.x + (e.w || 0) / 2;
            const cy = e.y + (e.h || 0) / 2;
            // Bots aim imprecisely (AI rotation), so give them a wider hit zone vs player using mouse
            const hitRadius = Math.max(e.w || 0, e.h || 0) * 0.5 + (isPlayer ? 7 : 18);
            if (distToSeg(cx, cy, hitStartX, hitStartY, endX, endY) > hitRadius) continue;
            unit.waterjetHitTarget = true;

            // Damage per frame (1.5/tick), boosted by upgrade if player
            const isDrone = playerDrones.includes(e) || enemyDrones.includes(e);
            const dealt = isDrone ? damageCombatDrone(e, 1.5 * _wjMult) : dealDamageToEntity(e, 1.5 * _wjMult, unit.team, unit);
            if (dealt <= 0) continue;
            if (e === tank) {
                tank._immersionWaterFrame = window.frameCount || 0;
            }
            if (isDrone && e.hp <= 0) continue;
            e.hitFlashTime = Date.now();
            // Knockback along beam direction (medium force) — use movement helper so collisions are respected
            const pushDist = 1.3;
            const moved = moveSmallSteps(e, angle, pushDist, true);
            if (!moved) {
                // If move failed and entity overlaps a blocking object (wall/box/barrel), rescue player to a free spot
                const rect = { x: e.x, y: e.y, w: e.w, h: e.h };
                let overlapping = null;
                for (const o of objects) {
                    if ((o.type === 'wall' || o.type === 'box' || o.type === 'barrel') && checkRectCollision(rect, o)) { overlapping = o; break; }
                }
                if (overlapping && e === tank) {
                    const tryRadius = Math.max(worldWidth, worldHeight);
                    const p = (typeof findFreeSpot === 'function') ? findFreeSpot(e.x + (Math.random() - 0.5) * 200, e.y + (Math.random() - 0.5) * 200, e.w, e.h, tryRadius, 24) : null;
                    if (p) {
                        e.x = p.x; e.y = p.y;
                        spawnParticle(e.x + e.w/2, e.y + e.h/2, '#00ff88');
                    } else {
                        // fallback: clamp inside world
                        e.x = Math.max(0, Math.min((worldWidth || 1800) - (e.w || 20), e.x));
                        e.y = Math.max(0, Math.min((worldHeight || 1400) - (e.h || 20), e.y));
                    }
                }
            }
            // Water splash particles
            if (window.effectsEnabled !== false) {
                for (let p = 0; p < 2; p++) {
                    const sa = angle + (Math.random() - 0.5) * 1.6;
                    particles.push({ x: cx + (Math.random()-0.5)*10, y: cy + (Math.random()-0.5)*10,
                        vx: Math.cos(sa)*(1+Math.random()*2.5), vy: Math.sin(sa)*(1+Math.random()*2.5),
                        life: 0.4+Math.random()*0.4, size: 1.5+Math.random()*2, color: '#3498db' });
                }
            }
            // Death handling
            if (e.hp <= 0) {
                if (e === tank) {
                    gameState = 'lose'; loseModeTrophies(); syncResultOverlay('lose');
                    spawnExplosion(tank.x+tank.w/2, tank.y+tank.h/2, 70, 'tank', tank);
                } else {
                    spawnExplosion(e.x+e.w/2, e.y+e.h/2, 65, 'tank', e);
                    e.alive = false;
                    const idxE = enemies.indexOf(e); if (idxE !== -1) { enemies.splice(idxE, 1); }
                    const idxA = allies.indexOf(e); if (idxA !== -1) allies.splice(idxA, 1);
                }
            }
        }
    }
    // Waterjet: Player
    if (tankType === 'waterjet') updateUnitWaterjet(tank, [...enemies, ...enemyDrones]);
    // Waterjet: Allies
    for (let i = allies.length - 1; i >= 0; i--) {
        if (allies[i].tankType === 'waterjet') updateUnitWaterjet(allies[i], [...enemies, ...allies.filter((_, j) => j !== i), ...playerDrones, ...enemyDrones]);
    }
    // Waterjet: Enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
        if (enemies[i].tankType === 'waterjet') {
            // Include all entities (team check inside filters same-team targets)
            updateUnitWaterjet(enemies[i], [tank, ...allies, ...enemies.filter((_, j) => j !== i), ...playerDrones, ...enemyDrones]);
        }
    }

}
