// Compute the actual deltas before changing either balance.
export function resultDeltas({ won, kind, rewards, tokens, bossBonus, total, personal, floor }) {
    if (!rewards) return { total: 0, personal: 0, tokens: 0 };
    if (!won) return {
        total: Math.max(-rewards.loss, Math.min(0, floor - total)),
        personal: Math.max(-rewards.loss, -personal), tokens: 0
    };
    const special = ['fast', 'hard', 'crushing'].includes(kind);
    const gain = rewards.win + (special ? rewards.bonus : 0);
    return { total: gain, personal: gain, tokens: tokens + (special ? bossBonus : 0) };
}
