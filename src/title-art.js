// Canvas badges shared by the shop, profile and mastery road.
(() => {
    const shopMotifs = {
        'shop-collector': 'M22 28H74V62H22ZM22 39H74M42 39V49H54V39',
        'shop-iron-commander': 'M23 59H73V47L65 34H31L23 47ZM34 59V67H62V59M33 48H43M53 48H63',
        'shop-battle-veteran': 'M33 24L43 44M63 24L53 44M35 54L48 45L61 54L58 68H38Z',
        'shop-steel-ghost': 'M27 65V47C27 20 69 20 69 47V65L58 59L48 66L38 59ZM39 44V49M57 44V49',
        'shop-arena-legend': 'M23 35L38 44L48 26L58 44L73 35L66 63H30Z',
        'shop-front-storm': 'M54 22L30 48H46L41 69L66 42H51Z',
        'shop-border-keeper': 'M27 29L48 24L69 29V48Q66 62 48 69Q30 62 27 48ZM37 47L45 55L60 39',
        'shop-armored-fist': 'M32 64L24 48L33 42L39 48V30H60V37H68V55L59 64ZM47 30V43M55 32V43',
        'shop-vanguard': 'M24 58L48 32L72 58M33 62L48 46L63 62M48 32V24',
        'shop-ash-marshal': 'M48 22L53 38L66 31V51Q65 67 48 69Q29 67 30 52L38 40L41 49Z',
        'shop-night-scout': 'M22 47Q48 22 74 47Q48 71 22 47ZM48 38A9 9 0 1 1 47.9 38M71 27V36M67 31H75',
        'shop-unbroken': 'M44 53L34 63Q22 72 20 58Q19 53 24 48L35 37M52 42L63 31Q74 22 77 34Q78 39 73 44L62 55M43 29L41 21M55 62L58 71',
        'shop-fortress-guard': 'M24 66V30H33V39H43V30H53V39H63V30H72V66ZM42 66V51H54V66',
        'shop-trophy-hunter': 'M38 27H58V42Q58 52 48 53Q38 52 38 42ZM38 33H27V40Q27 48 39 48M58 33H69V40Q69 48 57 48M48 53V64M36 65H60',
        'shop-wasteland-guard': 'M23 57L42 35L52 47L61 35L73 57ZM23 64H73M64 23V29M60 26H68',
        'shop-last-bastion': 'M23 65V38H31V48H39V28H56V48H65V38H73V65ZM43 65V54Q48 50 53 54V65M44 36H51',
        'shop-armor-master': 'M48 23L71 35V58L48 70L25 58V35ZM48 34L60 41V52L48 59L36 52V41Z',
        'shop-frost-patrol': 'M48 23V69M28 35L68 57M28 57L68 35M42 27L48 33L54 27M42 65L48 59L54 65',
        'shop-steel-storm': 'M23 35H55Q67 35 67 28M23 46H66Q76 46 76 40M23 57H55Q65 57 65 64',
        'shop-desert-storm': 'M24 58Q37 33 49 58Q61 39 73 58M25 65H72M57 24A8 8 0 1 1 56.9 24'
    };
    const motifs = Object.values(shopMotifs);
    const cache = new Map();

    window.titleBadgeMarkup = function (id, size = 40) {
        if (!id || id === 'none') return '';
        if (!cache.has(id)) {
            let seed = 0;
            for (const char of id) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0;
            const color = window._getAtmosphericTitleColor?.(id) || '#e6c472';
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 192;
            const ctx = canvas.getContext('2d');
            if (!ctx) return '';
            ctx.scale(2, 2);
            const shield = new Path2D('M48 6L80 17L85 39L76 70L48 90L20 70L11 39L16 17Z');
            const metal = ctx.createLinearGradient(15, 8, 80, 91);
            metal.addColorStop(0, '#f6f0d6'); metal.addColorStop(.35, color); metal.addColorStop(1, '#343c4b');
            ctx.fillStyle = metal; ctx.fill(shield);
            ctx.fillStyle = '#182534';
            ctx.fill(new Path2D('M48 12L75 22L79 40L70 66L48 83L26 66L17 40L21 22Z'));
            const aura = ctx.createRadialGradient(48, 45, 4, 48, 45, 30);
            aura.addColorStop(0, color + '65'); aura.addColorStop(1, color + '00');
            ctx.fillStyle = aura; ctx.fillRect(18, 15, 60, 60);
            ctx.lineJoin = ctx.lineCap = 'round';
            ctx.strokeStyle = color;
            const icon = shopMotifs[id] || (id === 'legend' ? shopMotifs['shop-arena-legend'] : id === 'champion' ? shopMotifs['shop-trophy-hunter'] : motifs[seed % motifs.length]);
            ctx.lineWidth = shopMotifs[id] ? 3.7 : 3;
            ctx.stroke(new Path2D(icon));
            if (!shopMotifs[id]) {
                for (let i = 0; i < 10; i++) {
                    if ((seed >>> (i + 11)) & 1) ctx.fillStyle = color;
                    else ctx.fillStyle = '#415161';
                    ctx.fillRect(i < 5 ? 20 : 73, 32 + (i % 5) * 5, 3, 2);
                }
            }
            const step = Number(id.split(':').at(-1));
            const rank = [1000, 2500, 5000, 10000].indexOf(step) + 1;
            ctx.fillStyle = color;
            for (let i = 0; i < 4; i++) {
                const notch = rank ? i < rank : ((seed >>> (i + 5)) & 1) > 0;
                if (notch) ctx.fillRect(36 + i * 7, 74 - (i === 0 || i === 3 ? 3 : 0), 4, 3);
            }
            cache.set(id, canvas.toDataURL('image/webp', .88));
        }
        const dimension = Math.max(16, Math.min(160, Number(size) || 40));
        return `<img class="title-badge-art" src="${cache.get(id)}" width="${dimension}" height="${dimension}" alt="" aria-hidden="true">`;
    };
})();
