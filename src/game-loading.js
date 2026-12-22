// The first classic script receives the session bindings before any game code runs.
const { gameView, loading, gameSession, resultDeltas, mapLimits } = document.currentScript.services;
delete document.currentScript.services;
(() => {

    let waitingForFrame = true;
    let preparing = false;
    let frame;
    gameSession.signal.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true });

    function fail(message, error) {
        console.error(error);
        preparing = true;
        waitingForFrame = false;
        loading.status = message;
        loading.label = 'Перезагрузить игру';
        loading.retry = () => location.reload();
    }

    window.GameLoading = {
        get preparing() { return preparing; },
        menuReady() { loading.status = 'Подготовка главного меню…'; },
        fail,
        frameRendered() {
            if (!waitingForFrame || gameSession.blocked || loading.retry) return;
            waitingForFrame = false;
            loading.hidden = true;
        },
        run(prepare) {
            if (!loading.hidden || gameSession.blocked) return false;
            preparing = true;
            loading.status = 'Подготовка арены…';
            loading.hidden = false;
            // Paint the loading screen before synchronous map setup.
            frame = requestAnimationFrame(() => {
                if (gameSession.blocked) { preparing = false; return; }
                frame = requestAnimationFrame(() => {
                    if (gameSession.blocked) { preparing = false; return; }
                    try {
                        prepare();
                        loading.status = 'Отрисовка поля боя…';
                        waitingForFrame = true;
                        preparing = false;
                    } catch (error) {
                        fail('Не удалось загрузить бой.', error);
                        loading.label = 'Вернуться';
                        loading.retry = () => {
                            loading.hidden = true;
                            loading.retry = null;
                            preparing = false;
                        };
                    }
                });
            });
            return true;
        }
    };
})();
