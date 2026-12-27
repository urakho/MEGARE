export const defaultBindings = Object.freeze({
    KeyW: 'KeyW', KeyS: 'KeyS', KeyA: 'KeyA', KeyD: 'KeyD',
    ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', TurretClockwise: 'MouseWheel', Space: 'Space', KeyE: 'KeyE'
});

export function mouseBinding(button) {
    return ['MouseLeft', 'MouseMiddle', 'MouseRight', 'MouseBack', 'MouseForward'][button];
}

export function isBindingKey(code) {
    return typeof code === 'string' && /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(code) &&
        code !== 'Unidentified' && code !== 'Escape';
}

export function readKeyBindings(value) {
    if (value === null) return { ...defaultBindings, turretSingle: true };
    const bindings = JSON.parse(value);
    const actions = Object.keys(defaultBindings);
    if (bindings && !Object.hasOwn(bindings, 'TurretClockwise')) {
        bindings.TurretClockwise = 'MouseWheel';
    }
    // The previous build used R as the implicit one-key default.
    if (bindings?.TurretClockwise === 'KeyR' && !Object.hasOwn(bindings, 'secondary')) bindings.TurretClockwise = 'MouseWheel';
    const secondary = bindings?.secondary ?? {};
    if (!bindings || Object.keys(bindings).some(key => !actions.includes(key) && !['turretSingle', 'secondary'].includes(key)) ||
        (bindings.turretSingle !== undefined && typeof bindings.turretSingle !== 'boolean') ||
        typeof secondary !== 'object' || Array.isArray(secondary) ||
        Object.entries(secondary).some(([action, code]) => !actions.includes(action) || !isBindingKey(code)) ||
        !actions.every(action => bindings[action] === null || isBindingKey(bindings[action]))) {
        throw new Error('Invalid key bindings');
    }
    const assigned = [...actions.map(action => bindings[action]), ...Object.values(secondary)].filter(code => code !== null);
    if (new Set(assigned).size !== assigned.length) throw new Error('Invalid key bindings');
    return { ...bindings, turretSingle: bindings.turretSingle ?? true };
}

export function assignBinding(bindings, action, slot, code) {
    const selected = slot === 1 ? bindings : bindings.secondary;
    const previous = selected[action];
    const primaryOwner = Object.keys(defaultBindings).find(key => bindings[key] === code);
    const secondaryOwner = Object.keys(bindings.secondary).find(key => bindings.secondary[key] === code);
    if (primaryOwner) bindings[primaryOwner] = previous ?? null;
    if (secondaryOwner && previous) bindings.secondary[secondaryOwner] = previous;
    else if (secondaryOwner) delete bindings.secondary[secondaryOwner];
    selected[action] = code;
}

export function combatAction(bindings, code) {
    if (!code) return;
    const action = Object.keys(defaultBindings).find(action => bindings[action] === code || bindings.secondary?.[action] === code);
    if (action === 'TurretClockwise') return bindings.turretSingle ? 'ArrowRight' : undefined;
    if (bindings.turretSingle && (action === 'ArrowLeft' || action === 'ArrowRight')) return;
    return action;
}
