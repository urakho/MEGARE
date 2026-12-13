// Map appearance, biome rules and weather use the existing battle loop.
(function () {
    'use strict';

    const TYPE_LIST = ['forest', 'snow', 'desert', 'swamp', 'night', 'rain', 'lava', 'coast', 'steppe', 'tundra', 'mushroom', 'canyon', 'wasteland'];
    const RANDOM_TYPES = Object.freeze(TYPE_LIST.filter(type => type !== 'night' && type !== 'lava'));
    const TYPES = new Set(TYPE_LIST);
    const BLOCKERS = new Set(['wall', 'woodenWall', 'box', 'barrel']);
    const NIGHT_VISION_RADIUS = 400;
    const GRASS_TILE = 768;
    const TUNDRA_CHILL_TICKS = 120;
    const COAST_PERIOD = 2520;
    const COAST_HIGH_START = 960;
    const COAST_HIGH_END = 1740;
    let biomeTick = 0;
    const ACID_CELL = 210;
    let acidRainStart = Infinity;
    let terrainSeed = 0;
    let biomeSpawns = [];
    let canyonBoulder = null;
    let nextCanyonFall = 420;
    const acidPools = new Map();
    const acidPreviewPools = new Map();
    const acidCorrosion = new Map();
    const acidDissolves = [];

    function setBiomeSpawns(player, enemies, allies) {
        if (current() !== 'wasteland' && current() !== 'canyon') return;
        biomeSpawns = [player, ...enemies, ...allies].filter(unit => unit && unit.alive !== false)
            .map(unit => ({ x: unit.x - 18, y: unit.y - 18, w: unit.w + 36, h: unit.h + 36 }));
        acidPools.clear();
    }

    function canyonRidge(along, span, side) {
        const phase = (terrainSeed % 997) * 0.071 + side * 2.1;
        return 4 + (Math.sin(along * 0.012 + phase) * 12 + Math.sin(along * 0.034 - phase) * 5) *
            smoothUnit(Math.min(Math.abs(along), Math.abs(span - along)) / 105);
    }

    function stepCanyonRockfall(width, height, objects) {
        if (canyonBoulder && biomeTick - canyonBoulder.started >= 78) {
            const landing = canyonBoulder.wall;
            canyonBoulder = null;
            return landing;
        }
        if (canyonBoulder || biomeTick < nextCanyonFall) return null;
        const rand = seeded(terrainSeed ^ Math.imul(biomeTick, 17123));
        nextCanyonFall = biomeTick + 540 + rand() * 600;
        if (objects.filter(obj => obj.canyonBoulder).length >= 8) return null;
        for (let i = 0; i < 12; i++) {
            const side = Math.floor(rand() * 4);
            const span = side % 2 ? height : width;
            if (span < 230 || Math.min(width, height) < 255) return null;
            const along = 88 + rand() * (span - 176), depth = 82 + rand() * 81;
            const angle = side * Math.PI / 2;
            const ox = side === 1 || side === 2 ? width : 0;
            const oy = side === 2 || side === 3 ? height : 0;
            const dx = Math.round(-Math.sin(angle)), dy = Math.round(Math.cos(angle));
            const edgeX = ox + Math.cos(angle) * along, edgeY = oy + Math.sin(angle) * along;
            const x = edgeX + dx * depth, y = edgeY + dy * depth;
            const size = 48 + Math.floor(rand() * 14);
            const wall = { x: x - size / 2, y: y - size / 2, w: size, h: size, type: 'wall',
                canyonBoulder: true, rockPushX: dx, rockPushY: dy };
            if (biomeSpawns.concat(objects).some(obj => (!obj.type || BLOCKERS.has(obj.type)) &&
                wall.x < obj.x + obj.w + 8 && wall.x + size > obj.x - 8 && wall.y < obj.y + obj.h + 8 && wall.y + size > obj.y - 8)) continue;
            const ridge = canyonRidge(along, span, side) - 42;
            canyonBoulder = { fromX: edgeX + dx * ridge, fromY: edgeY + dy * ridge, x, y, started: biomeTick, wall };
            break;
        }
        return null;
    }

    function acidPool(col, row, preview = false) {
        const key = col + ',' + row;
        const pools = preview ? acidPreviewPools : acidPools;
        if (pools.has(key)) return pools.get(key);
        const rand = seeded(Math.imul(col, 73856093) ^ Math.imul(row, 19349663) ^ (preview ? 0 : terrainSeed) ^ 35712);
        const permanent = rand() < 0.23, delay = 15 + rand() * 145, phase = rand() * Math.PI * 2;
        for (let attempt = 0; attempt < 6; attempt++) {
            const x = (col + 0.23 + rand() * 0.54) * ACID_CELL;
            const y = (row + 0.23 + rand() * 0.54) * ACID_CELL;
            const rx = (56 + rand() * 42) * (attempt < 3 ? 1 : 0.67);
            const ry = (32 + rand() * 42) * (attempt < 3 ? 1 : 0.67);
            if (!preview && biomeSpawns.some(s => x + rx * 1.12 > s.x && x - rx * 1.12 < s.x + s.w &&
                y + ry * 1.12 > s.y && y - ry * 1.12 < s.y + s.h)) continue;
            const pool = { x, y, rx, ry, permanent, delay, phase };
            pools.set(key, pool);
            return pool;
        }
        pools.set(key, null);
        return null;
    }

    function acidPoolSize(pool, tick, preview = false) {
        if (!pool) return 0;
        if (pool.permanent) return 1;
        if (preview) return 0;
        const age = tick - acidRainStart;
        return smoothUnit((age - pool.delay) / 210);
    }

    function acidPoolEdge(pool, angle) {
        return 1 + 0.064 * Math.sin(angle * 3 + pool.phase) + 0.038 * Math.cos(angle * 7 - pool.phase);
    }

    function inAcid(unit) {
        if (!unit || current() !== 'wasteland') return false;
        const x = unit.x + unit.w / 2, y = unit.y + unit.h / 2;
        for (let row = Math.floor((y - 82) / ACID_CELL); row <= Math.floor((y + 82) / ACID_CELL); row++) {
            for (let col = Math.floor((x - 109) / ACID_CELL); col <= Math.floor((x + 109) / ACID_CELL); col++) {
                if (col < 0 || row < 0) continue;
                const pool = acidPool(col, row), size = acidPoolSize(pool, biomeTick);
                if (size <= 0) continue;
                const dx = (x - pool.x) / pool.rx, dy = (y - pool.y) / pool.ry;
                if (dx * dx + dy * dy <= (size * acidPoolEdge(pool, Math.atan2(dy, dx))) ** 2) return true;
            }
        }
        return false;
    }

    function acidRainStrength() {
        const age = biomeTick - acidRainStart;
        return smoothUnit(age / 70);
    }

    function corrodeInAcid(target, dissolved = false) {
        if (dissolved) {
            acidCorrosion.delete(target);
            acidDissolves.push({ x: target.x, y: target.y, w: target.w, h: target.h, color: target.color,
                angle: target.baseAngle || 0, vehicle: !target.type, tick: biomeTick });
            return;
        }
        const previous = acidCorrosion.get(target);
        acidCorrosion.set(target, { tick: biomeTick, since: previous?.since ?? biomeTick });
    }
    const SPORE_SPACING = 420;
    const SPORE_LIFE = 190;
    const sporeClouds = new Map();
    const mushroomImpacts = new Map();
    const mushroomGroves = new Map();
    const mushroomHits = new Map();
    const truffles = new Map();
    let truffleBuffs = new WeakMap();
    const MUSHROOMS = [
        { cap: ['#ce5a3d', '#a73324', '#652c25'], spores: ['#e5e2d5', '#b7b5a6', '#77766a'], rise: 0.61, stalk: 1.04 },
        { cap: ['#e5ddae', '#b7a477', '#756947'], spores: ['#bcac82', '#96855b', '#60533b'], rise: 1.5, stalk: 0.25 },
        { cap: ['#d7a759', '#a46d36', '#63442b'], spores: ['#d4b695', '#aa8a63', '#745a42'], rise: 0.37, stalk: 0.83 },
        { cap: ['#acb985', '#748853', '#475838'], spores: ['#ded6ae', '#ada587', '#696450'], rise: 0.91, stalk: 1.47 },
        { cap: ['#efbe55', '#c78727', '#865123'], spores: ['#ecdab4', '#beaa80', '#7e6d52'], rise: 0.42, stalk: 1.1 },
        { cap: ['#ded5bc', '#a09581', '#47443e'], spores: ['#9f938a', '#786b64', '#423b39'], rise: 1.32, stalk: 1.02 }
    ];
    let sporeLens = 0;
    let lensSpecies = 0;

    function mushroomSites(col, row) {
        const key = col + ',' + row;
        if (mushroomGroves.has(key)) return mushroomGroves.get(key);
        const rand = seeded(Math.imul(col, 73856093) ^ Math.imul(row, 19349663) ^ 7731);
        const species = wrap(col + row * 3, MUSHROOMS.length);
        const sites = [[0.5, 0.5], [0.16, 0.19], [0.82, 0.18], [0.22, 0.84]]
            .map(([x, y], i) => ({
                key: key + ',' + i,
                x: (col + x) * SPORE_SPACING + (rand() - 0.5) * (i ? 41 : 112),
                y: (row + y) * SPORE_SPACING + (rand() - 0.5) * (i ? 41 : 112),
                species: (species + i) % MUSHROOMS.length,
                radius: i ? 42 + rand() * 13 : 104,
                size: (i ? 14 + rand() * 8 : 26 + rand() * 8) * ((species + i) % MUSHROOMS.length === 1 ? 1.17 : 1),
                puffTime: 210 + Math.floor(rand() * 29) * 15
            }));
        for (let i = 0; i < 9; i++) {
            const x = (col + (i % 3 + 0.13 + rand() * 0.74) / 3) * SPORE_SPACING;
            const y = (row + (Math.floor(i / 3) + 0.13 + rand() * 0.74) / 3) * SPORE_SPACING;
            const size = 5 + rand() * 5;
            if (sites.some(site => Math.hypot(site.x - x, site.y - y) < site.size + size + 13)) continue;
            sites.push({ key: key + ',small,' + i, x, y, size, species: Math.floor(rand() * MUSHROOMS.length) });
        }
        if (wrap(col + row * 2, 7) === 0 && wrap(row, 2) === 0) {
            const x = (col + 0.63 + rand() * 0.13) * SPORE_SPACING, y = (row + 0.69 + rand() * 0.15) * SPORE_SPACING;
            if (!sites.some(site => Math.hypot(site.x - x, site.y - y) < site.size + 14)) {
                sites.push({ key: key + ',truffle', x, y, size: 11, mound: true });
            }
        }
        mushroomGroves.set(key, sites);
        return sites;
    }

    function sporeCloudShape(cloud, age) {
        return {
            x: cloud.x + cloud.wind * (age * 0.61),
            y: cloud.y + Math.sin(age * 0.018) * 18 - age * 0.17,
            radius: cloud.radius * Math.min(1, 0.25 + age / 64)
        };
    }

    function smoothUnit(value) {
        const t = Math.max(0, Math.min(1, value));
        return t * t * (3 - 2 * t);
    }

    function sporeCloudAt(x, y) {
        let nearest = null, density = 0;
        for (const cloud of sporeClouds.values()) {
            const age = biomeTick - cloud.started;
            if (age >= cloud.life) continue;
            const shape = sporeCloudShape(cloud, age);
            const depth = shape.radius - Math.hypot(x - shape.x, y - shape.y);
            const strength = smoothUnit(depth / Math.min(40, shape.radius * 0.52)) * smoothUnit((cloud.life - age) / 42);
            if (strength > density) {
                nearest = cloud; density = strength;
            }
        }
        return nearest && { cloud: nearest, density };
    }

    function forEachSporeCover(visit) {
        if (current() !== 'mushroom') return;
        for (const cloud of sporeClouds.values()) {
            const age = biomeTick - cloud.started;
            if (cloud.life - age > 42) visit({ ...sporeCloudShape(cloud, age), remaining: cloud.life - age });
        }
    }

    function releaseSpores(site, impact = false, broken = false) {
        const cloud = sporeClouds.get(site.key);
        if (site.radius && (broken || !cloud || (site.species === 1 && impact && !cloud.impact))) {
            const scale = broken ? 2 : 1;
            sporeClouds.set(site.key, { ...site, radius: site.radius * scale, life: SPORE_LIFE * scale,
                started: biomeTick, impact, wind: Math.sin(site.x * 0.062 + site.y) });
        }
    }

    function mushroomOnObstacle(site, obstacles = typeof objects === 'undefined' ? [] : objects) {
        const top = site.mound ? site.y - 7 : site.y - site.size * (MUSHROOMS[site.species].stalk + MUSHROOMS[site.species].rise);
        return obstacles.some(obj => BLOCKERS.has(obj.type) && site.x + site.size > obj.x && site.x - site.size < obj.x + obj.w &&
            site.y + 3 > obj.y && top < obj.y + obj.h);
    }

    function truffleBoost(unit) { return unit && biomeTick < (truffleBuffs.get(unit) || 0) ? 1.1 : 1; }

    function mushroomHitTime(x, y, fromX, fromY, cx, cy, rx, ry) {
        const startX = (fromX - cx) / rx, startY = (fromY - cy) / ry;
        const dx = (x - fromX) / rx, dy = (y - fromY) / ry;
        const length = dx * dx + dy * dy;
        const outside = startX ** 2 + startY ** 2 - 1;
        if (outside <= 0) return 0;
        if (!length) return Infinity;
        const dot = startX * dx + startY * dy;
        const discriminant = dot ** 2 - length * outside;
        if (discriminant < 0) return Infinity;
        const t = (-dot - Math.sqrt(discriminant)) / length;
        return t >= 0 && t <= 1 ? t : Infinity;
    }

    function hitMushrooms(x, y, fromX, fromY, blocked) {
        const margin = 85;
        let first = null, time = Infinity;
        for (let row = Math.floor((Math.min(y, fromY) - 2) / SPORE_SPACING); row <= Math.floor((Math.max(y, fromY) + margin) / SPORE_SPACING); row++) {
            for (let col = Math.floor((Math.min(x, fromX) - 42) / SPORE_SPACING); col <= Math.floor((Math.max(x, fromX) + 42) / SPORE_SPACING); col++) {
                for (const site of mushroomSites(col, row)) {
                    if (site.mound) {
                        if (truffles.has(site.key)) continue;
                        const hit = mushroomHitTime(x, y, fromX, fromY, site.x, site.y - 2, 11, 6);
                        if (hit < time && !mushroomOnObstacle(site)) { first = site; time = hit; }
                        continue;
                    }
                    if ((mushroomHits.get(site.key) || 0) >= 5) continue;
                    const { rise, stalk } = MUSHROOMS[site.species];
                    const height = site.size * stalk;
                    const capY = site.y - height - site.size * rise * 0.43;
                    const cap = mushroomHitTime(x, y, fromX, fromY, site.x, capY, site.size + 2, site.size * (rise * 0.58 + 0.16) + 2);
                    const stem = mushroomHitTime(x, y, fromX, fromY, site.x, site.y - height / 2, site.size * 0.25 + 2, height / 2 + 2);
                    const hit = Math.min(cap, stem);
                    if (hit < time && !mushroomOnObstacle(site)) { first = site; time = hit; }
                }
            }
        }
        if (!first) return null;
        const px = fromX + (x - fromX) * time, py = fromY + (y - fromY) * time;
        if (blocked?.(px, py)) return null;
        let broken;
        if (first.mound) {
            broken = Math.random() < 0.1;
            if (broken) truffles.set(first.key, { site: first, started: biomeTick });
        } else {
            const hits = (mushroomHits.get(first.key) || 0) + 1;
            mushroomHits.set(first.key, hits);
            broken = hits === 5;
            releaseSpores(first, true, broken);
        }
        mushroomImpacts.set(first.key, { x: px, y: py, tick: biomeTick, direction: Math.sign(x - fromX) || 1, site: first, broken });
        return { x: px, y: py };
    }

    function updatePuffballs() {
        const width = typeof worldWidth === 'number' ? worldWidth : 900;
        const height = typeof worldHeight === 'number' ? worldHeight : 700;
        for (let row = 0; row * SPORE_SPACING < height; row++) {
            for (let col = 0; col * SPORE_SPACING < width; col++) {
                for (const site of mushroomSites(col, row)) {
                    if (site.species === 1 && site.x < width && site.y < height && (mushroomHits.get(site.key) || 0) < 5 &&
                        biomeTick % 705 === site.puffTime && !mushroomOnObstacle(site)) releaseSpores(site);
                }
            }
        }
    }

    function coastHeight() { return typeof worldHeight === 'number' ? worldHeight : 700; }

    function tideLevel(tick) {
        const phase = tick % COAST_PERIOD;
        const rise = Math.max(0, Math.min(1, (phase - 300) / (COAST_HIGH_START - 300),
            (COAST_PERIOD - phase) / (COAST_PERIOD - COAST_HIGH_END)));
        const surge = rise * rise * (3 - 2 * rise);
        return 37 + surge * (coastHeight() * 0.91 - 37);
    }

    function tideLine(x, tick = biomeTick, level = tideLevel(tick)) {
        const shore = Math.sin(x * 0.0065) * 10 + Math.cos(x * 0.017 + 1) * 4;
        const pulse = x * 0.012 - tick * 0.048;
        const runup = (0.5 + Math.sin(pulse) * 0.5) ** 1.6 * 10 - 3;
        return level + shore + runup + Math.sin(x * 0.04 - tick * 0.069) * 1.8;
    }

    function steppeGust(tick = biomeTick) {
        const phase = tick % 1080;
        return Math.max(0, Math.min(1, (phase - 570) / 75, (900 - phase) / 75));
    }

    function steppeWind(tick = biomeTick) {
        const phase = tick % 1080;
        return Math.max(steppeGust(tick), 0.35 * Math.max(0, Math.min((phase - 510) / 60, (900 - phase) / 330)));
    }

    function normalize(type) { return TYPES.has(type) ? type : 'forest'; }
    function current() { return normalize(window.currentTerrain); }
    function randomType() { return RANDOM_TYPES[Math.floor(Math.random() * RANDOM_TYPES.length)]; }
    function isFlooded(entity, type = current()) {
        return type === 'coast' && entity.y + entity.h / 2 <= tideLine(entity.x + entity.w / 2);
    }
    function speedFactor(type = current(), unit) {
        if (unit && isFlooded(unit, type)) return 0.78;
        if (unit && type === 'tundra') return 1 - tundraChill(unit) * 0.24;
        if (type === 'mushroom') return truffleBoost(unit);
        if (type === 'wasteland' && inAcid(unit)) return 0.76;
        return type === 'swamp' ? 0.9 : type === 'rain' ? 0.95 : 1;
    }
    function reloadFactor(type = current()) {
        return type === 'rain' ? 1 / 1.05 : 1;
    }
    function movementSpeed(speed, unit) { return speed * speedFactor(current(), unit); }
    function tundraChill(unit) { return (motionHistory.get(unit)?.chillTicks || 0) / TUNDRA_CHILL_TICKS; }
    function label(type = current()) {
        return { forest: 'Лес', snow: 'Снег', desert: 'Пустыня', swamp: 'Болото', night: 'Ночь',
            rain: 'Дождь', lava: 'Лавовая арена', coast: 'Побережье',
            steppe: 'Степь', tundra: 'Тундра', mushroom: 'Грибной лес', canyon: 'Каньон', wasteland: 'Кислотные пустоши' }[normalize(type)];
    }

    const groundColors = {
        forest: '#445522', snow: '#b5c5c8', desert: '#a88b58',
        swamp: '#394b3a', night: '#445522', rain: '#38482e', lava: '#211715',
        coast: '#b8a17a', steppe: '#9b885e', tundra: '#737c66', mushroom: '#405237', canyon: '#a2704f', wasteland: '#474943'
    };
    function groundColor(type = current()) { return groundColors[normalize(type)]; }
    const groundTiles = new Map();
    const groundPatterns = new WeakMap();
    const wallTextures = new WeakMap();
    const woodenWallTextures = new WeakMap();
    const woodenWallBurnArt = new WeakMap();
    let woodSmokeImage = null;
    let woodScorchImage = null;
    const boxTextures = new WeakMap();
    const swampWater = [];
    const rainWater = [];
    const waterOil = new Map();
    function seeded(seed) {
        return () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 4294967296;
        };
    }
    function surface(w, h) {
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        return canvas;
    }
    function patch(ctx, x, y, rx, ry, rand, color) {
        const points = [];
        for (let i = 0; i < 12; i++) {
            const a = i * Math.PI / 6, r = 0.72 + rand() * 0.28;
            points.push([x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r]);
        }
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo((points[11][0] + points[0][0]) / 2, (points[11][1] + points[0][1]) / 2);
        for (let i = 0; i < 12; i++) {
            const p = points[i], next = points[(i + 1) % 12];
            ctx.quadraticCurveTo(p[0], p[1], (p[0] + next[0]) / 2, (p[1] + next[1]) / 2);
        }
        ctx.closePath(); ctx.fill();
        return points;
    }
    function swampPools(c, size, rand) {
        swampWater.length = 0;
        for (let i = 0; i < 32; i++) {
            const x = rand() * size, y = rand() * size;
            const rx = 30 + rand() * 80, ry = 14 + rand() * 35;
            const phase = rand() * Math.PI * 2;
            swampWater.push({ x, y, rx, ry, phase });
            const points = Array.from({ length: 20 }, (_, j) => {
                const a = j * Math.PI / 10;
                const r = 0.82 + Math.sin(a * 3 + phase) * 0.13 + Math.cos(a * 5 - phase) * 0.06;
                return [Math.cos(a) * rx * r, Math.sin(a) * ry * r];
            });
            swampWater[swampWater.length - 1].points = points;
            function outline(scale) {
                c.beginPath();
                c.moveTo((points[19][0] + points[0][0]) * scale / 2, (points[19][1] + points[0][1]) * scale / 2);
                for (let j = 0; j < points.length; j++) {
                    const p = points[j], next = points[(j + 1) % points.length];
                    c.quadraticCurveTo(p[0] * scale, p[1] * scale, (p[0] + next[0]) * scale / 2, (p[1] + next[1]) * scale / 2);
                }
                c.closePath();
            }
            const bands = [];
            for (let band = 0; band < 5; band++) {
                const yy = -ry * 0.6 + band * ry * 0.29;
                bands.push({ yy, end: rx * (0.3 + rand() * 0.5) });
            }
            const leaves = [];
            for (let leaf = 0; leaf < 30; leaf++) {
                leaves.push({ x: (rand() - 0.5) * rx * 1.7,
                    y: (rand() < 0.5 ? -1 : 1) * ry * (0.5 + rand() * 0.4),
                    w: 1 + rand() * 1.5, h: 0.7 + rand() });
            }
            const reeds = [];
            for (let tuft = 0; tuft < 3; tuft++) {
                const side = tuft % 2 ? -1 : 1;
                const tx = side * rx * (0.5 + rand() * 0.4), ty = ry * (0.1 + rand() * 0.7);
                for (let reed = 0; reed < 5; reed++) {
                    reeds.push({ x: tx + reed * 1.6, y: ty + rand() * 2, dx: -4 + rand() * 8,
                        height: 5 + rand() * 8, light: reed % 2 });
                }
            }
            // Paint copies at the tile edges so water and wet banks continue seamlessly.
            for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
                const px = x + ox, py = y + oy;
                if (px + rx * 1.7 < 0 || px - rx * 1.7 > size || py + ry * 1.7 < 0 || py - ry * 1.7 > size) continue;
                c.save(); c.translate(px, py);
                c.save(); c.scale(1, ry / rx);
                const damp = c.createRadialGradient(0, 0, rx * 0.55, 0, 0, rx * 1.65);
                damp.addColorStop(0, 'rgba(35,65,53,0.44)'); damp.addColorStop(1, 'rgba(35,65,53,0)');
                c.fillStyle = damp; c.fillRect(-rx * 1.65, -rx * 1.65, rx * 3.3, rx * 3.3); c.restore();
                outline(1.12); c.fillStyle = 'rgba(38,63,49,0.3)'; c.fill();
                const water = c.createLinearGradient(0, -ry, 0, ry);
                water.addColorStop(0, 'rgba(39,64,56,0.82)'); water.addColorStop(0.55, 'rgba(53,78,65,0.8)'); water.addColorStop(1, 'rgba(75,96,75,0.72)');
                outline(1); c.fillStyle = water; c.fill();
                c.save(); c.clip();
                for (let band = 0; band < bands.length; band++) {
                    const { yy, end } = bands[band];
                    c.strokeStyle = band % 2 ? 'rgba(155,181,156,0.1)' : 'rgba(12,34,30,0.12)'; c.lineWidth = 0.7;
                    c.beginPath(); c.moveTo(-rx * 0.8, yy); c.quadraticCurveTo(0, yy - 2, end, yy + 1); c.stroke();
                }
                for (let leaf = 0; leaf < leaves.length; leaf++) {
                    const p = leaves[leaf]; c.fillStyle = leaf % 3 ? 'rgba(116,137,73,0.45)' : 'rgba(157,164,95,0.3)';
                    c.fillRect(p.x, p.y, p.w, p.h);
                }
                c.restore();
                for (const reed of reeds) {
                    c.strokeStyle = reed.light ? '#68784a' : '#4d5e38'; c.lineWidth = 0.8;
                    c.beginPath(); c.moveTo(reed.x, reed.y);
                    c.quadraticCurveTo(reed.x - 1, reed.y - 5, reed.x + reed.dx, reed.y - reed.height); c.stroke();
                }
                c.restore();
            }
        }
    }
    function makeLavaGround() {
        const size = 768;
        const tile = surface(size, size), c = tile.getContext('2d');
        const rand = seeded(71831);
        c.fillStyle = '#211715'; c.fillRect(0, 0, size, size);
        for (let i = 0; i < 90; i++) {
            const x = rand() * size, y = rand() * size;
            const rx = 24 + rand() * 75, ry = 14 + rand() * 52;
            const color = i % 3 === 0 ? 'rgba(72,36,29,0.28)' : 'rgba(6,8,10,0.31)';
            const shapeSeed = Math.floor(rand() * 4294967296);
            for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
                patch(c, x + ox, y + oy, rx, ry, seeded(shapeSeed), color);
            }
        }
        // Three stroke layers make shallow magma seams glow beneath cooled basalt.
        c.lineJoin = 'round'; c.lineCap = 'round';
        for (let i = 0; i < 48; i++) {
            const x = rand() * size, y = rand() * size;
            const angle = rand() * Math.PI * 2;
            const length = 28 + rand() * 115;
            const points = [[x, y]];
            for (let part = 1; part <= 5; part++) {
                const distance = length * part / 5;
                points.push([x + Math.cos(angle) * distance + (rand() - 0.5) * 18,
                    y + Math.sin(angle) * distance + (rand() - 0.5) * 18]);
            }
            for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
                for (const [color, width] of [
                    ['rgba(105,27,13,0.28)', 8],
                    ['rgba(192,56,19,0.45)', 3.2],
                    ['rgba(255,139,46,0.48)', 0.9]
                ]) {
                    c.strokeStyle = color; c.lineWidth = width;
                    c.beginPath();
                    for (let point = 0; point < points.length; point++) {
                        const [px, py] = points[point];
                        if (point === 0) c.moveTo(px + ox, py + oy);
                        else c.lineTo(px + ox, py + oy);
                    }
                    c.stroke();
                }
            }
        }
        for (let i = 0; i < 3200; i++) {
            const x = rand() * size, y = rand() * size;
            c.fillStyle = i % 11 === 0 ? 'rgba(232,104,39,0.23)' :
                i % 3 === 0 ? 'rgba(151,119,105,0.12)' : 'rgba(6,7,9,0.28)';
            c.fillRect(x, y, 0.5 + rand() * 1.4, 0.5 + rand() * 1.4);
        }
        return tile;
    }
    function makeGround(type) {
        if (type === 'lava') return makeLavaGround();
        const size = GRASS_TILE;
        const tile = surface(size, size), c = tile.getContext('2d');
        const seedIndex = type === 'steppe' ? 9 : type === 'tundra' ? 10 : TYPE_LIST.indexOf(type);
        const rand = seeded(5123 + seedIndex * 913);
        c.fillStyle = groundColor(type); c.fillRect(0, 0, size, size);
        if (type === 'canyon') {
            drawCanyonGround(c, size, rand);
            return tile;
        }
        if (type === 'wasteland') {
            drawWastelandGround(c, size, rand);
            return tile;
        }
        if (type === 'mushroom') {
            drawMushroomSoil(c, size, rand);
            return tile;
        }
        if (type === 'steppe' || type === 'tundra') {
            drawNewBiomeGround(c, type, size, rand);
            return tile;
        }
        const snow = type === 'snow', sand = type === 'desert' || type === 'coast';
        const wet = type === 'rain' || type === 'swamp';
        for (let i = 0; i < 70; i++) {
            const x = rand() * size, y = rand() * size, r = 22 + rand() * 95;
            const color = snow ? 'rgba(64,101,124,0.045)' : sand ? 'rgba(78,51,25,0.04)' : 'rgba(22,28,15,0.085)';
            // Wrap broad marks so the repeating ground has no visible seams.
            for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
                const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
                g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
                c.fillStyle = g; c.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
            }
        }
        if (sand || snow) {
            for (let i = 0; i < (snow ? 14 : 28); i++) {
                const x = 65 + rand() * (size - 130), y = 45 + rand() * (size - 90);
                const length = 25 + rand() * 100, count = 3 + Math.floor(rand() * 6);
                c.save(); c.translate(x, y); c.rotate(-0.25 + rand() * 0.3);
                for (let row = 0; row < count; row++) {
                    const yy = row * (sand ? 3.5 : 5) + rand(), bend = 3 + rand() * 6;
                    const span = length * (0.45 + 0.55 * Math.sin((row + 1) / (count + 1) * Math.PI));
                    for (let layer = 0; layer < 2; layer++) {
                        const g = c.createLinearGradient(-span / 2, 0, span / 2, 0);
                        const color = layer ? (snow ? 'rgba(245,251,252,0.14)' : 'rgba(237,209,153,0.17)') :
                            (snow ? 'rgba(72,108,130,0.035)' : 'rgba(92,66,32,0.08)');
                        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.35, color); g.addColorStop(0.65, color); g.addColorStop(1, 'rgba(0,0,0,0)');
                        c.strokeStyle = g; c.lineWidth = layer ? 0.8 : (snow ? 4 : 2);
                        c.beginPath(); c.moveTo(-span / 2, yy + layer);
                        c.bezierCurveTo(-span * 0.15, yy - bend + layer, span * 0.22, yy + bend + layer, span / 2, yy + layer);
                        c.stroke();
                    }
                }
                c.restore();
            }
        }
        if (type === 'swamp') swampPools(c, size, rand);
        if (wet && type !== 'swamp') {
            rainWater.length = 0;
            for (let i = 0; i < 20; i++) {
                const x = 50 + rand() * (size - 100), y = 35 + rand() * (size - 70);
                const rx = 12 + rand() * 34, ry = 4 + rand() * 12;
                patch(c, x, y + 2, rx + 2, ry + 2, rand, 'rgba(19,23,16,0.3)');
                const outline = patch(c, x, y, rx, ry, rand, 'rgba(88,111,111,0.27)');
                rainWater.push({ x, y, rx, ry, points: outline.map(p => [p[0] - x, p[1] - y]) });
                c.strokeStyle = 'rgba(183,208,210,0.2)';
                c.lineWidth = 0.7;
                c.beginPath(); c.moveTo(x - rx * 0.45, y - 1); c.quadraticCurveTo(x, y - ry * 0.4, x + rx * 0.4, y - 1); c.stroke();
            }
        }
        for (let i = 0; i < 7500; i++) {
            const x = rand() * size, y = rand() * size;
            c.fillStyle = i % 3 ? 'rgba(0,0,0,0.06)' : 'rgba(255,245,211,0.09)';
            c.fillRect(x, y, 0.5 + rand(), 0.5 + rand());
        }
        if (!snow && !sand) {
            for (let i = 0; i < 200; i++) {
                const x = rand() * size, y = rand() * size;
                c.strokeStyle = i % 3 ? 'rgba(130,140,72,0.18)' : 'rgba(32,40,20,0.3)';
                c.lineWidth = 1;
                c.beginPath(); c.moveTo(x - 2, y + 2); c.lineTo(x, y - 2); c.lineTo(x + 3, y + 1); c.stroke();
            }
        }
        // Small local features break up the broad color fields at actual battle scale.
        for (let cluster = 0; cluster < 65; cluster++) {
            const x = 15 + rand() * (size - 30), y = 15 + rand() * (size - 30);
            if (!snow && !sand) {
                for (let blade = 0; blade < 6; blade++) {
                    const gx = x + (rand() - 0.5) * 16, gy = y + (rand() - 0.5) * 10;
                    c.strokeStyle = blade % 2 ? 'rgba(134,148,85,0.32)' : 'rgba(27,44,23,0.3)'; c.lineWidth = 0.7;
                    c.beginPath(); c.moveTo(gx, gy); c.quadraticCurveTo(gx - 1, gy - 3, gx + (rand() - 0.5) * 5, gy - 3 - rand() * 4); c.stroke();
                }
            }
            for (let speck = 0; speck < 3; speck++) {
                const px = x + (rand() - 0.5) * 22, py = y + (rand() - 0.5) * 14;
                const r = 0.7 + rand() * 1.5;
                c.fillStyle = snow ? 'rgba(104,143,161,0.18)' : 'rgba(16,27,17,0.25)';
                c.beginPath(); c.ellipse(px + 0.7, py + 1, r * 1.3, r * 0.7, 0, 0, Math.PI * 2); c.fill();
                c.fillStyle = snow ? 'rgba(238,248,250,0.5)' : sand ? 'rgba(152,128,85,0.55)' : 'rgba(119,129,95,0.5)';
                c.beginPath(); c.ellipse(px, py, r, r * 0.65, rand(), 0, Math.PI * 2); c.fill();
            }
            if (type === 'forest' || type === 'rain') {
                c.save(); c.translate(x + 7, y); c.rotate(rand() * Math.PI);
                c.fillStyle = cluster % 3 ? 'rgba(140,135,72,0.48)' : 'rgba(86,98,48,0.6)';
                c.beginPath(); c.ellipse(0, 0, 2.6, 1.1, 0, 0, Math.PI * 2); c.fill();
                c.strokeStyle = 'rgba(44,58,29,0.3)'; c.lineWidth = 0.5;
                c.beginPath(); c.moveTo(-2.4, 0); c.lineTo(2.4, 0); c.stroke(); c.restore();
            }
        }
        if (type === 'coast') drawCoastDetails(c, size, rand);
        return tile;
    }

    function drawNewBiomeGround(ctx, type, size, rand) {
        const steppe = type === 'steppe';
        const soil = steppe ? ['#6d6040', '#c4a878', '#777244'] : ['#454d48', '#9ca786', '#393f40'];
        for (let i = 0; i < 52; i++) {
            const x = rand() * size, y = rand() * size, radius = 34 + rand() * 150;
            for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
                const px = x + dx, py = y + dy;
                if (px + radius < 0 || px - radius > size || py + radius < 0 || py - radius > size) continue;
                const shade = ctx.createRadialGradient(px, py, 0, px, py, radius);
                shade.addColorStop(0, soil[i % 3] + 'bc'); shade.addColorStop(0.45, soil[i % 3] + '61');
                shade.addColorStop(1, soil[i % 3] + '00');
                ctx.fillStyle = shade; ctx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
            }
        }
        for (let i = 0; i < 8500; i++) {
            ctx.fillStyle = i % 3 ? soil[i % 3] + '48' : '#231f1a25';
            ctx.fillRect(rand() * size, rand() * size, 0.5 + rand() * 1.5, 0.5 + rand() * 1.4);
        }
        if (steppe) {
            for (let i = 0; i < 275; i++) {
                const x = 16 + rand() * (size - 36), y = 16 + rand() * (size - 32);
                const dense = Math.sin(x * 0.02 + y * 0.013) + Math.cos(y * 0.025 - x * 0.011) > 0;
                if (!dense && rand() < 0.65) continue;
                const span = dense ? 6 + rand() * 15 : 3 + rand() * 6;
                ctx.strokeStyle = dense ? '#52483773' : '#6f5b3a62'; ctx.lineWidth = 1.8;
                ctx.beginPath(); ctx.moveTo(x - span * 0.6, y + 1); ctx.lineTo(x + span, y + 3); ctx.stroke();
                for (let blade = 0; blade < (dense ? 11 : 5); blade++) {
                    const gx = x + (rand() - 0.5) * span, gy = y + (rand() - 0.5) * 7;
                    const length = 3 + rand() * (dense ? 12 : 5);
                    ctx.strokeStyle = ['#d6bd81a8', '#705f3caa', '#aaa15dbd'][blade % 3]; ctx.lineWidth = 0.85;
                    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + 1, gy - length * 0.6, gx + length * 0.55, gy - length);
                    ctx.stroke();
                    if (blade % 4 === 0) {
                        ctx.fillStyle = '#e6c98bbd'; ctx.beginPath();
                        ctx.ellipse(gx + length * 0.55, gy - length, 2.5, 0.6, -0.9, 0, Math.PI * 2); ctx.fill();
                    }
                }
            }
            return;
        }
        // Wind piles snow against stones, leaving exposed moss and dark, soft soil between drifts.
        for (let i = 0; i < 23; i++) {
            const x = 58 + rand() * (size - 116), y = 42 + rand() * (size - 84);
            const rx = 19 + rand() * 38, ry = 6 + rand() * 17;
            patch(ctx, x, y + 2, rx + 3, ry + 2, rand, '#52615769');
            const snow = patch(ctx, x, y, rx, ry, rand, i % 3 ? '#98aaa399' : '#a7bab0b5');
            for (let n = 0; n < 24; n++) {
                const [px, py] = snow[n % snow.length];
                const dot = 0.6 + rand() * 1.45;
                ctx.fillStyle = n % 3 ? '#b8c8b385' : '#c7d6c7ad';
                ctx.fillRect(px + (rand() - 0.5) * 10, py + (rand() - 0.5) * 4, dot * 1.8, dot);
            }
            if (i % 4 !== 1) {
                patch(ctx, x - rx * 0.2, y - ry * 0.14, rx * 0.71, ry * 0.58, rand, i % 3 ? '#bbcabbad' : '#d0d9c8cd');
                ctx.strokeStyle = '#e2e6ce75'; ctx.lineWidth = 0.9;
                ctx.beginPath(); ctx.moveTo(x - rx * 0.59, y - 1);
                ctx.quadraticCurveTo(x - rx * 0.19, y - ry * 0.78, x + rx * 0.41, y - 3); ctx.stroke();
            }
        }
        for (let i = 0; i < 176; i++) {
            const x = 17 + rand() * (size - 34), y = 17 + rand() * (size - 34);
            if (i % 7 === 0) {
                const r = 2.5 + rand() * 7;
                patch(ctx, x + 2, y + 3, r * 1.3, r * 0.72, rand, '#33383a9a');
                patch(ctx, x, y, r, r * 0.75, rand, i % 2 ? '#686e67' : '#555d60');
                patch(ctx, x - r * 0.22, y - r * 0.25, r * 0.65, r * 0.37, rand, '#a5ac96');
            } else {
                for (let dot = 0; dot < 8; dot++) {
                    ctx.fillStyle = ['#9a944f82', '#b282576e', '#5f713daa', '#c3ae6c8f'][dot % 4];
                    const rx = 0.8 + rand() * 2.2;
                    ctx.beginPath(); ctx.ellipse(x + (rand() - 0.5) * 22, y + (rand() - 0.5) * 12, rx, rx * 0.72, 0, 0, Math.PI * 2); ctx.fill();
                }
            }
        }
    }

    function drawCoastDetails(ctx, size, rand) {
        for (let i = 0; i < 105; i++) {
            const x = 24 + rand() * (size - 48), y = 24 + rand() * (size - 48);
            if (i % 6 === 0) patch(ctx, x, y, 12 + rand() * 11, 3 + rand() * 4, rand, 'rgba(82,126,119,0.36)');
            ctx.strokeStyle = i % 5 ? '#ead2ab' : '#597053'; ctx.lineWidth = 1.4;
            ctx.beginPath(); ctx.arc(x, y, 1 + rand() * 3, 0.23, Math.PI * 1.37); ctx.stroke();
        }
    }

    function drawShore(ctx, left, top, width, height, tick) {
        const waterDepth = tideLevel(tick);
        if (top > waterDepth + 54) return;
        const right = left + width;
        const start = Math.floor(left / 8) * 8;
        const points = [];
        for (let x = start; x <= right + 8; x += 8) {
            points.push({ x, y: tideLine(x, tick, waterDepth) });
        }
        function wave(offset, fill, stroke) {
            ctx.beginPath(); ctx.moveTo(start, points[0].y + offset);
            for (const { x, y } of points) ctx.lineTo(x, y + offset);
            if (stroke) {
                ctx.strokeStyle = stroke; ctx.lineWidth = 1.25; ctx.stroke();
            } else {
                ctx.lineTo(points[points.length - 1].x, Math.min(top, waterDepth - 160));
                ctx.lineTo(start, Math.min(top, waterDepth - 160)); ctx.closePath();
                ctx.fillStyle = fill; ctx.fill();
            }
        }
        const wetSand = ctx.createLinearGradient(0, waterDepth - 1, 0, waterDepth + 35);
        wetSand.addColorStop(0, '#75634782'); wetSand.addColorStop(1, '#8b785900');
        wave(29, wetSand);
        const water = ctx.createLinearGradient(0, waterDepth - 150, 0, waterDepth + 18);
        water.addColorStop(0, '#296475f5'); water.addColorStop(0.56, '#3b8695ec');
        water.addColorStop(0.83, '#5fa7a4df'); water.addColorStop(1, '#9ecab3a1');
        wave(0, water);
        wave(0, null, '#edf8dc80');
        for (let i = 0; i < points.length - 1; i++) {
            const { x, y } = points[i], next = points[i + 1];
            const crest = 0.5 + Math.sin(x * 0.012 - tick * 0.048) * 0.5;
            if (crest < 0.18) continue;
            const depth = 1.6 + crest * 5.4 + Math.sin(x * 0.083 - tick * 0.077) * 1.7;
            ctx.fillStyle = crest > 0.58 ? '#e6f6e1c4' : '#d7eee282';
            ctx.beginPath(); ctx.moveTo(x - 0.25, y - 0.3);
            ctx.quadraticCurveTo(x + 4, (y + next.y) / 2 + crest * 2.3, next.x, next.y);
            ctx.lineTo(next.x, next.y - depth * 0.8);
            ctx.quadraticCurveTo(x + 6, y - depth * 0.55, x - 0.25, y - depth);
            ctx.closePath(); ctx.fill();
        }
        if (window.effectsEnabled === false) return;
        for (let row = 0; row < 3; row++) {
            const drift = (tick * (0.43 + row * 0.08) + row * 31) % 92;
            ctx.beginPath();
            for (const { x, y } of points) {
                const depth = 13 + drift + Math.sin(x * 0.022 + row * 2 - tick * 0.05) * (3 + row);
                if (Math.sin(x * 0.033 - tick * 0.026 + row * 1.6) > 0.03) {
                    ctx.moveTo(x, y - depth);
                    ctx.quadraticCurveTo(x + 5, y - depth - 1.6, x + 10, y - depth + 0.5);
                }
            }
            ctx.strokeStyle = row === 0 ? '#c4e7da63' : '#a4d9d45c';
            ctx.lineWidth = 0.85 + row * 0.28; ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(198,234,218,0.21)'; ctx.lineWidth = 1;
        ctx.beginPath();
        const lastRow = Math.floor(Math.min(waterDepth + 10, top + height + 5) / 35);
        for (let row = Math.floor(top / 35); row <= lastRow; row++) {
            for (let col = Math.floor((left - 45) / 83); col <= (left + width) / 83; col++) {
                const x = col * 83 + wrap(row * 47 + col * 13 + tick * 0.17, 71);
                const y = row * 35 + wrap(col * 19 + row * 31, 25) + Math.sin(tick / 27 + col + row) * 3;
                if (y > tideLine(x, tick, waterDepth) - 16) continue;
                const span = 11 + wrap(col + row * 7, 29);
                ctx.moveTo(x, y); ctx.quadraticCurveTo(x + span * 0.6, y - 3, x + span, y);
            }
        }
        ctx.stroke();
    }

    function drawShoreWildlife(ctx, left, top, width, height, tick) {
        const mapWidth = typeof worldWidth === 'number' ? worldWidth : 900;
        const phase = tick % COAST_PERIOD, day = Math.floor(tick / COAST_PERIOD);
        const inView = (x, y) => x >= left - 15 && x <= left + width + 15 && y >= top - 15 && y <= top + height + 15;
        for (let i = 0; i < Math.min(11, Math.ceil(mapWidth / 210)); i++) {
            const pace = wrap(tick + i * 143, 820) / 820;
            if (pace < 0.17 || pace > 0.72) continue;
            const x = wrap(119 + i * 229 + Math.sin(pace * 5 + i) * 39, mapWidth - 25) + 12;
            const y = tideLine(x, tick) + 14 + (i % 3) * 5 + Math.sin(tick / 26 + i) * 3;
            if (!inView(x, y) || y > coastHeight() - 9) continue;
            const step = Math.sin(tick * 0.48 + i);
            ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(i * 2.1) * 0.7);
            ctx.fillStyle = '#49323455';
            ctx.beginPath(); ctx.ellipse(1.5, 3, 7, 4, 0, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#7d3d30'; ctx.lineWidth = 1.35; ctx.beginPath();
            for (const side of [-1, 1]) for (let leg = 0; leg < 3; leg++) {
                const yy = (leg - 1) * 2.2;
                ctx.moveTo(side * 3, yy); ctx.lineTo(side * 6, yy + 1);
                ctx.lineTo(side * (8 + step * (leg % 2 ? 1.3 : -1.3)), yy + 2.5);
            }
            ctx.stroke();
            ctx.fillStyle = i % 2 ? '#b8513a' : '#cb7650';
            ctx.beginPath(); ctx.ellipse(0, 0, 5, 3.5, 0, 0, Math.PI * 2);
            for (const side of [-1, 1]) {
                ctx.moveTo(side * 6, -1); ctx.ellipse(side * 5.5, -3.4 + step * side * 0.7, 2.2, 1.65, side, 0, Math.PI * 2);
            }
            ctx.fill();
            ctx.fillStyle = '#3f2928'; ctx.fillRect(-2, -3, 1.2, 1.3); ctx.fillRect(1, -3, 1.2, 1.3);
            ctx.restore();
        }
        if (day % 4 === 2) return;
        for (let i = 0; i < Math.min(9, Math.ceil(mapWidth / 205)); i++) {
            const launch = COAST_HIGH_START + (i * 157 + day * 121) % (COAST_HIGH_END - COAST_HIGH_START - 65);
            const age = phase - launch;
            if (age < 0 || age > 235) continue;
            const x = wrap(145 + i * 219 + day * 109, mapWidth - 50) + 25;
            const land = tideLine(x, day * COAST_PERIOD + launch) + 13 + i % 3 * 5;
            const jump = Math.min(1, age / 26);
            const y = land - (1 - jump) * 22;
            if (!inView(x, y) || (jump === 1 && y < tideLine(x, tick))) continue;
            ctx.save(); ctx.translate(x, y - Math.sin(jump * Math.PI) * 13);
            ctx.rotate((i % 2 ? 0.4 : -0.7) + (1 - jump) * Math.PI + Math.sin(age / 4) * Math.max(0, 0.25 - age / 520));
            ctx.globalAlpha = Math.min(1, (235 - age) / 36);
            ctx.fillStyle = '#46595262';
            ctx.beginPath(); ctx.ellipse(1, 2.7, 9, 2.7, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#729b9b'; ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(-9, -3); ctx.lineTo(-8, 2.8); ctx.closePath(); ctx.fill();
            const scales = ctx.createLinearGradient(0, -3.6, 0, 3.6);
            scales.addColorStop(0, '#456d79'); scales.addColorStop(0.55, '#a9c2ba'); scales.addColorStop(1, '#e1dcc1');
            ctx.fillStyle = scales; ctx.beginPath(); ctx.ellipse(0, 0, 6.5, 3.2, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#253338'; ctx.beginPath(); ctx.arc(4.3, -0.7, 0.8, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        }
    }

    function drawSteppeGrass(ctx, left, top, width, height, tick) {
        const wind = steppeWind(tick);
        ctx.strokeStyle = 'rgba(212,189,117,0.72)'; ctx.lineWidth = 1;
        ctx.beginPath();
        for (let row = Math.floor(top / 82); row <= (top + height + 18) / 82; row++) {
            for (let col = Math.floor(left / 105); col <= (left + width + 18) / 105; col++) {
                const x = col * 105 + wrap(col * 23 + row * 37, 80);
                const y = row * 82 + wrap(row * 27 + col * 19, 66);
                const bend = 2 + Math.sin(tick / 13 + col * 0.6 + row) * 1.7 + wind * 9;
                for (let blade = 0; blade < 5; blade++) {
                    const gx = x + blade * 2;
                    const length = 7 + (blade % 3) * 2;
                    ctx.moveTo(gx, y);
                    ctx.quadraticCurveTo(gx + bend * 0.24, y - length * 0.63, gx + bend + blade - 2, y - length);
                }
            }
        }
        ctx.stroke();
    }

    function drawWastelandGround(ctx, size, rand) {
        const shades = ['#242c28', '#72715a', '#4d5950', '#8b8069'];
        for (let i = 0; i < 43; i++) {
            const x = rand() * size, y = rand() * size, rx = 28 + rand() * 104, ry = 14 + rand() * 52;
            for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
                const px = x + dx, py = y + dy;
                if (px + rx < 0 || py + ry < 0 || px - rx > size || py - ry > size) continue;
                ctx.save(); ctx.translate(px, py); ctx.scale(rx, ry);
                const wash = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
                wash.addColorStop(0, shades[i % 3] + '81'); wash.addColorStop(1, shades[i % 3] + '00');
                ctx.fillStyle = wash; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
            }
        }
        for (let i = 0; i < 2750; i++) {
            const x = rand() * size, y = rand() * size;
            ctx.fillStyle = shades[i % 4] + (i % 7 ? '65' : 'bb');
            ctx.fillRect(x, y, 0.7 + rand() * 3.7, 0.5 + rand() * 1.45);
        }
        for (let i = 0; i < 110; i++) {
            const x = 28 + rand() * (size - 56), y = 28 + rand() * (size - 56), length = 4 + rand() * 18;
            ctx.save(); ctx.translate(x, y); ctx.rotate(rand() * Math.PI * 2);
            ctx.lineWidth = i % 4 ? 0.7 : 1.3; ctx.strokeStyle = shades[0] + 'b0';
            ctx.beginPath(); ctx.moveTo(-length, 0); ctx.lineTo(-length * 0.48, -3); ctx.lineTo(length * 0.14, 1);
            ctx.lineTo(length * 0.5, -2); ctx.lineTo(length, 0);
            ctx.moveTo(length * 0.14, 1); ctx.lineTo(length * 0.11, 6); ctx.lineTo(length * 0.67, 9);
            ctx.stroke(); ctx.restore();
        }
        for (let i = 0; i < 23; i++) {
            const x = 35 + rand() * (size - 70), y = 35 + rand() * (size - 70);
            ctx.save(); ctx.translate(x, y); ctx.rotate(rand() * 0.7 - 0.35);
            ctx.fillStyle = '#24272055'; ctx.beginPath(); ctx.ellipse(8, 0, 16, 5, 0.2, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#302b25'; ctx.lineWidth = 2.6;
            ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(-2, -11); ctx.lineTo(3, -21); ctx.lineTo(1, -29);
            ctx.moveTo(-2, -11); ctx.lineTo(-9, -16); ctx.lineTo(-12, -23);
            ctx.moveTo(2, -20); ctx.lineTo(10, -24); ctx.lineTo(13, -30); ctx.stroke();
            ctx.strokeStyle = '#a090705e'; ctx.lineWidth = 0.8;
            ctx.beginPath(); ctx.moveTo(1, 1); ctx.lineTo(-1, -10); ctx.lineTo(4, -21); ctx.stroke(); ctx.restore();
        }
    }

    function drawCanyonGround(ctx, size, rand) {
        for (let i = 0; i < 42; i++) {
            const x = rand() * size, y = rand() * size, rx = 44 + rand() * 130, ry = rx * (0.24 + rand() * 0.38);
            const color = ['#d9ae78', '#79503c', '#b48759', '#907653'][i % 4];
            for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
                if (x + dx + rx < 0 || x + dx - rx > size || y + dy + ry < 0 || y + dy - ry > size) continue;
                ctx.save(); ctx.translate(x + dx, y + dy); ctx.scale(rx, ry);
                const dust = ctx.createRadialGradient(-0.19, 0, 0, 0, 0, 1);
                dust.addColorStop(0, color + '8a'); dust.addColorStop(1, color + '00');
                ctx.fillStyle = dust; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
            }
        }
        for (let i = 0; i < 2000; i++) {
            const x = rand() * size, y = rand() * size, r = 0.35 + rand() * 2;
            ctx.fillStyle = i % 3 ? '#edc18d71' : '#593f3276';
            ctx.fillRect(x, y, r * 1.9, r * 0.62);
        }
        for (let i = 0; i < 55; i++) {
            const x = 24 + rand() * (size - 48), y = 24 + rand() * (size - 48);
            const r = 2 + rand() * 6;
            ctx.save(); ctx.translate(x,y); ctx.rotate(rand() * Math.PI);
            drawCanyonRock(ctx, r); ctx.restore();
        }
    }

    function drawTerracotta(ctx, width, height, rand) {
        const face = ctx.createLinearGradient(0, 0, width * 0.25, height);
        face.addColorStop(0, '#e0a077'); face.addColorStop(0.35, '#b96444');
        face.addColorStop(0.8, '#925238'); face.addColorStop(1, '#6e3c30');
        ctx.fillStyle = face; ctx.fillRect(0, 0, width, height);
        for (let i = 0; i < height / 3; i++) {
            const y = (i + rand() * 0.85) * 3, tilt = (rand() - 0.5) * height * 0.16;
            ctx.strokeStyle = i % 4 ? '#6a382c75' : '#f7be8da0';
            ctx.lineWidth = 0.45 + rand() * 1.9;
            ctx.beginPath(); ctx.moveTo(0, y);
            ctx.lineTo(width * 0.22, y + tilt); ctx.lineTo(width * 0.52, y + tilt * 0.08);
            ctx.lineTo(width * 0.79, y + tilt * 0.42); ctx.lineTo(width, y - tilt * 0.55); ctx.stroke();
        }
        for (let i = 0; i < width * height / 19; i++) {
            const x = rand() * width, y = rand() * height;
            ctx.fillStyle = i % 3 ? '#62332742' : '#f8c79573';
            ctx.fillRect(x, y, 0.4 + rand() * 2.6, 0.4 + rand() * 1.4);
        }
        const bevel = Math.max(2, Math.min(width, height) * 0.1);
        ctx.fillStyle = '#f5b58a80'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(width, 0);
        ctx.lineTo(width - bevel, bevel); ctx.lineTo(bevel, bevel); ctx.lineTo(0, height); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#4e2e2c90'; ctx.beginPath(); ctx.moveTo(width, 0); ctx.lineTo(width, height);
        ctx.lineTo(0, height); ctx.lineTo(bevel, height - bevel); ctx.lineTo(width - bevel, height - bevel); ctx.closePath(); ctx.fill();
    }

    function drawCanyonRock(ctx, radius) {
        ctx.fillStyle = '#653e31'; ctx.beginPath(); ctx.moveTo(-radius, -radius * 0.25);
        ctx.lineTo(-radius * 0.32, -radius * 0.83); ctx.lineTo(radius * 0.65, -radius * 0.56);
        ctx.lineTo(radius, radius * 0.16); ctx.lineTo(radius * 0.3, radius * 0.66); ctx.lineTo(-radius * 0.76, radius * 0.44);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#bc8561'; ctx.beginPath(); ctx.moveTo(-radius, -radius * 0.25);
        ctx.lineTo(-radius * 0.32, -radius * 0.83); ctx.lineTo(radius * 0.65, -radius * 0.56);
        ctx.lineTo(radius * 0.19, radius * 0.12); ctx.closePath(); ctx.fill();
    }

    function drawCanyonEdges(ctx, left, top, width, height, tick, mapWidth, mapHeight) {
        const right = left + width, bottom = top + height;
        ctx.fillStyle = '#614439';
        if (left < 0) ctx.fillRect(left, top, -left, height);
        if (top < 0) ctx.fillRect(left, top, width, -top);
        if (right > mapWidth) ctx.fillRect(mapWidth, top, right - mapWidth, height);
        if (bottom > mapHeight) ctx.fillRect(left, mapHeight, width, bottom - mapHeight);
        const edges = [
            [0, 0, 0, mapWidth, left, right, top],
            [mapWidth, 0, Math.PI / 2, mapHeight, top, bottom, mapWidth - right],
            [mapWidth, mapHeight, Math.PI, mapWidth, mapWidth - right, mapWidth - left, mapHeight - bottom],
            [0, mapHeight, -Math.PI / 2, mapHeight, mapHeight - bottom, mapHeight - top, left]
        ];
        for (let side = 0; side < edges.length; side++) {
            const [x, y, angle, span, start, end, distance] = edges[side];
            if (distance > 190) continue;
            const step = 24, phase = (terrainSeed % 997) * 0.071 + side * 2.1;
            const cornerBlend = u => smoothUnit(Math.min(Math.abs(u), Math.abs(span - u)) / 105);
            const ridge = u => canyonRidge(u, span, side);
            const heightAt = u => 86 + (22 * Math.cos(u * 0.015 - phase) + 13 * Math.sin(u * 0.028 + phase)) * cornerBlend(u);
            const first = Math.max(-160, Math.floor((start - 128) / step) * step);
            const last = Math.min(span + 160, Math.ceil((end + 128) / step) * step);
            if (first >= last) continue;
            ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
            ctx.beginPath(); ctx.moveTo(-650, -650); ctx.lineTo(span + 650, -650);
            ctx.lineTo(span, 0); ctx.lineTo(span, 145); ctx.lineTo(0, 145); ctx.lineTo(0, 0);
            ctx.closePath(); ctx.clip();
            const layers = [['#805346', 1.2], ['#aa7156', 1], ['#c28a64', 0.85], ['#a66951', 0.64],
                ['#8f5743', 0.43], ['#b67855', 0.33], ['#744838', 0.14], ['#694435', 0]];
            const band = (u, level, i) => ridge(u) - heightAt(u) * level + Math.sin(u * 0.041 + i * 0.61) * 3;
            for (let i = layers.length - 1; i >= 0; i--) {
                const [color, level] = layers[i];
                ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(first, -650);
                for (let u = first; u <= last; u += step) ctx.lineTo(u, band(u, level, i));
                ctx.lineTo(last, -650); ctx.closePath(); ctx.fill();
            }
            for (let u = first; u < last; u += step) {
                const rand = seeded(Math.imul(u, 1597) ^ terrainSeed ^ (side * 997));
                const px = u + rand() * step, py = ridge(u) - heightAt(u) - 48 - rand() * 150;
                const r = 17 + rand() * 31;
                ctx.fillStyle = rand() < 0.49 ? '#61413442' : '#d5976841';
                ctx.beginPath(); ctx.moveTo(px - r, py + 9); ctx.lineTo(px - r * 0.42, py - r * 0.53);
                ctx.lineTo(px + r * 0.89, py - r * 0.24); ctx.lineTo(px + r * 0.57, py + r * 0.32);
                ctx.closePath(); ctx.fill();
            }
            const sediment = ctx.createLinearGradient(0, -12, 0, 71);
            sediment.addColorStop(0, '#694335c5'); sediment.addColorStop(0.46, '#a17049a3'); sediment.addColorStop(1, '#b68a5700');
            ctx.fillStyle = sediment; ctx.beginPath(); ctx.moveTo(first, -14);
            for (let u = first; u <= last; u += step) ctx.lineTo(u, ridge(u) - 6);
            for (let u = last; u >= first; u -= step) ctx.lineTo(u, ridge(u) + 43 + Math.sin(u * 0.027 + phase) * 9);
            ctx.closePath(); ctx.fill();
            const firstStone = Math.max(step, first + step);
            for (let u = firstStone; u < Math.min(span - 24, last - step); u += step) {
                const rand = seeded(Math.imul(u, 1087) ^ terrainSeed ^ (side * 2731));
                const d = ridge(u), offset = (rand() - 0.5) * 22, ledge = heightAt(u) * (0.25 + rand() * 0.42), r = 4 + rand() * 7;
                const rockX = u + offset, rockY = d - ledge;
                ctx.strokeStyle = '#59372a83'; ctx.lineWidth = 0.7 + rand() * 1.7;
                ctx.beginPath(); ctx.moveTo(rockX - r * 0.6, d - heightAt(u) + 7);
                ctx.lineTo(rockX + r, rockY - 10); ctx.lineTo(rockX - r * 0.5, rockY + 10);
                ctx.lineTo(rockX + r * 0.36, d - 3); ctx.stroke();
                ctx.save(); ctx.translate(rockX + rand() * 15, d + 6 + rand() * 29); ctx.rotate(rand() * 5);
                drawCanyonRock(ctx, r * 0.42); ctx.restore();
                if (rand() < 0.57) continue;
                const cycle = 670 + rand() * 410, travel = (rand() - 0.5) * 0.65;
                const age = tick > 0 && window.effectsEnabled !== false ? wrap(tick + rand() * cycle, cycle) : cycle;
                const fall = Math.max(0, age - 14), impact = 19, roll = Math.max(0, Math.min(1, (fall - impact) / 61));
                const detached = age >= 14 && age < 121;
                if (detached) {
                    ctx.fillStyle = '#4d302a9c'; ctx.beginPath();
                    ctx.ellipse(rockX, rockY, r * 0.82, r * 0.52, -0.14, 0, Math.PI * 2); ctx.fill();
                }
                const along = rockX + (detached ? travel * Math.min(fall, 80) : age < 14 ? Math.sin(age * 2.4) * 0.55 : 0);
                const inward = detached ? rockY + (d - rockY) * Math.min(1, fall / impact) ** 2 + (1 - (1 - roll) ** 2) * 117 : rockY;
                const hop = detached ? Math.abs(Math.sin(roll * 14)) * (1 - roll) * 12 : 0;
                const worldX = x + along * Math.cos(angle) - inward * Math.sin(angle);
                const worldY = y + along * Math.sin(angle) + inward * Math.cos(angle);
                if (detached && biomeSpawns.some(s => worldX + r > s.x && worldX - r < s.x + s.w &&
                    worldY + r > s.y && worldY - r < s.y + s.h)) continue;
                ctx.save();
                if (detached) ctx.globalAlpha = Math.min(1, (121 - age) / 21);
                else if (age >= 121 && age < 168) ctx.globalAlpha = smoothUnit((age - 121) / 47);
                if (age < 32) {
                    ctx.fillStyle = '#edb88c92';
                    for (let i = 0; i < 6; i++) {
                        const chip = Math.max(0, age - i * 1.5);
                        ctx.fillRect(rockX + (i - 2) * (1 + chip * 0.3), rockY + 2 + chip * chip * 0.072, 1.2 + i % 3, 1.6);
                    }
                }
                ctx.fillStyle = '#291b1660'; ctx.beginPath();
                ctx.ellipse(along + 2, inward + 3, r * 0.84, r * 0.37, 0, 0, Math.PI * 2); ctx.fill();
                ctx.translate(along, inward - hop); ctx.rotate(detached ? fall * 0.17 : 0);
                drawCanyonRock(ctx, r);
                ctx.restore();
            }
            ctx.restore();
        }
    }

    function drawAcidPools(ctx, left, top, width, height, tick, preview) {
        const rain = preview ? 0 : acidRainStrength();
        for (let row = Math.max(0, Math.floor((top - 82) / ACID_CELL)); row <= Math.floor((top + height + 82) / ACID_CELL); row++) {
            for (let col = Math.max(0, Math.floor((left - 109) / ACID_CELL)); col <= Math.floor((left + width + 109) / ACID_CELL); col++) {
                const pool = acidPool(col, row, preview);
                const size = acidPoolSize(pool, tick, preview);
                if (size <= 0.01) continue;
                ctx.save(); ctx.translate(pool.x, pool.y); ctx.scale(pool.rx * size, pool.ry * size);
                if (!pool.permanent) {
                    const spread = 1 - size;
                    ctx.fillStyle = '#a3b75b';
                    for (let i = 0; i < 7; i++) {
                        const angle = pool.phase + i * 2.4, pulse = wrap(tick / 29 + i * 0.37, 1);
                        const distance = 0.87 + spread * (0.12 + i % 3 * 0.19) + pulse * 0.13;
                        ctx.globalAlpha = spread * rain * (1 - pulse) * 0.68;
                        ctx.beginPath(); ctx.ellipse(Math.cos(angle) * distance, Math.sin(angle) * distance,
                            0.026 + pulse * 0.08, 0.022 + pulse * 0.052, angle, 0, Math.PI * 2); ctx.fill();
                    }
                    ctx.globalAlpha = 1;
                }
                ctx.beginPath();
                for (let i = 0; i <= 36; i++) {
                    const angle = i * Math.PI / 18;
                    const edge = acidPoolEdge(pool, angle);
                    const x = Math.cos(angle) * edge, y = Math.sin(angle) * edge;
                    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                }
                ctx.closePath();
                ctx.strokeStyle = '#20261b'; ctx.lineWidth = 0.14; ctx.stroke();
                const liquid = ctx.createLinearGradient(-0.55, -1, 0.32, 0.96);
                liquid.addColorStop(0, '#a2a95a'); liquid.addColorStop(0.24, '#748b38');
                liquid.addColorStop(0.72, '#354b24'); liquid.addColorStop(1, '#849443');
                ctx.fillStyle = liquid; ctx.fill(); ctx.clip();
                {
                    for (let i = 0; i < 5; i++) {
                        const angle = pool.phase + i * 2.4 + tick * 0.004;
                        const x = Math.cos(angle) * 0.52, y = Math.sin(angle) * 0.52;
                        const swirl = ctx.createRadialGradient(x, y, 0, x, y, 0.43);
                        swirl.addColorStop(0, i % 2 ? '#b7bc6448' : '#233b254d'); swirl.addColorStop(1, '#73854600');
                        ctx.fillStyle = swirl; ctx.fillRect(x - 0.43, y - 0.43, 0.86, 0.86);
                    }
                    ctx.strokeStyle = '#d6d98546'; ctx.lineWidth = 0.026; ctx.beginPath();
                    for (let i = 0; i <= 43; i++) {
                        const angle = i * Math.PI * 2 / 43;
                        const edge = acidPoolEdge(pool, angle) * (0.91 + Math.sin(tick * 0.07 + i * 0.21) * 0.019);
                        if (i === 0) ctx.moveTo(Math.cos(angle) * edge, Math.sin(angle) * edge);
                        else ctx.lineTo(Math.cos(angle) * edge, Math.sin(angle) * edge);
                    }
                    ctx.closePath(); ctx.stroke();
                }
                ctx.strokeStyle = '#e5eca380'; ctx.lineWidth = 0.012;
                for (let i = 0; i < (rain > 0.2 ? 17 : 10); i++) {
                    const life = wrap(tick * (i < 10 ? 0.011 : 0.027) + i * 0.33 + pool.phase, 1);
                    const x = Math.sin(i * 73 + pool.phase) * 0.77, y = Math.cos(i * 61 + pool.phase) * 0.76;
                    ctx.globalAlpha = (1 - life) * 0.85; ctx.beginPath();
                    ctx.ellipse(x, y, 0.02 + life * 0.16, 0.015 + life * 0.11, 0, 0, Math.PI * 2); ctx.stroke();
                    if (life < 0.22) {
                        ctx.fillStyle = '#dce687'; ctx.beginPath(); ctx.ellipse(x, y - life * 0.23, 0.016, 0.024, 0, 0, Math.PI * 2); ctx.fill();
                    }
                }
                ctx.restore();
            }
        }
    }

    function drawMushroomSoil(ctx, size, rand) {
        const beds = [];
        for (let i = 0; i < 34; i++) {
            const x = rand() * size, y = rand() * size;
            const rx = 47 + rand() * 101, ry = 33 + rand() * 65;
            beds.push({ x, y, rx, ry });
        }
        for (const { x, y, rx, ry } of beds) {
            for (let i = 0; i < 108; i++) {
                const angle = rand() * Math.PI * 2, distance = Math.sqrt(rand()) * 0.92;
                const px = wrap(x + Math.cos(angle) * rx * distance, size);
                const py = wrap(y + Math.sin(angle) * ry * distance, size);
                const radius = 0.55 + rand() * 1.75;
                ctx.fillStyle = ['#263a2b62', '#82935558', '#a2b36a3e'][i % 3];
                ctx.beginPath(); ctx.ellipse(px, py, radius, radius * 0.57, angle, 0, Math.PI * 2); ctx.fill();
            }
        }
        for (let i = 0; i < 2300; i++) {
            const x = rand() * size, y = rand() * size;
            ctx.fillStyle = ['#aabe783b', '#20322858', '#9c81573e'][i % 3];
            ctx.fillRect(x, y, 0.6 + rand() * 1.35, 0.55 + rand() * 0.8);
        }
        for (let i = 0; i < 185; i++) {
            const bed = beds[i % beds.length], angle = rand() * Math.PI * 2;
            const route = 0.45 + rand() * 0.6;
            const x = wrap(bed.x + Math.cos(angle) * bed.rx * route, size);
            const y = wrap(bed.y + Math.sin(angle) * bed.ry * route, size);
            const leaf = 3.5 + rand() * 6;
            if (x < 12 || x > size - 12 || y < 12 || y > size - 12) continue;
            ctx.save(); ctx.translate(x, y); ctx.rotate(rand() * Math.PI * 2);
            ctx.fillStyle = ['#8b6d439e', '#af9256a6', '#634e399f', '#8798498a'][i % 4];
            ctx.beginPath(); ctx.moveTo(-leaf * 0.65, 1);
            ctx.quadraticCurveTo(-leaf * 0.16, -leaf * 0.59, leaf, -0.9);
            ctx.quadraticCurveTo(leaf * 0.16, leaf * 0.52, -leaf * 0.65, 1); ctx.fill();
            ctx.strokeStyle = '#d5b77d62'; ctx.lineWidth = 0.62;
            ctx.beginPath(); ctx.moveTo(-leaf * 0.76, 1.4); ctx.quadraticCurveTo(0, -1.2, leaf * 0.75, -0.9); ctx.stroke();
            ctx.restore();
        }
        for (let i = 0; i < 43; i++) {
            const x = 24 + rand() * (size - 48), y = 24 + rand() * (size - 48);
            const length = 11 + rand() * 10;
            ctx.save(); ctx.translate(x, y); ctx.rotate(rand() * Math.PI * 2);
            ctx.strokeStyle = '#9cad6e9c'; ctx.lineWidth = 0.85;
            ctx.beginPath(); ctx.moveTo(-length, 1); ctx.quadraticCurveTo(0, -2, length, 0); ctx.stroke();
            for (let leaf = 0; leaf < 7; leaf++) for (const side of [-1, 1]) {
                const reach = length * (0.55 - leaf * 0.065) * side;
                const px = (leaf - 3.9) * length * 0.25;
                ctx.fillStyle = (leaf + i) % 3 === 0 ? '#879f59a6' : '#5f804db5';
                ctx.beginPath(); ctx.moveTo(px, 0);
                ctx.quadraticCurveTo(px + length * 0.08, reach * 0.83, px + length * 0.46, reach);
                ctx.quadraticCurveTo(px + length * 0.37, reach * 0.28, px, 0); ctx.fill();
            }
            ctx.restore();
        }
    }

    const mushroomArt = [];
    function mushroomSprite(species) {
        if (mushroomArt[species]) return mushroomArt[species];
        const art = surface(96, 112), ctx = art.getContext('2d'), rand = seeded(6419 + species * 769);
        const { cap, rise, stalk } = MUSHROOMS[species];
        const b = 32, lip = -b * stalk, crown = lip - b * rise;
        ctx.translate(48, 94);

        ctx.fillStyle = '#22302199';
        ctx.beginPath(); ctx.ellipse(b * 0.15, 1, b * 0.87, b * 0.22, -0.08, 0, Math.PI * 2); ctx.fill();
        const stem = ctx.createLinearGradient(-b * 0.26, 0, b * 0.27, 0);
        stem.addColorStop(0, '#8b785b'); stem.addColorStop(0.4, '#e5d6ac'); stem.addColorStop(1, '#a38f67');
        ctx.fillStyle = stem; ctx.beginPath(); ctx.moveTo(-b * 0.21, lip);
        ctx.bezierCurveTo(-b * 0.15, lip * 0.62, -b * 0.14, -b * 0.2, -b * 0.25, -2);
        ctx.quadraticCurveTo(-b * 0.04, b * 0.14, b * 0.27, -1);
        ctx.bezierCurveTo(b * 0.17, -b * 0.28, b * 0.2, lip * 0.69, b * 0.25, lip);
        ctx.closePath(); ctx.fill();

        if (species === 0) {
            ctx.fillStyle = '#d9c7a1'; ctx.beginPath();
            ctx.ellipse(0, lip + b * 0.51, b * 0.29, b * 0.09, 0.12, 0, Math.PI * 2); ctx.fill();
        }
        if (species !== 1) {
            ctx.fillStyle = species === 2 ? '#b79257' : '#c7b389';
            ctx.beginPath(); ctx.ellipse(0, lip, b * 0.96, b * 0.23, 0, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#58443168'; ctx.lineWidth = 0.85; ctx.beginPath();
            for (let i = -5; i <= 5; i++) {
                ctx.moveTo(i * b * 0.047, lip + b * 0.04);
                ctx.lineTo(i * b * 0.169, lip + b * (0.21 - Math.abs(i) * 0.027));
            }
            ctx.stroke();
        }

        const paint = ctx.createLinearGradient(-b * 0.37, crown, b * 0.44, lip + b * 0.17);
        cap.forEach((color, i) => paint.addColorStop(i / 2, color));
        ctx.fillStyle = paint; ctx.beginPath();
        if (species === 1) {
            ctx.moveTo(-b * 0.04, crown);
            ctx.bezierCurveTo(-b * 1.3, crown, -b * 1.37, lip - b * 0.04, -b * 0.3, lip + b * 0.05);
            ctx.bezierCurveTo(b * 1.24, lip + b * 0.42, b * 1.32, crown, -b * 0.04, crown);
        } else if (species === 4) {
            ctx.moveTo(-b, crown + b * 0.07);
            ctx.bezierCurveTo(-b * 0.89, crown - b * 0.24, -b * 0.33, crown + b * 0.2, -b * 0.13, crown + b * 0.2);
            ctx.bezierCurveTo(b * 0.23, crown + b * 0.27, b * 0.66, crown - b * 0.26, b, crown + b * 0.05);
            ctx.quadraticCurveTo(b * 0.62, lip + b * 0.3, 0, lip + b * 0.23);
            ctx.quadraticCurveTo(-b * 0.54, lip + b * 0.29, -b, crown + b * 0.07);
        } else if (species === 5) {
            ctx.moveTo(-b * 0.89, lip);
            ctx.bezierCurveTo(-b * 0.86, crown + b * 0.28, -b * 0.44, crown, 0, crown);
            ctx.bezierCurveTo(b * 0.64, crown, b * 0.83, crown + b * 0.5, b * 0.87, lip);
            for (let i = 4; i >= -4; i--) ctx.lineTo(i * b * 0.19, lip + b * (i % 2 ? 0.21 : 0.06));
        } else {
            ctx.moveTo(-b, lip);
            ctx.bezierCurveTo(-b * 0.86, lip - b * rise * 0.61, -b * 0.48, crown, -b * 0.06, crown);
            ctx.bezierCurveTo(b * 0.51, crown, b * 0.88, lip - b * rise * 0.52, b, lip);
            ctx.bezierCurveTo(b * 0.79, lip + b * 0.16, -b * 0.79, lip + b * 0.19, -b, lip);
        }
        ctx.closePath(); ctx.save(); ctx.fill(); ctx.clip();
        for (let i = 0; i < (species === 0 ? 28 : 55); i++) {
            const x = (rand() - 0.5) * b * 1.86, y = crown + rand() * (lip - crown + b * 0.13);
            const fleck = species === 0 || species === 5 ? 1 + rand() * 2 : 0.35 + rand() * 0.95;
            ctx.fillStyle = species === 0 ? (i % 4 ? '#f6e7c5' : '#d9bb94') : (i % 3 ? '#e9d3a05e' : '#4e382a50');
            ctx.beginPath(); ctx.ellipse(x, y, fleck, fleck * (species === 5 ? 0.32 : 0.62), rand() * Math.PI, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
        if (species === 1) {
            ctx.fillStyle = '#5f4b33'; ctx.beginPath();
            ctx.ellipse(-b * 0.03, crown + b * 0.12, b * 0.115, b * 0.054, 0, 0, Math.PI * 2); ctx.fill();
        }
        return (mushroomArt[species] = art);
    }

    function drawMushroomSites(ctx, left, top, width, height, obstacles, preview) {
        const visible = [];
        for (let row = Math.floor((top - 15) / SPORE_SPACING); row <= Math.floor((top + height + 85) / SPORE_SPACING); row++) {
            for (let col = Math.floor((left - 55) / SPORE_SPACING); col <= Math.floor((left + width + 55) / SPORE_SPACING); col++) {
                for (const site of mushroomSites(col, row)) {
                    if (site.x + site.size < left || site.x - site.size > left + width ||
                        site.y + site.size * 0.3 < top || site.y - site.size * 2.4 > top + height) continue;
                    if (!mushroomOnObstacle(site, obstacles)) visible.push(site);
                }
            }
        }
        visible.sort((a, b) => a.y - b.y);
        for (const site of visible) {
            if (site.mound) {
                drawTruffle(ctx, site, preview ? undefined : truffles.get(site.key));
                continue;
            }
            if (!preview && (mushroomHits.get(site.key) || 0) >= 5) continue;
            const sprite = mushroomSprite(site.species), scale = site.size / 32;
            const hit = !preview && mushroomImpacts.get(site.key), puffball = !preview && site.species === 1;
            const cloud = puffball && sporeClouds.get(site.key);
            const age = hit ? biomeTick - hit.tick : cloud ? biomeTick - cloud.started : 38;
            const settle = Math.max(0, 1 - age / 32) ** 2;
            const untilPuff = site.puffTime - biomeTick % 705;
            const swell = puffball && !hit && !cloud && untilPuff >= 0 && untilPuff < 20
                ? -0.15 * (1 - untilPuff / 20) : 0;
            const pulse = hit && puffball ? Math.cos(age * 0.54) * 0.33 * settle :
                !hit && puffball && cloud ? Math.sin((age + 3) * 0.24) * 0.15 * settle : swell;
            const bend = hit ? hit.direction * (puffball ? 0.19 : 0.33) * Math.cos(age * 0.39) * settle : 0;
            const sx = scale * (1 + pulse * 0.65), sy = scale * (1 - pulse);
            if (bend || pulse) {
                ctx.save(); ctx.translate(site.x, site.y); ctx.rotate(bend);
                ctx.drawImage(sprite, -48 * sx, -94 * sy, sprite.width * sx, sprite.height * sy);
                ctx.restore();
            } else ctx.drawImage(sprite, site.x - 48 * scale, site.y - 94 * scale, sprite.width * scale, sprite.height * scale);
        }
    }

    function drawTruffle(ctx, site, drop) {
        if (drop?.collector) return;
        const age = drop ? biomeTick - drop.started : 0;
        const hop = drop ? Math.sin(Math.PI * Math.min(age / 25, 1)) : 0;
        ctx.save(); ctx.translate(site.x, site.y);
        ctx.fillStyle = '#18181176';
        ctx.beginPath(); ctx.ellipse(0, 1.5, drop ? 8 + hop * 2 : 12, 3.4, 0, 0, Math.PI * 2); ctx.fill();
        if (drop) {
            ctx.translate(0, -5 - hop * 19);
            ctx.rotate(hop * (age / 12 - 0.85));
            drawTruffleBody(ctx);
        } else {
            const dirt = ctx.createLinearGradient(0, -7, 0, 2);
            dirt.addColorStop(0, '#9f8054'); dirt.addColorStop(1, '#51412d');
            ctx.fillStyle = dirt;
            ctx.beginPath(); ctx.moveTo(-11, 1);
            ctx.bezierCurveTo(-8, -3, -7, -6, -3, -5);
            ctx.quadraticCurveTo(3, -10, 7, -3); ctx.lineTo(11, 1);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#c3a471a0';
            for (const [x, y] of [[-6, -2], [-2, -4], [2, -5], [5, -2], [1, 0]]) ctx.fillRect(x, y, 1.25, 0.75);
        }
        ctx.restore();
    }

    function drawTruffleBody(ctx) {
        const skin = ctx.createRadialGradient(-3, -4, 0.5, 0, 0, 11);
        skin.addColorStop(0, '#a07958'); skin.addColorStop(0.46, '#644531'); skin.addColorStop(1, '#2a211a');
        ctx.fillStyle = skin; ctx.strokeStyle = '#302219'; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.moveTo(-9, -1);
        ctx.quadraticCurveTo(-10, -6, -5, -7);
        ctx.quadraticCurveTo(-3, -10, 1, -8);
        ctx.quadraticCurveTo(6, -8, 7, -4);
        ctx.quadraticCurveTo(11, -1, 8, 3);
        ctx.quadraticCurveTo(7, 8, 1, 7);
        ctx.quadraticCurveTo(-4, 9, -6, 5);
        ctx.quadraticCurveTo(-10, 4, -9, -1);
        ctx.closePath(); ctx.fill(); ctx.stroke();

        const rand = seeded(2237);
        for (let i = 0; i < 24; i++) {
            const angle = i * 2.4, distance = Math.sqrt(rand());
            const x = Math.cos(angle) * distance * 7.7, y = Math.sin(angle) * distance * 6.6;
            const radius = 0.42 + rand() * 1.03;
            ctx.fillStyle = '#37271dcc';
            ctx.beginPath(); ctx.ellipse(x + 0.35, y + 0.35, radius, radius * 0.77, angle, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = i % 4 === 0 ? '#c09b70' : '#98704c';
            ctx.beginPath(); ctx.ellipse(x - 0.18, y - 0.27, radius * 0.73, radius * 0.47, angle, 0, Math.PI * 2); ctx.fill();
        }
    }

    function drawTruffleAbsorption(ctx, width, height, camX, camY, viewer, obstacles) {
        for (const drop of truffles.values()) {
            if (!drop.collector) continue;
            const age = biomeTick - drop.picked;
            if (age >= 44 || drop.collector.alive === false) continue;
            const unit = drop.collector;
            const opacity = vehicleVisibility(viewer, unit, obstacles);
            if (opacity <= 0) continue;
            const x = unit.x + unit.w / 2 - camX, y = unit.y + unit.h / 2 - camY;
            if (x < -85 || y < -85 || x > width + 85 || y > height + 85) continue;
            const startX = drop.site.x - camX, startY = drop.site.y - camY - 5;
            const direction = Math.sign(x - startX) || 1;
            const point = t => {
                const arc = Math.sin(Math.PI * t);
                return [startX + (x - startX) * t - direction * arc * 14, startY + (y - startY) * t - arc * 28];
            };
            ctx.save();
            const rich = window.effectsEnabled !== false;
            if (rich && age < 28) {
                ctx.lineCap = 'round';
                for (let i = 0; i < 9; i++) {
                    const t = smoothUnit((age - i * 1.65) / 22);
                    if (t <= 0 || t >= 1) continue;
                    const [px, py] = point(t), [nx, ny] = point(Math.min(1, t + 0.065));
                    ctx.strokeStyle = i % 2 ? '#ddaa5f' : '#ffe2a2';
                    ctx.globalAlpha = opacity * (1 - i / 9) * Math.min(1, (28 - age) / 9) * 0.66;
                    ctx.lineWidth = 1.2 + (1 - i / 9) * 2.2;
                    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx, ny); ctx.stroke();
                }
            }
            if (age < 22) {
                const t = smoothUnit(age / 22), [px, py] = point(t);
                const scale = 1 + Math.sin(Math.PI * t) * 0.16 - 0.83 * smoothUnit((t - 0.58) / 0.42);
                ctx.save(); ctx.globalAlpha = opacity * (1 - smoothUnit((t - 0.79) / 0.21));
                ctx.translate(px, py); ctx.rotate(direction * t * 1.75); ctx.scale(scale, scale);
                drawTruffleBody(ctx); ctx.restore();
            }
            if (age >= 17) {
                const t = (age - 17) / 27, radius = Math.max(unit.w, unit.h) * (0.29 + t * 0.62);
                ctx.globalAlpha = opacity * (1 - t) ** 1.8 * (rich ? 0.85 : 0.43);
                const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
                light.addColorStop(0, '#fff0b5cf'); light.addColorStop(0.54, '#efbb5860'); light.addColorStop(1, '#e9a54700');
                ctx.fillStyle = light; ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
                if (rich) for (let i = 0; i < 13; i++) {
                    const angle = i * 2.4 + t * 0.55, reach = radius * (0.62 + i % 4 * 0.14);
                    const px = x + Math.cos(angle) * reach, py = y + Math.sin(angle) * reach * 0.75;
                    const grain = 1 + (1 - t) * (i % 3) * 0.75;
                    ctx.save(); ctx.translate(px, py); ctx.rotate(angle);
                    ctx.fillStyle = i % 3 ? '#ffe0a0' : '#f0ad4b';
                    ctx.beginPath(); ctx.moveTo(-grain, 0); ctx.lineTo(0, -grain * 0.64);
                    ctx.lineTo(grain, 0); ctx.lineTo(0, grain * 0.64); ctx.closePath(); ctx.fill();
                    ctx.restore();
                }
            }
            ctx.restore();
        }
    }

    function drawGround(ctx, left, top, width, height, type = current(), tick = biomeTick, obstacles, preview = false,
        mapWidth = typeof worldWidth === 'number' ? worldWidth : 900, mapHeight = typeof worldHeight === 'number' ? worldHeight : 700) {
        type = type === 'night' ? 'forest' : normalize(type);
        const tileType = type;
        let patterns = groundPatterns.get(ctx);
        if (!patterns) { patterns = new Map(); groundPatterns.set(ctx, patterns); }
        if (!patterns.has(tileType)) {
            if (!groundTiles.has(tileType)) groundTiles.set(tileType, makeGround(tileType));
            patterns.set(tileType, ctx.createPattern(groundTiles.get(tileType), 'repeat'));
        }
        ctx.fillStyle = patterns.get(tileType);
        ctx.fillRect(left, top, width, height);
        if (type === 'coast') {
            ctx.save();
            ctx.beginPath(); ctx.rect(left, top, width, height); ctx.clip();
            drawShore(ctx, left, top, width, height, tick);
            if (tick > 0 && window.effectsEnabled !== false) drawShoreWildlife(ctx, left, top, width, height, tick);
            ctx.restore();
        } else if (type === 'steppe') {
            ctx.save();
            drawSteppeGrass(ctx, left, top, width, height, tick);
            ctx.restore();
        } else if (type === 'mushroom') {
            drawMushroomSites(ctx, left, top, width, height, obstacles, preview);
        } else if (type === 'wasteland') {
            drawAcidPools(ctx, left, top, width, height, tick, preview);
        } else if (type === 'canyon') {
            drawCanyonEdges(ctx, left, top, width, height, tick, mapWidth, mapHeight);
        }
        drawWaterOil(ctx, left, top, width, height, type);
    }

    function addOilToWater(x, y, amount) {
        const type = current();
        if ((type !== 'swamp' && type !== 'rain') || window.effectsEnabled === false ||
            !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(amount) || amount < 0) return false;
        if (!groundTiles.has(type)) groundTiles.set(type, makeGround(type));
        const pools = type === 'swamp' ? swampWater : rainWater;
        for (let index = 0; index < pools.length; index++) {
            const pool = pools[index];
            const cx = pool.x + Math.round((x - pool.x) / 768) * 768;
            const cy = pool.y + Math.round((y - pool.y) / 768) * 768;
            const px = x - cx, py = y - cy;
            if (Math.abs(px) > pool.rx || Math.abs(py) > pool.ry) continue;
            let inside = false;
            for (let i = 0, j = pool.points.length - 1; i < pool.points.length; j = i++) {
                const a = pool.points[i], b = pool.points[j];
                if ((a[1] > py) !== (b[1] > py) && px < (b[0] - a[0]) * (py - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
            }
            if (!inside) continue;
            if (amount > 0) {
                const key = type + ':' + index + ':' + cx + ':' + cy;
                let stain = waterOil.get(key);
                if (!stain) {
                    if (waterOil.size >= 64) waterOil.delete(waterOil.keys().next().value);
                    stain = { ...pool, x: cx, y: cy, type, amount: 0 };
                    waterOil.set(key, stain);
                }
                stain.amount = Math.min(10000, stain.amount + amount * 0.2);
            }
            return true;
        }
        return false;
    }

    function drawWaterOil(ctx, left, top, width, height, type) {
        if (window.effectsEnabled === false) return;
        for (const stain of waterOil.values()) {
            if (stain.type !== type || stain.x + stain.rx < left || stain.x - stain.rx > left + width ||
                stain.y + stain.ry < top || stain.y - stain.ry > top + height) continue;
            ctx.save(); ctx.translate(stain.x, stain.y);
            const points = stain.points;
            ctx.beginPath();
            const last = points[points.length - 1];
            ctx.moveTo((last[0] + points[0][0]) / 2, (last[1] + points[0][1]) / 2);
            for (let i = 0; i < points.length; i++) {
                const next = points[(i + 1) % points.length];
                ctx.quadraticCurveTo(points[i][0], points[i][1], (points[i][0] + next[0]) / 2, (points[i][1] + next[1]) / 2);
            }
            ctx.closePath();
            ctx.globalAlpha = (1 - Math.exp(-stain.amount / (15 + stain.rx * stain.ry * 0.03))) * 0.9;
            ctx.fillStyle = '#030807'; ctx.fill();
            ctx.restore();
        }
    }

    function coatingProfile(w, h, rand, snow) {
        const base = snow ? 1.5 + rand() * h * 0.08 : 1 + rand() * h * 0.07;
        const mounds = Array.from({ length: 1 + Math.floor(rand() * 3) }, () => ({
            x: rand() * w, width: w * (0.12 + rand() * 0.45),
            depth: h * (snow ? 0.04 + rand() * 0.19 : 0.05 + rand() * 0.3)
        }));
        const tilt = (rand() - 0.5) * h * (snow ? 0.12 : 0.24);
        return Array.from({ length: 21 }, (_, i) => {
            const x = i * w / 20;
            let depth = base + tilt * (i / 20 - 0.5);
            for (const mound of mounds) depth += mound.depth * Math.exp(-(((x - mound.x) / mound.width) ** 2) * 2);
            return [x, Math.max(1.5, Math.min(h * 0.46, depth))];
        });
    }
    function coatingPath(c, profile, w, h, offset, bottom) {
        c.beginPath(); c.moveTo(0, bottom ? h : 0); c.lineTo(w, bottom ? h : 0);
        const y = depth => bottom ? h - depth + offset : depth + offset;
        c.lineTo(w, y(profile[profile.length - 1][1]));
        for (let i = profile.length - 1; i > 0; i--) {
            const p = profile[i], next = profile[i - 1];
            c.quadraticCurveTo(p[0], y(p[1]), (p[0] + next[0]) / 2, y((p[1] + next[1]) / 2));
        }
        c.lineTo(0, y(profile[0][1])); c.closePath();
    }
    function makeWall(type, width, height, seed, kind = 'wall') {
        const tile = surface(width, height), c = tile.getContext('2d');
        const rand = seeded(seed);
        const w = width, h = height;
        if (type === 'lava' && kind === 'woodenWall') {
            const soot = c.createLinearGradient(0, 0, 0, h);
            soot.addColorStop(0, 'rgba(25,20,20,0.37)');
            soot.addColorStop(1, 'rgba(17,13,14,0.63)');
            c.fillStyle = soot; c.fillRect(0, 0, w, h);
            for (let i = 0; i < 7; i++) {
                const x = rand() * w;
                c.strokeStyle = i % 2 ? 'rgba(10,9,10,0.46)' : 'rgba(124,74,54,0.27)';
                c.lineWidth = 0.7 + rand();
                c.beginPath(); c.moveTo(x, 0);
                c.quadraticCurveTo(x + (rand() - 0.5) * 5, h * 0.5, x + (rand() - 0.5) * 7, h);
                c.stroke();
            }
            c.fillStyle = 'rgba(211,94,51,0.16)'; c.fillRect(1, h - 3, w - 2, 2);
        } else if (type === 'lava') {
            const stone = c.createLinearGradient(0, 0, w, h);
            stone.addColorStop(0, '#49332f'); stone.addColorStop(0.45, '#251b1b'); stone.addColorStop(1, '#100f12');
            c.fillStyle = stone; c.fillRect(0, 0, w, h);
            c.fillStyle = 'rgba(177,113,80,0.22)'; c.fillRect(1, 1, w - 2, 2);
            c.strokeStyle = 'rgba(6,7,9,0.72)'; c.lineWidth = 2;
            c.strokeRect(1, 1, w - 2, h - 2);
            for (let i = 0; i < 5; i++) {
                const x = rand() * w, y = rand() * h;
                patch(c, x, y, 2 + rand() * w * 0.13, 1 + rand() * h * 0.08,
                    rand, i % 2 ? 'rgba(7,8,10,0.48)' : 'rgba(98,57,47,0.23)');
            }
            for (let i = 0; i < 2; i++) {
                const x = rand() * w, y = rand() * h;
                const x2 = Math.max(2, Math.min(w - 2, x + (rand() - 0.5) * w * 0.6));
                const y2 = Math.max(2, Math.min(h - 2, y + (rand() - 0.5) * h * 0.6));
                c.strokeStyle = 'rgba(91,24,12,0.65)'; c.lineWidth = 4;
                c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke();
                c.strokeStyle = 'rgba(241,96,31,0.64)'; c.lineWidth = 1.2;
                c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke();
            }
        } else if (type === 'snow') {
            const frost = c.createLinearGradient(0, 0, w, h);
            frost.addColorStop(0, 'rgba(188,216,226,0.28)'); frost.addColorStop(1, 'rgba(128,167,187,0.04)');
            c.fillStyle = frost; c.fillRect(0, 0, w, h);
            for (let i = 0; i < 5; i++) patch(c, rand() * w, rand() * h, 3 + rand() * w * 0.25, 2 + rand() * 4, rand, 'rgba(215,231,234,0.16)');
            const edge = coatingProfile(w, h, rand, true);
            for (let layer = 0; layer < 3; layer++) {
                c.fillStyle = ['rgba(19,36,44,0.42)', '#acc7d1', '#e7efef'][layer];
                const offset = layer === 0 ? 3 : layer === 1 ? 1.5 : 0;
                coatingPath(c, edge, w, h, offset, false); c.fill();
            }
            c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(1, 1, w - 2, 1);
            const icicles = Math.floor(rand() * 4);
            for (let i = 0; i < icicles; i++) {
                const index = 1 + Math.floor(rand() * 18), [x, y] = edge[index];
                c.fillStyle = 'rgba(198,225,232,0.7)';
                c.beginPath(); c.moveTo(x - 1, y); c.lineTo(x, y + 3 + rand() * 5); c.lineTo(x + 1.5, y); c.fill();
            }
            if (rand() > 0.45) patch(c, rand() * w, h - 1, w * (0.12 + rand() * 0.28), 1 + rand() * 3, rand, 'rgba(218,234,237,0.48)');
        } else if (type === 'desert') {
            c.fillStyle = 'rgba(162,125,67,0.15)'; c.fillRect(0, 0, w, h);
            for (let i = 0; i < 4; i++) patch(c, rand() * w, rand() * h, 3 + rand() * w * 0.28, 1 + rand() * h * 0.07, rand, 'rgba(200,163,99,0.18)');
            const edge = coatingProfile(w, h, rand, false);
            const drift = c.createLinearGradient(0, h * 0.5, 0, h);
            drift.addColorStop(0, '#d1b37b'); drift.addColorStop(0.65, '#b2935c'); drift.addColorStop(1, '#8d703f');
            coatingPath(c, edge, w, h, -1, true); c.fillStyle = 'rgba(226,199,146,0.6)'; c.fill();
            coatingPath(c, edge, w, h, 0, true); c.fillStyle = drift; c.fill();
            c.save(); c.clip();
            for (let ripple = 0; ripple < 3; ripple++) {
                c.strokeStyle = 'rgba(229,201,148,0.18)'; c.lineWidth = 0.6;
                c.beginPath();
                for (let i = 0; i < edge.length; i++) {
                    const [x, depth] = edge[i], yy = h - depth + 2.5 + ripple * 2;
                    if (i === 0) c.moveTo(x, yy); else c.lineTo(x, yy);
                }
                c.stroke();
            }
            c.restore();
            if (rand() > 0.25) {
                const top = coatingProfile(w, Math.max(6, h * 0.25), rand, false);
                coatingPath(c, top, w, h, 0, false); c.fillStyle = 'rgba(197,163,103,0.72)'; c.fill();
            }
        } else if (type === 'forest' || type === 'swamp') {
            const heavy = type === 'swamp';
            const damp = c.createLinearGradient(0, h * 0.2, 0, h);
            damp.addColorStop(0, 'rgba(29,43,33,0)');
            damp.addColorStop(0.7, heavy ? 'rgba(32,49,35,0.26)' : 'rgba(54,58,40,0.08)');
            damp.addColorStop(1, heavy ? 'rgba(24,39,29,0.65)' : 'rgba(51,55,39,0.3)');
            c.fillStyle = damp; c.fillRect(0, 0, w, h);
            for (let i = 0; i < (heavy ? 9 : 3); i++) {
                const x = rand() * w, y = h * (0.15 + rand() * 0.5), length = h * (0.2 + rand() * 0.6);
                c.strokeStyle = heavy ? 'rgba(27,42,31,0.36)' : 'rgba(53,60,43,0.18)';
                c.lineWidth = 0.7 + rand() * (heavy ? 2 : 0.8);
                c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 1, y + length * 0.4, x - 1, Math.min(h, y + length)); c.stroke();
            }
            const mossSide = rand() > 0.5 ? 1 : -1;
            for (let i = 0; i < (heavy ? 95 : 30); i++) {
                const along = rand();
                const x = mossSide > 0 ? w - rand() ** 2 * w * 0.3 : rand() ** 2 * w * 0.3;
                const y = along * h;
                c.fillStyle = i % 3 ? (heavy ? 'rgba(92,118,64,0.6)' : 'rgba(89,110,62,0.42)') : 'rgba(151,159,101,0.3)';
                c.fillRect(x, y, 0.6 + rand() * 1.7, 0.5 + rand() * 1.2);
            }
            for (let i = 0; i < (heavy ? 45 : 25); i++) {
                const x = rand() * w, y = h - rand() ** 2 * h * 0.2;
                c.fillStyle = heavy ? 'rgba(35,52,35,0.48)' : 'rgba(97,102,73,0.24)';
                c.fillRect(x, y, 0.6 + rand() * 1.5, 0.7);
            }
            if (heavy) {
                c.strokeStyle = 'rgba(157,185,161,0.18)'; c.lineWidth = 0.7;
                c.beginPath(); c.moveTo(w * 0.12, h - 2); c.quadraticCurveTo(w * 0.5, h - 4, w * 0.9, h - 2); c.stroke();
            }
        } else if (type === 'rain') {
            const sheen = c.createLinearGradient(0, 0, w, h);
            sheen.addColorStop(0, 'rgba(200,223,229,0.17)'); sheen.addColorStop(0.4, 'rgba(13,27,32,0.18)'); sheen.addColorStop(1, 'rgba(4,12,17,0.3)');
            c.fillStyle = sheen; c.fillRect(0, 0, w, h);
            c.strokeStyle = 'rgba(164,193,207,0.17)'; c.lineWidth = 0.7;
            for (let i = 0; i < 7; i++) {
                const x = rand() * w, y = rand() * h;
                c.beginPath(); c.moveTo(x, y); c.lineTo(x - 1, Math.min(h, y + 4 + rand() * 12)); c.stroke();
            }
        }
        for (let i = 0; i < w * h * 0.1; i++) {
            c.fillStyle = type === 'lava'
                ? (i % 11 === 0 ? 'rgba(230,98,43,0.21)' : 'rgba(8,8,10,0.24)')
                : (i % 3 ? 'rgba(238,224,189,0.12)' : 'rgba(9,13,11,0.14)');
            c.fillRect(rand() * w, rand() * h, 0.7, 0.7);
        }
        return tile;
    }
    // Cached transparent coatings preserve each wall's material, damage and collision shape.
    function drawWallCover(ctx, obj, type = current()) {
        if (obj.type !== 'wall' && obj.type !== 'woodenWall') return;
        if (type === 'canyon') return;
        if (type === 'night' || (type === 'forest' && obj.theme === 'hell')) return;
        if (type === 'snow' && obj.type === 'woodenWall' && obj.woodSnowMelted) return;
        let seed = (Math.imul(Math.floor(obj.x), 73856093) ^ Math.imul(Math.floor(obj.y), 19349663)) >>> 0;
        seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b) >>> 0;
        seed = (seed ^ (seed >>> 16)) >>> 0;
        if (type === 'forest' && seed % 5 !== 0) return;
        const w = Math.max(1, Math.min(256, Math.ceil(obj.w))), h = Math.max(1, Math.min(256, Math.ceil(obj.h)));
        let coating = wallTextures.get(obj);
        if (!coating || coating.type !== type || coating.w !== w || coating.h !== h) {
            coating = { type, w, h, image: makeWall(type, w, h, seed, obj.type) };
            wallTextures.set(obj, coating);
        }
        ctx.drawImage(coating.image, obj.x, obj.y, obj.w, obj.h);
    }

    function drawWall(ctx, obj, type = current()) {
        ctx.save();
        const wx = obj.x, wy = obj.y, ww = obj.w, wh = obj.h;
        if (type === 'canyon') {
            if (obj.canyonBoulder) {
                ctx.translate(wx + ww / 2, wy + wh / 2);
                ctx.fillStyle = '#452c2566';
                ctx.beginPath(); ctx.ellipse(6, 9, ww * 0.47, wh * 0.43, 0.43, 0, Math.PI * 2); ctx.fill();
                ctx.scale(ww / 48, wh / 39);
                drawCanyonRock(ctx, 24);
                ctx.restore(); return;
            }
            let texture = wallTextures.get(obj);
            if (!texture || texture.type !== type || texture.w !== ww || texture.h !== wh) {
                const art = surface(Math.max(1, Math.min(256, Math.ceil(ww))), Math.max(1, Math.min(256, Math.ceil(wh))));
                const rock = art.getContext('2d');
                drawTerracotta(rock, art.width, art.height, seeded(Math.imul(wx, 1097) ^ Math.imul(wy, 7561)));
                texture = { type, w: ww, h: wh, image: art };
                wallTextures.set(obj, texture);
            }
            ctx.drawImage(texture.image, wx, wy, ww, wh);
            ctx.restore(); return;
        }
        // Metallic/Industrial Block
        const grad = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
        grad.addColorStop(0, '#555');
        grad.addColorStop(0.5, '#333');
        grad.addColorStop(1, '#222');
        ctx.fillStyle = grad;
        ctx.fillRect(wx, wy, ww, wh);

        // Inner bevel
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#666';
        ctx.beginPath(); ctx.moveTo(wx+ww, wy); ctx.lineTo(wx, wy); ctx.lineTo(wx, wy+wh); ctx.stroke();
        ctx.strokeStyle = '#111';
        ctx.beginPath(); ctx.moveTo(wx+ww, wy); ctx.lineTo(wx+ww, wy+wh); ctx.lineTo(wx, wy+wh); ctx.stroke();

        // Rivets on corners
        ctx.fillStyle = '#111';
        const m = 4;
        ctx.fillRect(wx+m, wy+m, 2, 2);
        ctx.fillRect(wx+ww-m-2, wy+m, 2, 2);
        ctx.fillRect(wx+m, wy+wh-m-2, 2, 2);
        ctx.fillRect(wx+ww-m-2, wy+wh-m-2, 2, 2);

        // Simple X brace pattern in center for industrial feel
        ctx.strokeStyle = 'rgba(0,0,0,0.3)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(wx + 4, wy + 4); ctx.lineTo(wx + ww - 4, wy + wh - 4);
        ctx.moveTo(wx + ww - 4, wy + 4); ctx.lineTo(wx + 4, wy + wh - 4);
        ctx.stroke();

        drawWallCover(ctx, obj, type);
        ctx.restore();
    }

    const boxPalettes = {
        // Oak, northern spruce, mesquite and baldcypress heartwood.
        forest: { face: '#9b7043', light: '#c29a62', dark: '#533922', grain: '#715135', trim: '#473d33', accent: '#617b42' },
        snow: { face: '#d3c39f', light: '#eee1c1', dark: '#867e6d', grain: '#aea388', trim: '#667077', accent: '#e6f0ec' },
        desert: { face: '#a36642', light: '#c78e5a', dark: '#613a2e', grain: '#794630', trim: '#65504a', accent: '#dfc287' },
        swamp: { face: '#87664d', light: '#b18d69', dark: '#44362e', grain: '#684c3b', trim: '#3d493e', accent: '#6f8953' },
        lava: { face: '#614033', light: '#966854', dark: '#261c1b', grain: '#3c2a26', trim: '#2c2929', accent: '#c35a30' },
        coast: { face: '#935747', light: '#c2a18e', dark: '#553536', grain: '#64383b', trim: '#525d5d', accent: '#88afa6' },
        steppe: { face: '#a37d4e', light: '#d0ae76', dark: '#61472e', grain: '#785532', trim: '#635743', accent: '#ccba83' },
        tundra: { face: '#c9bba0', light: '#ede3cc', dark: '#736c5f', grain: '#9d8c74', trim: '#515b5d', accent: '#c1d4d0' },
        mushroom: { face: '#aa8066', light: '#d8b18c', dark: '#50362f', grain: '#593a34', trim: '#484235', accent: '#8d9660' },
        canyon: { face: '#9a8069', light: '#d9b996', dark: '#584033', grain: '#674a3a', trim: '#51443d', accent: '#c9a486' },
        wasteland: { face: '#777062', light: '#a8a08d', dark: '#39352d', grain: '#565044', trim: '#44473a', accent: '#747d50' }
    };

    function drawRegionalGrain(ctx, type, p, x, y, length, breadth, vertical, rand) {
        if (type !== 'coast' && type !== 'steppe' && type !== 'tundra' && type !== 'mushroom' && type !== 'wasteland' && type !== 'canyon') return;
        if (length < 9 || breadth < 3) return;
        ctx.save(); ctx.translate(x, y);
        if (vertical) { ctx.translate(breadth, 0); ctx.rotate(Math.PI / 2); }
        ctx.beginPath(); ctx.rect(0, 0, length, breadth); ctx.clip();
        for (let i = 0; i < Math.max(3, Math.floor(breadth * 0.9)); i++) {
            const stripe = rand() * breadth, lean = (rand() - 0.5) * (type === 'tundra' ? 1.3 : 3);
            const start = rand() * length * 0.2, end = length * (0.7 + rand() * 0.3);
            ctx.strokeStyle = i % 3 ? p.grain : p.light;
            ctx.globalAlpha = i % 3 ? 0.43 : 0.55;
            ctx.lineWidth = type === 'tundra' ? 0.48 : 0.85;
            ctx.beginPath(); ctx.moveTo(start, stripe);
            ctx.bezierCurveTo(length * 0.3, stripe + lean, length * 0.73, stripe - lean, end, stripe + lean * 0.4);
            ctx.stroke();
        }
        if (type === 'steppe') {
            ctx.fillStyle = p.light; ctx.globalAlpha = 0.49;
            for (let i = 0; i < length * 0.42; i++) ctx.fillRect(rand() * length, rand() * breadth, 1.2 + rand() * 2.8, 0.6);
        }
        if (type === 'canyon') {
            const center = breadth * 0.54, knot = length * (0.26 + rand() * 0.45);
            ctx.strokeStyle = p.dark; ctx.globalAlpha = 0.67;
            for (let i = 1; i < 4; i++) {
                ctx.lineWidth = 0.7;
                ctx.beginPath(); ctx.moveTo(knot - 3.4 * i, center);
                ctx.quadraticCurveTo(knot + 0.8, center - i * 1.8, knot + i * 4.4, center);
                ctx.quadraticCurveTo(knot - 0.2, center + i * 1.25, knot - 3.4 * i, center);
                ctx.stroke();
            }
        }
        if (type === 'mushroom') {
            for (let i = 0; i < 2; i++) {
                const start = length * (0.08 + rand() * 0.32), end = length * (0.58 + rand() * 0.39);
                const low = breadth * (0.23 + rand() * 0.29), high = low + breadth * 0.34;
                ctx.globalAlpha = 0.56;
                ctx.fillStyle = i ? p.accent : p.light;
                ctx.beginPath(); ctx.moveTo(start, low);
                ctx.bezierCurveTo(start + length * 0.17, high, end - length * 0.17, low * 0.6, end, high);
                ctx.bezierCurveTo(end - length * 0.19, high + breadth * 0.17, start + length * 0.13, high + breadth * 0.14, start, low);
                ctx.fill();
                ctx.strokeStyle = p.grain; ctx.lineWidth = 0.84;
                ctx.beginPath(); ctx.moveTo(start, low);
                ctx.bezierCurveTo(start + length * 0.17, high, end - length * 0.17, low * 0.6, end, high);
                ctx.stroke();
            }
        }
        if (type === 'coast' || type === 'tundra') {
            ctx.fillStyle = p.light; ctx.globalAlpha = type === 'coast' ? 0.4 : 0.58;
            ctx.fillRect(0, 0, length, Math.min(2.5, breadth * 0.22));
            if (type === 'tundra') {
                ctx.fillStyle = p.dark; ctx.globalAlpha = 0.55;
                for (let i = 0; i < length * 0.12; i++) ctx.fillRect(rand() * length, rand() * 2, 0.7 + rand() * 2.5, 0.55);
            }
        }
        ctx.restore();
    }

    const barrelTextures = new WeakMap();

    function makeBarrel(type, w, h, seed) {
        const tile = surface(w, h), c = tile.getContext('2d');
        const rand = seeded(seed);
        const p = boxPalettes[type === 'rain' || type === 'night' ? 'forest' : type] || boxPalettes.forest;
        const rim = h * 0.15;
        // A bowed body and individual staves make the silhouette read as a barrel.
        c.beginPath(); c.moveTo(w * 0.09, rim); c.quadraticCurveTo(0, h * 0.48, w * 0.09, h * 0.87);
        c.quadraticCurveTo(w * 0.5, h * 1.02, w * 0.91, h * 0.87);
        c.quadraticCurveTo(w, h * 0.48, w * 0.91, rim); c.closePath();
        c.fillStyle = p.dark; c.fill(); c.save(); c.clip();
        const wood = c.createLinearGradient(0, 0, w, 0);
        wood.addColorStop(0, p.dark); wood.addColorStop(0.25, p.face); wood.addColorStop(0.53, p.light);
        wood.addColorStop(0.76, p.face); wood.addColorStop(1, p.dark);
        c.fillStyle = wood; c.fillRect(0, 0, w, h);
        for (let stave = 0; stave < 5; stave++) {
            drawRegionalGrain(c, type, p, w * (0.09 + stave * 0.16), rim, h * 0.73, w * 0.16, true, rand);
        }
        for (let i = 1; i < 7; i++) {
            const x = w * i / 7;
            c.strokeStyle = 'rgba(30,20,14,0.5)'; c.lineWidth = Math.max(0.6, w * 0.018);
            c.beginPath(); c.moveTo(w * 0.5 + (x - w * 0.5) * 0.83, rim);
            c.quadraticCurveTo(x, h * 0.5, w * 0.5 + (x - w * 0.5) * 0.83, h * 0.9); c.stroke();
            c.strokeStyle = 'rgba(255,225,180,0.15)'; c.lineWidth = 0.7;
            c.beginPath(); c.moveTo(x + w * 0.025, h * 0.23); c.quadraticCurveTo(x + w * 0.04, h * 0.5, x + w * 0.02, h * 0.78); c.stroke();
        }
        for (let i = 0; i < 12; i++) {
            const x = w * (0.12 + rand() * 0.76), y = h * (0.2 + rand() * 0.6);
            c.strokeStyle = i % 2 ? 'rgba(255,229,188,0.14)' : 'rgba(31,20,13,0.24)'; c.lineWidth = 0.7;
            c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 1, y + h * 0.08, x, y + h * (0.1 + rand() * 0.13)); c.stroke();
        }
        if (type === 'rain' || type === 'swamp' || type === 'lava') {
            c.fillStyle = type === 'rain' ? 'rgba(26,45,49,0.24)' : type === 'swamp' ? 'rgba(36,53,35,0.27)' : 'rgba(20,12,10,0.26)';
            c.fillRect(0, 0, w, h);
        }
        for (const y of [h * 0.32, h * 0.69]) {
            const band = c.createLinearGradient(0, y, 0, y + h * 0.1);
            band.addColorStop(0, '#202529'); band.addColorStop(0.45, '#737875'); band.addColorStop(1, '#24282a');
            c.fillStyle = band; c.fillRect(0, y, w, Math.max(3, h * 0.09));
            for (const x of [0.22, 0.5, 0.78]) {
                c.fillStyle = '#b3b3a6'; c.beginPath(); c.arc(w * x, y + h * 0.045, Math.max(0.7, w * 0.018), 0, Math.PI * 2); c.fill();
            }
        }
        c.restore();
        c.beginPath(); c.ellipse(w / 2, rim, w * 0.41, h * 0.12, 0, 0, Math.PI * 2);
        c.fillStyle = p.dark; c.fill(); c.strokeStyle = '#292723'; c.lineWidth = Math.max(1, w * 0.035); c.stroke();
        c.save(); c.clip(); c.fillStyle = p.face; c.fillRect(w * 0.1, rim - h * 0.09, w * 0.8, h * 0.18);
        if (type === 'mushroom') drawRegionalGrain(c, type, p, w * 0.1, rim - h * 0.09, w * 0.8, h * 0.18, false, rand);
        c.strokeStyle = 'rgba(35,22,15,0.48)'; c.lineWidth = 0.7;
        for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(w * 0.1, rim + i * h * 0.045); c.lineTo(w * 0.9, rim + i * h * 0.045); c.stroke(); }
        if (type === 'snow') { c.fillStyle = 'rgba(230,241,240,0.7)'; c.fillRect(w * 0.08, rim - h * 0.12, w * 0.84, h * 0.055); }
        if (type === 'desert') { c.fillStyle = 'rgba(222,190,126,0.48)'; c.fillRect(w * 0.08, rim - h * 0.12, w * 0.84, h * 0.04); }
        if (type === 'rain') { c.fillStyle = 'rgba(177,210,218,0.24)'; c.fillRect(w * 0.18, rim - h * 0.07, w * 0.5, h * 0.025); }
        c.restore();
        // A small dark plug hints at the barrel's volatile contents without obscuring the wood.
        c.fillStyle = '#342c24'; c.beginPath(); c.ellipse(w * 0.61, rim, w * 0.045, h * 0.023, 0, 0, Math.PI * 2); c.fill();
        // The wick is part of the cached barrel texture while unlit.
        c.lineCap = 'round';
        c.beginPath(); c.moveTo(w * 0.61, rim); c.quadraticCurveTo(w * 0.66, h * 0.07, w * 0.72, h * 0.02);
        c.strokeStyle = '#302920'; c.lineWidth = Math.max(1.5, w * 0.048); c.stroke();
        c.strokeStyle = '#c6af7b'; c.lineWidth = Math.max(0.7, w * 0.021); c.stroke();
        return tile;
    }

    function drawBarrel(ctx, obj, type = current()) {
        const w = Math.max(1, Math.min(256, Math.ceil(obj.w))), h = Math.max(1, Math.min(256, Math.ceil(obj.h)));
        let texture = barrelTextures.get(obj);
        if (!texture || texture.type !== type || texture.w !== w || texture.h !== h) {
            const seed = (Math.imul(Math.floor(obj.x), 73856093) ^ Math.imul(Math.floor(obj.y), 19349663)) >>> 0;
            texture = { type, w, h, image: makeBarrel(type, w, h, seed) };
            barrelTextures.set(obj, texture);
        }
        ctx.drawImage(texture.image, obj.x, obj.y, obj.w, obj.h);
        if (obj.barrelFuseTicks > 0) {
            const duration = obj.barrelFuseDuration || 15;
            const remaining = Math.max(0, Math.min(1, obj.barrelFuseTicks / duration));
            const elapsed = duration - obj.barrelFuseTicks;
            const x0 = obj.x + obj.w * 0.61, y0 = obj.y + obj.h * 0.15;
            const x1 = obj.x + obj.w * 0.66, y1 = obj.y + obj.h * 0.07;
            const x2 = obj.x + obj.w * 0.72, y2 = obj.y + obj.h * 0.02;
            const inverse = 1 - remaining;
            const x = inverse * inverse * x0 + 2 * inverse * remaining * x1 + remaining * remaining * x2;
            const y = inverse * inverse * y0 + 2 * inverse * remaining * y1 + remaining * remaining * y2;
            const sway = Math.sin(elapsed * 0.55) * 1.1;
            const height = Math.max(5, obj.h * 0.16) * (0.93 + Math.sin(elapsed * 0.63) * 0.07);
            ctx.save(); ctx.lineCap = 'round';
            // Darken the consumed part of the wick as the ember moves towards the plug.
            ctx.strokeStyle = '#3c3026'; ctx.lineWidth = Math.max(1.6, obj.w * 0.052);
            ctx.beginPath(); ctx.moveTo(x, y);
            ctx.quadraticCurveTo(x1 + (x2 - x1) * remaining, y1 + (y2 - y1) * remaining, x2, y2); ctx.stroke();
            ctx.fillStyle = 'rgba(92,82,70,0.35)';
            ctx.beginPath(); ctx.ellipse(x + sway, y - height * 1.45, 2.3, 1.5, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#b74720';
            ctx.beginPath(); ctx.moveTo(x - 2.8, y + 1); ctx.quadraticCurveTo(x - 3.5, y - height * 0.4, x + sway, y - height);
            ctx.quadraticCurveTo(x + 3.8, y - height * 0.42, x + 2.5, y + 1); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#f18b31';
            ctx.beginPath(); ctx.moveTo(x - 1.9, y); ctx.quadraticCurveTo(x - 2, y - height * 0.35, x + sway * 0.6, y - height * 0.76);
            ctx.quadraticCurveTo(x + 2.6, y - height * 0.32, x + 1.8, y); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#ffe2a0';
            ctx.beginPath(); ctx.moveTo(x - 1, y); ctx.quadraticCurveTo(x - 1.1, y - height * 0.25, x + sway * 0.2, y - height * 0.48);
            ctx.quadraticCurveTo(x + 1.2, y - height * 0.2, x + 1, y); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#f4ba68';
            ctx.beginPath(); ctx.arc(x + 3 + sway, y - height * 0.75, 0.7, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        }
    }

    function makeWoodenWall(type, w, h, seed) {
        const tile = surface(w, h), c = tile.getContext('2d');
        const rand = seeded(seed);
        const woodType = type === 'rain' || type === 'night' ? 'forest' : type;
        const p = boxPalettes[woodType] || boxPalettes.forest;
        const horizontal = w >= h;
        const length = horizontal ? w : h;
        const breadth = horizontal ? h : w;
        c.save();
        if (!horizontal) { c.translate(w, 0); c.rotate(Math.PI / 2); }

        c.fillStyle = p.dark;
        c.fillRect(0, 0, length, breadth);
        const boards = Math.max(2, Math.min(10, Math.round(breadth / 16)));
        const boardHeight = breadth / boards;
        for (let board = 0; board < boards; board++) {
            const top = board * boardHeight;
            c.fillStyle = p.face;
            c.fillRect(1, top + 0.6, Math.max(0, length - 2), Math.max(0, boardHeight - 1));
            const plank = c.createLinearGradient(0, top, 0, top + boardHeight);
            plank.addColorStop(0, p.light);
            plank.addColorStop(1, p.dark);
            c.fillStyle = plank;
            c.globalAlpha = board % 2 ? 0.15 : 0.23;
            c.fillRect(1, top + 0.6, Math.max(0, length - 2), Math.max(0, boardHeight - 1));
            c.globalAlpha = 1;
            drawRegionalGrain(c, woodType, p, 1, top + 1, length - 2, boardHeight - 2, false, rand);
            c.strokeStyle = 'rgba(24, 17, 12, 0.42)';
            c.lineWidth = 0.8;
            c.beginPath(); c.moveTo(0, top + boardHeight); c.lineTo(length, top + boardHeight); c.stroke();

            if (length > 80 && boardHeight > 5) {
                const joint = length * (board % 2 ? 0.63 : 0.34) + (rand() - 0.5) * length * 0.08;
                c.strokeStyle = 'rgba(24, 17, 12, 0.36)';
                c.beginPath(); c.moveTo(joint, top + 1); c.lineTo(joint, top + boardHeight - 1); c.stroke();
            }

            const grainCount = Math.max(2, Math.min(5, Math.floor(boardHeight / 3)));
            for (let grain = 0; grain < grainCount; grain++) {
                const gy = top + 2 + rand() * Math.max(1, boardHeight - 4);
                const start = 2 + rand() * length * 0.17;
                const end = length * (0.72 + rand() * 0.24);
                c.strokeStyle = grain % 2 ? 'rgba(251, 226, 189, 0.14)' : p.grain;
                c.globalAlpha = grain % 2 ? 1 : 0.44;
                c.lineWidth = 0.6 + rand() * 0.35;
                c.beginPath(); c.moveTo(start, gy);
                c.quadraticCurveTo(length * (0.35 + rand() * 0.3), gy + (rand() - 0.5) * 3, end, gy + (rand() - 0.5) * 2);
                c.stroke();
            }
            c.globalAlpha = 1;
            if (length >= 35 && boardHeight >= 8 && rand() > 0.4) {
                const kx = length * (0.2 + rand() * 0.6), ky = top + boardHeight * (0.35 + rand() * 0.3);
                c.strokeStyle = p.grain; c.globalAlpha = 0.55; c.lineWidth = 0.8;
                c.beginPath(); c.ellipse(kx, ky, 2.5 + rand() * 2, 1.2, 0, 0, Math.PI * 2); c.stroke();
                c.fillStyle = p.dark; c.fillRect(kx - 0.6, ky - 0.4, 1.2, 0.8);
                c.globalAlpha = 1;
            }
            if (length >= 25 && boardHeight >= 6) {
                for (const fraction of [0.08, 0.92]) {
                    const nailX = length * fraction, nailY = top + boardHeight * 0.5;
                    c.fillStyle = p.trim;
                    c.beginPath(); c.arc(nailX, nailY, 0.9, 0, Math.PI * 2); c.fill();
                    c.fillStyle = 'rgba(231, 226, 208, 0.3)';
                    c.fillRect(nailX - 0.3, nailY - 0.5, 0.5, 0.5);
                }
            }
        }
        c.strokeStyle = 'rgba(18, 16, 12, 0.62)'; c.lineWidth = 1;
        c.strokeRect(0.5, 0.5, Math.max(0, length - 1), Math.max(0, breadth - 1));
        c.restore();
        return tile;
    }

    function drawWoodenWall(ctx, obj, type = current()) {
        if (obj.type !== 'woodenWall') return;
        const w = Math.max(1, Math.min(256, Math.ceil(obj.w)));
        const h = Math.max(1, Math.min(256, Math.ceil(obj.h)));
        let texture = woodenWallTextures.get(obj);
        if (!texture || texture.type !== type || texture.w !== w || texture.h !== h) {
            const seed = (Math.imul(Math.floor(obj.x), 73856093) ^ Math.imul(Math.floor(obj.y), 19349663)) >>> 0;
            texture = { type, w, h, image: makeWoodenWall(type, w, h, seed) };
            woodenWallTextures.set(obj, texture);
        }
        ctx.drawImage(texture.image, obj.x, obj.y, obj.w, obj.h);
    }

    const woodRotTextures = new WeakMap();
    function drawWoodenWallRot(ctx, obj) {
        const amount = Math.min(1, obj.woodRotAmount || 0);
        if (amount <= 0) return;
        const stage = Math.max(1, Math.ceil(amount * 16));
        const sites = obj.woodRotSites || [{ x: 0.5, y: 0.5 }];
        const key = stage + ':' + sites.length + ':' + obj.w + ':' + obj.h;
        let texture = woodRotTextures.get(obj);
        if (!texture || texture.key !== key) {
            const w = Math.max(1, Math.min(256, Math.ceil(obj.w))), h = Math.max(1, Math.min(256, Math.ceil(obj.h)));
            const image = surface(w, h), c = image.getContext('2d');
            const rand = seeded((Math.imul(obj.x | 0, 73856093) ^ Math.imul(obj.y | 0, 19349663)) >>> 0);
            const spread = 0.18 + stage / 16 * 0.95;
            const distanceAt = (x, y) => Math.min(...sites.map(site => Math.hypot((x / w - site.x) * w, (y / h - site.y) * h))) / Math.max(w, h);
            for (const site of sites) {
                const radius = Math.max(w, h) * spread;
                const stain = c.createRadialGradient(site.x * w, site.y * h, 0, site.x * w, site.y * h, radius);
                stain.addColorStop(0, 'rgba(30,33,21,0.87)'); stain.addColorStop(0.48, 'rgba(52,53,31,0.7)');
                stain.addColorStop(0.82, 'rgba(79,76,43,0.4)'); stain.addColorStop(1, 'rgba(79,76,43,0)');
                c.fillStyle = stain; c.fillRect(0, 0, w, h);
            }
            const horizontal = w >= h;
            for (let i = 0; i < Math.min(260, w * h / 12); i++) {
                const x = rand() * w, y = rand() * h, length = 1.3 + rand() * 4;
                const distance = distanceAt(x, y);
                if (distance > spread * (0.55 + rand() * 0.45)) continue;
                c.fillStyle = i % 4 ? 'rgba(22,27,19,0.65)' : 'rgba(110,118,73,0.52)';
                patch(c, x, y, horizontal ? length : 0.8, horizontal ? 0.8 : length, rand, c.fillStyle);
                if (i % 5 === 0) {
                    c.strokeStyle = 'rgba(125,129,83,0.3)'; c.lineWidth = 0.6;
                    c.beginPath(); c.moveTo(x, y);
                    c.quadraticCurveTo(x + (horizontal ? 3 : 1), y + (horizontal ? 1 : 3), x + (horizontal ? 7 : 0), y + (horizontal ? 0 : 7)); c.stroke();
                }
            }
            texture = { key, image }; woodRotTextures.set(obj, texture);
        }
        ctx.save();
        ctx.globalAlpha *= Math.min(1, amount * 6);
        ctx.drawImage(texture.image, obj.x, obj.y, obj.w, obj.h);
        ctx.restore();
    }

    function drawWoodenWallBurn(ctx, obj, frame = window.frameCount || 0, outline = null) {
        const charAmount = obj.woodCharAmount || 0;
        if (!obj.burning && charAmount <= 0) return;
        let art = woodenWallBurnArt.get(obj);
        if (!art || art.w !== obj.w || art.h !== obj.h) {
            const horizontal = obj.w >= obj.h;
            const length = Math.max(obj.w, obj.h), breadth = Math.min(obj.w, obj.h);
            const rand = seeded((Math.imul(Math.floor(obj.x), 73856093) ^ Math.imul(Math.floor(obj.y), 19349663)) >>> 0);
            const count = Math.max(4, Math.min(14, Math.ceil(length / 16)));
            art = { w: obj.w, h: obj.h, spots: [] };
            for (let i = 0; i < count; i++) {
                const along = 0.08 + i / (count - 1) * 0.84, across = 0.2 + rand() * 0.6;
                const x = (horizontal ? along : across) * obj.w;
                const y = (horizontal ? across : along) * obj.h;
                const rx = (horizontal ? Math.min(22, length * 0.15) : breadth * 0.35) * (0.75 + rand() * 0.5);
                const ry = (horizontal ? breadth * 0.35 : Math.min(22, length * 0.15)) * (0.75 + rand() * 0.5);
                art.spots.push({ x, y, rx, ry, phase: rand() * Math.PI * 2, size: 0.7 + rand() * 0.6 });
            }
            woodenWallBurnArt.set(obj, art);
        }
        const origin = obj.woodBurnOrigin || { x: 0.5, y: 0.5 };
        const spread = obj.woodBurnSpread || 0.12;
        const length = Math.max(obj.w, obj.h);
        const exposed = spot => Math.hypot(spot.x - origin.x * obj.w, spot.y - origin.y * obj.h) / length <= spread + 0.1;
        const onSolidWood = spot => {
            if (!outline) return true;
            let inside = false;
            for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
                const a = outline[i], b = outline[j];
                if ((a.y > spot.y) !== (b.y > spot.y) && spot.x < (b.x - a.x) * (spot.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
            }
            return inside;
        };
        ctx.save();
        ctx.translate(obj.x, obj.y);
        ctx.save();
        ctx.beginPath();
        if (outline) {
            outline.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
            ctx.closePath();
        } else ctx.rect(0, 0, obj.w, obj.h);
        ctx.clip();
        if (!woodScorchImage) {
            woodScorchImage = surface(64, 64);
            const scorch = woodScorchImage.getContext('2d');
            const soot = scorch.createRadialGradient(32, 32, 2, 32, 32, 32);
            soot.addColorStop(0, 'rgba(17,14,12,0.9)');
            soot.addColorStop(0.4, 'rgba(28,20,15,0.75)');
            soot.addColorStop(0.75, 'rgba(47,29,18,0.35)');
            soot.addColorStop(1, 'rgba(47,29,18,0)');
            scorch.fillStyle = soot; scorch.fillRect(0, 0, 64, 64);
        }
        // Deep soot and split grain remain visible after the flames go out.
        ctx.fillStyle = '#211916';
        ctx.globalAlpha = Math.min(0.58, charAmount * 0.72);
        ctx.fillRect(0, 0, obj.w, obj.h);
        ctx.globalAlpha = Math.min(0.75, charAmount * 1.1);
        ctx.strokeStyle = '#171411'; ctx.lineWidth = 1;
        const horizontal = obj.w >= obj.h;
        for (const spot of art.spots) {
            if (!exposed(spot)) continue;
            ctx.beginPath();
            if (horizontal) {
                ctx.moveTo(spot.x - spot.rx, spot.y); ctx.lineTo(spot.x, spot.y + spot.ry * 0.12); ctx.lineTo(spot.x + spot.rx, spot.y - spot.ry * 0.08);
            } else {
                ctx.moveTo(spot.x, spot.y - spot.ry); ctx.lineTo(spot.x + spot.rx * 0.12, spot.y); ctx.lineTo(spot.x - spot.rx * 0.08, spot.y + spot.ry);
            }
            ctx.stroke();
        }
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = Math.min(0.65, charAmount * 0.8);
        for (const spot of art.spots) {
            if (!exposed(spot)) continue;
            ctx.drawImage(woodScorchImage, spot.x - spot.rx * 1.1, spot.y - spot.ry * 1.25, spot.rx * 2.2, spot.ry * 2.5);
        }
        ctx.restore();
        if (!obj.burning || window.effectsEnabled === false || isFlooded(obj)) { ctx.restore(); return; }
        const age = obj.woodBurnAge || 0;
        const strength = Math.min(1, age / 18) * Math.min(1, (obj.burnTimer || 0) / 42);
        if (strength <= 0) { ctx.restore(); return; }
        const time = frame / 60;
        if (!woodSmokeImage) {
            woodSmokeImage = surface(48, 48);
            const smoke = woodSmokeImage.getContext('2d');
            const haze = smoke.createRadialGradient(24, 24, 2, 24, 24, 23);
            haze.addColorStop(0, 'rgba(64,61,56,0.3)');
            haze.addColorStop(0.5, 'rgba(76,73,68,0.19)');
            haze.addColorStop(1, 'rgba(90,87,80,0)');
            smoke.fillStyle = haze; smoke.fillRect(0, 0, 48, 48);
        }
        for (let i = 0; i < art.spots.length; i++) {
            const spot = art.spots[i];
            if (!exposed(spot) || !onSolidWood(spot) || i % 2 !== 0) continue;
            const flicker = 0.85 + Math.sin(time * 7 + spot.phase) * 0.1 + Math.sin(time * 12 + spot.phase * 2) * 0.05;
            const height = Math.min(32, Math.max(12, Math.min(obj.w, obj.h) * 0.7)) * spot.size * flicker * (0.5 + strength * 0.5);
            const width = height * 0.46;
            const sway = Math.sin(time * 4.3 + spot.phase) * height * 0.16;
            const x = spot.x, y = spot.y;
            if (i % 4 === 0) {
                const rise = (time * 0.55 + spot.phase) % 1;
                const size = 16 + rise * 24;
                ctx.globalAlpha = strength * Math.sin(rise * Math.PI) * 0.85;
                ctx.drawImage(woodSmokeImage, x + Math.sin(spot.phase + time) * rise * 9 - size / 2,
                    y - height * 0.7 - rise * 35 - size / 2, size, size);
            }
            // Nested tapered tongues share fixed roots and move smoothly, without particle bursts.
            for (const [scale, color, opacity] of [[1, '#c54b16', 0.7], [0.72, '#f68b27', 0.9], [0.4, '#ffe1a0', 0.9]]) {
                const h = height * scale, w = width * scale;
                ctx.globalAlpha = strength * opacity;
                ctx.fillStyle = color;
                ctx.beginPath(); ctx.moveTo(x - w / 2, y);
                ctx.bezierCurveTo(x - w * 0.75, y - h * 0.25, x - w * 0.45, y - h * 0.4, x - w * 0.28, y - h * 0.68);
                ctx.quadraticCurveTo(x - w * 0.25, y - h * 0.4, x + w * 0.02, y - h * 0.49);
                ctx.quadraticCurveTo(x + sway * 0.5, y - h * 0.75, x + sway, y - h);
                ctx.bezierCurveTo(x + sway + w * 0.15, y - h * 0.55, x + w * 0.75, y - h * 0.28, x + w / 2, y);
                ctx.quadraticCurveTo(x, y + w * 0.25, x - w / 2, y); ctx.fill();
            }
            const sparkRise = (time * 0.8 + spot.phase * 0.3) % 1;
            ctx.globalAlpha = strength * (1 - sparkRise) * 0.65;
            ctx.fillStyle = '#f3b46a';
            ctx.fillRect(x + Math.sin(time * 2 + spot.phase) * sparkRise * 6, y - height - sparkRise * 15, 0.8, 1.4);
        }
        ctx.restore();
    }

    function makeBox(type, w, h, seed) {
        const tile = surface(w, h), c = tile.getContext('2d');
        const rand = seeded(seed);
        const woodType = type === 'rain' || type === 'night' ? 'forest' : type;
        const p = boxPalettes[woodType] || boxPalettes.forest;
        const edge = Math.max(2, Math.min(w, h) * 0.075);
        const innerX = edge, innerY = edge, innerW = w - edge * 2, innerH = h - edge * 2;
        const base = c.createLinearGradient(0, 0, w, h);
        base.addColorStop(0, p.light); base.addColorStop(0.48, p.face); base.addColorStop(1, p.dark);
        c.fillStyle = p.dark; c.fillRect(0, 0, w, h);
        c.fillStyle = base; c.fillRect(edge * 0.5, edge * 0.5, w - edge, h - edge);

        // The exposed plank faces and seams stay legible at map scale.
        const horizontal = woodType === 'desert' || woodType === 'steppe' || (woodType === 'forest' && seed % 3 === 0);
        const plankCount = 3;
        for (let i = 0; i < plankCount; i++) {
            const step = (horizontal ? innerH : innerW) / plankCount;
            const px = horizontal ? innerX : innerX + i * step;
            const py = horizontal ? innerY + i * step : innerY;
            const pw = horizontal ? innerW : step;
            const ph = horizontal ? step : innerH;
            c.fillStyle = i % 2 ? p.face : p.light;
            c.globalAlpha = 0.22 + rand() * 0.12;
            c.fillRect(px + 1, py + 1, Math.max(0, pw - 2), Math.max(0, ph - 2));
            c.globalAlpha = 1;
            drawRegionalGrain(c, woodType, p, px + 1, py + 1, (horizontal ? pw : ph) - 2,
                (horizontal ? ph : pw) - 2, !horizontal, rand);
            c.strokeStyle = p.dark; c.lineWidth = Math.max(0.8, edge * 0.32);
            c.beginPath();
            if (horizontal) { c.moveTo(px, py + ph); c.lineTo(px + pw, py + ph); }
            else { c.moveTo(px + pw, py); c.lineTo(px + pw, py + ph); }
            c.stroke();
            for (let grain = 0; grain < (woodType === 'snow' ? 5 : 3); grain++) {
                c.strokeStyle = p.grain; c.globalAlpha = 0.3 + rand() * 0.24;
                c.lineWidth = 0.7; c.beginPath();
                if (horizontal) {
                    const gy = py + step * (0.16 + grain * (woodType === 'snow' ? 0.14 : 0.2));
                    c.moveTo(px + edge + rand() * innerW * 0.18, gy);
                    c.quadraticCurveTo(w * 0.5, gy + (rand() - 0.5) * (woodType === 'desert' ? 5 : 2), px + pw - edge - rand() * innerW * 0.15, gy);
                } else {
                    const gx = px + step * (0.16 + grain * (woodType === 'snow' ? 0.14 : 0.2));
                    c.moveTo(gx, py + edge + rand() * innerH * 0.18);
                    c.quadraticCurveTo(gx + (rand() - 0.5) * (woodType === 'snow' ? 1 : 4), h * 0.5, gx, py + ph - edge - rand() * innerH * 0.15);
                }
                c.stroke(); c.globalAlpha = 1;
            }
        }

        if (woodType === 'desert' || woodType === 'swamp') {
            // Mesquite has darker, wavy knots; cypress has softer irregular rings.
            for (let i = 0; i < 2; i++) {
                const x = edge * 2 + rand() * (w - edge * 4);
                const y = edge * 2 + rand() * (h - edge * 4);
                c.strokeStyle = p.grain; c.globalAlpha = woodType === 'desert' ? 0.62 : 0.38;
                c.lineWidth = 0.8;
                c.beginPath(); c.ellipse(x, y, 2.2 + rand() * 2, 1 + rand(), rand() * 0.4, 0, Math.PI * 2); c.stroke();
            }
            c.globalAlpha = 1;
        } else if (woodType === 'forest') {
            // Short pale oak rays break up the broad annual-ring lines.
            c.fillStyle = p.light; c.globalAlpha = 0.34;
            for (let i = 0; i < 7; i++) c.fillRect(edge + rand() * innerW, edge + rand() * innerH, 1.5, 0.6);
            c.globalAlpha = 1;
        }

        // The familiar X brace stays visible over every wood and weather variant.
        c.strokeStyle = p.dark; c.lineWidth = edge * 1.75;
        c.beginPath();
        c.moveTo(edge * 1.6, h - edge * 1.6); c.lineTo(w - edge * 1.6, edge * 1.6);
        c.moveTo(edge * 1.6, edge * 1.6); c.lineTo(w - edge * 1.6, h - edge * 1.6);
        c.stroke();
        c.strokeStyle = p.light; c.globalAlpha = 0.7; c.lineWidth = edge * 0.7;
        c.beginPath();
        c.moveTo(edge * 1.8, h - edge * 1.8); c.lineTo(w - edge * 1.8, edge * 1.8);
        c.moveTo(edge * 1.8, edge * 1.8); c.lineTo(w - edge * 1.8, h - edge * 1.8);
        c.stroke(); c.globalAlpha = 1;
        c.strokeStyle = p.trim; c.lineWidth = edge * 1.1;
        c.strokeRect(edge * 0.55, edge * 0.55, w - edge * 1.1, h - edge * 1.1);
        c.strokeStyle = p.light; c.globalAlpha = 0.48; c.lineWidth = 1;
        c.beginPath(); c.moveTo(edge, h - edge); c.lineTo(edge, edge); c.lineTo(w - edge, edge); c.stroke(); c.globalAlpha = 1;
        for (const x of [edge * 1.3, w - edge * 1.3]) for (const y of [edge * 1.3, h - edge * 1.3]) {
            c.fillStyle = p.trim; c.fillRect(x - edge * 0.65, y - edge * 0.65, edge * 1.3, edge * 1.3);
            c.fillStyle = p.light; c.fillRect(x - 0.6, y - 0.6, 1.2, 1.2);
        }

        c.save(); c.beginPath(); c.rect(edge, edge, innerW, innerH); c.clip();
        if (woodType === 'snow') {
            c.fillStyle = 'rgba(224,241,240,0.78)';
            c.beginPath(); c.moveTo(edge, edge); c.lineTo(w - edge, edge);
            for (let x = w - edge; x >= edge; x -= 4) c.lineTo(x, edge + 1 + rand() * edge * 1.4);
            c.closePath(); c.fill();
            for (let i = 0; i < 5; i++) {
                c.fillStyle = 'rgba(220,240,242,0.38)';
                c.fillRect(edge + rand() * innerW, edge + rand() * innerH, 1 + rand() * 2, 1);
            }
        } else if (woodType === 'desert') {
            c.fillStyle = 'rgba(236,205,143,0.65)';
            for (let i = 0; i < 12; i++) c.fillRect(edge + rand() * innerW, edge + rand() * innerH, 1 + rand() * 2, 0.7);
            c.fillStyle = 'rgba(229,194,126,0.44)'; c.fillRect(edge, h - edge * 2.2, innerW, edge * 1.2);
        } else if (woodType === 'swamp' || woodType === 'forest') {
            const heavy = woodType === 'swamp';
            for (let i = 0; i < (heavy ? 10 : 4); i++) {
                const x = edge + rand() * innerW, y = edge + rand() * innerH;
                c.fillStyle = p.accent; c.globalAlpha = heavy ? 0.55 : 0.38;
                c.beginPath(); c.ellipse(x, y, 1.5 + rand() * 2.5, 0.8 + rand() * 1.6, rand(), 0, Math.PI * 2); c.fill();
            }
            c.globalAlpha = 1;
            if (heavy) { c.fillStyle = 'rgba(25,51,45,0.22)'; c.fillRect(edge, h * 0.64, innerW, h * 0.36 - edge); }
        }
        if (type === 'lava') {
            c.fillStyle = 'rgba(13,13,16,0.38)'; c.fillRect(edge, edge, innerW, innerH);
            for (let i = 0; i < 10; i++) {
                c.fillStyle = i % 3 === 0 ? 'rgba(241,105,39,0.4)' : 'rgba(9,9,11,0.48)';
                c.fillRect(edge + rand() * innerW, edge + rand() * innerH, 0.8 + rand() * 2, 0.7 + rand());
            }
        }
        if (type === 'rain') {
            c.fillStyle = 'rgba(28,39,37,0.32)'; c.fillRect(edge, edge, innerW, innerH);
            c.fillStyle = 'rgba(191,214,207,0.19)'; c.fillRect(edge, edge, innerW, edge * 0.8);
            for (let i = 0; i < 7; i++) {
                const x = edge + rand() * innerW, y = edge + rand() * innerH;
                c.strokeStyle = 'rgba(192,212,211,0.38)'; c.lineWidth = 0.8;
                c.beginPath(); c.moveTo(x, y); c.lineTo(x - 0.6, y + 1.5 + rand() * 2); c.stroke();
            }
        }
        c.restore();
        return tile;
    }
    function drawBox(ctx, obj, type = current()) {
        if (obj.type !== 'box') return;
        const w = Math.max(1, Math.min(256, Math.ceil(obj.w)));
        const h = Math.max(1, Math.min(256, Math.ceil(obj.h)));
        let texture = boxTextures.get(obj);
        if (!texture || texture.type !== type || texture.w !== w || texture.h !== h) {
            // The seed is captured once so a pushed box keeps the same grain and wear.
            const seed = texture ? texture.seed :
                (Math.imul(Math.floor(obj.x), 73856093) ^ Math.imul(Math.floor(obj.y), 19349663)) >>> 0;
            texture = { type, w, h, seed, image: makeBox(type, w, h, seed) };
            boxTextures.set(obj, texture);
        }
        ctx.drawImage(texture.image, obj.x, obj.y, obj.w, obj.h);
    }

    // Ray / axis-aligned rectangle intersection, limited to visibility radius.
    function rayDistance(cx, cy, dx, dy, radius, rect) {
        let near = 0, far = radius;
        if (Math.abs(dx) < 1e-10) {
            if (cx < rect.x || cx > rect.x + rect.w) return radius;
        } else {
            let a = (rect.x - cx) / dx, b = (rect.x + rect.w - cx) / dx;
            if (a > b) [a, b] = [b, a];
            near = Math.max(near, a); far = Math.min(far, b);
            if (near > far) return radius;
        }
        if (Math.abs(dy) < 1e-10) {
            if (cy < rect.y || cy > rect.y + rect.h) return radius;
        } else {
            let a = (rect.y - cy) / dy, b = (rect.y + rect.h - cy) / dy;
            if (a > b) [a, b] = [b, a];
            near = Math.max(near, a); far = Math.min(far, b);
            if (near > far) return radius;
        }
        return near;
    }

    let sightIndex;
    function vehicleVisibility(observer, target, objects) {
        if (current() !== 'mushroom') return canSee(observer, target, objects) ? 1 : 0;
        if (!observer || observer === target) return 1;
        const x = observer.x + observer.w / 2, y = observer.y + observer.h / 2;
        const tx = target.x + target.w / 2, ty = target.y + target.h / 2;
        const density = Math.max(sporeCloudAt(x, y)?.density || 0, sporeCloudAt(tx, ty)?.density || 0);
        return 1 - density * smoothUnit((Math.hypot(tx - x, ty - y) - 48) / 40);
    }

    function canSee(observer, target, objects, ignoreCover = false) {
        if (!observer || !target) return false;
        const type = current();
        if (observer === target || (type !== 'night' && type !== 'steppe' && type !== 'mushroom')) return true;
        const cx = observer.x + (observer.w || 0) / 2, cy = observer.y + (observer.h || 0) / 2;
        const tx = target.x + (target.w || 0) / 2, ty = target.y + (target.h || 0) / 2;
        if (type === 'mushroom') {
            return (tx - cx) ** 2 + (ty - cy) ** 2 <= 68 ** 2 ||
                Math.max(sporeCloudAt(cx, cy)?.density || 0, sporeCloudAt(tx, ty)?.density || 0) <= 0.52;
        }
        if (type === 'steppe') {
            const gust = steppeGust();
            return gust === 0 || (tx - cx) ** 2 + (ty - cy) ** 2 <= (440 / gust) ** 2;
        }
        const length = Math.hypot(tx - cx, ty - cy);
        if (length > NIGHT_VISION_RADIUS) return false;
        if (ignoreCover || length < 0.001) return true;
        const tick = window.frameCount || 0;
        if (!sightIndex || sightIndex.objects !== objects || sightIndex.tick !== tick || sightIndex.count !== objects.length) {
            const grid = new Map();
            for (const obj of objects) {
                if (!BLOCKERS.has(obj.type)) continue;
                // Padding keeps moving boxes indexed until the next simulation tick.
                for (let y = Math.floor((obj.y - 8) / 64); y <= Math.floor((obj.y + obj.h + 8) / 64); y++) {
                    for (let x = Math.floor((obj.x - 8) / 64); x <= Math.floor((obj.x + obj.w + 8) / 64); x++) {
                        const key = `${x},${y}`;
                        if (!grid.has(key)) grid.set(key, []);
                        grid.get(key).push(obj);
                    }
                }
            }
            sightIndex = { objects, tick, count: objects.length, grid };
        }
        const dx = (tx - cx) / length, dy = (ty - cy) / length;
        let gx = Math.floor(cx / 64), gy = Math.floor(cy / 64);
        const sx = dx >= 0 ? 1 : -1, sy = dy >= 0 ? 1 : -1;
        const deltaX = Math.abs(dx) < 1e-10 ? Infinity : 64 / Math.abs(dx);
        const deltaY = Math.abs(dy) < 1e-10 ? Infinity : 64 / Math.abs(dy);
        let nextX = Math.abs(dx) < 1e-10 ? Infinity : ((gx + (sx > 0 ? 1 : 0)) * 64 - cx) / dx;
        let nextY = Math.abs(dy) < 1e-10 ? Infinity : ((gy + (sy > 0 ? 1 : 0)) * 64 - cy) / dy;
        let entered = 0;
        while (entered < length) {
            const cell = sightIndex.grid.get(`${gx},${gy}`);
            if (cell) for (const obj of cell) {
                if (rayDistance(cx, cy, dx, dy, length, obj) < length - 0.01) return false;
            }
            if (nextX < nextY) { entered = nextX; nextX += deltaX; gx += sx; }
            else { entered = nextY; nextY += deltaY; gy += sy; }
        }
        return true;
    }

    function visibilityPolygon(cx, cy, radius, objects, visibleBlockers) {
        const nearby = [];
        const cellSize = 64;
        const grid = new Map();
        const minCellX = Math.floor((cx - radius) / cellSize);
        const maxCellX = Math.floor((cx + radius) / cellSize);
        const minCellY = Math.floor((cy - radius) / cellSize);
        const maxCellY = Math.floor((cy + radius) / cellSize);
        for (const obj of objects) {
            if (!BLOCKERS.has(obj.type) || obj.w <= 0 || obj.h <= 0) continue;
            if (obj.x > cx + radius || obj.x + obj.w < cx - radius ||
                obj.y > cy + radius || obj.y + obj.h < cy - radius) continue;
            nearby.push(obj);
            const x0 = Math.max(minCellX, Math.floor(obj.x / cellSize));
            const x1 = Math.min(maxCellX, Math.floor((obj.x + obj.w) / cellSize));
            const y0 = Math.max(minCellY, Math.floor(obj.y / cellSize));
            const y1 = Math.min(maxCellY, Math.floor((obj.y + obj.h) / cellSize));
            for (let gy = y0; gy <= y1; gy++) {
                for (let gx = x0; gx <= x1; gx++) {
                    const key = `${gx},${gy}`;
                    if (!grid.has(key)) grid.set(key, []);
                    grid.get(key).push(obj);
                }
            }
        }
        // Keep the ray count bounded on large custom maps.
        const angles = [];
        for (let i = 0; i < 192; i++) angles.push(-Math.PI + i * Math.PI / 96);
        const cornerObjects = nearby.map(obj => ({
            obj,
            distance: Math.max(obj.x - cx, 0, cx - obj.x - obj.w) ** 2 +
                Math.max(obj.y - cy, 0, cy - obj.y - obj.h) ** 2
        }));
        cornerObjects.sort((a, b) => a.distance - b.distance);
        for (const { obj } of cornerObjects.slice(0, 16)) {
            for (const x of [obj.x, obj.x + obj.w]) {
                for (const y of [obj.y, obj.y + obj.h]) {
                    const angle = Math.atan2(y - cy, x - cx);
                    angles.push(angle - 0.0002, angle, angle + 0.0002);
                }
            }
        }
        angles.sort((a, b) => a - b);
        return angles.map(angle => {
            const dx = Math.cos(angle), dy = Math.sin(angle);
            let distance = radius;
            let blocker = null;
            let gx = Math.floor(cx / cellSize), gy = Math.floor(cy / cellSize);
            const stepX = dx >= 0 ? 1 : -1, stepY = dy >= 0 ? 1 : -1;
            let nextX = Math.abs(dx) < 1e-10 ? Infinity : ((gx + (stepX > 0 ? 1 : 0)) * cellSize - cx) / dx;
            let nextY = Math.abs(dy) < 1e-10 ? Infinity : ((gy + (stepY > 0 ? 1 : 0)) * cellSize - cy) / dy;
            const deltaX = Math.abs(dx) < 1e-10 ? Infinity : cellSize / Math.abs(dx);
            const deltaY = Math.abs(dy) < 1e-10 ? Infinity : cellSize / Math.abs(dy);
            let entered = 0;
            while (entered < distance) {
                const cell = grid.get(`${gx},${gy}`);
                if (cell) {
                    for (const obj of cell) {
                        const hit = rayDistance(cx, cy, dx, dy, distance, obj);
                        if (hit < distance) { distance = hit; blocker = obj; }
                    }
                }
                if (nextX < nextY) {
                    entered = nextX; nextX += deltaX; gx += stepX;
                } else {
                    entered = nextY; nextY += deltaY; gy += stepY;
                }
            }
            if (blocker && visibleBlockers) visibleBlockers.add(blocker);
            return { x: cx + dx * distance, y: cy + dy * distance };
        });
    }

    let motionHistory = new WeakMap();
    const trackMarks = [], driveParticles = [], illuminatMarks = [];
    const dustSprites = new Map();
    const IDLE_MOTION = { phase: 0, strength: 0, angle: 0 };
    function getMotion(unit) { return motionHistory.get(unit) || IDLE_MOTION; }
    function forEachIlluminatMark(callback) {
        for (const mark of illuminatMarks) callback(mark);
    }
    function activateIlluminatSuper(unit) {
        if (!unit) return;
        unit.illuminatVisualStart = window.frameCount || 0;
        unit.illuminatVisualUntil = unit.illuminatVisualStart + 120;
    }
    function isIlluminatSuperActive(unit) {
        return !!unit && (unit.illuminatVisualUntil || 0) > (window.frameCount || 0);
    }
    function illuminatSuperStrength(unit) {
        if (!isIlluminatSuperActive(unit)) return 0;
        const frame = window.frameCount || 0;
        const fadeIn = Math.min(1, (frame - unit.illuminatVisualStart + 1) / 15);
        const fadeOut = Math.min(1, (unit.illuminatVisualUntil - frame) / 15);
        const fade = Math.max(0, Math.min(fadeIn, fadeOut));
        return fade * fade * (3 - 2 * fade);
    }
    function isSwampWater(x, y) {
        const tx = wrap(x, 768), ty = wrap(y, 768);
        return swampWater.some(pool => {
            const dx = (wrap(tx - pool.x + 384, 768) - 384) / pool.rx;
            const dy = (wrap(ty - pool.y + 384, 768) - 384) / pool.ry;
            if (Math.abs(dx) > 1.05 || Math.abs(dy) > 1.05) return false;
            const angle = Math.atan2(dy, dx);
            const radius = 0.82 + Math.sin(angle * 3 + pool.phase) * 0.13 + Math.cos(angle * 5 - pool.phase) * 0.06;
            return Math.hypot(dx, dy) < radius * 0.97;
        });
    }
    const materials = {
        forest: { track: '#283522', dust: '#a7a77e', life: 65 },
        snow: { track: '#6d929f', dust: '#d2e5ec', life: 90 },
        desert: { track: '#80663d', dust: '#ead0a1', life: 70 },
        swamp: { track: '#20382b', dust: '#92946c', life: 60, wet: true },
        night: { track: '#283522', dust: '#a7a77e', life: 65 },
        rain: { track: '#263c33', dust: '#bad1da', life: 45, wet: true },
        lava: { track: '#0d1012', dust: '#a57564', life: 65 },
        coast: { track: '#786248', dust: '#c8e7df', life: 112 },
        steppe: { track: '#695435', dust: '#d3bc82', life: 105 },
        tundra: { track: '#343b36', dust: '#bdcbc5', life: 540 },
        mushroom: { track: '#14142a', dust: '#b9a8db', life: 100 },
        canyon: { track: '#583426', dust: '#d58d55', life: 145 },
        wasteland: { track: '#272a21', dust: '#8f9270', life: 125 }
    };
    function resetBattle() {
        motionHistory = new WeakMap(); trackMarks.length = 0; driveParticles.length = 0; illuminatMarks.length = 0; sightIndex = null;
        biomeTick = 0;
        acidRainStart = current() === 'wasteland' && Math.random() < 0.10 ? 150 + Math.floor(Math.random() * 151) : Infinity;
        terrainSeed = current() === 'wasteland' || current() === 'canyon' ? Math.floor(Math.random() * 0xffffffff) : 0;
        acidPools.clear(); biomeSpawns = []; acidCorrosion.clear(); acidDissolves.length = 0;
        canyonBoulder = null; nextCanyonFall = 420 + terrainSeed % 275;
        sporeClouds.clear(); mushroomGroves.clear(); mushroomImpacts.clear(); mushroomHits.clear();
        truffles.clear(); truffleBuffs = new WeakMap(); sporeLens = 0; lensSpecies = 0;
        waterOil.clear();
    }
    function updateMovement(player, enemies, allies, playerType) {
        biomeTick++;
        const type = current(), material = materials[type];
        if (type === 'wasteland') {
            for (const [target, entry] of acidCorrosion) if (biomeTick - entry.tick >= 48) acidCorrosion.delete(target);
            while (acidDissolves.length && biomeTick - acidDissolves[0].tick >= 65) acidDissolves.shift();
        }
        if (type === 'mushroom') {
            for (const [key, hit] of mushroomImpacts) if (biomeTick - hit.tick >= 38) mushroomImpacts.delete(key);
            for (const [key, cloud] of sporeClouds) {
                if (biomeTick - cloud.started >= cloud.life + 135) sporeClouds.delete(key);
            }
            if (biomeTick % 15 === 0) updatePuffballs();
        }
        if (window.effectsEnabled === false) driveParticles.length = 0;
        for (const list of [trackMarks, driveParticles]) {
            let count = 0;
            for (const item of list) {
                if (--item.life <= 0) continue;
                if (item.vx !== undefined) {
                    item.x += item.vx; item.y += item.vy;
                    item.z = Math.max(0, item.z + item.vz); item.vz -= 0.11;
                    item.vx *= 0.95; item.vy *= 0.95;
                }
                list[count++] = item;
            }
            list.length = count;
        }
        function visit(unit, unitType) {
            if (!unit) return;
            if (unit.alive === false) {
                if (type === 'tundra') motionHistory.delete(unit);
                return;
            }
            const x = unit.x + unit.w / 2, y = unit.y + unit.h / 2;
            if (type === 'mushroom') for (const drop of truffles.values()) {
                if (drop.collector || biomeTick - drop.started < 16 || Math.hypot(x - drop.site.x, y - drop.site.y) > 24) continue;
                drop.collector = unit;
                drop.picked = biomeTick;
                truffleBuffs.set(unit, biomeTick + 600);
            }
            let state = motionHistory.get(unit);
            if (!state) {
                const angle = unit.baseAngle || 0;
                motionHistory.set(unit, { x, y, distance: 0, particleDistance: 0, emissions: 0, travel: 0,
                    phase: 0, strength: 0, angle, targetAngle: angle, turnVelocity: 0, idleFrames: 0, idleMarkPlaced: false,
                    chillTicks: 0, coldIdle: 0, coastIce: 0, snowSeed: Math.sin(x * 0.79 + y * 1.13) * 0.5 + 0.5 });
                return;
            }
            const dx = x - state.x, dy = y - state.y, distance = Math.hypot(dx, dy);
            if (type === 'coast' && unitType === 'ice' && isFlooded(unit) && distance >= 0.04 && distance <= 120) {
                state.coastIce = Math.min(1, state.coastIce + 1 / 45);
            } else {
                state.coastIce = Math.max(0, state.coastIce - 1 / 90);
            }
            if (type === 'tundra') {
                if (distance < 0.04) {
                    state.coldIdle++;
                    if (state.coldIdle > 180) state.chillTicks = Math.min(TUNDRA_CHILL_TICKS, state.chillTicks + 1);
                } else {
                    state.coldIdle = 0;
                    state.chillTicks = Math.max(0, state.chillTicks - 2);
                }
            }
            state.x = x; state.y = y;
            const mech = (unitType || '').startsWith('mech');
            if (distance >= 0.01 && distance <= 120) state.targetAngle = Math.atan2(dy, dx);
            // Accelerate toward the shortest turn and finish gently, including after release.
            const turn = Math.atan2(Math.sin(state.targetAngle - state.angle), Math.cos(state.targetAngle - state.angle));
            const maxTurn = mech ? 0.105 : 0.085;
            state.turnVelocity += (Math.max(-maxTurn, Math.min(maxTurn, turn * 0.22)) - state.turnVelocity) * 0.32;
            if (Math.abs(state.turnVelocity) > Math.abs(turn)) state.turnVelocity = turn;
            state.angle = Math.atan2(Math.sin(state.angle + state.turnVelocity), Math.cos(state.angle + state.turnVelocity));
            if (distance < 0.01 || distance > 120) {
                state.strength *= 0.78;
                if (state.strength < 0.01) state.strength = 0;
                if (distance > 120) {
                    state.distance = 0; state.particleDistance = 0; state.lastMark = null;
                    state.idleFrames = 0; state.idleMarkPlaced = false;
                } else if (unitType === 'illuminat') {
                    state.idleFrames++;
                    if (state.idleFrames >= 180 && !state.idleMarkPlaced) {
                        let owned = 0;
                        for (let index = illuminatMarks.length - 1; index >= 0; index--) {
                            if (illuminatMarks[index].owner !== unit) continue;
                            if (++owned >= 2) {
                                illuminatMarks.splice(index, 1);
                                break;
                            }
                        }
                        illuminatMarks.push({ x, y, size: Math.max(unit.w, unit.h) * 1.45,
                            angle: (unit.turretAngle || 0) + Math.PI / 2, owner: unit, team: unit.team });
                        state.idleMarkPlaced = true;
                    }
                } else {
                    state.idleFrames = 0; state.idleMarkPlaced = false;
                }
                return;
            }
            state.idleFrames = 0; state.idleMarkPlaced = false;
            const width = Math.min(unit.w, unit.h) * (unitType === 'mechRocket' ? 1.4375 : 1);
            const hovering = unitType === 'illuminat' || unitType === 'air' || (unitType === 'myasnoy' && unit.myasnoyUltActive);
            const phaseAdvance = distance * Math.PI / (width * (unitType === 'myasnoy' ? 0.72 : 0.32));
            const landing = Math.floor((state.phase + phaseAdvance) / Math.PI) !== Math.floor(state.phase / Math.PI);
            state.phase = (state.phase + phaseAdvance) % (Math.PI * 2);
            state.travel = (state.travel + distance) % 17.6;
            state.strength += (Math.min(1, distance / 2.2) - state.strength) * 0.4;
            state.distance += distance;
            state.particleDistance += distance;
            if (Math.hypot(x - player.x, y - player.y) > 1100 || unit.burovoyBurrowActive) return;
            const cos = Math.cos(state.angle), sin = Math.sin(state.angle);
            const spread = mech ? width * 0.3 : unit.h * (unitType === 'machinegun' ? 0.55 : 0.5);
            const rearOffset = mech ? -width * 0.3 : -unit.w * (unitType === 'fire' ? 0.6 : unitType === 'buratino' ? 0.55 : 0.5);
            const rearX = x + cos * rearOffset, rearY = y + sin * rearOffset;
            const organic = unitType === 'myasnoy' && !hovering;
            const fiery = unitType === 'kamikaze' && (unit.kamikazeUltActive || unit._kamikazeTrailThisTick);
            if (organic && landing) {
                const halfW = (unit.w - 4) / 2, halfH = (unit.h - 8) / 2;
                const size = Math.min(halfW, halfH), reach = size * 0.68;
                const group = state.phase >= Math.PI ? 0 : 1;
                for (let i = group; i < 10; i += 2) {
                    const angle = i * Math.PI / 5 + Math.PI / 10;
                    const nx = Math.cos(angle), ny = Math.sin(angle);
                    const edge = Math.min(halfW / Math.max(0.01, Math.abs(nx)), halfH / Math.max(0.01, Math.abs(ny)));
                    const stride = Math.sin(state.phase + (i % 2) * Math.PI) * state.strength;
                    const tipX = nx * (edge * 0.88 + reach) + stride * size * 0.25 - state.turnVelocity * size * 1.2;
                    const tipY = ny * (edge * 0.88 + reach) + Math.sin(Date.now() * 0.0008 + i * 1.7) * size * 0.025
                        + Math.abs(stride) * ny * size * 0.08;
                    const markX = x + cos * tipX - sin * tipY, markY = y + sin * tipX + cos * tipY;
                    const water = type === 'swamp' && isSwampWater(markX, markY);
                    const life = water ? 24 : material.life;
                    if (trackMarks.length >= 1600) trackMarks.splice(0, 100);
                    trackMarks.push({ x: markX, y: markY, water,
                        cos, sin, footAngle: state.angle + angle, organicFoot: !water, width: Math.max(4, size * 0.4), type,
                        life, maxLife: life });
                }
                state.distance = 0;
                state.lastMark = null;
            }
            const coastalIce = type === 'coast' && unitType === 'ice' && isFlooded(unit);
            const spacing = coastalIce ? 18 + ((state.markIndex || 0) * 7) % 13 : 7;
            if (!hovering && !organic && ((mech && landing) || (!mech && state.distance >= spacing))) {
                if (trackMarks.length >= 1600) trackMarks.splice(0, 100);
                let from = state.lastMark;
                if (!from || Math.hypot(rearX - from.x, rearY - from.y) > 34 || from.cos * cos + from.sin * sin < 0.1) {
                    from = { x: rearX - cos * 7, y: rearY - sin * 7, cos, sin };
                }
                const foot = state.phase >= Math.PI ? 1 : -1;
                const markX = mech ? rearX - sin * spread * foot : rearX;
                const markY = mech ? rearY + cos * spread * foot : rearY;
                const water = !fiery && unitType !== 'ice' && unitType !== 'egyptian' &&
                    ((type === 'swamp' && isSwampWater(markX, markY)) || (type === 'coast' && markY <= tideLine(markX)));
                const iceWater = type === 'coast' && unitType === 'ice' && markY <= tideLine(markX);
                const life = Math.ceil((iceWater ? 360 : water ? 24 : material.life) * (mech ? 1.25 : 1));
                state.markIndex = (state.markIndex || 0) + 1;
                trackMarks.push({ x: markX, y: markY, cos, sin, spread, water, iceWater, mech, unitType, fiery,
                    flameTip: state.markIndex % 2 === 0,
                    fromX: from.x, fromY: from.y, fromCos: from.cos, fromSin: from.sin,
                    width: Math.max(3, width * (mech ? 0.19 : 0.12)), type, life, maxLife: life });
                state.lastMark = { x: rearX, y: rearY, cos, sin };
                state.distance %= spacing;
            }
            if (window.effectsEnabled === false || unitType === 'illuminat' || unitType === 'air' || state.particleDistance < 16) return;
            state.particleDistance %= 16;
            state.emissions++;
            for (const side of [-1, 1]) {
                const px = rearX - sin * spread * side, py = rearY + cos * spread * side;
                const wet = type === 'coast' ? py <= tideLine(px) : material.wet && (type !== 'swamp' || isSwampWater(px, py));
                if (driveParticles.length >= 140) break;
                const life = wet ? 18 + Math.random() * 5 : 20 + Math.random() * 8;
                const cloud = !wet && (type === 'desert' || type === 'snow' || type === 'steppe' || type === 'tundra') && state.emissions % 3 === 0;
                const back = 0.3 + Math.random() * 0.4, outward = 0.15 + Math.random() * 0.3;
                driveParticles.push({ x: px, y: py, wet,
                    vx: -cos * back - sin * side * outward,
                    vy: -sin * back + cos * side * outward,
                    z: 0.5, vz: 0.4 + Math.random() * 0.4, radius: 1.3 + Math.random(),
                    kind: cloud ? 'cloud' : 'grain', rotation: Math.random() * Math.PI,
                    life, maxLife: life, type, owner: unit });
            }
        }
        visit(player, playerType);
        for (const unit of enemies) visit(unit, unit.tankType);
        for (const unit of allies) visit(unit, unit.tankType);
        if (type === 'mushroom') {
            const inside = player && player.alive !== false && sporeCloudAt(player.x + player.w / 2, player.y + player.h / 2);
            if (inside) lensSpecies = inside.cloud.species;
            const density = inside?.density || 0;
            sporeLens += Math.max(-1 / 105, Math.min(1 / 35, density - sporeLens));
        }
    }
    let illuminatStamp;
    function illuminatStampImage() {
        if (illuminatStamp) return illuminatStamp;
        illuminatStamp = surface(96, 96);
        const c = illuminatStamp.getContext('2d'), rand = seeded(6132);
        const dirt = c.createRadialGradient(48, 48, 8, 48, 48, 45);
        dirt.addColorStop(0, 'rgba(63,48,28,0.34)'); dirt.addColorStop(0.75, 'rgba(63,48,28,0.18)'); dirt.addColorStop(1, 'rgba(63,48,28,0)');
        c.fillStyle = dirt; c.fillRect(0, 0, 96, 96);
        for (let i = 0; i < 130; i++) {
            const x = rand() * 96, y = rand() * 96;
            if (Math.hypot(x - 48, y - 48) > 44) continue;
            c.fillStyle = i % 2 ? 'rgba(47,34,21,0.22)' : 'rgba(158,126,82,0.18)';
            c.fillRect(x, y, 0.7 + rand() * 1.6, 0.7 + rand());
        }

        // Carve a separated eye-bearing capstone over the masonry pyramid.
        c.lineJoin = 'round'; c.lineCap = 'round';
        c.fillStyle = 'rgba(55,38,21,0.2)'; c.strokeStyle = 'rgba(42,28,16,0.84)'; c.lineWidth = 3.1;
        c.beginPath(); c.moveTo(48, 12); c.lineTo(67, 48); c.lineTo(29, 48); c.closePath(); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(28, 53); c.lineTo(68, 53); c.lineTo(83, 82); c.lineTo(13, 82); c.closePath(); c.fill(); c.stroke();
        c.strokeStyle = 'rgba(163,131,83,0.48)'; c.lineWidth = 1;
        c.beginPath(); c.moveTo(48, 15); c.lineTo(64, 46); c.lineTo(32, 46);
        c.moveTo(30, 55); c.lineTo(16, 80); c.lineTo(80, 80); c.stroke();

        // Offset joints give the lower pyramid the appearance of individual stones.
        c.strokeStyle = 'rgba(42,29,18,0.65)'; c.lineWidth = 1.65;
        c.beginPath(); c.moveTo(25, 59); c.lineTo(71, 59);
        c.moveTo(21, 67); c.lineTo(75, 67); c.moveTo(17, 75); c.lineTo(79, 75);
        c.moveTo(38, 53); c.lineTo(38, 59); c.moveTo(58, 53); c.lineTo(58, 59);
        c.moveTo(31, 59); c.lineTo(31, 67); c.moveTo(48, 59); c.lineTo(48, 67); c.moveTo(65, 59); c.lineTo(65, 67);
        c.moveTo(25, 67); c.lineTo(25, 75); c.moveTo(40, 67); c.lineTo(40, 75);
        c.moveTo(56, 67); c.lineTo(56, 75); c.moveTo(71, 67); c.lineTo(71, 75);
        c.moveTo(34, 75); c.lineTo(34, 81); c.moveTo(48, 75); c.lineTo(48, 81); c.moveTo(62, 75); c.lineTo(62, 81); c.stroke();

        // The eye and its rays stay legible at the size used in battle.
        c.fillStyle = 'rgba(177,153,110,0.48)'; c.strokeStyle = 'rgba(37,25,16,0.92)'; c.lineWidth = 2.1;
        c.beginPath(); c.moveTo(37, 36); c.quadraticCurveTo(48, 26, 59, 36);
        c.quadraticCurveTo(48, 45, 37, 36); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = 'rgba(43,29,18,0.9)'; c.beginPath(); c.arc(48, 36, 3.1, 0, Math.PI * 2); c.fill();
        c.fillStyle = 'rgba(203,181,138,0.75)'; c.beginPath(); c.arc(47.1, 35, 0.9, 0, Math.PI * 2); c.fill();
        c.strokeStyle = 'rgba(69,48,27,0.55)'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(48, 7); c.lineTo(48, 4); c.moveTo(32, 26); c.lineTo(27, 22);
        c.moveTo(26, 39); c.lineTo(20, 37); c.moveTo(64, 26); c.lineTo(69, 22);
        c.moveTo(70, 39); c.lineTo(76, 37); c.stroke();
        return illuminatStamp;
    }
    const illuminatFlameFrames = [];
    function illuminatFlameFrame(frame) {
        if (illuminatFlameFrames[frame]) return illuminatFlameFrames[frame];
        const sprite = surface(96, 96), c = sprite.getContext('2d');
        const phase = frame * Math.PI / 8;
        // Flames trace the pyramid and eye, leaving the etched symbol visible.
        c.lineJoin = 'round'; c.lineCap = 'round';
        const outline = () => {
            c.beginPath(); c.moveTo(48, 12); c.lineTo(67, 48); c.lineTo(29, 48); c.closePath();
            c.moveTo(28, 53); c.lineTo(68, 53); c.lineTo(83, 82); c.lineTo(13, 82); c.closePath();
            c.moveTo(37, 36); c.quadraticCurveTo(48, 27, 59, 36);
            c.quadraticCurveTo(48, 45, 37, 36); c.closePath();
        };
        c.strokeStyle = 'rgba(219,55,13,0.22)'; c.lineWidth = 11; outline(); c.stroke();
        c.strokeStyle = 'rgba(246,92,18,0.52)'; c.lineWidth = 5.5; outline(); c.stroke();
        c.strokeStyle = 'rgba(255,192,67,0.82)'; c.lineWidth = 2; outline(); c.stroke();
        // Small tongues rise from the sloping edges instead of covering the drawing.
        const edges = [
            [48, 12, 29, 48, -1], [48, 12, 67, 48, 1],
            [28, 53, 13, 82, -1], [68, 53, 83, 82, 1]
        ];
        for (let edge = 0; edge < edges.length; edge++) {
            const [x0, y0, x1, y1, side] = edges[edge];
            const edgeLength = Math.hypot(x1 - x0, y1 - y0);
            const tangentX = (x1 - x0) / edgeLength, tangentY = (y1 - y0) / edgeLength;
            for (let i = 1; i <= 3; i++) {
                const t = i / 4, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
                const flicker = Math.sin(phase + edge * 1.8 + i * 2.4);
                const reach = 5 + (flicker + 1) * 2;
                const tipX = x + side * reach, tipY = y - 7 - flicker;
                const flame = c.createLinearGradient(x, y, tipX, tipY);
                flame.addColorStop(0, 'rgba(238,93,24,0.8)');
                flame.addColorStop(0.55, 'rgba(255,189,57,0.85)');
                flame.addColorStop(1, 'rgba(255,221,110,0.22)');
                c.fillStyle = flame;
                c.beginPath(); c.moveTo(x - tangentX * 2.4, y - tangentY * 2.4);
                c.quadraticCurveTo(x + side * reach * 0.8, y - 3, tipX, tipY);
                c.quadraticCurveTo(x + side * reach * 0.4, y + 2, x + tangentX * 2.4, y + tangentY * 2.4);
                c.closePath(); c.fill();
            }
        }
        illuminatFlameFrames[frame] = sprite;
        return sprite;
    }
    const tundraTreads = {
        ice: { scale: 0.94, base: '#415961', tread: '#bce6ee', spacing: 4 },
        egyptian: { scale: 1.08, base: '#594333', tread: '#c7a977', spacing: 5.5 },
        roman: { scale: 0.86, base: '#443b35', tread: '#a89071', spacing: 4 },
        spartan: { scale: 0.76, base: '#383833', tread: '#a38e79', spacing: 3.2 },
        machinegun: { scale: 0.76, base: '#343837', tread: '#8a8c7a', spacing: 3 },
        buratino: { scale: 1.24, base: '#393832', tread: '#8c806b', spacing: 5.6 },
        robot: { scale: 1.12, base: '#333738', tread: '#97998a', spacing: 5 }
    };
    const tundraDefaultTread = { scale: 1, base: '#343730', tread: '#82806e', spacing: 4.3 };

    function drawTundraTrack(ctx, mark, fade) {
        ctx.globalAlpha = Math.min(1, fade * 2);
        if (mark.mech) {
            const shield = mark.unitType === 'mechShield', rocket = mark.unitType === 'mechRocket';
            const w = mark.width * (shield ? 1.65 : rocket ? 1.26 : 1.42);
            const length = w * (shield ? 1.46 : rocket ? 1.65 : 1.4);
            ctx.save(); ctx.translate(mark.x, mark.y); ctx.rotate(Math.atan2(mark.sin, mark.cos));
            for (const [color, inset, shift] of [['#b2b6a1', 0, 0.9], ['#292e29', 1, 0], ['#585b4f', 2, 0.65]]) {
                ctx.fillStyle = color; ctx.beginPath();
                ctx.roundRect(-length * 0.5 + inset, -w / 2 + inset + shift, Math.max(1, length - inset * 2),
                    Math.max(1, w - inset * 2), rocket ? 3 : 1.2);
                ctx.fill();
            }
            ctx.strokeStyle = shield ? '#87836c' : rocket ? '#878276' : '#929882'; ctx.lineWidth = 0.9;
            ctx.beginPath();
            if (rocket) {
                ctx.moveTo(-length * 0.34, 0); ctx.lineTo(length * 0.36, 0);
                ctx.moveTo(length * 0.15, -w * 0.32); ctx.lineTo(length * 0.15, w * 0.32);
            } else {
                for (let i = -1; i <= 1; i++) {
                    ctx.moveTo(i * length * 0.24, -w * 0.32); ctx.lineTo(i * length * 0.24 + (shield ? 0 : 1.4), w * 0.32);
                }
            }
            ctx.stroke(); ctx.restore();
            return;
        }
        const style = tundraTreads[mark.unitType] || tundraDefaultTread;
        const width = mark.width * 1.38 * style.scale;
        const length = Math.hypot(mark.x - mark.fromX, mark.y - mark.fromY);
        for (const side of [-1, 1]) {
            const x0 = mark.fromX - mark.fromSin * mark.spread * side, y0 = mark.fromY + mark.fromCos * mark.spread * side;
            const x1 = mark.x - mark.sin * mark.spread * side, y1 = mark.y + mark.cos * mark.spread * side;
            for (const [color, thickness, shift] of [['#afb49c', 1.22, 0.9], ['#242b26', 1.04, 0], [style.base, 0.68, 0.25]]) {
                ctx.strokeStyle = color; ctx.lineWidth = width * thickness;
                ctx.beginPath(); ctx.moveTo(x0 + shift * 0.65, y0 + shift); ctx.lineTo(x1 + shift * 0.65, y1 + shift); ctx.stroke();
            }
            ctx.strokeStyle = style.tread; ctx.lineWidth = mark.unitType === 'ice' ? 1.25 : 0.8;
            ctx.beginPath();
            for (let d = 1; d < length; d += style.spacing) {
                const t = d / length, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
                const half = width * 0.39;
                ctx.moveTo(x - mark.sin * half, y + mark.cos * half);
                if (mark.unitType === 'egyptian' || mark.unitType === 'roman') {
                    ctx.lineTo(x + mark.cos * 1.6, y + mark.sin * 1.6);
                }
                ctx.lineTo(x + mark.sin * half, y - mark.cos * half);
            }
            if (mark.unitType === 'ice') {
                ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
            }
            ctx.stroke();
        }
    }

    function drawCoastalIceTrail(ctx, mark, fade) {
        const age = mark.maxLife - mark.life;
        const growth = Math.min(1, age / 14), melt = Math.min(1, fade * 3);
        if (growth <= 0) return;
        const rand = seeded(Math.floor(mark.x * 1237 + mark.y * 8791));
        const phase = biomeTick * 0.048 - mark.x * 0.012;
        const bob = Math.sin(phase) * growth;
        const offset = (rand() - 0.5) * mark.spread * 0.42;
        const x = (mark.x + mark.fromX) * 0.5 - mark.sin * offset + bob * 3.5;
        const y = (mark.y + mark.fromY) * 0.5 + mark.cos * offset - bob * 8;
        if (y > tideLine(x)) return;
        const length = Math.min(17, Math.hypot(mark.x - mark.fromX, mark.y - mark.fromY) * (0.41 + rand() * 0.09));
        const width = mark.spread * (0.54 + rand() * 0.47);
        const scale = (0.46 + growth * 0.54) * (0.71 + melt * 0.29);
        const tilt = Math.atan2(mark.sin, mark.cos) + (rand() - 0.5) * 0.56 + bob * 0.075;
        const cos = Math.cos(tilt), sin = Math.sin(tilt);
        const points = [];
        const count = 6 + Math.floor(rand() * 3);
        for (let i = 0; i < count; i++) {
            const angle = (i + (rand() - 0.5) * 0.55) * Math.PI * 2 / count;
            const radius = scale * (0.72 + rand() * 0.41);
            const dx = Math.cos(angle) * length * radius, dy = Math.sin(angle) * width * radius;
            const px = x + dx * cos - dy * sin;
            points.push([px, Math.min(y + dx * sin + dy * cos, tideLine(px))]);
        }
        ctx.globalAlpha = growth * melt * 0.82;
        ctx.fillStyle = '#78bdcb';
        ctx.strokeStyle = '#d3f9eea0'; ctx.lineWidth = 0.95;
        ctx.beginPath(); ctx.moveTo(...points[0]);
        for (const point of points) ctx.lineTo(...point);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        const seamX = x + (rand() - 0.5) * length * 0.45;
        const seamY = Math.min(y - width * 0.22, tideLine(seamX));
        ctx.globalAlpha *= 0.64;
        ctx.fillStyle = '#a9e4e5';
        ctx.beginPath(); ctx.moveTo(...points[0]); ctx.lineTo(...points[1]); ctx.lineTo(...points[2]);
        ctx.lineTo(seamX, seamY); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#286f9380'; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.moveTo(...points[2]); ctx.lineTo(seamX, seamY);
        ctx.lineTo(...points[count - 2]); ctx.stroke();
    }

    function drawMovement(ctx, left, top, right, bottom, player, objects) {
        ctx.save(); ctx.lineCap = 'butt';
        for (const mark of illuminatMarks) {
            if (mark.x + mark.size < left || mark.x - mark.size > right || mark.y + mark.size < top || mark.y - mark.size > bottom) continue;
            ctx.save(); ctx.translate(mark.x, mark.y); ctx.rotate(mark.angle);
            ctx.drawImage(illuminatStampImage(), -mark.size / 2, -mark.size / 2, mark.size, mark.size);
            const glow = 0.15 + Math.sin((window.frameCount || 0) * 0.07 + mark.x) * 0.05;
            ctx.fillStyle = `rgba(226,69,30,${glow})`;
            ctx.beginPath(); ctx.arc(0, -mark.size * 0.13, mark.size * 0.075, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = 'rgba(255,161,75,0.35)';
            ctx.beginPath(); ctx.arc(0, -mark.size * 0.13, mark.size * 0.023, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
            const strength = illuminatSuperStrength(mark.owner);
            if (strength > 0) {
                const phase = (Math.floor((window.frameCount || 0) / 2) + Math.abs(Math.floor(mark.x + mark.y))) % 16;
                ctx.save(); ctx.translate(mark.x, mark.y); ctx.rotate(mark.angle);
                ctx.globalAlpha = strength;
                ctx.drawImage(illuminatFlameFrame(phase), -mark.size / 2, -mark.size / 2, mark.size, mark.size);
                ctx.restore();
            }
        }
        for (const mark of trackMarks) {
            if (mark.x < left || mark.x > right || mark.y < top || mark.y > bottom) continue;
            const fade = mark.life / mark.maxLife;
            if (mark.organicFoot) {
                ctx.save(); ctx.translate(mark.x, mark.y); ctx.rotate(mark.footAngle);
                ctx.globalAlpha = fade * 0.38;
                ctx.fillStyle = materials[mark.type].track;
                ctx.beginPath(); ctx.ellipse(0, 0, mark.width * 0.7, mark.width * 0.48, 0, 0, Math.PI * 2); ctx.fill();
                ctx.globalAlpha = fade * 0.28;
                ctx.fillStyle = mark.type === 'snow' ? '#a75c5a' : '#602822';
                ctx.beginPath(); ctx.ellipse(-mark.width * 0.1, 0, mark.width * 0.42, mark.width * 0.25, 0, 0, Math.PI * 2); ctx.fill();
                ctx.restore(); continue;
            }
            if (mark.fiery) {
                const heat = Math.min(1, fade * 1.6);
                for (const side of [-1, 1]) {
                    const x0 = mark.fromX - mark.fromSin * mark.spread * side, y0 = mark.fromY + mark.fromCos * mark.spread * side;
                    const x1 = mark.x - mark.sin * mark.spread * side, y1 = mark.y + mark.cos * mark.spread * side;
                    ctx.lineCap = 'butt';
                    ctx.globalAlpha = fade * 0.5; ctx.strokeStyle = '#54220f'; ctx.lineWidth = mark.width * 1.35;
                    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
                    ctx.globalAlpha = heat * 0.65; ctx.strokeStyle = '#e65016'; ctx.lineWidth = mark.width * 0.85;
                    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
                    ctx.globalAlpha = heat * 0.75; ctx.strokeStyle = '#ffc45a'; ctx.lineWidth = Math.max(1, mark.width * 0.26);
                    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
                    if (mark.flameTip) {
                        const outwardX = -mark.sin * side, outwardY = mark.cos * side;
                        const flutter = 0.85 + 0.2 * Math.sin((window.frameCount || 0) * 0.18 + mark.x * 0.12 + mark.y * 0.07);
                        const tipX = x1 + outwardX * mark.width * 1.5 * flutter - mark.cos * mark.width * 0.5;
                        const tipY = y1 + outwardY * mark.width * 1.5 * flutter - mark.sin * mark.width * 0.5;
                        ctx.globalAlpha = heat * 0.55; ctx.fillStyle = '#ed5b16';
                        ctx.beginPath(); ctx.moveTo(x1 - mark.cos * mark.width * 0.7, y1 - mark.sin * mark.width * 0.7);
                        ctx.lineTo(tipX, tipY);
                        ctx.lineTo(x1 + mark.cos * mark.width * 0.45, y1 + mark.sin * mark.width * 0.45);
                        ctx.closePath(); ctx.fill();
                        ctx.globalAlpha = heat * 0.5; ctx.fillStyle = '#ffc156';
                        ctx.beginPath(); ctx.moveTo(x1 - mark.cos * mark.width * 0.3, y1 - mark.sin * mark.width * 0.3);
                        ctx.lineTo(x1 + outwardX * mark.width * 0.7, y1 + outwardY * mark.width * 0.7);
                        ctx.lineTo(x1 + mark.cos * mark.width * 0.25, y1 + mark.sin * mark.width * 0.25);
                        ctx.closePath(); ctx.fill();
                    }
                }
                ctx.lineCap = 'butt'; continue;
            }
            if (mark.water) {
                const age = 1 - mark.life / mark.maxLife;
                const coast = mark.type === 'coast';
                ctx.globalAlpha = (1 - age) * (coast ? 0.4 : 0.28); ctx.strokeStyle = coast ? '#e0f5ec' : '#94ab98'; ctx.lineWidth = 0.8;
                ctx.beginPath(); ctx.ellipse(mark.x, mark.y, 5 + age * 15, 2 + age * 6, 0, 0, Math.PI * 2); ctx.stroke();
                continue;
            }
            if (mark.iceWater) {
                if (current() !== 'coast' || mark.y > tideLine(mark.x)) continue;
                drawCoastalIceTrail(ctx, mark, fade);
                continue;
            }
            if (mark.type === 'tundra') { drawTundraTrack(ctx, mark, fade); continue; }
            ctx.fillStyle = materials[mark.type].track; ctx.strokeStyle = materials[mark.type].track;
            if (mark.mech) {
                ctx.save(); ctx.translate(mark.x, mark.y); ctx.rotate(Math.atan2(mark.sin, mark.cos));
                ctx.globalAlpha = fade * 0.28;
                ctx.beginPath(); ctx.roundRect(-mark.width * 0.7, -mark.width / 2, mark.width * 1.6, mark.width, 1.5); ctx.fill();
                ctx.globalAlpha = fade * 0.26; ctx.lineWidth = 0.8;
                ctx.beginPath();
                for (let x = -3; x <= 3; x += 3) { ctx.moveTo(x, -mark.width / 2); ctx.lineTo(x + 1, mark.width / 2); }
                ctx.stroke(); ctx.restore(); continue;
            }
            const length = Math.hypot(mark.x - mark.fromX, mark.y - mark.fromY);
            for (const side of [-1, 1]) {
                const x0 = mark.fromX - mark.fromSin * mark.spread * side, y0 = mark.fromY + mark.fromCos * mark.spread * side;
                const x1 = mark.x - mark.sin * mark.spread * side, y1 = mark.y + mark.cos * mark.spread * side;
                if (mark.unitType === 'ice') {
                    ctx.strokeStyle = '#8dd7ed'; ctx.globalAlpha = fade * 0.44; ctx.lineWidth = mark.width * 1.25;
                    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
                    ctx.strokeStyle = '#e4faff'; ctx.globalAlpha = fade * 0.38; ctx.lineWidth = 0.8;
                    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
                    continue;
                }
                if (mark.unitType === 'roman' || mark.unitType === 'egyptian' || mark.unitType === 'spartan') {
                    const egyptian = mark.unitType === 'egyptian';
                    const spartan = mark.unitType === 'spartan';
                    ctx.strokeStyle = egyptian ? '#85653b' : materials[mark.type].track;
                    ctx.globalAlpha = fade * (egyptian ? 0.5 : 0.36); ctx.lineWidth = mark.width * (egyptian ? 1 : 0.8);
                    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
                    ctx.strokeStyle = egyptian ? '#c6a16c' : spartan ? '#b4936d' : mark.type === 'snow' ? '#d5e6e7' : '#77765c';
                    ctx.globalAlpha = fade * (egyptian ? 0.34 : spartan ? 0.18 : 0.22); ctx.lineWidth = 0.75;
                    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
                    continue;
                }
                ctx.globalAlpha = fade * (mark.type === 'snow' ? 0.3 : 0.22); ctx.lineWidth = mark.width;
                ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
                ctx.globalAlpha = fade * 0.3; ctx.lineWidth = 1.5;
                ctx.beginPath();
                for (let d = 0; d < length; d += 4.4) {
                    const t = d / Math.max(length, 0.01), x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
                    const half = mark.width * 0.43;
                    ctx.moveTo(x - mark.sin * half, y + mark.cos * half);
                    ctx.lineTo(x + mark.sin * half, y - mark.cos * half);
                }
                ctx.stroke();
                ctx.globalAlpha = fade * (mark.type === 'snow' ? 0.24 : 0.1);
                ctx.strokeStyle = mark.type === 'snow' ? '#ecf5f5' : mark.type === 'desert' ? '#e0c38c' : '#7e8b6c';
                ctx.lineWidth = 0.8; ctx.beginPath();
                ctx.moveTo(x0 - mark.fromSin * mark.width / 2, y0 + mark.fromCos * mark.width / 2);
                ctx.lineTo(x1 - mark.sin * mark.width / 2, y1 + mark.cos * mark.width / 2); ctx.stroke();
                ctx.strokeStyle = materials[mark.type].track;
            }
        }
        const visibility = new WeakMap();
        for (const p of driveParticles) {
            if (window.effectsEnabled === false) break;
            if (p.x < left || p.x > right || p.y < top || p.y > bottom) continue;
            if (!visibility.has(p.owner)) visibility.set(p.owner, canSee(player, p.owner, objects));
            if (!visibility.get(p.owner)) continue;
            const m = materials[p.type], age = 1 - p.life / p.maxLife;
            ctx.globalAlpha = (1 - age) * (p.wet ? 0.42 : 0.48);
            if (p.wet) {
                ctx.strokeStyle = m.dust; ctx.fillStyle = m.dust; ctx.lineWidth = 0.7;
                ctx.beginPath();
                if (p.z <= 0 && age > 0.25) {
                    ctx.ellipse(p.x, p.y, 2 + age * 5, 0.8 + age * 1.7, 0, 0, Math.PI * 2); ctx.stroke();
                } else { ctx.ellipse(p.x, p.y - p.z, 0.7, 1.3, 0, 0, Math.PI * 2); ctx.fill(); }
            } else if (p.kind === 'cloud') {
                if (!dustSprites.has(p.type)) {
                    const sprite = surface(64, 48), c = sprite.getContext('2d'), rand = seeded(732);
                    for (let i = 0; i < 24; i++) {
                        const x = 12 + rand() * 40, y = 10 + rand() * 28, r = 5 + rand() * 10;
                        const g = c.createRadialGradient(x, y, 0, x, y, r);
                        g.addColorStop(0, m.dust); g.addColorStop(1, 'rgba(0,0,0,0)');
                        c.globalAlpha = 0.12 + rand() * 0.12; c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
                    }
                    dustSprites.set(p.type, sprite);
                }
                const radius = p.radius + 1 + age * (p.type === 'desert' ? 6 : 4);
                ctx.drawImage(dustSprites.get(p.type), p.x - radius * 1.3, p.y - p.z - radius, radius * 2.6, radius * 2);
            } else {
                ctx.fillStyle = p.type === 'snow' ? '#f1f8fa' : p.type === 'desert' ? '#dcc18c' : p.type === 'swamp' ? '#727b52' :
                    p.type === 'forest' || p.type === 'night' || p.type === 'rain' ? '#9a9e74' : m.dust;
                ctx.save(); ctx.translate(p.x, p.y - p.z); ctx.rotate(p.rotation + age); ctx.scale(0.6, 0.6);
                ctx.beginPath();
                ctx.moveTo(-1.4, -0.8); ctx.lineTo(0.6, -1.3); ctx.lineTo(1.5, 0.7); ctx.lineTo(-0.6, 1.1);
                ctx.closePath(); ctx.fill(); ctx.restore();
            }
        }
        ctx.restore();
    }
    function movementStats() { return { marks: trackMarks.length, particles: driveParticles.length }; }

    let dustCloud;
    function cloudTexture() {
        if (dustCloud) return dustCloud;
        dustCloud = surface(512, 192);
        const c = dustCloud.getContext('2d'), rand = seeded(919);
        for (let i = 0; i < 14; i++) {
            const x = 30 + rand() * 452, y = 45 + rand() * 100, r = 30 + rand() * 70;
            const g = c.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, 'rgba(219,188,126,0.22)'); g.addColorStop(1, 'rgba(219,188,126,0)');
            c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
        }
        return dustCloud;
    }
    function wrap(value, size) { return ((value % size) + size) % size; }
    function drawLensBead(ctx, x, y, radius, strength) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(-0.13);
        ctx.globalAlpha = strength;
        const tint = ctx.createLinearGradient(0, -radius * 2.6, 0, radius * 1.2);
        tint.addColorStop(0, '#bcf2e800'); tint.addColorStop(0.57, '#94d4ce47'); tint.addColorStop(1, '#92d8ce8c');
        ctx.fillStyle = tint;
        ctx.beginPath(); ctx.moveTo(-radius * 0.47, 0);
        ctx.quadraticCurveTo(-radius * 0.39, -radius, 0, -radius * 2.6);
        ctx.quadraticCurveTo(radius * 0.08, -radius, radius * 0.54, 0);
        ctx.quadraticCurveTo(0, radius, -radius * 0.47, 0); ctx.fill();
        const drop = ctx.createRadialGradient(-radius * 0.3, -radius * 0.42, radius * 0.03, 0, 0, radius);
        drop.addColorStop(0, '#f7fff3d9'); drop.addColorStop(0.25, '#bdeee36b');
        drop.addColorStop(0.61, '#46a5ad20'); drop.addColorStop(0.86, '#143e5384'); drop.addColorStop(1, '#3b8f9d00');
        ctx.fillStyle = drop;
        ctx.beginPath(); ctx.ellipse(0, 0, radius, radius * 1.14, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#d5fcf2b3'; ctx.lineWidth = Math.max(0.55, radius * 0.11);
        ctx.beginPath(); ctx.ellipse(0, 0, radius * 0.73, radius * 0.83, 0, 0.3, 1.76); ctx.stroke();
        ctx.restore();
    }

    function drawCoastImmersion(ctx, width, height, unit, tick) {
        const x = unit.x + unit.w / 2, y = unit.y + unit.h / 2;
        const distance = y - tideLine(x, tick);
        const wet = 0.15 + 0.85 * Math.max(0, Math.min(1, (155 - distance) / 155));
        const underwater = Math.max(0, Math.min(1, -distance / 150));
        const reach = Math.min(width, height) * (0.13 + underwater * 0.07);
        ctx.globalAlpha = wet;
        const tint = ctx.createRadialGradient(width * 0.5, height * 0.46, Math.min(width, height) * 0.3,
            width * 0.5, height * 0.46, Math.hypot(width, height) * 0.58);
        tint.addColorStop(0, '#278d9d00'); tint.addColorStop(0.62, '#256f8425'); tint.addColorStop(1, '#246d826e');
        ctx.fillStyle = tint; ctx.fillRect(0, 0, width, height);
        for (let band = 0; band < 3; band++) {
            const y0 = height - reach * (0.72 - band * 0.22) + Math.sin(tick * 0.037 + band) * reach * 0.11;
            const wash = ctx.createLinearGradient(0, y0 - reach * 0.08, 0, height);
            wash.addColorStop(0, '#d6ffeb00'); wash.addColorStop(0.3, '#9de3d52a'); wash.addColorStop(1, '#4f9eb269');
            ctx.beginPath(); ctx.moveTo(0, height);
            for (let px = 0; px <= width + 12; px += 12) {
                const lift = Math.sin(px * 0.015 - tick * 0.051 + band * 0.8) + Math.sin(px * 0.035 + tick * 0.033) * 0.4;
                ctx.lineTo(px, y0 + lift * reach * 0.095);
            }
            ctx.lineTo(width + 12, height); ctx.closePath(); ctx.fillStyle = wash; ctx.fill();
        }
        const motion = getMotion(unit).strength || 0;
        for (let i = 0; i < 31; i++) {
            const life = wrap(tick + i * 71, 195) / 195;
            const age = life / 0.84;
            if (age >= 1) continue;
            const side = i % 2 ? 1 : -1;
            const wide = i % 4 !== 0;
            const px = wide ? width * ((i * 0.618) % 1) - side * age * 10
                : (side > 0 ? width : 0) - side * reach * (0.13 + i % 6 * 0.052);
            const py = wide ? height - reach * (0.62 + i % 4 * 0.14) + age * age * reach * 0.85
                : height * (0.15 + i % 7 * 0.08) + age * age * reach * 0.64;
            const radius = (2.4 + i % 7 * 0.92) * (0.85 + wet * 0.37);
            drawLensBead(ctx, px, py, radius, wet * (0.63 + motion * 0.25) * Math.sin(age * Math.PI));
        }
    }

    function drawIceCoastImmersion(ctx, width, height, unit, tick) {
        const progress = getMotion(unit).coastIce || 0;
        const wet = isFlooded(unit);
        if (!wet && progress <= 0) {
            drawCoastImmersion(ctx, width, height, unit, tick);
            return;
        }
        const depth = Math.min(width, height) * 0.21;
        const frozen = Math.max(0, (progress - 0.2) / 0.8);
        const strength = wet ? 1 : progress;
        const surge = Math.sin(tick * 0.065);
        const crest = u => height - depth * (0.44 + progress * 0.25 +
            Math.sin(u * 8 - (1 - progress) * 1.65 - surge * 0.32) * 0.16 +
            Math.sin(u * 20 + 1.4) * 0.075 + surge * 0.10);
        const wave = [];
        for (let i = 0; i <= 48; i++) wave.push([i * width / 48, crest(i / 48)]);
        const trace = () => {
            ctx.beginPath(); ctx.moveTo(...wave[0]);
            for (const point of wave) ctx.lineTo(...point);
        };
        const water = ctx.createLinearGradient(0, height - depth, 0, height);
        water.addColorStop(0, '#d6fbf3b0'); water.addColorStop(0.55, '#56bcca80'); water.addColorStop(1, '#1b718bc4');
        ctx.globalAlpha = strength * (1 - frozen * 0.35);
        trace(); ctx.lineTo(width, height); ctx.lineTo(0, height); ctx.closePath();
        ctx.fillStyle = water; ctx.fill();
        ctx.strokeStyle = '#c8fff4d9'; ctx.lineWidth = 2;
        trace(); ctx.stroke();
        for (let i = 0; i < 12; i++) {
            const u = (i * 0.618 + 0.16) % 1;
            const rise = Math.sin((tick + i * 23) % 47 / 47 * Math.PI);
            const x = width * u, y = crest(u) - depth * rise * (0.08 + i % 3 * 0.045);
            if (u < frozen) continue;
            ctx.fillStyle = '#c3fbf1b0'; ctx.beginPath();
            ctx.ellipse(x, y, 1.6 + i % 3, 2.8 + i % 4, 0.4, 0, Math.PI * 2); ctx.fill();
        }
        if (frozen <= 0) return;
        ctx.save();
        trace(); ctx.lineTo(width, height); ctx.lineTo(0, height); ctx.closePath(); ctx.clip();
        const front = width * Math.min(1.12, frozen * 1.15);
        ctx.beginPath(); ctx.moveTo(0, height - depth);
        ctx.lineTo(front + depth * 0.2, height - depth);
        ctx.lineTo(front - depth * 0.19, height - depth * 0.57);
        ctx.lineTo(front + depth * 0.08, height - depth * 0.28);
        ctx.lineTo(front - depth * 0.09, height); ctx.lineTo(0, height); ctx.closePath(); ctx.clip();
        const ice = ctx.createLinearGradient(0, height - depth, 0, height);
        ice.addColorStop(0, '#e5fff2d8'); ice.addColorStop(0.58, '#9ce0e2b5'); ice.addColorStop(1, '#356f9299');
        ctx.globalAlpha = strength * Math.min(1, frozen * 5);
        ctx.fillStyle = ice; ctx.fillRect(0, height - depth, width, depth);
        for (let i = 0; i < 11; i++) {
            const u = (i + 0.4 + Math.sin(i * 3.7) * 0.36) / 11 + surge * 0.014;
            const x = width * u, y = crest(u);
            const bend = depth * Math.sin(i * 2.12 + 1.3) * 0.36;
            const mid = y + (height - y) * (0.31 + i % 3 * 0.13);
            ctx.strokeStyle = '#d7fff2a1'; ctx.lineWidth = 0.9 + i % 3 * 0.27;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + bend * 0.23, mid - depth * 0.055);
            ctx.lineTo(x + bend, mid); ctx.lineTo(x + bend * 0.69, height);
            ctx.moveTo(x + bend, mid); ctx.lineTo(x + bend + depth * 0.19, mid + depth * 0.15);
            ctx.lineTo(x + bend + depth * 0.31, mid + depth * 0.17); ctx.stroke();
        }
        ctx.restore();
    }

    let tundraLens;
    function tundraLensArt(width, height) {
        if (tundraLens && tundraLens.width === width && tundraLens.height === height) return tundraLens;
        tundraLens = surface(width, height);
        const ctx = tundraLens.getContext('2d'), rand = seeded(82471);
        const reach = Math.min(106, Math.min(width, height) * 0.125);
        const edges = [[0, 0, 0, width], [width, 0, Math.PI / 2, height],
            [width, height, Math.PI, width], [0, height, Math.PI * 1.5, height]];
        for (const [x, y, direction, span] of edges) {
            ctx.save(); ctx.translate(x, y); ctx.rotate(direction);
            const rim = ctx.createLinearGradient(0, 0, 0, reach);
            rim.addColorStop(0, '#cee9dee3'); rim.addColorStop(0.26, '#bddbd58c');
            rim.addColorStop(0.63, '#9ec4c329'); rim.addColorStop(1, '#add4ce00');
            ctx.fillStyle = rim; ctx.fillRect(0, 0, span, reach);
            for (let i = 0; i < span * 2.8; i++) {
                const xx = rand() * span, yy = rand() ** 2.5 * reach * 0.8;
                ctx.fillStyle = i % 5 ? '#dcebdd49' : '#709fa45c';
                ctx.fillRect(xx, yy, 0.45 + rand() * 1.21, 0.55 + rand() * 1.5);
            }
            for (let p = 4; p < span; p += 9 + rand() * 15) {
                const root = p + (rand() - 0.5) * 14;
                const length = reach * (0.38 + rand() * 0.61);
                ctx.save(); ctx.translate(root, -reach * 0.11);
                ctx.rotate(Math.PI / 2 + (rand() - 0.5) * 0.97);
                ctx.strokeStyle = rand() < 0.73 ? '#e8f6e7af' : '#a1ccd493';
                ctx.lineWidth = 0.55 + rand() * 0.8; ctx.lineCap = 'round';
                ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(length, 0);
                for (const side of [-1, 1]) for (let k = 1; k < 7; k++) {
                    const base = length * k / 7;
                    const branch = Math.min(base * 0.86, (length - base) * 0.77) * (0.55 + rand() * 0.75);
                    ctx.moveTo(base, 0); ctx.lineTo(base + branch, side * branch * 0.9);
                    ctx.moveTo(base + branch * 0.44, side * branch * 0.39);
                    ctx.lineTo(base + branch * 0.61, side * branch * 0.78);
                    ctx.moveTo(base + branch * 0.74, side * branch * 0.66);
                    ctx.lineTo(base + branch * 0.9, side * branch * 0.46);
                }
                ctx.stroke(); ctx.restore();
            }
            ctx.restore();
        }
        return tundraLens;
    }

    let steppeDust;
    function steppeDustArt() {
        if (steppeDust) return steppeDust;
        steppeDust = surface(420, 170);
        const ctx = steppeDust.getContext('2d'), rand = seeded(78321);
        for (let i = 0; i < 29; i++) {
            const x = 54 + rand() * 300, y = 43 + rand() * 82, r = 19 + rand() * 48;
            ctx.save(); ctx.translate(x, y); ctx.scale(1.28 + rand() * 0.47, 0.54 + rand() * 0.42);
            const plume = ctx.createRadialGradient(0, 0, r * 0.09, 0, 0, r);
            const color = i % 4 ? '205,165,105' : '156,117,75';
            plume.addColorStop(0, 'rgba(' + color + ',0.28)');
            plume.addColorStop(0.52, 'rgba(' + color + ',0.14)');
            plume.addColorStop(1, 'rgba(' + color + ',0)');
            ctx.fillStyle = plume; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.restore();
        }
        return steppeDust;
    }

    function drawSteppeWeather(ctx, width, height, camX, camY, tick = biomeTick) {
        const gust = steppeGust(tick), wind = steppeWind(tick);
        if (gust > 0) {
            const haze = ctx.createLinearGradient(0, 0, width, height * 0.56);
            haze.addColorStop(0, 'rgba(174,128,83,' + gust * 0.37 + ')');
            haze.addColorStop(0.63, 'rgba(207,169,112,' + gust * 0.18 + ')');
            haze.addColorStop(1, 'rgba(219,182,110,' + gust * 0.29 + ')');
            ctx.fillStyle = haze; ctx.fillRect(0, 0, width, height);
        }
        if (window.effectsEnabled === false || wind <= 0) return;
        const dust = steppeDustArt();
        for (let i = 0; i < 9; i++) {
            const layer = i % 3;
            const span = (width * 0.34 + 260) * (0.78 + layer * 0.2);
            const x = wrap(i * 389 + tick * (1.48 + layer * 1.17) - camX * (0.21 - layer * 0.065), width + span * 2) - span;
            const y = wrap(i * 263 + Math.sin(tick * 0.019 + i) * 29 - camY * (0.22 - layer * 0.06),
                height + 210) - 115;
            const billow = 0.8 + Math.sin(tick * 0.025 + i * 1.37) * 0.15;
            ctx.globalAlpha = wind * (0.46 + layer * 0.13) * billow;
            ctx.drawImage(dust, x, y, span, (94 + layer * 53) * billow);
        }
        ctx.globalAlpha = 1;
        for (let i = 0; i < 7; i++) {
            const length = width * (0.22 + i % 3 * 0.13) + 78;
            const x = wrap(i * 369 + tick * (3.1 + i % 3 * 0.75) - camX * 0.17, width + 2 * length) - length;
            const y = wrap(i * 241 + tick * 0.25 - camY * 0.17, height + 110) - 55;
            const ribbon = ctx.createLinearGradient(x - length * 0.14, y, x + length, y);
            ribbon.addColorStop(0, '#f1d1a000'); ribbon.addColorStop(0.21, 'rgba(241,209,160,' + wind * 0.15 + ')');
            ribbon.addColorStop(0.67, 'rgba(231,190,137,' + wind * 0.22 + ')'); ribbon.addColorStop(1, '#e2bc8c00');
            const bend = Math.sin(tick * 0.042 + i) * 9;
            ctx.fillStyle = ribbon;
            ctx.beginPath(); ctx.moveTo(x - length * 0.14, y + 5);
            ctx.bezierCurveTo(x + length * 0.13, y - 13, x + length * 0.52, y + bend, x + length, y - 10);
            ctx.bezierCurveTo(x + length * 0.72, y + 1, x + length * 0.58, y + 20 + i % 4 * 5, x - length * 0.14, y + 5);
            ctx.fill();
        }
        for (let layer = 0; layer < 2; layer++) {
            const count = layer ? 30 : 60, speed = layer ? 6.6 : 3.8;
            ctx.strokeStyle = layer ? 'rgba(249,219,166,' + wind * 0.47 + ')' : 'rgba(118,84,58,' + wind * 0.53 + ')';
            ctx.lineWidth = layer ? 1.16 : 0.7;
            ctx.beginPath();
            for (let i = 0; i < count; i++) {
                const x = wrap(i * 147 + tick * (speed + i % 4 * 0.57) - camX * 0.28, width + 150) - 75;
                const y = wrap(i * 133 + tick * 0.14 + Math.sin(tick * 0.077 + i) * (layer ? 8 : 3) - camY * 0.25, height + 30);
                const length = (layer ? 15 : 4) + (i % 7) * 2.35;
                ctx.moveTo(x, y); ctx.quadraticCurveTo(x - length * 0.35, y - 0.8, x - length, y - 1.3 - i % 3);
            }
            ctx.stroke();
        }
    }

    function drawSteppeImmersion(ctx, width, height, tick) {
        const gust = steppeGust(tick), wind = steppeWind(tick);
        const reach = Math.min(width, height) * (0.075 + gust * 0.16);
        const edge = ctx.createLinearGradient(0, height, width * 0.13, height - reach);
        edge.addColorStop(0, '#a074519a'); edge.addColorStop(0.45, '#c0a47247'); edge.addColorStop(1, '#c4ad7700');
        ctx.globalAlpha = 0.25 + gust * 0.73;
        ctx.fillStyle = edge; ctx.fillRect(0, height - reach, width, reach);
        if (wind > 0) {
            const dust = steppeDustArt();
            for (let i = 0; i < 4; i++) {
                const span = width * 0.64;
                const x = wrap(i * width * 0.39 + tick * (5.3 + i * 0.9), width + span * 2) - span;
                const y = height - reach * (0.84 + i * 0.12) + Math.sin(tick * 0.048 + i) * reach * 0.14;
                ctx.globalAlpha = wind * (0.64 - i * 0.11);
                ctx.drawImage(dust, x, y, span, reach * 1.14);
            }
        }
        ctx.globalAlpha = 0.26 + wind * 0.67;
        for (let i = 0; i < 35; i++) {
            const px = wrap(i * 157 + tick * (2.4 + i % 5 + wind * 5.6), width + 180) - 90;
            const py = height - ((i * 0.381) % 1) * reach + Math.sin(tick * 0.065 + i) * 5;
            const length = 6 + i % 8 * (1.5 + wind * 3.6);
            ctx.strokeStyle = i % 4 ? '#f0d8a3ad' : '#936c44c9'; ctx.lineWidth = 0.8 + (i % 4 === 0 ? 0.8 : 0);
            ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px - length * 0.43, py + 1.9, px - length, py - 0.7);
            ctx.stroke();
        }
    }

    function drawSporeAtmosphere(ctx, width, height, unit, camX, camY) {
        if (window.effectsEnabled !== false) for (const hit of mushroomImpacts.values()) {
            const age = biomeTick - hit.tick;
            if (age >= 30 || hit.x < camX - 60 || hit.y < camY - 60 || hit.x > camX + width + 60 || hit.y > camY + height + 60) continue;
            const { cap, spores } = hit.site.mound ? { cap: ['#8f724b', '#67503a', '#574434'], spores: ['#c0a171'] } : MUSHROOMS[hit.site.species];
            const rand = seeded(Math.floor(hit.site.x * 19 + hit.site.y * 83));
            for (let i = 0; i < (hit.broken ? 24 : hit.site.radius ? 12 : 5); i++) {
                const dx = (rand() - 0.58) * 2.8 + hit.direction * 0.48, dy = 0.5 + rand() * 2.2;
                const x = hit.x - camX + dx * age, y = hit.y - camY - dy * age + age * age * 0.064;
                const size = 0.8 + rand() * (hit.broken ? 3.3 : 1.7);
                ctx.globalAlpha = (1 - age / 30) * 0.88;
                ctx.fillStyle = i % 3 ? cap[i % cap.length] : spores[0];
                ctx.beginPath(); ctx.ellipse(x, y, size, size * 0.48, age * 0.19 + i, 0, Math.PI * 2); ctx.fill();
            }
        }
        ctx.globalAlpha = 1;
        for (const cloud of sporeClouds.values()) {
            const age = biomeTick - cloud.started;
            if (age >= cloud.life) continue;
            const x = cloud.x - camX, y = cloud.y - camY, r = cloud.radius;
            const shape = sporeCloudShape(cloud, age);
            const cx = shape.x - camX, cy = shape.y - camY, radius = shape.radius;
            if (Math.max(x, cx) + r < 0 || Math.max(y, cy) + r < 0 ||
                Math.min(x, cx) - r > width || Math.min(y - 120, cy - r) > height) continue;
            const { rise, stalk, spores: [light, middle, shadow] } = MUSHROOMS[cloud.species];
            const puff = cloud.species === 1;
            const sourceY = y - cloud.size * (puff ? stalk + rise - 0.12 : stalk - 0.13);
            const fade = Math.min(1, (cloud.life - age) / 70);
            const rand = seeded(Math.floor(cloud.x * 1297 + cloud.y * 317));
            const cloudBlend = Math.min(1, age / 35);
            const phase = cloud.wind * 6;
            for (let i = 0; i < 8; i++) {
                const angle = i * 2.4 + phase + age * (i % 2 ? -0.006 : 0.011);
                const offset = radius * (0.13 + i % 4 * 0.14);
                const px = cx + Math.cos(angle) * offset;
                const py = cy + Math.sin(angle) * offset * (0.7 + i % 3 * 0.15);
                const lobe = radius * (0.66 - i % 4 * 0.085 + Math.sin(age * 0.084 + i * 2.2) * 0.064);
                ctx.globalAlpha = fade * cloudBlend * (i % 3 ? 0.38 : 0.49);
                const dust = ctx.createRadialGradient(px - lobe * 0.18, py - lobe * 0.13, lobe * 0.08, px, py, lobe);
                dust.addColorStop(0, (i % 3 ? middle : light) + 'b6');
                dust.addColorStop(0.46, middle + '78'); dust.addColorStop(0.78, shadow + '45');
                dust.addColorStop(1, middle + '00');
                ctx.fillStyle = dust; ctx.fillRect(px - lobe, py - lobe, lobe * 2, lobe * 2);
            }
            for (let i = 0; i < (puff && !cloud.impact ? 8 : 6); i++) {
                const time = age - i * (puff ? (cloud.impact ? 1.6 : 4.8) : 3);
                if (time < 0) break;
                const spread = rand() - 0.5;
                const lift = 1 - Math.exp(-time / (puff ? 13 : 29));
                const jet = puff ? (cloud.impact ? 60 : 31) : -12;
                const drift = cloud.wind * time * 0.36;
                const px = x + drift + spread * r * lift * (puff ? (cloud.impact ? 0.9 : 0.43) : 1.18);
                const py = sourceY - jet * lift + time * (puff ? 0.26 : 0.11) + (rand() - 0.5) * 21 * lift;
                const sx = 3 + (r * 0.34 + rand() * 10) * lift;
                const sy = sx * (puff ? 0.78 : 0.39);
                const plume = Math.max(0, 1 - time / (puff && !cloud.impact ? 47 : 36));
                ctx.save(); ctx.translate(px, py); ctx.scale(sx, sy);
                ctx.globalAlpha = plume * (puff ? 0.95 : 0.49) * (1 - i * 0.07);
                const dust = ctx.createRadialGradient(-0.15, -0.19, 0, 0, 0, 1);
                dust.addColorStop(0, (puff ? middle : light) + 'cf');
                dust.addColorStop(0.55, (i % 2 ? middle : shadow) + '70'); dust.addColorStop(1, middle + '00');
                ctx.fillStyle = dust; ctx.fillRect(-1, -1, 2, 2);
                ctx.restore();
            }
            if (window.effectsEnabled === false) continue;
            const grains = seeded(Math.floor(cloud.x * 397 + cloud.y * 1289));
            for (let i = 0; i < (puff ? 44 : 29); i++) {
                const time = age - i * (puff ? 0.24 : 0.67);
                if (time < 0) break;
                const lift = 1 - Math.exp(-time / (puff ? 16 : 32));
                const angle = grains() * Math.PI * 2 + age * (i % 2 ? 0.01 : -0.007);
                const distance = Math.sqrt(grains()) * radius * 0.93;
                const blend = Math.min(1, time / 42);
                const px = x + (cx + Math.cos(angle) * distance - x) * blend;
                const jetY = sourceY - (puff ? (cloud.impact ? 57 : 31) : -9) * lift;
                const py = jetY + (cy + Math.sin(angle) * distance - jetY) * blend;
                const grain = 0.38 + grains() * (puff ? 0.91 : 0.6);
                ctx.globalAlpha = fade * (0.23 + grains() * 0.43);
                ctx.fillStyle = i % 3 ? light : shadow;
                ctx.beginPath(); ctx.ellipse(px, py, grain, grain * (cloud.species === 2 ? 0.58 : 0.83), 0.35, 0, Math.PI * 2); ctx.fill();
            }
            ctx.globalAlpha = 1;
        }
        const inside = sporeCloudAt(unit.x + unit.w / 2, unit.y + unit.h / 2);
        if (!inside) return;
        const [, middle, shadow] = MUSHROOMS[inside.cloud.species].spores;
        const age = biomeTick - inside.cloud.started;
        ctx.globalAlpha = inside.density * Math.min(1, (age + 4) / 28);
        const fog = ctx.createLinearGradient(0, 0, width * 0.65, height);
        fog.addColorStop(0, middle + '38'); fog.addColorStop(1, shadow + '61');
        ctx.fillStyle = fog; ctx.fillRect(0, 0, width, height);
    }

    function drawSporeLens(ctx, width, height) {
        if (sporeLens <= 0) return;
        const [light, middle, shadow] = MUSHROOMS[lensSpecies].spores;
        const rand = seeded(6017);
        const size = Math.min(width, height);
        for (let i = 0; i < 4; i++) {
            const x = wrap(width * (i * 0.29) + biomeTick * (1.6 + i * 0.28), width + size * 1.4) - size * 0.7;
            const y = height * (0.19 + i * 0.2) + Math.sin(biomeTick * 0.033 + i * 2.1) * size * 0.09;
            ctx.save(); ctx.translate(x, y); ctx.rotate(-0.22 + i * 0.1); ctx.scale(size * 0.69, size * 0.19);
            ctx.globalAlpha = sporeLens * 0.72;
            const drift = ctx.createRadialGradient(-0.28, -0.09, 0, 0, 0, 1);
            drift.addColorStop(0, light + '70'); drift.addColorStop(0.45, middle + '65'); drift.addColorStop(1, middle + '00');
            ctx.fillStyle = drift; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
        }
        for (let i = 0; i < 9; i++) {
            const x = size * (0.04 + rand() * 0.14);
            const y = height * rand() + Math.sin(biomeTick * 0.029 + i) * size * 0.052;
            const radius = size * (0.21 + rand() * 0.17);
            ctx.save(); ctx.translate(i % 2 ? x : width - x, y);
            ctx.rotate(i % 2 ? 0.32 : -0.32); ctx.scale(radius, radius * 0.48);
            ctx.globalAlpha = sporeLens * (0.55 + rand() * 0.35);
            const wisp = ctx.createRadialGradient(-0.18, -0.16, 0, 0, 0, 1);
            wisp.addColorStop(0, middle + '98'); wisp.addColorStop(0.54, shadow + '50'); wisp.addColorStop(1, middle + '00');
            ctx.fillStyle = wisp; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
        }
        for (let i = 0; i < 56; i++) {
            const side = rand(), edge = rand() ** 1.8, along = rand();
            const x = side < 0.5 ? width * (side < 0.25 ? edge * 0.25 : 1 - edge * 0.25) : width * along;
            const y = side < 0.5 ? height * along : height * (side < 0.75 ? edge * 0.19 : 1 - edge * 0.19);
            const grain = 0.7 + rand() ** 2 * size * 0.009;
            ctx.globalAlpha = sporeLens * (0.34 + rand() * 0.53);
            ctx.fillStyle = i % 4 ? shadow : light;
            ctx.beginPath(); ctx.ellipse(x, y, grain, grain * (0.45 + rand() * 0.52), rand() * Math.PI, 0, Math.PI * 2); ctx.fill();
        }
    }

    function drawAcidImmersion(ctx, width, height, unit) {
        const wet = inAcid(unit), rain = acidRainStrength();
        const residue = unit && acidCorrosion.get(unit);
        const splash = wet ? 1 : residue ? Math.max(0, 1 - (biomeTick - residue.tick) / 48) : 0;
        if (!splash && rain <= 0) return;
        const shortSide = Math.min(width, height);
        const film = ctx.createRadialGradient(width / 2, height / 2, shortSide * 0.29,
            width / 2, height / 2, Math.hypot(width, height) * 0.49);
        film.addColorStop(0, '#a5af4300'); film.addColorStop(0.72, '#71882a54'); film.addColorStop(1, '#30421de6');
        ctx.globalAlpha = Math.max(splash * 0.82, rain * 0.54);
        ctx.fillStyle = film; ctx.fillRect(0, 0, width, height);
        for (let i = 0; i < 27; i++) {
            const falling = i < 17, strength = falling ? rain : splash;
            if (strength <= 0) continue;
            const phase = wrap(i * 0.382 + biomeTick * (0.006 + i % 4 * 0.0013), 1);
            const side = i % 2 ? 1 : -1;
            const x = falling && i < 5 ? wrap(i * 197.3, width) : width / 2 + side * (width * 0.49 - i % 7 * shortSide * 0.022);
            const y = falling ? (height + 70) * phase - 35 : height - shortSide * (0.04 + i % 5 * 0.038 + phase * 0.12);
            const size = 3 + i % 5 * 1.7;
            const reach = (falling ? 2.8 : 1.6) * size;
            const etchLength = Math.min(falling ? height * 0.29 : 62, phase * (falling ? 280 : 114));
            const etch = strength * smoothUnit(phase * 4) * smoothUnit((1 - phase) * 6);
            ctx.globalAlpha = etch * 0.69;
            ctx.strokeStyle = '#c4bd896c'; ctx.lineWidth = size * 0.77; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(x + side * size * 0.43, y - etchLength);
            ctx.quadraticCurveTo(x + side * size * 0.92, y - etchLength * 0.43, x, y); ctx.stroke();
            ctx.strokeStyle = '#e5d9a794'; ctx.lineWidth = 0.82;
            ctx.beginPath(); ctx.moveTo(x + side * size * 0.66, y - etchLength * 0.81);
            ctx.quadraticCurveTo(x + side * size * 1.08, y - etchLength * 0.33, x + side * size * 0.39, y); ctx.stroke();
            // Small cloudy pits remain in the wake of the drop.
            for (let pit = 1; pit <= 4; pit++) {
                const px = x + Math.sin(i * 17 + pit * 3) * size * 0.8, py = y - etchLength * pit / 5;
                const r = size * (0.38 + pit % 3 * 0.21);
                const scar = ctx.createRadialGradient(px, py, 0, px, py, r);
                scar.addColorStop(0, '#ddd3a269'); scar.addColorStop(0.69, '#eee4be70'); scar.addColorStop(1, '#b8ba8100');
                ctx.fillStyle = scar; ctx.fillRect(px - r, py - r, r * 2, r * 2);
            }
            const bead = ctx.createRadialGradient(x - size * 0.23, y - size * 0.38, size * 0.07, x, y, size);
            bead.addColorStop(0, '#f9ffa2'); bead.addColorStop(0.42, '#b9d063ad'); bead.addColorStop(1, '#4e641b00');
            ctx.globalAlpha = strength * Math.sin(Math.PI * phase) * 0.87;
            ctx.fillStyle = '#6f903d71'; ctx.beginPath(); ctx.moveTo(x - size * 0.45, y);
            ctx.quadraticCurveTo(x + side * size * 0.67, y - reach * 0.4, x + side * size * 0.48, y - reach);
            ctx.quadraticCurveTo(x + size * 0.71, y - reach * 0.29, x + size * 0.51, y + size * 0.35);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = bead; ctx.fillRect(x - size, y - size, size * 2, size * 2);
        }
    }

    function drawAcidCorrosion(ctx, width, height, camX, camY) {
        for (const [target, entry] of acidCorrosion) {
            const x = target.x + target.w / 2 - camX, y = target.y + target.h / 2 - camY, radius = Math.min(target.w, target.h);
            if (x < -radius || y < -radius || x > width + radius || y > height + radius) continue;
            const fade = Math.max(0, 1 - (biomeTick - entry.tick) / 48);
            const wear = Math.min(1, (target.acidDamage || biomeTick - entry.since) / 120);
            ctx.globalAlpha = fade * (0.29 + wear * 0.51);
            ctx.fillStyle = '#544b2ccb';
            for (let i = 0; i < 5 + wear * 9; i++) {
                const px = x + Math.sin(i * 57.4) * target.w * 0.37;
                const py = y + Math.cos(i * 38.3) * target.h * 0.36;
                ctx.beginPath(); ctx.ellipse(px, py, 1.2 + i % 3, 1 + i % 2, i, 0, Math.PI * 2); ctx.fill();
            }
            if (window.effectsEnabled === false) continue;
            for (let i = 0; i < 12; i++) {
                const age = wrap(biomeTick / (36 + i % 6) + i * 0.61, 1);
                const px = x + Math.sin(i * 2.4) * radius * (0.39 + age * 0.43);
                const py = y + Math.cos(i * 2.4) * radius * 0.35 - age * (14 + i % 5 * 4);
                const r = 1 + i % 3 + age * 4;
                ctx.globalAlpha = (1 - age) * fade * 0.89;
                ctx.strokeStyle = i % 3 ? '#b7ce73' : '#e9f6a1'; ctx.lineWidth = 1;
                ctx.beginPath(); ctx.ellipse(px, py, r, r * 0.66, 0, 0, Math.PI * 2); ctx.stroke();
            }
        }
        for (const drop of acidDissolves) {
            const age = biomeTick - drop.tick, life = Math.max(0, 1 - age / 65);
            if (!life) continue;
            const x = drop.x + drop.w / 2 - camX, y = drop.y + drop.h / 2 - camY;
            if (x < -90 || y < -90 || x > width + 90 || y > height + 90) continue;
            const rand = seeded(Math.floor(drop.x * 79 + drop.y * 311));
            for (let i = 0; i < 30; i++) {
                const offsetX = (rand() - 0.5) * drop.w, offsetY = (rand() - 0.5) * drop.h;
                const dx = offsetX * (1 + age / 70), dy = offsetY * (1 + age / 95);
                const r = (1.2 + rand() * 4.2) * life;
                const turn = drop.vehicle ? drop.angle : 0;
                const px = x + dx * Math.cos(turn) - dy * Math.sin(turn);
                const py = y + dx * Math.sin(turn) + dy * Math.cos(turn) - age * (0.1 + i % 3 * 0.11);
                ctx.globalAlpha = life ** 0.85;
                ctx.fillStyle = i % 5 === 0 ? '#dcf195' : i % 3 ? '#698945' : drop.color || '#523d2c';
                ctx.beginPath(); ctx.ellipse(px, py, r * 1.4, r * 0.67, i + age * 0.07, 0, Math.PI * 2); ctx.fill();
            }
        }
        ctx.globalAlpha = 1;
    }

    function drawBiomeImmersion(ctx, width, height, unit, type = current(), unitType) {
        if (type === 'snow' || type === 'swamp' || type === 'rain' || type === 'desert') return;
        const tick = biomeTick, shortSide = Math.min(width, height);
        ctx.save();
        if (type === 'coast') {
            if (unitType === 'ice') drawIceCoastImmersion(ctx, width, height, unit, tick);
            else drawCoastImmersion(ctx, width, height, unit, tick);
        } else if (type === 'wasteland') {
            drawAcidImmersion(ctx, width, height, unit);
        } else if (type === 'canyon') {
            const edge = ctx.createRadialGradient(width / 2, height / 2, shortSide * 0.25,
                width / 2, height / 2, Math.hypot(width, height) * 0.53);
            edge.addColorStop(0, '#00000000'); edge.addColorStop(1, '#ab623ca0');
            ctx.globalAlpha = 0.52; ctx.fillStyle = edge; ctx.fillRect(0, 0, width, height);
            for (let i = 0; i < 28; i++) {
                const x = wrap(i * 211 + tick * 3.3, width + 32) - 16;
                const offset = wrap(i * 251 + tick * 0.6, shortSide * 0.18);
                const y = i % 2 ? height - offset : offset;
                ctx.strokeStyle = '#ffce91ab'; ctx.lineWidth = i % 4 ? 0.8 : 1.6;
                ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 4 + i % 9, y - 1); ctx.stroke();
            }
        } else if (type === 'steppe') {
            drawSteppeImmersion(ctx, width, height, tick);
        } else if (type === 'mushroom') {
            drawSporeLens(ctx, width, height);
        } else if (type === 'tundra') {
            const cold = tundraChill(unit);
            ctx.globalAlpha = 0.31 + cold * 0.63;
            ctx.drawImage(tundraLensArt(width, height), 0, 0);
        } else if (type === 'night') {
            const edge = ctx.createRadialGradient(width * 0.5, height * 0.53, shortSide * 0.36, width * 0.5, height * 0.53, Math.hypot(width, height) * 0.53);
            edge.addColorStop(0, '#162b4d00'); edge.addColorStop(0.72, '#182f528a'); edge.addColorStop(1, '#101e3cbe');
            ctx.fillStyle = edge; ctx.fillRect(0, 0, width, height);
        } else if (type === 'lava' || type === 'forest') {
            const lava = type === 'lava', reach = shortSide * (lava ? 0.16 : 0.11);
            const rim = ctx.createLinearGradient(0, height, 0, height - reach);
            rim.addColorStop(0, lava ? '#a7412d73' : '#556a3894'); rim.addColorStop(1, '#2e2a2400');
            ctx.fillStyle = rim; ctx.fillRect(0, height - reach, width, reach);
            for (let i = 0; i < 18; i++) {
                const px = wrap(i * 157 + Math.sin(tick / 50 + i) * 11 + tick * 0.22, width);
                const py = height - wrap(i * 29 + tick * (lava ? 1.1 : 0.26), reach);
                ctx.globalAlpha = 0.28 + Math.sin(tick / 14 + i) ** 2 * 0.42;
                ctx.fillStyle = lava ? (i % 3 ? '#e17d3d' : '#ffe596') : (i % 4 ? '#a5ad69' : '#d6c37f');
                ctx.beginPath(); ctx.ellipse(px, py, 1.2 + i % 3 * 0.5, lava ? 2.5 : 1.4, 0.28, 0, Math.PI * 2); ctx.fill();
            }
        }
        ctx.restore();
    }

    function drawWeather(ctx, width, height, frame, type, camX, camY) {
        if (type === 'wasteland') {
            const rain = acidRainStrength();
            if (rain <= 0) return;
            ctx.globalAlpha = rain * 0.34; ctx.fillStyle = '#2c3621'; ctx.fillRect(0, 0, width, height);
            if (window.effectsEnabled === false) return;
            ctx.globalAlpha = rain * 0.78;
            ctx.strokeStyle = '#d8e397cf'; ctx.lineWidth = 1.15; ctx.beginPath();
            for (let i = 0; i < 320; i++) {
                const x = wrap(i * 157.27 - camX * 0.57 + biomeTick * (2.1 + i % 4 * 0.28), width + 60) - 30;
                const y = wrap(i * 223.49 - camY * 0.57 + biomeTick * (14 + i % 7), height + 55) - 27;
                ctx.moveTo(x, y); ctx.lineTo(x + 4 + i % 4, y + 12 + i % 13);
            }
            ctx.stroke(); return;
        }
        if (type === 'canyon' && window.effectsEnabled !== false) {
            ctx.strokeStyle = '#e9b38361'; ctx.lineWidth = 0.85; ctx.beginPath();
            for (let i = 0; i < 54; i++) {
                const x = wrap(i * 137.21 - camX * 0.46 + biomeTick * (0.82 + i % 5 * 0.25), width + 54) - 27;
                const y = wrap(i * 103.81 - camY * 0.46 + Math.sin(biomeTick * 0.027 + i) * 15, height);
                ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 6, y - 1.2, x + 9 + i % 12, y - 0.7);
            }
            ctx.stroke(); return;
        }
        if (type === 'steppe') {
            drawSteppeWeather(ctx, width, height, camX, camY);
            return;
        }
        if (window.effectsEnabled === false) return;
        if (type === 'forest' || type === 'night' || type === 'swamp') {
            const dark = type === 'night' || type === 'swamp';
            if (type === 'swamp') for (let i = 0; i < 5; i++) {
                const x = wrap(i * 317 + Math.sin(frame / 106 + i) * 37 - camX * 0.44, width + 300) - 150;
                const y = wrap(i * 243 + Math.cos(frame / 98 + i) * 30 - camY * 0.44, height + 300) - 150;
                const size = 1.5 * (75 + i * 16);
                const glow = ctx.createRadialGradient(x, y, 0, x, y, size);
                glow.addColorStop(0, '#91a99126');
                glow.addColorStop(1, '#d9e8a000'); ctx.fillStyle = glow;
                ctx.fillRect(x - size, y - size, size * 2, size * 2);
            }
            for (let i = 0; i < 19; i++) {
                const x = wrap(i * 149 + frame * 0.39 + Math.sin(frame / 34 + i) * 12 - camX * 0.36, width + 28) - 14;
                const y = wrap(i * 107 - frame * 0.17 + Math.cos(frame / 43 + i) * 10 - camY * 0.36, height + 28) - 14;
                ctx.globalAlpha = 0.12 + Math.sin(frame / 22 + i) ** 2 * (dark ? 0.77 : 0.45);
                ctx.fillStyle = dark ? '#dfe597' : '#c2ca82';
                ctx.beginPath(); ctx.ellipse(x, y, i % 4 ? 0.8 : 1.65, 0.85, 0, 0, Math.PI * 2); ctx.fill();
            }
        } else if (type === 'tundra') {
            ctx.strokeStyle = '#d3e4dc69'; ctx.lineWidth = 1; ctx.beginPath();
            for (let i = 0; i < 68; i++) {
                const x = wrap(i * 147 + biomeTick * (1.7 + i % 5 * 0.31) - camX * 0.18, width + 70) - 35;
                const y = wrap(i * 127 + Math.sin(biomeTick / 19 + i) * 9 - camY * 0.18, height + 28);
                ctx.moveTo(x, y); ctx.lineTo(x - 2 - i % 7, y + 0.6);
            }
            ctx.stroke();
            for (let i = 0; i < 5; i++) {
                const x = wrap(i * 267 + biomeTick * 1.35 - camX * 0.11, width + 340) - 170;
                const y = wrap(i * 141 + Math.sin(biomeTick / 48 + i) * 22 - camY * 0.15, height + 90) - 45;
                const frost = ctx.createRadialGradient(x, y, 0, x, y, 94 + i * 15);
                frost.addColorStop(0, '#c4e0dd28'); frost.addColorStop(1, '#e0eee300');
                ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.21); ctx.translate(-x, -y);
                ctx.fillStyle = frost; ctx.fillRect(x - 175, y - 175, 350, 350); ctx.restore();
            }
        } else if (type === 'snow') {
            // Thin wind ribbons and a few drifting ice crystals; no blizzard.
            ctx.strokeStyle = 'rgba(231,244,246,0.12)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let i = 0; i < 7; i++) {
                const x = wrap(i * 263 + frame * 1.3 - camX * 0.1, width + 240) - 120;
                const y = wrap(i * 173 + Math.sin(frame * 0.009 + i) * 14 - camY * 0.1, height + 50);
                ctx.moveTo(x, y); ctx.bezierCurveTo(x + 35, y - 11, x + 72, y + 9, x + 115, y - 4);
            }
            ctx.stroke();
            for (let i = 0; i < 32; i++) {
                const x = wrap(i * 151 + frame * (0.5 + i % 3 * 0.2) - camX * 0.15, width + 40) - 20;
                const y = wrap(i * 113 + frame * 0.24 - camY * 0.15, height + 40) - 20;
                ctx.fillStyle = i % 3 ? 'rgba(239,249,249,0.24)' : 'rgba(255,255,255,0.4)';
                ctx.fillRect(x, y, i % 3 ? 1 : 1.6, 1);
            }
        } else if (type === 'desert') {
            const gust = 0.5 + Math.sin(frame * 0.006) * 0.5;
            ctx.fillStyle = `rgba(173,136,77,${0.035 + gust * 0.06})`;
            ctx.fillRect(0, 0, width, height);
            ctx.globalAlpha = 0.25 + gust * 0.45;
            const cloud = cloudTexture();
            for (let layer = 0; layer < 4; layer++) {
                const x = wrap(frame * (1.8 + layer * 0.4) + layer * 379 - camX * 0.08, width + 760) - 760;
                const y = (layer + 0.2) * height / 4 + Math.sin(frame * 0.004 + layer) * 20;
                ctx.drawImage(cloud, x, y - 90, 1000, 220 + layer * 15);
            }
            ctx.globalAlpha = 1;
            ctx.strokeStyle = `rgba(229,195,130,${0.12 + gust * 0.12})`;
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            for (let i = 0; i < 46; i++) {
                const x = wrap(i * 167 + frame * (3.4 + i % 4 * 0.7), width + 140) - 70;
                const y = wrap(i * 97 + frame * 0.38 - camY * 0.08, height + 30);
                ctx.moveTo(x, y); ctx.lineTo(x + 8 + i % 5 * 3, y - 2);
            }
            ctx.stroke();
        } else if (type === 'lava') {
            ctx.fillStyle = 'rgba(27,5,4,0.08)';
            ctx.fillRect(0, 0, width, height);
            const glow = ctx.createLinearGradient(0, height * 0.45, 0, height);
            glow.addColorStop(0, 'rgba(103,26,9,0)');
            glow.addColorStop(1, 'rgba(110,29,10,0.11)');
            ctx.fillStyle = glow; ctx.fillRect(0, height * 0.45, width, height * 0.55);
            for (let i = 0; i < 42; i++) {
                const x = wrap(i * 181.3 + frame * (i % 4 ? 0.12 : 0.32) - camX * 0.08, width + 60) - 30;
                const y = wrap(i * 131.7 - frame * (0.35 + i % 3 * 0.16) - camY * 0.08, height + 80) - 40;
                ctx.fillStyle = i % 7 === 0 ? 'rgba(255,131,52,0.55)' : 'rgba(171,139,129,0.22)';
                ctx.fillRect(x, y, i % 7 === 0 ? 1.8 : 1.2, i % 7 === 0 ? 2.6 : 1.2);
            }
            ctx.strokeStyle = 'rgba(87,65,64,0.08)'; ctx.lineWidth = 9;
            ctx.beginPath();
            for (let i = 0; i < 5; i++) {
                const x = wrap(i * 317 + frame * 0.22, width + 260) - 130;
                const y = wrap(i * 217 - frame * 0.12, height + 160) - 80;
                ctx.moveTo(x, y); ctx.bezierCurveTo(x + 30, y - 13, x + 62, y + 8, x + 100, y - 11);
            }
            ctx.stroke();
        } else if (type === 'rain') {
            ctx.fillStyle = 'rgba(14,25,36,0.12)';
            ctx.fillRect(0, 0, width, height);
            const count = Math.min(220, Math.max(65, Math.floor(width * height / 8500)));
            for (let layer = 0; layer < 2; layer++) {
                ctx.strokeStyle = layer ? 'rgba(206,226,236,0.32)' : 'rgba(165,191,207,0.17)';
                ctx.lineWidth = layer ? 1.1 : 0.6;
                ctx.beginPath();
                for (let i = 0; i < count; i++) {
                    const x = wrap(i * 137.7 - frame * (layer ? 3.4 : 2.2) - camX * 0.12 + layer * 73, width + 60) - 30;
                    const y = wrap(i * 79.3 + frame * (layer ? 13 : 8) - camY * 0.12, height + 80) - 40;
                    ctx.moveTo(x, y); ctx.lineTo(x - (layer ? 6 : 3), y + (layer ? 23 : 13));
                }
                ctx.stroke();
            }
            for (let i = 0; i < 22; i++) {
                const life = wrap(frame + i * 17, 54) / 54;
                if (life > 0.5) continue;
                const x = wrap(i * 197.3 - camX, width + 80) - 40;
                const y = wrap(i * 113.7 - camY, height + 80) - 40;
                ctx.strokeStyle = `rgba(196,219,224,${0.22 * (1 - life * 2)})`;
                ctx.lineWidth = 0.7;
                ctx.beginPath(); ctx.ellipse(x, y, 1 + life * 12, 0.5 + life * 4, 0, 0, Math.PI * 2); ctx.stroke();
            }
        }
    }

    let nightMask;
    function drawFallingBoulder(ctx, camX, camY) {
        const rock = canyonBoulder, age = biomeTick - rock.started;
        const x = rock.x - camX, y = rock.y - camY, r = rock.wall.w / 2;
        const flight = Math.max(0, Math.min(1, (age - 24) / 54));
        const travel = flight ** 1.58;
        const originX = rock.fromX - camX, originY = rock.fromY - camY;
        ctx.save();
        ctx.fillStyle = '#39231b29'; ctx.strokeStyle = '#e6a3609b'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.86, 0, 0, Math.PI * 2); ctx.fill();
        if (age < 56) ctx.stroke();
        if (age > 10 && age < 58 && window.effectsEnabled !== false) {
            ctx.fillStyle = '#d0a078';
            for (let i = 0; i < 14; i++) {
                const fall = Math.max(0, age - 10 - i * 1.3);
                const px = originX + (i - 7) * (1.7 + fall * 0.23);
                const py = originY + fall * fall * 0.065;
                ctx.globalAlpha = Math.max(0, 0.68 - fall / 70);
                ctx.fillRect(px, py, i % 3 + 1.5, i % 2 + 1.6);
            }
        }
        ctx.globalAlpha = 1;
        ctx.translate(originX + (x - originX) * travel + (age < 24 ? Math.sin(age * 2.1) * age * 0.06 : 0),
            originY + (y - originY) * travel - Math.sin(flight * Math.PI) * 52);
        ctx.rotate(travel * 2.2);
        ctx.scale(r / 24, r / 19.5); drawCanyonRock(ctx, 24);
        ctx.restore();
    }

    function drawAtmosphere(ctx, canvas, player, camX, camY, objects, frame, type = current()) {
        ctx.save();
        if (type === 'mushroom') {
            drawSporeAtmosphere(ctx, canvas.width, canvas.height, player, camX, camY);
            ctx.globalAlpha = 1;
            drawTruffleAbsorption(ctx, canvas.width, canvas.height, camX, camY, player, objects);
        } else if (type === 'night') {
            ctx.save();
            drawWeather(ctx, canvas.width, canvas.height, frame, type, camX, camY);
            ctx.restore();
            const cx = player.x + player.w / 2;
            const cy = player.y + player.h / 2;
            const visibleBlockers = new Set();
            const points = visibilityPolygon(cx, cy, NIGHT_VISION_RADIUS, objects, visibleBlockers);
            if (!nightMask || nightMask.width !== canvas.width || nightMask.height !== canvas.height) {
                nightMask = surface(canvas.width, canvas.height);
            }
            const mask = nightMask.getContext('2d');
            mask.globalCompositeOperation = 'source-over';
            mask.clearRect(0, 0, canvas.width, canvas.height);
            mask.fillStyle = 'rgba(5,12,25,0.76)'; mask.fillRect(0, 0, canvas.width, canvas.height);
            mask.save();
            mask.beginPath(); mask.arc(cx - camX, cy - camY, NIGHT_VISION_RADIUS, 0, Math.PI * 2); mask.clip();
            mask.globalCompositeOperation = 'destination-out';
            const light = mask.createRadialGradient(cx - camX, cy - camY, 45, cx - camX, cy - camY, NIGHT_VISION_RADIUS);
            light.addColorStop(0, 'rgba(255,255,255,1)');
            light.addColorStop(0.4, 'rgba(255,255,255,0.95)');
            light.addColorStop(0.75, 'rgba(255,255,255,0.55)');
            light.addColorStop(1, 'rgba(255,255,255,0)');
            mask.fillStyle = light;
            mask.beginPath(); mask.moveTo(points[0].x - camX, points[0].y - camY);
            for (let i = 1; i < points.length; i++) mask.lineTo(points[i].x - camX, points[i].y - camY);
            mask.closePath(); mask.fill();
            // Reveal the whole top face of visible obstacles without exposing objects behind them.
            for (const obj of visibleBlockers) mask.fillRect(obj.x - camX, obj.y - camY, obj.w, obj.h);
            mask.restore();
            ctx.drawImage(nightMask, 0, 0);
            const glow = ctx.createRadialGradient(cx - camX, cy - camY, 0, cx - camX, cy - camY, NIGHT_VISION_RADIUS);
            glow.addColorStop(0, 'rgba(255,226,161,0.12)'); glow.addColorStop(0.6, 'rgba(255,226,161,0.035)'); glow.addColorStop(1, 'rgba(255,226,161,0)');
            ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = glow;
            ctx.beginPath(); ctx.moveTo(points[0].x - camX, points[0].y - camY);
            for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x - camX, points[i].y - camY);
            ctx.closePath(); ctx.fill();
        } else {
            if (type === 'canyon' && canyonBoulder) drawFallingBoulder(ctx, camX, camY);
            if (type === 'wasteland') drawAcidCorrosion(ctx, canvas.width, canvas.height, camX, camY);
            drawWeather(ctx, canvas.width, canvas.height, frame, type, camX, camY);
        }
        ctx.restore();
    }

    window.GameTerrain = { normalize, current, randomType, randomBiomes: RANDOM_TYPES, label, isFlooded, inAcid, corrodeInAcid, setBiomeSpawns, stepCanyonRockfall, speedFactor, reloadFactor, movementSpeed, canSee, tundraChill, NIGHT_VISION_RADIUS,
        groundColor, drawGround, addOilToWater, drawWall, drawWallCover, drawWoodenWall, drawWoodenWallBurn, drawWoodenWallRot, drawBox, drawBarrel, visibilityPolygon, drawAtmosphere, drawBiomeImmersion,
        resetBattle, updateMovement, hitMushrooms, vehicleVisibility, forEachSporeCover, truffleBoost, drawMovement, movementStats, getMotion, forEachIlluminatMark, activateIlluminatSuper,
        isIlluminatSuperActive, illuminatSuperStrength };
    window.currentTerrain = normalize(window.currentTerrain);
})();
