import { exportBackup, readBackup } from './backup.js';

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

export function bindBackup(saves, catalog) {
    const id = key => document.getElementById(key);
    const dialog = id('backupDialog'), status = id('backupStatus'), file = id('backupFile');
    const confirm = id('confirmBackup'), rollback = id('rollbackBackup');
    let request = 0;
    function clear() {
        confirm.hidden = true;
        confirm.onclick = null;
        status.textContent = '';
        return ++request;
    }
    function report(error) {
        clear();
        status.textContent = error.name === 'Error' ? error.message : 'Не удалось прочитать данные. Проверьте файл и доступ к хранилищу.';
    }
    id('openBackup').onclick = () => {
        clear();
        dialog.showModal();
        try { rollback.disabled = !saves.rollback(); } catch (error) { rollback.disabled = true; report(error); }
    };
    id('closeBackup').onclick = () => dialog.close();
    dialog.onclose = clear;
    id('downloadBackup').onclick = () => {
        clear();
        try {
            const blob = exportBackup(saves.current(), catalog, id('versionText').textContent);
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = 'megare-' + Date.now() + '.json';
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        } catch (error) { report(error); }
    };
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
            status.textContent = [
                'Сейчас — ' + current.text, 'После замены — ' + incoming.text,
                'Совпадающие имена — ' + (conflicts.join(', ') || 'нет'),
                input ? 'Все профили, настройки и карты будут заменены. Игра перезагрузится.' :
                    'Прогресс после импорта будет потерян. Игра перезагрузится.',
                'Старые выборы наград и хроматические варианты не переносятся. Местные значения сохранятся.'
            ].join('\n');
            confirm.hidden = false;
            confirm.onclick = () => {
                try {
                    if (!catalog.inMenu()) throw new Error('Вернитесь в главное меню для замены сохранений.');
                    saves.restore(values, revision, !input);
                } catch (error) { report(error); }
            };
        } catch (error) { if (token === request) report(error); }
    }
    id('selectBackup').onclick = () => { clear(); file.value = ''; file.click(); };
    file.onchange = () => { if (file.files[0]) preview(file.files[0]); };
    rollback.onclick = () => preview();
}
