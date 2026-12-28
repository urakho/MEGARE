(() => {
    const cache = new Map();
    const bronze = ['#ffe2ab', '#c9814c', '#844432'];
    const silver = ['#f3fbff', '#9cb8c8', '#516581'];
    const gold = ['#fff2a1', '#efb741', '#a05827'];
    const blue = ['#c6eeff', '#58a7ef', '#2d4f9d'];
    const violet = ['#efe1ff', '#bd8ae7', '#704893'];
    const red = ['#ffd4a0', '#f18454', '#a63e40'];

    function metal(ctx, path, colors, width = 1.8) {
        const shape = new Path2D(path);
        const light = ctx.createLinearGradient(14, 6, 49, 56);
        colors.forEach((color, i) => light.addColorStop(i / (colors.length - 1), color));
        ctx.lineWidth = width;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#1f2633';
        ctx.fillStyle = light;
        ctx.fill(shape, 'evenodd');
        if (width) ctx.stroke(shape);
    }
    function ink(ctx, path, color, width = 1.6) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = ctx.lineJoin = 'round';
        ctx.stroke(new Path2D(path));
    }
    function casting(ctx, path, colors, depth = 3) {
        // The offset side wall and inset bevel share the outline of the face.
        const shape = new Path2D(path);
        ctx.save();
        ctx.translate(depth * .45, depth);
        metal(ctx, path, [colors[2], '#171b25'], 1.7);
        ctx.restore();
        metal(ctx, path, colors, 1.2);
        ctx.save();
        ctx.clip(shape, 'evenodd');
        ctx.lineJoin = 'round';
        ctx.lineWidth = 3.1;
        ctx.translate(.9, 1.15);
        ctx.strokeStyle = '#fff1d884';
        ctx.stroke(shape);
        ctx.translate(-1.8, -2.3);
        ctx.strokeStyle = '#12142184';
        ctx.stroke(shape);
        ctx.restore();
    }
    function engraving(ctx, path, color) {
        ctx.save();
        ctx.translate(0, .85);
        ink(ctx, path, color, 1.15);
        ctx.restore();
        ink(ctx, path, '#161926ad', 1.1);
    }
    function rivet(ctx, x, y, radius, color) {
        const light = ctx.createLinearGradient(x, y - radius, x, y + radius);
        light.addColorStop(0, color);
        light.addColorStop(1, '#454757');
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fillStyle = light;
        ctx.fill();
        ctx.lineWidth = .75;
        ctx.strokeStyle = '#171a27';
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - radius * .46, y + radius * .27);
        ctx.lineTo(x + radius * .46, y - radius * .27);
        ctx.stroke();
    }
    function crystal(ctx, colors) {
        metal(ctx, 'M7 26 19 10h25l13 16-25 28Z', colors, 0);
        metal(ctx, 'M19 10h25l-5 16H24Z', [colors[0], colors[1]], 0);
        metal(ctx, 'M7 26h17l8 28Z', [colors[1], colors[2]], 0);
        metal(ctx, 'M39 26h18L32 54Z', [colors[2], '#153d52'], 0);
        ink(ctx, 'M7 26 19 10h25l13 16-25 28Z', '#253943', 1.9);
        ink(ctx, 'M9 26h46M19 11l5 15 8 25 7-25 5-15', colors[0] + '99', 1.1);
        metal(ctx, 'M20 14h17l-7 10h-6Z', [colors[0], colors[1] + '22'], 0);
        metal(ctx, 'M26 28h11l-5 20Z', [colors[0] + '8a', colors[2]], 0);
        ink(ctx, 'M20 13h9m-16 9 4-5m25 9 7-1M32 46l3-10', '#effff3b0', 1.2);
    }
    function cog(ctx, colors, inner = 9) {
        const teeth = Array.from({ length: 40 }, (_, i) => {
            const angle = (i + .5) * Math.PI / 20;
            const r = i % 4 === 1 || i % 4 === 2 ? 25 : 19.7;
            return (i ? 'L' : 'M') + (32 + Math.cos(angle) * r) + ' ' + (30 + Math.sin(angle) * r);
        }).join(' ') + 'Z';
        const hole = ' M32 ' + (30 - inner) + 'a' + inner + ' ' + inner + ' 0 1 1 0 ' + (inner * 2) +
            'a' + inner + ' ' + inner + ' 0 1 1 0 -' + (inner * 2) + 'Z';
        casting(ctx, teeth + hole, colors, 3.7);
        ctx.beginPath(); ctx.arc(32, 30, inner + 3.2, 0, Math.PI * 2);
        ctx.strokeStyle = colors[2] + 'aa'; ctx.lineWidth = 1.4; ctx.stroke();
        for (let i = 0; i < 10; i++) {
            ctx.save();
            ctx.translate(32, 30);
            ctx.rotate(i * Math.PI / 5);
            engraving(ctx, 'M-2.4-21h4.8m-4 2 1 2h2.8l1-2', colors[0] + 'aa');
            ctx.restore();
        }
        ink(ctx, 'M17 26a16 16 0 0 1 10-11m16 27 4-6', colors[0], .95);
    }
    function currency(ctx, key) {
        switch (key) {
            case 'coin':
                for (const [x, y] of [[9, 38], [5, 29], [10, 19]]) {
                    ctx.save();
                    ctx.translate(x, y);
                    casting(ctx, 'M0 3Q0-8 23-8T46 3v6q0 11-23 11T0 9Z', ['#eab55d', '#976030', '#663a29'], 1.5);
                    metal(ctx, 'M0 3Q0-8 23-8T46 3 23 14 0 3Z', ['#ffe5a5', '#c68c42', '#f8c574'], 1);
                    for (let i = 0; i < 11; i++) {
                        const angle = (i + 1) * Math.PI / 12;
                        const edgeX = 23 - 22.6 * Math.cos(angle);
                        const edgeY = 3 + 10.5 * Math.sin(angle);
                        engraving(ctx, `M${edgeX} ${edgeY + .8}v3.2`, '#f8d58c');
                    }
                    ctx.restore();
                }
                engraving(ctx, 'M14 22c0-4 9-8 19-8s19 4 19 8-9 8-19 8-19-4-19-8Z', '#fff2b8');
                metal(ctx, 'M33 15l3 4 8 1-6 3 2 4-7-2-7 2 2-4-6-3 8-1Z', ['#fff3b8', '#be7637'], .8);
                break;
            case 'coinDisk':
                metal(ctx, 'M5 28v7c0 8 12 15 27 15s27-7 27-15v-7Z', ['#f9cf6d', '#bc762e', '#794527'], 1.5);
                for (let i = 1; i < 12; i++) {
                    const angle = i * Math.PI / 12;
                    const x = 32 - 25.5 * Math.cos(angle);
                    const y = 28 + 14.5 * Math.sin(angle);
                    ink(ctx, `M${x} ${y}v5.5`, '#ffdd7da3', .9);
                }
                metal(ctx, 'M5 28a27 15 0 1 1 54 0a27 15 0 1 1-54 0Z', ['#fff4b0', '#ffcd5b', '#d48d38'], 1.4);
                engraving(ctx, 'M10.5 28a21.5 11 0 1 1 43 0a21.5 11 0 1 1-43 0Z', '#fff4bb');
                metal(ctx, 'M32 19l4 5 10 1-7 4 2 5-9-3-9 3 2-5-7-4 10-1Z', ['#fff8cb', '#e6a44e'], .9);
                break;
            case 'token':
                metal(ctx, 'M32 12a24 23 0 1 1 0 46 24 23 0 1 1 0-46Z', ['#698bd1', '#30548c', '#243653'], 2.5);
                casting(ctx, 'M32 6a25 23 0 1 1 0 46 25 23 0 1 1 0-46Z', blue, 1.7);
                metal(ctx, 'M32 13a18 16 0 1 1 0 32 18 16 0 1 1 0-32Z', ['#315682', '#213750'], 1.25);
                engraving(ctx, 'M19 20l5-4h15l6 4m-27 15 6 6h16l5-6M16 28v3m32-3v3', '#76a8c9');
                metal(ctx, 'M15 22l22-8 8 4-29 17Z', ['#8ad9ff38', '#5585a400'], 0);
                metal(ctx, 'M21 21h22v6h-8v12h-6V27h-8Z', ['#e8faff', '#8edbff'], 1.1);
                ink(ctx, 'M11 25q3-11 15-14m13 37q10-3 14-11', '#98ccf5', 1.45);
                rivet(ctx, 50, 22, 1.9, '#d4f9ff');
                rivet(ctx, 14, 36, 1.9, '#d4f9ff');
                break;
            case 'gem':
                // A sapphire, an emerald, a ruby, a citrine and a two-tone alexandrite.
                metal(ctx, 'M18 17l8-9 12 1 8 9-6 14-15 3-8-8Z', blue, 1.4);
                metal(ctx, 'M26 9l4 6 14 3-7-8Zm-7 9 11-3-4 13-7-2Z', ['#b3e4ff', '#66a4ed'], .65);
                metal(ctx, 'M30 15l14 3-5 13-13-3Z', ['#527bcb', '#283d84'], .7);

                metal(ctx, 'M5 30l3-8 14-3 8 5 4 15-6 8-16 3-7-6Z', ['#b4f0aa', '#42ac74', '#236052'], 1.45);
                metal(ctx, 'M10 27l12-4 5 4 3 11-4 5-12 3-5-5Z', ['#a9edaf', '#43aa79', '#2b7862'], .75);
                ink(ctx, 'M8 23l2 4m12-8v4M5 44l4-3m17 2 2 4', '#cdf8b899', .85);

                metal(ctx, 'M40 22q9-4 15 1l6 7q2 8-5 15l-10 2-12-7-1-10Z', ['#ffc0c4', '#d95173', '#7c3149'], 1.5);
                metal(ctx, 'M40 25l9-1 6 5-2 9-8 4-8-5v-7Z', ['#ffa1af', '#d84e6f', '#9f335c'], .85);
                metal(ctx, 'M49 24l6-1 6 7-6-1Zm4 14 6 2-4 5-10 1 0-4Z', ['#e9708e', '#782841'], .7);

                metal(ctx, 'M48 40l9 3 3 8-5 7-11-1-5-6 4-8Z', ['#fff0a3', '#eeb248', '#986222'], 1.35);
                metal(ctx, 'M48 41l3 6 7 4-6 3-5-3-4-7Z', ['#fff1ae', '#d6842c'], .7);

                metal(ctx, 'M13 40l8-8 11-2 11 5 5 10-5 10-12 6-13-5-6-7Z', ['#beffeb', '#52ae9e', '#76466c'], 1.55);
                metal(ctx, 'M21 33l10 5-8 7-9-5Zm11-3 11 5-5 5-7-2Z', ['#c6ffd4', '#6bbcae'], .75);
                metal(ctx, 'M43 35l5 10-5 10-6-7 1-8Zm-6 13 6 7-12 6-3-8Z', ['#ef98b9', '#89538f', '#523e70'], .75);
                metal(ctx, 'M31 38l7 2-1 8-9 5-5-8Z', ['#a7edd1', '#78aeac', '#984c83'], .8);
                metal(ctx, 'M23 45l5 8 3 8-13-5-6-7Z', ['#62baae', '#4e5690', '#383455'], .75);
                ink(ctx, 'M16 40l6-6m5 8 4-3 4 1m3 13 4 2M44 25l4-1m-21-13 6 0m-21 16 5-2', '#fff9d4bb', .95);
                break;
            case 'part':
                cog(ctx, silver, 12);
                rivet(ctx, 17, 30, 2, '#deeff3'); rivet(ctx, 46, 29, 2, '#deeff3');
                break;
            case 'trophy':
                metal(ctx, 'M17 14H5v9q1 13 16 15h22q15-2 16-15v-9H46v6h7q-1 9-11 12H22Q12 29 11 20h6Z', gold);
                metal(ctx, 'M26 33h12l-2 14 6 5H22l6-5Z', gold);
                casting(ctx, 'M17 49h30l3 9H14Z', ['#b47b53','#795242','#412e30'], 2);
                casting(ctx, 'M15 10q17 4 34 0l-1 12q-2 17-16 17T16 22Z', ['#ffe9a2', '#dc9835', '#84502c'], 2);
                metal(ctx, 'M15 10q17-7 34 0-17 7-34 0Z', ['#9a551e', '#402721'], 1.25);
                ink(ctx, 'M15 10q17-7 34 0m-41 7v7q1 7 8 10m40-17v7q-1 7-8 10', '#ffebac', 1.05);
                metal(ctx, 'M20 14l6 1q-1 11 5 20-9-3-11-21Z', ['#fff1a8', '#ffd06430'], 0);
                metal(ctx, 'M20 51h24v5H20Z', gold, .8);
                engraving(ctx, 'M25 53h14M31 32q10-2 12-15', '#ffe7a1');
                break;
        }
    }

    function wings(ctx, colors) {
        for (const direction of [-1, 1]) {
            ctx.save(); ctx.translate(32, 0); ctx.scale(direction, 1);
            casting(ctx, 'M3 30l8-9 10-6 7 1-3 9-7 5 7-1-7 10-8 4Z', colors);
            metal(ctx, 'M4 30l8-9 10-5-7 9-10 8Z', [colors[0], colors[1]], .75);
            metal(ctx, 'M8 34l10-9 8-4-4 6-13 10Z', [colors[1], colors[2]], .8);
            engraving(ctx, 'M12 38l10-7M12 24l5-4', colors[0]);
            ctx.restore();
        }
    }
    function rankShield(ctx, count) {
        const colors = [
            silver,
            ['#e4e4b9', '#9aaa81', '#475041'],
            ['#cdf0e3', '#6eaca6', '#2c535a'],
            ['#e3ecff', '#809bcc', '#36496e']
        ][count];
        const outline = [
            'M10 21 22 9h20l12 12-5 25-17 13-17-13Z',
            'M11 17 32 7l21 10-3 27-18 15-18-15Z',
            'M11 18 32 7l21 11-3 25-18 15-18-15Z',
            'M9 17q13-1 23-10 10 9 23 10l-2 24q-7 11-21 18-15-7-21-18Z'
        ][count];
        casting(ctx, outline, colors, 1.9);
        const shape = new Path2D(outline);
        ctx.save();
        ctx.clip(shape);
        ink(ctx, 'M14 22 24 13m25 9-9-9M16 44l16 12 16-12', colors[0] + 'aa', 1.05);
        ctx.restore();
        if (!count) {
            metal(ctx, 'M22 29h20v6H22Z', ['#525d64', '#242b36', '#82919b'], 1.15);
            for (const [x, y] of [[17, 20], [47, 20], [18, 45], [46, 45]]) rivet(ctx, x, y, 1.8, colors[0]);
        }
        for (let i = 0; i < count; i++) {
            ctx.save();
            ctx.translate(0, 8 * (i - (count - 1) / 2));
            metal(ctx, 'M18 34l14-12 14 12-4 4-10-9-10 9Z', [colors[2], '#282a35', colors[1]], 1.25);
            ink(ctx, 'M19.5 34l12.5-10.5 12.5 10.5', colors[0], .85);
            ctx.restore();
        }
    }
    function legend(ctx, label, y, size, color) {
        ctx.save();
        ctx.font = `bold ${size}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = .85;
        ctx.strokeStyle = '#211b29';
        ctx.fillStyle = color;
        ctx.strokeText(label, 32, y);
        ctx.fillText(label, 32, y);
        ctx.restore();
    }
    function wingedEye(ctx) {
        const wingColors = ['#ebc3ae', '#b9828d', '#72566f'];
        for (const side of [-1, 1]) {
            ctx.save();
            ctx.translate(32, 31);
            ctx.scale(side, 1);
            casting(ctx, 'M0 0q1-10 7-16-1-4 3-5 2-3 4 0 3-3 5 0 4-2 4 3 5-1 3 4 3 1 0 5Q19-2 0 0Z', wingColors, 1.15);
            casting(ctx, 'M1 2q10-1 18 2 10 4 9 10-1 4-6 4-3-1-4-4-4 2-8 0Q4 12 1 2Z', wingColors, 1.1);
            engraving(ctx, 'M16-16q-2 11-14 15M21 11q-5-4-15-5', '#f9d7bc');
            ctx.restore();
        }
        casting(ctx, 'M7 31q25-12 50 0-25 12-50 0Z', ['#f0cebd', '#ad788c', '#5b4269'], 1.1);
        metal(ctx, 'M12 31q20-8 40 0-20 8-40 0Z', ['#62465e', '#a97b91', '#50384d'], .75);
        metal(ctx, 'M25 27q7-2 14 0v8q-7 2-14 0Z', ['#b48e9a', '#754963', '#4c374e'], .8);
        metal(ctx, 'M32 28a3 3 0 1 1 0 6 3 3 0 1 1 0-6Z', ['#241f2f', '#473044'], .6);
        ink(ctx, 'M31 29.7l.8-.5', '#fff1d5', .9);
        ink(ctx, 'M14 29q6-1 10-1m15 5 10-1', '#ffddc9', .8);
    }
    function roundPath(x, y, r) {
        return `M${x} ${y - r}a${r} ${r} 0 1 1 0 ${2 * r} ${r} ${r} 0 1 1 0 ${-2 * r}Z`;
    }
    function medal(ctx, id) {
        switch (id) {
            case 12: rankShield(ctx, 1); break;
            case 13: rankShield(ctx, 2); break;
            case 14: rankShield(ctx, 3); break;
            case 1:
                casting(ctx, roundPath(32, 31, 26), bronze);
                metal(ctx, roundPath(32, 31, 22.5), ['#dcab75', '#8b563d', '#c68a55'], .85);
                casting(ctx, roundPath(32, 31, 16), bronze, 1.4);
                metal(ctx, roundPath(32, 31, 12), ['#6c4435', '#b38457', '#513239'], .95);
                casting(ctx, roundPath(32, 31, 8.5), bronze, 1.4);
                metal(ctx, roundPath(32, 31, 5.6), ['#4d413f', '#25212a', '#6b5041'], .85);
                for (const [x, y] of [[17, 16], [10.5, 27], [46, 48]]) {
                    ctx.save();
                    ctx.translate(x, y);
                    metal(ctx, 'M-3 0q0-2 3-2t3 2-3 2-3-2Z', ['#6f4836', '#33232d'], .65);
                    ink(ctx, 'M-2 .8q2 1.6 4 0', '#f2b784', .7);
                    ctx.restore();
                }
                ink(ctx, 'M21 12q11-5 23 0m-5 38q-9 3-15 2m1-31q6-3 11-2', '#ffcf94', .9);
                break;
            case 2:
                casting(ctx, 'M8 17q13-2 24-11 11 9 24 11C55 35 48 51 32 59 16 51 9 35 8 17Z', silver, 2.3);
                metal(ctx, 'M13 20q10-2 19-8 9 6 19 8C49 34 43 47 32 53 21 47 15 34 13 20Z', ['#a1b1ba', '#647788', '#364b58'], 1);
                ctx.save();
                ctx.setLineDash([.7, 2.55]);
                ink(ctx, 'M11 19q12-2 21-9 9 7 21 9C52 33 46 48 32 55 18 48 12 33 11 19Z', '#e2edf0', 1.2);
                ctx.restore();
                casting(ctx, 'M32 19l4 10 11 3-11 3-4 11-4-11-11-3 11-3Z', silver, 1.35);
                engraving(ctx, 'M27 26q-7-2-7-7 2-2 3 1m14 6q7-3 7-6-2-2-3 0M27 37q-7 3-5 7 2 1 3-2m12-5q7 3 5 7-2 1-3-2', '#e2e8e6');
                metal(ctx, roundPath(32, 32, 3.9), ['#dce9e5', '#9eabb0', '#546875'], .85);
                for (const [x, y] of [[16, 25], [47, 24]]) metal(ctx, roundPath(x, y, 1.1), silver, .6);
                break;
            case 3:
                casting(ctx, 'M5 12q13 3 27-4 14 7 27 4C55 34 44 55 32 59 20 55 9 34 5 12Z', gold);
                metal(ctx, 'M10 16q11 1 22-4 11 5 22 4C50 35 40 51 32 54 24 51 14 35 10 16Z', ['#bc8853', '#795135', '#a36534'], 1.1);
                metal(ctx, 'M10 17h44l-5 12H15Z', ['#e8c489', '#a97d45', '#8e5c36'], .85);
                casting(ctx, roundPath(32, 20.5, 10.5), gold, 1.15);
                metal(ctx, roundPath(32, 20.5, 8), ['#a87143', '#6e482e', '#cea05b'], .85);
                metal(ctx, 'M32 13.7l2 4.4 5 .6-3.8 3.2 1 5-4.2-2.7-4.2 2.7 1-5-3.8-3.2 5-.6Z', gold, .65);
                ink(ctx, 'M32 14v6.5l5.5-1.3m-5.5 1.3 3.5 5.2m-3.5-5.2-5-1', '#6b452c', .65);
                for (const x of [16.5, 47.5]) {
                    ctx.save();
                    ctx.translate(x, 22);
                    metal(ctx, 'M0-3l1 2h2.4l-1.8 1.6.6 2.6L0 2l-2.3 1.2.6-2.6L-3.4-1H-1Z', gold, .8);
                    ctx.restore();
                }
                engraving(ctx, 'M17 34q6 12 15 16 9-4 15-16', '#efc47d');
                legend(ctx, 'GOLD', 43, 9.5, '#ffe5aa');
                break;
            case 4:
                for (const direction of [-1, 1]) {
                    ctx.save();
                    ctx.translate(32, 0);
                    ctx.scale(direction, 1);
                    for (const [x, y] of [[18, 14], [22, 21], [25, 29]]) {
                        metal(ctx, `M${x - 4} ${y + 2}l4-6 7-1-2 5-5 3Z`, ['#dbf1ff','#649bcc','#334f78'], .75);
                        ink(ctx, `M${x - 2} ${y + 1}l4-4 4-1`, '#d6eeff', .65);
                    }
                    casting(ctx, 'M2 49C17 45 25 30 21 18c8 7 9 18 5 26l-4 5-8 2-5 6-7-2Z', silver, 1.25);
                    metal(ctx, 'M6 50q19-12 18-23 4 11-5 19l-7 3-4 5Z', ['#9bcced','#3c6da0','#25334a'], .75);
                    ink(ctx, 'M5 51q15-8 20-19m-14 20 4-3', '#81c6ec', .75);
                    rivet(ctx, 18.5, 46, 1.2, '#d9f2ff');
                    ctx.restore();
                }
                casting(ctx, 'M25 55l7-5 7 5-7 7Z', silver, .85);
                metal(ctx, 'M28 55l4-3 4 3-4 4Z', blue, .6);
                casting(ctx, 'M32 3l10 9-10 11-10-11Z', silver, 1.15);
                metal(ctx, 'M32 7l6 5-6 7-6-7Z', ['#91ccf5', '#3b6bba', '#263f6b'], .85);
                ink(ctx, 'M32 9c-4 4-3 6 0 7 3-1 4-3 0-7Z', '#d0eeff', .75);
                casting(ctx, 'M24 24q8-4 16 0l6 9-2 13-6 8H26l-6-8-2-13Z', ['#dbeeff','#627d9d','#28364d'], 1.25);
                metal(ctx, 'M25 26h14l5 8-2 11-6 6h-8l-6-6-2-11Z', ['#659fee','#3267bc','#172b62'], .9);
                metal(ctx, 'M25 26h14l-4 6h-6Z', ['#ceeeff','#5ea6ed'], .6);
                metal(ctx, 'M20 34l5-8 4 6-3 6Zm16 10 6 1-6 6h-8l2-6Z', ['#82c7ff','#3966b3'], .6);
                metal(ctx, 'M39 26l5 8-2 11-6-1 2-8Z', ['#568fe1','#203672'], .6);
                metal(ctx, 'M29 32h6l3 4-2 8-6 1-4-7Z', ['#a5dcff','#528fe4','#33579d'], .6);
                ink(ctx, 'M21 34l4-6 4 4h6m-11 13 4 4', '#c8ebff', .75);
                metal(ctx, 'M22 26l4-2 1 2-5 4Zm20 0-4-2-1 2 5 4Zm-4 24h-3l-3 2-3-2h-3l2 3h8Z', silver, .65);
                break;
            case 5:
                casting(ctx, 'M32 4C51 4 55 13 55 32s-4 27-23 28C12 60 8 51 8 33 8 15 14 5 32 4Z', ['#d3f3ed', '#9db3bc', '#465671'], 1.8);
                metal(ctx, 'M32 10C47 10 50 17 50 32S47 54 32 54 13 47 13 33 16 10 32 10Z', ['#a2c4c9', '#5b8297', '#435568'], 1);
                ctx.save();
                ctx.setLineDash([.5, 2.25]);
                ink(ctx, 'M32 7C49 7 52.5 16 52.5 32S49 57 32 57 10.5 49 10.5 33 15 7 32 7Z', '#303d50', 2.25);
                ctx.restore();
                ctx.save();
                ctx.translate(18, 19);
                ctx.scale(.44, .44);
                crystal(ctx, ['#d9ffff','#70ddec','#337ca5']);
                ctx.restore();
                for (const [x, y] of [[20, 22], [44, 22], [20, 44], [44, 44]]) {
                    casting(ctx, roundPath(x, y, 4.5), silver, .85);
                    metal(ctx, roundPath(x, y, 3.2), ['#447090', '#355576', '#28445f'], .65);
                    ctx.save();
                    ctx.translate(x - 3.84, y - 3.84);
                    ctx.scale(.12, .12);
                    crystal(ctx, ['#ecffff', '#92e6fa', '#468fc0']);
                    ctx.restore();
                }
                for (const [x, y] of [[19, 15], [47, 15], [16, 32], [16, 48], [46, 50], [31, 52]]) {
                    metal(ctx, roundPath(x, y, 1.45), silver, .65);
                }
                metal(ctx, 'M32 11l1.1 2.2 2.4.3-1.8 1.7.4 2.4-2.1-1.1-2.1 1.1.4-2.4-1.8-1.7 2.4-.3Z', silver, .8);
                break;
            case 6:
                casting(ctx, 'M21 15q11 2 22 0l9 4 3 11-3 14q-8 10-20 16-12-6-20-16L9 30l3-11Z', ['#edeee6','#a2b7b0','#536b71'], 1.75);
                metal(ctx, 'M22 19q10 1 20 0l7 3 2 9-3 11q-8 9-16 13-8-4-16-13l-3-11 2-9Z', ['#859c97','#3e5157','#789d91'], 1);
                for (const [x, y] of [[14, 21], [11, 29], [12, 37], [16, 45], [24, 52], [32, 57], [40, 52], [48, 45], [52, 37], [52, 29], [49, 21]]) {
                    metal(ctx, roundPath(x, y, 1.4), ['#d5e4dc', '#87a2a4', '#4c6367'], .65);
                }
                metal(ctx, 'M18 44q14-6 28 0l-14 11Z', silver, .85);
                engraving(ctx, 'M20 44q12-4 24 0M23 46q9-5 18 0m-15 2q6-4 12 0m-9 2 3-3 3 3', '#e6f4e8');
                const angel = ['#fff1d8', '#c0d6ca', '#638a8c'];
                metal(ctx, 'M22 38q-8-3-7-13 4 0 6 6 3-2 5-5 2 7-3 12Z', angel, .8);
                ink(ctx, 'M16 28q1 5 5 7m-1-4 2 2', '#eef9e6', .65);
                metal(ctx, 'M21 32h3l2 5-1 2-1-3 2 7h-8l2-7-2 3-1-2Z', angel, .7);
                metal(ctx, roundPath(22.5, 29.7, 2.15), angel, .6);
                ink(ctx, 'M19.5 26q3-2 6 0-3 1.8-6 0Z', '#fff5ce', .8);
                const demon = ['#f4b59e', '#ad625c', '#613e51'];
                metal(ctx, 'M41 38q8-3 8-13l-4 2-2 4-4-4-2 5 3 1-1 3Z', demon, .8);
                ink(ctx, 'M47 28l-3 5-3 2m5 7q3 0 3-3l-1-1', '#d7958a', .7);
                metal(ctx, 'M40 32h3l3 5-1 2-2-3 2 7h-8l2-7-1 3-2-2Z', demon, .7);
                metal(ctx, 'M39 28l.5-3 1.5 2h1l1.5-2 .5 3q0 4-2.5 4T39 28Z', demon, .65);
                casting(ctx, 'M27 2h10l-2 4h-6Zm2 5h6l1 4-4 1-4-1ZM27 18h10l-2 26-3 10-3-10Z', ['#f2eee1','#a9c4bc','#49697d'], 1.05);
                ink(ctx, 'M32 20v29', '#f2fff5', .95);
                metal(ctx, 'M19 12q13 4 26 0l-2 8q-11-3-22 0Z', ['#c2d3c9','#76928f','#a3c1ae'], .95);
                legend(ctx, 'PLATINUM', 17.4, 3.65, '#eafff2');
                break;
            case 7:
                casting(ctx, 'M8 18 14 10l11 1 7-5 7 5 11-1 6 8-5 28-8 9-11 4-11-4-8-9Z', ['#ded8ee','#9397b5','#565d78'], 2.2);
                metal(ctx, 'M15 20l17 7 17-7-3 22-14 13-14-13Z', ['#52586d', '#353544'], 1.1);
                casting(ctx, 'M17 21l15 8 15-8-4 12-11 8-11-8Z', ['#f2e6ff','#a198c8','#535467'], 2);
                casting(ctx, 'M21 38l11 7 11-7-4 10-7 5-7-5Z', ['#cbc2e3','#74718f','#3f4059'], 1.4);
                engraving(ctx, 'M14 23l2 14m34-14-2 14M24 15l8-3 7 3M25 29l5 3m4 0 5-3', '#ede3ff');
                rivet(ctx, 18, 17, 2.7, '#ded9ff'); rivet(ctx, 46, 17, 2.7, '#ded9ff');
                break;
            case 8:
                wings(ctx, bronze);
                casting(ctx, 'M32 55c-15 0-22-12-15-25 1 5 6 6 8 0 2-5 1-12 9-21-1 10 4 14 8 19l4-5c10 15 2 32-14 32Z', red);
                metal(ctx, 'M34 49q-16-3-9-12l5-8 2 4q4-5 3-12c8 9 3 13 8 16 4 7-2 12-9 12Z', ['#ffeda8','#eb9955','#81382e'], 1);
                ink(ctx, 'M31 45q-4-4 2-9m-11 6q-3-4-2-7m24 12q6-5 4-11', '#ffd496', 1);
                break;
            case 9:
                casting(ctx, 'M5 32l7-10 9-5 5-7 6 3 6-3 5 7 9 5 7 10-7 10-9 5-5 7-6-3-6 3-5-7-9-5Z', violet, 2.5);
                metal(ctx, 'M13 32q10-10 19-10t19 10q-10 10-19 10T13 32Z', ['#402c69','#251f3f'], 1.6);
                metal(ctx, 'M32 23a9 9 0 1 1 0 18 9 9 0 1 1 0-18Z', ['#fbdbff','#ad6de1','#463372'], 1.15);
                metal(ctx, 'M32 26q6 6 0 12-6-6 0-12Z', ['#322146', '#181329'], 0);
                engraving(ctx, 'M13 26l10-6 5-4m8 0 5 4 10 6M13 38l10 6 5 4m8 0 5-4 10-6', '#f6ccff');
                ink(ctx, 'M27 29l3-3m6 10 2-3', '#fff0ff', 1.2);
                break;
            case 10:
                casting(ctx, 'M32 3l19 15 2 25-12 10H23L11 43l2-25Z', ['#d9a978', '#93644a', '#503647'], 1.6);
                metal(ctx, 'M32 7l16 13 2 21-9 9H23l-9-9 2-21Z', ['#392b39', '#5c3941', '#2e2536'], .8);
                metal(ctx, 'M10 50Q4 44 4 33l5 6Q5 27 8 20l6 10q-2-12 4-17l2 15 6-7 5 12 4-18 3 12q4-4 7-9l-1 13 8-17-2 18 8-9-4 17 6-6q-4 12-12 17Z', ['#ffca76','#d46848','#793345'], .95);
                metal(ctx, 'M11 49Q6 43 7 35l6 8q-4-9-1-14l5 11 5-10 8 11 6-10 5 10 7-13-2 13 8-8-4 14Z', ['#ffe3a0','#f19e56','#ae493a'], .65);
                casting(ctx, 'M14 51l4-29 14 14 14-14 4 29H40l-1-12-7 7-7-7-1 12Z', ['#ffe9b8', '#ca9256', '#704236'], 2);
                engraving(ctx, 'M18 48l3-20 11 11 11-11 3 20', '#fff0bb');
                metal(ctx, 'M17 51l-6 1-4 2 9 1-6 2 18 1 5 3 9-3 13-1-7-2 9-2-11-2Z', ['#7b443a', '#3c2b34'], 0);
                ink(ctx, 'M10 54l15 1 21-1m-32 3h19l15-1m-22 3 13-1', '#db955e', .85);
                break;
            case 11:
                wingedEye(ctx);
                break;
            case 15:
                metal(ctx, 'M32 3l5 11 11-7-1 13 13-1-8 10 9 6-14 5H17L3 35l9-6-8-10 13 1-1-13 11 7Z', ['#fff1bb', '#d5937d', '#58445e'], 1);
                const sun = ctx.createRadialGradient(32, 34, 1, 32, 32, 21);
                sun.addColorStop(0, '#fff8d1');
                sun.addColorStop(.56, '#ffce87');
                sun.addColorStop(1, '#e68766');
                ctx.fillStyle = sun;
                ctx.fill(new Path2D(roundPath(32, 31, 20)));
                ink(ctx, 'M14 27a18.5 18.5 0 0 1 36 0', '#ffe1a7', .9);
                metal(ctx, 'M8 46q11-6 24-6t24 6l-3 7q-9 7-21 8-12-1-21-8Z', ['#8d8774', '#776a65', '#353845'], 1.2);
                metal(ctx, 'M11 49q5-4 21-8-5 6-12 14Zm42 0q-5-4-21-8 5 6 12 14Z', ['#d0a477', '#9c806b', '#544e50'], .45);
                ink(ctx, 'M10 47q11-6 22-6t22 6M15 51q6-5 16-9m18 9q-6-5-16-9M24 56l7-11m9 11-7-11', '#e3b382a7', .85);
                metal(ctx, 'M32 48c7 0 9 1.6 9 2.6s-4 2.5-9 2.5-9-1.5-9-2.5 2-2.6 9-2.6Z', ['#352733b8', '#251e2c50'], 0);
                ctx.save();
                ctx.translate(4.8, -4);
                ctx.scale(.85, .85);
                metal(ctx, 'M32 13q3 .5 3 5l-1 4 2 1q5 4 8 13l-3 1-5-9-1 7 3 11h-3l-3-10-3 10h-3l3-11-1-7-5 9-3-1q3-9 8-13l2-1-1-4q0-4.5 3-5Z', ['#4a343c','#271f2c','#3f303c'], .65);
                ink(ctx, 'M31 15q-1 2 0 4m-2 5-4 4m4 9-2 7', '#bf876b', .6);
                ctx.restore();
                break;
            default: rankShield(ctx, 0);
        }
    }

    window.gameEmblemImage = (kind, key) => {
        const id = kind + ':' + key;
        if (!cache.has(id)) {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 144;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.scale(2.25, 2.25);
            if (kind === 'currency') currency(ctx, key);
            else medal(ctx, key);
            cache.set(id, canvas.toDataURL('image/webp', .96));
        }
        return cache.get(id);
    };
    const style = document.createElement('style');
    const currencyStyles = ['coin', 'token', 'gem', 'part', 'trophy'].map(key =>
        '.currency-icon--' + key + '{--currency-art:url("' + window.gameEmblemImage('currency', key) + '")}');
    currencyStyles.push('.reward-pile--coin {--coin-disk-art:url("' + window.gameEmblemImage('currency', 'coinDisk') + '")}');
    style.textContent = currencyStyles.join('\n');
    document.head.append(style);
})();
