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
        const base = ctx.createLinearGradient(0, 0, 0, height);
        base.addColorStop(0, dark);
        base.addColorStop(.55, surface);
        base.addColorStop(1, dark);
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, width, height);

        if (motif === 'petals') {
            paintRose(ctx);
        } else if (motif === 'ribbons') {
            paintLilac(ctx);
        } else if (motif === 'canopy') {
            glow(ctx, 421, 94, 160, accent);
            shape(ctx, '#314c3b', [[0, 173], [140, 130], [272, 200], [437, 144], [640, 175], [640, 360], [0, 360]]);
            for (let i = 0; i < 22; i++) {
                const x = ((i * 107) % 660) - 12;
                if (x < 355 || x > 510 || i < 8) pine(ctx, x, 171 + i * 7, 80 + (i * 37) % 119,
                    i < 8 ? '#476956' : i < 15 ? '#284837' : '#163629');
            }
            curve(ctx, '#739572', [435, 209], [[408, 251, 500, 247, 482, 284], [470, 305, 412, 337, 442, 360]], [[334, 360]], [[392, 314, 462, 292, 452, 272], [439, 246, 408, 238, 435, 209]]);
        } else if (motif === 'dunes') {
            glow(ctx, 443, 99, 135, accent);
            oval(ctx, '#ffe1ac', 443, 99, 32, 32);
            curve(ctx, '#b17852', [0, 224], [[175, 172, 284, 169, 399, 219], [484, 242, 558, 166, 640, 181]], [[640, 360], [0, 360]]);
            curve(ctx, '#e0ab70', [0, 297], [[229, 250, 356, 144, 525, 233], [562, 253, 600, 264, 640, 260]], [[640, 360], [0, 360]]);
            curve(ctx, '#794a3e', [0, 313], [[211, 246, 316, 202, 416, 236], [474, 251, 529, 274, 640, 273]], [[640, 360], [0, 360]]);
            curve(ctx, '#a87051', [243, 360], [[403, 271, 468, 258, 640, 304]], [[640, 360]]);
        } else if (motif === 'waves') {
            glow(ctx, 478, 106, 142, '#9be5e7');
            shape(ctx, '#306f86', [[0, 191], [640, 177], [640, 360], [0, 360]]);
            curve(ctx, '#24546b', [0, 301], [[142, 324, 307, 152, 425, 137], [508, 125, 564, 174, 578, 215], [535, 181, 503, 181, 480, 214], [460, 263, 548, 280, 640, 281]], [[640, 360], [0, 360]]);
            curve(ctx, '#4eafbd', [230, 256], [[322, 200, 379, 128, 454, 140], [507, 145, 552, 165, 578, 215], [538, 184, 491, 170, 470, 214], [449, 227, 455, 240, 465, 251], [402, 203, 371, 197, 230, 256]], []);
            curve(ctx, '#ddf7ef', [340, 188], [[410, 130, 467, 117, 517, 147], [556, 159, 574, 185, 578, 215], [548, 191, 537, 179, 514, 179], [490, 164, 481, 173, 465, 182], [422, 173, 389, 170, 340, 188]], []);
            for (let i = 0; i < 55; i++) {
                const x = 321 + (i * 103) % 268, y = 128 + (i * 31) % 110;
                oval(ctx, '#c8f1e765', x, y, 1 + i % 4, 1 + i % 2);
            }
        } else if (motif === 'orbits') {
            starField(ctx, 227, 150);
            glow(ctx, 433, 155, 147, '#6f90ec');
            const globe = ctx.createRadialGradient(381, 111, 4, 444, 161, 108);
            globe.addColorStop(0, '#e2f0ff'); globe.addColorStop(.45, '#5982b9'); globe.addColorStop(.82, '#233857'); globe.addColorStop(1, '#11182e');
            oval(ctx, globe, 426, 166, 104, 104);
            ctx.strokeStyle = '#9cd4ff'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(426, 166, 104, Math.PI * .9, Math.PI * 1.79); ctx.stroke();
            oval(ctx, '#a5afd3', 541, 69, 13, 13);
        } else if (motif === 'cracks') {
            const seam = [[529, 0], [464, 74], [488, 116], [391, 174], [428, 224], [313, 290], [340, 360]];
            shape(ctx, '#271c25', [[640, 0], ...seam, [640, 360]]);
            for (let i = 0; i < seam.length - 1; i++) {
                const [x, y] = seam[i];
                shape(ctx, i % 2 ? '#604044' : '#714a41', [[x, y], seam[i + 1], [x + 90, y + 37], [x + 110, y - 18]]);
            }
            for (const [size, color] of [[26, '#8c322c'], [13, '#ee6737'], [4, '#ffc189']]) stroke(ctx, color, size, seam);
            stroke(ctx, '#f58f46', 5, [[391, 174], [303, 202], [267, 234], [211, 220]]);
            stroke(ctx, '#f58f46', 4, [[428, 224], [515, 268], [594, 252]]);
            glow(ctx, 403, 207, 106, '#ea744d');
        } else if (motif === 'panels') {
            ctx.save();
            ctx.translate(375, 177);
            ctx.rotate(-.18);
            for (const [x, y, w, h, tint] of [[-510, -290, 410, 600, '#35434d'], [-100, -270, 340, 580, '#566b77'], [222, -210, 200, 480, '#293a49']]) {
                const plate = ctx.createLinearGradient(x, 0, x + w, 0);
                plate.addColorStop(0, '#18242f'); plate.addColorStop(.16, tint); plate.addColorStop(.68, tint); plate.addColorStop(1, '#b8c4c8');
                ctx.fillStyle = plate;
                ctx.fillRect(x, y, w, h);
                for (const dy of [-110, 104]) {
                    oval(ctx, '#18232c', x + w - 35, dy, 14, 14);
                    oval(ctx, '#b0bfca', x + w - 36, dy - 2, 10, 10);
                    stroke(ctx, '#24333f', 3, [[x + w - 41, dy + 4], [x + w - 30, dy - 6]]);
                }
            }
            ctx.restore();
        } else if (motif === 'facets' || motif === 'layers') {
            const ice = motif === 'facets';
            for (let i = 0; i < 8; i++) {
                const x = 124 + (i * 131) % 494, y = 240 + (i * 29) % 92, size = 57 + (i * 39) % 161;
                const top = [x + (ice ? size * .27 : -size * .72), y - size];
                const points = [[x - size * .58, y], [x - size * .45, y - size * .47], top, [x + size * .62, y - size * .2], [x + size * .33, y + size * .15]];
                shape(ctx, i % 2 ? surface : dark, points);
                shape(ctx, ice ? '#63a4c4' : '#778592', [points[1], top, points[3], [x + 10, y - size * .29]]);
                shape(ctx, ice ? '#accbd3' : '#475867', [top, points[3], points[4], [x + 10, y - size * .29]]);
                stroke(ctx, accent, ice ? 3 : 2, [points[1], top, points[3]]);
                if (!ice) stroke(ctx, '#263645', 4, [[x - size * .46, y - size * .28], [x + size * .39, y - size * .31]]);
            }
        } else if (motif === 'cells') {
            for (const [x, y, w, h, color] of [[361, 149, 125, 55, '#627459'], [474, 215, 142, 73, '#485a45'], [213, 250, 111, 61, '#3d4c41'], [554, 308, 155, 55, '#536247']]) {
                oval(ctx, '#1e302a', x, y + 15, w, h);
                oval(ctx, color, x, y, w, h);
                for (let i = 0; i < 29; i++) {
                    const a = i * 2.399, r = Math.sqrt(i / 28);
                    oval(ctx, ['#849950', '#a0ae59', '#65783f'][i % 3], x + Math.cos(a) * r * w * .86, y - 12 + Math.sin(a) * r * h * .53, 7 + i % 12, 3 + i % 8, a);
                }
            }
        } else if (motif === 'blocks') {
            glow(ctx, 430, 170, 152, '#fdad50');
            const tip = [[306, 141], [367, 77], [483, 68], [547, 150], [513, 253], [414, 293], [330, 231]];
            shape(ctx, '#d68a39', tip);
            shape(ctx, '#ffcf6f', [tip[0], tip[1], tip[2], [472, 112], [370, 164]]);
            shape(ctx, '#b9652b', [tip[2], tip[3], tip[4], [471, 226], [497, 146]]);
            shape(ctx, '#99512f', [tip[0], [370, 164], [471, 226], tip[4], tip[5], tip[6]]);
            shape(ctx, '#f5ad4c', [[370, 164], [472, 112], [497, 146], [471, 226]]);
            ctx.save();
            ctx.translate(426, 157); ctx.rotate(-.54);
            oval(ctx, '#6d3e31', 0, 0, 8, 18);
            oval(ctx, '#623b2b', 0, -17, 5, 7);
            for (const side of [-1, 1]) {
                oval(ctx, '#69372375', side * 9, 3, 9, 17, side * -.23);
                for (const y of [-9, -2, 5]) stroke(ctx, '#733f31', 2, [[side * 4, y], [side * 12, y - 4], [side * 17, y]]);
            }
            ctx.restore();
        }
        shadeLeft(ctx, dark);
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

    function oval(ctx, color, x, y, rx, ry, angle = 0) {
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
    }

    function curve(ctx, color, start, ...groups) {
        ctx.beginPath();
        ctx.moveTo(...start);
        for (const points of groups) {
            for (const point of points) {
                if (point.length === 2) ctx.lineTo(...point);
                else ctx.bezierCurveTo(...point);
            }
        }
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
    }

    function shadeLeft(ctx, color) {
        const shade = ctx.createLinearGradient(0, 0, width, 0);
        shade.addColorStop(0, color + 'ce');
        shade.addColorStop(.55, color + '00');
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, width, height);
    }

    function pine(ctx, x, y, h, color) {
        shape(ctx, color, [[x, y - h], [x + h * .16, y - h * .56], [x + h * .09, y - h * .57], [x + h * .25, y - h * .25],
            [x + h * .15, y - h * .27], [x + h * .30, y], [x - h * .29, y], [x - h * .14, y - h * .27],
            [x - h * .24, y - h * .25], [x - h * .09, y - h * .57], [x - h * .16, y - h * .56]]);
    }

    function starField(ctx, seed, count) {
        for (let i = 0; i < count; i++) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            const x = seed % width, y = (seed >>> 11) % height;
            oval(ctx, i % 7 ? '#c7d8ff8c' : '#f1e8ff', x, y, i % 7 ? 1 : 2, i % 7 ? 1 : 2);
        }
    }

    function paintRose(ctx) {
        glow(ctx, 433, 146, 182, '#c87888');
        for (let i = 0; i < 19; i++) {
            const x = (i * 109) % 640, y = 47 + (i * 47) % 306;
            oval(ctx, i % 3 ? '#52694e49' : '#b0597655', x, y, 13 + i % 24, 6 + i % 11, i);
        }
        ctx.beginPath();
        ctx.moveTo(418, 352);
        ctx.bezierCurveTo(385, 298, 438, 236, 429, 169);
        ctx.strokeStyle = '#355740'; ctx.lineWidth = 13; ctx.stroke();
        ctx.strokeStyle = '#78905b'; ctx.lineWidth = 3; ctx.stroke();
        curve(ctx, '#3a634c', [418, 298], [[398, 270, 366, 242, 298, 238], [315, 286, 359, 307, 418, 298]]);
        curve(ctx, '#5d865e', [421, 273], [[448, 222, 498, 238, 542, 218], [520, 264, 472, 285, 421, 273]]);
        stroke(ctx, '#8ca872', 2, [[322, 255], [361, 277], [418, 298]]);
        stroke(ctx, '#a4b67f', 2, [[424, 272], [473, 252], [519, 232]]);
        ctx.save();
        ctx.translate(429, 153);
        for (let i = 0; i < 6; i++) {
            ctx.rotate(Math.PI / 3);
            const petal = ctx.createLinearGradient(0, 14, -12, -96);
            petal.addColorStop(0, '#66213a');
            petal.addColorStop(.69, i % 2 ? '#c44259' : '#e15972');
            petal.addColorStop(1, i % 2 ? '#f39598' : '#ffa8a3');
            curve(ctx, petal, [0, 34], [[-45, 18, -66, -18, -47, -62], [-30, -98, 33, -93, 53, -51], [68, -19, 34, 31, 0, 34]]);
        }
        curve(ctx, '#a12d4b', [-67, 7], [[-57, -49, -7, -65, 22, -38], [53, -34, 71, -4, 53, 35], [36, 67, -38, 58, -67, 7]]);
        curve(ctx, '#f07e89', [-58, -3], [[-40, -45, -11, -53, 22, -37], [1, -43, -18, -24, -17, -9], [-20, 14, 21, 33, 54, 20], [43, 55, -33, 46, -58, -3]]);
        curve(ctx, '#c94a61', [-40, 26], [[-12, 10, 33, 31, 58, 4], [62, 37, 33, 57, -1, 59], [-22, 56, -29, 46, -40, 26]]);
        curve(ctx, '#ffaaa5', [-21, -11], [[-31, -29, -5, -44, 19, -34], [41, -27, 45, -7, 30, 5], [8, 20, -12, 8, -15, 1], [4, 8, 27, -4, 20, -18], [15, -29, -6, -25, -21, -11]]);
        oval(ctx, '#741f3e', 5, -16, 12, 6, -.32);
        ctx.restore();
    }

    function paintLilac(ctx) {
        glow(ctx, 426, 142, 168, '#b89adb');
        stroke(ctx, '#668559', 8, [[451, 355], [434, 248], [404, 136], [416, 60]]);
        curve(ctx, '#43735c', [434, 283], [[361, 277, 328, 228, 320, 214], [381, 205, 432, 239, 434, 283]]);
        curve(ctx, '#5c8c67', [438, 264], [[451, 215, 507, 230, 547, 195], [531, 249, 485, 272, 438, 264]]);
        stroke(ctx, '#9cae7d', 2, [[445, 258], [488, 241], [529, 215]]);
        for (let i = 0; i < 89; i++) {
            const row = Math.floor(i / 7), spread = 17 + row * 4;
            const x = 415 + ((i * 53) % (spread * 2)) - spread, y = 54 + row * 14 + (i * 47) % 21;
            if (y > 215 && Math.abs(x - 415) > 35) continue;
            const size = 4 + (i * 11) % 5;
            const color = ['#b99bd6', '#ede0ff', '#d5b1f0', '#9167b3'][i % 4];
            for (let petal = 0; petal < 4; petal++) {
                const angle = i + petal * Math.PI / 2;
                oval(ctx, color, x + Math.cos(angle) * size, y + Math.sin(angle) * size, size, size * .62, angle);
            }
            oval(ctx, '#eec487', x, y, 2, 2);
        }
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
            glow(ctx, 437, 151, 108, colors.light);
            const core = ctx.createLinearGradient(389, 0, 483, 0);
            core.addColorStop(0, '#263f37'); core.addColorStop(.48, '#bfff8e'); core.addColorStop(1, '#286654');
            ctx.fillStyle = core; ctx.fillRect(395, 100, 82, 106);
            oval(ctx, '#68ae70', 436, 100, 42, 11);
            oval(ctx, '#b5f6a9', 436, 108, 26, 4);
            stroke(ctx, '#dcffbf', 5, [[429, 111], [443, 139], [430, 159], [443, 184], [430, 200]]);
            stroke(ctx, '#7ae2a1', 3, [[401, 111], [401, 195], [468, 195], [468, 111]]);
            shape(ctx, '#1c3c35', [[379, 227], [389, 206], [483, 206], [493, 227]]);
        } else {
            shape(ctx, colors.sky, [[377, 213], [377, 116], [486, 116], [486, 213]]);
            stroke(ctx, colors.light + 'c0', 3, [[381, 209], [381, 120], [481, 120], [481, 209]]);
            stroke(ctx, colors.air, 6, [[430, 124], [430, 211]]);
            glow(ctx, 431, 222, 96, '#efb47d');
            tankSilhouette(ctx, 433, 231, 1.17, '#142532', '#718893');
        }
    }

    function tankSilhouette(ctx, x, y, scale, body, rim, wreck = false) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(scale, scale);
        const turret = wreck ? [[-31, -15], [-32, -40], [8, -49], [36, -23], [66, -26], [69, -19], [29, -12]]
            : [[-34, -16], [-29, -37], [10, -49], [27, -42], [30, -33], [73, -36], [74, -27], [32, -25], [23, -15]];
        shape(ctx, body, turret);
        shape(ctx, body, [[-70, -10], [-51, -21], [37, -19], [65, -10], [75, 5], [61, 18], [-61, 18], [-76, 4]]);
        stroke(ctx, rim, 3, [[-70, -10], [-51, -21], [37, -19], [65, -10], [75, 5]]);
        for (let wheel = -53; wheel < 61; wheel += 18) oval(ctx, rim, wheel, 7, 6, 5);
        ctx.restore();
    }

    function landmarks(ctx, type, colors, random) {
        if (type === 'forest') {
            curve(ctx, '#8fc783', [480, 183], [[409, 214, 448, 223, 465, 253], [478, 283, 425, 312, 356, 360]], [[295, 360]], [[395, 312, 452, 274, 435, 247], [426, 224, 417, 213, 480, 183]]);
            for (let i = 0; i < 34; i++) {
                const x = random() * width, y = 217 + random() * 105, h = 26 + random() * 77;
                if (x < 356 || x > 494) pine(ctx, x, y, h, i % 3 ? colors.sky : colors.terrain);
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
            if (type === 'desert') {
                const arch = [[294, 253], [318, 211], [340, 166], [365, 121], [397, 90], [432, 77],
                    [469, 83], [493, 106], [516, 142], [542, 201], [558, 245], [507, 247],
                    [493, 210], [479, 180], [460, 162], [438, 156], [414, 162], [392, 180], [373, 211], [356, 250]];
                shape(ctx, '#714737', arch);
                shape(ctx, '#b67a4e', [[294, 253], [318, 211], [340, 166], [365, 121], [397, 90], [432, 77],
                    [440, 88], [404, 105], [380, 139], [362, 183], [344, 226], [337, 253]]);
                shape(ctx, '#ce9662', [[397, 90], [432, 77], [469, 83], [493, 106], [512, 136],
                    [489, 125], [464, 115], [432, 111], [402, 119], [380, 139]]);
                shape(ctx, '#523c39', [[489, 125], [512, 136], [542, 201], [558, 245], [507, 247],
                    [493, 210], [479, 180], [460, 162], [438, 156], [444, 143], [468, 139]]);
                stroke(ctx, '#f2bf82', 3, [[319, 210], [341, 165], [366, 122], [398, 91], [432, 78], [470, 84]]);
                for (const seam of [
                    [[326, 215], [344, 208], [358, 211]], [[339, 186], [354, 182], [367, 184]],
                    [[354, 155], [375, 151], [386, 155]], [[375, 128], [395, 124], [413, 128]],
                    [[411, 101], [430, 97], [450, 102]], [[451, 117], [469, 120], [486, 128]],
                    [[497, 152], [506, 160], [511, 174]], [[510, 191], [523, 199], [531, 214]]
                ]) stroke(ctx, '#f2bd7b8a', 2, seam);
                curve(ctx, '#a97350', [0, 323], [[164, 302, 271, 255, 375, 264], [453, 268, 535, 303, 640, 286]], [[640, 360], [0, 360]]);
                stroke(ctx, '#e9ba7a82', 3, [[174, 306], [236, 288], [297, 277], [361, 271]]);
            } else {
                const peak = [427, 67];
                shape(ctx, '#506f8a', [[176, 236], [264, 163], [307, 178], [348, 127], [379, 152], peak,
                    [487, 146], [512, 120], [604, 214], [640, 260], [176, 260]]);
                shape(ctx, '#daeaf1', [[347, 165], [379, 152], peak, [456, 106], [445, 99], [431, 116],
                    [417, 103], [404, 132], [390, 126], [374, 155]]);
                shape(ctx, '#adcbd8', [peak, [487, 146], [467, 139], [455, 146], [436, 125], [428, 134], [417, 103]]);
                shape(ctx, '#edf7f8', [[479, 157], [512, 120], [541, 150], [523, 144], [514, 151], [504, 143], [492, 158]]);
                shape(ctx, '#e3f1f5', [[242, 185], [264, 163], [292, 172], [282, 176], [266, 174], [253, 187]]);
                stroke(ctx, '#f7ffffb0', 2, [[426, 69], [418, 101], [411, 119], [405, 130]]);
                stroke(ctx, '#d1e7f2a0', 2, [[431, 119], [442, 143], [452, 161], [462, 171]]);
                curve(ctx, '#b3d0db', [0, 290], [[106, 263, 189, 270, 278, 244], [376, 214, 433, 264, 508, 235], [565, 214, 615, 233, 640, 245]], [[640, 360], [0, 360]]);
                curve(ctx, '#e6f5f7', [0, 324], [[112, 305, 181, 288, 257, 287], [375, 284, 433, 253, 517, 262], [572, 268, 618, 291, 640, 290]], [[640, 360], [0, 360]]);
                stroke(ctx, '#f8ffffb0', 3, [[281, 285], [341, 274], [397, 262], [449, 259]]);
                for (const [x, y, h] of [[109, 300, 50], [146, 294, 62], [545, 269, 44], [574, 276, 55], [603, 285, 43]]) {
                    pine(ctx, x, y, h, '#3d6671');
                    stroke(ctx, '#d5f0eead', 2, [[x - h * .14, y - h * .29], [x, y - h * .35], [x + h * .13, y - h * .3]]);
                }
            }
        } else if (type === 'lava') {
            const river = [[507, 179], [448, 223], [488, 245], [383, 273], [420, 294], [245, 360]];
            for (const [size, shade] of [[32, '#6b252d'], [14, '#c04d32'], [4, '#ffab54']]) stroke(ctx, shade, size, river);
        } else if (type === 'canyon') {
            for (const [x, y, size] of [[445, 239, 76], [483, 247, 51], [413, 250, 47], [532, 289, 59], [125, 282, 36]]) {
                const tip = [x + size * .1, y - size];
                shape(ctx, '#ba81da', [tip, [x + size * .28, y - size * .24], [x, y + 7], [x - size * .26, y - size * .25]]);
                shape(ctx, '#624d96', [tip, [x + size * .28, y - size * .24], [x, y + 7]]);
                stroke(ctx, colors.light, 2.4, [[x - size * .26, y - size * .25], tip, [x - size * .03, y - size * .51], [x, y + 7]]);
            }
        } else if (type === 'arctic') {
            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            for (let i = 0; i < 18; i++) {
                ctx.beginPath();
                ctx.moveTo(119, 76 + i * 2.5);
                ctx.bezierCurveTo(279, 23 + i * 4, 343, 146 + i * 3, 490, 65 + i * 1.5);
                ctx.bezierCurveTo(553, 31 + i, 599, 52 + i, 640, 40 + i * 2);
                ctx.strokeStyle = i % 3 ? '#49e2ae28' : '#81a1ff29';
                ctx.lineWidth = 5;
                ctx.stroke();
            }
            ctx.restore();
            shape(ctx, '#183a47', [[0, 304], [137, 289], [267, 300], [414, 280], [640, 289], [640, 360], [0, 360]]);
            for (let i = 0; i < 24; i++) {
                const x = 201 + random() * 385, y = 300 + random() * 60;
                stroke(ctx, '#6caeac60', 2, [[x, y], [x + random() * 42 + 6, y]]);
            }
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
            const freighter = [[286, 250], [563, 250], [542, 274], [309, 274]];
            shape(ctx, '#182936', freighter);
            stroke(ctx, '#a67b62', 3, [freighter[0], freighter[1], freighter[2]]);
            shape(ctx, '#87929b', [[323, 247], [325, 220], [359, 220], [363, 246]]);
            for (let x = 380; x < 538; x += 36) shape(ctx, '#456775', [[x, 246], [x, 228], [x + 31, 228], [x + 31, 246]]);
        } else if (type === 'city') {
            glow(ctx, 454, 72, 141, '#9bbdff');
            const lightning = [[529, 0], [455, 44], [485, 48], [418, 87], [447, 93], [397, 149]];
            stroke(ctx, '#aac6f085', 12, lightning);
            stroke(ctx, '#f4f4ff', 4, lightning);
            stroke(ctx, '#d2e6ff', 2, [[418, 87], [388, 88], [354, 116]]);
        } else if (type === 'battlefield') {
            glow(ctx, 437, 230, 126, '#cf704d');
            tankSilhouette(ctx, 438, 266, 1.3, '#291f2c', '#948177', true);
            for (let i = 0; i < 42; i++) {
                const x = 350 + random() * 199, y = 158 + random() * 118;
                stroke(ctx, i % 2 ? '#ffb463cb' : '#ff805b9e', 1 + random() * 2, [[x, y], [x + 1 + random() * 7, y - 7]]);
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
            for (let i = 0; i < 84; i++) {
                const angle = i * .22, distance = 15 + i * 2;
                glow(ctx, 432 + Math.cos(angle) * distance, 161 + Math.sin(angle) * distance * .59,
                    11 + random() * 31, ['#c36192', '#7d57ad', '#6855c0', '#a578e1'][i % 4]);
            }
            starField(ctx, 76479, 240);
            glow(ctx, 430, 160, 47, '#fdd0df');
            oval(ctx, '#fff1fa', 430, 160, 5, 5);
        }
        if (type === 'desert') oval(ctx, '#ffe4a9', 461, 73, 35, 35);
        if (type === 'lava') {
            shape(ctx, '#382735', [[198, 226], [343, 106], [389, 75], [428, 81], [473, 135], [622, 239]]);
            stroke(ctx, '#f67f4d', 5, [[390, 77], [407, 88], [406, 124], [435, 142], [450, 178]]);
            glow(ctx, 410, 86, 75, '#f29258');
        }
        if (type === 'hangar' || type === 'laboratory') facility(ctx, type, colors);
        else if (type !== 'space') {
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
