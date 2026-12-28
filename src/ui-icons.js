// Each layout uses percentages of a fixed reward frame: x, y, size, and stack height or rotation.
const rewardPileThresholds = { coin: [50, 150, 499], part: [100, 199, 599], gem: [2, 6, 14], token: [15, 49, 99] };
const rewardCoinLayouts = [
    [[50, 70, 32, 4], [29, 81, 19, 2], [71, 82, 19, 1]],
    [[38, 71, 32, 6], [65, 77, 27, 3], [53, 85, 23, 2]],
    [[49, 70, 34, 8], [25, 77, 26, 4], [74, 78, 28, 6], [46, 85, 27, 3], [85, 87, 17, 1]],
    [[51, 76, 34, 10], [29, 77, 29, 8], [75, 79, 28, 6], [17, 86, 20, 2], [41, 85, 26, 4], [64, 86, 24, 3], [89, 87, 17, 2]]
];
const rewardDiskLayouts = [
    [[50, 67, 30, 3], [30, 79, 15, 1], [69, 80, 17, 1]],
    [[38, 66, 29, 4], [63, 74, 27, 3], [54, 84, 17, 1]],
    [[48, 53, 31, 6], [26, 73, 26, 4], [73, 69, 26, 4], [49, 81, 27, 3], [82, 86, 15, 1]],
    [[31, 64, 28, 6], [52, 52, 33, 8], [73, 67, 27, 6], [18, 84, 19, 2], [43, 82, 27, 4], [66, 85, 25, 3], [86, 84, 16, 2]]
];
const rewardGemLayouts = [
    [[49, 62, 44, -7]],
    [[44, 59, 49, -8], [65, 73, 31, 17], [30, 79, 23, -24]],
    [[52, 48, 57, -4], [31, 70, 33, -23], [73, 69, 38, 22], [50, 83, 23, 14], [80, 85, 18, -12]],
    [[35, 52, 44, -20], [70, 52, 45, 19], [52, 39, 61, -3], [21, 76, 30, -16], [81, 77, 30, 25], [36, 83, 25, 15], [63, 84, 28, -20]]
];
const rewardPartLayouts = [
    [[48, 64, 36, -14], [63, 77, 23, 16]],
    [[53, 54, 43, 13], [35, 73, 29, -17], [67, 80, 25, 35], [45, 82, 18, 6]],
    [[38, 52, 31, -25], [61, 57, 33, 12], [51, 43, 32, -8], [67, 74, 23, 34], [29, 83, 24, 15]],
    [[30, 50, 31, -26], [69, 53, 37, 19], [50, 36, 47, -7], [48, 60, 32, 30], [17, 78, 29, 21], [83, 82, 27, -29], [60, 87, 23, 13], [36, 88, 28, -14]]
];

window.rewardPileMarkup = function (kind, amount) {
    if (!Object.hasOwn(rewardPileThresholds, kind) || !Number.isFinite(amount) || amount <= 0) return '';
    const tier = rewardPileThresholds[kind].filter(limit => amount > limit).length;
    const coin = kind === 'coin';
    const disks = coin || kind === 'token';
    const layouts = coin ? rewardCoinLayouts : disks ? rewardDiskLayouts : kind === 'gem' ? rewardGemLayouts : rewardPartLayouts;
    const layout = layouts[tier];
    const tray = (kind === 'part' && tier >= 2) || (kind === 'token' && tier === 3);
    let art = tray ? '<span class="reward-pile-tray"></span>' : '';
    for (const [x, y, size, detail] of layout) {
        const count = disks ? detail : 1;
        for (let i = 0; i < count; i++) {
            const offset = coin ? Math.round(i * size * .16) : disks ? i * 4 : 0;
            const rotation = disks ? 0 : detail;
            art += `<span class="reward-pile-piece" style="--x:${x}%;--y:${y - offset}%;--size:${size}%;--turn:${rotation}deg"></span>`;
        }
    }
    return `<span class="reward-pile reward-pile--${kind} currency-icon--${kind}" data-size="${tier + 1}" aria-hidden="true">${art}</span>`;
};
