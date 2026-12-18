// Each layout uses percentages of a fixed reward frame: x, y, size, and stack height or rotation.
const rewardPileThresholds = { coin: [50, 150, 499], part: [100, 199, 599], gem: [2, 6, 14], token: [15, 49, 99] };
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
    const disks = kind === 'coin' || kind === 'token';
    const layout = (disks ? rewardDiskLayouts : kind === 'gem' ? rewardGemLayouts : rewardPartLayouts)[tier];
    const tray = (kind === 'part' && tier >= 2) || (kind === 'token' && tier === 3);
    let art = tray ? '<span class="reward-pile-tray"></span>' : '';
    for (const [x, y, size, detail] of layout) {
        const count = disks ? detail : 1;
        for (let i = 0; i < count; i++) {
            const offset = disks ? i * 4 : 0;
            const rotation = disks ? 0 : detail;
            art += `<span class="reward-pile-piece" style="--x:${x}%;--y:${y - offset}%;--size:${size}%;--turn:${rotation}deg"></span>`;
        }
    }
    return `<span class="reward-pile reward-pile--${kind} currency-icon--${kind}" data-size="${tier + 1}" aria-hidden="true">${art}</span>`;
};

// Keep currency artwork in prices and rewards while leaving other emoji intact.
(function () {
    const currencies = {
        '💰': ['coin', 'монеты'],
        '🪙': ['coin', 'монеты'],
        '💎': ['gem', 'кристаллы'],
        '🔧': ['part', 'детали'],
        '🏆': ['trophy', 'трофеи'],
    };
    const pattern = /💰|🪙|💎|🔧|🏆/gu;
    const skip = 'script, style, textarea, option, [data-keep-emoji], .profile-avatar-opt, #profileEditAvatarPreview, #activeProfileName';

    function isAmount(value, match) {
        const before = value.slice(0, match.index).trimEnd();
        const after = value.slice(match.index + match[0].length).trimStart();
        return /\d[\d\s.,/]*$/.test(before) ||
            /^\d/.test(after) ||
            /^Купить за\s*\d/.test(after);
    }

    function upgradeText(node) {
        const value = node.nodeValue;
        const parent = node.parentElement;
        if (!value || !parent || parent.closest(skip)) return;
        const matches = [...value.matchAll(pattern)].filter(match => isAmount(value, match));
        if (!matches.length) return;

        const fragment = document.createDocumentFragment();
        let start = 0;
        for (const match of matches) {
            if (match.index > start) {
                fragment.appendChild(document.createTextNode(value.slice(start, match.index)));
            }
            const [kind, label] = currencies[match[0]];
            const icon = document.createElement('span');
            icon.className = `currency-icon currency-icon--${kind}`;
            icon.setAttribute('role', 'img');
            icon.setAttribute('aria-label', label);
            fragment.appendChild(icon);
            start = match.index + match[0].length;
        }
        if (start < value.length) {
            fragment.appendChild(document.createTextNode(value.slice(start)));
        }
        node.replaceWith(fragment);
    }

    function upgrade(root) {
        if (root.nodeType === Node.TEXT_NODE) {
            upgradeText(root);
            return;
        }
        if (root.nodeType !== Node.ELEMENT_NODE || root.matches(skip) || root.closest('[data-keep-emoji]')) return;
        if (!/[💰🪙💎🔧🏆]/u.test(root.textContent || '')) return;
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        for (const node of nodes) upgradeText(node);
    }

    upgrade(document.body);
    if (typeof MutationObserver === 'function') {
        new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) upgrade(node);
            }
        }).observe(document.body, { childList: true, subtree: true });
    }
})();
