export async function enterFullscreen(target, enabled) {
    const { document } = target;
    if (!enabled || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
    try {
        await document.documentElement.requestFullscreen();
    } catch {
        return;
    }
    if (!target.matchMedia('(pointer: coarse)').matches) return;
    try { await target.screen.orientation?.lock?.('landscape'); } catch { /* Browser does not allow locking. */ }
}
