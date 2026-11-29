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

const SANDSTORM_BLIND_VISION_RANGE = 90;
const SANDSTORM_LAST_SEEN_TICKS = 150;

function isBurovoyHiddenFromAI(target) {
    if (!target || target.isLastSeenPlayer) return false;
    const targetType = (typeof tank !== 'undefined' && target === tank) ? tankType : (target.tankType || 'normal');
    return targetType === 'burovoy' && target.burovoyBurrowActive === true;
}

function filterTargetsByVision(unit, targets) {
    const visibleTargets = targets.filter(target => isCombatTargetHostile(unit, target) && !isBurovoyHiddenFromAI(target) && GameTerrain.canSee(unit, target, objects));
    if (!unit || (unit.sandBlindTimer || 0) <= 0) return visibleTargets;
    const ux = unit.x + (unit.w || 0) / 2;
    const uy = unit.y + (unit.h || 0) / 2;
    return visibleTargets.filter(target => {
        const tx = target.x + ((target.w || 0) / 2);
        const ty = target.y + ((target.h || 0) / 2);
        return Math.hypot(tx - ux, ty - uy) <= SANDSTORM_BLIND_VISION_RANGE;
    });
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

// Проверяем, летят ли по сущности снаряды; если да — попробуем уклониться
function tryDodgeIncoming(entity) {
    const ex = entity.x + (entity.w||0)/2; const ey = entity.y + (entity.h||0)/2;
    const dangerLookahead = 45;
    const accuracy = (entity.dodgeAccuracy !== undefined) ? entity.dodgeAccuracy : DODGE_BASE_ACCURACY;
    let mostUrgent = null;
    let urgentT = Infinity;
    // Find the most urgent (closest in time) incoming bullet
    for (const b of bullets) {
        if (!b || b.team === undefined) continue;
        if (combatTeamsMatch(b.team, entity.team)) continue;
        if (Math.random() > accuracy) continue;
        const bvx = b.vx, bvy = b.vy;
        const rx = ex - b.x, ry = ey - b.y;
        const vv = bvx*bvx + bvy*bvy;
        if (vv === 0) continue;
        const t = (rx*bvx + ry*bvy) / vv;
        // Explosive projectiles are dangerous over a wider area and need earlier reaction
        const isExplosive = (b.type === 'mechRocketBullet' || b.type === 'rocket' || b.type === 'pyroBullet');
        const lookT = isExplosive ? dangerLookahead * 1.6 : dangerLookahead;
        if (t < 0 || t > lookT) continue;
        const cx = b.x + bvx * t, cy = b.y + bvy * t;
        const dist = Math.hypot(cx - ex, cy - ey);
        const baseSafe = Math.max((entity.w||20), (entity.h||20)) * 1.2;
        const safeDist = isExplosive ? baseSafe + 80 : baseSafe;
        if (dist < safeDist && t < urgentT) {
            urgentT = t;
            mostUrgent = b;
        }
    }
    if (!mostUrgent) return false;

    const b = mostUrgent;
    const bulletAng = Math.atan2(b.vy, b.vx);
    const perpA = bulletAng + Math.PI/2;
    const perpB = bulletAng - Math.PI/2;
    const backAng = Math.atan2(ey - b.y, ex - b.x);
    const dodgeSpeed = GameTerrain.movementSpeed(entity.speed || 2.5, entity) * 1.15; // smooth but fast dodge

    // If already committed to a dodge direction recently, keep it (avoid jitter)
    if (entity._dodgeDir !== undefined && (entity._dodgeDirTimer || 0) > 0) {
        if (moveSmallSteps(entity, entity._dodgeDir, dodgeSpeed)) {
            entity.baseAngle = entity._dodgeDir;
            entity._dodgeDirTimer--;
            return true;
        }
        delete entity._dodgeDir;
        entity._dodgeDirTimer = 0;
    }

    // Pick perpendicular with most free space (smooth, predictable dodge)
    const checkDist = (entity.w || 20) * 2.2;
    const freeA = clearanceAhead(entity, perpA, checkDist);
    const freeB = clearanceAhead(entity, perpB, checkDist);
    const [bestPerp, altPerp] = (freeA >= freeB) ? [perpA, perpB] : [perpB, perpA];
    const cand = [bestPerp, altPerp, bulletAng + Math.PI*0.4, bulletAng - Math.PI*0.4, backAng];

    for (const ang of cand) {
        if (moveSmallSteps(entity, ang, dodgeSpeed)) {
            entity.baseAngle = ang;
            entity._dodgeDir = ang;
            entity._dodgeDirTimer = 6; // commit for ~6 frames
            return true;
        }
    }
    if (moveSmallSteps(entity, backAng, dodgeSpeed * 0.7)) {
        entity.baseAngle = backAng;
        return true;
    }
    return false;
}

// Взрыв бочки: эффекты и урон всем танкам в радиусе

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
        if (obj.type !== 'wall' && obj.type !== 'woodenWall' && obj.type !== 'box') continue;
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
function cellCenter(i, j) { return { x: (i + 0.5) * navCell, y: (j + 0.5) * navCell }; }

// Найти путь от мировых координат start->goal, вернуть массив контрольных точек (центры ячеек)
function findPath(sx, sy, gx, gy) {
    if (!navGrid) {
        buildNavGrid();
        navNeedsRebuild = false;
    }
    const start = worldToCell(sx, sy);
    const goal = worldToCell(gx, gy);
    if (navGrid[start.rj * navCols + start.ci]) {
        // try to find nearby free start
        let found = false;
        for (let r = 1; r < 4 && !found; r++) {
            for (let dj = -r; dj <= r && !found; dj++) {
                for (let di = -r; di <= r && !found; di++) {
                    const ni = start.ci + di, nj = start.rj + dj;
                    if (ni < 0 || nj < 0 || ni >= navCols || nj >= navRows) continue;
                    if (!navGrid[nj * navCols + ni]) { start.ci = ni; start.rj = nj; found = true; }
                }
            }
        }
        if (!found) return null;
    }
    if (navGrid[goal.rj * navCols + goal.ci]) {
        let found = false;
        for (let r = 1; r < 6 && !found; r++) {
            for (let dj = -r; dj <= r && !found; dj++) {
                for (let di = -r; di <= r && !found; di++) {
                    const ni = goal.ci + di, nj = goal.rj + dj;
                    if (ni < 0 || nj < 0 || ni >= navCols || nj >= navRows) continue;
                    if (!navGrid[nj * navCols + ni]) { goal.ci = ni; goal.rj = nj; found = true; }
                }
            }
        }
        if (!found) return null;
    }

    const startIndex = start.rj * navCols + start.ci;
    const goalIndex = goal.rj * navCols + goal.ci;
    const gScore = new Map();
    const cameFrom = new Map();
    const closed = new Set();
    const open = [];
    const heuristic = (i, j) => Math.hypot(i - goal.ci, j - goal.rj);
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
    // Optimization: Limit max A* iterations to prevent long freezes on large maps
    // Was navCols * navRows * 4 (dangerous!). Cap at 1000 steps.
    const maxIter = 1000; 
    let iter = 0;
    const startTime = Date.now();
    
    while (open.length && iter < maxIter) {
        // Safety Break: Don't spend more than 3ms on a single pathfinding call
        if (iter > 0 && iter % 50 === 0 && (Date.now() - startTime > 3)) return null;

        const curNode = popOpen();
        const curIndex = curNode.index;
        if (closed.has(curIndex) || curNode.g !== gScore.get(curIndex)) continue;
        iter++;
        if (curIndex === goalIndex) {
            // reconstruct path
            const path = [];
            let index = curIndex;
            while (index !== undefined) {
                path.push(cellCenter(index % navCols, Math.floor(index / navCols)));
                index = cameFrom.get(index);
            }
            path.reverse();
            return path;
        }
        closed.add(curIndex);

        for (const d of neigh) {
            const ni = curNode.i + d[0], nj = curNode.j + d[1];
            if (ni < 0 || nj < 0 || ni >= navCols || nj >= navRows) continue;
            const nextIndex = nj * navCols + ni;
            if (closed.has(nextIndex) || navGrid[nextIndex]) continue;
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

function moveSmallSteps(entity, angle, dist) {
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
            if (!pushObstacleChain(entity, dxStep, dyStep, true)) {
                // Cannot push box — mark it so AI can shoot to break it
                entity._blockingBox = collider;
                entity._blockingBoxTimer = 30;
                return false;
            }
            continue;
        }

        // Перед окончательным перемещением проверяем пересечение с другими танками
        const testRect = { x: nx, y: ny, w: entity.w, h: entity.h };
        if (!canPhaseWalls) {
            if (typeof tank !== 'undefined' && tank !== entity && tank.alive !== false && checkRectCollision(testRect, tank)) return false;
            for (const a of allies) { if (a && a.alive !== false && a !== entity && checkRectCollision(testRect, a)) return false; }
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


function moveParalyzedUnit(unit, candidates, speedFactor = 1) {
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
    if (!nearest) return;
    const angle = Math.atan2(centerY - (nearest.y + (nearest.h || 0) / 2), centerX - (nearest.x + (nearest.w || 0) / 2));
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
        moveParalyzedUnit(unit, candidates, unit.iceSlowed ? 0.325 : 0.65);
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
    return distance > 65 && distance < 400 && Math.abs(difference) < 0.35 && Math.random() < 0.025 && startKamikazeDash(unit);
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

function updateEnemyAI() {
    
    // AI для врагов: выбирать ближайшую цель (игрок или другой враг) и действовать
    for (let enemy of enemies) {
      let machinegunHeatUpdated = false;
      try {
        if (!enemy || !enemy.alive) continue;
        if (enemy.tankType === 'buratino' && enemy.barrageCooldown > 0) enemy.barrageCooldown--;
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
        
        if (tryDodgeIncoming(enemy)) continue;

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

        // electric enemy ultimate handling: charge, then release nova (stationary while charging)
        if (enemy.isUltimateActive) {
            enemy.ultimateTimer = (enemy.ultimateTimer || 0) - 1;
            if (enemy.ultimateTimer <= 0) {
                enemy.isUltimateActive = false;
                const cx = enemy.x + enemy.w/2;
                const cy = enemy.y + enemy.h/2;
                if (enemy.iceUltimate && typeof createIceNova === 'function') {
                    createIceNova(cx, cy, 220, enemy.team);
                    for (let p = 0; p < 40; p++) spawnParticle(cx + (Math.random()-0.5)*120, cy + (Math.random()-0.5)*120, '#d6f4ff', 0.9);
                } else if (typeof createElectricNova === 'function') {
                    createElectricNova(cx, cy, 200, 200, enemy.team, enemy);
                    for (let p = 0; p < 40; p++) spawnParticle(cx + (Math.random()-0.5)*120, cy + (Math.random()-0.5)*120, '#00f2ff', 0.9);
                }
                enemy.iceUltimate = false;
            }
            if (enemy.ultimateCooldown > 0) enemy.ultimateCooldown--;
            // remain stationary and skip other actions while charging
            continue;
        }
        if (enemy.ultimateCooldown > 0) enemy.ultimateCooldown--;
        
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
            continue;
        }
        
        // Выбор цели: ближайшая цель среди всех танков, исключая тех, кто в той же команде
        const otherEnemies = enemies.filter(e => e !== enemy && e.alive);
        const potentialTargets = [tank, ...allies, ...otherEnemies, ...illusions.filter(i => i.life > 0), ...playerDrones.filter(d => d && d.alive && d.romanSummon !== 'banner'), ...enemyDrones.filter(d => d && d.alive && d.romanSummon !== 'banner')];
        if ((enemy.lastSeenPlayerTimer || 0) > 0) enemy.lastSeenPlayerTimer--;
        const visibleTargets = filterTargetsByVision(enemy, potentialTargets.filter(t => t && (t.team === undefined || !combatTeamsMatch(t.team, enemy.team))));
        const playerVisibleToEnemy = visibleTargets.includes(tank);
        if (playerVisibleToEnemy && tank && tank.alive !== false) {
            enemy.lastSeenPlayerX = tank.x + tank.w / 2;
            enemy.lastSeenPlayerY = tank.y + tank.h / 2;
            enemy.lastSeenPlayerTimer = SANDSTORM_LAST_SEEN_TICKS;
        }
        let targets = visibleTargets;
        if (GameTerrain.current() !== 'night' && (enemy.sandBlindTimer || 0) > 0 && !playerVisibleToEnemy && (enemy.lastSeenPlayerTimer || 0) > 0) {
            targets = [{
                x: enemy.lastSeenPlayerX,
                y: enemy.lastSeenPlayerY,
                w: 0,
                h: 0,
                team: -999,
                isLastSeenPlayer: true
            }];
        }
        if ((enemy.myasnoyHypnoTimer || 0) > 0) {
            enemy.myasnoyHypnoTimer--;
            enemy.fireCooldown = Math.max(enemy.fireCooldown || 0, 12);
            enemy.path = [];
            enemy.pathIndex = 0;
            enemy.pathRecalc = 0;
            if (typeof tank !== 'undefined' && tank && tank.alive !== false && GameTerrain.canSee(enemy, tank, objects)) {
                const _hypDx = (tank.x + tank.w / 2) - (enemy.x + enemy.w / 2);
                const _hypDy = (tank.y + tank.h / 2) - (enemy.y + enemy.h / 2);
                const _hypAng = Math.atan2(_hypDy, _hypDx);
                const _hypDist = Math.hypot(_hypDx, _hypDy);
                const _hypMoveDist = GameTerrain.movementSpeed(Math.max(0.6, (enemy.speed || 0) / 1.5), enemy);
                smoothTurretRotation(enemy, _hypAng, 0.08);
                enemy.baseAngle = _hypAng;
                if (_hypDist > Math.max(enemy.w || 38, enemy.h || 38) * 1.05) {
                    if (!moveSmallSteps(enemy, _hypAng, Math.min(_hypMoveDist, _hypDist))) {
                        const _hypSideAngles = [_hypAng + Math.PI/6, _hypAng - Math.PI/6, _hypAng + Math.PI/3, _hypAng - Math.PI/3];
                        for (const _altAng of _hypSideAngles) {
                            if (moveSmallSteps(enemy, _altAng, _hypMoveDist * 0.9)) {
                                enemy.baseAngle = _altAng;
                                break;
                            }
                        }
                    }
                }
            }
            continue;
        }
        if (targets.length === 0) {
            if (enemy.tankType === 'burovoy' && typeof updateBurovoyDrillAttack === 'function') {
                updateBurovoyDrillAttack(enemy, false, { damagePerSecond: 40 });
            }
            enemy.searchAngle = enemy.searchAngle || enemy.baseAngle || Math.random() * Math.PI * 2;
            enemy.searchTurnTimer = (enemy.searchTurnTimer || 0) - 1;
            if (enemy.searchTurnTimer <= 0) {
                enemy.searchTurnTimer = 35 + Math.floor(Math.random() * 40);
                enemy.searchAngle += (Math.random() - 0.5) * (Math.PI * 0.9);
            }
            moveSmallSteps(enemy, enemy.searchAngle, GameTerrain.movementSpeed(Math.max(0.8, (enemy.speed || 0) * 0.6), enemy));
            enemy.baseAngle = enemy.searchAngle;
            enemy.turretAngle += (Math.random() - 0.5) * 0.08;
            if ((enemy.sandBlindTimer || 0) > 0) {
                enemy.turretAngle += (Math.random() - 0.5) * 0.16;
                enemy.fireCooldown = Math.max(enemy.fireCooldown || 0, 10);
            }
            continue;
        }
        
        let nearest;
        {
            // Find nearest target
            nearest = targets[0];
            let nd = Math.hypot((nearest.x + (nearest.w||0)/2) - (enemy.x + enemy.w/2), (nearest.y + (nearest.h||0)/2) - (enemy.y + enemy.h/2));
            for (const t of targets) {
                const d = Math.hypot((t.x + (t.w||0)/2) - (enemy.x + enemy.w/2), (t.y + (t.h||0)/2) - (enemy.y + enemy.h/2));
                if (d < nd) { nearest = t; nd = d; }
            }
        }

        // Башня смотрит на ближайшую цель
        if (enemy.confused > 0) {
            enemy.turretAngle += (Math.random() - 0.5) * 1.2;
            enemy.confused--;
        } else if (enemy.disoriented > 0 || (enemy.invertedControls && enemy.invertedControls > 0)) {
            smoothTurretRotation(enemy, Math.atan2(enemy.y - nearest.y, enemy.x - nearest.x), 0.15); // shoot backwards
            if (enemy.disoriented > 0) enemy.disoriented--;
            if (enemy.invertedControls && enemy.invertedControls > 0) enemy.invertedControls--;
        } else {
            smoothTurretRotation(enemy, Math.atan2(nearest.y - enemy.y, nearest.x - enemy.x), 0.12);
        }
        // If a box is blocking the path, override turret to break it
        if (enemy._blockingBox && enemy._blockingBoxTimer > 0) {
            const bb = enemy._blockingBox;
            if (objects.indexOf(bb) !== -1) {
                const bcx = bb.x + bb.w/2, bcy = bb.y + bb.h/2;
                smoothTurretRotation(enemy, Math.atan2(bcy - (enemy.y + enemy.h/2), bcx - (enemy.x + enemy.w/2)), 0.25);
                enemy._blockingBoxTimer--;
            } else {
                delete enemy._blockingBox;
                enemy._blockingBoxTimer = 0;
            }
        }
        if (tryBotKamikazeDash(enemy, nearest)) continue;
        // Mirror shield — tick and cooldown always run (outside try/catch)
        if (enemy.mirrorShieldActive === undefined) enemy.mirrorShieldActive = false;
        if (enemy.mirrorShieldTimer === undefined) enemy.mirrorShieldTimer = 0;
        if (enemy.mirrorShieldCooldown === undefined) enemy.mirrorShieldCooldown = 0;
        if (enemy.mirrorShieldActive) {
            enemy.mirrorShieldTimer--;
            if (enemy.mirrorShieldTimer <= 0) enemy.mirrorShieldActive = false;
        }
        if (enemy.mirrorShieldCooldown > 0) enemy.mirrorShieldCooldown--;

        // Enemy ability usage heuristics (skip abilities in onevsall for perf)
        if (currentMode !== 'onevsall') {
        try {
            const distToNearest = Math.hypot((nearest.x + (nearest.w||0)/2) - (enemy.x + enemy.w/2), (nearest.y + (nearest.h||0)/2) - (enemy.y + enemy.h/2));

            // Toxic uses the same wave as the player, once per battle.
            if (enemy.tankType === 'toxic' && !enemy.megaGasUsed && distToNearest < 330 && Math.random() < 0.03) {
                activateToxicWave(enemy, 'enemy');
            }

            // Plasma: fire powerful plasma blast (limited uses)
            if (enemy.tankType === 'plasma' && ((enemy.plasmaBlastUsed || 0) < 2) && distToNearest < 450 && Math.random() < 0.04) {
                const ang = enemy.turretAngle;
                const sx = enemy.x + enemy.w/2 + Math.cos(ang) * 25;
                const sy = enemy.y + enemy.h/2 + Math.sin(ang) * 25;
                bullets.push({ x: sx, y: sy, w: 10, h: 10, vx: Math.cos(ang) * 10, vy: Math.sin(ang) * 10, life: 300, owner: 'enemy', team: enemy.team, sourceUnit: enemy, type: 'plasmaBlast', damage: 600, piercing: true, destroysWalls: true });
                enemy.plasmaBlastUsed = (enemy.plasmaBlastUsed || 0) + 1;
                enemy.fireCooldown = 60;
            }

            // Illuminat: inversion of controls affecting player/allies
            if (enemy.tankType === 'illuminat' && ((enemy.inversionUsed || 0) < 2) && distToNearest < 380 && Math.random() < 0.03) {
                const range = 350;
                const cx = enemy.x + enemy.w/2;
                const cy = enemy.y + enemy.h/2;
                objects.push({ type: 'explosion', x: cx, y: cy, radius: range, life: 45, maxLife: 45, color: 'rgba(155, 89, 182, 0.2)' });
                for (let k = 0; k < 20; k++) { const a = Math.random() * Math.PI * 2; const r = range * Math.sqrt(Math.random()); spawnParticle(cx + Math.cos(a) * r, cy + Math.sin(a) * r, '#8e44ad'); }
                // Affect player and allies
                const targetsToInvert = [tank, ...allies];
                for (const t of targetsToInvert) {
                    if (!t || combatTeamsMatch(t.team, enemy.team)) continue;
                    const ex = t.x + (t.w||0)/2, ey = t.y + (t.h||0)/2;
                    if (Math.hypot(ex - cx, ey - cy) <= range) {
                        t.invertedControls = 120;
                        t.confused = 120;
                        if (t === tank) t._immersionIlluminatFrame = window.frameCount || 0;
                    }
                }
                enemy.inversionUsed = (enemy.inversionUsed || 0) + 1;
                GameTerrain.activateIlluminatSuper(enemy);
                enemy.fireCooldown = 60;
            }

            // electric: charge ultimate when close to targets
            if (enemy.tankType === 'electric' && (!enemy.isUltimateActive) && (!enemy.ultimateCooldown || enemy.ultimateCooldown <= 0) && distToNearest < 280 && Math.random() < 0.035) {
                enemy.isUltimateActive = true;
                enemy.ultimateTimer = 60; // 1 second charge
                enemy.ultimateCooldown = 480; // 8s cooldown
                // Visual charge particles
                for (let k = 0; k < 30; k++) spawnParticle(enemy.x + enemy.w/2 + (Math.random()-0.5)*enemy.w*1.2, enemy.y + enemy.h/2 + (Math.random()-0.5)*enemy.h*1.2, '#00d4ff', 1);
                enemy.fireCooldown = 60;
            }

            if (enemy.tankType === 'ice' && (!enemy.isUltimateActive) && (!enemy.ultimateCooldown || enemy.ultimateCooldown <= 0) && distToNearest < 220 && Math.random() < 0.03) {
                enemy.isUltimateActive = true;
                enemy.ultimateTimer = 30;
                enemy.ultimateCooldown = 600;
                enemy.iceUltimate = true;
                for (let k = 0; k < 28; k++) spawnParticle(enemy.x + enemy.w/2 + (Math.random()-0.5)*enemy.w*1.1, enemy.y + enemy.h/2 + (Math.random()-0.5)*enemy.h*1.1, '#a8e6ff', 1);
                enemy.fireCooldown = 45;
            }

            if (enemy.egyptianSwarmActive === undefined) enemy.egyptianSwarmActive = false;
            if (enemy.egyptianSwarmTimer === undefined) enemy.egyptianSwarmTimer = 0;
            if (enemy.egyptianSwarmCooldown === undefined) enemy.egyptianSwarmCooldown = 0;
            if (enemy.egyptianSwarmActive) {
                enemy.egyptianSwarmTimer--;
                if (enemy.egyptianSwarmTimer <= 0) enemy.egyptianSwarmActive = false;
            }
            if (enemy.egyptianSwarmCooldown > 0) enemy.egyptianSwarmCooldown--;
            if (enemy.tankType === 'egyptian' && !enemy.egyptianSwarmActive && enemy.egyptianSwarmCooldown <= 0 && distToNearest < 420 && Math.random() < 0.025) {
                enemy.egyptianSwarmActive = true;
                enemy.egyptianSwarmTimer = 300;
                enemy.egyptianSwarmCooldown = 900;
                if (typeof createPharaohSwarm === 'function') createPharaohSwarm(enemy, 300);
                for (let k = 0; k < 18; k++) spawnParticle(enemy.x + enemy.w/2 + (Math.random()-0.5)*64, enemy.y + enemy.h/2 + (Math.random()-0.5)*64, '#111114', 0.75);
                enemy.fireCooldown = 60;
            }

            if (enemy.burovoyUltCooldown === undefined) enemy.burovoyUltCooldown = 0;
            if (enemy.burovoyUltCooldown > 0) enemy.burovoyUltCooldown--;
            if (enemy.tankType === 'burovoy' && !enemy.burovoyBurrowActive && enemy.burovoyUltCooldown <= 0 && distToNearest < 180 && Math.random() < 0.02) {
                if (typeof castBurovoyUltimate === 'function') castBurovoyUltimate(enemy);
                enemy.burovoyUltCooldown = 720;
                enemy.fireCooldown = Math.max(enemy.fireCooldown || 0, 45);
            }

            // Квант enemy ult: periodic overload wave — slows & damages player if nearby
            if (enemy.kvantUltCooldown === undefined) enemy.kvantUltCooldown = 240;
            if (enemy.kvantUltCooldown > 0) enemy.kvantUltCooldown--;
            if (enemy.tankType === 'kvant' && enemy.kvantUltCooldown <= 0 && distToNearest < 300 && Math.random() < 0.02) {
                const _kEx = enemy.x + enemy.w/2, _kEy = enemy.y + enemy.h/2;
                objects.push({ type: 'shockwave', x: _kEx, y: _kEy, radius: 10, speed: 18, life: 14, maxLife: 14, color: '#00e5ff' });
                if (typeof tank !== 'undefined' && tank.alive && !combatTeamsMatch(tank.team, enemy.team)) {
                    const _kTx = tank.x + tank.w/2, _kTy = tank.y + tank.h/2;
                    if (Math.hypot(_kTx - _kEx, _kTy - _kEy) <= 250) {
                        tank._kvantOverload = true;
                        tank._kvantOverloadTimer = 300;
                        if (!tank._kvantBaseSpeed) tank._kvantBaseSpeed = tank.speed;
                    }
                }
                for (let _kp = 0; _kp < 30; _kp++) {
                    const _pa = Math.random() * Math.PI * 2, _pd = Math.random() * 130;
                    if (typeof spawnParticle === 'function') spawnParticle(_kEx + Math.cos(_pa)*_pd, _kEy + Math.sin(_pa)*_pd, '#00e5ff', 0.8);
                }
                enemy.kvantUltCooldown = 480;
                enemy.fireCooldown = Math.max(enemy.fireCooldown || 0, 30);
            }

            // Roman reinforcements use the same placement and cooldown as the player.
            if (enemy.tankType === 'roman' && distToNearest < 380 && Math.random() < 0.025) {
                castRomanBanner(enemy, 'enemy');
            }

            // Medical: spawn healing zones when nearby allies need healing
            if (enemy.tankType === 'medical' && (!enemy.medicalZoneCooldown || enemy.medicalZoneCooldown <= 0) && distToNearest < 300 && Math.random() < 0.015) {
                // Find damaged allies nearby
                let hasHurtAlly = false;
                for (let ai = 0; ai < allies.length; ai++) {
                    const a = allies[ai];
                    if (!a || !a.alive) continue;
                    if (!combatTeamsMatch(a.team, enemy.team)) continue;
                    const aDistance = Math.hypot((a.x + a.w/2) - (enemy.x + enemy.w/2), (a.y + a.h/2) - (enemy.y + enemy.h/2));
                    if (aDistance < 250 && (a.hp || 300) < (a.maxHp || 300)) {
                        hasHurtAlly = true;
                        break;
                    }
                }
                if (hasHurtAlly || Math.random() < 0.5) { // 50% chance to cast even without nearby hurt
                    if (typeof medicalZones === 'undefined') medicalZones = [];
                    medicalZones.push({
                        x: enemy.x + enemy.w / 2,
                        y: enemy.y + enemy.h / 2,
                        radius: 150,
                        life: 300,  // 5 seconds
                        maxLife: 300,
                        healRate: 1.5,
                        team: enemy.team, sourceUnit: enemy
                    });
                    enemy.medicalZoneCooldown = 720; // 12 second cooldown
                    enemy.fireCooldown = 60;
                }
            }

            // Mine tank: periodically place a mine at current position while moving
            if (enemy.tankType === 'mine') {
                if (enemy.mineCooldown > 0) enemy.mineCooldown--;
                if ((!enemy.mineCooldown || enemy.mineCooldown <= 0) && distToNearest < 400 && Math.random() < 0.025) {
                    if (typeof mines === 'undefined') mines = [];
                    const mineX = enemy.x + enemy.w / 2, mineY = enemy.y + enemy.h / 2;
                    if (canPlaceMineAt(mineX, mineY, 18)) {
                        mines.push({ x: mineX, y: mineY, radius: 18, team: enemy.team, sourceUnit: enemy, damage: 150 });
                        enemy.mineCooldown = 120; // 2s cooldown between mines
                        enemy.fireCooldown = 30;  // Brief pause before logic re-evaluates
                    }
                }
            }

            // Buratino fires the same three-wave ultimate as the player.
            if (enemy.tankType === 'buratino' && (!enemy.barrageCooldown || enemy.barrageCooldown <= 0)
                && distToNearest < 420 && Math.random() < 0.02) {
                createBuratinoBarrage(enemy, true);
                enemy.barrageCooldown = 900;
                enemy.fireCooldown = Math.max(enemy.fireCooldown || 0, getTankShotCooldown('buratino'));
            }

            // Musical: sound ricochet when surrounded
            if (enemy.tankType === 'musical') {
                if (enemy.soundRicochetCooldown > 0) enemy.soundRicochetCooldown--;
                if ((!enemy.soundRicochetCooldown || enemy.soundRicochetCooldown <= 0) && distToNearest < 350 && Math.random() < 0.015) {
                    const tankCenterX = enemy.x + enemy.w / 2;
                    const tankCenterY = enemy.y + enemy.h / 2;
                    // 8 projectiles in all directions
                    for (let i = 0; i < 8; i++) {
                        const angle = (Math.PI * 2 / 8) * i;
                        const speed = 5;
                        if (typeof musicalSoundWaves === 'undefined') musicalSoundWaves = [];
                        musicalSoundWaves.push({
                            x: tankCenterX,
                            y: tankCenterY,
                            vx: Math.cos(angle) * speed,
                            vy: Math.sin(angle) * speed,
                            radius: 6,
                            life: 300,
                            maxLife: 300,
                            team: enemy.team, sourceUnit: enemy,
                            damage: 75,
                            bounces: 0,
                            maxBounces: 8
                        });
                    }
                    enemy.soundRicochetCooldown = 1200;
                    enemy.fireCooldown = 60;
                }
            }


            // Robot: spawn combat drones when close to targets
            if (enemy.tankType === 'robot' && (!enemy.robotDroneCooldown || enemy.robotDroneCooldown <= 0) && distToNearest < 350 && Math.random() < 0.03) {
                // Spawn 3 drones in triangle formation around robot
                const baseAngle = Math.random() * Math.PI * 2;
                for (let d = 0; d < 3; d++) {
                    const angle = baseAngle + (d * Math.PI * 2 / 3);
                    const droneX = enemy.x + enemy.w/2 + Math.cos(angle) * 50;
                    const droneY = enemy.y + enemy.h/2 + Math.sin(angle) * 50;
                    if (typeof enemyDrones === 'undefined') enemyDrones = [];
                    enemyDrones.push({
                        x: droneX, y: droneY, w: 24, h: 24,
                        speed: 2.5,
                        hp: 150, maxHp: 150,
                        life: 600, maxLife: 600,
                        fireCooldown: 0, turretAngle: 0, wanderAngle: Math.random() * Math.PI * 2,
                        alive: true,
                        team: enemy.team, sourceUnit: enemy,
                        owner: enemy, commander: enemy,
                        isEnemyDrone: true
                    });
                }
                enemy.robotDroneCooldown = 600; // 10 second cooldown
                enemy.fireCooldown = 60;
            }

        } catch (errAbility) { /* ignore ability errors for AI */ }
        }

        // imitator bot: periodically transform into a random tank type for 6 seconds
        if (enemy.originalTankType === 'imitator' || enemy.tankType === 'imitator') {
            // Initialize imitator state flags if missing
            if (enemy.imitatorActive === undefined) enemy.imitatorActive = false;
            if (enemy.imitatorTimer === undefined) enemy.imitatorTimer = 0;
            if (enemy.originalTankType === undefined) enemy.originalTankType = 'imitator';

            if (!enemy.imitatorActive && Math.random() < 0.004) {
                // Find nearest tank (player or other enemy) to copy its type
                const ex = enemy.x + enemy.w / 2;
                const ey = enemy.y + enemy.h / 2;
                let nearestType = null;
                let nearestDist = Infinity;
                // Check player
                if (tank && tank.alive !== false && GameTerrain.canSee(enemy, tank, objects)) {
                    const d = Math.hypot((tank.x + tank.w/2) - ex, (tank.y + tank.h/2) - ey);
                    if (d < nearestDist) { nearestDist = d; nearestType = tankType || 'normal'; }
                }
                // Check other enemies
                for (const other of enemies) {
                    if (other === enemy || !other || other.alive === false || !GameTerrain.canSee(enemy, other, objects)) continue;
                    const d = Math.hypot((other.x + other.w/2) - ex, (other.y + other.h/2) - ey);
                    if (d < nearestDist) { nearestDist = d; nearestType = other.tankType || 'normal'; }
                }
                // Don't copy imitator, dummy, or boss_dummy — but mirror is allowed
                const validTypes = ['normal','ice','fire','buratino','toxic','plasma','musical','illuminat','mirror','egyptian','machinegun','waterjet','buckshot','electric','burovoy','robot','medical','mine','roman','pyro','time','spartan','air','kamikaze','mechDiy','mechShield','mechRocket'];
                let copiedType = (nearestType && validTypes.includes(nearestType)) ? nearestType : 'normal';
                enemy.originalTankType = 'imitator';
                enemy.imitatorActive = true;
                enemy.imitatorTimer = 360;
                enemy.tankType = copiedType;
                const newMaxHp = (typeof tankMaxHpByType !== 'undefined' && tankMaxHpByType[copiedType]) || window.mechMaxHpByType?.[copiedType] || 300;
                enemy.hp = Math.min(enemy.hp, newMaxHp);
                // Initialize mech energy when copying mechs
                if (copiedType === 'mechDiy') {
                    enemy.mechMaxEnergy = 110;
                    enemy.mechEnergy = 110;
                    enemy.mechBurstShots = 0;
                    enemy.mechBurstDelay = 0;
                    enemy.mechBurstCannon = 0;
                } else if (copiedType === 'mechShield') {
                    enemy.mechMaxEnergy = 130;
                    enemy.mechEnergy = 130;
                    enemy.mechShieldActive = true;
                    enemy.mechShieldHP = 300;
                    enemy.mechShieldMaxHP = 300;
                    enemy.mechShieldDamagePercent = 0;
                }
            }
            if (enemy.imitatorActive) {
                enemy.imitatorTimer--;
                if (enemy.imitatorTimer <= 0) {
                    enemy.imitatorActive = false;
                    enemy.tankType = 'imitator';
                }
            }
        }

        // mechDiy: per-frame burst processing; power updates before paralysis handling.
        if (enemy.tankType === 'mechDiy') {
            
            // Mech burst attack AI (when paralysis not active)
            if (!enemy.paralyzed) {
                const mechDiyBurstMin = 20;
                if ((enemy.mechBurstShots || 0) === 0 && (enemy.mechBurstCooldown || 0) <= 0 && (enemy.mechEnergy || 0) >= mechDiyBurstMin) {
                    // Decide to fire burst
                    if (Math.random() < 0.02) { // 2% chance per frame to initiate burst
                        enemy.mechEnergy -= 20;
                        enemy.mechBurstShots = 3;
                        enemy.mechBurstDelay = 0;
                        enemy.mechBurstCannon = 0;
                        enemy.mechBurstCooldown = 60; // 1 second cooldown
                    }
                }
            }
            
            // Decrease burst cooldown
            if ((enemy.mechBurstCooldown || 0) > 0) {
                enemy.mechBurstCooldown--;
            }
            
            // Process queued burst shots
            if ((enemy.mechBurstShots || 0) > 0) {
                if ((enemy.mechBurstDelay || 0) <= 0) {
                    const _bc = (enemy.mechBurstCannon || 0) % 2;
                    const _pX = Math.cos(enemy.turretAngle + Math.PI / 2);
                    const _pY = Math.sin(enemy.turretAngle + Math.PI / 2);
                    const _off = (_bc === 0 ? 1 : -1) * 5;
                    bullets.push({
                        x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 22 + _pX * _off,
                        y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 22 + _pY * _off,
                        w: 10, h: 10,
                        vx: Math.cos(enemy.turretAngle) * 10,
                        vy: Math.sin(enemy.turretAngle) * 10,
                        life: 80, owner: 'enemy', team: enemy.team, sourceUnit: enemy,
                        type: 'mechDiy', damage: 40
                    });
                    enemy.mechBurstShots--;
                    enemy.mechBurstCannon = (_bc + 1) % 2;
                    enemy.mechBurstDelay = 25;
                } else {
                    enemy.mechBurstDelay--;
                }
            }
        }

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

        // Mirror: proactive shield activation (outside try/catch so errors are visible)
        if (enemy.tankType === 'mirror' && !enemy.mirrorShieldActive && enemy.mirrorShieldCooldown <= 0) {
            const ex = enemy.x + enemy.w / 2;
            const ey = enemy.y + enemy.h / 2;
            for (const bb of bullets) {
                if (combatTeamsMatch(bb.team, enemy.team)) continue;
                const dist = Math.hypot(bb.x - ex, bb.y - ey);
                if (dist < 400) {
                    const dot = bb.vx * (ex - bb.x) + bb.vy * (ey - bb.y);
                    if (dot > 0) {
                        enemy.mirrorShieldActive = true;
                        enemy.mirrorShieldTimer = 120;
                        enemy.mirrorShieldCooldown = 60 * 14;
                        break;
                    }
                }
            }
        }

        // Двигаться к цели с помощью навигационной сетки (A*). Если путь не найден — падаем обратно на прежнюю эвристику.
        const mdx = (nearest.x + (nearest.w||0)/2) - (enemy.x + enemy.w/2);
        const mdy = (nearest.y + (nearest.h||0)/2) - (enemy.y + enemy.h/2);
        const mdist = Math.hypot(mdx, mdy);
        if (mdist > 0) {
            const targetCx = nearest.x + (nearest.w||0)/2;
            const targetCy = nearest.y + (nearest.h||0)/2;
            const tryDist = GameTerrain.movementSpeed(enemy.speed, enemy); // per-tick movement distance

            // Burrowed burovoy phases through walls — skip A* and move in straight line
            if (enemy.tankType === 'burovoy' && enemy.burovoyBurrowActive) {
                const burrowAng = Math.atan2(mdy, mdx);
                enemy.baseAngle = burrowAng;
                enemy.turretAngle = burrowAng;
                enemy.path = [];
                enemy.x += Math.cos(burrowAng) * tryDist;
                enemy.y += Math.sin(burrowAng) * tryDist;
                // Keep within world bounds
                enemy.x = Math.max(0, Math.min(worldWidth - enemy.w, enemy.x));
                enemy.y = Math.max(0, Math.min(worldHeight - enemy.h, enemy.y));
                continue;
            }

            // Построим/обновим путь при необходимости
            if (!enemy.path || !enemy.path.length || (enemy.pathRecalc || 0) <= 0) {
                // Throttle A* calls
                if (globalPathBudget > allyPathReserve) {
                    globalPathBudget--;
                    const sx = enemy.x + enemy.w/2, sy = enemy.y + enemy.h/2;
                    // Always track player's current position, no prediction
                    let pathTargetX = targetCx, pathTargetY = targetCy;
                    const newPath = findPath(sx, sy, pathTargetX, pathTargetY);
                    if (newPath && newPath.length) {
                        enemy.path = newPath;
                        enemy.pathIndex = 0;
                        // Elite AI recalculates path faster to keep up with player movement
                        const recalcDelay = (currentMode === 'onevsall') ? 60 : 30;
                        enemy.pathRecalc = recalcDelay + Math.floor(Math.random() * 6);
                    } else {
                        enemy.path = [];
                        enemy.pathIndex = 0;
                        enemy.pathRecalc = 15;
                    }
                } else {
                    enemy.pathRecalc = 1 + Math.floor(Math.random() * 2);
                }
            } else {
                enemy.pathRecalc--;
            }

            // Если есть путь — следуем по waypoints
            // Dodge was already checked at the top of the loop
            if (enemy.path && enemy.path.length) {
                const wp = enemy.path[Math.min(enemy.pathIndex, enemy.path.length - 1)];
                const cx = enemy.x + enemy.w/2, cy = enemy.y + enemy.h/2;
                const toWpX = wp.x - cx, toWpY = wp.y - cy;
                const distToWp = Math.hypot(toWpX, toWpY);
                let ang = Math.atan2(toWpY, toWpX);
                const originalAng = ang; // Store intended direction
                if (invertAI) ang += Math.PI;

                let moveDist = Math.min(tryDist, distToWp);
                const steering = steerAroundObstacles(enemy, ang, moveDist);
                ang = steering.angle;
                moveDist = steering.dist;
                // If direct path to waypoint is blocked, attempt local sidestep avoidance
                if (!pathClearFor(enemy, ang, moveDist) && !invertAI) { // Don't block inversion escape if pathblocked (actually inversion just goes backwards so it might go into wall)
                    const sideAngles = [
                        ang + Math.PI/6, ang - Math.PI/6,
                        ang + Math.PI/4, ang - Math.PI/4,
                        ang + Math.PI/2, ang - Math.PI/2,
                        ang + Math.PI*2/3, ang - Math.PI*2/3,
                        ang + Math.PI*3/4, ang - Math.PI*3/4
                    ];
                    let avoided = false;
                    for (const a of sideAngles) {
                        if (moveSmallSteps(enemy, a, moveDist * 0.9)) { 
                            enemy.baseAngle = invertAI ? a - Math.PI : a; 
                            avoided = true; break; 
                        }
                    }
                    if (avoided) continue;
                    // unable to sidestep — force path recalculation next tick
                    enemy.pathRecalc = 0;
                }
                let movedAlongPath = false;
                // Попробуем основной шаг, затем уменьшенные фракции, чтобы пролезть в узких местах
                const fracs = [1, 0.8, 0.5];
                for (const f of fracs) {
                    if (moveSmallSteps(enemy, ang, moveDist * f)) {
                        movedAlongPath = true;
                        // Use original intended angle for baseAngle so it looks like reverse driving
                        enemy.baseAngle = invertAI ? ang - Math.PI : ang;
                        enemy.stuckCount = 0;
                        break;
                    }
                }
                if (movedAlongPath) {
                    if (distToWp < navCell * 0.6 || distToWp < moveDist * 1.2) {
                         if (!invertAI) enemy.pathIndex++; // Only advance path if moving towards it
                    }
                } else {
                    enemy.stuckCount = (enemy.stuckCount || 0) + 1;
                    // если не можем двигаться к точке — форсируем пересчёт пути
                    if (enemy.stuckCount > 2) enemy.pathRecalc = 0;
                }
            } else {
                // fallback: старая эвристика (локальные сэмплы углов)
                let faceAng = Math.atan2(mdy, mdx);
                // initial guess for movement
                let moveAng = faceAng + (invertAI ? Math.PI : 0);
                enemy.baseAngle = faceAng; 

                let desiredAng = moveAng;
                let fallbackDist = tryDist;
                const steer = steerAroundObstacles(enemy, desiredAng, fallbackDist);
                desiredAng = steer.angle;
                fallbackDist = steer.dist;
                // Попытка сделать малые шаги в желаемом направлении
                let moved = false;
                if (moveSmallSteps(enemy, desiredAng, fallbackDist)) {
                    moved = true;
                    enemy.baseAngle = invertAI ? desiredAng - Math.PI : desiredAng; 
                    enemy.stuckCount = 0;
                } else {
                    const MAX_STEPS = MAX_STEPS_FALLBACK;
                    const ANG_STEP = (Math.PI * 2) / MAX_STEPS;
                    for (let s = 1; s <= MAX_STEPS && !moved; s++) {
                        const sign = (s % 2 === 0) ? 1 : -1;
                        const mag = Math.ceil(s / 2);
                        const ang = desiredAng + sign * mag * ANG_STEP;
                        if (moveSmallSteps(enemy, ang, fallbackDist)) {
                            moved = true; 
                            enemy.baseAngle = invertAI ? ang - Math.PI : ang; 
                            enemy.stuckCount = 0; 
                            break;
                        } else if (SHOW_AI_DEBUG) {
                            const px1 = enemy.x + enemy.w/2; const py1 = enemy.y + enemy.h/2;
                            const px2 = px1 + Math.cos(ang) * fallbackDist * 4;
                            const py2 = py1 + Math.sin(ang) * fallbackDist * 4;
                            debugLines.push({ x1: px1, y1: py1, x2: px2, y2: py2, color: 'orange', width: 1 });
                        }
                    }
                }
                if (!moved) {
                    enemy.stuckCount = (enemy.stuckCount || 0) + 1;
                    const sidesteps = [desiredAng + Math.PI/2, desiredAng - Math.PI/2, desiredAng + Math.PI*0.6, desiredAng - Math.PI*0.6];
                    for (const ang of sidesteps) {
                        if (moveSmallSteps(enemy, ang, tryDist)) { 
                             moved = true; 
                             enemy.baseAngle = invertAI ? ang - Math.PI : ang; // approximate facing
                             enemy.stuckCount = 0; 
                             break; 
                        }
                        else if (SHOW_AI_DEBUG) { const px1 = enemy.x + enemy.w/2; const py1 = enemy.y + enemy.h/2; const px2 = px1 + Math.cos(ang) * tryDist * 4; const py2 = py1 + Math.sin(ang) * tryDist * 4; debugLines.push({ x1: px1, y1: py1, x2: px2, y2: py2, color: 'aqua', width: 1 }); }
                    }
                    if (!moved && enemy.stuckCount > 4) {
                        const newAng = desiredAng + Math.PI + (Math.random() - 0.5) * Math.PI/2;
                        if (moveSmallSteps(enemy, newAng, tryDist * 1.2)) { 
                             moved = true; 
                             enemy.baseAngle = invertAI ? newAng - Math.PI : newAng;
                             enemy.stuckCount = 0; 
                        }
                    }
                    if (!moved) { 
                        // desperation backup
                        const retreatAng = enemy.baseAngle; 
                        enemy.x -= Math.cos(retreatAng) * GameTerrain.movementSpeed(enemy.speed, enemy) * 0.25;
                        enemy.y -= Math.sin(retreatAng) * GameTerrain.movementSpeed(enemy.speed, enemy) * 0.25;
                    }
                }
            }
        }

        // (Толкание ящиков теперь обрабатывается внутри moveSmallSteps при необходимости)
        // Prevent enemy bots overlapping: apply small separation from same-team enemies
        (function applyEnemySeparation(enemy) {
            const minCenterDist = Math.max(enemy.w || 38, enemy.h || 38) * 0.9;
            let sepX = 0, sepY = 0, count = 0;
            for (const other of enemies) {
                if (other === enemy || !other || !other.alive) continue;
                // Only separate from same-team enemies (adjust if you want cross-team separation)
                if (!combatTeamsMatch(other.team, enemy.team)) continue;
                const dx = enemy.x - other.x;
                const dy = enemy.y - other.y;
                const dist = Math.hypot(dx, dy);
                const desired = ((enemy.w || 38) + (other.w || 38)) / 2 + 2;
                if (dist === 0) {
                    // exactly same position: random small nudge
                    sepX += (Math.random() - 0.5) * 8;
                    sepY += (Math.random() - 0.5) * 8;
                    count++;
                } else if (dist < desired) {
                    const overlap = desired - dist;
                    sepX += (dx / dist) * overlap;
                    sepY += (dy / dist) * overlap;
                    count++;
                }
            }
            if (count > 0) {
                sepX /= count; sepY /= count;
                const pushFactor = 0.5; // fraction to apply per tick
                const newX = enemy.x + sepX * pushFactor;
                const newY = enemy.y + sepY * pushFactor;
                // Verify we don't push into a wall/object — if safe, apply; otherwise try a safe small step
                const rect = { x: newX, y: newY, w: enemy.w, h: enemy.h };
                let collides = false;
                for (const o of objects) { if (checkRectCollision(rect, o)) { collides = true; break; } }
                if (!collides && newX >= 0 && newY >= 0 && newX + enemy.w <= worldWidth && newY + enemy.h <= worldHeight) {
                    enemy.x = newX; enemy.y = newY;
                } else {
                    // fallback: try to step safely along separation angle
                    const ang = Math.atan2(sepY, sepX);
                    moveSmallSteps(enemy, ang, Math.max(4, Math.hypot(sepX, sepY) * 0.6));
                }
            }
        })(enemy);

        // Стрелять по ближайшей цели; если цель враждебна (другая команда), стрелять чаще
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
            } else if (enemyDisarmed) {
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

        const mgShootProb = (tt === 'machinegun' || tt === 'waterjet') ? 1.0 : (tt === 'myasnoy') ? 0.55 : shootProb;
        const burovoyTargetClose = tt === 'burovoy' && !enemy.burovoyBurrowActive && nearest && Math.hypot(
            (nearest.x + (nearest.w || 0) / 2) - (enemy.x + enemy.w / 2),
            (nearest.y + (nearest.h || 0) / 2) - (enemy.y + enemy.h / 2)
        ) <= 92;
        if (tt === 'burovoy' && typeof updateBurovoyDrillAttack === 'function') {
            updateBurovoyDrillAttack(enemy, burovoyTargetClose && !enemy.overheated && !enemyDisarmed, { damagePerSecond: 40 });
            enemy.fireCooldown = 0;
        }
        if (tt !== 'burovoy' && tt !== 'mechDiy' && !(tt === 'waterjet' && enemy.waterjetActive) && enemy.fireCooldown <= 0 && Math.random() < mgShootProb && !enemy.overheated && !enemyDisarmed) {
            // No extra heat here — heat is managed per-frame above based on fireCooldown state

            let b = null;
            if (tt === 'plasma') {
                b = { x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 25, y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 25, w:10, h:10, vx:Math.cos(enemy.turretAngle)*8, vy:Math.sin(enemy.turretAngle)*8, life:219, owner:'enemy', team: enemy.team, sourceUnit: enemy, type:'plasma', damage:350, piercing:true };
            } else if (tt === 'toxic') {
                b = { x: enemy.x + enemy.w/2 + Math.cos(enemy.turretAngle) * 25, y: enemy.y + enemy.h/2 + Math.sin(enemy.turretAngle) * 25, w:6, h:6, vx:Math.cos(enemy.turretAngle)*7, vy:Math.sin(enemy.turretAngle)*7, life:500, owner:'enemy', team: enemy.team, sourceUnit: enemy, type:'toxic', explodeTimer:45, spawned:5 };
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
            } else if (tt === 'mine') {
                // Mine tank does not fire bullets — mines are placed via the ability block above
                b = null;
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
        if (ally.tankType === 'buratino' && ally.barrageCooldown > 0) ally.barrageCooldown--;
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
        if (tryDodgeIncoming(ally)) continue;
        // If in artillery mode, countdown and skip normal AI movement/actions
        if (ally.artilleryMode) {
            ally.artilleryTimer = (ally.artilleryTimer || 0) - 1;
            if (ally.artilleryTimer <= 0) ally.artilleryMode = false;
            continue;
        }
        if (ally.isUltimateActive) {
            ally.ultimateTimer = (ally.ultimateTimer || 0) - 1;
            if (ally.ultimateTimer <= 0) {
                ally.isUltimateActive = false;
                const cx = ally.x + ally.w/2;
                const cy = ally.y + ally.h/2;
                if (ally.iceUltimate && typeof createIceNova === 'function') {
                    createIceNova(cx, cy, 220, ally.team);
                    for (let p = 0; p < 40; p++) spawnParticle(cx + (Math.random()-0.5)*120, cy + (Math.random()-0.5)*120, '#d6f4ff', 0.9);
                }
                ally.iceUltimate = false;
            }
            if (ally.ultimateCooldown > 0) ally.ultimateCooldown--;
            continue;
        }
        if (ally.ultimateCooldown > 0) ally.ultimateCooldown--;
        const targets = filterTargetsByVision(ally, [...enemies.filter(e => e && e.alive), ...allies.filter(a => a && a !== ally && a.alive),
            ...enemyDrones.filter(d => d && d.alive && d.romanSummon !== 'banner'), ...playerDrones.filter(d => d && d.alive && d.romanSummon !== 'banner'), ...illusions.filter(i => i.life > 0)]);
        if (targets.length === 0) {
            if (ally.tankType === 'burovoy' && typeof updateBurovoyDrillAttack === 'function') {
                updateBurovoyDrillAttack(ally, false, { damagePerSecond: 40 });
            }
            if ((ally.sandBlindTimer || 0) > 0) {
                ally.turretAngle += (Math.random() - 0.5) * 0.16;
                ally.fireCooldown = Math.max(ally.fireCooldown || 0, 10);
            }
            if (['night', 'steppe', 'mushroom'].includes(GameTerrain.current())) {
                ally.searchAngle = (ally.searchAngle || ally.baseAngle || 0) + (Math.random() - 0.5) * 0.08;
                if (!moveSmallSteps(ally, ally.searchAngle, GameTerrain.movementSpeed(ally.speed, ally) * 0.6)) ally.searchAngle += Math.PI / 2;
                ally.baseAngle = ally.searchAngle;
                ally.path = []; ally.pathIndex = 0;
            }
            continue;
        }
        let nearest = targets[0];
        let nd = Math.hypot((nearest.x + (nearest.w||0)/2) - (ally.x + ally.w/2), (nearest.y + (nearest.h||0)/2) - (ally.y + ally.h/2));
        for (const t of targets) {
            const d = Math.hypot((t.x + (t.w||0)/2) - (ally.x + ally.w/2), (t.y + (t.h||0)/2) - (ally.y + ally.h/2));
            if (d < nd) { nearest = t; nd = d; }
        }
        // Aim turret at nearest enemy
        if (ally.confused > 0) {
            ally.turretAngle += (Math.random() - 0.5) * 1.2;
            ally.confused--;
        } else if (ally.disoriented > 0 || (ally.invertedControls && ally.invertedControls > 0)) {
            ally.turretAngle = Math.atan2(ally.y - nearest.y, ally.x - nearest.x); // shoot backwards
            if (ally.disoriented > 0) ally.disoriented--;
            if (ally.invertedControls && ally.invertedControls > 0) ally.invertedControls--;
        } else {
            ally.turretAngle = Math.atan2(nearest.y - ally.y, nearest.x - ally.x);
        }
        // If a box is blocking the path, override turret to break it
        if (ally._blockingBox && ally._blockingBoxTimer > 0) {
            const bb = ally._blockingBox;
            if (objects.indexOf(bb) !== -1) {
                const bcx = bb.x + bb.w/2, bcy = bb.y + bb.h/2;
                ally.turretAngle = Math.atan2(bcy - (ally.y + ally.h/2), bcx - (ally.x + ally.w/2));
                ally._blockingBoxTimer--;
            } else {
                delete ally._blockingBox;
                ally._blockingBoxTimer = 0;
            }
        }
        if (ally.confused > 0) {
            ally.turretAngle += (Math.random() - 0.5) * 0.5;
            ally.confused--;
        }

        if (tryBotKamikazeDash(ally, nearest)) continue;
        if (ally.tankType === 'toxic' && !ally.megaGasUsed && nd < 330 && Math.random() < 0.03) {
            activateToxicWave(ally, 'ally');
        }
        if (ally.tankType === 'buratino' && (!ally.barrageCooldown || ally.barrageCooldown <= 0)
            && nd < 420 && Math.random() < 0.02) {
            createBuratinoBarrage(ally, true);
            ally.barrageCooldown = 900;
            ally.fireCooldown = Math.max(ally.fireCooldown || 0, getTankShotCooldown('buratino'));
        }

        // Lazy-init mirror shield for allies
        if (ally.mirrorShieldActive === undefined) ally.mirrorShieldActive = false;
        if (ally.mirrorShieldTimer === undefined) ally.mirrorShieldTimer = 0;
        if (ally.mirrorShieldCooldown === undefined) ally.mirrorShieldCooldown = 0;
        // Tick mirror shield for ally
        if (ally.mirrorShieldActive) {
            ally.mirrorShieldTimer--;
            if (ally.mirrorShieldTimer <= 0) ally.mirrorShieldActive = false;
        }
        if (ally.mirrorShieldCooldown > 0) ally.mirrorShieldCooldown--;
        // Activate mirror shield for ally when incoming bullet detected
        if (ally.tankType === 'mirror' && !ally.mirrorShieldActive && ally.mirrorShieldCooldown <= 0) {
            const ax = ally.x + ally.w / 2, ay = ally.y + ally.h / 2;
            let threat = false;
            for (const b of bullets) {
                if (combatTeamsMatch(b.team, ally.team)) continue;
                if (Math.hypot(b.x - ax, b.y - ay) < 350) {
                    const dot = b.vx * (ax - b.x) + b.vy * (ay - b.y);
                    if (dot > 0) { threat = true; break; }
                }
            }
            if (threat || Math.random() < 0.005) {
                ally.mirrorShieldActive = true;
                ally.mirrorShieldTimer = 120;
                ally.mirrorShieldCooldown = 60 * 14;
            }
        }

        if (ally.tankType === 'roman' && nd < 380 && Math.random() < 0.025) {
            castRomanBanner(ally, 'ally');
        }

        if (ally.tankType === 'ice' && !ally.isUltimateActive && (!ally.ultimateCooldown || ally.ultimateCooldown <= 0) && nd < 220 && Math.random() < 0.03) {
            ally.isUltimateActive = true;
            ally.ultimateTimer = 30;
            ally.ultimateCooldown = 600;
            ally.iceUltimate = true;
            for (let k = 0; k < 28; k++) spawnParticle(ally.x + ally.w/2 + (Math.random()-0.5)*ally.w*1.1, ally.y + ally.h/2 + (Math.random()-0.5)*ally.h*1.1, '#a8e6ff', 1);
            ally.fireCooldown = 45;
        }

        if (ally.egyptianSwarmActive === undefined) ally.egyptianSwarmActive = false;
        if (ally.egyptianSwarmTimer === undefined) ally.egyptianSwarmTimer = 0;
        if (ally.egyptianSwarmCooldown === undefined) ally.egyptianSwarmCooldown = 0;
        if (ally.egyptianSwarmActive) {
            ally.egyptianSwarmTimer--;
            if (ally.egyptianSwarmTimer <= 0) ally.egyptianSwarmActive = false;
        }
        if (ally.egyptianSwarmCooldown > 0) ally.egyptianSwarmCooldown--;
        if (ally.tankType === 'egyptian' && !ally.egyptianSwarmActive && ally.egyptianSwarmCooldown <= 0 && nd < 420 && Math.random() < 0.025) {
            ally.egyptianSwarmActive = true;
            ally.egyptianSwarmTimer = 300;
            ally.egyptianSwarmCooldown = 900;
            if (typeof createPharaohSwarm === 'function') createPharaohSwarm(ally, 300);
            for (let k = 0; k < 18; k++) spawnParticle(ally.x + ally.w/2 + (Math.random()-0.5)*64, ally.y + ally.h/2 + (Math.random()-0.5)*64, '#111114', 0.75);
            ally.fireCooldown = 60;
        }

        if (ally.burovoyUltCooldown === undefined) ally.burovoyUltCooldown = 0;
        if (ally.burovoyUltCooldown > 0) ally.burovoyUltCooldown--;
        if (ally.tankType === 'burovoy' && !ally.burovoyBurrowActive && ally.burovoyUltCooldown <= 0 && nd < 180 && Math.random() < 0.02) {
            if (typeof castBurovoyUltimate === 'function') castBurovoyUltimate(ally);
            ally.burovoyUltCooldown = 720;
            ally.fireCooldown = Math.max(ally.fireCooldown || 0, 45);
        }

        // Квант ally ult: periodic overload wave — slows & debuffs nearby enemies
        if (ally.kvantUltCooldown === undefined) ally.kvantUltCooldown = 240;
        if (ally.kvantUltCooldown > 0) ally.kvantUltCooldown--;
        if (ally.tankType === 'kvant' && ally.kvantUltCooldown <= 0 && nd < 300 && Math.random() < 0.02) {
            const _kAx = ally.x + ally.w/2, _kAy = ally.y + ally.h/2;
            objects.push({ type: 'shockwave', x: _kAx, y: _kAy, radius: 10, speed: 18, life: 14, maxLife: 14, color: '#00e5ff' });
            for (let _kei = 0; _kei < enemies.length; _kei++) {
                const _ke = enemies[_kei];
                if (!_ke || !_ke.alive) continue;
                if (Math.hypot((_ke.x + _ke.w/2) - _kAx, (_ke.y + _ke.h/2) - _kAy) <= 250) {
                    _ke._kvantOverload = true;
                    _ke._kvantOverloadTimer = 300;
                    if (!_ke._kvantBaseSpeed) _ke._kvantBaseSpeed = _ke.speed;
                }
            }
            for (let _kp = 0; _kp < 30; _kp++) {
                const _pa = Math.random() * Math.PI * 2, _pd = Math.random() * 130;
                if (typeof spawnParticle === 'function') spawnParticle(_kAx + Math.cos(_pa)*_pd, _kAy + Math.sin(_pa)*_pd, '#00e5ff', 0.8);
            }
            ally.kvantUltCooldown = 480;
        }

        // Movement towards nearest enemy (reuse enemy logic: pathfinding then small-step fallback)
        // If disoriented or inverted, invert movement direction for allies
        const invertAlly = (ally.disoriented > 0) || (ally.invertedControls && ally.invertedControls > 0);
        const mdx = (nearest.x + (nearest.w||0)/2) - (ally.x + ally.w/2);
        const mdy = (nearest.y + (nearest.h||0)/2) - (ally.y + ally.h/2);
        const mdist = Math.hypot(mdx, mdy);
        if (mdist > 0) {
            const targetCx = nearest.x + (nearest.w||0)/2;
            const targetCy = nearest.y + (nearest.h||0)/2;
            const tryDist = GameTerrain.movementSpeed(ally.speed, ally);

            if (!ally.path || !ally.path.length || (ally.pathRecalc || 0) <= 0) {
                if (globalPathBudget > 0) {
                    globalPathBudget--;
                    const sx = ally.x + ally.w/2, sy = ally.y + ally.h/2;
                    const newPath = findPath(sx, sy, targetCx, targetCy);
                    if (newPath && newPath.length) {
                        ally.path = newPath; ally.pathIndex = 0; ally.pathRecalc = 20;
                    } else { ally.path = []; ally.pathIndex = 0; ally.pathRecalc = 10; }
                } else {
                    ally.pathRecalc = 1;
                }
            } else ally.pathRecalc--;

            // Dodge was already checked at the top of the loop
            if (ally.path && ally.path.length) {
                const wp = ally.path[Math.min(ally.pathIndex, ally.path.length - 1)];
                const cx = ally.x + ally.w/2, cy = ally.y + ally.h/2;
                const toWpX = wp.x - cx, toWpY = wp.y - cy;
                const distToWp = Math.hypot(toWpX, toWpY);
                let faceAng = Math.atan2(toWpY, toWpX);
                let moveAng = faceAng + (invertAlly ? Math.PI : 0);

                let moveDist = Math.min(tryDist, distToWp);
                const steering = steerAroundObstacles(ally, moveAng, moveDist);
                moveAng = steering.angle; 
                moveDist = steering.dist;
                    // Local avoidance: if blocked, try sidesteps before forcing path recalculation
                    if (!pathClearFor(ally, moveAng, moveDist)) {
                        const sideAngles = [
                            moveAng + Math.PI/6, moveAng - Math.PI/6,
                            moveAng + Math.PI/4, moveAng - Math.PI/4,
                            moveAng + Math.PI/2, moveAng - Math.PI/2,
                            moveAng + Math.PI*2/3, moveAng - Math.PI*2/3,
                            moveAng + Math.PI*3/4, moveAng - Math.PI*3/4
                        ];
                        let avoided = false;
                        for (const a of sideAngles) {
                            if (moveSmallSteps(ally, a, moveDist * 0.9)) { 
                                ally.baseAngle = invertAlly ? a - Math.PI : a; 
                                avoided = true; 
                                break; 
                            }
                        }
                        if (avoided) continue;
                        ally.pathRecalc = 0;
                    }
                let movedAlongPath = false;
                const fracs = [1, 0.8, 0.5];
                for (const f of fracs) {
                    if (moveSmallSteps(ally, moveAng, moveDist * f)) { 
                        movedAlongPath = true; 
                        ally.baseAngle = invertAlly ? moveAng - Math.PI : moveAng; 
                        ally.stuckCount = 0; 
                        break; 
                    }
                }
                if (movedAlongPath) {
                    if (distToWp < navCell * 0.6 || distToWp < moveDist * 1.2) ally.pathIndex++;
                } else { ally.stuckCount = (ally.stuckCount || 0) + 1; if (ally.stuckCount > 2) ally.pathRecalc = 0; }
            } else {
                // fallback local sampling
                let faceAng = Math.atan2(mdy, mdx);
                let desiredAng = faceAng + (invertAlly ? Math.PI : 0);
                
                ally.baseAngle = faceAng; 
                let moved = false;
                let fallbackDist = tryDist;
                const steer = steerAroundObstacles(ally, desiredAng, fallbackDist);
                desiredAng = steer.angle;
                fallbackDist = steer.dist;
                
                if (moveSmallSteps(ally, desiredAng, fallbackDist)) { 
                    moved = true; 
                    ally.baseAngle = invertAlly ? desiredAng - Math.PI : desiredAng; 
                    ally.stuckCount = 0; 
                }
                else {
                    const MAX_STEPS = 24; const ANG_STEP = Math.PI/24;
                    for (let s=1; s<=MAX_STEPS && !moved; s++) {
                        const sign = (s%2===0)?1:-1; const mag = Math.ceil(s/2); const ang = desiredAng + sign*mag*ANG_STEP;
                        if (moveSmallSteps(ally, ang, fallbackDist)) { 
                            moved = true; 
                            ally.baseAngle = invertAlly ? ang - Math.PI : ang; 
                            ally.stuckCount = 0; 
                            break; 
                        }
                    }
                }
                if (!moved) { 
                    ally.stuckCount = (ally.stuckCount||0) + 1; 
                    if (ally.stuckCount > 4) { 
                        const newAng = desiredAng + Math.PI + (Math.random()-0.5)*Math.PI/2; 
                        if (moveSmallSteps(ally, newAng, tryDist*1.2)) { 
                            ally.baseAngle = invertAlly ? newAng - Math.PI : newAng; 
                            ally.stuckCount = 0; 
                        } 
                    } 
                    if (!moved) { 
                        const retreatAng = ally.baseAngle; 
                        ally.x -= Math.cos(retreatAng)*GameTerrain.movementSpeed(ally.speed, ally)*0.25;
                        ally.y -= Math.sin(retreatAng)*GameTerrain.movementSpeed(ally.speed, ally)*0.25;
                    } 
                }
            }


            // Shoot at target occasionally with cooldown
            const shootProb = 0.06;
            
            // --- ALLY MACHINEGUN HEAT LOGIC (exact same as player) ---
            const tt = ally.tankType || 'normal';
            const allyDisarmed = (ally.sandNoShootTimer || 0) > 0;
            if (tt === 'mine' && !allyDisarmed && ally.fireCooldown <= 0 && nd < 400 && Math.random() < 0.025) {
                const mineX = ally.x + ally.w / 2;
                const mineY = ally.y + ally.h / 2;
                if (canPlaceMineAt(mineX, mineY, 18)) {
                    mines.push({ x: mineX, y: mineY, radius: 18, team: ally.team, sourceUnit: ally, damage: 150 });
                    ally.fireCooldown = getTankShotCooldown('mine');
                }
            }
            if (tt === 'mechDiy' && !allyDisarmed) {
                if (!(ally.mechBurstShots || 0) && (ally.mechBurstCooldown || 0) <= 0 && ally.mechEnergy >= 20 && Math.random() < 0.02) {
                    ally.mechEnergy -= 20;
                    ally.mechBurstShots = 3;
                    ally.mechBurstDelay = 0;
                    ally.mechBurstCannon = 0;
                    ally.mechBurstCooldown = 60;
                }
                if ((ally.mechBurstShots || 0) > 0) {
                    if ((ally.mechBurstDelay || 0) > 0) ally.mechBurstDelay--;
                    else {
                        const cannon = (ally.mechBurstCannon || 0) % 2;
                        const offset = cannon === 0 ? 5 : -5;
                        const angle = ally.turretAngle;
                        bullets.push({
                            x: ally.x + ally.w / 2 + Math.cos(angle) * 22 + Math.cos(angle + Math.PI / 2) * offset,
                            y: ally.y + ally.h / 2 + Math.sin(angle) * 22 + Math.sin(angle + Math.PI / 2) * offset,
                            w: 10, h: 10, vx: Math.cos(angle) * 10, vy: Math.sin(angle) * 10,
                            life: 80, owner: 'ally', team: ally.team, sourceUnit: ally, type: 'mechDiy', damage: 40
                        });
                        ally.mechBurstShots--;
                        ally.mechBurstCannon = (cannon + 1) % 2;
                        ally.mechBurstDelay = 25;
                    }
                }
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
                } else if (allyDisarmed) {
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

        const mgShootProbA = (tt === 'machinegun' || tt === 'waterjet') ? 1.0 : (tt === 'myasnoy') ? 0.55 : shootProb;
        const burovoyTargetCloseA = tt === 'burovoy' && !ally.burovoyBurrowActive && nearest && Math.hypot(
            (nearest.x + (nearest.w || 0) / 2) - (ally.x + ally.w / 2),
            (nearest.y + (nearest.h || 0) / 2) - (ally.y + ally.h / 2)
        ) <= 92;
            if (tt === 'burovoy' && typeof updateBurovoyDrillAttack === 'function') {
                updateBurovoyDrillAttack(ally, burovoyTargetCloseA && !ally.overheated && !allyDisarmed, { damagePerSecond: 40 });
                ally.fireCooldown = 0;
            }
            if (tt !== 'burovoy' && tt !== 'mechDiy' && tt !== 'mine' && !(tt === 'waterjet' && ally.waterjetActive) && ally.fireCooldown <= 0 &&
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
                    b = { x: ally.x + ally.w/2 + Math.cos(ally.turretAngle)*25, y: ally.y + ally.h/2 + Math.sin(ally.turretAngle)*25, w:6, h:6, vx:Math.cos(ally.turretAngle)*7, vy:Math.sin(ally.turretAngle)*7, life:500, owner:'ally', team: ally.team, sourceUnit: ally, type:'toxic', explodeTimer:45, spawned:5 };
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
            const moved = moveSmallSteps(e, angle, pushDist);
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
