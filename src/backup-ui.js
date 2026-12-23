import { exportBackup, readBackup } from './backup.js';

export function downloadFile(blob, prefix) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = prefix + Date.now() + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

function summary(values) {
    const profiles = JSON.parse(values.megare_profiles);
    const names = profiles.map(p => p.name);
    const maps = Object.keys(JSON.parse(values.me_maps ?? '{}'));
    return {
        names, maps,
        text: 'профилей — ' + names.length + ', карт — ' + maps.length +
            ', активный — «' + names[values.megare_activeProfile] + '»'
    };
}

export function backupActions(saves, catalog, state) {
    let request = 0;
    function clear() {
        state.confirm = null;
        state.status = '';
        return ++request;
    }
    function report(error) {
        clear();
        state.status = error.name === 'Error' ? error.message : 'Не удалось прочитать данные. Проверьте файл и доступ к хранилищу.';
    }
    function open() {
        clear();
        try { state.rollback = !!saves.rollback(); } catch (error) { state.rollback = false; report(error); }
    }
    function download(version) {
        clear();
        try {
            const blob = exportBackup(saves.current(), catalog, version);
            downloadFile(blob, 'megare-');
        } catch (error) { report(error); }
    }
    async function preview(input) {
        const token = clear();
        try {
            const current = summary(saves.current({ preview: true }));
            const revision = saves.revision;
            const values = input ? await readBackup(input, catalog) : saves.rollback();
            if (token !== request) return;
            const incoming = summary(values);
            const names = new Set(incoming.names);
            const maps = new Set(incoming.maps);
            const conflicts = [...current.names.filter(n => names.has(n)), ...current.maps.filter(n => maps.has(n))];
            state.status = [
                'Сейчас — ' + current.text, 'После замены — ' + incoming.text,
                'Совпадающие имена — ' + (conflicts.join(', ') || 'нет'),
                input ? 'Все профили, настройки и карты будут заменены.' :
                    'Прогресс после импорта будет потерян.',
                'Старые выборы наград и хроматические варианты не переносятся. Местные значения сохранятся.'
            ].join('\n');
            state.confirm = () => {
                if (request !== token) return;
                try {
                    if (!catalog.inMenu()) throw new Error('Вернитесь в главное меню для замены сохранений.');
                    if (saves.restore(values, revision, !input)) document.dispatchEvent(new Event('maps-restored'));
                } catch (error) { report(error); }
            };
        } catch (error) { if (token === request) report(error); }
    }
    return { clear, open, preview, download };
}
