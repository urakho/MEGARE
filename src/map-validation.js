export function removeNeutralMapData(map) {
    if (!map || typeof map !== 'object' || !Array.isArray(map.objects)) return map;
    const removed = new Set(map.objects.filter(object => object?.type === 'neutral').map(object => object.id).filter(Boolean));
    const objects = map.objects.filter(object => object?.type !== 'neutral').map(object => {
        if (!object || typeof object !== 'object' || !Object.hasOwn(object, 'neutralSettings')) return object;
        const copy = { ...object }; delete copy.neutralSettings; return copy;
    });
    const result = { ...map, objects };
    if (Array.isArray(map.triggers)) result.triggers = map.triggers.flatMap(rule => {
        if (!rule || typeof rule !== 'object' || !Array.isArray(rule.targets) || !rule.changes || typeof rule.changes !== 'object') return [rule];
        if (rule.when === 'destroyed' && removed.has(rule.sourceId)) return [];
        const targets = rule.targets.filter(id => !removed.has(id));
        const changes = { ...rule.changes };
        delete changes.neutralSettings;
        if (changes.type === 'neutral') delete changes.type;
        return targets.length && Object.keys(changes).length ? [{ ...rule, targets, changes }] : [];
    });
    return result;
}

export function validateMegData(data, {
    MEG_VERSION, BIOMES, MAX_OBJECTS, MAX_ENEMIES, MAX_ALLIES, OBJ_TYPES, validateCustomMapTriggers, isCustomMapTankType, hasBlockedPlayerSpawn, overlaps, draft = false
}) {
    if (!data || typeof data !== 'object') return 'Неверный формат файла';
    if (data.v !== MEG_VERSION)            return 'Неподдерживаемая версия .meg';
    if (!Array.isArray(data.objects))      return 'Нет данных объектов';
    if (data.terrainType !== undefined && data.terrainType !== 'tropics' && !BIOMES.includes(data.terrainType)) return 'Неизвестный биом';
    if (data.enemyMode !== undefined && !['group', 'solo', 'custom'].includes(data.enemyMode)) return 'Неизвестный режим команд';
    for (const key of ['customWinMsg', 'customLoseMsg']) {
        const value = data[key];
        if (value !== undefined && !(typeof value === 'string' && value.length <= 4000) &&
            !(Array.isArray(value) && value.length <= 20 && value.every(message => typeof message === 'string' && message.length <= 200))) return 'Некорректные сообщения карты';
    }
    const ww = data.worldW ?? 900;
    const wh = data.worldH ?? 700;
    if (!Number.isFinite(ww) || !Number.isFinite(wh) || ww <= 0 || wh <= 0 || ww > 10000 || wh > 10000) return 'Некорректный размер карты';
    if (data.objects.some(o => !o || typeof o !== 'object' || Array.isArray(o))) return 'Некорректный объект карты';
    const physObjs = data.objects.filter(o => o.type === 'wall' || o.type === 'woodenWall' || o.type === 'box' || o.type === 'barrel');
    const enemyObjs = data.objects.filter(o => o.type === 'enemy');
    const allyObjs = data.objects.filter(o => o.type === 'ally');
    if (physObjs.length > MAX_OBJECTS) return `Слишком много объектов (макс. ${MAX_OBJECTS})`;
    if (enemyObjs.length > MAX_ENEMIES) return `Слишком много врагов (макс. ${MAX_ENEMIES})`;
    if (allyObjs.length > MAX_ALLIES) return `Слишком много союзников (макс. ${MAX_ALLIES})`;
    const triggerError = validateCustomMapTriggers(data.triggers === undefined ? [] : data.triggers, data.objects);
    if (triggerError) return triggerError;

    for (const obj of data.objects) {
        if (typeof obj.type !== 'string' || !Object.hasOwn(OBJ_TYPES, obj.type)) return `Неизвестный тип объекта: ${obj.type}`;
        if ((['enemy', 'ally'].includes(obj.type)) && obj.tankType !== undefined && obj.tankType !== '' &&
            !isCustomMapTankType(obj.tankType)) return 'Неизвестный танк у бота';
        if (obj.health !== undefined && (!Number.isInteger(obj.health) || obj.health < 1 || obj.health > 100000)) return 'Некорректное здоровье бота';
        if (obj.team !== undefined && (!Number.isInteger(obj.team) || obj.team < 1 || obj.team > 4)) return 'Некорректная команда бота';
        if (obj.allyTeam !== undefined && (!Number.isInteger(obj.allyTeam) || obj.allyTeam < 1 || obj.allyTeam > 4)) return 'Некорректная команда союзника';
        for (const [key, limit] of [['customName', 32], ['customLabel', 64]]) {
            if (obj[key] !== undefined && (typeof obj[key] !== 'string' || obj[key].length > limit)) return 'Некорректная подпись бота';
        }
        if (!Number.isFinite(obj.x) || !Number.isFinite(obj.y)) return 'Некорректные координаты';
        if (!Number.isFinite(obj.w) || !Number.isFinite(obj.h) || obj.w <= 0 || obj.h <= 0) return 'Некорректный размер';
        if (obj.x < 0 || obj.y < 0 || obj.x + obj.w > ww + 50 || obj.y + obj.h > wh + 50)
            return 'Объект за пределами карты';
    }
    if (draft) return null;
    if (hasBlockedPlayerSpawn(data.objects)) return 'Место появления игрока занято препятствием';
    for (let i = 0; i < physObjs.length; i++) {
        for (let j = i + 1; j < physObjs.length; j++) {
            if (overlaps(physObjs[i], physObjs[j])) return 'Препятствия не должны находиться друг в друге';
        }
    }
    return null; // ok
}
