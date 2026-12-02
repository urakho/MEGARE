(() => {
    const screen = document.getElementById('gameLoading');
    const status = document.getElementById('gameLoadingStatus');
    const retry = document.getElementById('gameLoadingRetry');
    let waitingForFrame = true;
    let preparing = false;

    retry.addEventListener('click', () => location.reload());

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
            if (!screen.hidden) return;
            preparing = true;
            status.textContent = 'Подготовка арены…';
            screen.hidden = false;
            // Paint the loading screen before synchronous map setup.
            requestAnimationFrame(() => requestAnimationFrame(() => {
                try {
                    prepare();
                    status.textContent = 'Отрисовка поля боя…';
                    waitingForFrame = true;
                    preparing = false;
                } catch (error) {
                    fail('Не удалось загрузить бой.', error);
                }
            }));
        }
    };
})();
