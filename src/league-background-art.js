(() => {
    const art = new Map();
    const palettes = [
        ['#101a24', '#344958', '#a8c3d1'], // Unranked
        ['#1f161c', '#81482f', '#f0b575'], // Bronze
        ['#101c2a', '#4d647c', '#d7ecf1'], // Silver
        ['#291a1a', '#955123', '#ffe6a3'], // Gold
        ['#10192f', '#254baa', '#9bdbff'], // Sapphire
        ['#0e2436', '#316e89', '#d1faff'], // Diamond
        ['#172328', '#576a63', '#d9e6c3'], // Platinum
        ['#1d1d2e', '#655b82', '#d1c8ec'], // Titanium
        ['#251923', '#983a2c', '#ffb46b'], // Legends
        ['#19152b', '#633c85', '#dbc4fa'], // Myth
        ['#25151d', '#9b3925', '#ffcd72'], // MEGARE
        ['#211629', '#754567', '#e8b3cc'], // Secret
        ['#192622', '#47583a', '#b9c88d'], // Novice
        ['#10282c', '#2c665e', '#91c9b5'], // Amateur
        ['#132136', '#385782', '#add1f9'], // Student
        ['#201d2e', '#ae6460', '#ffdc9a']  // Inhuman
    ];

    window.leagueBackgroundImage = id => {
        if (art.has(id)) return art.get(id);
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 300;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.scale(2, 2);
        const [shadow, ground, light] = palettes[id];
        let seed = id + 1;
        const random = () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        const fill = (path, color) => {
            ctx.fillStyle = color;
            ctx.fill(new Path2D(path));
        };
        const stroke = (path, color, width = 1) => {
            ctx.strokeStyle = color;
            ctx.lineWidth = width;
            ctx.stroke(new Path2D(path));
        };
        const glow = ctx.createRadialGradient(235, 70, 0, 235, 70, 235);
        glow.addColorStop(0, ground);
        glow.addColorStop(.52, ground);
        glow.addColorStop(1, shadow);
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 320, 150);

        if (id === 15) {
            const sky = ctx.createLinearGradient(0, 5, 0, 113);
            sky.addColorStop(0, shadow);
            sky.addColorStop(.58, '#845363');
            sky.addColorStop(1, '#f7ab7c');
            ctx.fillStyle = sky;
            ctx.fillRect(0, 0, 320, 150);
            fill('M203 93a33 33 0 0 1 66 0Z', '#ffdc9a');
            for (let i = 0; i < 12; i++) {
                const y = 25 + 5 * i;
                const x = 140 + random() * 120;
                stroke(`M${x - 70} ${y}h${30 + random() * 65}`, '#ffbe9b36', .5 + random());
            }
            fill('M0 93q48-15 97-8t89 9q27 1 50-3 34-5 84 2v57H0Z', '#50404b');
            fill('M0 105q61-16 136-7t100-4q48-1 84 8v48H0Z', '#6e564e');
            for (let x = -180; x <= 440; x += 33) {
                stroke(`M236 96Q${(x + 236) / 2} 109 ${x} 156`, '#e9ac7666', 1.5);
            }
        } else if (id === 4 || id === 5) {
            // Crystals overlap in two layers around a clear centre.
            for (let i = 0; i < 20; i++) {
                ctx.save();
                ctx.translate(83 + random() * 235, i % 2 ? 142 : 12);
                ctx.rotate((random() - .5) * 1.6 + (i % 2 ? 0 : Math.PI));
                const height = 10 + random() * 51;
                const width = 4 + random() * (id === 4 ? 15 : 9);
                const facet = id === 4 ? '#626bde' : '#8acbdb';
                ctx.globalAlpha = i < 7 ? .34 : .7;
                fill(`M${-width} 0v${-.74 * height}L0 ${-height} ${width} ${-.72 * height}V0Z`, ground);
                fill(`M${-width} 0v${-.74 * height}L0 ${-height}V0Z`, facet);
                stroke(`M${-width} 0v${-.74 * height}L0 ${-height}l${width} ${.28 * height}V0M0 ${-height}V0`, light + '99', .65);
                ctx.restore();
            }
            stroke('M4 113 82 82l46 21 70-51 64 25 62-49M94 0l39 37 74 8 34 59 79 21', light + '48', .7);
        } else if (id === 10 || id === 8 || id === 11 || id === 9) {
            const veiled = id === 11 || id === 9;
            for (let i = 0; i < 14; i++) {
                const x = 75 + random() * 250;
                const y = 24 + random() * 110;
                const plume = ctx.createRadialGradient(x, y, 0, x, y, 21 + random() * 48);
                plume.addColorStop(0, light + (veiled ? '29' : '41'));
                plume.addColorStop(1, light + '00');
                ctx.fillStyle = plume;
                ctx.fillRect(0, 0, 320, 150);
            }
            for (let i = 0; i < 9; i++) {
                const x = 68 + i * 32;
                const y = 85 + random() * 43;
                if (veiled) {
                    stroke(`M${x - 77} ${y + 14}q40-38 76-12t75-17`, light + '57', .75);
                } else {
                    fill(`M${x - 20} 151q-15-39 6-53-3 20 9 25 9-18 5-31 29 29 20 59Z`, i % 2 ? ground : light + '64');
                }
            }
            if (id === 11) {
                stroke('M157 72q78-62 156 0-78 62-156 0Z', light + '82', 1.1);
            } else if (id === 9) {
                stroke('M182 72h106m-53-44v88m-43-74 86 60m0-60-86 60', light + '62', .7);
            }
        } else {
            const plate = ctx.createLinearGradient(65, 5, 268, 140);
            plate.addColorStop(0, shadow);
            plate.addColorStop(.45, ground);
            plate.addColorStop(.57, light + '88');
            plate.addColorStop(.81, ground);
            plate.addColorStop(1, shadow);
            const cut = id >= 12 ? 22 + (id - 12) * 18 : 37;
            fill(`M0 15 90 15l${cut} 20H278l30 27v42l-32 30H42L0 101Z`, plate);
            stroke(`M0 15H90l${cut} 20H278l30 27v42l-32 30H42L0 101`, light + '79');
            for (let i = 0; i < 58; i++) {
                const x = random() * 312;
                const y = 25 + random() * 106;
                stroke(`M${x} ${y}h${2 + random() * 22}`, light + '19', .55);
            }
            if (id >= 12) {
                const insigniaLines = [
                    'M3 90h71l29-31h56m-93 41h14l35-36',
                    'M5 112h76l48-53h42m-150-25h37l45 46M20 45h32l33 32',
                    'M3 112h87l45-48h43m-172 38h62l41-44M35 25l35 0 32 29h55'
                ];
                stroke(insigniaLines[id - 12], light + '4d', 1.05);
                for (let i = 0; i < id - 11; i++) {
                    const x = i * 18;
                    stroke(`M${138 + x} 106l26-25-26-25`, light + '54', 3);
                }
            } else if (id === 1) {
                for (const radius of [38, 51, 64, 71]) {
                    stroke(`M235 ${70 - radius}a${radius} ${radius} 0 1 1 0 ${radius * 2} ${radius} ${radius} 0 1 1 0 ${-radius * 2}`, light + '65');
                }
            } else if (id === 3 || id === 6) {
                for (const side of [-1, 1]) {
                    ctx.save();
                    ctx.translate(235, 70);
                    ctx.scale(side, 1);
                    stroke('M0-58Q52-48 65-7T0 58M0-51Q44-43 56-8T0 51', light + '91');
                    stroke('M41-35q35 0 23 22-14 9-18-7m4 43q19 12 26-1', light + '65');
                    ctx.restore();
                }
                if (id === 6) {
                    stroke('M117 39q41 7 61 34-23 20-65 28M128 43l15 22 13-9 12 15-15 20-16-9-19 15', '#e6ecc181', 1);
                    stroke('M275 74h45m-37-11h37m-37 22h37', '#e7a79770', 1);
                } else {
                    for (const [x, y] of [[132, 71], [156, 46], [168, 96], [117, 43]]) {
                        stroke(`M${x - 4} ${y}h8m-4-4v8`, light + '8e', 1);
                    }
                }
            } else {
                stroke('M18 110h94l27-22h38m-98-63 37 24h58m100 61 17-17V65l-25-16h-50', light + '83', 1.25);
            }
            for (const [x, y] of [[38, 48], [62, 112], [281, 56], [281, 107]]) {
                fill(`M${x - 3} ${y}a3 3 0 1 0 6 0 3 3 0 1 0-6 0Z`, shadow);
                stroke(`M${x - 1.5} ${y + .5}l3-1`, light, .65);
            }
        }
        for (let i = 0; i < 180; i++) {
            ctx.fillStyle = i % 3 ? light + '35' : shadow + '68';
            const dot = i % 13 ? .6 : 1.25;
            ctx.fillRect(random() * 320, random() * 150, dot, dot);
        }
        stroke('M6 16V6h20m268 0h20v10M6 134v10h20m268 0h20v-10', light + 'a0', 1);
        const image = canvas.toDataURL('image/webp', .9);
        art.set(id, image);
        return image;
    };
})();
