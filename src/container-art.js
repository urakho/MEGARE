// The shop, progression thumbnails and opening scene share one set of 3D models.
(function () {
    const models = {
        mini:      { size: [108, 58, 50], bevel: 5, lid: 13, locks: 1, armor: '#a76e32', metal: '#474c50', accent: '#ffcd67', glow: '255,186,67', mark: '◆' },
        bronze:    { size: [144, 62, 47], bevel: 6, lid: 11, locks: 2, armor: '#63774d', metal: '#747256', accent: '#dcc379', glow: '198,226,132', mark: 'Ⅱ' },
        legendary: { size: [139, 71, 59], bevel: 9, lid: 15, locks: 1, armor: '#4e5660', metal: '#ad8247', accent: '#ffd17a', glow: '255,188,73', mark: '✦' },
        glitch:    { size: [127, 70, 59], bevel: 12, lid: 11, locks: 2, armor: '#4b405c', metal: '#575369', accent: '#d69aff', glow: '174,82,255', mark: 'ERR-?' },
        mythic:    { size: [129, 76, 61], bevel: 15, lid: 15, locks: 2, armor: '#a24338', metal: '#67555a', accent: '#ff9971', glow: '255,97,64', mark: '▲' },
        omega:     { size: [130, 79, 53], bevel: 14, lid: 14, locks: 1, armor: '#bfcbd2', metal: '#576c81', accent: '#a9f3ff', glow: '93,220,255', mark: 'Ω' },
        alpha:     { size: [143, 73, 70], bevel: 7, lid: 18, locks: 2, armor: '#57616b', metal: '#8d999c', accent: '#ffc95c', glow: '255,178,48', mark: 'Α' },
        mechParts: { size: [133, 69, 52], bevel: 5, lid: 12, locks: 2, armor: '#71804b', metal: '#859094', accent: '#efe183', glow: '231,220,112', mark: '⚙' }
    };

    const flow = document.getElementById('containerFlowPreview');
    const thumbnails = new Map();
    const paintedCards = new WeakSet();
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const openingDuration = 1140;
    let flowModel = null;
    let openedAt = null;
    let animationId = null;
    const clamp = value => Math.max(0, Math.min(1, value));

    // A fixed camera looks down from above the front-right corner.
    const yaw = .53;
    const pitch = .36;
    const sinYaw = Math.sin(yaw);
    const cosYaw = Math.cos(yaw);
    const sinPitch = Math.sin(pitch);
    const cosPitch = Math.cos(pitch);
    function project([x, y, z]) {
        const horizontal = x * cosYaw - z * sinYaw;
        const forward = x * sinYaw + z * cosYaw;
        const height = y - 29;
        const scale = 420 / (385 - forward * cosPitch - height * sinPitch);
        return [120 + horizontal * scale, 116 - (height * cosPitch - forward * sinPitch) * scale];
    }

    function path(ctx, points) {
        ctx.beginPath();
        ctx.moveTo(...points[0]);
        for (const point of points.slice(1)) ctx.lineTo(...point);
        ctx.closePath();
    }

    function visible(points) {
        const [a, b, c] = points;
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0;
    }

    function shade(color, factor) {
        return '#' + [1, 3, 5].map(start => {
            const channel = parseInt(color.slice(start, start + 2), 16);
            return Math.min(255, Math.round(channel * factor)).toString(16).padStart(2, '0');
        }).join('');
    }

    function face(ctx, vertices, color, light) {
        const points = vertices.map(project);
        if (!visible(points)) return;
        const ys = points.map(point => point[1]);
        const gradient = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys) + .01);
        gradient.addColorStop(0, shade(color, light * 1.16));
        gradient.addColorStop(1, shade(color, light * .77));
        path(ctx, points);
        ctx.fillStyle = gradient;
        ctx.fill();
        ctx.stroke();
    }

    // Build each convex part from a horizontal footprint with shared top and bottom vertices.
    function prism(ctx, x, z, width, depth, low, high, bevel, color, { move, topCap = true, bottomCap = false } = {}) {
        const left = x - width / 2, right = x + width / 2;
        const front = z + depth / 2, back = z - depth / 2;
        const footprint = bevel ? [
            [left + bevel, front], [right - bevel, front], [right, front - bevel], [right, back + bevel],
            [right - bevel, back], [left + bevel, back], [left, back + bevel], [left, front - bevel]
        ] : [[left, front], [right, front], [right, back], [left, back]];
        const at = y => footprint.map(([px, pz]) => move ? move([px, y, pz]) : [px, y, pz]);
        const bottom = at(low);
        const top = at(high);
        for (let i = 0; i < top.length; i++) {
            const next = (i + 1) % top.length;
            const [ax, az] = footprint[i];
            const [bx, bz] = footprint[next];
            const length = Math.hypot(bx - ax, bz - az);
            const light = .68 + (.26 * (bx - ax) - .10 * (bz - az)) / length;
            face(ctx, [bottom[i], bottom[next], top[next], top[i]], color, light);
        }
        if (topCap) face(ctx, top, color, 1.12);
        if (bottomCap) face(ctx, bottom.slice().reverse(), color, .56);
    }

    function glow(ctx, x, y, radius, rgb, strength) {
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
        gradient.addColorStop(0, 'rgba(' + rgb + ',' + strength + ')');
        gradient.addColorStop(1, 'rgba(' + rgb + ',0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }

    function drawBody(ctx, model, opening) {
        const [width, depth, height] = model.size;
        const { armor, metal, accent, bevel, mark } = model;
        const front = depth / 2;
        const side = width / 2;
        // The base and collar share the shell edges. Internal caps would cover the armor in projection.
        prism(ctx, 0, 0, width, depth, 2, 10, bevel, metal, { topCap: false });
        prism(ctx, 0, 0, width, depth, 10, height - 5, bevel, armor, { topCap: false });
        prism(ctx, 0, 0, width, depth, height - 5, height, bevel, metal);

        const panelHalf = side - bevel - 8;
        const panelFront = front + .2;
        face(ctx, [
            [-panelHalf, 14, panelFront], [panelHalf, 14, panelFront],
            [panelHalf, height - 10, panelFront], [-panelHalf, height - 10, panelFront]
        ], armor, 1.04);

        for (const x of [-side + bevel + 4, side - bevel - 4]) {
            prism(ctx, x, front, 8, 5, 10, height - 4, 1, metal);
            for (const y of [15, height - 11]) prism(ctx, x, front + 3, 3.5, 2, y, y + 3.5, 0, '#a9acaa');
        }
        for (const z of [-front + bevel + 4, front - bevel - 4]) {
            prism(ctx, side, z, 5, 8, 10, height - 4, 1, metal);
        }

        // The badge and side ribs sit on their respective armor plates.
        const badgeWidth = mark === 'ERR-?' ? 45 : 31;
        prism(ctx, 0, front, badgeWidth, 5, 13, 35, 4, '#28313a');
        const origin = project([0, 24, front + 2.6]);
        const right = project([1, 24, front + 2.6]);
        const down = project([0, 23, front + 2.6]);
        ctx.save();
        ctx.transform(right[0] - origin[0], right[1] - origin[1], down[0] - origin[0], down[1] - origin[1], ...origin);
        ctx.fillStyle = accent;
        ctx.font = 'bold ' + (mark.length > 1 ? '11px monospace' : '16px sans-serif');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(mark, 0, 0);
        ctx.restore();

        for (let rib = -1; rib <= 1; rib++) {
            prism(ctx, side + 1, rib * 10, 3, 5, 17, height - 11, 1, metal);
        }
        const lockSpan = model.locks === 1 ? [0] : [-width * .22, width * .22];
        for (const x of lockSpan) {
            const lockWidth = mark === 'Ω' ? 24 : model.locks === 1 ? 19 : 14;
            prism(ctx, x, front + 2, lockWidth, 7, height - 14, height - 3, mark === 'Ω' ? 3.5 : 2, metal);
            prism(ctx, x, front + 5.6, lockWidth / 2, 2, height - 10, height - 7, .4, accent);
        }

        if (opening > 0) {
            const inset = bevel + 3;
            const corners = [
                [-side + inset, height, front - 5], [side - inset, height, front - 5],
                [side - inset, height, -front + 5], [-side + inset, height, -front + 5]
            ];
            ctx.save();
            path(ctx, corners.map(project));
            ctx.clip();
            ctx.fillStyle = '#0a0f15';
            ctx.fill();
            const lower = corners.map(([x, y, z]) => [x, y - 22, z]);
            for (let i = 0; i < corners.length; i++) {
                const next = (i + 1) % corners.length;
                face(ctx, [lower[next], lower[i], corners[i], corners[next]], metal, .53);
            }
            glow(ctx, ...project([0, height - 8, 0]), width * .48, model.glow, .38 + .33 * opening);
            ctx.restore();
        }
    }

    function drawLid(ctx, model, angle, release) {
        const [width, depth, height] = model.size;
        const { armor, metal, accent, bevel, lid, mark } = model;
        const front = depth / 2;
        const hinge = -front + 1;
        const sin = Math.sin(angle), cos = Math.cos(angle);
        const move = ([x, y, z]) => {
            const rise = y - height;
            const distance = z - hinge;
            return [x, height + rise * cos + distance * sin, hinge + distance * cos - rise * sin];
        };
        prism(ctx, 0, 0, width + 4, depth + 4, height, height + 4, bevel + 1, metal, {
            move, topCap: false, bottomCap: true
        });
        prism(ctx, 0, 0, width + 4, depth + 4, height + 4, height + lid, bevel + 1, armor, { move });
        const lidTop = [[-1, height + lid, 1], [1, height + lid, 1], [1, height + lid, -1]].map(move).map(project);
        if (visible(lidTop)) {
            const ribCount = mark === '⚙' ? 4 : 2;
            if (mark !== '⚙') {
                prism(ctx, 0, 0, width - 26, depth - 14, height + lid, height + lid + 2,
                    Math.min(bevel, 8), shade(armor, .84), { move });
            }
            for (let rib = 0; rib < ribCount; rib++) {
                const x = (rib - (ribCount - 1) / 2) * width / (ribCount + 1);
                const ribBase = height + lid + (mark === '⚙' ? 0 : 2);
                prism(ctx, x, 0, ribCount === 4 ? 8 : 9, depth - 18, ribBase, ribBase + 2, 2, metal, { move });
            }
        }
        const lockFront = [[-1, height, front], [1, height, front], [1, height + 1, front]].map(move).map(project);
        if (visible(lockFront)) {
            const lockSpan = model.locks === 1 ? [0] : [-width * .22, width * .22];
            for (const x of lockSpan) {
                const width = model.locks === 1 ? 12 : 8;
                prism(ctx, x, front + 4, width, 5, height - 6 + release * 8, height + 6 + release * 3, 1, accent, { move });
            }
        }
        prism(ctx, model.size[0] / 2 + 1, hinge, 7, 11, height - 6, height + 6, 2, metal);
    }

    function drawRelease(ctx, model, elapsed) {
        const [width, depth, height] = model.size;
        const [x, y] = project([0, height, depth / 2]);
        const charge = Math.sin(Math.PI * clamp((elapsed - 35) / 240));
        if (charge > 0) {
            glow(ctx, x, y, 44, model.glow, charge * .54);
            const start = project([-width * .42, height, depth / 2]);
            const end = project([width * .42, height, depth / 2]);
            ctx.beginPath();
            ctx.moveTo(...start);
            ctx.lineTo(...end);
            ctx.strokeStyle = model.accent;
            ctx.globalAlpha = charge;
            ctx.stroke();
        }
        const progress = clamp((elapsed - 220) / 630);
        if (progress <= 0 || progress >= 1) return;
        const spread = 1 - (1 - progress) ** 2;
        ctx.globalAlpha = 1;
        glow(ctx, x, y, 45 + 39 * spread, model.glow, .58 * (1 - progress) ** 2);
        for (let i = 0; i < 18; i++) {
            const angle = -Math.PI * (.08 + ((i * 17) % 23) / 26);
            const distance = (28 + (i * 19) % 72) * spread;
            const dx = Math.cos(angle) * distance;
            const dy = Math.sin(angle) * distance + 25 * progress ** 2;
            ctx.beginPath();
            ctx.moveTo(x + dx * .86, y + dy * .86);
            ctx.lineTo(x + dx, y + dy);
            ctx.strokeStyle = i % 4 === 0 ? '#fff2cf' : model.accent;
            ctx.lineWidth = i % 3 === 0 ? 2 : 1;
            ctx.globalAlpha = 1 - progress;
            ctx.stroke();
        }
    }

    function paint(canvas, model, { scene = false, elapsed = null } = {}) {
        const ctx = canvas?.getContext('2d');
        if (!ctx || !model) return;
        const opening = elapsed === null ? 0 : 1 - (1 - clamp((elapsed - 190) / 395)) ** 3;
        ctx.save();
        const scale = Math.min(canvas.width / 240, canvas.height / 200);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(scale, 0, 0, scale, (canvas.width - 240 * scale) / 2, (canvas.height - 200 * scale) / 2);
        if (scene) {
            glow(ctx, 120, 121, 111, model.glow, .21);
            ctx.beginPath();
            ctx.ellipse(120, 168, 102, 20, 0, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(' + model.glow + ',.28)';
            ctx.stroke();
        }
        ctx.beginPath();
        ctx.ellipse(119, 161, model.size[0] * .57, 15, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#070a0e80';
        ctx.fill();

        ctx.lineWidth = .85;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#141c24';
        if (elapsed !== null && !motion?.matches) {
            const tension = Math.sin(Math.PI * clamp(elapsed / 205));
            const recoil = Math.sin(7 * opening) * (1 - opening);
            ctx.translate(Math.sin(elapsed / 19) * tension * 1.6, 2 * tension - 7 * recoil);
        }
        // Leave headroom for the lid while keeping the crate on the same floor.
        if (opening > 0) {
            const zoom = 1 - .22 * opening;
            ctx.translate(120, 161);
            ctx.scale(zoom, zoom);
            ctx.translate(-120, -161);
        }
        drawBody(ctx, model, opening);
        drawLid(ctx, model, opening * 1.67, elapsed === null ? 0 : clamp(elapsed / 190));
        if (scene && elapsed !== null && !motion?.matches) drawRelease(ctx, model, elapsed);
        ctx.restore();
    }

    function modelFor(type, leagueColor) {
        const model = Object.hasOwn(models, type) ? models[type] : models.bronze;
        if (type === 'mini' || !/^#[0-9a-f]{6}$/i.test(leagueColor || '')) return model;
        const glow = [1, 3, 5].map(start => parseInt(leagueColor.slice(start, start + 2), 16)).join(',');
        return { ...model, armor: shade(leagueColor, .74), accent: leagueColor, glow };
    }

    function showShop() {
        for (const canvas of document.querySelectorAll('.container-shop-art')) {
            if (paintedCards.has(canvas)) continue;
            paint(canvas, modelFor(canvas.dataset.containerArt));
            paintedCards.add(canvas);
        }
    }

    function thumbnail(type) {
        if (type === 'normal') type = 'bronze';
        if (type === 'super') type = 'legendary';
        if (!Object.hasOwn(models, type)) return '';
        if (!thumbnails.has(type)) {
            const canvas = document.createElement('canvas');
            canvas.width = 120;
            canvas.height = 100;
            paint(canvas, models[type]);
            thumbnails.set(type, canvas.toDataURL());
        }
        return thumbnails.get(type);
    }

    function stopAnimation() {
        if (animationId !== null) cancelAnimationFrame(animationId);
        animationId = null;
    }

    function tick(now) {
        animationId = null;
        if (!flowModel || openedAt === null || document.hidden) return;
        const elapsed = motion?.matches ? openingDuration : now - openedAt;
        paint(flow, flowModel, { scene: true, elapsed });
        if (elapsed < openingDuration) animationId = requestAnimationFrame(tick);
    }

    function showFlow(type, leagueColor = null) {
        stopAnimation();
        openedAt = null;
        flowModel = modelFor(type, leagueColor);
        paint(flow, flowModel, { scene: true });
    }

    function setFlowStage(stage) {
        if (stage !== 'open' || !flowModel) return;
        const now = performance.now();
        openedAt = now;
        stopAnimation();
        tick(now);
    }

    function hideFlow() {
        stopAnimation();
        flowModel = null;
        openedAt = null;
    }

    document.addEventListener('visibilitychange', () => {
        stopAnimation();
        if (!document.hidden) tick(performance.now());
    }, { signal: gameSession.signal });
    gameSession.signal.addEventListener('abort', hideFlow, { once: true });

    window.ContainerArt = { showShop, thumbnail, setFlowStage, showFlow, hideFlow, openingDuration };
})();
