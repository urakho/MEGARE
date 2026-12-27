export const defaultStickLayout = Object.freeze({
    move: { x: 0.25, y: 0.78 },
    attack: { x: 0.75, y: 0.78 },
    ability: { x: 0.9, y: 0.39 }
});

export function createStickLayouts(layout = defaultStickLayout) {
    return {
        mode: 'common',
        common: JSON.parse(JSON.stringify(layout)),
        withAbility: JSON.parse(JSON.stringify(layout)),
        withoutAbility: JSON.parse(JSON.stringify(layout))
    };
}

function validLayout(layout) {
    return layout && Object.keys(layout).length === 3 && Object.keys(defaultStickLayout).every(key => {
        const point = layout[key];
        return point && Number.isFinite(point.x) && point.x >= 0 && point.x <= 1 &&
            Number.isFinite(point.y) && point.y >= 0 && point.y <= 1;
    });
}

export function readStickLayout(value) {
    if (value === null) return null;
    const saved = JSON.parse(value);
    if (validLayout(saved)) return createStickLayouts(saved);
    if (!saved || Object.keys(saved).length !== 4 || !['common', 'separate'].includes(saved.mode) ||
        !['common', 'withAbility', 'withoutAbility'].every(key => validLayout(saved[key]))) {
        throw new Error('Invalid joystick layout');
    }
    return saved;
}
