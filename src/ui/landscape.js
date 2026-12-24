export async function enableLandscape(target) {
    if (!target.matchMedia('(pointer: coarse)').matches) return;
    try {
        if (!target.document.fullscreenElement && target.document.documentElement.requestFullscreen) {
            await target.document.documentElement.requestFullscreen();
        }
    } catch {
        // Fullscreen may be unavailable even when orientation locking is supported.
    }
    try { await target.screen.orientation?.lock?.('landscape'); } catch { /* Browser does not allow locking. */ }
}
