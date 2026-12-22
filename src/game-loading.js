(() => {
    const screen = document.getElementById('gameLoading');
    const status = document.getElementById('gameLoadingStatus');
    const retry = document.getElementById('gameLoadingRetry');
    let waitingForFrame = true;
    let preparing = false;
    let frame;
    window.gameSession.signal.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true });

    retry.onclick = () => location.reload();

    function fail(message, error) {
        console.error(error);
        preparing = true;
        waitingForFrame = false;
        status.textContent = message;
        screen.classList.add('game-loading-error');
        retry.hidden = false;
        retry.focus();
    }

    window.GameLoading = {
        get preparing() { return preparing; },
        menuReady() { status.textContent = 'Подготовка главного меню…'; },
        fail,
        frameRendered() {
            if (!waitingForFrame) return;
            waitingForFrame = false;
            screen.hidden = true;
        },
        run(prepare) {
            if (!screen.hidden || window.gameSession.blocked) return false;
            preparing = true;
            status.textContent = 'Подготовка арены…';
            screen.hidden = false;
            // Paint the loading screen before synchronous map setup.
            frame = requestAnimationFrame(() => {
                if (window.gameSession.blocked) return;
                frame = requestAnimationFrame(() => {
                    if (window.gameSession.blocked) return;
                    try {
                        prepare();
                        status.textContent = 'Отрисовка поля боя…';
                        waitingForFrame = true;
                        preparing = false;
                    } catch (error) {
                        fail('Не удалось загрузить бой.', error);
                        retry.textContent = 'Вернуться';
                        retry.onclick = () => {
                            screen.hidden = true;
                            screen.classList.remove('game-loading-error');
                            retry.hidden = true;
                            preparing = false;
                        };
                    }
                });
            });
            return true;
        }
    };
})();
