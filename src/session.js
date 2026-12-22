// Own the frame and pending operation for one locked document.
export function createSession(writer, report, frames = window) {
    let frame, stopped = false, pending, hud;
    const lifetime = new AbortController();

    function publishHud(values) {
        if (stopped || (hud && Object.keys(values).every(key => hud[key] === values[key]))) return;
        hud = Object.freeze(values);
    }

    function flush() {
        if (writer.flush()) return true;
        if (!writer.failed) report(new Error('Сохранение открыто в другой вкладке.'));
        return false;
    }

    function schedule(draw) {
        if (stopped || frame != null) return;
        frame = frames.requestAnimationFrame(now => {
            frame = null;
            if (!stopped) draw(now);
        });
    }
    function commit(stage, accept) {
        if (pending || stopped) return false;
        let staged = false;
        function retry() {
            if (stopped || pending !== retry) return false;
            try {
                if (!staged) {
                    if (!flush()) return false;
                    if (stage() === false) {
                        pending = null;
                        return false;
                    }
                    staged = true;
                }
                if (!flush()) return false;
            } catch (error) {
                report(error, retry);
                return false;
            }
            pending = null;
            accept();
            return true;
        }
        pending = retry;
        return retry();
    }
    return {
        schedule, commit, publishHud,
        get hud() { return hud; },
        signal: lifetime.signal,
        get blocked() { return stopped || !!pending || !!writer.failed; },
        get retry() { return pending; },
        replaceWriter(next) {
            if (stopped || pending) throw new Error('Смена профиля сейчас недоступна.');
            writer = next;
            hud = undefined;
        },
        stop() {
            if (stopped) return;
            stopped = true;
            lifetime.abort();
            if (frame != null) frames.cancelAnimationFrame(frame);
            pending = null;
        }
    };
}
