// The shop, progression thumbnails and opening scene share one set of 3D models.
(function () {
    const models = {
        mini:      { size: [108, 58, 50], bevel: 5, lid: 13, locks: 1, armor: '#e88c35', panel: '#f9bb53', metal: '#425779', accent: '#ffe787', glow: '255,186,67', mark: '◆' },
        bronze:    { size: [144, 62, 47], bevel: 6, lid: 11, locks: 2, armor: '#82954a', panel: '#bdad5c', metal: '#495d50', accent: '#f8da74', glow: '198,226,132', mark: 'Ⅱ' },
        legendary: { size: [139, 71, 59], bevel: 9, lid: 15, locks: 1, armor: '#edbb29', panel: '#ffdf6a', metal: '#615044', accent: '#fff0a0', glow: '255,188,73', mark: '✦' },
        glitch:    { size: [127, 70, 59], bevel: 12, lid: 11, locks: 2, armor: '#583f85', panel: '#a269d7', metal: '#343849', accent: '#9effb7', glow: '174,82,255', mark: 'ERROR', glitch: true },
        mythic:    { size: [129, 76, 61], bevel: 15, lid: 15, locks: 2, armor: '#e64d39', panel: '#e66a38', metal: '#6b4b63', accent: '#ffbe70', glow: '255,97,64', mark: '▲' },
        omega:     { size: [130, 79, 53], bevel: 14, lid: 14, locks: 1, armor: '#d9eef3', panel: '#83bbdc', metal: '#42617f', accent: '#bafaff', glow: '93,220,255', mark: 'Ω', radiant: true },
        alpha:     { size: [143, 73, 70], bevel: 7, lid: 18, locks: 2, armor: '#7e8c9a', panel: '#aeb9c0', metal: '#39434f', accent: '#ffca49', glow: '255,178,48', mark: 'Α', radiant: true },
        mechParts: { size: [133, 69, 52], bevel: 5, lid: 12, locks: 2, armor: '#4c9870', panel: '#9db88c', metal: '#536477', accent: '#f5e16e', glow: '255,207,107', mark: '⚙' }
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

    function shade(color, factor, lift = 0) {
        return '#' + [1, 3, 5].map(start => {
            const channel = parseInt(color.slice(start, start + 2), 16);
            return Math.min(255, Math.round(channel * factor + (255 - channel) * lift)).toString(16).padStart(2, '0');
        }).join('');
    }

    function face(ctx, vertices, color, light) {
        const points = vertices.map(project);
        if (!visible(points)) return;
        const ys = points.map(point => point[1]);
        const gradient = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys) + .01);
        gradient.addColorStop(0, shade(color, light * 1.16, .17));
        gradient.addColorStop(.36, shade(color, light * 1.05, .06));
        gradient.addColorStop(1, shade(color, light * .79));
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

    // Fill the cavity in staggered layers, with smaller gears between the larger teeth.
    const gearPile = [
        [-43, -15, 8.5, 7, -.3, '#a6b6bb'], [-29, -16, 10, 8, -.7, '#bd8a51'],
        [-10, -17, 10, 9, -1.7, '#93a7b2'], [10, -16, 10, 7, -.5, '#b5c1c5'],
        [29, -17, 10, 8, -1.6, '#cca46a'], [43, -15, 8.5, 9, .5, '#8798a7'],
        [-41, -3, 10, 7, 0, '#93a7b2'], [-22, -2, 11, 8, 0, '#b5c1c5'],
        [-1, -2, 12, 9, 0, '#cca46a'], [22, -3, 11, 7, 0, '#8798a7'], [42, -1, 10, 8, 0, '#cb9d61'],
        [-39, 13, 10, 7, 3.1, '#cca46a'], [-22, 12, 11.5, 8, 3, '#8798a7'],
        [-3, 13, 12, 9, 4.4, '#cb9d61'], [21, 12, 11, 7, 3.4, '#a6b6bb'], [39, 12, 11.5, 8, 2.9, '#bd8a51'],
        [-2, -22, 6.5, 7, -1.1, '#a7adb0'], [22, -22, 6.5, 7, -1, '#ba8b4e'],
        [-45, 6, 6.5, 7, 0, '#99acb7'], [45, 5, 6, 7, 0, '#af8547'],
        [-20, 18, 7, 8, 3, '#b1bdc5'], [17, 19, 7, 8, 3.5, '#a78655']
    ].sort(([xA, zA], [xB, zB]) => (xA - xB) * sinYaw + (zA - zB) * cosYaw)
        .map(([x, z, radius, teeth, offsetFromRim, color], index) => {
            const height = models.mechParts.size[2] + offsetFromRim;
            const tilt = index % 2 === 0 ? -.17 : -.10;
            const point = (angle, distance, level) => {
                const offsetZ = Math.sin(angle) * distance;
                return project([x + Math.cos(angle) * distance, height + level + offsetZ * tilt, z + offsetZ]);
            };
            const outline = Array.from({ length: teeth * 4 }, (_, step) => {
                const angle = step * Math.PI * 2 / (teeth * 4) + index * .55;
                const outer = step % 4 === 1 || step % 4 === 2;
                return [angle, radius * (outer ? 1 : .79)];
            });
            return {
                color,
                top: outline.map(([angle, distance]) => point(angle, distance, 0)),
                base: outline.map(([angle, distance]) => point(angle, distance, -3.5)),
                hub: Array.from({ length: 12 }, (_, step) => point(step * Math.PI / 6, radius * .46, 0)),
                bore: Array.from({ length: 6 }, (_, step) => point(step * Math.PI / 3, radius * .28, 0))
            };
        });

    function drawPartGears(ctx) {
        ctx.lineWidth = .9;
        ctx.strokeStyle = '#302c26';
        for (const { color, top, base, hub, bore } of gearPile) {
            const ys = top.map(point => point[1]);
            const shine = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
            shine.addColorStop(0, shade(color, 1.15, .18));
            shine.addColorStop(.44, color);
            shine.addColorStop(1, shade(color, .68));
            path(ctx, base);
            ctx.fillStyle = shade(color, .43);
            ctx.fill();
            ctx.stroke();
            for (let edge = 0; edge < top.length; edge++) {
                const next = (edge + 1) % top.length;
                const wall = [base[next], base[edge], top[edge], top[next]];
                if (!visible(wall)) continue;
                path(ctx, wall);
                ctx.fillStyle = shade(color, edge % 4 === 1 ? .75 : .55);
                ctx.fill();
            }
            path(ctx, top);
            ctx.fillStyle = shine;
            ctx.fill();
            ctx.stroke();
            path(ctx, hub);
            ctx.fillStyle = shade(color, .82);
            ctx.fill();
            ctx.stroke();
            path(ctx, bore);
            ctx.fillStyle = '#30271d';
            ctx.fill();
        }
    }

    function drawBody(ctx, model, opening) {
        const [width, depth, height] = model.size;
        const { armor, panel, metal, accent, bevel, mark } = model;
        const front = depth / 2;
        const side = width / 2;
        // The base and collar share the shell edges. Internal caps would cover the armor in projection.
        prism(ctx, 0, 0, width, depth, 2, 10, bevel, metal, { topCap: false });
        prism(ctx, 0, 0, width, depth, 10, height - 5, bevel, armor, { topCap: false });
        prism(ctx, 0, 0, width, depth, height - 5, height, bevel, metal);

        const panelHalf = side - bevel - 8;
        const panelFront = front + .2;
        face(ctx, [
            [-panelHalf + 5, 14, panelFront], [panelHalf - 5, 14, panelFront], [panelHalf, 19, panelFront],
            [panelHalf, height - 10, panelFront], [-panelHalf, height - 10, panelFront], [-panelHalf, 19, panelFront]
        ], panel, 1.01);
        const sideInset = front - bevel - 6;
        const panelSide = side + .25;
        face(ctx, [
            [panelSide, 14, sideInset], [panelSide, 14, -sideInset],
            [panelSide, height - 10, -sideInset], [panelSide, height - 10, sideInset]
        ], panel, .72);

        // Short diagonal markings identify the reinforced edges of the front panel.
        for (const edge of [-1, 1]) {
            for (let stripe = 0; stripe < 2; stripe++) {
                const x = edge < 0 ? -panelHalf + 5 + stripe * 6 : panelHalf - 17 + stripe * 6;
                const z = front + .4;
                path(ctx, [[x, 17, z], [x + 3, 17, z], [x + 8, 24, z], [x + 5, 24, z]].map(project));
                ctx.fillStyle = shade(accent, .78);
                ctx.fill();
            }
        }

        for (const x of [-side + bevel + 4, side - bevel - 4]) {
            prism(ctx, x, front, 8, 5, 10, height - 4, 1, metal);
            for (const y of [15, height - 11]) prism(ctx, x, front + 3, 4, 2, y, y + 3.5, .75, '#bcc1c3');
        }
        for (const z of [-front + bevel + 4, front - bevel - 4]) {
            prism(ctx, side, z, 5, 8, 10, height - 4, 1, metal);
        }

        if (model.radiant) {
            const omega = mark === 'Ω';
            for (const direction of [-1, 1]) {
                const x = direction * (omega ? 32 : 37);
                const y = omega ? height - 25 : height - 27;
                prism(ctx, x, front + .9, omega ? 19 : 24, 3, y, y + (omega ? 8 : 11), 1.2, metal);
                for (const offset of [-5, 5]) {
                    prism(ctx, x + offset, front + 2.6, omega ? 6 : 4, 1, y + 3, y + 5.5, .3,
                        omega ? accent : panel);
                }
            }
        }

        // The badge and side ribs sit on their respective armor plates.
        const badgeWidth = model.glitch ? 49 : 31;
        prism(ctx, 0, front, badgeWidth, 5, 13, 35, 4, '#28313a');
        const origin = project([0, 24, front + 2.6]);
        const right = project([1, 24, front + 2.6]);
        const down = project([0, 23, front + 2.6]);
        ctx.save();
        ctx.transform(right[0] - origin[0], right[1] - origin[1], down[0] - origin[0], down[1] - origin[1], ...origin);
        ctx.fillStyle = accent;
        ctx.font = model.glitch ? 'bold 12px monospace' : 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(mark, 0, 0);
        ctx.restore();

        if (model.glitch) {
            prism(ctx, side, 0, 5, 33, 16, height - 10, 2, '#252039');
            for (const [y, length, color] of [[24, 16, '#ff659a'], [30, 25, '#b286ff'], [38, 19, '#77f5ce']]) {
                prism(ctx, side + 3, 0, 1.5, length, y, y + 2.5, 0, color);
            }
        } else if (model.radiant) {
            drawPremiumSide(ctx, model, side, sideInset, height);
        } else {
            const slotDepth = Math.min(22, sideInset * 1.5);
            prism(ctx, side + 1, 0, 4, slotDepth + 5, 19, height - 14, 1, metal);
            for (let slot = 0; slot < 3; slot++) {
                const y = 22 + (height - 41) * slot / 3;
                prism(ctx, side + 3.2, 0, 1.5, slotDepth, y, y + 2.5, 0, '#273246');
            }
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
            const center = project([0, height - 8, 0]);
            if (mark === '⚙') {
                glow(ctx, ...center, width * .55, model.glow, .86);
                drawPartGears(ctx);
                glow(ctx, ...center, width * .44, model.glow, .18);
            } else {
                glow(ctx, ...center, width * .55, model.glow, .55 + .32 * opening);
                glow(ctx, ...center, width * .26, '255,255,240', (model.radiant ? .9 : .46) * opening);
            }
            ctx.restore();
        }
    }

    function drawPremiumSide(ctx, model, side, inset, height) {
        const omega = model.mark === 'Ω';
        const width = inset * 1.65;
        const top = height - 14;
        prism(ctx, side + 1, 0, 5, width, 18, top, 2, model.metal);
        const outer = side + 4;
        for (const y of [22, top - 7]) {
            prism(ctx, outer, 0, 2, width - 5, y, y + 2, 0, omega ? model.accent : model.panel);
        }
        for (const z of [-width / 3, 0, width / 3]) {
            prism(ctx, outer + 1, z, 2.5, 3.5, 25, top - 5, .7, omega ? model.armor : '#707985');
        }
        if (!omega) {
            for (const z of [-inset - 1, inset + 1]) {
                prism(ctx, side + 2, z, 5, 7, 14, top + 4, 1, model.panel);
                prism(ctx, side + 5, z, 1.5, 4, 19, 22, .5, model.accent);
            }
        }
    }

    function drawLid(ctx, model, angle, release) {
        const [width, depth, height] = model.size;
        const { armor, panel, metal, accent, bevel, lid, mark } = model;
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
        if (model.radiant) {
            drawPremiumLid(ctx, model, move, visible(lidTop));
        } else if (visible(lidTop)) {
            const ribCount = mark === '⚙' ? 4 : 2;
            if (mark !== '⚙') {
                prism(ctx, 0, 0, width - 26, depth - 14, height + lid, height + lid + 2,
                    Math.min(bevel, 8), panel, { move });
            }
            for (let rib = 0; rib < ribCount; rib++) {
                const x = (rib - (ribCount - 1) / 2) * width / (ribCount + 1);
                const ribBase = height + lid + (mark === '⚙' ? 0 : 2);
                prism(ctx, x, 0, ribCount === 4 ? 8 : 9, depth - 18, ribBase, ribBase + 2, 2, metal, { move });
            }
            for (const x of [-width / 2 + bevel + 5, width / 2 - bevel - 5]) {
                for (const z of [-front + 6, front - 6]) {
                    prism(ctx, x, z, 4.5, 4.5, height + lid, height + lid + 1.8, 1, metal, { move });
                }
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

    function drawPremiumLid(ctx, model, move, topVisible) {
        const [width, depth, height] = model.size;
        const omega = model.mark === 'Ω';
        const deck = height + model.lid;
        if (topVisible) {
            prism(ctx, 0, 0, width - 24, depth - 14, deck, deck + 2, 8, model.panel, { move });
            for (const x of [-width * .24, width * .24]) {
                const railWidth = omega ? 13 : 19;
                prism(ctx, x, 0, railWidth, depth - 21, deck + 2, deck + 5, 4, model.metal, { move });
                prism(ctx, x, 0, omega ? 4 : 9, depth - 33, deck + 5, deck + 6, 1, omega ? model.accent : model.armor, { move });
                for (const z of [-depth * .24, depth * .24]) {
                    prism(ctx, x, z, 6, 5, deck + 6, deck + 7, 1, omega ? model.armor : model.accent, { move });
                }
            }
            prism(ctx, 0, 0, omega ? 30 : 25, omega ? 27 : 23, deck + 2, deck + 5, 5, model.metal, { move });
            prism(ctx, 0, 0, omega ? 20 : 14, 14, deck + 5, deck + 6, 4, omega ? model.accent : model.panel, { move });
        } else {
            const inner = height - .5;
            const insetWidth = width / 2 - 15;
            const insetDepth = depth / 2 - 9;
            face(ctx, [
                [-insetWidth, inner, -insetDepth], [insetWidth, inner, -insetDepth],
                [insetWidth, inner, insetDepth], [-insetWidth, inner, insetDepth]
            ].map(move), model.panel, .5);
            for (const x of [-width * .27, width * .27]) {
                prism(ctx, x, 0, 7, depth - 26, inner - 1.5, inner, 1, omega ? model.accent : model.metal,
                    { move, topCap: false, bottomCap: true });
            }
        }
    }

    function drawRelease(ctx, model, elapsed) {
        const [width, depth, height] = model.size;
        const [x, y] = project([0, height, depth / 2]);
        ctx.save();
        const charge = Math.sin(Math.PI * clamp((elapsed - 35) / 240));
        if (charge > 0) {
            glow(ctx, x, y, 54, model.glow, charge * .74);
            const start = project([-width * .42, height, depth / 2]);
            const end = project([width * .42, height, depth / 2]);
            ctx.beginPath();
            ctx.moveTo(...start);
            ctx.lineTo(...end);
            ctx.strokeStyle = model.accent;
            ctx.globalAlpha = charge;
            ctx.lineWidth = 2.5;
            ctx.stroke();
        }
        const progress = clamp((elapsed - 190) / 900);
        if (progress <= 0 || progress >= 1) {
            ctx.restore();
            return;
        }
        const spread = 1 - (1 - progress) ** 2;
        const light = clamp((elapsed - 190) / 90) * (1 - progress) ** .8;
        const [mouthX, mouthY] = project([0, height, 0]);
        const parts = model.mark === '⚙';
        const radius = model.radiant ? 116 : parts ? 89 : 77;
        ctx.globalAlpha = 1;
        glow(ctx, mouthX, mouthY - (parts ? 27 : 14), radius, model.glow, light);
        glow(ctx, mouthX, mouthY - (parts ? 23 : 4), radius * .53, '255,255,240',
            light * (model.radiant ? 1 : parts ? .42 : .72));
        if (model.radiant) {
            const rays = ctx.createLinearGradient(0, mouthY, 0, mouthY - 85);
            rays.addColorStop(0, '#fff9d9');
            rays.addColorStop(1, 'rgba(' + model.glow + ',0)');
            ctx.fillStyle = rays;
            ctx.globalAlpha = light * .76;
            for (const offset of [-50, -23, 8, 38]) {
                path(ctx, [[mouthX + offset * .26 - 7, mouthY], [mouthX + offset * .26 + 7, mouthY],
                    [mouthX + offset * 1.7 + 15, mouthY - 87], [mouthX + offset * 1.7, mouthY - 87]]);
                ctx.fill();
            }
        }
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
        ctx.restore();
    }

    function tearPicture(ctx, canvas, scale, elapsed) {
        if (elapsed <= 55 || elapsed >= 1055) return;
        const strength = Math.sin(Math.PI * (elapsed - 55) / 1000);
        const step = Math.floor(elapsed / 77);
        const originX = (canvas.width - 240 * scale) / 2;
        const originY = (canvas.height - 200 * scale) / 2;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        for (let strip = 0; strip < 5; strip++) {
            const top = Math.round(originY + (38 + strip * 23 + (step * 11 + strip * 3) % 17) * scale);
            const height = Math.max(1, Math.round((3 + (step + strip * 3) % 8) * scale));
            const left = Math.round(originX + 18 * scale);
            const width = Math.round(204 * scale);
            const shift = Math.round((strip % 2 === 0 ? -1 : 1) * (5 + (step * 5 + strip) % 11) * strength * scale);
            ctx.drawImage(canvas, left, top, width, height, left + shift, top, width, height);
        }
        ctx.restore();
    }

    function drawGlitchBreak(ctx, model, elapsed) {
        const [, depth, height] = model.size;
        const front = depth / 2 + .5;
        const charge = clamp((elapsed - 45) / 185);
        const burst = clamp((elapsed - 230) / 890);
        if (!charge || burst === 1) return;

        const crack = [
            [44, height - 4, front], [34, height - 13, front], [40, height - 18, front],
            [30, height - 28, front], [35, height - 36, front], [29, 14, front]
        ].map(project);
        ctx.save();
        ctx.globalAlpha = (1 - burst) ** .65 * charge;
        ctx.beginPath();
        ctx.moveTo(...crack[0]);
        for (const point of crack.slice(1, 2 + Math.floor(charge * (crack.length - 2)))) ctx.lineTo(...point);
        ctx.strokeStyle = '#170f2c';
        ctx.lineWidth = 5 + burst * 3;
        ctx.stroke();
        ctx.strokeStyle = '#b0ffd5';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        const [x, y] = crack[1];
        // Offset scan lines and color fringes stay around the crate during the break.
        const step = Math.floor(elapsed / 85);
        for (let line = 0; line < 12; line++) {
            const left = x - 112 + ((line * 29 + step * 13) % 150);
            const top = y - 86 + ((line * 19 + step * 7) % 122);
            const length = 11 + (line * 7) % 34;
            ctx.fillStyle = '#fb5dba';
            ctx.fillRect(left - 4, top + 1, length, 2);
            ctx.fillStyle = '#68efce';
            ctx.fillRect(left, top, length, line % 3 === 0 ? 4 : 2);
        }

        if (burst > 0) {
            const spread = 1 - (1 - burst) ** 2;
            for (let piece = 0; piece < 8; piece++) {
                const direction = piece % 2 === 0 ? 1 : -1;
                const distance = (26 + (piece * 13) % 55) * spread;
                const left = x + direction * distance;
                const top = y - (28 + (piece * 17) % 62) * spread + 40 * burst ** 2;
                const size = 3 + (piece * 5) % 8;
                path(ctx, [[left, top], [left + direction * size, top - 4],
                    [left + direction * (size - 1), top + 2], [left + direction * 2, top + size]]);
                ctx.fillStyle = piece % 3 === 0 ? model.accent : shade(model.armor, .96, .18);
                ctx.strokeStyle = '#231534';
                ctx.lineWidth = 1;
                ctx.fill();
                ctx.stroke();
            }
        }
        ctx.restore();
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

        ctx.lineWidth = 1.25;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#141c24';
        if (elapsed !== null && !motion?.matches) {
            const tension = Math.sin(Math.PI * clamp(elapsed / 205));
            const recoil = Math.sin(7 * opening) * (1 - opening);
            const interference = model.glitch && elapsed >= 65 && elapsed < 440
                ? (Math.floor(elapsed / 53) % 3 - 1) * 3 * (1 - opening * .6)
                : 0;
            ctx.translate(Math.sin(elapsed / 19) * tension * 1.6 + interference, 2 * tension - 7 * recoil);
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
        if (scene && elapsed !== null && !motion?.matches) {
            drawRelease(ctx, model, elapsed);
            if (model.glitch) {
                tearPicture(ctx, canvas, scale, elapsed);
                drawGlitchBreak(ctx, model, elapsed);
            }
        }
        ctx.restore();
    }

    function modelFor(type, leagueColor) {
        const model = Object.hasOwn(models, type) ? models[type] : models.bronze;
        if (type === 'mini' || !/^#[0-9a-f]{6}$/i.test(leagueColor || '')) return model;
        const glow = [1, 3, 5].map(start => parseInt(leagueColor.slice(start, start + 2), 16)).join(',');
        return { ...model, armor: shade(leagueColor, .74), panel: shade(leagueColor, .9, .22), accent: leagueColor, glow };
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
