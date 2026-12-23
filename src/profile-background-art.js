// Original profile scenes drawn once and shared by the profile, rewards and shop.
(function () {
    const scenes = {
        forest:      { sky: '#081c23', air: '#426956', light: '#c5efaa', terrain: '#24463b' },
        desert:      { sky: '#2b2432', air: '#b07647', light: '#ffcf80', terrain: '#6e4938' },
        lava:        { sky: '#21151f', air: '#773c36', light: '#ff743a', terrain: '#432932' },
        space:       { sky: '#10132c', air: '#413760', light: '#bba6ff', terrain: '#2d294c' },
        hangar:      { sky: '#162332', air: '#485d69', light: '#ffc686', terrain: '#303d4b' },
        snowfield:   { sky: '#263547', air: '#7497a9', light: '#e6f8ff', terrain: '#486777' },
        laboratory:  { sky: '#132823', air: '#35584d', light: '#a5f8b6', terrain: '#224139' },
        battlefield: { sky: '#2b202a', air: '#8c645b', light: '#ffc78a', terrain: '#544345' },
        city:        { sky: '#10182d', air: '#4d5775', light: '#bed4ff', terrain: '#2d3652' },
        harbor:      { sky: '#172639', air: '#53778b', light: '#ffc994', terrain: '#304b5c' },
        canyon:      { sky: '#211a35', air: '#6b487c', light: '#e5b1ff', terrain: '#4d375e' },
        arctic:      { sky: '#101d33', air: '#306179', light: '#8cffda', terrain: '#274754' }
    };
    const width = 640, height = 360, horizon = 225;
    const ordinary = {
        steel: ['#182733', '#657b87', '#c7dce2', 'panels'],
        ice: ['#142c45', '#47778e', '#b5edf9', 'facets'],
        'plain-forest': ['#132620', '#44614a', '#a2c685', 'canopy'],
        'plain-desert': ['#372920', '#9d7145', '#f3c58b', 'dunes'],
        'plain-lava': ['#311b22', '#7c4136', '#ff9d55', 'cracks'],
        'plain-space': ['#171932', '#534770', '#acb9fa', 'orbits'],
        slate: ['#1b2330', '#566473', '#a5b4c1', 'layers'],
        rose: ['#321e30', '#82516b', '#ee9eb1', 'petals'],
        ocean: ['#132b43', '#2f7184', '#8ad8dd', 'waves'],
        moss: ['#213020', '#586d40', '#b8ca7b', 'cells'],
        amber: ['#30231c', '#97643a', '#f6bf6e', 'blocks'],
        violet: ['#221b38', '#604d84', '#c3a8f3', 'ribbons']
    };

    function paintOrdinary(ctx, [dark, surface, accent, motif]) {
        const base = ctx.createLinearGradient(0, height, width, 0);
        base.addColorStop(0, dark);
        base.addColorStop(.70, surface);
        base.addColorStop(1, dark);
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, width, height);
        glow(ctx, 485, 117, 180, accent);

        if (motif === 'panels' || motif === 'layers' || motif === 'blocks') {
            for (let i = -1; i < 7; i++) {
                const x = i * 112;
                const skew = motif === 'panels' ? 118 : motif === 'layers' ? -95 : 52;
                const top = motif === 'blocks' ? (i % 3) * 30 : 0;
                const edge = [[x, top], [x + 104, top], [x + 104 + skew, height], [x + skew, height]];
                shape(ctx, i % 2 ? dark + '90' : surface + '92', edge);
                stroke(ctx, accent + '62', motif === 'layers' ? 1 : 2, [edge[0], edge[1], edge[2]]);
                if (motif === 'panels') {
                    for (const y of [45, 309]) {
                        ctx.fillStyle = accent;
                        ctx.fillRect(x + 10 + (skew * y / height), y, 5, 3);
                    }
                }
            }
        } else if (motif === 'facets' || motif === 'cracks' || motif === 'cells') {
            for (let row = 0; row < 5; row++) {
                for (let column = 0; column < 8; column++) {
                    const x = column * 103 - 35 + (row % 2) * 31;
                    const y = row * 89 - 22;
                    const peak = [x + 26 + ((row * 11 + column * 17) % 37), y + 33];
                    const corners = [[x, y], [x + 108, y - 8], [x + 108, y + 90], [x, y + 90]];
                    shape(ctx, surface + '8c', [corners[0], corners[1], peak]);
                    shape(ctx, dark + '66', [corners[1], corners[2], peak]);
                    stroke(ctx, accent + (motif === 'cracks' ? '9a' : '45'), motif === 'cracks' ? 2.5 : 1,
                        motif === 'cells' ? [...corners, corners[0]] : [corners[0], peak, corners[2]]);
                }
            }
        } else if (motif === 'orbits' || motif === 'petals') {
            for (let i = 0; i < 6; i++) {
                ctx.beginPath();
                ctx.ellipse(460, 167, 75 + i * 25, (motif === 'orbits' ? 25 : 52) + i * 10, -.42 + i * .18, 0, Math.PI * 2);
                ctx.strokeStyle = accent + '93';
                ctx.lineWidth = i % 2 ? 1.5 : 5;
                ctx.stroke();
            }
            glow(ctx, 472, 152, 61, accent);
        } else {
            for (let i = 0; i < 8; i++) {
                const y = 42 + i * 44;
                const bend = motif === 'waves' ? 51 : motif === 'dunes' ? 108 : motif === 'ribbons' ? -105 : -47;
                ctx.beginPath();
                ctx.moveTo(0, y + 67);
                ctx.bezierCurveTo(170, y + bend, 310, y - bend, width, y - 46);
                ctx.lineTo(width, height + 20);
                ctx.lineTo(0, height + 20);
                ctx.fillStyle = i % 2 ? dark + 'a0' : surface + 'a0';
                ctx.fill();
                ctx.beginPath();
                ctx.moveTo(0, y + 67);
                ctx.bezierCurveTo(170, y + bend, 310, y - bend, width, y - 46);
                ctx.strokeStyle = accent + '6b';
                ctx.lineWidth = motif === 'ribbons' ? 4 : 2;
                ctx.stroke();
                if (motif === 'canopy') {
                    const x = 220 + ((i * 153) % 390);
                    shape(ctx, dark, [[x, y - 48], [x + 32, y + 17], [x - 27, y + 19]]);
                }
            }
        }
        const edge = ctx.createLinearGradient(0, 0, width, 0);
        edge.addColorStop(0, dark + 'c0');
        edge.addColorStop(.55, dark + '00');
        ctx.fillStyle = edge;
        ctx.fillRect(0, 0, width, height);
    }

    function shape(ctx, color, points) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(...points[0]);
        for (const point of points.slice(1)) ctx.lineTo(...point);
        ctx.closePath();
        ctx.fill();
    }

    function stroke(ctx, color, size, points) {
        ctx.strokeStyle = color;
        ctx.lineWidth = size;
        ctx.beginPath();
        ctx.moveTo(...points[0]);
        for (const point of points.slice(1)) ctx.lineTo(...point);
        ctx.stroke();
    }

    function glow(ctx, x, y, radius, color) {
        const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
        light.addColorStop(0, color + 'a0');
        light.addColorStop(1, color + '00');
        ctx.fillStyle = light;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }

    function skyline(ctx, colors, random, city) {
        for (let row = 0; row < 2; row++) {
            for (let x = -12; x < width; x += 18 + random() * 21) {
                const w = 12 + random() * 25, h = 16 + random() * (city ? 107 : 36);
                const bottom = 207 + row * 17, top = bottom - h;
                ctx.fillStyle = row ? colors.sky : colors.terrain;
                ctx.fillRect(x, top, w, h);
                if (city && random() > .55) {
                    ctx.fillRect(x + w * .6, top - 9, 2, 9);
                }
                ctx.fillStyle = colors.light;
                for (let windowY = top + 7; windowY < bottom - 6; windowY += 8) {
                    if (random() > .46) ctx.fillRect(x + 4 + random() * (w - 8), windowY, 3, 1.5);
                }
            }
        }
    }

    function landscape(ctx, type, colors, random) {
        for (let layer = 0; layer < 3; layer++) {
            const ridge = [[-5, height]];
            for (let x = -5; x <= width + 35; x += 18 + random() * 26) {
                const valley = Math.sin(x / 123 + layer) * (type === 'desert' ? 24 : 17);
                ridge.push([x, 135 + layer * 36 + valley - random() * (type === 'desert' ? 23 : 43)]);
            }
            ridge.push([width + 40, height]);
            shape(ctx, [colors.terrain + 'a0', colors.terrain, colors.sky][layer], ridge);
            if (type === 'snowfield' || type === 'arctic') stroke(ctx, colors.light + '50', 2, ridge.slice(1, -1));
        }
    }

    function facility(ctx, type, colors) {
        const laboratory = type === 'laboratory';
        const vanishing = 430;
        shape(ctx, colors.air + '80', [[265, 48], [567, 48], [551, 264], [285, 264]]);
        for (let section = 4; section >= 0; section--) {
            const scale = 1 - section * .16;
            const left = vanishing - 404 * scale, right = vanishing + 204 * scale;
            const top = 160 - 210 * scale, bottom = 200 + 139 * scale;
            const frame = [[left, bottom], [left, top + 40 * scale], [left + 58 * scale, top], [right - 42 * scale, top], [right, top + 36 * scale], [right, bottom]];
            stroke(ctx, colors.sky, 24 * scale, frame);
            stroke(ctx, colors.terrain, 5 * scale, frame);
            stroke(ctx, colors.light + 'bd', 4 * scale, [[left + 63 * scale, top + 9 * scale], [right - 49 * scale, top + 9 * scale]]);
        }
        for (const x of [62, 200, 577, 637]) stroke(ctx, colors.light + '45', 2, [[vanishing, 209], [x, height]]);
        if (laboratory) {
            glow(ctx, 441, 157, 86, colors.light);
            shape(ctx, '#10291e', [[407, 206], [411, 105], [465, 105], [470, 206]]);
            shape(ctx, '#559b68', [[413, 193], [416, 113], [460, 113], [464, 193]]);
            stroke(ctx, '#c7ffac', 6, [[425, 125], [439, 177], [451, 126]]);
        } else {
            shape(ctx, colors.sky, [[377, 213], [377, 116], [486, 116], [486, 213]]);
            stroke(ctx, colors.light + 'c0', 3, [[381, 209], [381, 120], [481, 120], [481, 209]]);
            stroke(ctx, colors.air, 6, [[430, 124], [430, 211]]);
        }
    }

    function landmarks(ctx, type, colors, random) {
        if (type === 'forest') {
            for (let i = 0; i < 34; i++) {
                const x = random() * width, y = 217 + random() * 105, h = 26 + random() * 77;
                const shade = x > 365 && x < 512 ? colors.terrain : colors.sky;
                shape(ctx, shade, [[x, y - h], [x + h * .21, y - h * .29], [x + h * .11, y - h * .32], [x + h * .27, y], [x - h * .22, y], [x - h * .10, y - h * .32], [x - h * .19, y - h * .29]]);
            }
        } else if (type === 'desert' || type === 'snowfield') {
            for (let i = 0; i < 7; i++) {
                const y = 242 + i * 17;
                ctx.beginPath();
                ctx.moveTo(0, y);
                ctx.bezierCurveTo(175, y + 18, 368, y - 40, 640, y - 5);
                ctx.strokeStyle = colors.light + '38';
                ctx.lineWidth = 1 + i / 2;
                ctx.stroke();
            }
        } else if (type === 'lava') {
            const river = [[507, 179], [448, 223], [488, 245], [383, 273], [420, 294], [245, 360]];
            for (const [size, shade] of [[32, '#6b252d'], [14, '#c04d32'], [4, '#ffab54']]) stroke(ctx, shade, size, river);
        } else if (type === 'canyon') {
            for (const [x, y, size] of [[445, 239, 76], [483, 247, 51], [413, 250, 47], [532, 289, 59], [125, 282, 36]]) {
                const tip = [x + size * .1, y - size];
                shape(ctx, '#9d73bd', [tip, [x + size * .28, y - size * .24], [x, y + 7], [x - size * .26, y - size * .25]]);
                shape(ctx, '#624d96', [tip, [x + size * .28, y - size * .24], [x, y + 7]]);
                stroke(ctx, colors.light, 1.3, [[x - size * .26, y - size * .25], tip, [x, y + 7]]);
            }
        } else if (type === 'arctic') {
            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            for (let i = 0; i < 18; i++) {
                ctx.beginPath();
                ctx.moveTo(119, 76 + i * 2.5);
                ctx.bezierCurveTo(279, 23 + i * 4, 343, 146 + i * 3, 490, 65 + i * 1.5);
                ctx.bezierCurveTo(553, 31 + i, 599, 52 + i, 640, 40 + i * 2);
                ctx.strokeStyle = i % 3 ? '#49e2ae16' : '#81a1ff18';
                ctx.lineWidth = 5;
                ctx.stroke();
            }
            ctx.restore();
        } else if (type === 'harbor') {
            for (const x of [219, 436, 553]) {
                stroke(ctx, '#142b3a', 5, [[x, 218], [x, 137], [x + 49, 135], [x + 49, 177]]);
                stroke(ctx, '#182d37', 2, [[x + 15, 147], [x + 37, 135], [x, 121], [x, 137]]);
            }
            for (let i = 0; i < 80; i++) {
                const x = random() * width, y = 221 + random() * 119;
                ctx.fillStyle = x > 350 && x < 540 ? '#dcb88943' : '#7cb4c533';
                ctx.fillRect(x, y, 3 + random() * 27, 1);
            }
        } else if (type === 'city') {
            stroke(ctx, '#d1d9ff91', 2, [[444, 0], [423, 48], [447, 45], [432, 107], [462, 61], [449, 65], [472, 0]]);
        } else if (type === 'battlefield') {
            for (const [x, y] of [[96, 287], [409, 252], [543, 302]]) {
                shape(ctx, '#241e2d', [[x - 31, y + 7], [x - 17, y - 18], [x + 24, y - 11], [x + 37, y + 9]]);
                glow(ctx, x + 10, y - 4, 27, '#ff8652');
            }
        }
    }

    function paint(ctx, type, colors, seed) {
        const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
        const sky = ctx.createLinearGradient(0, 0, 0, height);
        sky.addColorStop(0, colors.sky);
        sky.addColorStop(.56, colors.air);
        sky.addColorStop(1, colors.sky);
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, width, height);
        glow(ctx, 455, 146, 165, colors.light);
        if (type === 'space') {
            for (let i = 0; i < 160; i++) {
                ctx.fillStyle = random() > .83 ? '#e7e3ff' : '#b7a5ed5e';
                ctx.fillRect(random() * width, random() * 240, 1 + random() * 1.4, 1);
            }
            const planet = ctx.createLinearGradient(412, 55, 526, 173);
            planet.addColorStop(0, '#bda5f0'); planet.addColorStop(.55, '#644b89'); planet.addColorStop(1, '#282148');
            ctx.fillStyle = planet;
            ctx.beginPath(); ctx.arc(453, 112, 69, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#cfa9eab0'; ctx.lineWidth = 4;
            ctx.beginPath(); ctx.ellipse(453, 114, 103, 17, -.24, 0, Math.PI * 2); ctx.stroke();
        }
        if (type === 'hangar' || type === 'laboratory') facility(ctx, type, colors);
        else {
            landscape(ctx, type, colors, random);
            if (type === 'city' || type === 'harbor' || type === 'battlefield') skyline(ctx, colors, random, type === 'city');
            if (type === 'harbor') {
                ctx.fillStyle = '#25465d'; ctx.fillRect(0, horizon, width, height - horizon);
            }
            landmarks(ctx, type, colors, random);
        }
        for (let i = 0; i < 1400; i++) {
            ctx.fillStyle = i % 3 ? '#ffffff12' : '#00000020';
            ctx.fillRect(random() * width, random() * height, 1 + random() * 2, 1);
        }
        const shade = ctx.createLinearGradient(0, 0, width, 0);
        shade.addColorStop(0, '#080e1ab0'); shade.addColorStop(.43, '#080e1a18'); shade.addColorStop(1, '#080e1a12');
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, width, height);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const style = document.createElement('style');
    const artwork = Object.entries(scenes).map(([type, colors], i) => {
        paint(ctx, type, colors, 718 + i * 191);
        return `.profile-bg--${type}{--rare-art:url("${canvas.toDataURL('image/jpeg', .9)}");--scene-tone:${colors.terrain}}`;
    });
    for (const [type, colors] of Object.entries(ordinary)) {
        paintOrdinary(ctx, colors);
        artwork.push(`.profile-bg--${type}{--ordinary-art:url("${canvas.toDataURL('image/jpeg', .88)}");--scene-tone:${colors[0]}}`);
    }
    style.textContent = artwork.join('\n');
    document.head.appendChild(style);
})();
